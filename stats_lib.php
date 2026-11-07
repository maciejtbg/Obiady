<?php
// stats_lib.php - liczenie i wyświetlanie statystyk wizyt (używa go stats.php).
// Osobny plik, żeby dało się go sprawdzić na danych testowych bez bazy.

if (basename($_SERVER['SCRIPT_FILENAME'] ?? '') === basename(__FILE__)) {
    http_response_code(404);
    exit;
}

const STATS_SHORT_VISIT = 10; // sekundy

function stats_h($s) {
    return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
}

// Starsze wpisy rozpoznawały Androida jako Linux, a iPhone'a jako macOS
function stats_os_label($os, $device) {
    $mobile = ($device === 'mobile' || $device === 'tablet');
    if ($os === 'Linux' && $mobile) return 'Android';
    if ($os === 'macOS' && $mobile) return 'iOS';
    return (string)$os;
}

function stats_device_kind($device) {
    $kinds = ['mobile' => 'telefon', 'tablet' => 'tablet', 'desktop' => 'komputer'];
    return $kinds[$device] ?? 'urządzenie';
}

// Telefon z włączonym „widokiem komputerowym” udaje komputer z Linuksem;
// zdradza go wąski ekran
function stats_device_type($device, $screen) {
    if ($device === 'desktop' && preg_match('/^(\d+)x\d+$/', (string)$screen, $m) && (int)$m[1] > 0 && (int)$m[1] < 600) {
        return 'mobile';
    }
    return (string)$device;
}

function stats_source_label($s) {
    if ($s === '') return 'Bez informacji (wpisany adres, zakładka, link z komunikatora lub maila)';
    if ($s === 'ikona') return 'Ikona na ekranie (zainstalowana aplikacja)';
    if ($s === 'ta strona') return 'Odświeżenie lub przejście w obrębie strony';
    if (preg_match('/(^|\.)(facebook|fb)\.com$/', $s)) return 'Facebook / Messenger (' . $s . ')';
    if (preg_match('/(^|\.)messenger\.com$/', $s)) return 'Messenger (' . $s . ')';
    if (preg_match('/(^|\.)google\.[a-z.]+$/', $s)) return 'Google (' . $s . ')';
    if (preg_match('/librus|vulcan|edupage|mobidziennik/', $s)) return 'Dziennik elektroniczny (' . $s . ')';
    if (preg_match('/mail|poczta|outlook|(^|\.)wp\.pl$|onet|interia|(^|\.)o2\.pl$/', $s)) return 'Poczta (' . $s . ')';
    return $s;
}

/**
 * Zamienia wiersze visit_logs na zestawienia.
 * $opts: ownNetworks (adresy IP z wyzerowaną końcówką), storedTz (strefa, w której
 * log_visit.php zapisuje visit_date), now (DateTimeImmutable w strefie polskiej).
 */
