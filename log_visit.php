<?php
// log_visit.php - zapis wizyt do visit_logs (statystyki w stats.php)
//
// Jedna wizyta = jeden wiersz. Przy otwarciu strony skrypt wysyła losowy klucz
// wizyty (visit) i źródło wejścia (source: nazwa strony, z której ktoś przyszedł,
// „ikona” albo pusto). Późniejsze sygnały (po 30 s, przy schowaniu karty) tylko
// podnoszą czas i przewinięcie w tym wierszu. Starsze wersje skryptu (bez klucza)
// dopisywały nowy wiersz przy każdym sygnale.
//
// RODO: wpisy starsze niż 13 miesięcy są usuwane (VISITS_KEEP_MONTHS), tyle
// obejmują zestawienia w stats.php.

error_reporting(E_ALL);
ini_set('display_errors', 0);

header('Content-Type: application/json; charset=utf-8');

const OWNER_COOKIE = 'obiady_wlasciciel';
const VISITS_KEEP_MONTHS = 13;

if (!file_exists('db_config.php')) {
    echo json_encode(['success' => false, 'error' => 'Brak db_config.php']);
    exit;
}

require_once 'db_config.php';

if (!isset($conn) || !$conn) {
    echo json_encode(['success' => false, 'error' => 'Brak połączenia z bazą']);
    exit;
}

// Dane z POST (z JavaScript) lub GET
$data = json_decode(file_get_contents('php://input'), true);
if (!is_array($data)) {
    $data = $_GET;
}

