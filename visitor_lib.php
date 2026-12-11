<?php
// visitor_lib.php - wspólne funkcje statystyk (log_visit.php, log_event.php, convert.php):
// adres IP z wyzerowaną końcówką, przeglądarka i system z User-Agent oraz rozpoznanie
// właściciela strony (ciasteczko po zalogowaniu do stats.php albo jego sieć).

if (basename($_SERVER['SCRIPT_FILENAME'] ?? '') === basename(__FILE__)) {
    http_response_code(404);
    exit;
}

const VISITOR_OWNER_COOKIE = 'obiady_wlasciciel';

function visitor_anon_ip() {
    $ip = $_SERVER['REMOTE_ADDR'] ?? '';
    $parts = explode('.', $ip);
    if (count($parts) !== 4) return $ip;
    $parts[3] = '0';
    return implode('.', $parts);
}

// Twoje sieci ze stats_config.php (hasło zostaje w zasięgu tej funkcji)
function visitor_own_networks() {
    if (!file_exists(__DIR__ . '/stats_config.php')) return [];
    $stats_own_networks = [];
    require __DIR__ . '/stats_config.php';
    return array_values(array_map('strval', (array)$stats_own_networks));
}

function visitor_has_owner_cookie() {
    return !empty($_COOKIE[VISITOR_OWNER_COOKIE]);
}

function visitor_is_owner() {
    return visitor_has_owner_cookie() || in_array(visitor_anon_ip(), visitor_own_networks(), true);
}

function visitor_browser($ua) {
    if (preg_match('/Edg/i', $ua)) return 'Edge';
    if (preg_match('/Chrome/i', $ua)) return 'Chrome';
    if (preg_match('/Firefox/i', $ua)) return 'Firefox';
    if (preg_match('/Safari/i', $ua)) return 'Safari';
    if (preg_match('/MSIE|Trident/i', $ua)) return 'IE';
    if (preg_match('/Opera|OPR/i', $ua)) return 'Opera';
    return 'Unknown';
}

function visitor_os($ua) {
    if (preg_match('/iPhone|iPad|iPod/i', $ua)) return 'iOS';
    if (preg_match('/Android/i', $ua)) return 'Android';
    if (preg_match('/Windows NT 10/i', $ua)) return 'Windows 10/11';
    if (preg_match('/Windows/i', $ua)) return 'Windows';
    if (preg_match('/Mac OS X/i', $ua)) return 'macOS';
    if (preg_match('/Linux/i', $ua)) return 'Linux';
    return 'Unknown';
}

// Odświeża ciasteczko właściciela (przeglądarki trzymają je najwyżej około 400 dni)
function visitor_set_owner_cookie() {
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    setcookie(VISITOR_OWNER_COOKIE, '1', [
        'expires' => time() + 400 * 86400,
        'path' => rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/')), '/') . '/',
        'secure' => $https,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}
