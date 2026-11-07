<?php
// log_event.php - anonimowe liczniki użycia funkcji (widać je w stats.php)
//
// Zapisuje tylko dzień, nazwę zdarzenia z listy w usage_events.php i to, czy
// wejście jest z urządzenia albo sieci właściciela. Bez adresu IP, przeglądarki,
// treści i danych dziecka. Liczniki starsze niż 25 miesięcy są usuwane.

error_reporting(E_ALL);
ini_set('display_errors', 0);
header('Content-Type: application/json; charset=utf-8');

const OWNER_COOKIE = 'obiady_wlasciciel';
const COUNTS_KEEP_MONTHS = 25;
const MAX_EVENTS = 40;

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false]);
    exit;
}

$data = json_decode(file_get_contents('php://input'), true);
$events = is_array($data) && is_array($data['events'] ?? null) ? array_slice($data['events'], 0, MAX_EVENTS) : [];
$page = is_array($data) ? (string)($data['page'] ?? '') : '';

$known = require __DIR__ . '/usage_events.php';
$names = [];
foreach ($events as $event) {
    if (is_string($event) && isset($known[$event])) {
        $names[$event] = true;
    }
}
// Kopie testowe strony nie psują liczników
if (!$names || preg_match('#/(test\d*|new)(/|$)#i', $page)) {
    echo json_encode(['success' => true, 'counted' => 0]);
    exit;
}

require_once __DIR__ . '/db_config.php';
if (!isset($conn) || !$conn) {
    echo json_encode(['success' => false]);
    exit;
}

$owner = (!empty($_COOKIE[OWNER_COOKIE]) || in_array(anonymizedIp(), ownNetworks(), true)) ? 1 : 0;
$day = (new DateTime('now', new DateTimeZone('Europe/Warsaw')))->format('Y-m-d');

try {
    $conn->query("CREATE TABLE IF NOT EXISTS usage_counts (
        day DATE NOT NULL,
        event VARCHAR(40) NOT NULL,
        owner TINYINT(1) NOT NULL DEFAULT 0,
        hits INT UNSIGNED NOT NULL DEFAULT 0,
        PRIMARY KEY (day, event, owner)
    ) DEFAULT CHARSET=utf8mb4");

    $stmt = $conn->prepare("INSERT INTO usage_counts (day, event, owner, hits) VALUES (?, ?, ?, 1)
        ON DUPLICATE KEY UPDATE hits = hits + 1");
    $counted = 0;
    foreach (array_keys($names) as $event) {
        $stmt->bind_param('ssi', $day, $event, $owner);
        if ($stmt->execute()) $counted++;
    }
    $stmt->close();

    if (random_int(1, 50) === 1) {
        $cutoff = (new DateTime('now', new DateTimeZone('Europe/Warsaw')))->modify('-' . COUNTS_KEEP_MONTHS . ' months')->format('Y-m-d');
        $del = $conn->prepare("DELETE FROM usage_counts WHERE day < ?");
        $del->bind_param('s', $cutoff);
        $del->execute();
        $del->close();
    }
    echo json_encode(['success' => true, 'counted' => $counted]);
} catch (Throwable $e) {
    echo json_encode(['success' => false]);
}
$conn->close();

function anonymizedIp() {
    $parts = explode('.', $_SERVER['REMOTE_ADDR'] ?? '');
    if (count($parts) !== 4) return '';
    $parts[3] = '0';
    return implode('.', $parts);
}

// Twoje sieci ze stats_config.php (hasło zostaje w zasięgu tej funkcji)
function ownNetworks() {
    if (!file_exists(__DIR__ . '/stats_config.php')) return [];
    $stats_own_networks = [];
    require __DIR__ . '/stats_config.php';
    return array_values(array_map('strval', (array)$stats_own_networks));
}
