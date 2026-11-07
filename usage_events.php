<?php
// usage_events.php - lista anonimowych liczników (log_event.php zapisuje tylko te
// nazwy, stats.php pokazuje je z opisami). Każde zdarzenie liczy się najwyżej raz
// na wizytę, więc liczba oznacza „w ilu wizytach”.
// Grupa 'problem' trafia do karty „Możliwe problemy” w statystykach.

if (basename($_SERVER['SCRIPT_FILENAME'] ?? '') === basename(__FILE__)) {
    http_response_code(404);
    exit;
}

return [
    'wizyta'                   => ['Otwarcie strony', 'wizyta'],
    'start_z_ikony'            => ['Otwarcie z ikony na ekranie', 'wizyta'],

    'menu_pokazane'            => ['Jadłospis pokazany w tabeli', 'jadlospis'],
    'menu_z_listy'             => ['Wybór jadłospisu z listy „Ostatnio wczytane”', 'jadlospis'],
    'menu_z_pliku'             => ['Wczytanie jadłospisu z pliku', 'jadlospis'],
    'dzien_szczegoly'          => ['Okno dnia (opis dania, alergeny)', 'jadlospis'],
    'dni_tygodnia'             => ['Zaznaczanie całych dni tygodnia', 'jadlospis'],
    'nie_je_okno'              => ['Lista „nie je”: otwarcie', 'jadlospis'],
    'nie_je_zmiana'            => ['Lista „nie je”: zmiana', 'jadlospis'],

    'deklaracja_tabela'        => ['Tabela deklaracji przygotowana', 'deklaracja'],
    'deklaracja_kopia'         => ['Deklaracja: skopiowanie tabeli', 'deklaracja'],
    'deklaracja_gmail'         => ['Deklaracja: wysyłka przez Gmail', 'deklaracja'],
    'deklaracja_outlook'       => ['Deklaracja: wysyłka przez Outlook', 'deklaracja'],
    'deklaracja_local'         => ['Deklaracja: wysyłka programem pocztowym', 'deklaracja'],
    'deklaracja_pdf'           => ['Deklaracja: PDF bez podpisu', 'deklaracja'],
    'deklaracja_pdf_podpis'    => ['Deklaracja: PDF z podpisem', 'deklaracja'],
    'moje_deklaracje'          => ['Moje deklaracje: podgląd lub ponowne otwarcie', 'deklaracja'],
    'oplacone'                 => ['Moje deklaracje: oznaczenie wpłaty', 'deklaracja'],

    'przypomnienie_okno'       => ['Przypomnienia: otwarcie okna', 'inne'],
    'przypomnienie_google'     => ['Przypomnienia: Kalendarz Google', 'inne'],
    'przypomnienie_ics'        => ['Przypomnienia: plik do kalendarza', 'inne'],
    'lodowka_txt'              => ['Kalendarz na lodówkę: TXT', 'inne'],
    'lodowka_docx'             => ['Kalendarz na lodówkę: DOCX', 'inne'],
    'lodowka_pdf'              => ['Kalendarz na lodówkę: PDF', 'inne'],
    'kopia_zapis'              => ['Kopia danych: zapis do pliku', 'inne'],
    'kopia_wczytanie'          => ['Kopia danych: wczytanie', 'inne'],
    'instalacja_klik'          => ['Dodawanie do ekranu telefonu: kliknięcie', 'inne'],
    'instalacja_gotowa'        => ['Dodawanie do ekranu telefonu: gotowe', 'inne'],

    'wizyta_bez_menu'          => ['Wizyta, w której jadłospis się nie pokazał', 'problem'],
    'problem_historia'         => ['Nie udało się pobrać listy jadłospisów z serwera', 'problem'],
    'problem_plik'             => ['Nie udało się wczytać pliku z jadłospisem', 'problem'],
    'problem_menu_ostrzezenia' => ['Jadłospis z ostrzeżeniami („Sprawdź jadłospis”)', 'problem'],
    'problem_komunikat'        => ['Rodzic zobaczył komunikat o błędzie', 'problem'],
];
