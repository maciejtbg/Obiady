<?php
// convert.php - przyjmuje plik jadłospisu i zwraca dni z daniami dla script.js
//
// Rozpoznawanie formatu i układu pliku jest w menu_parser.php (DOCX, tekst,
// tabele z PDF i OCR), a konwersje przez usługi zewnętrzne (DOC, PDF, skany,
// zdjęcia) w menu_services.php. Wynik dla tego samego pliku zapamiętujemy
// w cache/, bo zwykle wszyscy rodzice wgrywają ten sam jadłospis, a darmowe
// usługi mają miesięczne limity.
//
// Każda próba wgrania trafia do dziennika upload_logs (statystyki w stats.php):
// plik (nazwa, rozmiar, odcisk SHA-1 do porównania wersji), wynik albo powód
// błędu, czas przetwarzania i kto wgrywał (klucz wizyty, właściciel, IP bez
// końcówki, przeglądarka, system). RODO: wpisy starsze niż 13 miesięcy są usuwane.

// Nagłówki CORS - muszą być na samym początku
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Content-Type: application/json; charset=utf-8');

require_once __DIR__ . '/menu_services.php';
require_once __DIR__ . '/visitor_lib.php';

const UPLOADS_KEEP_MONTHS = 13;

// Sprawdzenie czy plik db_config.php istnieje
$dbConfigExists = file_exists('db_config.php');
if ($dbConfigExists) {
    require_once 'db_config.php';
}

// Dziennik tej próby; zapisuje go logUpload() na końcu żądania, także po błędzie krytycznym
$uploadLog = [
    'status' => 'awaria',
    'error' => '',
    'filename' => '',
    'size' => 0,
    'sha1' => '',
    'cache' => 0,
    'historyId' => null,
    'month' => null,
    'year' => null,
    'days' => null,
    'warnings' => '',
    'format' => '',
    'started' => microtime(true),
];
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
    register_shutdown_function('logUpload');
}

