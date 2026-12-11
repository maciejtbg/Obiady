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
        'openings' => [],
        'openingsByKey' => [],
    ];

    foreach ($rows as $r) {
        $key = (string)($r['visit_key'] ?? '');
        $time = (int)($r['time_on_page'] ?? 0);
        $scroll = (int)($r['scroll_depth'] ?? 0);
        // Starsza wersja skryptu zapisywała do 3 wierszy na wejście (otwarcie, po 30 s,
        // zamknięcie); otwarcie to wiersz bez czasu i przewinięcia. Nowa: 1 wiersz z kluczem.
        $isOpening = !($key === '' && ($time !== 0 || $scroll !== 0));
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
        $os = stats_os_label((string)($r['os'] ?? ''), $device);
        $fp = implode('|', [$os, $r['browser'] ?? '', $r['screen_resolution'] ?? '', $r['language'] ?? '', $r['isp'] ?? '']);
        if ($group !== 'boty') {
            $place = array_filter([(string)($r['isp'] ?? ''), (string)($r['city'] ?? '')], function ($v) {
                return $v !== '' && $v !== 'Unknown';
            });
            // Okres obecności na stronie: nowa wizyta od otwarcia przez zapisany czas,
            // stary wiersz z czasem kończy się w chwili zapisu
            $from = $isOpening ? $t->getTimestamp() : $t->getTimestamp() - $time;
            $to = $isOpening ? $t->getTimestamp() + ($key !== '' ? $time : 0) : $t->getTimestamp();
            $report['openings'][] = [
                't' => $t,
                'from' => $from,
                'to' => $to,
                'group' => $group,
                'fp' => $fp,
                'device' => stats_device_kind($device) . ', ' . $os . ', ' . ($r['browser'] ?? ''),
                'place' => implode(', ', $place),
            ];
            if ($key !== '') $report['openingsByKey'][$key] = count($report['openings']) - 1;
        }
        if (!$isOpening) continue;
        $report['groups'][$group]++;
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

// ---------------------------------------------------------------
// Wgrywane pliki z jadłospisem (menu_history + dziennik upload_logs)
// ---------------------------------------------------------------

const STATS_MONTH_STEMS = ['stycz', 'lut', 'mar', 'kwie', 'maj', 'czerw', 'lip', 'sierp', 'wrze', 'pazdz', 'listop', 'grud'];
const STATS_UPLOAD_GUESS_BEFORE = 3600; // wizyta skończona najwyżej godzinę przed wgraniem
const STATS_UPLOAD_GUESS_AFTER = 300;

function stats_plural($n, $one, $few, $many) {
    if ($n === 1) return $one;
    $last = $n % 10;
    $lastTwo = $n % 100;
    return ($last >= 2 && $last <= 4 && ($lastTwo < 12 || $lastTwo > 14)) ? $few : $many;
}

// Małe litery bez polskich znaków i zbędnych spacji (do porównań i nazw plików)
function stats_fold($text) {
    $map = ['ą' => 'a', 'ć' => 'c', 'ę' => 'e', 'ł' => 'l', 'ń' => 'n', 'ó' => 'o', 'ś' => 's', 'ź' => 'z', 'ż' => 'z',
        'Ą' => 'a', 'Ć' => 'c', 'Ę' => 'e', 'Ł' => 'l', 'Ń' => 'n', 'Ó' => 'o', 'Ś' => 's', 'Ź' => 'z', 'Ż' => 'z'];
    return trim(preg_replace('/\s+/', ' ', strtolower(strtr((string)$text, $map))));
}

function stats_dish_key($text) {
    return rtrim(stats_fold($text), ' .,;');
}

/**
 * Miesiąc, dni i ceny jadłospisu z wpisu menu_history. Miesiąc jak w script.js
 * (historyMenuLabel): z wyniku parsera, z dat dni albo z nazwy pliku.
 */
function stats_menu_info($filename, $json) {
    $data = json_decode((string)$json, true);
    if (!is_array($data)) $data = [];
    $month = (int)($data['Month'] ?? 0);
    $year = (int)($data['Year'] ?? 0);
    $name = stats_fold($filename);
    $days = null;
    if (isset($data['Days']) && is_array($data['Days'])) {
        $days = [];
        $votes = [];
        foreach ($data['Days'] as $day) {
            $date = (string)($day['date'] ?? '');
            if (!preg_match('/^(\d\d)\.(\d\d)$/', $date, $m)) continue;
            $days[$date] = [stats_dish_key($day['zupa'] ?? ''), stats_dish_key($day['drugieDanie'] ?? '')];
            $votes[(int)$m[2]] = ($votes[(int)$m[2]] ?? 0) + 1;
        }
        if (!$month && $votes) {
            arsort($votes);
            $month = (int)array_key_first($votes);
        }
    }
    if (!$year && preg_match('/20\d\d/', $name, $m)) $year = (int)$m[0];
    if (!$month) {
        foreach (STATS_MONTH_STEMS as $i => $stem) {
            if (strpos($name, $stem) !== false) {
                $month = $i + 1;
                break;
            }
        }
    }
    if (!$month && preg_match('/(?:^|[^\d])(0?[1-9]|1[0-2])[._-]20\d\d/', $name, $m)) $month = (int)$m[1];
    return [
        'month' => $month,
        'year' => $year,
        'days' => $days,
        'text' => $days === null ? stats_fold($data['TextResult'] ?? '') : '',
        'prices' => isset($data['Prices']) && is_array($data['Prices']) ? $data['Prices'] : null,
    ];
}

// Różnice między dwiema wersjami jadłospisu za ten sam miesiąc (pusta lista: ta sama treść)
function stats_menu_diff(array $old, array $new) {
    if ($old['days'] !== null && $new['days'] !== null) {
        $changes = [];
        $dates = array_unique(array_merge(array_keys($old['days']), array_keys($new['days'])));
        usort($dates, function ($a, $b) {
            return strcmp(substr($a, 3, 2) . substr($a, 0, 2), substr($b, 3, 2) . substr($b, 0, 2));
        });
        foreach ($dates as $date) {
            if (!isset($old['days'][$date])) {
                $changes[] = $date . ': nowy dzień';
                continue;
            }
            if (!isset($new['days'][$date])) {
                $changes[] = $date . ': dzień usunięty';
                continue;
            }
            $what = [];
            if ($old['days'][$date][0] !== $new['days'][$date][0]) $what[] = 'zupa';
            if ($old['days'][$date][1] !== $new['days'][$date][1]) $what[] = 'drugie danie';
            if ($what) $changes[] = $date . ': ' . implode(' i ', $what);
        }
        if ($old['prices'] !== null && $new['prices'] !== null && $old['prices'] != $new['prices']) $changes[] = 'ceny';
        return $changes;
    }
    if ($old['days'] === null && $new['days'] === null) {
        return $old['text'] === $new['text'] ? [] : ['inna treść'];
    }
    return ['inny sposób odczytu pliku, porównanie niemożliwe'];
}

/**
 * Kto wgrał plik. Z dziennika (od wersji z listopada 2026): właściciel albo urządzenie
 * z wizyty o tym samym kluczu. Dla starszych wgrań szacunek: ostatnie wejście na stronę
 * najwyżej godzinę przed wgraniem.
 */
function stats_upload_who($log, array $openings, array $openingsByKey, DateTimeImmutable $t) {
    if ($log) {
        $key = (string)($log['visit_key'] ?? '');
        $visit = $key !== '' && isset($openingsByKey[$key]) ? $openings[$openingsByKey[$key]] : null;
        if (!empty($log['is_owner']) || ($visit && $visit['group'] !== 'inni')) {
            return ['label' => 'Ty', 'group' => 'ty', 'estimated' => false, 'device' => 'ty'];
        }
        if ($visit) {
            return ['label' => $visit['device'] . ($visit['place'] !== '' ? ' · ' . $visit['place'] : ''), 'group' => 'inni', 'estimated' => false, 'device' => $visit['fp']];
        }
        $label = trim(($log['browser'] ?? '') . ', ' . ($log['os'] ?? ''), ', ');
        return ['label' => $label !== '' ? $label : 'inna osoba', 'group' => 'inni', 'estimated' => false,
            'device' => ($log['browser'] ?? '') . '|' . ($log['os'] ?? '') . '|' . ($log['ip_anonymized'] ?? '')];
    }
    $best = null;
    $at = $t->getTimestamp();
    foreach ($openings as $o) {
        if ($at < $o['from'] - STATS_UPLOAD_GUESS_AFTER || $at > $o['to'] + STATS_UPLOAD_GUESS_BEFORE) continue;
        // 0: ktoś był wtedy na stronie; dalej: ile minęło od końca jego wizyty
        $score = $at >= $o['from'] && $at <= $o['to'] ? 0 : ($at > $o['to'] ? $at - $o['to'] : STATS_UPLOAD_GUESS_BEFORE + $o['from'] - $at);
        if ($best === null || $score < $best[0]) $best = [$score, $o];
    }
    if (!$best) return ['label' => 'nie wiadomo', 'group' => '?', 'estimated' => false, 'device' => '?'];
    $o = $best[1];
    if ($o['group'] !== 'inni') return ['label' => 'Ty', 'group' => 'ty', 'estimated' => true, 'device' => 'ty'];
    return ['label' => $o['device'] . ($o['place'] !== '' ? ' · ' . $o['place'] : ''), 'group' => 'inni', 'estimated' => true, 'device' => $o['fp']];
}

/**
 * $history: wiersze menu_history (id, filename, upload_ts, converted_text),
 * $logs: wiersze upload_logs, $report: wynik stats_build (wejścia do ustalenia osoby).
 */
function stats_uploads_build(array $history, array $logs, array $report, DateTimeImmutable $now) {
    $pl = new DateTimeZone('Europe/Warsaw');
    $utc = new DateTimeZone('UTC');
    $since30 = $now->modify('-30 days');
    $since365 = $now->modify('-365 days');
    $openings = $report['openings'] ?? [];
    $byKey = $report['openingsByKey'] ?? [];

    $logByHistory = [];
    $attempts = [];
    foreach ($logs as $log) {
        try {
            $t = (new DateTimeImmutable((string)$log['uploaded_utc'], $utc))->setTimezone($pl);
        } catch (Exception $e) {
            continue;
        }
        if (!empty($log['history_id'])) $logByHistory[(int)$log['history_id']] = $log;
        $attempts[] = ['t' => $t, 'log' => $log, 'who' => stats_upload_who($log, $openings, $byKey, $t)];
    }

    // Udane wgrania pogrupowane według miesiąca jadłospisu
    $months = [];
    foreach ($history as $row) {
        $ts = (int)($row['upload_ts'] ?? 0);
        if (!$ts) continue;
        $t = (new DateTimeImmutable('@' . $ts))->setTimezone($pl);
        $info = stats_menu_info($row['filename'] ?? '', $row['converted_text'] ?? '');
        $key = $info['month'] && $info['year'] ? sprintf('%04d-%02d', $info['year'], $info['month']) : 'nieznany';
        $log = $logByHistory[(int)$row['id']] ?? null;
        $months[$key][] = [
            't' => $t,
            'filename' => (string)($row['filename'] ?? ''),
            'info' => $info,
            'log' => $log,
            'sha1' => $log ? (string)$log['file_sha1'] : '',
            'who' => stats_upload_who($log, $openings, $byKey, $t),
        ];
    }
    krsort($months);

    $monthRows = [];
    foreach ($months as $key => $uploads) {
        usort($uploads, function ($a, $b) {
            return $a['t'] <=> $b['t'];
        });
        $versions = [];
        foreach ($uploads as $i => $u) {
            if ($i === 0) {
                $uploads[$i]['compare'] = 'pierwsze wgranie';
                $uploads[$i]['changes'] = [];
                $versions[] = $u['info'];
                continue;
            }
            $prev = $uploads[$i - 1];
            $changes = stats_menu_diff($prev['info'], $u['info']);
            if ($u['sha1'] !== '' && $u['sha1'] === $prev['sha1']) {
                $compare = 'ten sam plik';
            } elseif (!$changes) {
                $compare = $u['sha1'] !== '' && $prev['sha1'] !== '' ? 'inny plik, ta sama treść' : 'ta sama treść';
            } else {
                $compare = 'zmiany: ' . count($changes) . ' ' . stats_plural(count($changes), 'pozycja', 'pozycje', 'pozycji');
            }
            $uploads[$i]['compare'] = $compare;
            $uploads[$i]['changes'] = $changes;
            $isNew = true;
            foreach ($versions as $v) {
                if (!stats_menu_diff($v, $u['info'])) {
                    $isNew = false;
                    break;
                }
            }
            if ($isNew) $versions[] = $u['info'];
        }
        $monthRows[] = ['key' => $key, 'uploads' => $uploads, 'versions' => count($versions)];
    }

    // Próby z dziennika: udane, nieudane, kto wgrywał
    $summary = ['all' => 0, 'ok' => 0, 'failed' => 0, 'ty' => 0, 'inni' => 0, 'devices' => [], 'failed30' => 0, 'slow' => 0];
    $failures = [];
    foreach ($attempts as $a) {
        $failed = $a['log']['status'] !== 'ok';
        if ($failed && $a['t'] >= $since30) $summary['failed30']++;
        if ($a['t'] < $since365) continue;
        $summary['all']++;
        $summary[$failed ? 'failed' : 'ok']++;
        if ($a['who']['group'] === 'ty') {
            $summary['ty']++;
        } else {
            $summary['inni']++;
            $summary['devices'][$a['who']['device']] = true;
        }
        if ((int)$a['log']['duration_ms'] > 30000) $summary['slow']++;
        if ($failed) $failures[] = $a;
    }
    $summary['devices'] = count($summary['devices']);
    $logsSince = null;
    foreach ($attempts as $a) {
        if ($logsSince === null || $a['t'] < $logsSince) $logsSince = $a['t'];
    }

    return [
        'months' => $monthRows,
        'summary' => $summary,
        'failures' => array_slice(array_reverse($failures), 0, 20),
        'logsSince' => $logsSince,
    ];
}

function stats_size($bytes) {
    $bytes = (int)$bytes;
    if ($bytes <= 0) return '';
    return $bytes >= 1048576 ? str_replace('.', ',', (string)round($bytes / 1048576, 1)) . ' MB' : max(1, round($bytes / 1024)) . ' kB';
}

function stats_render_uploads(array $up) {
    $s = $up['summary'];
    ob_start();
    ?>
    <div class="card">
        <h2>📄 Wgrywane pliki z jadłospisem</h2>
        <?php if ($up['logsSince']): ?>
            <p>Ostatnie 12 miesięcy: <strong><?= (int)$s['all'] ?></strong> <?= stats_plural($s['all'], 'próba', 'próby', 'prób') ?> wgrania,
                udanych <?= (int)$s['ok'] ?>, nieudanych <strong<?= $s['failed'] ? ' class="warn"' : '' ?>><?= (int)$s['failed'] ?></strong>.
                Wgrywali: Ty <?= (int)$s['ty'] ?>, inni <?= (int)$s['inni'] ?><?= $s['inni'] ? ' (' . (int)$s['devices'] . ' ' . stats_plural($s['devices'], 'urządzenie', 'urządzenia', 'urządzeń') . ')' : '' ?>.
                <?= $s['slow'] ? 'Dłużej niż 30 sekund przetwarzało się ' . (int)$s['slow'] . '.' : '' ?></p>
        <?php endif; ?>
        <p class="muted">Dokładne dane (kto, rozmiar i odcisk pliku, błędy) zapisują się <?= $up['logsSince'] ? 'od ' . stats_h($up['logsSince']->format('d.m.Y')) : 'od pierwszego wgrania na nowej wersji strony' ?>.
            Przy starszych wgraniach osoba jest ustalona w przybliżeniu (szacunek: kto był wtedy na stronie albo wyszedł z niej najwyżej godzinę wcześniej), a porównanie wersji opiera się na treści.</p>

        <h3>Za jakie miesiące i czy pliki się różnią</h3>
        <div class="scroll"><table>
            <tr><th>Wgrano</th><th>Plik</th><th>Kto</th><th>Względem poprzedniego za ten miesiąc</th></tr>
            <?php if (!$up['months']): ?>
            <tr><td colspan="4" class="muted">Na liście nie ma jeszcze żadnego jadłospisu.</td></tr>
            <?php endif; ?>
            <?php foreach ($up['months'] as $m):
                $count = count($m['uploads']);
                $title = $m['key'] === 'nieznany' ? 'Miesiąc nierozpoznany' : stats_month_name($m['key']);
                $meta = $count . ' ' . stats_plural($count, 'wgranie', 'wgrania', 'wgrań')
                    . ($count > 1 ? ', ' . $m['versions'] . ' ' . stats_plural($m['versions'], 'wersja', 'wersje', 'wersji') : ''); ?>
            <tr class="group"><td colspan="4"><?= stats_h($title) ?> <small class="muted">· <?= stats_h($meta) ?></small></td></tr>
                <?php foreach ($m['uploads'] as $u):
                    $log = $u['log'];
                    $details = array_slice($u['changes'], 0, 8);
                    $more = count($u['changes']) - count($details); ?>
            <tr<?= $u['changes'] ? ' class="alert"' : '' ?>>
                <td><?= stats_h($u['t']->format('d.m.Y H:i')) ?></td>
                <td><?= stats_h($u['filename']) ?><?= $log ? '<br><small class="muted">' . stats_h(trim(stats_size($log['file_size']) . ($log['from_cache'] ? ' · ten plik był już wgrany' : '') . ($log['duration_ms'] ? ' · ' . str_replace('.', ',', (string)round($log['duration_ms'] / 1000, 1)) . ' s' : ''), ' ·')) . '</small>' : '' ?></td>
                <td><?= stats_h($u['who']['label']) ?><?= $u['who']['estimated'] ? ' <small class="muted">(szacunek)</small>' : '' ?></td>
                <td><?= stats_h($u['compare']) ?>
                    <?php if ($details): ?><br><small class="muted"><?= stats_h(implode('; ', $details) . ($more > 0 ? '; i jeszcze ' . $more : '')) ?></small><?php endif; ?>
                </td>
            </tr>
                <?php endforeach; ?>
            <?php endforeach; ?>
        </table></div>

        <h3>Nieudane wgrania (12 miesięcy)</h3>
        <?php if (!$up['failures']): ?>
            <p class="muted"><?= $up['logsSince'] ? 'Brak nieudanych prób zapisanych na serwerze.' : 'Nieudane próby będą tu widoczne od pierwszego wgrania na nowej wersji strony.' ?>
                Próby, w których serwer w ogóle nie odpowiedział (połączenie, ochrona hostingu), widać tylko w karcie „Możliwe problemy”.</p>
        <?php else: ?>
            <div class="scroll"><table>
                <tr><th>Kiedy</th><th>Plik</th><th>Powód</th><th>Kto</th></tr>
                <?php foreach ($up['failures'] as $f):
                    $log = $f['log']; ?>
                <tr class="alert">
                    <td><?= stats_h($f['t']->format('d.m.Y H:i')) ?></td>
                    <td><?= stats_h($log['filename'] !== '' ? $log['filename'] : '(bez pliku)') ?><?= stats_size($log['file_size']) ? '<br><small class="muted">' . stats_h(stats_size($log['file_size'])) . '</small>' : '' ?></td>
                    <td><?= stats_h($log['error'] !== '' ? $log['error'] : 'nieznany') ?><?= $log['status'] === 'awaria' ? ' <small class="muted">(awaria serwera)</small>' : '' ?></td>
                    <td><?= stats_h($f['who']['label']) ?></td>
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
        h3 { font-size: 15px; margin: 18px 0 4px; }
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
        'problem_plik' => 'Serwer dostał plik, ale go nie odczytał. Powody są w karcie „Wgrywane pliki”.',
        'problem_plik_polaczenie' => 'Odpowiedź nie dotarła albo była stroną ochrony hostingu zamiast wyniku. Takich prób nie ma w dzienniku wgrań.',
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
    $problems[] = ['Nieudane wgrania pliku (wszyscy, zapisane na serwerze)', $ctx['uploads']['summary']['failed30'], '', 'Powody w karcie „Wgrywane pliki” poniżej.'];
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

    <?= stats_render_uploads($ctx['uploads']) ?>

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
            RODO: wpisy o wizytach i wgraniach plików są usuwane po 13 miesiącach<?= $ctx['oldest'] ? ' (najstarszy teraz: ' . stats_h($ctx['oldest']->format('d.m.Y')) . ', wszystkich wierszy: ' . (int)$ctx['totalRows'] . ')' : '' ?>, opisy błędów po 6 miesiącach, a anonimowe liczniki funkcji po 25 miesiącach. Rodzice widzą tę informację w stopce strony („Prywatność i statystyki”).
        </p>
    </div>
</div>
</body>
</html>
    <?php
    return ob_get_clean();
}
