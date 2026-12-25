# Obiady — generator deklaracji obiadowej (parser jadłospisu)

Narzędzie webowe do wczytywania jadłospisu szkolnej stołówki (Word, PDF albo zdjęcie) i generowania na jego podstawie tabeli do deklaracji obiadowej.

## Jak to działa

1. Typ pliku jest rozpoznawany po zawartości, nie po rozszerzeniu nazwy (DOCX, DOC, PDF, JPG/PNG, tekst).
2. `.docx` jest czytany **lokalnie** (`ZipArchive` + `DOMDocument`), razem ze scalonymi komórkami tabel, polami tekstowymi i listami (`menu_parser.php`).
3. Pozostałe formaty są najpierw zamieniane przez usługi zewnętrzne (`menu_services.php`), a potem trafiają do tego samego parsera:
   - `.doc` → DOCX (Cloudmersive),
   - PDF z tekstem → tekst z zachowanym układem kolumn (Cloudmersive),
   - skany PDF i zdjęcia → OCR.space (darmowy klucz; współrzędne słów odtwarzają kolumny tabeli).
4. Parser rozpoznaje znaczenie, a nie pozycję:
   - kolumny po nagłówkach z synonimami („II danie”, „danie główne”, „Alergny” z literówką),
   - tabele z dniami w wierszach albo w kolumnach, punkty i zwykłe akapity,
   - nazwy dni i miesięcy z literówkami i bez polskich znaków, daty w wielu formatach (07.09, 7/9, 7.IX, 7 września); bez dat są wyliczane z nazw dni tygodnia,
   - dni wolne („DZIEŃ WOLNY”, „święto”).
   - Strona porządkuje nazwy dań po wycięciu gramatur przez szkołę: kreska na końcu albo przed przecinkiem znika, a sam „—” w deserze znaczy brak deseru (`tidyDishText` w `script.js`).
5. Wynik jest sprawdzany: niezgodność nazwy dnia z datą, powtórzone dni, brakujące dni robocze, dni bez dań. Uwagi pokazują się użytkownikowi pod polem wyboru pliku.
6. Wynik dla tego samego pliku jest zapamiętywany w `cache/` (oszczędza limity darmowych usług) i zapisywany w historii w bazie danych (jeśli skonfigurowana jest baza — `db_config.php`).
7. Po najechaniu kursorem na danie (albo po stuknięciu daty na telefonie) pokazuje się jego opis (`dish_info.php`, `dish_descriptions.php`). Opis każdego dania zapisuje się w tabeli `dish_descriptions`, więc zewnętrzną usługę pytamy o nie tylko raz. Źródła po kolei: baza, AI (darmowy plan Groq, `ai_config.php`), słownik (`dish_seed.php`), Wikipedia. Gdy AI jest skonfigurowane, opisy ze słownika i z Wikipedii zostają zastąpione opisami AI.
8. Użytkownik wybiera interesujące go obiady i generuje gotową tabelę do deklaracji. Po wygenerowaniu tabela zmienia się razem z zaznaczeniami i cenami, a po otwarciu innego miesiąca znika, żeby nie wysłać starej.

## Funkcje