function stats_build(array $rows, array $opts) {
    $pl = new DateTimeZone('Europe/Warsaw');
    $now = $opts['now'];
    $own = array_flip($opts['ownNetworks'] ?? []);
    $today = $now->format('Y-m-d');
    $since30 = $now->modify('-30 days');
    $since365 = $now->modify('-365 days');

    $months = [];
    $cursor = $now->modify('first day of this month');
    for ($i = 0; $i < 13; $i++) {
        $months[$cursor->format('Y-m')] = ['inni' => 0, 'fps' => [], 'ty' => 0, 'testy' => 0];
        $cursor = $cursor->modify('-1 month');
    }

    $report = [
        'last30' => ['inni' => 0, 'fps' => [], 'ty' => 0],
        'todayOthers' => 0,
        'groups' => ['inni' => 0, 'ty' => 0, 'testy' => 0, 'boty' => 0],
        'devices' => [],
        'partOfMonth' => ['1-10' => 0, '11-20' => 0, '21-31' => 0],
        'weekday' => array_fill(1, 7, 0),
        'dayTime' => ['rano (6-12)' => 0, 'popołudnie (12-18)' => 0, 'wieczór (18-24)' => 0, 'noc (0-6)' => 0],
        'systems' => [],
        'browsers' => [],
        'kinds' => [],
        'sources' => [],
        'sourcesSince' => null,
        'durations' => [],
        'recent' => [],
        'keyed30' => 0,
        'short30' => 0,
    ];

    foreach ($rows as $r) {
        $key = (string)($r['visit_key'] ?? '');
        $time = (int)($r['time_on_page'] ?? 0);
        $scroll = (int)($r['scroll_depth'] ?? 0);
        // Starsza wersja skryptu zapisywała do 3 wierszy na wejście (otwarcie, po 30 s,
        // zamknięcie); otwarcie to wiersz bez czasu i przewinięcia. Nowa: 1 wiersz z kluczem.
        if ($key === '' && ($time !== 0 || $scroll !== 0)) continue;
        try {
            $t = (new DateTimeImmutable((string)$r['visit_date'], $opts['storedTz']))->setTimezone($pl);
        } catch (Exception $e) {
            continue;
        }

        $page = (string)($r['page'] ?? '');
        $device = stats_device_type((string)($r['device_type'] ?? ''), $r['screen_resolution'] ?? '');
        if (($r['screen_resolution'] ?? '') === 'Unknown' && $device === 'Unknown') {
            $group = 'boty';
        } elseif (preg_match('#/(test\d*|new)(/|$)#i', $page)) {
            $group = 'testy';
        } elseif (!empty($r['is_owner']) || isset($own[(string)($r['ip_anonymized'] ?? '')])) {
            $group = 'ty';
        } else {
            $group = 'inni';
        }
        $report['groups'][$group]++;

        $os = stats_os_label((string)($r['os'] ?? ''), $device);
        $fp = implode('|', [$os, $r['browser'] ?? '', $r['screen_resolution'] ?? '', $r['language'] ?? '', $r['isp'] ?? '']);
        $month = $t->format('Y-m');
        if (isset($months[$month])) {
            if ($group === 'inni') {
                $months[$month]['inni']++;
                $months[$month]['fps'][$fp] = true;
            } elseif ($group === 'ty' || $group === 'testy') {
                $months[$month][$group]++;
            }
        }
        if ($t >= $since30) {
            if ($group === 'inni') {
                $report['last30']['inni']++;
                $report['last30']['fps'][$fp] = true;
            } elseif ($group === 'ty') {
                $report['last30']['ty']++;
            }
        }
        if ($group !== 'inni') continue;
        if ($t->format('Y-m-d') === $today) $report['todayOthers']++;
        if ($key !== '' && $t >= $since30) {
            $report['keyed30']++;
            if ($time < STATS_SHORT_VISIT) $report['short30']++;
        }

        $source = $key !== '' ? (string)($r['source'] ?? '') : null;
        $report['recent'][] = [
            't' => $t,
            'device' => stats_device_kind($device) . ', ' . $os . ', ' . ($r['browser'] ?? '') . ', ekran ' . ($r['screen_resolution'] ?? ''),
            'place' => trim(($r['isp'] ?? '') . ', ' . ($r['city'] ?? ''), ', '),
            'source' => $source === null ? '' : stats_source_label($source),
            'time' => $key !== '' ? $time : null,
        ];
        if ($t < $since365) continue;

        if (!isset($report['devices'][$fp])) {
            $report['devices'][$fp] = [
                'label' => stats_device_kind($device) . ', ' . $os . ', ' . ($r['browser'] ?? '') . ', ekran ' . ($r['screen_resolution'] ?? ''),
                'isp' => (string)($r['isp'] ?? ''),
                'cities' => [],
                'visits' => 0,
                'days' => [],
                'first' => $t,
                'last' => $t,
            ];
        }
        $d = &$report['devices'][$fp];
        $d['visits']++;
        $d['days'][$t->format('Y-m-d')] = true;
        $city = (string)($r['city'] ?? '');
        if ($city !== '' && $city !== 'Unknown') $d['cities'][$city] = ($d['cities'][$city] ?? 0) + 1;
        if ($t < $d['first']) $d['first'] = $t;
        if ($t > $d['last']) $d['last'] = $t;
        unset($d);

        $day = (int)$t->format('j');
        $report['partOfMonth'][$day <= 10 ? '1-10' : ($day <= 20 ? '11-20' : '21-31')]++;
        $report['weekday'][(int)$t->format('N')]++;
        $hour = (int)$t->format('G');
        $slot = $hour < 6 ? 'noc (0-6)' : ($hour < 12 ? 'rano (6-12)' : ($hour < 18 ? 'popołudnie (12-18)' : 'wieczór (18-24)'));
        $report['dayTime'][$slot]++;
        $report['systems'][$os] = ($report['systems'][$os] ?? 0) + 1;
        $browser = (string)($r['browser'] ?? '');
        $report['browsers'][$browser] = ($report['browsers'][$browser] ?? 0) + 1;
        $kind = stats_device_kind($device);
        $report['kinds'][$kind] = ($report['kinds'][$kind] ?? 0) + 1;
        if ($source !== null) {
            $label = stats_source_label($source);
            $report['sources'][$label] = ($report['sources'][$label] ?? 0) + 1;
            if ($report['sourcesSince'] === null || $t < $report['sourcesSince']) $report['sourcesSince'] = $t;
            if ($time > 0) $report['durations'][] = $time;
        }
    }

    foreach ($months as $m => $row) {
        $months[$m]['devices'] = count($row['fps']);
        unset($months[$m]['fps']);
    }
    $report['months'] = $months;
    $report['last30']['devices'] = count($report['last30']['fps']);
    unset($report['last30']['fps']);

    foreach ($report['devices'] as $fp => $d) {
        arsort($d['cities']);
        $report['devices'][$fp]['days'] = count($d['days']);
        $report['devices'][$fp]['cities'] = array_slice(array_keys($d['cities']), 0, 2);
    }
    $devices = array_values($report['devices']);
    usort($devices, function ($a, $b) {
        if ($a['days'] !== $b['days']) return $b['days'] - $a['days'];
        return $b['last'] <=> $a['last'];
    });
    $report['devices'] = $devices;
    $report['recent'] = array_slice(array_reverse($report['recent']), 0, 20);
    arsort($report['systems']);
    arsort($report['browsers']);
    arsort($report['kinds']);
    arsort($report['sources']);
    sort($report['durations']);
    return $report;
}