if (!isset($_FILES['file']) || $_FILES['file']['error'] !== UPLOAD_ERR_OK) {
    $uploadLog['status'] = 'blad';
    $uploadLog['error'] = describeUploadError();
    if (isset($_FILES['file']['name'])) $uploadLog['filename'] = (string)$_FILES['file']['name'];
    echo json_encode([
        'Successful' => false,
        'Error' => 'Plik nie został przesłany lub wystąpił błąd podczas przesyłania.'
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

$tmpFile = $_FILES['file']['tmp_name'];
$filename = $_FILES['file']['name'];
$fileSha1 = sha1_file($tmpFile);
$uploadLog['filename'] = (string)$filename;
$uploadLog['size'] = (int)filesize($tmpFile);
$uploadLog['sha1'] = (string)$fileSha1;

// Zmiana tej wersji unieważnia zapamiętane wyniki po poprawkach parsera
const MENU_CACHE_VERSION = 'v3';
$cacheDir = __DIR__ . '/cache';
$cacheFile = $cacheDir . '/' . $fileSha1 . '-' . MENU_CACHE_VERSION . '.json';

if (is_file($cacheFile)) {
    $jsonResult = file_get_contents($cacheFile);
    echo $jsonResult;
    $uploadLog['cache'] = 1;
    noteResult($jsonResult);
    $uploadLog['historyId'] = saveConversionToHistory($dbConfigExists, $filename, $jsonResult);
    exit;
}

$conversion = ms_convert_menu($tmpFile, ms_load_keys());

if ($conversion['result'] !== null) {
    $jsonResult = json_encode($conversion['result'], JSON_UNESCAPED_UNICODE);
    if (is_dir($cacheDir) || @mkdir($cacheDir, 0755)) {
        if (!is_file($cacheDir . '/.htaccess')) {
            @file_put_contents($cacheDir . '/.htaccess', "<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n");
        }
        @file_put_contents($cacheFile, $jsonResult);
    }
} elseif ($conversion['legacyText'] !== null) {
    // Ostatnia deska ratunku: surowy tekst rozpozna stary parser w script.js
    $jsonResult = json_encode(['Successful' => true, 'TextResult' => $conversion['legacyText']], JSON_UNESCAPED_UNICODE);
} else {
    $uploadLog['status'] = 'blad';
    $uploadLog['error'] = (string)$conversion['error'];
    // Log: kolejne próby konwersji (bez kluczy), widoczne w trybie debugowania strony
    echo json_encode(['Successful' => false, 'Error' => $conversion['error'], 'Log' => $conversion['log']], JSON_UNESCAPED_UNICODE);
    exit;
}

// Zwróć wynik konwersji do frontendu
echo $jsonResult;
noteResult($jsonResult);

// Zapis do bazy danych (tylko jeśli db_config.php istnieje)
$uploadLog['historyId'] = saveConversionToHistory($dbConfigExists, $filename, $jsonResult);

// =================================================================
// FUNKCJE POMOCNICZE
// =================================================================

/**
 * Zapisuje wynik konwersji (pełny JSON) do tabeli menu_history,
 * dokładnie tak samo niezależnie od tego, czy wynik pochodzi
 * z lokalnego parsera tabel, czy z Cloudmersive. Zwraca id wpisu albo null.
 */
function saveConversionToHistory($dbConfigExists, $filename, $jsonResult) {
    global $conn;

    if (!$dbConfigExists || !isset($conn) || !$conn) {
        return null;
    }

    $id = null;
    try {
        $tableCheck = $conn->query("SHOW TABLES LIKE 'menu_history'");

        if ($tableCheck && $tableCheck->num_rows > 0) {
            $stmt = $conn->prepare("INSERT INTO menu_history (filename, converted_text) VALUES (?, ?)");

            if ($stmt !== false) {
                // WAŻNE: Zapisujemy cały JSON (nie tylko sam tekst) bo parseMenu()
                // w script.js oczekuje pełnego obiektu (Successful + Format/Days lub TextResult)
                $stmt->bind_param("ss", $filename, $jsonResult);

                if ($stmt->execute()) {
                    $id = (int)$conn->insert_id;
                } else {
                    error_log('Błąd zapisu do bazy: ' . $stmt->error);
                }

                $stmt->close();
            }
        }
    } catch (Throwable $e) {
        error_log('Błąd zapisu do bazy: ' . $e->getMessage());
    }
    return $id;
}

// Udane wczytanie: miesiąc, liczba dni i uwagi parsera do dziennika
function noteResult($jsonResult) {
    global $uploadLog;
    $uploadLog['status'] = 'ok';
    $data = json_decode((string)$jsonResult, true);
    if (!is_array($data)) return;
    if (!empty($data['Month'])) $uploadLog['month'] = (int)$data['Month'];
    if (!empty($data['Year'])) $uploadLog['year'] = (int)$data['Year'];
    if (isset($data['Days']) && is_array($data['Days'])) $uploadLog['days'] = count($data['Days']);
    $uploadLog['format'] = isset($data['TextResult']) ? 'tekst' : (string)($data['Format'] ?? '');
    if (!empty($data['Warnings']) && is_array($data['Warnings'])) {
        $uploadLog['warnings'] = substr(implode(' | ', array_map('strval', $data['Warnings'])), 0, 500);
    }
}

function describeUploadError() {
    $code = $_FILES['file']['error'] ?? null;
    if ($code === null) {
        $length = (int)($_SERVER['CONTENT_LENGTH'] ?? 0);
        return $length > 0 ? 'Plik za duży dla serwera (' . str_replace('.', ',', (string)round($length / 1048576, 1)) . ' MB).' : 'Brak pliku w zapytaniu.';
    }
    $messages = [
        UPLOAD_ERR_INI_SIZE => 'Plik za duży dla serwera.',
        UPLOAD_ERR_FORM_SIZE => 'Plik za duży.',
        UPLOAD_ERR_PARTIAL => 'Plik dotarł tylko częściowo (przerwane połączenie).',
        UPLOAD_ERR_NO_FILE => 'Nie wybrano pliku.',
        UPLOAD_ERR_NO_TMP_DIR => 'Serwer nie ma katalogu tymczasowego.',
        UPLOAD_ERR_CANT_WRITE => 'Serwer nie zapisał pliku.',
        UPLOAD_ERR_EXTENSION => 'Serwer zablokował plik.',
    ];
    return $messages[$code] ?? ('Błąd odbioru pliku (kod ' . (int)$code . ').');
}

// Zapis próby do upload_logs na samym końcu żądania (także po błędzie krytycznym)
function logUpload() {
    global $uploadLog, $conn;
    if (!isset($conn) || !$conn) return;

    if ($uploadLog['status'] === 'awaria') {
        $fatal = error_get_last();
        $uploadLog['error'] = $fatal
            ? 'Błąd serwera: ' . preg_replace('#[A-Za-z]:\\\\[^ ]*|/[^ ]*/#', '', (string)$fatal['message'])
            : 'Przetwarzanie przerwane bez odpowiedzi.';
    }

    $ext = strtolower(pathinfo($uploadLog['filename'], PATHINFO_EXTENSION));
    $visitKey = (string)($_POST['visit'] ?? '');
    if (!preg_match('/^[a-f0-9]{8,32}$/', $visitKey)) $visitKey = '';
    $ua = (string)($_SERVER['HTTP_USER_AGENT'] ?? '');

    $row = [
        'uploaded_utc' => gmdate('Y-m-d H:i:s'),
        'filename' => substr($uploadLog['filename'], 0, 255),
        'ext' => substr($ext, 0, 10),
        'file_size' => (int)$uploadLog['size'],
        'file_sha1' => (string)$uploadLog['sha1'],
        'status' => $uploadLog['status'],
        'error' => substr((string)$uploadLog['error'], 0, 300),
        'from_cache' => (int)$uploadLog['cache'],
        'history_id' => $uploadLog['historyId'],
        'menu_month' => $uploadLog['month'],
        'menu_year' => $uploadLog['year'],
        'days_count' => $uploadLog['days'],
        'warnings' => (string)$uploadLog['warnings'],
        'format' => substr((string)$uploadLog['format'], 0, 20),
        'duration_ms' => (int)round((microtime(true) - $uploadLog['started']) * 1000),
        'visit_key' => $visitKey,
        'is_owner' => visitor_is_owner() ? 1 : 0,
        'ip_anonymized' => substr(visitor_anon_ip(), 0, 45),
        'browser' => visitor_browser($ua),
        'os' => visitor_os($ua),
    ];

    try {
        $conn->query("CREATE TABLE IF NOT EXISTS upload_logs (
            id INT AUTO_INCREMENT PRIMARY KEY,
            uploaded_utc DATETIME NOT NULL,
            filename VARCHAR(255) NOT NULL DEFAULT '',
            ext VARCHAR(10) NOT NULL DEFAULT '',
            file_size INT NOT NULL DEFAULT 0,
            file_sha1 CHAR(40) NOT NULL DEFAULT '',
            status VARCHAR(10) NOT NULL,
            error VARCHAR(300) NOT NULL DEFAULT '',
            from_cache TINYINT(1) NOT NULL DEFAULT 0,
            history_id INT NULL,
            menu_month TINYINT NULL,
            menu_year SMALLINT NULL,
            days_count TINYINT NULL,
            warnings VARCHAR(500) NOT NULL DEFAULT '',
            format VARCHAR(20) NOT NULL DEFAULT '',
            duration_ms INT NOT NULL DEFAULT 0,
            visit_key VARCHAR(32) NOT NULL DEFAULT '',
            is_owner TINYINT(1) NOT NULL DEFAULT 0,
            ip_anonymized VARCHAR(45) NOT NULL DEFAULT '',
            browser VARCHAR(20) NOT NULL DEFAULT '',
            os VARCHAR(20) NOT NULL DEFAULT '',
            KEY uploaded_utc (uploaded_utc),
            KEY history_id (history_id)
        ) DEFAULT CHARSET=utf8mb4");

        $columns = array_keys($row);
        $stmt = $conn->prepare('INSERT INTO upload_logs (' . implode(', ', $columns) . ') VALUES ('
            . implode(', ', array_fill(0, count($columns), '?')) . ')');
        $types = '';
        $values = [];
        foreach ($row as $value) {
            $types .= is_int($value) ? 'i' : 's';
            $values[] = $value;
        }
        $stmt->bind_param($types, ...$values);
        $stmt->execute();
        $stmt->close();

        $cutoff = gmdate('Y-m-d H:i:s', strtotime('-' . UPLOADS_KEEP_MONTHS . ' months'));
        $del = $conn->prepare("DELETE FROM upload_logs WHERE uploaded_utc < ?");
        $del->bind_param('s', $cutoff);
        $del->execute();
        $del->close();
    } catch (Throwable $e) {
        error_log('Dziennik wgrań: ' . $e->getMessage());
    }
    $conn->close();
}
