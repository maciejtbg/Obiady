<?php
// stats.php - statystyki wizyt (dla właściciela strony)

require_once __DIR__ . '/db_config.php';
require_once __DIR__ . '/stats_lib.php';
require_once __DIR__ . '/visitor_lib.php';
$usageEvents = require __DIR__ . '/usage_events.php';

// Hasło i Twoje sieci są w stats_config.php, którego nie ma w repozytorium (wzór:
// stats_config.example.php). Hasło tylko z formularza (POST): w adresie strony
// zostawałoby w historii przeglądarki i w logach serwera.
$stats_password = '';
$stats_own_networks = [];
if (file_exists(__DIR__ . '/stats_config.php')) {
    require __DIR__ . '/stats_config.php';
}
$entered = isset($_POST['password']) ? (string)$_POST['password'] : '';

if ($stats_password === '' || !hash_equals((string)$stats_password, $entered)) {
    ?>
    <!DOCTYPE html>
    <html lang="pl">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <meta name="robots" content="noindex">
        <title>Statystyki - Wymagane hasło</title>
        <style>
            body { font-family: Arial; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #f0f0f0; }
            form { background: white; padding: 30px; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); }
            input { padding: 10px; margin: 10px 0; width: 200px; }
            button { padding: 10px 20px; background: #1f9d63; color: white; border: none; cursor: pointer; }
        </style>
    </head>
    <body>
        <form method="post">
            <h2>🔒 Statystyki</h2>
            <input type="password" name="password" placeholder="Hasło" required>
            <br>
            <button type="submit">Zaloguj</button>
        </form>
    </body>
    </html>
    <?php
    exit;
}

// Urządzenie, na którym zalogowano się do statystyk, jest oznaczane jako urządzenie
// właściciela: log_visit.php zapisuje jego wejścia jako „Ty” (is_owner).
visitor_set_owner_cookie();

if (!$conn) {
    echo '<p style="color: red;">Błąd połączenia z bazą danych</p>';
    exit;
}

$tableCheck = $conn->query("SHOW TABLES LIKE 'visit_logs'");
if (!$tableCheck || $tableCheck->num_rows === 0) {
    echo '<p style="color: orange;">Tabela visit_logs nie istnieje. Wykonaj SQL z pliku create_visit_logs.sql</p>';
    exit;
}

// log_visit.php zapisuje visit_date w strefie PHP serwera, a js_errors używa NOW() bazy
$storedTz = new DateTimeZone(date_default_timezone_get());
$offsetRow = $conn->query("SELECT TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(), NOW()) AS off");
$offset = $offsetRow ? (int)round(((int)$offsetRow->fetch_assoc()['off']) / 60) * 60 : 0;
$dbTz = new DateTimeZone(sprintf('%s%02d:%02d', $offset < 0 ? '-' : '+', intdiv(abs($offset), 3600), intdiv(abs($offset) % 3600, 60)));

$now = new DateTimeImmutable('now', new DateTimeZone('Europe/Warsaw'));
$cutoff = $now->modify('-400 days')->setTimezone($storedTz)->format('Y-m-d H:i:s');
$rows = [];
$res = $conn->query("SELECT * FROM visit_logs WHERE visit_date >= '" . $conn->real_escape_string($cutoff) . "' ORDER BY id");
if ($res) {
    while ($row = $res->fetch_assoc()) $rows[] = $row;
}

$oldest = null;
$totalRows = 0;
$info = $conn->query("SELECT MIN(visit_date) AS oldest, COUNT(*) AS total FROM visit_logs");
if ($info && ($i = $info->fetch_assoc()) && $i['oldest']) {
    $oldest = (new DateTimeImmutable($i['oldest'], $storedTz))->setTimezone(new DateTimeZone('Europe/Warsaw'));
    $totalRows = (int)$i['total'];
}

$errors = [];
$errorsTable = $conn->query("SHOW TABLES LIKE 'js_errors'");
if ($errorsTable && $errorsTable->num_rows > 0) {
    $res = $conn->query("SELECT kind, message, source, line, col, stack, version, browser, os, device, occurrences, first_seen, last_seen
        FROM js_errors WHERE last_seen >= DATE_SUB(NOW(), INTERVAL 30 DAY) ORDER BY last_seen DESC LIMIT 50");
    if ($res) {
        while ($row = $res->fetch_assoc()) $errors[] = $row;
    }
}

// Anonimowe liczniki funkcji (log_event.php)
$usageRows = [];
$usageTable = $conn->query("SHOW TABLES LIKE 'usage_counts'");
if ($usageTable && $usageTable->num_rows > 0) {
    $usageSince = $now->modify('-400 days')->format('Y-m-d');
    $res = $conn->query("SELECT day, event, owner, hits FROM usage_counts WHERE day >= '" . $conn->real_escape_string($usageSince) . "'");
    if ($res) {
        while ($row = $res->fetch_assoc()) $usageRows[] = $row;
    }
}

$ip = $_SERVER['REMOTE_ADDR'] ?? '';
$parts = explode('.', $ip);
if (count($parts) === 4) {
    $parts[3] = '0';
    $ip = implode('.', $parts);
}
$ownNetworks = array_values(array_filter(array_map('strval', (array)$stats_own_networks)));

// Wgrane jadłospisy (wspólna lista) i dziennik prób wgrania (convert.php).
// UNIX_TIMESTAMP zamienia czas bazy (strefa USA) na uniwersalny.
$history = [];
$res = $conn->query("SELECT id, filename, UNIX_TIMESTAMP(upload_date) AS upload_ts, converted_text FROM menu_history ORDER BY id DESC LIMIT 200");
if ($res) {
    while ($row = $res->fetch_assoc()) $history[] = $row;
}
$uploadRows = [];
$uploadTable = $conn->query("SHOW TABLES LIKE 'upload_logs'");
if ($uploadTable && $uploadTable->num_rows > 0) {
    $uploadSince = gmdate('Y-m-d H:i:s', strtotime('-400 days'));
    $res = $conn->query("SELECT * FROM upload_logs WHERE uploaded_utc >= '" . $conn->real_escape_string($uploadSince) . "' ORDER BY id");
    if ($res) {
        while ($row = $res->fetch_assoc()) $uploadRows[] = $row;
    }
}

$report = stats_build($rows, [
    'ownNetworks' => $ownNetworks,
    'storedTz' => $storedTz,
    'now' => $now,
]);

echo stats_render([
    'report' => $report,
    'uploads' => stats_uploads_build($history, $uploadRows, $report, $now),
    'errors' => $errors,
    'usage' => stats_usage_build($usageRows, $usageEvents, $now),
    'usageEvents' => $usageEvents,
    'dbTz' => $dbTz,
    'ownNetworks' => $ownNetworks,
    'currentNetwork' => $ip,
    'deviceMarked' => true,
    'oldest' => $oldest,
    'totalRows' => $totalRows,
]);

$conn->close();