/**
 * Liczniki z usage_counts: dla każdego zdarzenia liczba wizyt innych osób
 * (30 dni, 12 miesięcy) i Twoich (12 miesięcy). $rows: day, event, owner, hits.
 */
function stats_usage_build(array $rows, array $events, DateTimeImmutable $now) {
    $since30 = $now->modify('-30 days')->format('Y-m-d');
    $since365 = $now->modify('-365 days')->format('Y-m-d');
    $out = ['events' => [], 'since' => null];
    foreach ($events as $name => $info) {
        $out['events'][$name] = ['inni30' => 0, 'inni365' => 0, 'ty365' => 0];
    }
    foreach ($rows as $r) {
        $name = (string)$r['event'];
        if (!isset($out['events'][$name])) continue;
        $day = (string)$r['day'];
        $hits = (int)$r['hits'];
        if ($out['since'] === null || $day < $out['since']) $out['since'] = $day;
        if ($day < $since365) continue;
        if (!empty($r['owner'])) {
            $out['events'][$name]['ty365'] += $hits;
            continue;
        }
        $out['events'][$name]['inni365'] += $hits;
        if ($day >= $since30) $out['events'][$name]['inni30'] += $hits;
    }
    return $out;
}

function stats_date_pl($ymd) {
    $parts = explode('-', (string)$ymd);
    return count($parts) === 3 ? $parts[2] . '.' . $parts[1] . '.' . $parts[0] : (string)$ymd;
}