- Wczytywanie jadłospisu z Worda (DOC, DOCX), PDF, skanu albo zdjęcia
- Odporność na zmiany układu, nazewnictwa i literówki w jadłospisie
- Wspólna lista jadłospisów wczytanych przez rodziców (zapis do MySQL); przy wejściu na stronę najnowszy otwiera się sam, a ponowne wgranie tego samego pliku proponuje otwarcie zapisanego wyniku
- Cały dzień tygodnia (np. wszystkie piątki) zaznaczany albo odznaczany jednym przyciskiem
- Czego dziecko nie je: gotowe opcje (kurczak, indyk, wieprzowina, wołowina, każde mięso, zupy na mięsie, ryby, jajka, grzyby, nabiał, gluten, seler, orzechy, soja) i własne słowa. Dania są rozpoznawane po nazwie także pośrednio (filet z piersi, udko, nuggetsy i kotlet pożarski to kurczak, schab i szynka to wieprzowina, pierogi ruskie mają twaróg, kapusta to też kapuśniak i gołąbki) i po numerach alergenów z jadłospisu. Pewne dopasowania są odznaczane, prawdopodobne oznaczane „sprawdź”; w nowym miesiącu działa to samo, a wybory zmienione ręcznie zostają
- Wybór konkretnych obiadów i generowanie tabeli do deklaracji
- Opisy dań (AI albo Wikipedia), zapamiętywane w bazie: na komputerze w dymkach, a po kliknięciu daty w oknie dnia z deserem, alergenami i możliwością odznaczenia dania (także na telefonie)
- Moje deklaracje: każdy zdeklarowany miesiąc zapisuje się tylko w przeglądarce (localStorage, nic nie trafia na serwer), z wybranymi obiadami, kwotą do zapłaty, terminem wpłaty, historią wysyłek (e-mail, PDF, kopiowanie) i podglądem wysłanej deklaracji; miesiąc można ponownie otworzyć w tabeli i oznaczyć jako zapłacony
- Zgłoszone nieobecności: przy dniach w Moich deklaracjach i w ściągawce na tydzień rodzic zaznacza, że zgłosił szkole nieobecność dziecka (tylko localStorage, pole `absences` pozycji miesiąca). Cena tych obiadów odlicza się od kwoty do wpłaty za następny miesiąc (za czerwiec we wrześniu): w podsumowaniu, w Moich deklaracjach, w przypomnieniu w kalendarzu i na kalendarzu na lodówkę (`getPaymentBreakdown`)
- Odwołanie obiadu: w ściągawce i w Moich deklaracjach przycisk „Odwołaj obiad” otwiera listę zamówionych dni z wysłanych deklaracji, które da się jeszcze odwołać (do 8:00 w dniu obiadu, jak w deklaracji). Gotowy e-mail do szkoły idzie z Gmaila rodzica (Gmail API) albo otwiera się w programie pocztowym; po wysłaniu dni zaznaczają się jako nieobecność z historią zgłoszeń (`absenceReports`), a kwota do odliczenia liczy się sama
- Konto Google (dobrowolne, ikona chmurki): po zalogowaniu dane z kopii (wybory, dane dziecka, Moje deklaracje, lista „nie je”, podpis) zapisują się w ukrytym folderze aplikacji na Dysku Google rodzica (zakres `drive.appdata`, plik `obiady-dane.json`), nie na serwerze. Scalanie: Moje deklaracje pozycja po pozycji według `updatedAt` z pamięcią usuniętych, reszta klucz po kluczu według czasu zmiany (`obiady_sync_meta`). Wymaga włączonego Google Drive API i zakresu `drive.appdata` w projekcie Google Cloud „Obiady”
- Kopia danych z przeglądarki do pliku JSON (zaznaczenia, dane dziecka, Moje deklaracje, lista „nie je”) i wczytanie jej na innym urządzeniu; wczytanie tylko dopisuje brakujące dane
- Przypomnienia w kalendarzu o terminach z deklaracji (wpłata do 10. dnia miesiąca, deklaracja na kolejny miesiąc do końca miesiąca): link do Kalendarza Google albo plik .ics z `calendar.php` (iPhone, Outlook)
- Strona jak aplikacja na telefonie: `manifest.php` i ikony w `icons/`. Bez trybu offline: ochrona hostingu przed botami blokuje zapytania z service workera (`sw.js` tylko wyrejestrowuje dawną wersję)
- Błędy strony z przeglądarek rodziców zapisują się w tabeli `js_errors` (`log_error.php`, bez danych osobowych) i są widoczne w statystykach
- Kalendarz na lodówkę (TXT, DOCX, PDF): cały miesiąc z informacją, w które dni jest zamówiona zupa i/lub drugie danie, z nazwami dań albo bez; opcjonalnie z kwotami (cena każdego dnia, suma do zapłaty z terminem wpłaty, zasady odliczania nieobecności). Format A4 albo A5, pionowo albo poziomo. PDF ma zawsze stronę pionowej A4 (tak drukują telefony): układ poziomy leży na niej bokiem, a A5 to dwie kopie do przecięcia. Gdy nazwy dań nie mieszczą się w kafelku, czcionka maleje, potem znikają dodatki po przecinku, a dopiero na końcu tekst jest ucinany. DOCX ma wybrany rozmiar i układ strony, a wysokość wierszy jest dobrana tak, żeby miesiąc zmieścił się na jednej stronie
- Deklaracja w treści e-maila wygląda jak wzór szkoły i PDF (tabela, wyróżnienia, punkty 1–8). „Gmail” („Wyślij z Gmaila” na telefonie) wysyła ją prosto z konta rodzica przez Gmail API, po podglądzie w okienku. „Outlook Web”, „Program lokalny” i „Inna poczta” kopiują deklarację do schowka i otwierają wiadomość z adresem i tematem, a rodzic wkleja treść, bo link do poczty przenosi tylko tekst bez tabeli. Wysyłka zapisuje się dopiero po wysłaniu albo otwarciu wiadomości
- Deklaracja w PDF wygląda jak wzór szkoły (`WZÓR_DEKLARACJI_NA_OBIADY_2026.doc`) i mieści się na jednej stronie A4: ten sam tekst, Times 12 pt (czcionka Tinos), te same miejsca wierszy i niska tabela z datą w lewym górnym rogu komórki. Wybór (1, 2, 3) stoi pogrubiony obok daty, a dzień bez obiadów i dzień spoza miesiąca to „X” jak we wzorze. Imię, klasa, zalecenia i data są wpisane pogrubione nad kropkami. Tabela ma zawsze 5 wierszy jak w wypełnionych wzorach szkoły: zaczyna się od pierwszego tygodnia z obiadami (w styczniu tydzień z samym 1 stycznia jest pominięty), a brakujące wiersze na końcu to same „X” (`fitDeclarationGrid`). Współrzędne w `DECLARATION_LAYOUT` zmierzono w PDF-ie wzoru zapisanym z Worda
- Deklaracja w PDF jako załącznik e-maila (z podpisem albo bez): na telefonie systemowe „Udostępnij” (Web Share API) dołącza plik z tematem i treścią, a adres szkoły trafia do schowka; na komputerze PDF się pobiera i otwiera się Gmail z adresem, tematem i treścią
- Wysyłka PDF prosto z Gmaila rodzica (Gmail API, gdy ustawiony jest `GMAIL_SEND.clientId`): okienko z adresem, tematem i załącznikiem, zgoda w oknie Google (zakres `gmail.send`, bez dostępu do poczty), wiadomość z PDF idzie z konta rodzica i ląduje w jego „Wysłanych”. Klucz od Google zostaje tylko w pamięci karty (około godziny), adres konta zapamiętuje przeglądarka. „Inna poczta” w okienku uruchamia wysyłkę opisaną wyżej
- Ściągawka: po wysłaniu deklaracji na górze strony „Ten tydzień” (w weekend przyszły) z zamówionymi daniami według ostatniej wysyłki; gdy przeglądarka nie ma zaznaczeń miesiąca, wracają wybory z tej deklaracji
- Tryb ciemny/jasny
- Statystyki odwiedzin (`stats.php`, hasło i Twoje sieci w `stats_config.php`, wzór w `stats_config.example.php`): otwarcia strony przez innych osobno od Twoich wejść i stron testowych, urządzenia miesiąc po miesiącu, kiedy i skąd ludzie wchodzą, czas wizyty. Jedna wizyta to jeden wiersz w `visit_logs` (`log_visit.php` dodaje przy pierwszym zapisie kolumny `visit_key`, `source`, `is_owner`); urządzenie, na którym zalogujesz się do statystyk, jest oznaczane jako Twoje
- Anonimowe liczniki funkcji (`log_event.php`, lista zdarzeń w `usage_events.php`, tabela `usage_counts`): dzień, nazwa zdarzenia i czy to Ty, bez IP i treści; każde zdarzenie raz na wizytę. W statystykach karta „Z czego korzystają” i „Możliwe problemy” (wizyty bez jadłospisu, nieudane pobranie listy, nieczytelne pliki, komunikaty o błędach, krótkie wizyty)
- Wgrywane pliki: każda próba wgrania trafia do `upload_logs` (`convert.php`: kto, plik, rozmiar, odcisk SHA-1, wynik albo powód błędu, czas). W statystykach karta „Wgrywane pliki”: za jakie miesiące, czy kolejne wersje za ten sam miesiąc się różnią (które dni i dania), nieudane próby; osoba przy wgraniach sprzed dziennika jest szacowana z wizyt. Wspólne funkcje statystyk w `visitor_lib.php`
- RODO: wpisy o wizytach i wgraniach są usuwane po 13 miesiącach, błędy po 6, liczniki po 25; rodzice widzą to w stopce („Prywatność i statystyki”)