// Urządzenie właściciela (oznaczone przy logowaniu do stats.php). Odświeżamy
// ciasteczko, bo przeglądarki trzymają je najwyżej około 400 dni.
$isOwner = !empty($_COOKIE[OWNER_COOKIE]) ? 1 : 0;
if ($isOwner) {
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    setcookie(OWNER_COOKIE, '1', [
        'expires' => time() + 400 * 86400,
        'path' => rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/')), '/') . '/',
        'secure' => $https,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}

$visitKey = (string)($data['visit'] ?? '');
if (!preg_match('/^[a-f0-9]{8,32}$/', $visitKey)) {
    $visitKey = '';
}
$event = ($data['event'] ?? '') === 'update' ? 'update' : 'open';
$timeOnPage = max(0, min(86400 * 7, intval($data['time'] ?? 0)));
$scrollDepth = max(0, min(100, intval($data['scroll'] ?? 0)));

$source = strtolower(trim((string)($data['source'] ?? '')));
if ($source !== 'ikona' && $source !== 'ta strona' && !preg_match('/^[a-z0-9.-]{1,120}$/', $source)) {
    $source = '';
}

try {
    $tableCheck = $conn->query("SHOW TABLES LIKE 'visit_logs'");
    if (!$tableCheck || $tableCheck->num_rows === 0) {
        echo json_encode(['success' => false, 'error' => 'Tabela nie istnieje']);
        exit;
    }
    $hasNewColumns = ensureVisitColumns($conn);

    // Kolejny sygnał tej samej wizyty: tylko aktualizacja czasu i przewinięcia
    if ($visitKey !== '' && $event === 'update') {
        if (!$hasNewColumns) {
            echo json_encode(['success' => true, 'mode' => 'skip']);
            exit;
        }
        $stmt = $conn->prepare(
            "UPDATE visit_logs SET time_on_page = GREATEST(time_on_page, ?), scroll_depth = GREATEST(scroll_depth, ?)
             WHERE visit_key = ? ORDER BY id DESC LIMIT 1"
        );
        $stmt->bind_param('iis', $timeOnPage, $scrollDepth, $visitKey);
        $stmt->execute();
        echo json_encode(['success' => true, 'mode' => 'update', 'updated' => $stmt->affected_rows]);
        $stmt->close();
        exit;
    }

    // Dane serwera
    $ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    $userAgent = $_SERVER['HTTP_USER_AGENT'] ?? 'unknown';
    $referer = $_SERVER['HTTP_REFERER'] ?? 'direct';
    $acceptLanguage = $_SERVER['HTTP_ACCEPT_LANGUAGE'] ?? 'unknown';

    // Dane z JavaScript
    $page = substr((string)($data['page'] ?? '/'), 0, 255);
    $screenResolution = substr((string)($data['screen'] ?? 'Unknown'), 0, 20);
    $language = substr((string)($data['lang'] ?? extractLanguage($acceptLanguage)), 0, 20);
    $timezone = substr((string)($data['tz'] ?? 'Unknown'), 0, 50);
    $deviceType = substr((string)($data['device'] ?? 'Unknown'), 0, 20);

    // Anonimizuj IP
    $ipOriginal = $ip;
    $ipParts = explode('.', $ip);
    if (count($ipParts) === 4) {
        $ipParts[3] = '0';
        $ip = implode('.', $ipParts);
    }

    $browser = detectBrowser($userAgent);
    $os = detectOS($userAgent);

    // Lokalizacja i dostawca internetu przez ip-api.com (bez klucza, limit 45 zapytań na minutę)
    $country = 'Unknown';
    $city = 'Unknown';
    $isp = 'Unknown';
    $geoData = @file_get_contents("http://ip-api.com/json/{$ipOriginal}?fields=country,city,isp");
    if ($geoData) {
        $geo = json_decode($geoData, true);
        if ($geo && isset($geo['country'])) {
            $country = $geo['country'] ?? 'Unknown';
            $city = $geo['city'] ?? 'Unknown';
            $isp = $geo['isp'] ?? 'Unknown';
        }
    }

    $timestamp = date('Y-m-d H:i:s');

    if ($hasNewColumns) {
        $stmt = $conn->prepare(
            "INSERT INTO visit_logs
             (ip_anonymized, browser, os, referer, page, visit_date, country, city, isp,
              screen_resolution, language, timezone, device_type, time_on_page, scroll_depth,
              visit_key, source, is_owner)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
        );
        $stmt->bind_param(
            "sssssssssssssiissi",
            $ip, $browser, $os, $referer, $page, $timestamp, $country, $city, $isp,
            $screenResolution, $language, $timezone, $deviceType, $timeOnPage, $scrollDepth,
            $visitKey, $source, $isOwner
        );
    } else {
        $stmt = $conn->prepare(
            "INSERT INTO visit_logs
             (ip_anonymized, browser, os, referer, page, visit_date, country, city, isp,
              screen_resolution, language, timezone, device_type, time_on_page, scroll_depth)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
        );
        $stmt->bind_param(
            "sssssssssssssii",
            $ip, $browser, $os, $referer, $page, $timestamp, $country, $city, $isp,
            $screenResolution, $language, $timezone, $deviceType, $timeOnPage, $scrollDepth
        );
    }

    if (!$stmt) {
        echo json_encode(['success' => false, 'error' => 'Błąd zapisu']);
        exit;
    }
    $ok = $stmt->execute();
    echo json_encode($ok ? ['success' => true, 'mode' => 'insert'] : ['success' => false, 'error' => 'Błąd zapisu']);
    $stmt->close();

    // Porządki mniej więcej co dziesiąte wejście: visit_date jest w strefie PHP serwera, tak jak $cutoff
    if (random_int(1, 10) === 1) {
        $cutoff = date('Y-m-d H:i:s', strtotime('-' . VISITS_KEEP_MONTHS . ' months'));
        $del = $conn->prepare("DELETE FROM visit_logs WHERE visit_date < ?");
        $del->bind_param('s', $cutoff);
        $del->execute();
        $del->close();
    }
} catch (Throwable $e) {
    echo json_encode(['success' => false, 'error' => 'Błąd zapisu']);
}

if (isset($conn)) {
    $conn->close();
}

// Dodaje kolumny klucza wizyty, źródła i oznaczenia właściciela (raz, przy pierwszym zapisie)
function ensureVisitColumns($conn) {
    try {
        $res = $conn->query("SHOW COLUMNS FROM visit_logs LIKE 'visit_key'");
        if ($res && $res->num_rows > 0) {
            return true;
        }
        return (bool)$conn->query(
            "ALTER TABLE visit_logs
             ADD COLUMN visit_key VARCHAR(32) NOT NULL DEFAULT '',
             ADD COLUMN source VARCHAR(120) NOT NULL DEFAULT '',
             ADD COLUMN is_owner TINYINT(1) NOT NULL DEFAULT 0,
             ADD KEY visit_key (visit_key)"
        );
    } catch (Throwable $e) {
        // Bez nowych kolumn zapis działa jak dawniej
        return false;
    }
}

function detectBrowser($ua) {
    if (preg_match('/Edg/i', $ua)) return 'Edge';
    if (preg_match('/Chrome/i', $ua)) return 'Chrome';
    if (preg_match('/Firefox/i', $ua)) return 'Firefox';
    if (preg_match('/Safari/i', $ua)) return 'Safari';
    if (preg_match('/MSIE|Trident/i', $ua)) return 'IE';
    if (preg_match('/Opera|OPR/i', $ua)) return 'Opera';
    return 'Unknown';
}

function detectOS($ua) {
    if (preg_match('/iPhone|iPad|iPod/i', $ua)) return 'iOS';
    if (preg_match('/Android/i', $ua)) return 'Android';
    if (preg_match('/Windows NT 10/i', $ua)) return 'Windows 10/11';
    if (preg_match('/Windows/i', $ua)) return 'Windows';
    if (preg_match('/Mac OS X/i', $ua)) return 'macOS';
    if (preg_match('/Linux/i', $ua)) return 'Linux';
    return 'Unknown';
}

function extractLanguage($acceptLang) {
    if (preg_match('/^([a-z]{2})/i', $acceptLang, $matches)) {
        return strtolower($matches[1]);
    }
    return 'unknown';
}