// Tabela błędów z js_errors (osobno, bo stoi pod kartą problemów)
function stats_render_errors(array $ctx) {
    $pl = new DateTimeZone('Europe/Warsaw');
    ob_start();
    ?>
    <div class="card">
        <h2>🐞 Błędy na stronie (ostatnie 30 dni)</h2>
        <p class="muted">Zgłaszane automatycznie z przeglądarek (log_error.php). Bez danych dzieci i adresów IP.</p>
        <?php if (!$ctx['errors']): ?>
            <p>W ostatnich 30 dniach żadnych zgłoszeń.</p>
        <?php else:
            $kindLabels = ['blad' => 'błąd', 'promise' => 'błąd (async)', 'obsluzony' => 'złapany w kodzie', 'komunikat' => 'komunikat dla rodzica']; ?>
            <div class="scroll"><table>
                <tr><th>Ostatnio</th><th class="num">Ile razy</th><th>Rodzaj</th><th>Opis</th><th>Miejsce</th><th>Urządzenie</th><th>Wersja</th></tr>
                <?php foreach ($ctx['errors'] as $e):
                    $toPl = function ($s) use ($ctx, $pl) {
                        try {
                            return (new DateTimeImmutable((string)$s, $ctx['dbTz']))->setTimezone($pl)->format('d.m.Y H:i');
                        } catch (Exception $ex) {
                            return (string)$s;
                        }
                    };
                    $source = (string)($e['source'] ?? '');
                    $place = $source !== '' ? $source . ':' . ($e['line'] ?? '') . ':' . ($e['col'] ?? '') : ''; ?>
                <tr>
                    <td><?= stats_h($toPl($e['last_seen'])) ?><br><small>od <?= stats_h($toPl($e['first_seen'])) ?></small></td>
                    <td class="num"><?= (int)$e['occurrences'] ?></td>
                    <td><?= stats_h($kindLabels[$e['kind']] ?? $e['kind']) ?></td>
                    <td><?= stats_h($e['message']) ?>
                        <?php if (!empty($e['stack'])): ?><details><summary>szczegóły</summary><pre><?= stats_h($e['stack']) ?></pre></details><?php endif; ?>
                    </td>
                    <td><?= stats_h($place) ?></td>
                    <td><?= stats_h(($e['browser'] ?? '') . ', ' . ($e['os'] ?? '') . ', ' . ($e['device'] ?? '')) ?></td>
                    <td><?= stats_h($e['version'] ?? '') ?></td>
                </tr>
                <?php endforeach; ?>
            </table></div>
        <?php endif; ?>
    </div>

    <?php
    return ob_get_clean();
}