## Stack

PHP (ZipArchive, DOMDocument, cURL, MySQLi), Bootstrap, vanilla JS.

## Konfiguracja

- Baza danych: skopiuj `db_config.example.php` do `db_config.php` i uzupełnij prawdziwymi danymi (plik nie jest w repo — patrz `.gitignore`).
- Klucz API Cloudmersive (pliki DOC i PDF): ustaw zmienną środowiskową `CLOUDMERSIVE_API_KEY` albo skopiuj `cloudmersive_config.example.php` do `cloudmersive_config.php` i wpisz tam swój klucz.
- Klucz OCR.space (skany i zdjęcia, darmowy, rejestracja e-mailem na ocr.space/ocrapi): ustaw `OCR_SPACE_API_KEY` albo skopiuj `ocr_config.example.php` do `ocr_config.php`.
- Klucz AI do opisów dań (darmowy, konto na console.groq.com, API Keys): ustaw `GROQ_API_KEY` albo skopiuj `ai_config.example.php` do `ai_config.php`. Tabele `dish_descriptions` i `dish_ai_usage` tworzą się same przy pierwszym użyciu.
- Wysyłka z Gmaila: w Google Cloud włącz Gmail API, w Google Auth Platform ustaw nazwę aplikacji, odbiorców „Zewnętrzni” i zakres `https://www.googleapis.com/auth/gmail.send`, a w „Klienci” utwórz klienta „Aplikacja internetowa” z autoryzowanym źródłem JavaScript `https://edubaza.free.nf`. Identyfikator klienta (`….apps.googleusercontent.com`, jest publiczny, sekret klienta nie jest potrzebny) wpisz w `GMAIL_SEND.clientId` w `script.js`. Obecnie: projekt „Obiady” (`obiady-517410`), klient „Obiady web”, aplikacja w trybie produkcyjnym, polityka prywatności pod `…/katolik/#prywatnosc`. Pusty identyfikator wyłącza tę funkcję. Aplikacja niezweryfikowana przez Google pokazuje rodzicom ostrzeżenie i obsłuży najwyżej 100 kont; w trybie „Testowanie” tylko wpisanych testerów, a ich zgoda wygasa po 7 dniach.

## Wdrożenie

- Przed wysłaniem plików na serwer uruchom `python tools/asset_versions.py`: dopisuje do `styles.css` i `script.js` w `index.html` wersję liczoną z treści, żeby przeglądarki rodziców nie używały starych kopii z pamięci podręcznej.

## Testy parsera

- `php tests/dish_descriptions_test.php` sprawdza opisy dań bez sieci i bazy (nazwy z gramaturami, odpowiedzi AI, hasła z Wikipedii).
- `php tests/run_tests.php` porównuje wynik parsera dla plików z `tests/files` ze wzorcami w `tests/expected` (`--update` zapisuje nowe wzorce po świadomej zmianie parsera).
- `tests/generator/` tworzy losowe jadłospisy w 8 układach (tabela, dni w kolumnach, punkty, myślniki, numeracja, akapity, jedna linia na dzień, bez dat) z błędami w nazwach dni i datach (np. „Po nie działek”, „Wtroek”, „1O.02”, „15,01”, „11-go stycznia”) i sprawdza, czy parser je odczytuje:
  - `python tests/generator/generuj_jadlospisy.py 200` (wymaga `pip install python-docx`),
  - `python tests/generator/sprawdz_parser.py docx,txt` (PHP z PATH albo ze zmiennej `PHP`); z `--services` albo `--ocr` sprawdza też pliki PDF, DOC i zdjęcia przez Cloudmersive i OCR.space.