function stats_month_name($ym) {
    $names = [1 => 'styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
    [$y, $m] = explode('-', $ym);
    return $names[(int)$m] . ' ' . $y;
}

function stats_duration($s) {
    if ($s === null) return '';
    if ($s < 60) return $s . ' s';
    if ($s < 3600) return floor($s / 60) . ' min ' . ($s % 60) . ' s';
    return floor($s / 3600) . ' h ' . floor(($s % 3600) / 60) . ' min';
}

function stats_counter_table($title, array $counter) {
    $html = '<table><tr><th>' . stats_h($title) . '</th><th class="num">Wejścia</th></tr>';
    if (!$counter) $html .= '<tr><td colspan="2" class="muted">Brak danych</td></tr>';
    foreach ($counter as $label => $count) {
        $html .= '<tr><td>' . stats_h($label) . '</td><td class="num">' . (int)$count . '</td></tr>';
    }
    return $html . '</table>';
}

/**
 * $ctx: report (z stats_build), errors (wiersze js_errors), dbTz (strefa bazy, dla js_errors),
 * ownNetworks, currentNetwork, deviceMarked, oldest (DateTimeImmutable|null), totalRows
 */
function stats_render(array $ctx) {
    $ctx['errorsHtml'] = stats_render_errors($ctx);
    $r = $ctx['report'];
    $pl = new DateTimeZone('Europe/Warsaw');
    $fmt = function ($t) { return $t->format('d.m.Y H:i'); };
    ob_start();
    ?>
<!DOCTYPE html>
<html lang="pl">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="robots" content="noindex">
    <title>Statystyki wizyt</title>
    <style>
        body { font-family: Arial, sans-serif; margin: 0; padding: 16px; background: #f5f5f5; color: #222; }
        .container { max-width: 1100px; margin: 0 auto; }
        .card { background: #fff; padding: 16px 20px; margin: 16px 0; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.08); }
        h1 { font-size: 24px; margin: 8px 0; }
        h2 { font-size: 18px; margin: 0 0 8px; }
        .lead, .muted { color: #666; font-size: 13px; }
        .scroll { overflow-x: auto; }
        table { width: 100%; border-collapse: collapse; margin: 8px 0; font-size: 14px; }
        th, td { padding: 8px 10px; text-align: left; border-bottom: 1px solid #e5e5e5; vertical-align: top; }
        th { background: #1f9d63; color: #fff; font-weight: 600; }
        td.num, th.num { text-align: right; white-space: nowrap; }
        tr.empty td { color: #999; }
        tr.alert td { background: #fff4e5; }
        tr.group td { background: #f0f7f3; font-weight: 600; }
        .boxes { display: flex; flex-wrap: wrap; gap: 12px; }
        .stat-box { flex: 1 1 180px; padding: 16px; background: #1f9d63; color: #fff; border-radius: 8px; text-align: center; }
        .stat-box.alt { background: #2f74e0; }
        .stat-box.own { background: #e9ecef; color: #333; }
        .stat-number { font-size: 30px; font-weight: bold; }
        .stat-label { font-size: 13px; opacity: 0.9; }
        .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; }
        .ok { color: #1f7a4d; }
        .warn { color: #a15c00; }
        pre { white-space: pre-wrap; font-size: 11px; }
        code { background: #f0f0f0; padding: 1px 4px; border-radius: 3px; }
    </style>
</head>
<body>
<div class="container">
    <h1>📊 Statystyki wizyt</h1>
    <p class="lead">Liczone są otwarcia strony przez inne osoby. Twoje wejścia, strony testowe i automaty są liczone osobno. Godziny w czasie polskim.</p>

    <div class="card boxes">
        <div class="stat-box">
            <div class="stat-number"><?= (int)$r['last30']['inni'] ?></div>
            <div class="stat-label">Otwarcia przez innych (30 dni)</div>
        </div>
        <div class="stat-box alt">
            <div class="stat-number"><?= (int)$r['last30']['devices'] ?></div>
            <div class="stat-label">Różne urządzenia innych (30 dni)</div>
        </div>
        <div class="stat-box">
            <div class="stat-number"><?= (int)$r['todayOthers'] ?></div>
            <div class="stat-label">Inni dzisiaj</div>
        </div>
        <div class="stat-box own">
            <div class="stat-number"><?= (int)$r['last30']['ty'] ?></div>
            <div class="stat-label">Twoje otwarcia (30 dni)</div>
        </div>
    </div>

    <?php
    $usage = $ctx['usage'];
    $usageEvents = $ctx['usageEvents'];
    $visits30 = $usage['events']['wizyta']['inni30'] ?? 0;
    $errorsTotal = 0;
    foreach ($ctx['errors'] as $e) $errorsTotal += (int)$e['occurrences'];
    $problemHints = [
        'wizyta_bez_menu' => 'Ktoś wszedł, ale tabela z jadłospisem się nie pokazała: lista się nie wczytała, w bazie nie ma jeszcze jadłospisu albo ktoś wyszedł po sekundzie.',
        'problem_historia' => 'Serwer nie oddał listy jadłospisów (awaria hostingu albo jego ochrona przed botami). Rodzic widzi wtedy pustą stronę.',
        'problem_plik' => 'Wgrany plik z jadłospisem nie dał się przeczytać.',
        'problem_menu_ostrzezenia' => 'Czytnik jadłospisu zgłosił uwagi, np. brakujący dzień. Sprawdź bieżący jadłospis na stronie.',
        'problem_komunikat' => 'Treść komunikatów jest w tabeli błędów poniżej (rodzaj „komunikat dla rodzica”).',
    ];
    $problems = [];
    if ($r['keyed30']) {
        $problems[] = ['Wizyty krótsze niż ' . STATS_SHORT_VISIT . ' sekund', $r['short30'], 'z ' . $r['keyed30'] . ' wizyt',
            'Część to szybkie zerknięcie, ale nagły wzrost może znaczyć, że strona się nie ładuje.'];
    }
    foreach ($usageEvents as $name => $info) {
        if ($info[1] !== 'problem') continue;
        $problems[] = [$info[0], $usage['events'][$name]['inni30'] ?? 0, $visits30 ? 'na ' . $visits30 . ' wizyt' : '', $problemHints[$name] ?? ''];
    }
    $problems[] = ['Błędy w kodzie strony', $errorsTotal, '', 'Szczegóły w tabeli błędów poniżej.'];
    $anyProblem = false;
    foreach ($problems as $p) if ($p[1] > 0) $anyProblem = true;
    ?>
    <div class="card">
        <h2>🩺 Możliwe problemy (30 dni, wejścia innych osób)</h2>
        <?php if (!$anyProblem): ?>
            <p class="ok">✔ W ostatnich 30 dniach nic niepokojącego.</p>
        <?php endif; ?>
        <div class="scroll"><table>
            <tr><th>Sygnał</th><th class="num">Ile</th><th>Co to może znaczyć</th></tr>
            <?php foreach ($problems as $p): ?>
            <tr<?= $p[1] > 0 ? ' class="alert"' : '' ?>>
                <td><?= stats_h($p[0]) ?></td>
                <td class="num"><?= (int)$p[1] ?><?= $p[2] !== '' ? ' <small>' . stats_h($p[2]) . '</small>' : '' ?></td>
                <td class="muted"><?= stats_h($p[3]) ?></td>
            </tr>
            <?php endforeach; ?>
        </table></div>
        <p class="muted"><?= $usage['since'] ? 'Liczniki działają od ' . stats_h(stats_date_pl($usage['since'])) . '.' : 'Liczniki zaczną się zapełniać po pierwszych wejściach na nową wersję strony.' ?></p>
    </div>

    <?= $ctx['errorsHtml'] ?>

    <div class="card">
        <h2>Miesiąc po miesiącu</h2>
        <div class="scroll"><table>
            <tr><th>Miesiąc</th><th class="num">Otwarcia (inni)</th><th class="num">Urządzenia (inni)</th><th class="num">Ty</th><th class="num">Testy</th></tr>
            <?php foreach ($r['months'] as $m => $row):
                $empty = !$row['inni'] && !$row['ty'] && !$row['testy']; ?>
            <tr<?= $empty ? ' class="empty"' : '' ?>>
                <td><?= stats_h(stats_month_name($m)) ?></td>
                <td class="num"><?= (int)$row['inni'] ?></td>
                <td class="num"><?= (int)$row['devices'] ?></td>
                <td class="num"><?= (int)$row['ty'] ?></td>
                <td class="num"><?= (int)$row['testy'] ?></td>
            </tr>
            <?php endforeach; ?>
        </table></div>
    </div>

    <div class="card">
        <h2>Urządzenia innych osób (12 miesięcy)</h2>
        <p class="muted">Rozpoznawane po systemie, przeglądarce, ekranie, języku i dostawcy internetu, więc to przybliżenie: dwa takie same telefony w tej samej sieci liczą się jako jedno urządzenie. Miejsce ustalane z adresu IP jest przybliżone.</p>
        <div class="scroll"><table>
            <tr><th>Urządzenie</th><th>Sieć i miejsce</th><th class="num">Otwarcia</th><th class="num">Różne dni</th><th>Pierwszy raz</th><th>Ostatnio</th></tr>
            <?php if (!$r['devices']): ?>
            <tr><td colspan="6" class="muted">Brak wejść innych osób.</td></tr>
            <?php endif; ?>
            <?php foreach (array_slice($r['devices'], 0, 30) as $d): ?>
            <tr>
                <td><?= stats_h($d['label']) ?></td>
                <td><?= stats_h(trim($d['isp'] . ', ' . implode(', ', $d['cities']), ', ')) ?></td>
                <td class="num"><?= (int)$d['visits'] ?></td>
                <td class="num"><?= (int)$d['days'] ?></td>
                <td><?= stats_h($d['first']->format('d.m.Y')) ?></td>
                <td><?= stats_h($d['last']->format('d.m.Y')) ?></td>
            </tr>
            <?php endforeach; ?>
        </table></div>
    </div>

    <div class="card">
        <h2>Kiedy wchodzą inni (12 miesięcy)</h2>
        <div class="grid">
            <div><?= stats_counter_table('Dni miesiąca', $r['partOfMonth']) ?></div>
            <div><?php
                $names = [1 => 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota', 'niedziela'];
                $week = [];
                foreach ($r['weekday'] as $n => $c) $week[$names[$n]] = $c;
                echo stats_counter_table('Dzień tygodnia', $week);
            ?></div>
            <div><?= stats_counter_table('Pora dnia', $r['dayTime']) ?></div>
        </div>
    </div>

    <div class="card">
        <h2>Czym wchodzą inni (12 miesięcy)</h2>
        <div class="grid">
            <div><?= stats_counter_table('Rodzaj', $r['kinds']) ?></div>
            <div><?= stats_counter_table('System', $r['systems']) ?></div>
            <div><?= stats_counter_table('Przeglądarka', $r['browsers']) ?></div>
        </div>
    </div>

    <div class="card">
        <h2>Z czego korzystają</h2>
        <p class="muted">Liczba wizyt, w których ktoś użył danej funkcji (każda liczy się raz na wizytę). Liczniki są anonimowe: bez adresu IP, urządzenia i treści.</p>
        <div class="scroll"><table>
            <tr><th>Funkcja</th><th class="num">Inni, 30 dni</th><th class="num">Inni, 12 mies.</th><th class="num">Ty, 12 mies.</th></tr>
            <?php
            $groupNames = ['wizyta' => 'Wejścia', 'jadlospis' => 'Jadłospis', 'deklaracja' => 'Deklaracja', 'inne' => 'Inne'];
            foreach ($groupNames as $group => $groupName): ?>
            <tr class="group"><td colspan="4"><?= stats_h($groupName) ?></td></tr>
                <?php foreach ($usageEvents as $name => $info):
                    if ($info[1] !== $group) continue;
                    $c = $usage['events'][$name]; ?>
            <tr<?= !$c['inni365'] && !$c['ty365'] ? ' class="empty"' : '' ?>>
                <td><?= stats_h($info[0]) ?></td>
                <td class="num"><?= (int)$c['inni30'] ?></td>
                <td class="num"><?= (int)$c['inni365'] ?></td>
                <td class="num"><?= (int)$c['ty365'] ?></td>
            </tr>
                <?php endforeach; ?>
            <?php endforeach; ?>
        </table></div>
    </div>

    <div class="card">
        <h2>Skąd przychodzą i jak długo zostają</h2>
        <?php if ($r['sourcesSince'] === null): ?>
            <p class="muted">Źródło wejścia i czas wizyty są zapisywane od wersji z listopada 2026. Pojawią się tu po pierwszych nowych wejściach innych osób.</p>
        <?php else:
            $n = count($r['durations']);
            $median = $n ? $r['durations'][intdiv($n, 2)] : null;
            $long = 0;
            foreach ($r['durations'] as $s) if ($s >= 120) $long++; ?>
            <p class="muted">Dane od <?= stats_h($r['sourcesSince']->format('d.m.Y')) ?>.</p>
            <div class="scroll"><?= stats_counter_table('Źródło', $r['sources']) ?></div>
            <?php if ($n): ?>
            <p>Typowa wizyta (mediana): <strong><?= stats_h(stats_duration($median)) ?></strong>. Dłużej niż 2 minuty: <?= $long ?> z <?= $n ?> wizyt.</p>
            <?php endif; ?>
        <?php endif; ?>
    </div>

    <div class="card">
        <h2>Ostatnie wejścia innych osób</h2>
        <div class="scroll"><table>
            <tr><th>Kiedy</th><th>Urządzenie</th><th>Sieć i miejsce</th><th>Źródło</th><th class="num">Czas</th></tr>
            <?php if (!$r['recent']): ?>
            <tr><td colspan="5" class="muted">Brak wejść innych osób.</td></tr>
            <?php endif; ?>
            <?php foreach ($r['recent'] as $v): ?>
            <tr>
                <td><?= stats_h($fmt($v['t'])) ?></td>
                <td><?= stats_h($v['device']) ?></td>
                <td><?= stats_h($v['place']) ?></td>
                <td><?= stats_h($v['source']) ?></td>
                <td class="num"><?= stats_h(stats_duration($v['time'])) ?></td>
            </tr>
            <?php endforeach; ?>
        </table></div>
    </div>

    <div class="card">
        <h2>Twoje urządzenia</h2>
        <?php if ($ctx['deviceMarked']): ?>
            <p class="ok">✔ To urządzenie jest oznaczone jako Twoje: jego wejścia na stronę obiadów liczą się jako „Ty”, a nie jako inni. Każde urządzenie, na którym zalogujesz się do statystyk, zostaje oznaczone tak samo.</p>
        <?php endif; ?>
        <?php $known = in_array($ctx['currentNetwork'], $ctx['ownNetworks'], true); ?>
        <p>Twoja obecna sieć: <code><?= stats_h($ctx['currentNetwork']) ?></code>
            <?php if ($known): ?>
                <span class="ok">jest na liście Twoich sieci, więc wszystkie wejścia z niej liczą się jako „Ty”.</span>
            <?php else: ?>
                <span class="warn">nie ma jej na liście Twoich sieci. Jeśli to Twój dom, dopisz ją do <code>$stats_own_networks</code> w pliku <code>stats_config.php</code>.</span>
            <?php endif; ?>
        </p>
        <p class="muted">Twoje sieci: <?= $ctx['ownNetworks'] ? stats_h(implode(', ', $ctx['ownNetworks'])) : 'brak' ?>.
            Wszystkie otwarcia od początku: inni <?= (int)$r['groups']['inni'] ?>, Ty <?= (int)$r['groups']['ty'] ?>, testy <?= (int)$r['groups']['testy'] ?>, automaty <?= (int)$r['groups']['boty'] ?>.</p>
    </div>

    <div class="card">
        <p class="muted">
            ℹ️ W bazie zapisuje się adres IP z wyzerowaną końcówką. Miasto i dostawca internetu są ustalane w chwili wizyty przez ip-api.com na podstawie pełnego adresu IP.<br>
            RODO: wpisy o wizytach są usuwane po 13 miesiącach<?= $ctx['oldest'] ? ' (najstarszy teraz: ' . stats_h($ctx['oldest']->format('d.m.Y')) . ', wszystkich wierszy: ' . (int)$ctx['totalRows'] . ')' : '' ?>, opisy błędów po 6 miesiącach, a anonimowe liczniki funkcji po 25 miesiącach. Rodzice widzą tę informację w stopce strony („Prywatność i statystyki”).
        </p>
    </div>
</div>
</body>
</html>
    <?php
    return ob_get_clean();
}
