// ============================================
// GENERATOR DEKLARACJI OBIADOWEJ - UPROSZCZONY
// Bez zbędnych modali, prostsza nawigacja
// ============================================

// Strona sprzed 06.11.2026 bywa jeszcze w pamięci przeglądarek (hosting kazał ją
// trzymać 30 dni) i ładuje ten skrypt bez numeru wersji (?v=). Wtedy prosimy serwer
// o wyczyszczenie pamięci podręcznej (get_history.php bez v, patrz Clear-Site-Data)
// i raz przeładowujemy stronę, żeby przeglądarka pobrała aktualny index.html.
(function reloadOutdatedPage() {
  const src = document.currentScript ? document.currentScript.src : '';
  if (!src || /[?&]v=/.test(src)) return;
  try {
    if (sessionStorage.getItem('obiady_reloaded_for_update')) return;
    sessionStorage.setItem('obiady_reloaded_for_update', '1');
  } catch (e) {
    return;
  }
  fetch('get_history.php?limit=1', { cache: 'no-store' }).catch(() => {}).finally(() => location.reload());
})();

// Aktualna strona pyta o historię z parametrem v, stara bez niego (get_history.php)
const HISTORY_API_VERSION = 2;

// Błędy strony u rodziców trafiają na serwer (log_error.php, widać je w stats.php).
// Wysyłamy opis błędu, miejsce w kodzie, wersję strony i szerokość ekranu; bez treści
// jadłospisu, danych dziecka i adresów e-mail. Najwyżej kilka zgłoszeń na wizytę.
const ErrorReporter = (function () {
  const MAX_REPORTS = 8;
  const NETWORK_RE = /failed to fetch|networkerror|load failed|network error|aborterror|the operation was aborted|nie udało się załadować/i;
  const scriptSrc = document.currentScript ? document.currentScript.src : '';
  const version = (scriptSrc.match(/[?&]v=([\w-]+)/) || [])[1] || 'brak';
  const sent = new Set();
  let count = 0;

  function shortUrl(url) {
    try {
      const parsed = new URL(url, location.href);
      return parsed.origin === location.origin ? parsed.pathname.split('/').pop() || '/' : parsed.host + parsed.pathname;
    } catch (e) {
      return String(url).split('?')[0];
    }
  }

  function clean(text, max) {
    return String(text == null ? '' : text)
      .replace(/https?:\/\/[^\s)'"]+/g, shortUrl)
      .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[e-mail]')
      .replace(/\d{7,}/g, '[liczba]')
      .slice(0, max);
  }

  function report(kind, message, details) {
    try {
      const info = details || {};
      const text = clean(message, 300).trim();
      if (!text || NETWORK_RE.test(text) || count >= MAX_REPORTS) return;
      const key = [kind, text, info.source || '', info.line || 0].join('|');
      if (sent.has(key)) return;
      sent.add(key);
      count++;
      fetch('log_error.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          kind,
          message: text,
          source: info.source ? shortUrl(info.source) : '',
          line: Number(info.line) || 0,
          col: Number(info.col) || 0,
          stack: clean(info.stack, 1500),
          version,
          app: (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true ? 1 : 0,
          width: window.innerWidth || 0
        })
      }).catch(() => {});
    } catch (e) {
      // zgłaszanie błędów nie może samo psuć strony
    }
  }

  window.addEventListener('error', event => {
    const source = event.filename || '';
    // "Script error." to błąd w skrypcie z innej domeny (bez szczegółów),
    // a pliki rozszerzeń przeglądarki to nie nasz kod
    if (!event.message || /^script error\.?$/i.test(event.message)) return;
    if (source && !source.startsWith(location.origin)) return;
    report('blad', event.message, { source, line: event.lineno, col: event.colno, stack: event.error && event.error.stack });
  });

  window.addEventListener('unhandledrejection', event => {
    const reason = event.reason;
    report('promise', reason && reason.message ? reason.message : String(reason), { stack: reason && reason.stack });
  });

  // Błędy złapane w kodzie (console.error z obiektem Error) też są ważne
  const consoleError = console.error.bind(console);
  console.error = function (...args) {
    consoleError(...args);
    const error = args.find(arg => arg instanceof Error);
    if (!error) return;
    const label = typeof args[0] === 'string' ? args[0].replace(/^[^A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż]+/, '').replace(/:\s*$/, '') : '';
    report('obsluzony', (label ? label + ': ' : '') + error.message, { stack: error.stack });
  };

  return { report };
})();

// Anonimowe liczniki użycia funkcji (log_event.php, widać je w stats.php). Wysyłamy
// tylko nazwy zdarzeń z listy (np. „deklaracja_pdf”), każde najwyżej raz na wizytę:
// bez treści, danych dziecka, identyfikatora urządzenia i ciasteczek. Dzięki nim
// wiadomo, z czego rodzice korzystają i gdzie coś im nie działa.
const UsageCounter = (function () {
  const counted = new Set();
  let pending = [];
  let timer = null;

  function flush() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (!pending.length) return;
    const events = pending;
    pending = [];
    try {
      fetch('log_event.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({ events, page: location.pathname })
      }).catch(() => {});
    } catch (e) {
      // liczniki nie mogą psuć strony
    }
  }

  function count(name) {
    if (!name || counted.has(name)) return;
    counted.add(name);
    pending.push(name);
    if (!timer) timer = setTimeout(flush, 4000);
  }

  count('wizyta');
  if ((window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true) {
    count('start_z_ikony');
  }

  // Rodzic wychodzi albo chowa kartę: wysyłamy zaległe liczniki od razu
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return;
    if (!counted.has('menu_pokazane')) count('wizyta_bez_menu');
    flush();
  });
  window.addEventListener('pagehide', flush);

  // Linki i przyciski z data-usage="nazwa" liczą się same
  document.addEventListener('click', event => {
    const target = event.target && event.target.closest ? event.target.closest('[data-usage]') : null;
    if (target) count(target.dataset.usage);
  }, true);

  return { count };
})();

function countUsage(name) {
  UsageCounter.count(name);
}

// ============================================
// CZĘŚĆ 1: ZMIENNE GLOBALNE I ELEMENTY DOM
// ============================================

const devMenuToggle = document.getElementById('devMenuToggle');
const devMenu = document.getElementById('devMenu');
const themeToggleBtn = document.getElementById('themeToggleBtn');
const themeIcon = document.getElementById('themeIcon');
const toggleTextareaCheckbox = document.getElementById('toggleTextarea');
const convertedTextarea = document.getElementById('convertedText');
const convertButton = document.getElementById('convertBtn');
const toggleDebugCheckbox = document.getElementById('toggleDebug');
const debugBox = document.getElementById('debugBox');
const summaryBox = document.getElementById('summaryBox');
const generateMenuBtn = document.getElementById('generateMenuBtn');
const fileInput = document.getElementById('fileInput');
const loadingSpinner = document.getElementById('loadingSpinner');
const generateDeclarationBtn = document.getElementById('generateDeclarationBtn');
const historySection = document.getElementById('historySection');
const historyList = document.getElementById('historyList');
const expandHistoryBtn = document.getElementById('expandHistoryBtn');

let historyData = [];
let historyExpanded = false;

// Zmienne dla podpisu
let signatureCanvas = null;
let signatureCtx = null;
let isDrawing = false;
// LocalStorage keys
const STORAGE_KEYS = {
  childName: 'meal_declaration_child_name',
  childClass: 'meal_declaration_child_class',
  healthNotes: 'meal_declaration_health_notes',
  signature: 'meal_declaration_signature',
  selectionsPrefix: 'meal_selections_' // + MIESIAC_ROK, np. meal_selections_MAJ_2026
};

// -------------------------------------------------------
// Biblioteki ładowane dopiero wtedy, gdy są potrzebne
// -------------------------------------------------------
// jsPDF i czcionki (sam fonts.js waży ok. 1,7 MB) są potrzebne
// tylko do PDF, a Tippy tylko do dymków na komputerze. Dzięki temu strona
// na telefonie startuje dużo szybciej.

const LAZY_SCRIPTS = {
  jspdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  fonts: 'fonts.js',
  popper: 'https://unpkg.com/@popperjs/core@2',
  tippy: 'https://unpkg.com/tippy.js@6'
};
const loadedScripts = {};

function loadScriptOnce(src) {
  if (!loadedScripts[src]) {
    loadedScripts[src] = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.onload = resolve;
      script.onerror = () => {
        delete loadedScripts[src];
        reject(new Error('Nie udało się załadować ' + src));
      };
      document.head.appendChild(script);
    });
  }
  return loadedScripts[src];
}

function loadPdfLibraries() {
  return Promise.all([loadScriptOnce(LAZY_SCRIPTS.jspdf), loadScriptOnce(LAZY_SCRIPTS.fonts)]);
}

async function loadTooltipLibraries() {
  await loadScriptOnce(LAZY_SCRIPTS.popper);
  await loadScriptOnce(LAZY_SCRIPTS.tippy);
}

// -------------------------------------------------------
// Zapis / odczyt wyborów dań (checkboxy) per miesiąc
// -------------------------------------------------------

function getSelectionsKey(monthYear) {
  // monthYear np. "MAJ 2026" → klucz "meal_selections_MAJ_2026"
  return STORAGE_KEYS.selectionsPrefix + (monthYear || 'unknown').replace(/\s+/g, '_');
}

function saveSelections() {
  // Zbierz stan wszystkich wierszy z tabeli
  const rows = document.querySelectorAll('#menuTable tbody tr');
  if (!rows.length) return;

  const selections = {};
  rows.forEach(row => {
    if (row.classList.contains('table-secondary')) return; // weekend/święto
    const dateCell = row.cells[1]; // kolumna z datą np. "05.05"
    const checkboxes = row.querySelectorAll('input[type="checkbox"]');
    if (!dateCell || checkboxes.length < 2) return;
    const dateKey = dateCell.textContent.trim();
    selections[dateKey] = {
      first: checkboxes[0].checked,
      second: checkboxes[1].checked
    };
  });

  const monthYear = getMonthYear();
  const storageKey = getSelectionsKey(monthYear);
  localStorage.setItem(storageKey, JSON.stringify(selections));
}

function loadSelections(monthYear) {
  const storageKey = getSelectionsKey(monthYear);
  try {
    const raw = localStorage.getItem(storageKey);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function applySelections(savedSelections) {
  if (!savedSelections) return;
  const rows = document.querySelectorAll('#menuTable tbody tr');
  rows.forEach(row => {
    if (row.classList.contains('table-secondary')) return;
    const dateCell = row.cells[1];
    const checkboxes = row.querySelectorAll('input[type="checkbox"]');
    if (!dateCell || checkboxes.length < 2) return;
    const dateKey = dateCell.textContent.trim();
    if (savedSelections[dateKey] !== undefined) {
      const sel = savedSelections[dateKey];
      // Pierwsze danie
      checkboxes[0].checked = sel.first;
      checkboxes[0].dispatchEvent(new Event('change'));
      // Drugie danie
      checkboxes[1].checked = sel.second;
      checkboxes[1].dispatchEvent(new Event('change'));
    }
  });
}
// Funkcje do zarządzania localStorage
function loadSavedData() {
  const childName = localStorage.getItem(STORAGE_KEYS.childName) || '';
  const childClass = localStorage.getItem(STORAGE_KEYS.childClass) || '';
  const healthNotes = localStorage.getItem(STORAGE_KEYS.healthNotes) || 'brak';
  
  // Wypełnij pola EMAIL
  if (document.getElementById('childName')) {
    document.getElementById('childName').value = childName;
  }
  if (document.getElementById('childClass')) {
    document.getElementById('childClass').value = childClass;
  }
  if (document.getElementById('healthNotes')) {
    document.getElementById('healthNotes').value = healthNotes;
  }
  
  // Wypełnij pola PDF
  if (document.getElementById('childNamePDF')) {
    document.getElementById('childNamePDF').value = childName;
  }
  if (document.getElementById('childClassPDF')) {
    document.getElementById('childClassPDF').value = childClass;
  }
  if (document.getElementById('healthNotesPDF')) {
    document.getElementById('healthNotesPDF').value = healthNotes;
  }
  
  // Załaduj podpis jeśli istnieje
  const savedSignature = localStorage.getItem(STORAGE_KEYS.signature);
  if (savedSignature && signatureCanvas && signatureCtx) {
    const img = new Image();
    img.onload = function() {
      signatureCtx.drawImage(img, 0, 0);
    };
    img.src = savedSignature;
  }
}

function saveData() {
  // Pobierz dane z formularza EMAIL (priorytet)
  let childName = document.getElementById('childName')?.value || '';
  let childClass = document.getElementById('childClass')?.value || '';
  let healthNotes = document.getElementById('healthNotes')?.value || 'brak';
  
  // Jeśli puste, sprawdź formularz PDF
  if (!childName) childName = document.getElementById('childNamePDF')?.value || '';
  if (!childClass) childClass = document.getElementById('childClassPDF')?.value || '';
  if (!healthNotes || healthNotes === 'brak') {
    healthNotes = document.getElementById('healthNotesPDF')?.value || 'brak';
  }
  
  // Zapisz do localStorage
  localStorage.setItem(STORAGE_KEYS.childName, childName);
  localStorage.setItem(STORAGE_KEYS.childClass, childClass);
  localStorage.setItem(STORAGE_KEYS.healthNotes, healthNotes);
}

function syncFormData(sourceForm) {
  if (sourceForm === 'email') {
    // Skopiuj z EMAIL do PDF
    const childName = document.getElementById('childName')?.value || '';
    const childClass = document.getElementById('childClass')?.value || '';
    const healthNotes = document.getElementById('healthNotes')?.value || 'brak';
    
    if (document.getElementById('childNamePDF')) {
      document.getElementById('childNamePDF').value = childName;
    }
    if (document.getElementById('childClassPDF')) {
      document.getElementById('childClassPDF').value = childClass;
    }
    if (document.getElementById('healthNotesPDF')) {
      document.getElementById('healthNotesPDF').value = healthNotes;
    }
  } else if (sourceForm === 'pdf') {
    // Skopiuj z PDF do EMAIL
    const childName = document.getElementById('childNamePDF')?.value || '';
    const childClass = document.getElementById('childClassPDF')?.value || '';
    const healthNotes = document.getElementById('healthNotesPDF')?.value || 'brak';
    
    if (document.getElementById('childName')) {
      document.getElementById('childName').value = childName;
    }
    if (document.getElementById('childClass')) {
      document.getElementById('childClass').value = childClass;
    }
    if (document.getElementById('healthNotes')) {
      document.getElementById('healthNotes').value = healthNotes;
    }
  }
  
  saveData();
}
// Dodaj event listenery do pól formularza
function attachFormListeners() {
  // Pola EMAIL
  ['childName', 'childClass', 'healthNotes'].forEach(id => {
    const field = document.getElementById(id);
    if (field) {
      field.addEventListener('input', () => {
        syncFormData('email');
      });
    }
  });
  
  // Pola PDF
  ['childNamePDF', 'childClassPDF', 'healthNotesPDF'].forEach(id => {
    const field = document.getElementById(id);
    if (field) {
      field.addEventListener('input', () => {
        syncFormData('pdf');
      });
    }
  });
}
// ============================================
// CZĘŚĆ 2: INICJALIZACJA UI
// ============================================

// Menu deweloperskie
devMenuToggle.addEventListener('click', () => {
  devMenu.classList.toggle('d-none');
});

// Motyw ciemny/jasny
function applyTheme(theme) {
  if (theme === 'dark') {
    document.body.classList.add('dark-theme');
    themeIcon.textContent = '🌙';
  } else {
    document.body.classList.remove('dark-theme');
    themeIcon.textContent = '☀️';
  }
}

themeToggleBtn.addEventListener('click', () => {
  const isDark = document.body.classList.contains('dark-theme');
  const newTheme = isDark ? 'light' : 'dark';
  applyTheme(newTheme);
  localStorage.setItem('theme', newTheme);
});

// Bez zapisanego wyboru bierzemy motyw z ustawień telefonu/komputera
const savedTheme = localStorage.getItem('theme') ||
  (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
applyTheme(savedTheme);

// Obsługa widoczności
toggleTextareaCheckbox.addEventListener('change', function () {
  convertedTextarea.classList.toggle('d-none', !this.checked);
  convertButton.classList.toggle('d-none', !this.checked);
});

toggleDebugCheckbox.addEventListener('change', function () {
  debugBox.classList.toggle('d-none', !this.checked);
});

// ============================================
// CZĘŚĆ 3: OBSŁUGA HISTORII - LAZY LOADING
// ============================================

let allHistoryLoaded = false;
let autoOpenPending = true; // przy wejściu na stronę otwieramy najnowszy jadłospis z listy

function loadHistory() {
  fetch(`get_history.php?limit=1&v=${HISTORY_API_VERSION}`)
    .then(response => {
      if (!response.ok) {
        throw new Error('HTTP ' + response.status);
      }
      return response.json();
    })
    .then(data => {
      if (data.success && data.history && data.history.length > 0) {
        historyData = data.history;
        allHistoryLoaded = false;
        renderHistory();
        autoOpenNewestMenu();
      } else {
        autoOpenPending = false;
        historySection.classList.add('d-none');
        if (data.error) countUsage('problem_historia');
        if (toggleDebugCheckbox.checked && data.error) {
          debugBox.innerHTML = '⚠️ Historia: ' + data.error;
          debugBox.classList.remove('d-none');
        }
      }
    })
    .catch(error => {
      autoOpenPending = false;
      historySection.classList.add('d-none');
      countUsage('problem_historia');
      if (toggleDebugCheckbox.checked) {
        console.warn('Historia niedostępna:', error);
      }
    });
}

function loadMoreHistory() {
  expandHistoryBtn.disabled = true;
  expandHistoryBtn.textContent = 'Ładowanie...';
  
  fetch(`get_history.php?limit=20&v=${HISTORY_API_VERSION}`)
    .then(response => {
      if (!response.ok) {
        throw new Error('HTTP ' + response.status);
      }
      return response.json();
    })
    .then(data => {
      if (data.success && data.history) {
        historyData = data.history;
        allHistoryLoaded = true;
        renderHistory();
      } else {
        alert('❌ Błąd ładowania historii: ' + (data.error || 'Nieznany błąd'));
        expandHistoryBtn.textContent = 'Pokaż starsze jadłospisy';
        expandHistoryBtn.disabled = false;
      }
    })
    .catch(error => {
      console.error('Błąd ładowania historii:', error);
      alert('❌ Nie udało się załadować historii');
      expandHistoryBtn.textContent = 'Pokaż starsze jadłospisy';
      expandHistoryBtn.disabled = false;
    });
}

// Nazwa miesiąca jadłospisu z historii: z wyniku parsera (Month, Year), a dla
// starszych wpisów z nazwy pliku ("MENU_KATOLIK_Grudzień_2025.doc", "MENU_03.2026.doc")
const HISTORY_MONTH_STEMS = ['stycz', 'lut', 'mar', 'kwie', 'maj', 'czerw', 'lip', 'sierp', 'wrze', 'pazdz', 'listop', 'grud'];

function historyMenuLabel(item) {
  try {
    const parsed = JSON.parse(item.converted_text);
    if (parsed && parsed.Month && parsed.Year) return `${DECLARATION_MONTHS[parsed.Month]} ${parsed.Year}`;
  } catch (e) {}
  const name = String(item.filename).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l');
  const year = (name.match(/20\d\d/) || [''])[0];
  let month = HISTORY_MONTH_STEMS.findIndex(stem => name.includes(stem)) + 1;
  if (!month) {
    const numeric = name.match(/(?:^|[^\d])(0?[1-9]|1[0-2])[._-]20\d\d/);
    if (numeric) month = Number(numeric[1]);
  }
  return month ? `${DECLARATION_MONTHS[month]} ${year}`.trim() : null;
}

function renderHistory() {
  if (historyData.length === 0) {
    historySection.classList.add('d-none');
    return;
  }

  historySection.classList.remove('d-none');

  historyList.innerHTML = historyData.map((item, index) => {
    const label = historyMenuLabel(item);
    const filename = escapeHtml(item.filename);
    // Jadłospis, który jest teraz w tabeli (z listy albo właśnie wgrany)
    const isOpen = currentMenuSource !== null && item.converted_text === currentMenuSource;
    return `
      <button type="button" class="history-item${index === 0 ? ' is-latest' : ''}${isOpen ? ' is-open' : ''}" onclick="loadFromHistory(${Number(item.id)})">
        <span class="history-item-main">
          <strong>${label ? escapeHtml(label) : filename}</strong>
          ${index === 0 ? '<span class="history-badge">Najnowszy</span>' : ''}
          ${isOpen ? '<span class="history-badge is-open-badge">Otwarty</span>' : ''}
        </span>
        <small>${label ? filename + ' · ' : ''}wczytany ${escapeHtml(item.upload_date)}</small>
      </button>
    `;
  }).join('');

  if (!allHistoryLoaded && historyData.length === 1) {
    expandHistoryBtn.classList.remove('d-none');
    expandHistoryBtn.textContent = 'Pokaż starsze jadłospisy';
    expandHistoryBtn.disabled = false;
  } else if (allHistoryLoaded && historyData.length > 1) {
    expandHistoryBtn.classList.remove('d-none');
    expandHistoryBtn.textContent = 'Pokaż tylko najnowszy';
    expandHistoryBtn.disabled = false;
  } else {
    expandHistoryBtn.classList.add('d-none');
  }
}

expandHistoryBtn.addEventListener('click', () => {
  if (!allHistoryLoaded) {
    loadMoreHistory();
  } else {
    allHistoryLoaded = false;
    loadHistory();
  }
});

window.loadFromHistory = function(id) {
  countUsage('menu_z_listy');
  const item = historyData.find(h => h.id === id);
  if (item) openHistoryItem(item, true);
};

function openHistoryItem(item, scroll) {
  if (toggleDebugCheckbox.checked) {
    debugBox.innerHTML = `📂 Wczytano z historii: ${escapeHtml(item.filename)}<br>ID: ${Number(item.id)}`;
    debugBox.classList.remove('d-none');
  }
  convertedTextarea.value = item.converted_text;
  parseMenu(item.converted_text);
  // Na telefonie tabela jest niżej: po kliknięciu przewijamy do niej od razu
  if (scroll) document.querySelector('.area-menu')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// Przy wejściu na stronę tabela od razu pokazuje najnowszy jadłospis (bez przewijania),
// chyba że rodzic zdążył już coś otworzyć albo wybrał plik
function autoOpenNewestMenu() {
  if (!autoOpenPending) return;
  autoOpenPending = false;
  const busy = fileInput.files.length > 0 || !loadingSpinner.classList.contains('d-none');
  if (busy || document.querySelector('#menuTable tbody tr') || !historyData[0]) return;
  openHistoryItem(historyData[0], false);
}

// Pozycja listy po id; gdy nie ma jej wśród pokazanych, pobieramy dłuższą listę
async function findHistoryItem(id) {
  let item = historyData.find(h => h.id === id);
  if (item) return item;
  try {
    const data = await (await fetch(`get_history.php?limit=50&v=${HISTORY_API_VERSION}`)).json();
    item = (data.history || []).find(h => h.id === id);
  } catch (error) {
    console.warn('Lista jadłospisów niedostępna:', error);
  }
  return item || null;
}

// ============================================
// CZĘŚĆ 4: KONWERSJA PLIKÓW
// ============================================

convertButton.addEventListener('click', convertFileAndGenerateMenu);
generateMenuBtn.addEventListener('click', () => {
  if (!toggleTextareaCheckbox.checked) {
    convertFileAndGenerateMenu();
  } else {
    const text = convertedTextarea.value;
    if (!text) {
      if (toggleDebugCheckbox.checked) {
        debugBox.textContent = "Brak przekonwertowanego tekstu do przetworzenia.";
      }
      return;
    }
    loadingSpinner.classList.remove('d-none');
    setTimeout(() => {
      parseMenu(text);
      loadingSpinner.classList.add('d-none');
    }, 100);
  }
});

// Po wybraniu pliku menu wczytuje się od razu, bez dodatkowego kliknięcia
fileInput.addEventListener('change', () => {
  const file = fileInput.files[0];
  const title = document.getElementById('dropzoneTitle');
  if (title) title.textContent = file ? file.name : 'Wybierz plik z jadłospisem';
  if (file && !toggleTextareaCheckbox.checked) {
    convertFileAndGenerateMenu();
  }
});

// Przeciąganie pliku na pole wyboru (komputer)
const dropzone = document.getElementById('dropzone');
if (dropzone) {
  ['dragenter', 'dragover'].forEach(type => dropzone.addEventListener(type, e => {
    e.preventDefault();
    dropzone.classList.add('is-dragover');
  }));
  ['dragleave', 'drop'].forEach(type => dropzone.addEventListener(type, () => {
    dropzone.classList.remove('is-dragover');
  }));
  dropzone.addEventListener('drop', e => {
    e.preventDefault();
    if (!e.dataTransfer.files.length) return;
    fileInput.files = e.dataTransfer.files;
    fileInput.dispatchEvent(new Event('change'));
  });
}

function convertFileAndGenerateMenu() {
  const file = fileInput.files[0];
  if (!file) {
    if (toggleDebugCheckbox.checked) {
      debugBox.textContent = "Nie wybrano pliku do przesłania.";
      debugBox.classList.remove('d-none');
    }
    return;
  }
  
  checkFileExists(file.name).then(exists => {
    if (exists) {
      showDuplicateModal(exists, () => {
        uploadAndConvert(file);
      });
    } else {
      uploadAndConvert(file);
    }
  });
}

function checkFileExists(filename) {
  return fetch('check_file.php?filename=' + encodeURIComponent(filename))
    .then(response => response.json())
    .then(data => {
      if (data.exists) {
        return data.file;
      }
      return null;
    })
    .catch(error => {
      console.error('Błąd sprawdzania pliku:', error);
      return null;
    });
}

// Ten sam plik jest już na wspólnej liście: proponujemy otwarcie zapisanego wyniku
// (bez ponownego przetwarzania i zużywania limitów usług)
function showDuplicateModal(fileData, onConfirm) {
  countUsage('plik_juz_na_liscie');
  const raw = String(fileData.upload_date || '');
  const when = getTimeAgo(raw);
  const date = raw.match(/^(\d{4})-(\d\d)-(\d\d)/);
  const whenText = when === raw && date ? `${date[3]}.${date[2]}.${date[1]}` : when;
  openAppDialog('duplicateModal', `
    <h3 class="app-dialog-title">Ten jadłospis jest już na liście</h3>
    <p>Plik <strong>${escapeHtml(fileData.filename)}</strong> był już wczytany (${escapeHtml(whenText)}). Możesz go otworzyć od razu, bez ponownego przetwarzania.</p>
    <div class="app-dialog-actions">
      <button type="button" class="btn btn-primary" data-action="open">Otwórz zapisany</button>
      <button type="button" class="btn btn-soft" data-action="upload">Wgraj mimo to</button>
      <button type="button" class="btn btn-link-muted" data-action="close">Anuluj</button>
    </div>`, async action => {
    if (action === 'upload') onConfirm();
    if (action === 'open') {
      const item = await findHistoryItem(Number(fileData.id));
      if (item) openHistoryItem(item, true);
      else onConfirm();
    }
  }, { label: 'Jadłospis jest już na liście' });
}

// Odmiana liczebników: 1 minuta, 2 minuty, 5 minut
function polishPlural(count, one, few, many) {
  if (count === 1) return one;
  const last = count % 10;
  const lastTwo = count % 100;
  return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? few : many;
}

function getTimeAgo(dateString) {
  const diffMs = Date.now() - new Date(dateString.replace(' ', 'T')).getTime();
  if (!isFinite(diffMs)) return dateString;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'przed chwilą';
  if (diffMins < 60) return `${diffMins} ${polishPlural(diffMins, 'minutę', 'minuty', 'minut')} temu`;
  if (diffHours < 24) return `${diffHours} ${polishPlural(diffHours, 'godzinę', 'godziny', 'godzin')} temu`;
  if (diffDays === 1) return 'wczoraj';
  if (diffDays < 30) return `${diffDays} dni temu`;
  return dateString;
}

function uploadAndConvert(file) {
  const formData = new FormData();
  formData.append('file', file);
  if (analyticsVisitKey) formData.append('visit', analyticsVisitKey);
  loadingSpinner.classList.remove('d-none');
  
  if (toggleDebugCheckbox.checked) {
    debugBox.innerHTML = '📄 Wysyłanie pliku do konwersji...';
    debugBox.classList.remove('d-none');
  }
  
  fetch('convert.php', {
    method: 'POST',
    body: formData
  })
    .then(response => {
      if (toggleDebugCheckbox.checked) {
        debugBox.innerHTML += '<br>📡 Otrzymano odpowiedź, status: ' + response.status;
      }
      return response.text();
    })
    .then(text => {
      if (toggleDebugCheckbox.checked) {
        debugBox.innerHTML += '<br>📄 Surowa odpowiedź (pierwsze 500 znaków):<br><pre style="background:#f0f0f0;padding:10px;overflow:auto;max-height:200px;">' + 
          text.substring(0, 500).replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</pre>';
      }
      
      let data;
      try {
        data = JSON.parse(text);
        if (toggleDebugCheckbox.checked) {
          debugBox.innerHTML += '<br>✅ JSON poprawnie sparsowany';
        }
      } catch (e) {
        if (toggleDebugCheckbox.checked) {
          debugBox.innerHTML += '<br>❌ Błąd parsowania JSON: ' + e.message;
        }
        document.getElementById('warningBox').classList.remove('d-none');
        loadingSpinner.classList.add('d-none');
        countUsage('problem_plik_polaczenie');
        return;
      }
      
      if (data.Successful) {
        countUsage('menu_z_pliku');
        convertedTextarea.value = text;
        if (toggleDebugCheckbox.checked) {
          debugBox.innerHTML += '<br>✅ Plik został pomyślnie przekonwertowany';
        }
        parseMenu(text);
        loadHistory();
      } else {
        if (toggleDebugCheckbox.checked) {
          debugBox.innerHTML += '<br>❌ Konwersja nieudana: ' + (data.Error || 'Nieznany błąd');
          if (Array.isArray(data.Log)) {
            debugBox.innerHTML += '<br>' + data.Log.map(step => '• ' + String(step).replace(/</g, '&lt;')).join('<br>');
          }
        }
        // Serwer podaje konkretny powód (np. nieobsługiwany format, nieczytelne zdjęcie)
        countUsage('problem_plik');
        const warningBox = document.getElementById('warningBox');
        warningBox.textContent = data.Error || 'Zawartość pliku nie jest zgodna z oczekiwaniami!';
        warningBox.classList.remove('d-none');
      }
    })
    .catch(error => {
      if (toggleDebugCheckbox.checked) {
        debugBox.innerHTML += '<br>❌ Błąd podczas przesyłania pliku: ' + error.message;
      }
      countUsage('problem_plik_polaczenie');
      document.getElementById('warningBox').classList.remove('d-none');
    })
    .finally(() => {
      loadingSpinner.classList.add('d-none');
    });
}

// ============================================
// CZĘŚĆ 5: PARSOWANIE MENU
// ============================================

function updateDishVisualState(cell, isChecked) {
  if (window.innerWidth <= 768) {
    cell.classList.remove('selected', 'unselected');
    if (isChecked) {
      cell.classList.add('selected');
    } else {
      cell.classList.add('unselected');
    }
  }
}

// -------------------------------------------------------------------
// Nowa ścieżka: jadłospis rozpoznany na serwerze (dane.Format === 'table',
// patrz menu_parser.php). Dni, dania, miesiąc i rok są już gotowe, a uwagi
// parsera (np. brakujące dni, daty wyliczone z nazw dni) są w dane.Warnings.
// -------------------------------------------------------------------

// Rok jadłospisu podany przez serwer (ważne dla starszych jadłospisów z historii);
// bez niego rok wyliczamy jak dawniej z dzisiejszej daty
let menuYearFromFile = null;

// Dni wolne od zajęć (DD.MM): święta ustawowe i przerwy świąteczne. Szkoła jest wtedy
// zamknięta, więc ich brak w jadłospisie to nie błąd. Wielkanoc według algorytmu Meeusa/Jonesa/Butchera.
function polishHolidays(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  const afterEaster = days => {
    const date = new Date(year, month - 1, day + days);
    return `${pad2(date.getDate())}.${pad2(date.getMonth() + 1)}`;
  };
  const fixed = ['01.01', '06.01', '01.05', '03.05', '15.08', '01.11', '11.11', '25.12', '26.12'];
  if (year >= 2025) fixed.push('24.12'); // Wigilia jest wolna od 2025 roku
  // Zimowa przerwa świąteczna 23–31 grudnia i wiosenna od czwartku przed Wielkanocą do wtorku po niej
  for (let d = 23; d <= 31; d++) fixed.push(`${d}.12`);
  return new Set([...fixed, afterEaster(-3), afterEaster(-2), afterEaster(1), afterEaster(2), afterEaster(60)]);
}

// Parser zgłasza brakujące dni robocze; święta pomijamy (także w jadłospisach już zapisanych na liście)
function dropHolidayWarnings(warnings, year) {
  const holidays = polishHolidays(year || new Date().getFullYear());
  return (warnings || []).map(text => {
    const match = String(text).match(/^Brak w jadłospisie: (.+?)\. (Te dni.*)$/);
    if (!match) return text;
    const days = match[1].split(/,\s*/).filter(dayLabel => !holidays.has(dayLabel.trim()));
    return days.length ? `Brak w jadłospisie: ${days.join(', ')}. ${match[2]}` : null;
  }).filter(Boolean);
}

function showParseWarnings(warnings) {
  const box = document.getElementById('parseWarnings');
  if (!box) return;
  warnings = dropHolidayWarnings(warnings, menuYearFromFile);
  box.innerHTML = '';
  if (!warnings || !warnings.length) {
    box.classList.add('d-none');
    return;
  }
  countUsage('problem_menu_ostrzezenia');
  const title = document.createElement('strong');
  title.textContent = 'Sprawdź jadłospis:';
  const list = document.createElement('ul');
  warnings.forEach(text => {
    const item = document.createElement('li');
    item.textContent = text;
    list.appendChild(item);
  });
  box.append(title, list);
  box.classList.remove('d-none');
}

// Pole alergenów z tabeli bywa sklejone z dodatkami, np.
// "Surówka z białej kapusty (80 g), | Alergeny: 1, 3": dodatki i numery osobno
function splitAllergenField(text) {
  const value = String(text || '').trim();
  const match = value.match(/^(.*?)\|?\s*alergeny\s*:?\s*([\d\s,;.]*)$/i);
  if (match) return { extras: match[1].replace(/[\s,|;]+$/, '').trim(), codes: match[2].replace(/[\s,;.]+$/, '').trim() };
  if (/^[\d\s,;.]+$/.test(value)) return { extras: '', codes: value.replace(/[\s,;.]+$/, '') };
  return { extras: value.replace(/[\s,|;]+$/, ''), codes: '' };
}

// Tekst dania z jadłospisu bez śladów po wyciętych gramaturach (styczeń 2027: „jogurt naturalny –”,
// „drobiowy –, ziemniaki”, „ziemniaki –brokuły”); sama kreska (deser „—”) znaczy „nic”
function tidyDishText(text) {
  let s = String(text || '').replace(/\s+/g, ' ').trim();
  if (/^[\s\-–—.]*$/.test(s)) return '';
  s = s.replace(/\s*[–—-]\s*(?=,)/g, '')
    .replace(/\s*[–—-]$/, '')
    .replace(/ [–—-](?=\p{L})/gu, ', ')
    .replace(/\s+,/g, ',')
    .replace(/,(?=\p{L})/gu, ', ')
    .replace(/,{2,}/g, ',');
  return s.trim();
}

function parseMenuFromTableData(dane, ctx) {
  const { debugEnabled, debugBox, menuTableBody } = ctx;

  try {
    menuTableBody.innerHTML = '';
    menuYearFromFile = Number(dane.Year) || null;
    showParseWarnings(dane.Warnings);
    document.getElementById('warningBox')?.classList.add('d-none');

    const parsedDates = {};
    let monthNumber = Number(dane.Month) || 0;
    let monthName = getMonthName(monthNumber);

    dane.Days.forEach(d => {
      const parts = String(d.date || '').split('.');
      if (parts.length !== 2) return;
      const day = parts[0].padStart(2, '0');
      const month = parts[1].padStart(2, '0');
      const dateKey = `${day}.${month}`;
      if (!dane.Month) {
        monthNumber = parseInt(month, 10) || monthNumber;
        monthName = getMonthName(monthNumber) || monthName;
      }

      const allergenInfo = splitAllergenField(d.alergeny);
      parsedDates[dateKey] = {
        pierwszeDanie: tidyDishText(d.zupa) || null,
        drugieDanie: tidyDishText(d.drugieDanie) || null,
        deser: tidyDishText(d.deser),
        dodatki: allergenInfo.extras,
        alergeny: allergenInfo.codes
      };

      if (debugEnabled && debugBox) {
        debugBox.innerHTML += `🔎 ${dateKey}: 🥣 ${d.zupa || '-'} | 🍽️ ${d.drugieDanie || '-'}` +
          (d.deser ? ` | 🍰 ${d.deser}` : '') + (d.alergeny ? ` | ⚠️ ${d.alergeny}` : '') + '<br>';
      }
    });

    if (!monthNumber) {
      document.getElementById('warningBox')?.classList.remove('d-none');
      if (debugEnabled && debugBox) debugBox.innerHTML += '❌ Nie udało się ustalić miesiąca z jadłospisu.<br>';
      return;
    }

    // Jeśli convert.php znalazło cennik w dokumencie, zaktualizuj pola z cenami
    // automatycznie - dzięki temu przy każdej zmianie cen w jadłospisie
    // aplikacja nie wymaga już ręcznej edycji kodu.
    if (dane.Prices) {
      const firstPriceInput = document.getElementById('firstCoursePrice');
      const secondPriceInput = document.getElementById('secondCoursePrice');
      const comboPriceInput = document.getElementById('comboPrice');
      if (dane.Prices.zupa != null && firstPriceInput) firstPriceInput.value = dane.Prices.zupa.toFixed(2);
      if (dane.Prices.drugie != null && secondPriceInput) secondPriceInput.value = dane.Prices.drugie.toFixed(2);
      if (dane.Prices.zestaw != null && comboPriceInput) comboPriceInput.value = dane.Prices.zestaw.toFixed(2);
    }

    renderMenuCalendar(parsedDates, monthNumber, monthName, { debugEnabled, debugBox, menuTableBody });
  } catch (error) {
    document.getElementById('warningBox')?.classList.remove('d-none');
    if (debugEnabled && debugBox) {
      debugBox.innerHTML = `❌ Błąd parsowania (format tabelaryczny):<br>${error.message}<br><pre>${error.stack}</pre>`;
    } else {
      console.error('❌ Błąd parseMenuFromTableData:', error);
    }
  }
}

function parseMenu(jsonTekst) {
  // Zapamiętany do listy "Moje deklaracje" (ponowne otwarcie miesiąca)
  currentMenuSource = typeof jsonTekst === 'string' ? jsonTekst : JSON.stringify(jsonTekst);
  try {
    const toggleDebugElem = document.getElementById('toggleDebug') || window.toggleDebugCheckbox;
    const debugEnabled = !!(toggleDebugElem && toggleDebugElem.checked);
    const debugBox = document.getElementById('debugBox');
    const menuTableBody = document.querySelector('#menuTable tbody');

    let dane;
    try {
      dane = (typeof jsonTekst === 'object' && jsonTekst !== null) ? jsonTekst : JSON.parse(jsonTekst);
    } catch (e) {
      dane = { Successful: true, TextResult: String(jsonTekst) };
    }

    // Nowy format: jadłospis rozpoznany bezpośrednio z tabel pliku .docx
    // (patrz convert.php -> parseMenuDocxTables). Nie ma tu TextResult do
    // parsowania liniowego - dni są już gotowe w dane.Days.
    if (dane && dane.Successful && dane.Format === 'table' && Array.isArray(dane.Days)) {
      parseMenuFromTableData(dane, { debugEnabled, debugBox, menuTableBody });
      return;
    }
    menuYearFromFile = null;
    showParseWarnings([]);

    if (!dane || !dane.Successful || !dane.TextResult) {
      document.getElementById('warningBox')?.classList.remove('d-none');
      if (debugEnabled && debugBox) debugBox.innerHTML = 'Brak pola TextResult lub Successful=false';
      return;
    }

    let tekstMenu = dane.TextResult;

    if (!tekstMenu && typeof jsonTekst === 'string') {
      try {
        const maybe = JSON.parse(jsonTekst);
        if (maybe && maybe.TextResult) tekstMenu = maybe.TextResult;
      } catch (_) {}
    }

    if (typeof tekstMenu === 'string') {
      const ttrim = tekstMenu.trim();
      if (ttrim.startsWith('{') || ttrim.includes('"TextResult"')) {
        try {
          const nested = JSON.parse(tekstMenu);
          if (nested && nested.TextResult) tekstMenu = nested.TextResult;
        } catch (_) {}
      }
    }

    if (typeof tekstMenu === 'string') {
      tekstMenu = tekstMenu.replace(/\\\\r/g, '\\r').replace(/\\\\n/g, '\\n');
      tekstMenu = tekstMenu.replace(/\\r/g, '\r').replace(/\\n/g, '\n');
      tekstMenu = tekstMenu.replace(/\u00A0/g, ' ')
                           .replace(/[\u200B\u200C\u200D]+/g, '')
                           .replace(/\t+/g, ' ')
                           .replace(/[ ]{2,}/g, ' ')
                           .replace(/\r/g, '');
    }

    const linie = (typeof tekstMenu === 'string') ? tekstMenu.split('\n').map(l => l.trim()).filter(l => l !== '') : [];

    if (!menuTableBody) {
      if (debugEnabled && debugBox) debugBox.innerHTML = 'Brak elementu #menuTable tbody w DOM';
      return;
    }
    menuTableBody.innerHTML = '';

    let lp = 1;
    const parsedDates = {};
    let monthName = '';
    let monthNumber = 0;

    const dateRe = /([A-ZĄĆĘŁŃÓŚŹŻ]+\s+)?(\d{1,2})\.(\d{1,2})/i;

    for (let linia of linie) {
      const dateMatch = linia.match(dateRe);
      if (dateMatch) {
        const day = String(dateMatch[2]).padStart(2, '0');
        const month = String(dateMatch[3]).padStart(2, '0');
        const dateKey = `${day}.${month}`;
        monthNumber = parseInt(month, 10) || monthNumber;
        monthName = getMonthName(monthNumber) || monthName;
        parsedDates[dateKey] = { pierwszeDanie: null, drugieDanie: null };
        if (debugEnabled && debugBox) debugBox.innerHTML = (debugBox.innerHTML || '') + `🔎 Rozpoznano datę: ${dateKey} (${linia})<br>`;
        continue;
      }

      if (!linia || linia.length < 5 || linia.match(/^(DESER|SOBOTA|NIEDZIELA)$/i)) {
        continue;
      }

      const keys = Object.keys(parsedDates);
      const lastKey = keys.length ? keys[keys.length - 1] : null;
      
      if (lastKey && parsedDates[lastKey].pierwszeDanie === null) {
        parsedDates[lastKey].pierwszeDanie = linia;
        if (debugEnabled && debugBox) debugBox.innerHTML += `🲲 Pierwsze danie dla ${lastKey}: ${linia}<br>`;
      } else if (lastKey && parsedDates[lastKey].drugieDanie === null) {
        parsedDates[lastKey].drugieDanie = linia;
        if (debugEnabled && debugBox) debugBox.innerHTML += `🥘 Drugie danie dla ${lastKey}: ${linia}<br>`;
      } else {
        if (debugEnabled && debugBox) debugBox.innerHTML += `⚠️ Nieprzypisana linia: "${linia}"<br>`;
      }
    }

    if (debugEnabled) {
      console.log('📊 Parsowane daty:', parsedDates);
      console.table(parsedDates);
    }

    renderMenuCalendar(parsedDates, monthNumber, monthName, { debugEnabled, debugBox, menuTableBody });
  } catch (error) {
    document.getElementById('warningBox')?.classList.remove('d-none');
    if ((document.getElementById('toggleDebug') && document.getElementById('toggleDebug').checked) && document.getElementById('debugBox')) {
      document.getElementById('debugBox').innerHTML = `❌ Błąd parsowania:<br>${error.message}<br><pre>${error.stack}</pre>`;
    } else {
      console.error('❌ Błąd parseMenu:', error);
    }
  }
}

// -------------------------------------------------------------------
// Wspólna dla obu formatów (tekstowego i tabelarycznego) funkcja, która
// buduje pełny kalendarz miesiąca w #menuTable na podstawie już
// rozpoznanych dań przypisanych do konkretnych dat (parsedDates).
// -------------------------------------------------------------------
function renderMenuCalendar(parsedDates, monthNumber, monthName, ctx) {
  countUsage('menu_pokazane');
  const { debugEnabled, debugBox, menuTableBody } = ctx;
  let lp = 1;

  try {
    const today = new Date();
    const currentMonth = today.getMonth() + 1;
    const currentYear = today.getFullYear();

    console.log('📅 OKREŚLANIE ROKU:');
    console.log(`  Dzisiaj: ${today.toLocaleDateString('pl-PL')}`);
    console.log(`  Aktualny miesiąc: ${currentMonth}`);
    console.log(`  Parsowany miesiąc z menu: ${monthNumber}`);
    
    let targetYear = currentYear;
    
    if (monthNumber < currentMonth) {
      if (currentMonth - monthNumber > 6) {
        targetYear = currentYear + 1;
        console.log(`  ✅ Miesiąc ${monthNumber} po miesiącu ${currentMonth} → następny rok ${targetYear}`);
      } else {
        targetYear = currentYear;
        console.log(`  ✅ Używam bieżącego roku: ${targetYear}`);
      }
    } else if (monthNumber > currentMonth) {
      if (monthNumber - currentMonth > 6) {
        targetYear = currentYear - 1;
        console.log(`  ✅ Miesiąc ${monthNumber} przed miesiącem ${currentMonth} → poprzedni rok ${targetYear}`);
      } else {
        targetYear = currentYear;
        console.log(`  ✅ Używam bieżącego roku: ${targetYear}`);
      }
    } else {
      console.log(`  ✅ Ten sam miesiąc - używam bieżącego roku: ${targetYear}`);
    }

    if (menuYearFromFile) targetYear = menuYearFromFile;
    const monthString = String(monthNumber).padStart(2, '0');

    const firstDayOfMonth = new Date(targetYear, monthNumber - 1, 1);
    const lastDayOfMonth = new Date(targetYear, monthNumber, 0);

    console.log(`📅 KALENDARZ dla ${monthString}/${targetYear}:`);
    console.log(`  Pierwszy dzień: ${firstDayOfMonth.toLocaleDateString('pl-PL', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}`);
    console.log(`  Dzień tygodnia pierwszego dnia: ${firstDayOfMonth.getDay()} (0=Niedziela, 1=Poniedziałek, ...)`);
    console.log(`  Ostatni dzień: ${lastDayOfMonth.toLocaleDateString('pl-PL', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}`);

    const totalDays = lastDayOfMonth.getDate();
    let dateLogCount = 0;
    
    for (let day = 1; day <= totalDays; day++) {
      const currentDate = new Date(targetYear, monthNumber - 1, day);
      const dayOfWeek = getDayOfWeekPL(currentDate.getDay(), window.innerWidth <= 768);
      const dayOfMonth = String(day).padStart(2, '0');
      const dateKey = `${dayOfMonth}.${monthString}`;
      
      if (debugEnabled && dateLogCount < 5) {
        console.log(`  ${dateKey} → ${currentDate.toLocaleDateString('pl-PL', { weekday: 'long' })} (index: ${currentDate.getDay()})`);
        dateLogCount++;
      }
      
      const row = menuTableBody.insertRow();
      // Klasy dla CSS: weekendy są ukryte, poniedziałek zaczyna nowy tydzień
      if (currentDate.getDay() === 0 || currentDate.getDay() === 6) row.classList.add('weekend-row');
      if (currentDate.getDay() === 1) row.classList.add('week-start');
      row.dataset.wd = currentDate.getDay();
      row.insertCell().textContent = lp++;
      row.insertCell().textContent = dateKey;
      row.insertCell().textContent = dayOfWeek;
      
      const cellPierwsze = row.insertCell();
      cellPierwsze.classList.add('cell-first-dish');
      const cellWyborPierwsze = row.insertCell();
      cellWyborPierwsze.classList.add('cell-first-choice');
      const cellDrugie = row.insertCell();
      cellDrugie.classList.add('cell-second-dish');
      const cellWyborDrugie = row.insertCell();
      cellWyborDrugie.classList.add('cell-second-choice');

      if (parsedDates[dateKey]) {
        // Kliknięcie daty pokazuje opis dań z tego dnia (na telefonie nie ma dymków)
        row.classList.add('has-info');
        [row.cells[1], row.cells[2]].forEach(cell => cell.addEventListener('click', () => openDayInfo(row)));

        cellPierwsze.textContent = parsedDates[dateKey].pierwszeDanie || '';
        cellPierwsze.classList.add('dish-name', 'cell-first-dish');
        
        const checkboxPierwsze = document.createElement('input');
        checkboxPierwsze.type = 'checkbox';
        checkboxPierwsze.classList.add('form-check-input', 'dish-checkbox');
        checkboxPierwsze.checked = !!parsedDates[dateKey].pierwszeDanie;
        cellWyborPierwsze.appendChild(checkboxPierwsze);
        
        cellPierwsze.dataset.checked = checkboxPierwsze.checked;
        updateDishVisualState(cellPierwsze, checkboxPierwsze.checked);
        
        cellPierwsze.addEventListener('click', function(e) {
          if (window.innerWidth <= 768) {
            e.stopPropagation();
            checkboxPierwsze.checked = !checkboxPierwsze.checked;
            cellPierwsze.dataset.checked = checkboxPierwsze.checked;
            updateDishVisualState(cellPierwsze, checkboxPierwsze.checked);
            checkboxPierwsze.dispatchEvent(new Event('change'));
          }
        });

        cellDrugie.textContent = parsedDates[dateKey].drugieDanie || '';
        cellDrugie.classList.add('dish-name', 'cell-second-dish');
        // Dodatkowe info z tabeli jadłospisu (jeśli dostępne) - pokazywane
        // tylko w dymku z definicją, nie wchodzi do samej nazwy dania.
        if (parsedDates[dateKey].deser) cellDrugie.dataset.deser = parsedDates[dateKey].deser;
        if (parsedDates[dateKey].alergeny) cellDrugie.dataset.alergeny = parsedDates[dateKey].alergeny;
        if (parsedDates[dateKey].dodatki) cellDrugie.dataset.dodatki = parsedDates[dateKey].dodatki;
        
        const checkboxDrugie = document.createElement('input');
        checkboxDrugie.type = 'checkbox';
        checkboxDrugie.classList.add('form-check-input', 'dish-checkbox');
        checkboxDrugie.checked = !!parsedDates[dateKey].drugieDanie;
        cellWyborDrugie.appendChild(checkboxDrugie);
        
        cellDrugie.dataset.checked = checkboxDrugie.checked;
        updateDishVisualState(cellDrugie, checkboxDrugie.checked);
        
        cellDrugie.addEventListener('click', function(e) {
          if (window.innerWidth <= 768) {
            e.stopPropagation();
            checkboxDrugie.checked = !checkboxDrugie.checked;
            cellDrugie.dataset.checked = checkboxDrugie.checked;
            updateDishVisualState(cellDrugie, checkboxDrugie.checked);
            checkboxDrugie.dispatchEvent(new Event('change'));
          }
        });
        
        checkboxPierwsze.addEventListener('change', function() {
          updateDishVisualState(cellPierwsze, this.checked);
          saveSelections();
        });
        
        checkboxDrugie.addEventListener('change', function() {
          updateDishVisualState(cellDrugie, this.checked);
          saveSelections();
        });
      } else {
        row.classList.add('table-secondary');
      }
    }

    document.getElementById('summaryMonth') && (document.getElementById('summaryMonth').textContent = monthName);
    const summaryBox = document.getElementById('summaryBox');
    if (summaryBox) summaryBox.classList.remove('d-none');
    document.getElementById('fridgeCalendarSection')?.classList.remove('d-none');
    document.getElementById('mobileTotalBar')?.classList.remove('d-none');
    watchMobileBar();

    // Przywróć zapisane wybory użytkownika (jeśli istnieją dla tego miesiąca), a gdy
    // przeglądarka ich nie ma, wybory z ostatniej wysłanej deklaracji na ten miesiąc
    const monthYear = getMonthYear();
    let savedSelections = loadSelections(monthYear);
    const declared = savedSelections ? null : getDeclaredSelections(getMenuPeriod());
    if (declared) savedSelections = declared.selections;
    if (savedSelections) {
      applySelections(savedSelections);
      console.log(`✅ Przywrócono wybory dla ${monthYear}`);
    }
    if (declared) {
      saveSelections();
      showSimpleToast(`Wybory z deklaracji wysłanej ${formatDateTime(declared.sentAt)}`, 'success');
    }
    // Lista "Czego dziecko nie je" (CZĘŚĆ 18): w nowym miesiącu odznacza sama
    const foodChange = reconcileFoodRules(!savedSelections);
    if (foodChange.unchecked) showSimpleToast(describeFoodChange(foodChange), 'success');

attachSummaryListeners();
    attachTooltipListeners();
    attachSelectAllListeners();
    // Stan przycisków "Wszystkie zupy / drugie" na telefonie
    if (window.innerWidth <= 768) {
      updateMobileButtonState('first');
      updateMobileButtonState('second');
    }
    afterMenuRendered();
    if (historyData.length) renderHistory();
  } catch (error) {
    document.getElementById('warningBox')?.classList.remove('d-none');
    if ((document.getElementById('toggleDebug') && document.getElementById('toggleDebug').checked) && document.getElementById('debugBox')) {
      document.getElementById('debugBox').innerHTML = `❌ Błąd parsowania:<br>${error.message}<br><pre>${error.stack}</pre>`;
    } else {
      console.error('❌ Błąd renderMenuCalendar:', error);
    }
  }
}

// ============================================
// CZĘŚĆ 6: FUNKCJE POMOCNICZE
// ============================================

function getMonthName(monthNumber) {
  const months = ["", "stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"];
  return months[monthNumber] || "";
}

function getDayOfWeekPL(dayIndex, short = false) {
  if (short || window.innerWidth <= 768) {
    const daysShort = ["Ndz", "Pon", "Wt", "Śr", "Czw", "Pt", "Sob"];
    return daysShort[dayIndex];
  }
  const days = ["Niedziela", "Poniedziałek", "Wtorek", "Środa", "Czwartek", "Piątek", "Sobota"];
  return days[dayIndex];
}

function attachSummaryListeners() {
  const firstCoursePriceInput = document.getElementById('firstCoursePrice');
  const secondCoursePriceInput = document.getElementById('secondCoursePrice');
  const comboPriceInput = document.getElementById('comboPrice');
  const rows = document.querySelectorAll('#menuTable tbody tr');
  const selectedFirstCoursesCountSpan = document.getElementById('selectedFirstCoursesCount');
  const totalFirstCoursesCostSpan = document.getElementById('totalFirstCoursesCost');
  const selectedSecondCoursesCountSpan = document.getElementById('selectedSecondCoursesCount');
  const totalSecondCoursesCostSpan = document.getElementById('totalSecondCoursesCost');
  const totalCostAllMealsSpan = document.getElementById('totalCostAllMeals');
// Aktualizuj przyciski mobilne przy każdej zmianie
  if (window.innerWidth <= 768) {
    updateMobileButtonState('first');
    updateMobileButtonState('second');
  }
  const updateSummary = () => {
    let countFirst = 0;
    let countSecond = 0;
    let countCombo = 0; // dni, gdzie wybrano ZARÓWNO zupę, jak i drugie danie (cena zestawu)

    rows.forEach(row => {
      if (!row.classList.contains('table-secondary')) {
        const checkboxes = row.querySelectorAll('input[type="checkbox"]');
        if (checkboxes.length === 2) {
          const firstChecked = checkboxes[0].checked;
          const secondChecked = checkboxes[1].checked;
          if (firstChecked && secondChecked) {
            countCombo++;
          } else if (firstChecked) {
            countFirst++;
          } else if (secondChecked) {
            countSecond++;
          }
        }
      }
    });

    const priceFirst = parseFloat(firstCoursePriceInput.value) || 0;
    const priceSecond = parseFloat(secondCoursePriceInput.value) || 0;
    // Cena zestawu (zupa + drugie danie tego samego dnia) - jeśli nie ma
    // osobnego pola z ceną zestawu, licz jak dotychczas jako sumę cen.
    const priceCombo = comboPriceInput && comboPriceInput.value !== ''
      ? (parseFloat(comboPriceInput.value) || 0)
      : (priceFirst + priceSecond);

    const totalFirstCost = countFirst * priceFirst;
    const totalSecondCost = countSecond * priceSecond;
    const totalComboCost = countCombo * priceCombo;
    const totalAllMealsCost = totalFirstCost + totalSecondCost + totalComboCost;

    // Liczby "zaznaczonych" zup/drugich dań pokazujemy łącznie z tymi
    // wybranymi w ramach zestawu, żeby liczniki się zgadzały z tabelą.
    selectedFirstCoursesCountSpan.textContent = countFirst + countCombo;
    totalFirstCoursesCostSpan.textContent = totalFirstCost.toFixed(2);
    selectedSecondCoursesCountSpan.textContent = countSecond + countCombo;
    totalSecondCoursesCostSpan.textContent = totalSecondCost.toFixed(2);
    totalCostAllMealsSpan.textContent = totalAllMealsCost.toFixed(2);
    updatePaymentDeduction();

    // Dolny pasek na telefonie
    const mobileTotal = document.getElementById('mobileTotalCost');
    const mobileDays = document.getElementById('mobileMealDays');
    if (mobileTotal) mobileTotal.textContent = totalAllMealsCost.toFixed(2);
    if (mobileDays) mobileDays.textContent = countFirst + countSecond + countCombo;

    const comboInfoSpan = document.getElementById('comboSelectedInfo');
    if (comboInfoSpan) {
      comboInfoSpan.textContent = countCombo > 0
        ? `w tym ${countCombo} dni w cenie zestawu (${priceCombo.toFixed(2)} zł/dzień) = ${totalComboCost.toFixed(2)} zł`
        : '';
    }
  };

  firstCoursePriceInput.addEventListener('input', updateSummary);
  secondCoursePriceInput.addEventListener('input', updateSummary);
  if (comboPriceInput) comboPriceInput.addEventListener('input', updateSummary);
rows.forEach(row => {
    row.querySelectorAll('input[type="checkbox"]').forEach((checkbox, index) => {
      checkbox.addEventListener('change', () => {
        updateSummary();
        // Aktualizuj stan przycisku mobilnego po zmianie
        if (window.innerWidth <= 768) {
          const column = index === 0 ? 'first' : 'second';
          updateMobileButtonState(column);
        }
      });
    });
  });
  updateSummary();
}

// -------------------------------------------------------
// Opisy dań w dymkach
// -------------------------------------------------------
// Opisy daje dish_info.php: najpierw z bazy, a dania jeszcze nieopisane
// opisuje AI (albo słownik i Wikipedia) i zapisuje w bazie, więc o każde
// danie pytamy zewnętrzną usługę tylko raz.

const dishDescriptions = new Map(); // nazwa dania z tabeli -> { text, source }
const pendingDishNames = new Set();
const DISH_INFO_CHUNK = 15;
const DISH_SOURCE_LABELS = {
  ai: 'Opis przygotowany przez AI',
  wikipedia: 'Źródło: Wikipedia',
  slownik: 'Opis ze słownika strony'
};

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function dishTooltipContent(el) {
  const info = dishDescriptions.get(el.textContent.trim());
  let html;
  if (!info) {
    html = '<span class="dish-tip-note">Wczytuję opis dania</span>';
  } else if (info.text) {
    html = escapeHtml(info.text);
    if (DISH_SOURCE_LABELS[info.source]) {
      html += `<br><small class="dish-tip-note">${DISH_SOURCE_LABELS[info.source]}</small>`;
    }
  } else {
    html = '<span class="dish-tip-note">Brak opisu tego dania</span>';
  }
  dishExtraLines(el).forEach(line => { html += `<br><small>${line}</small>`; });
  return html;
}

// Dodatki, deser, alergeny i to, czego dziecko nie je (dymek i okno dnia)
function dishExtraLines(cell) {
  const lines = [];
  if (cell.dataset.dodatki) lines.push(`🥗 Dodatki: ${escapeHtml(cell.dataset.dodatki)}`);
  if (cell.dataset.deser) lines.push(`🍰 Deser: ${escapeHtml(cell.dataset.deser)}`);
  if (cell.dataset.alergeny) lines.push(`⚠️ Alergeny: ${escapeHtml(describeAllergens(cell.dataset.alergeny))}`);
  foodHitsForCell(cell).forEach(hit => {
    lines.push(hit.level === 'tak' ? `🚫 Dziecko nie je: ${escapeHtml(hit.why)}` : `❔ Sprawdź: ${escapeHtml(hit.why)}`);
  });
  return lines;
}

function refreshDishTooltips() {
  document.querySelectorAll('.dish-name').forEach(el => {
    if (el._tippy) el._tippy.setContent(dishTooltipContent(el));
  });
  refreshDayInfo();
}

// Pobiera opisy dań, których jeszcze nie znamy, po kilkanaście w jednym zapytaniu
async function fetchDishDescriptions(dishes) {
  const missing = dishes.filter(dish => !dishDescriptions.has(dish.name) && !pendingDishNames.has(dish.name));
  missing.forEach(dish => pendingDishNames.add(dish.name));
  const stats = {};
  for (let i = 0; i < missing.length; i += DISH_INFO_CHUNK) {
    const chunk = missing.slice(i, i + DISH_INFO_CHUNK);
    try {
      const response = await fetch('dish_info.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dishes: chunk, debug: toggleDebugCheckbox.checked })
      });
      const data = await response.json();
      if (!data.Successful) throw new Error(data.Detail || data.Error || 'brak odpowiedzi');
      chunk.forEach(dish => dishDescriptions.set(dish.name, data.Descriptions[dish.name] || { text: null, source: 'brak' }));
      Object.entries(data.Stats || {}).forEach(([source, count]) => { stats[source] = (stats[source] || 0) + count; });
    } catch (error) {
      console.warn('Opisy dań niedostępne:', error);
      chunk.forEach(dish => dishDescriptions.set(dish.name, { text: null, source: 'brak' }));
    }
    chunk.forEach(dish => pendingDishNames.delete(dish.name));
    refreshDishTooltips();
  }
  if (toggleDebugCheckbox.checked && missing.length) {
    debugBox.innerHTML += '<br><br><strong>📚 Opisy dań:</strong> ' +
      Object.entries(stats).map(([source, count]) => `${escapeHtml(source)}: ${count}`).join(', ');
  }
}

async function attachTooltipListeners() {
  const dishes = [];
  const seen = new Set();
  document.querySelectorAll('.dish-name').forEach(el => {
    const name = el.textContent.trim();
    if (!name || seen.has(name)) return;
    seen.add(name);
    dishes.push({ name, kind: el.classList.contains('cell-first-dish') ? 'zupa' : 'drugie' });
  });

  // Dymki tylko na komputerze; na telefonie opis pokazuje okno dnia (openDayInfo)
  if (window.innerWidth > 768) {
    try {
      await loadTooltipLibraries();
      const theme = document.body.classList.contains('dark-theme') ? 'dark' : 'light';
      document.querySelectorAll('.dish-name').forEach(el => {
        if (!el.textContent.trim()) return;
        if (el._tippy) el._tippy.setContent(dishTooltipContent(el));
        else tippy(el, { content: dishTooltipContent(el), allowHTML: true, theme, placement: 'top' });
      });
    } catch (error) {
      console.warn('Dymki z opisami dań niedostępne:', error);
    }
  }

  await fetchDishDescriptions(dishes);
}

function attachSelectAllListeners() {
  const selectAllFirst = document.getElementById('selectAllFirst');
  const selectAllSecond = document.getElementById('selectAllSecond');
  
  function updateCheckboxState(selectAllCheckbox, columnIndex) {
    const rows = document.querySelectorAll('#menuTable tbody tr');
    let checkedCount = 0;
    let totalCount = 0;
    
    rows.forEach(row => {
      if (!row.classList.contains('table-secondary')) {
        const checkboxes = row.querySelectorAll('input[type="checkbox"]');
        if (checkboxes[columnIndex]) {
          totalCount++;
          if (checkboxes[columnIndex].checked) {
            checkedCount++;
          }
        }
      }
    });
    
    if (checkedCount === 0) {
      selectAllCheckbox.checked = false;
      selectAllCheckbox.indeterminate = false;
      selectAllCheckbox.classList.remove('indeterminate');
    } else if (checkedCount === totalCount) {
      selectAllCheckbox.checked = true;
      selectAllCheckbox.indeterminate = false;
      selectAllCheckbox.classList.remove('indeterminate');
    } else {
      selectAllCheckbox.checked = false;
      selectAllCheckbox.indeterminate = true;
      selectAllCheckbox.classList.add('indeterminate');
    }
  }
  
  if (selectAllFirst) {
    selectAllFirst.addEventListener('change', function() {
      const rows = document.querySelectorAll('#menuTable tbody tr');
      const shouldCheck = !this.indeterminate && this.checked;
      
      rows.forEach(row => {
        if (!row.classList.contains('table-secondary')) {
          const checkboxes = row.querySelectorAll('input[type="checkbox"]');
          if (checkboxes[0]) {
            checkboxes[0].checked = shouldCheck;
            const cell = checkboxes[0].closest('tr').querySelector('.cell-first-dish');
            if (cell) {
              updateDishVisualState(cell, shouldCheck);
            }
            checkboxes[0].dispatchEvent(new Event('change'));
          }
        }
      });
      
      this.indeterminate = false;
      this.classList.remove('indeterminate');
    });
  }
  
  if (selectAllSecond) {
    selectAllSecond.addEventListener('change', function() {
      const rows = document.querySelectorAll('#menuTable tbody tr');
      const shouldCheck = !this.indeterminate && this.checked;
      
      rows.forEach(row => {
        if (!row.classList.contains('table-secondary')) {
          const checkboxes = row.querySelectorAll('input[type="checkbox"]');
          if (checkboxes[1]) {
            checkboxes[1].checked = shouldCheck;
            const cell = checkboxes[1].closest('tr').querySelector('.cell-second-dish');
            if (cell) {
              updateDishVisualState(cell, shouldCheck);
            }
            checkboxes[1].dispatchEvent(new Event('change'));
          }
        }
      });
      
      this.indeterminate = false;
      this.classList.remove('indeterminate');
    });
  }
  
  // Nasłuchuj zmian w checkboxach wierszy
  const rows = document.querySelectorAll('#menuTable tbody tr');
  rows.forEach(row => {
    const checkboxes = row.querySelectorAll('input[type="checkbox"]');
    if (checkboxes[0]) {
      checkboxes[0].addEventListener('change', () => {
        if (selectAllFirst) updateCheckboxState(selectAllFirst, 0);
      });
    }
    if (checkboxes[1]) {
      checkboxes[1].addEventListener('change', () => {
        if (selectAllSecond) updateCheckboxState(selectAllSecond, 1);
      });
    }
  });
  
  if (selectAllFirst) updateCheckboxState(selectAllFirst, 0);
  if (selectAllSecond) updateCheckboxState(selectAllSecond, 1);
}

// ============================================
// CZĘŚĆ 7: GENEROWANIE DEKLARACJI
// ============================================

generateDeclarationBtn.addEventListener('click', generateDeclaration);

// Przycisk "Deklaracja" z dolnego paska na telefonie
// Dolny pasek prowadzi do deklaracji, więc przy niej znika i nie zasłania pól ani przycisków wysyłki
function watchMobileBar() {
  const bar = document.getElementById('mobileTotalBar');
  const card = document.getElementById('declarationCard');
  if (!bar || !card || bar.dataset.watched || !('IntersectionObserver' in window)) return;
  bar.dataset.watched = '1';
  new IntersectionObserver(entries => {
    bar.classList.toggle('is-away', entries[entries.length - 1].isIntersecting);
  }, { rootMargin: '0px 0px -35% 0px' }).observe(card);
}

function goToDeclaration() {
  generateDeclaration();
  document.getElementById('declarationCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function generateDeclaration() {
  countUsage('deklaracja_tabela');
  const rows = [...document.querySelectorAll('#menuTable tbody tr')];
  if (rows.length === 0) {
    document.getElementById('declarationTableContainer').innerHTML = '<p>Brak danych w tabeli.</p>';
    return;
  }

  const today = new Date();
  const currentMonth = today.getMonth() + 1;
  const currentYear = today.getFullYear();
  
  let firstMonth = null;
  for (let i = 0; i < rows.length; i++) {
    const dateText = (rows[i].cells[1] && rows[i].cells[1].textContent) ? rows[i].cells[1].textContent.trim() : '';
    if (dateText) {
      const parts = dateText.split('.');
      if (parts.length === 2) {
        firstMonth = Number(parts[1]);
        break;
      }
    }
  }
  
  if (!firstMonth) {
    document.getElementById('declarationTableContainer').innerHTML = '<p>Nie można określić miesiąca.</p>';
    return;
  }
  
  let targetYear = currentYear;
  
  if (firstMonth < currentMonth) {
    if (currentMonth - firstMonth > 6) {
      targetYear = currentYear + 1;
    }
  } else if (firstMonth > currentMonth) {
    if (firstMonth - currentMonth > 6) {
      targetYear = currentYear - 1;
    }
  }
  if (menuYearFromFile) targetYear = menuYearFromFile;

  rows.forEach(r => {
    const dateText = (r.cells[1] && r.cells[1].textContent) ? r.cells[1].textContent.trim() : '';
    if (!dateText) {
      r._val = '-';
      r._wd = null;
      r._date = '';
      return;
    }

    const parts = dateText.split('.');
    const dd = Number(parts[0]);
    const mm = Number(parts[1]);
    const d = new Date(targetYear, mm - 1, dd);
    const wd = d.getDay();

    let v;
    if (r.classList.contains('table-secondary')) v = 'X';
    else {
      const checkboxes = r.querySelectorAll('input[type=checkbox]');
      const cb1 = checkboxes[0] || { checked: false };
      const cb2 = checkboxes[1] || { checked: false };
      v = cb1.checked && cb2.checked ? '3' : cb1.checked ? '1' : cb2.checked ? '2' : '-';
    }

    const ddStr = String(dd).padStart(2, '0');
    const mmStr = String(mm).padStart(2, '0');
    r._val = v;
    r._wd = wd;
    r._date = `${ddStr}.${mmStr}`;
  });

  let firstWorkingDayIndex = -1;
  for (let i = 0; i < rows.length; i++) {
    const wd = rows[i]._wd;
    if (wd >= 1 && wd <= 5) {
      firstWorkingDayIndex = i;
      break;
    }
  }

  if (firstWorkingDayIndex === -1) {
    document.getElementById('declarationTableContainer').innerHTML = '<p>Brak dni roboczych w miesiącu.</p>';
    return;
  }

  let html = '<table border="1" style="width:100%; border-collapse:collapse; table-layout:fixed;">';
  html += '<tbody>';

  let currentIndex = firstWorkingDayIndex;
  
  while (currentIndex < rows.length) {
    html += '<tr>';
    
    for (let col = 0; col < 5; col++) {
      const expectedWd = col + 1;
      
      if (currentIndex >= rows.length) {
        html += `<td style="border:1px solid black; padding:6px;">&nbsp;</td>`;
        continue;
      }

      const r = rows[currentIndex];
      const wd = r._wd;
      
      if (wd === 0 || wd === 6) {
        html += `<td style="border:1px solid black; padding:6px;">&nbsp;</td>`;
        if (col === 4) currentIndex++;
        continue;
      }

      if (wd === expectedWd) {
        const dateText = r._date || '';
        if (r._val === 'X') {
          html += `<td style="border:1px solid black; padding:6px; text-align:center;">
                     <div>${dateText}</div><div style="font-weight:600;">X</div>
                   </td>`;
        } else {
          html += `<td style="border:1px solid black; padding:6px; text-align:center;">
                     <div>${dateText}</div><div>${r._val}</div>
                   </td>`;
        }
        currentIndex++;
      } else {
        html += `<td style="border:1px solid black; padding:6px;">&nbsp;</td>`;
      }
    }
    
    html += '</tr>';
    
    while (currentIndex < rows.length) {
      const wd = rows[currentIndex]._wd;
      if (wd === 1) break;
      if (wd >= 2 && wd <= 5) break;
      currentIndex++;
    }
  }

  html += '</tbody></table>';
  document.getElementById('declarationTableContainer').innerHTML = html;
  document.getElementById('declarationActions').classList.remove('d-none');
  saveDeclarationSnapshot();
  // Od teraz tabela zmienia się razem z zaznaczeniami (CZĘŚĆ 17)
  declarationMonthShown = getMonthYear();
  document.getElementById('declarationLiveNote')?.classList.remove('d-none');
}

// ============================================
// CZĘŚĆ 8: KOPIOWANIE TABELI
// ============================================

function copyDeclarationTable() {
  flushDeclarationRefresh(); // tabela zgodna z ostatnimi zmianami
  const sourceTable = document.querySelector('#declarationTableContainer table');
  if (!sourceTable) {
    alert('Brak tabeli do skopiowania');
    return;
  }

  const copyContainer = document.createElement('div');
  copyContainer.style.cssText = `
    position: fixed;
    left: -9999px;
    top: -9999px;
    width: 800px;
  `;
  copyContainer.contentEditable = 'true';
  
  const newTable = document.createElement('table');
  newTable.style.cssText = `
    border-collapse: collapse;
    width: 100%;
    font-family: Arial, sans-serif;
    font-size: 11pt;
    table-layout: fixed;
  `;
  
  const tbody = document.createElement('tbody');
  
  const rows = sourceTable.querySelectorAll('tr');
  
  rows.forEach((sourceRow) => {
    const newRow = document.createElement('tr');
    
    const cells = sourceRow.querySelectorAll('td');
    cells.forEach((sourceCell) => {
      const newCell = document.createElement('td');
      
      newCell.style.cssText = `
        border: 1px solid #000;
        padding: 8px 4px;
        text-align: center;
        vertical-align: middle;
        width: 20%;
        height: 50px;
        background: white;
        color: black;
      `;
      
      const divs = sourceCell.querySelectorAll('div');
      
      if (divs.length === 2) {
        const date = divs[0].textContent.trim();
        const value = divs[1].textContent.trim();
        const isX = value === 'X';
        
        const dateDiv = document.createElement('div');
        dateDiv.textContent = date;
        dateDiv.style.cssText = `
          margin-bottom: 4px;
          font-size: 10pt;
          line-height: 1.2;
        `;
        
        const valueDiv = document.createElement('div');
        valueDiv.textContent = value;
        valueDiv.style.cssText = `
          font-weight: ${isX ? 'bold' : '600'};
          font-size: ${isX ? '14pt' : '12pt'};
          line-height: 1.2;
        `;
        
        newCell.appendChild(dateDiv);
        newCell.appendChild(valueDiv);
        
      } else if (divs.length === 1) {
        const text = divs[0].textContent.trim();
        const singleDiv = document.createElement('div');
        singleDiv.textContent = text;
        singleDiv.style.cssText = 'line-height: 1.2;';
        newCell.appendChild(singleDiv);
      } else {
        newCell.textContent = sourceCell.textContent.trim() || '\u00A0';
      }
      
      newRow.appendChild(newCell);
    });
    
    tbody.appendChild(newRow);
  });
  
  newTable.appendChild(tbody);
  copyContainer.appendChild(newTable);
  document.body.appendChild(copyContainer);
  
  try {
    const range = document.createRange();
    range.selectNodeContents(copyContainer);
    
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    
    if (navigator.clipboard && window.ClipboardItem) {
      const htmlContent = copyContainer.innerHTML;
      const textContent = copyContainer.innerText;
      
      const htmlBlob = new Blob([htmlContent], { type: 'text/html' });
      const textBlob = new Blob([textContent], { type: 'text/plain' });
      
      navigator.clipboard.write([
        new ClipboardItem({
          'text/html': htmlBlob,
          'text/plain': textBlob
        })
      ]).then(() => {
        cleanupAndShowSuccess(copyContainer, selection);
      }).catch(() => {
        tryExecCommand(copyContainer, selection);
      });
    } else {
      tryExecCommand(copyContainer, selection);
    }
  } catch (error) {
    document.body.removeChild(copyContainer);
    showSimpleToast('❌ Nie udało się skopiować', 'error');
  }
}

function tryExecCommand(copyContainer, selection) {
  let success = false;
  try {
    success = document.execCommand('copy');
  } catch (err) {
    console.error('execCommand error:', err);
  }
  
  if (success) {
    cleanupAndShowSuccess(copyContainer, selection);
  } else {
    cleanupAndShowSuccess(copyContainer, selection, false);
  }
}

function cleanupAndShowSuccess(copyContainer, selection, showNotification = true) {
  if (selection) {
    selection.removeAllRanges();
  }
  if (copyContainer && copyContainer.parentNode) {
    document.body.removeChild(copyContainer);
  }
  
  if (showNotification) {
    showSimpleToast('✅ Tabela skopiowana! Wklej ją w e-mailu', 'success');
    recordDeclarationSend('kopia');
  }
}

// ============================================
// CZĘŚĆ 9: WYSYŁANIE EMAILI (BEZ MODALI)
// ============================================

function showEmailForm() {
  syncFormData('pdf'); // Synchronizuj dane z PDF do EMAIL
  updatePdfMailNotes();
  document.getElementById('emailFormSection').classList.remove('d-none');
  document.getElementById('pdfFormSection').classList.add('d-none');
  document.getElementById('emailFormSection').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function hideEmailForm() {
  document.getElementById('emailFormSection').classList.add('d-none');
}


// -------------------------------------------------------
// Deklaracja w treści e-maila
// -------------------------------------------------------
// Treść ma wyglądać jak deklaracja szkoły, z tabelą. Gmail wysyła ją prosto z konta rodzica
// (Gmail API, to samo okienko co PDF). Link do innej poczty przenosi tylko zwykły tekst, więc
// tam deklaracja trafia do schowka, a rodzic wkleja ją w otwartej wiadomości.

const MAIL_READY_DIALOG = 'mailReady';

// Deklaracja do treści e-maila: układ, wyróżnienia i pisownia jak we wzorze szkoły i w PDF
// (createPDFDocument). Style są w elementach, bo poczta gubi blok <style>. Białe tło, żeby
// w ciemnym motywie poczty czarny tekst i ramki były widoczne.
function buildDeclarationLetter(data) {
  const table = data.tableHTML ? new DOMParser().parseFromString(data.tableHTML, 'text/html').querySelector('table') : null;
  const grid = fitDeclarationGrid(table ? readDeclarationGrid(table) : []);
  const soup = formatDeclarationPrice(data.firstPrice, 8.5);
  const main = formatDeclarationPrice(data.secondPrice, 18);
  const both = formatDeclarationPrice(data.totalPrice, 23.5);
  const period = String(data.monthYear || '').trim();
  const split = period.lastIndexOf(' ');
  const month = (split > 0 ? period.slice(0, split) : period).toUpperCase();
  const year = split > 0 ? period.slice(split + 1) : '';
  const name = String(data.childName || '').trim();
  const cls = String(data.childClass || '').trim();
  const notes = String(data.healthNotes || '').trim();
  const school = 'agnieszkakupczyk@katolik.info.pl';
  const header = ['KARTA ZGŁOSZENIA DZIECKA NA OBIADY', 'w Katolickiej Szkole Podstawowej im. św. Jana Pawła II w Gdyni', `rok szkolny ${getSchoolYear()}`];

  const p = (content, css = '') => `<p style="margin:0 0 8px;${css}">${content}</p>`;
  const plain = text => `<span style="font-weight:normal">${text}</span>`;
  const red = text => `<span style="color:#ff0000">${text}</span>`;
  const dotted = (text, width) => `<span style="display:inline-block;min-width:${width}px;padding:0 6px;border-bottom:1px dotted #000;text-align:center;font-weight:bold">${escapeHtml(text) || '&nbsp;'}</span>`;
  const li = (content, css = 'font-weight:bold') => `<li style="margin:0 0 6px;${css}">${content}</li>`;
  const cell = day => day && day.value !== 'X'
    ? `<td style="width:20%;border:1px solid #000;padding:6px;text-align:left;vertical-align:top">${escapeHtml(day.date)} <b style="padding-left:8px">${escapeHtml(day.value)}</b></td>`
    : '<td style="width:20%;border:1px solid #000;padding:6px;text-align:center;vertical-align:top">X</td>';

  const html = `<div style="max-width:680px;padding:12px;overflow-wrap:anywhere;background:#fff;color:#000;font-family:'Times New Roman',Times,serif;font-size:16px;line-height:1.4">` +
    p(header.join('<br>'), 'margin-bottom:24px;text-align:center;font-weight:bold') +
    p(`Proszę o przyjęcie dziecka ${dotted(name, 180)} klasa ${dotted(cls, 40)}`, 'margin-bottom:16px') +
    p(`na obiady – <b>${escapeHtml(month)}</b> ${escapeHtml(year)} roku`) +
    p(`wpisz <b>1</b> – jeśli decydujesz się <b>tylko na zupę cena – ${soup} zł</b>`) +
    p(`wpisz <b>2</b> – jeśli decydujesz się na <b>drugie danie – ${main} zł</b>`) +
    p(`wpisz <b>3</b> – jeśli decydujesz się na <b>zupę i drugie danie – ${both} zł</b>`) +
    (grid.length
      ? `<table style="width:100%;margin:8px 0;border-collapse:collapse;table-layout:fixed;color:#000;font-family:'Times New Roman',Times,serif;font-size:16px"><tbody>${grid.map(row => `<tr>${[0, 1, 2, 3, 4].map(i => cell(row[i])).join('')}</tr>`).join('')}</tbody></table>`
      : '') +
    p('Zobowiązuję się do:', 'margin-bottom:12px') +
    '<ol style="margin:0 0 20px;padding-left:28px">' +
    li(`${plain('Regularnego wpłacania należności za obiady z góry')} <u style="background:#ffff00">gotówką</u> ${plain('- za zamówiony okres.')}`) +
    li(`${plain('Wpłaty przyjmowane będą')} ${red('tylko do 10 dnia')} ${plain('miesiąca za miesiąc bieżący w sekretariacie szkoły.')}`) +
    li(`${plain('Zgłaszania nieobecności dziecka na obiadach najpóźniej')} do dnia następnego do godz. 8.00 mailem na adres: ${red(school)}`) +
    li('Po godz. 8.00 zgłoszenia nieobecności nie będą uwzględniane.') +
    li('Tylko zgłoszone nieobecności będą odliczone przy płatności w następnym miesiącu.') +
    li(`${plain('Deklaracje należy składać tylko elektronicznie na adres')} ${school}`, 'font-weight:bold;color:#ff0000') +
    li(`Deklaracje na obiady należy składać do ostatniego dnia każdego miesiąca na kolejny miesiąc.<br>${plain('Bieżący jadłospis jest wywieszany na tablicy ogłoszeń w skrzydle edukacji wczesnoszkolnej')}`) +
    li(`Ewentualne zalecenia zdrowotne dziecka ${dotted(notes, 120)}`, 'font-weight:normal') +
    '</ol>' +
    p(`Gdynia, <b>${getCurrentDate()}</b> r.`, 'margin-bottom:0') +
    '</div>';

  // Wersja tekstowa dla programów bez formatowania
  const weekdays = ['pn', 'wt', 'śr', 'cz', 'pt'];
  const weeks = grid.map(row => row.map((day, i) => day ? `${weekdays[i]} ${day.date}: ${day.value}` : '').filter(Boolean).join('\n')).filter(Boolean);
  const text = [
    header.join('\n'),
    `Proszę o przyjęcie dziecka: ${name}, klasa ${cls}\nna obiady – ${month} ${year} roku\n` +
      `wpisz 1 – jeśli decydujesz się tylko na zupę cena – ${soup} zł\n` +
      `wpisz 2 – jeśli decydujesz się na drugie danie – ${main} zł\n` +
      `wpisz 3 – jeśli decydujesz się na zupę i drugie danie – ${both} zł`,
    ...weeks,
    ['Zobowiązuję się do:',
      '1. Regularnego wpłacania należności za obiady z góry gotówką - za zamówiony okres.',
      '2. Wpłaty przyjmowane będą tylko do 10 dnia miesiąca za miesiąc bieżący w sekretariacie szkoły.',
      `3. Zgłaszania nieobecności dziecka na obiadach najpóźniej do dnia następnego do godz. 8.00 mailem na adres: ${school}`,
      '4. Po godz. 8.00 zgłoszenia nieobecności nie będą uwzględniane.',
      '5. Tylko zgłoszone nieobecności będą odliczone przy płatności w następnym miesiącu.',
      `6. Deklaracje należy składać tylko elektronicznie na adres ${school}`,
      '7. Deklaracje na obiady należy składać do ostatniego dnia każdego miesiąca na kolejny miesiąc. Bieżący jadłospis jest wywieszany na tablicy ogłoszeń w skrzydle edukacji wczesnoszkolnej',
      `8. Ewentualne zalecenia zdrowotne dziecka: ${notes}`].join('\n'),
    `Gdynia, ${getCurrentDate()} r.`
  ].join('\n\n');
  return { html, text };
}

// Wspólne dane wysyłki; null, gdy adres odbiorcy jest zły
function readDeclarationMail() {
  flushDeclarationRefresh(); // tabela zgodna z ostatnimi zmianami
  const to = getDeclarationRecipient();
  if (!to.split(/[,;\s]+/).filter(Boolean).every(isMailAddress)) {
    showSimpleToast(`❌ Adres odbiorcy „${to}” wygląda na niepełny`, 'error');
    document.getElementById('emailTo').focus();
    return null;
  }
  const childName = document.getElementById('childName').value.trim();
  const letter = getDeclarationLetter();
  return {
    to,
    childName,
    childClass: document.getElementById('childClass').value.trim(),
    subject: `Deklaracja obiadowa - ${childName || 'Dziecko'} - ${getMonthYear()}`,
    text: letter.text,
    html: letter.html
  };
}

function isPhoneLayout() {
  return window.matchMedia('(max-width: 768px)').matches;
}

function sendViaGmail() {
  const mail = readDeclarationMail();
  if (!mail) return;
  if (isGmailSendEnabled()) openGmailSendDialog(false, null, mail);
  else openPasteMail(isPhoneLayout() ? 'telefon' : 'gmail', mail);
}

function sendViaOutlook() {
  const mail = readDeclarationMail();
  if (mail) openPasteMail('outlook', mail);
}

// Program pocztowy na komputerze albo aplikacja poczty na telefonie
function sendViaLocalClient() {
  const mail = readDeclarationMail();
  if (mail) openPasteMail(isPhoneLayout() ? 'telefon' : 'local', mail);
}

// Inna poczta: deklaracja z tabelą do schowka, nowa wiadomość z adresem i tematem, a w treści
// „Wklej”. Pusta treść jest celowa: wpisany tekst nie miałby tabeli.
function openPasteMail(client, mail) {
  const names = { gmail: 'Gmaila', outlook: 'Outlooka', local: 'program pocztowy', telefon: 'pocztę' };
  const openLabel = `Skopiuj i otwórz ${names[client]}`;
  let copied = false;
  let recorded = false;
  const html = `
    <h3 class="app-dialog-title">Wklej deklarację do wiadomości</h3>
    <ol class="paste-steps">
      <li>Kliknij „${openLabel}”. Adres i temat wpiszą się same.</li>
      <li>${client === 'telefon'
        ? 'W wiadomości przytrzymaj palec na pustej treści i wybierz „Wklej”.'
        : 'W wiadomości kliknij pustą treść i naciśnij Ctrl+V.'}</li>
      <li>Sprawdź, czy widać tabelę, i wyślij.</li>
    </ol>
    <dl class="gmail-send-summary">
      <dt>Do</dt><dd>${escapeHtml(mail.to)}</dd>
      <dt>Temat</dt><dd>${escapeHtml(mail.subject)}</dd>
    </dl>
    <div class="mail-preview" tabindex="0" aria-label="Podgląd deklaracji">${mail.html}</div>
    <p class="gmail-send-status" data-mail-status role="status" aria-live="polite"></p>
    <div class="app-dialog-actions">
      <button type="button" class="btn btn-primary" data-action="open"><svg class="icon"><use href="#i-mail"/></svg><span>${openLabel}</span></button>
      <button type="button" class="btn btn-link-muted" data-action="close">Zamknij</button>
    </div>`;
  const dialog = openAppDialog(MAIL_READY_DIALOG, html, action => {
    if (action !== 'open') return false;
    if (copied) openMail(); // od razu po kliknięciu, żeby przeglądarka nie zablokowała karty
    else copyDeclarationLetter(mail, ok => {
      copied = ok;
      if (ok) openMail();
      else setStatus('Nie udało się skopiować deklaracji. Wyślij ją z Gmaila albo jako PDF.', true);
    });
    return true;
  }, { sheet: true, label: 'Deklaracja do wklejenia w wiadomości' });

  function setStatus(message, error = false) {
    const status = dialog.querySelector('[data-mail-status]');
    status.textContent = message;
    status.classList.toggle('is-error', error);
  }

  function openMail() {
    if (!dialog.isConnected) return;
    dialog.querySelector('[data-action="open"] span').textContent = 'Otwórz jeszcze raz';
    if (client === 'local' || client === 'telefon') openMailtoLink(buildMailtoUrl(mail.to, mail.subject, ''));
    else {
      const tab = client === 'outlook'
        ? window.open('https://outlook.live.com/mail/0/deeplink/compose' +
          `?to=${encodeURIComponent(mail.to)}&subject=${encodeURIComponent(mail.subject)}`, '_blank')
        : openGmailCompose(mail.to, mail.subject, '');
      if (!tab) {
        setStatus('Deklaracja jest skopiowana, ale przeglądarka zablokowała nową kartę. Kliknij „Otwórz jeszcze raz”.', true);
        return;
      }
    }
    setStatus('Deklaracja jest skopiowana. Wklej ją w treści wiadomości.' +
      (client === 'outlook' ? ' Jeśli pojawi się strona Microsoftu, zaloguj się i kliknij „Otwórz jeszcze raz”.' : ''));
    if (!recorded) recordDeclarationSend(client, mail.to);
    recorded = true;
  }
}

// Kopiuje deklarację jako tabelę, a dla pól bez formatowania także jako zwykły tekst
function copyDeclarationLetter({ html, text }, callback) {
  if (navigator.clipboard && window.ClipboardItem) {
    navigator.clipboard.write([new ClipboardItem({
      'text/html': new Blob([html], { type: 'text/html' }),
      'text/plain': new Blob([text], { type: 'text/plain' })
    })])
      .then(() => callback && callback(true))
      .catch(() => copyRichFallback(html, callback));
  } else {
    copyRichFallback(html, callback);
  }
}

// Zapamiętana deklaracja (cały dokument) do schowka; starsze zapisy miały style w bloku <style>,
// więc ramki tabeli wpisujemy do komórek
function letterFromDocument(html) {
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  body.querySelectorAll('style, script').forEach(el => el.remove());
  body.querySelectorAll('table:not([style*="collapse"])').forEach(el => { el.style.borderCollapse = 'collapse'; });
  body.querySelectorAll('td').forEach(el => {
    if (!el.style.borderTopStyle) el.style.cssText += ';border:1px solid #000;padding:6px;text-align:center';
  });
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:-9999px;top:0;width:800px';
  box.innerHTML = body.innerHTML;
  document.body.appendChild(box);
  const text = box.innerText.trim();
  box.remove();
  return { html: body.innerHTML.trim(), text };
}

// Bez Clipboard API: zaznaczenie i polecenie kopiowania (też tabela i tekst)
function copyRichFallback(html, callback) {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;left:-9999px;top:0;width:800px;background:#fff;';
  el.innerHTML = html;
  document.body.appendChild(el);
  let ok = false;
  try {
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    ok = document.execCommand('copy');
    sel.removeAllRanges();
  } catch (e) {
    ok = false;
  }
  el.remove();
  if (callback) callback(ok);
}

function buildMailtoUrl(to, subject, body) {
  const address = String(to || '').split(/[,;\s]+/).filter(Boolean)
    .map(item => encodeURIComponent(item).replace(/%40/g, '@')).join(',');
  return `mailto:${address}?subject=${encodeURIComponent(subject)}` +
    (body ? `&body=${encodeURIComponent(body.replace(/\r?\n/g, '\r\n'))}` : '');
}

// Osobna funkcja, żeby test mógł podejrzeć link zamiast otwierać pocztę
function openMailtoLink(url) {
  window.location.href = url;
}

function getDeclarationLetter() {
  const firstPrice = document.getElementById('firstCoursePrice').value;
  const secondPrice = document.getElementById('secondCoursePrice').value;
  return buildDeclarationLetter({
    childName: document.getElementById('childName').value,
    childClass: document.getElementById('childClass').value,
    healthNotes: document.getElementById('healthNotes').value || 'brak',
    monthYear: getMonthYear(),
    firstPrice,
    secondPrice,
    totalPrice: getComboPriceValue(firstPrice, secondPrice),
    tableHTML: document.querySelector('#declarationTableContainer table')?.outerHTML || ''
  });
}

// Cena "zestawu" (zupa + drugie danie tego samego dnia) - jeśli w formularzu
// jest osobne pole #comboPrice (wypełniane automatycznie z cennika w
// jadłospisie), używamy go. W przeciwnym razie liczymy jak dawniej: sumę cen.
function getComboPriceValue(firstCoursePrice, secondCoursePrice) {
  const comboInput = document.getElementById('comboPrice');
  if (comboInput && comboInput.value !== '') {
    return parseFloat(comboInput.value).toFixed(2);
  }
  return (parseFloat(firstCoursePrice) + parseFloat(secondCoursePrice)).toFixed(2);
}

function getMonthYear() {
  // Pobierz wiersze z tabeli menu
  const rows = document.querySelectorAll('#menuTable tbody tr');
  if (rows.length === 0) return '';
  
  // Znajdź pierwszą datę
  const firstDate = rows[0].cells[1]?.textContent || '';
  const parts = firstDate.split('.');
  
  if (parts.length !== 2) return '';
  
  const month = parseInt(parts[1]);
  
  // Określ rok (ta sama logika co w parseMenu)
  const currentMonth = new Date().getMonth() + 1;
  const currentYear = new Date().getFullYear();
  let targetYear = currentYear;
  
  if (month < currentMonth) {
    if (currentMonth - month > 6) {
      targetYear = currentYear + 1;
    }
  } else if (month > currentMonth) {
    if (month - currentMonth > 6) {
      targetYear = currentYear - 1;
    }
  }
  
  if (menuYearFromFile) targetYear = menuYearFromFile;

  // Nazwy miesięcy w MIANOWNIKU (nieodmienione)
  const monthNames = ['', 'STYCZEŃ', 'LUTY', 'MARZEC', 'KWIECIEŃ', 'MAJ', 'CZERWIEC', 
                      'LIPIEC', 'SIERPIEŃ', 'WRZESIEŃ', 'PAŹDZIERNIK', 'LISTOPAD', 'GRUDZIEŃ'];
  
  return `${monthNames[month]} ${targetYear}`;
}

// Rok szkolny miesiąca z deklaracji (wrzesień 2026 to 2026/2027, nawet gdy deklaracja
// powstaje w sierpniu); bez jadłospisu w tabeli liczony od dzisiejszej daty
function getSchoolYear() {
  const period = getMenuPeriod();
  const now = new Date();
  const year = period ? period.year : now.getFullYear();
  const month = period ? period.month : now.getMonth() + 1;
  if (month >= 9) {
    return `${year}/${year + 1}`;
  } else {
    return `${year - 1}/${year}`;
  }
}

function getCurrentDate() {
  const now = new Date();
  const day = String(now.getDate()).padStart(2, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const year = now.getFullYear();
  return `${day}.${month}.${year}`;
}

// Cały dokument z deklaracją: zapamiętana treść wysyłki w Moich deklaracjach
function declarationDocument(data) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${buildDeclarationLetter(data).html}</body></html>`;
}

// ============================================
// CZĘŚĆ 10: GENEROWANIE PDF
// ============================================

function showPDFForm() {
  // Biblioteki PDF pobieramy w tle, zanim użytkownik kliknie "Generuj"
  loadPdfLibraries().catch(() => {});
  syncFormData('email'); // Synchronizuj dane z EMAIL do PDF
  updatePdfMailNotes();
  document.getElementById('pdfFormSection').classList.remove('d-none');
  document.getElementById('emailFormSection').classList.add('d-none');
  document.getElementById('signatureSection').classList.add('d-none');
  document.getElementById('pdfFormSection').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function hidePDFForm() {
  document.getElementById('pdfFormSection').classList.add('d-none');
  document.getElementById('signatureSection').classList.add('d-none');
}

function toggleSignatureSection() {
  const section = document.getElementById('signatureSection');
  if (section.classList.contains('d-none')) {
    section.classList.remove('d-none');
    section.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    initSignatureCanvas();
  } else {
    section.classList.add('d-none');
  }
}

// Dane do PDF z formularza (i podpis). Zwraca null, gdy czegoś brakuje; komunikat już widać.
function readDeclarationPdfInput(withSignature) {
  flushDeclarationRefresh(); // tabela zgodna z ostatnimi zmianami
  const table = document.querySelector('#declarationTableContainer table');
  if (!table) {
    alert('❌ Najpierw wygeneruj tabelę deklaracji!');
    return null;
  }

  let signatureImage = null;
  if (withSignature) {
    if (!signatureCanvas || !signatureCtx) {
      alert('⚠️ Błąd: Canvas podpisu nie został zainicjalizowany!');
      return null;
    }
    const canvasData = signatureCtx.getImageData(0, 0, signatureCanvas.width, signatureCanvas.height);
    if (!canvasData.data.some(channel => channel !== 0)) {
      alert('⚠️ Proszę najpierw złożyć podpis!');
      return null;
    }
    signatureImage = signatureCanvas.toDataURL('image/png');
  }

  const firstCoursePrice = document.getElementById('firstCoursePrice').value;
  const secondCoursePrice = document.getElementById('secondCoursePrice').value;
  return {
    childName: document.getElementById('childNamePDF').value.trim() || '',
    childClass: document.getElementById('childClassPDF').value.trim() || '',
    healthNotes: document.getElementById('healthNotesPDF').value.trim() || 'brak',
    monthYear: getMonthYear(),
    firstCoursePrice,
    secondCoursePrice,
    totalPrice: getComboPriceValue(firstCoursePrice, secondCoursePrice),
    table,
    signatureImage
  };
}

function buildDeclarationPdf(input) {
  return createPDFDocument(input.childName, input.childClass, input.monthYear, input.firstCoursePrice,
    input.secondCoursePrice, input.totalPrice, input.healthNotes, input.table, input.signatureImage);
}

async function downloadDeclarationPdf(withSignature) {
  const input = readDeclarationPdfInput(withSignature);
  if (!input) return;
  try {
    showSimpleToast(withSignature ? '📄 Generowanie PDF z podpisem...' : '📄 Generowanie PDF...', 'info');
    const pdf = await buildDeclarationPdf(input);
    pdf.doc.save(pdf.fileName);
    showSimpleToast(withSignature ? '✅ PDF z podpisem wygenerowany i pobrany!' : '✅ PDF wygenerowany i pobrany!', 'success');
    recordDeclarationSend(withSignature ? 'pdf-podpis' : 'pdf');
  } catch (error) {
    console.error('Błąd generowania PDF:', error);
    showSimpleToast('❌ Błąd podczas generowania PDF', 'error');
  }
}

function generatePDFWithoutSignature() {
  return downloadDeclarationPdf(false);
}

function generatePDFWithSignature() {
  return downloadDeclarationPdf(true);
}

// -------------------------------------------------------
// Deklaracja w PDF jako załącznik e-maila
// -------------------------------------------------------
// Telefon: systemowe „Udostępnij” dołącza PDF do nowej wiadomości razem z tematem
// i treścią (np. w Gmailu). Adresu odbiorcy nie da się tak przekazać, więc trafia
// do schowka. Komputer: PDF się pobiera, a Gmail otwiera się z adresem, tematem
// i treścią; wystarczy przeciągnąć do niego plik.

function getDeclarationRecipient() {
  return (document.getElementById('emailTo')?.value || '').trim() || SCHOOL_EMAIL;
}

function declarationPdfMail(input) {
  const who = [input.childName, input.childClass ? `klasa ${input.childClass}` : ''].filter(Boolean).join(', ');
  return {
    subject: `Deklaracja obiadowa - ${input.childName || 'Dziecko'} - ${input.monthYear}`,
    body: `Dzień dobry,\n\nw załączniku przesyłam deklarację obiadową na ${String(input.monthYear || '').toLowerCase()}` +
      `${who ? ` (${who})` : ''}.\n\nPozdrawiam`
  };
}

// Telefon albo tablet, którego przeglądarka umie udostępnić plik PDF
function canSharePdfFile() {
  if (!navigator.share || !navigator.canShare) return false;
  if (!(window.matchMedia && matchMedia('(pointer: coarse)').matches)) return false;
  try {
    return navigator.canShare({ files: [new File(['%PDF-1.4'], 'deklaracja.pdf', { type: 'application/pdf' })] });
  } catch (error) {
    return false;
  }
}

function copyTextQuietly(text) {
  try {
    return navigator.clipboard ? navigator.clipboard.writeText(text).then(() => true, () => false) : Promise.resolve(false);
  } catch (error) {
    return Promise.resolve(false);
  }
}

function openGmailCompose(to, subject, body) {
  return window.open('https://mail.google.com/mail/?view=cm&fs=1' +
    `&to=${encodeURIComponent(to)}&su=${encodeURIComponent(subject)}` + (body ? `&body=${encodeURIComponent(body)}` : ''), '_blank');
}

// Podpowiedź pod przyciskami „Wyślij PDF e-mailem”
function updatePdfMailNotes() {
  const to = getDeclarationRecipient();
  const text = isGmailSendEnabled()
    ? `PDF wyślesz prosto ze swojego Gmaila na adres ${to}: sprawdzisz dane w okienku i klikniesz „Wyślij z Gmaila”. Masz inną pocztę? Wybierz w okienku „Inna poczta”.`
    : canSharePdfFile()
    ? `Otworzy się okno „Udostępnij”: wybierz Gmail. PDF będzie już w załączniku, temat i treść wpiszą się same. Adres ${to} skopiuje się do schowka: wklej go w polu „Do”.`
    : `PDF się pobierze, a Gmail otworzy się z adresem ${to}, tematem i treścią. Przeciągnij pobrany plik do wiadomości i wyślij.`;
  document.querySelectorAll('[data-pdf-mail-note]').forEach(note => { note.textContent = text; });
}

document.getElementById('emailTo')?.addEventListener('input', updatePdfMailNotes);

async function sendDeclarationPdf(withSignature, options = {}) {
  // Wywołanie z formularza e-mail: dane dziecka trafiają też do formularza PDF
  if (!document.getElementById('emailFormSection').classList.contains('d-none')) syncFormData('email');
  const input = readDeclarationPdfInput(withSignature);
  if (!input) return;
  // Wysyłka prosto z Gmaila (okienko z podsumowaniem); „Inna poczta” wraca tutaj
  if (isGmailSendEnabled() && !options.skipGmail) {
    openGmailSendDialog(withSignature, input);
    return;
  }
  const to = getDeclarationRecipient();
  const { subject, body } = declarationPdfMail(input);
  const method = withSignature ? 'pdf-podpis-mail' : 'pdf-mail';
  const share = canSharePdfFile();

  // Schowek i nowa karta od razu po kliknięciu: później przeglądarka mogłaby je zablokować
  const copied = share ? copyTextQuietly(to) : null;
  if (!share) openGmailCompose(to, subject, body);

  let pdf;
  try {
    showSimpleToast('📄 Przygotowuję PDF...', 'info');
    pdf = await buildDeclarationPdf(input);
  } catch (error) {
    console.error('Błąd generowania PDF:', error);
    showSimpleToast('❌ Błąd podczas generowania PDF', 'error');
    return;
  }

  if (!share) {
    pdf.doc.save(pdf.fileName);
    recordDeclarationSend(method, to);
    showSimpleToast('📎 PDF pobrany. W Gmailu przeciągnij plik do wiadomości (albo „Załącz pliki”) i wyślij.', 'success');
    return;
  }

  const file = new File([pdf.doc.output('blob')], pdf.fileName, { type: 'application/pdf' });
  const shareData = { files: [file], title: subject, text: body };
  showSimpleToast(await copied ? `📋 Adres ${to} jest w schowku: wklej go w polu „Do”` : `Adres odbiorcy: ${to}`, 'success');
  try {
    await sharePdfFile(shareData, to, method);
  } catch (error) {
    if (error.name === 'AbortError') return; // zamknięte okno „Udostępnij”
    if (error.name === 'NotAllowedError') {
      // PDF powstawał za długo i przeglądarka nie pozwala już otworzyć okna: drugie dotknięcie
      showPdfShareRetry(shareData, to, method);
      return;
    }
    console.error('Udostępnianie PDF:', error);
    pdf.doc.save(pdf.fileName);
    openMailtoLink(buildMailtoUrl(to, subject, body));
    recordDeclarationSend(method, to);
    showSimpleToast('📎 PDF pobrany. Dołącz go do otwartej wiadomości.', 'info');
  }
}

async function sharePdfFile(shareData, to, method) {
  await navigator.share(shareData);
  recordDeclarationSend(method, to);
}

function showPdfShareRetry(shareData, to, method) {
  document.getElementById('pdfShareRetry')?.remove();
  const box = document.createElement('div');
  box.id = 'pdfShareRetry';
  box.className = 'share-retry';
  box.setAttribute('role', 'dialog');
  box.innerHTML = '<p>PDF jest gotowy.</p>' +
    '<button type="button" class="btn btn-primary" data-share>Wyślij PDF</button>' +
    '<button type="button" class="btn btn-link-muted" data-close>Anuluj</button>';
  box.querySelector('[data-close]').addEventListener('click', () => box.remove());
  box.querySelector('[data-share]').addEventListener('click', async () => {
    try {
      await sharePdfFile(shareData, to, method);
      box.remove();
    } catch (error) {
      if (error.name !== 'AbortError') showSimpleToast('❌ Nie udało się otworzyć okna „Udostępnij”', 'error');
    }
  });
  document.body.appendChild(box);
}

// -------------------------------------------------------
// Wysyłka deklaracji w PDF prosto z Gmaila rodzica (Gmail API)
// -------------------------------------------------------
// Okienko pokazuje adres, temat i załącznik. „Wyślij z Gmaila” otwiera okno Google,
// w którym rodzic wybiera konto i zgadza się na wysyłanie e-maili w swoim imieniu
// (zakres gmail.send: strona nie widzi poczty ani hasła). Google daje klucz ważny
// około godziny, trzymany tylko w pamięci tej karty, więc kolejna wysyłka to jedno
// kliknięcie. Wiadomość idzie z konta rodzica, kopia jest w jego „Wysłanych”.
// Bez identyfikatora klienta OAuth (clientId z Google Cloud) przyciski działają
// po staremu: „Udostępnij” na telefonie, pobranie PDF i Gmail na komputerze.

const GMAIL_SEND = {
  // Projekt Google Cloud „Obiady” (obiady-517410), klient „Obiady web”; identyfikator jest publiczny
  clientId: '319595703734-gsb8cb34q00352icsv1j21ndpulhot5o.apps.googleusercontent.com',
  scope: 'https://www.googleapis.com/auth/gmail.send email',
  sendScope: 'https://www.googleapis.com/auth/gmail.send',
  library: 'https://accounts.google.com/gsi/client',
  api: 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
  userinfo: 'https://www.googleapis.com/oauth2/v3/userinfo',
  accountKey: 'gmail_send_account'
};
const GMAIL_DIALOG = 'gmailSend';
const GMAIL_ANY_ACCOUNT = 'Twoje konto Google (wybierzesz je w oknie Google)';
let gmailTokenClient = null;
let gmailAuth = null;        // { token, expiresAt }
let gmailTokenWaiter = null; // obietnica czekająca na okno Google
let gmailSendRun = 0;        // numer próby: zamknięte okienko unieważnia starą

function isGmailSendEnabled() {
  return Boolean(GMAIL_SEND.clientId);
}

function getGmailAccount() {
  try {
    return localStorage.getItem(GMAIL_SEND.accountKey) || '';
  } catch (error) {
    return '';
  }
}

function setGmailAccount(email) {
  try {
    if (email) localStorage.setItem(GMAIL_SEND.accountKey, email);
    else localStorage.removeItem(GMAIL_SEND.accountKey);
  } catch (error) {
    // bez zapamiętanego konta Google po prostu zapyta, z którego wysłać
  }
}

function gmailError(code, status) {
  const error = new Error('Gmail: ' + code + (status ? ' (' + status + ')' : ''));
  error.code = code;
  error.status = status || 0;
  return error;
}

function hasGmailToken() {
  return Boolean(gmailAuth && gmailAuth.expiresAt - 60000 > Date.now());
}

function loadGmailLibrary() {
  return loadScriptOnce(GMAIL_SEND.library).then(() => {
    const oauth2 = window.google && google.accounts && google.accounts.oauth2;
    if (!oauth2) throw gmailError('library');
    if (!gmailTokenClient) {
      gmailTokenClient = oauth2.initTokenClient({
        client_id: GMAIL_SEND.clientId,
        scope: GMAIL_SEND.scope,
        callback: response => settleGmailToken(response, null),
        error_callback: failure => settleGmailToken(null, failure)
      });
    }
    return gmailTokenClient;
  });
}

function settleGmailToken(response, failure) {
  const waiter = gmailTokenWaiter;
  gmailTokenWaiter = null;
  if (!waiter) return;
  if (failure) {
    waiter.reject(gmailError(failure.type || 'unknown'));
  } else if (!response || response.error || !response.access_token) {
    waiter.reject(gmailError((response && response.error) || 'unknown'));
  } else if (!google.accounts.oauth2.hasGrantedAllScopes(response, GMAIL_SEND.sendScope)) {
    waiter.reject(gmailError('no_send_scope'));
  } else {
    gmailAuth = { token: response.access_token, expiresAt: Date.now() + (Number(response.expires_in) || 3600) * 1000 };
    waiter.resolve(gmailAuth.token);
  }
}

// Wywołanie prosto z kliknięcia: później przeglądarka zablokowałaby okno Google
function requestGmailToken(otherAccount) {
  if (!otherAccount && hasGmailToken()) return Promise.resolve(gmailAuth.token);
  if (gmailTokenWaiter) gmailTokenWaiter.reject(gmailError('popup_closed'));
  const account = otherAccount ? '' : getGmailAccount();
  const options = { prompt: account ? '' : 'select_account' };
  if (account) options.login_hint = account;
  return new Promise((resolve, reject) => {
    gmailTokenWaiter = { resolve, reject };
    gmailTokenClient.requestAccessToken(options);
  });
}

// Adres konta, z którego poszła wiadomość: następnym razem Google nie pyta o konto
async function fetchGmailAccount(token) {
  try {
    const response = await fetch(GMAIL_SEND.userinfo, { headers: { Authorization: 'Bearer ' + token } });
    if (!response.ok) return '';
    const data = await response.json();
    return data && typeof data.email === 'string' && data.email_verified !== false ? data.email : '';
  } catch (error) {
    return '';
  }
}

function bytesToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function utf8ToBase64(text) {
  return bytesToBase64(new TextEncoder().encode(text));
}

// Nagłówek z polskimi znakami (RFC 2047), w kawałkach, żeby linie nie były za długie
function encodeMailHeader(text) {
  if (/^[\x20-\x7e]*$/.test(text)) return text;
  const encoder = new TextEncoder();
  const words = [];
  let chunk = '';
  for (const char of text) {
    if (chunk && encoder.encode(chunk + char).length > 45) {
      words.push(chunk);
      chunk = '';
    }
    chunk += char;
  }
  if (chunk) words.push(chunk);
  return words.map(word => `=?UTF-8?B?${utf8ToBase64(word)}?=`).join('\r\n ');
}

function encodeMailFileName(name) {
  const clean = String(name).replace(/["\\\r\n]/g, '');
  return /^[\x20-\x7e]*$/.test(clean) ? clean : `=?UTF-8?B?${utf8ToBase64(clean)}?=`;
}

function wrapBase64(base64) {
  return (base64.match(/.{1,76}/g) || ['']).join('\r\n');
}

function isMailAddress(text) {
  return /^[^\s@<>()",;:\\]+@[^\s@<>()",;:\\]+\.[^\s@<>()",;:\\]+$/.test(text) && /^[\x21-\x7e]+$/.test(text);
}

// Gotowa wiadomość: krótka treść i PDF w załączniku
function buildDeclarationMime(message) {
  const boundary = 'obiady_' + Date.now().toString(36) + Math.random().toString(36).slice(2);
  const fileName = encodeMailFileName(message.fileName);
  return [
    'To: ' + message.to,
    'Subject: ' + encodeMailHeader(message.subject),
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    '--' + boundary,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(utf8ToBase64(message.body.replace(/\r?\n/g, '\r\n'))),
    '--' + boundary,
    `Content-Type: application/pdf; name="${fileName}"`,
    `Content-Disposition: attachment; filename="${fileName}"`,
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(bytesToBase64(message.pdf)),
    `--${boundary}--`,
    ''
  ].join('\r\n');
}

// Deklaracja w treści: tabela (HTML) i ta sama treść jako zwykły tekst
function buildDeclarationLetterMime(mail) {
  const boundary = 'obiady_' + Date.now().toString(36) + Math.random().toString(36).slice(2);
  const part = (type, content) => ['--' + boundary, `Content-Type: ${type}; charset="UTF-8"`, 'Content-Transfer-Encoding: base64', '',
    wrapBase64(utf8ToBase64(content))];
  return [
    'To: ' + mail.to,
    'Subject: ' + encodeMailHeader(mail.subject),
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    ...part('text/plain', mail.text.replace(/\r?\n/g, '\r\n')),
    ...part('text/html', `<!DOCTYPE html><html><body>${mail.html}</body></html>`),
    `--${boundary}--`,
    ''
  ].join('\r\n');
}

async function sendGmailMessage(token, mime) {
  const raw = btoa(mime).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const response = await fetch(GMAIL_SEND.api, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw })
  });
  if (response.ok) return response.json();
  let reason = '';
  try {
    const data = await response.json();
    const error = data && data.error;
    reason = (error && ((error.errors && error.errors[0] && error.errors[0].reason) || error.status)) || '';
  } catch (e) {
    // odpowiedź bez szczegółów
  }
  throw gmailError(reason || 'http', response.status);
}

function describeGmailError(error) {
  const code = error && error.code;
  const status = (error && error.status) || 0;
  if (code === 'popup_failed_to_open') return 'Przeglądarka zablokowała okno Google. Zezwól tej stronie na wyskakujące okna i spróbuj jeszcze raz.';
  if (code === 'access_denied') return 'Bez zgody w oknie Google nie da się wysłać wiadomości. Możesz wybrać „Inna poczta”.';
  if (code === 'no_send_scope') return 'W oknie Google zaznacz zgodę na wysyłanie e-maili i spróbuj jeszcze raz.';
  if (code === 'library') return 'Nie udało się połączyć z Google. Sprawdź internet albo wybierz „Inna poczta”.';
  if (status === 401) return 'Logowanie Google wygasło. Kliknij „Wyślij z Gmaila” jeszcze raz.';
  if (status === 400) return 'Gmail nie przyjął wiadomości. Sprawdź adres odbiorcy.';
  if (status === 429 || status >= 500) return 'Gmail jest chwilowo zajęty. Spróbuj za chwilę albo wybierz „Inna poczta”.';
  if (status) return 'Google nie pozwolił wysłać wiadomości. Wybierz „Inna poczta”.';
  return 'Nie udało się wysłać wiadomości. Sprawdź internet i spróbuj jeszcze raz albo wybierz „Inna poczta”.';
}

function setGmailDialogState(dialog, state = {}) {
  if (!dialog.isConnected) return;
  dialog.querySelectorAll('[data-action="send"], [data-action="switch"]').forEach(button => {
    button.disabled = Boolean(state.busy || state.locked);
  });
  const status = dialog.querySelector('[data-gmail-status]');
  // W okienku z deklaracją w treści drugi przycisk nazywa się inaczej niż „Inna poczta”
  status.textContent = state.message || '';
  status.classList.toggle('is-error', Boolean(state.error));
}

function handleGmailFailure(dialog, error) {
  const code = error && error.code;
  // Po nieudanej zmianie konta kolejna próba idzie z zapamiętanego konta
  const from = dialog.querySelector('[data-gmail-from]');
  if (from) from.textContent = getGmailAccount() || GMAIL_ANY_ACCOUNT;
  if (code === 'popup_closed') {
    setGmailDialogState(dialog, {});
    return;
  }
  if (error && error.status === 401) gmailAuth = null;
  const expected = ['access_denied', 'no_send_scope', 'popup_failed_to_open'].includes(code) || (error && error.status === 401);
  if (!expected) console.error('Wysyłka z Gmaila:', error);
  setGmailDialogState(dialog, { message: describeGmailError(error), error: true });
}

// `letter` (z readDeclarationMail): deklaracja w treści wiadomości zamiast PDF w załączniku
function openGmailSendDialog(withSignature, input, letter = null) {
  const to = letter ? letter.to : getDeclarationRecipient();
  const { subject, body } = letter ? { subject: letter.subject, body: letter.text } : declarationPdfMail(input);
  const account = getGmailAccount();
  const html = `
    <h3 class="app-dialog-title">Wysłać deklarację z Gmaila?</h3>
    <dl class="gmail-send-summary">
      <dt>Do</dt><dd>${escapeHtml(to)}</dd>
      <dt>Temat</dt><dd>${escapeHtml(subject)}</dd>
      ${letter
        ? `<dt>Dziecko</dt><dd>${letter.childName ? escapeHtml([letter.childName, letter.childClass].filter(Boolean).join(', ')) : '<strong>nie wpisano imienia i nazwiska</strong>'}</dd>`
        : `<dt>Załącznik</dt><dd>${withSignature ? 'deklaracja w PDF z podpisem' : 'deklaracja w PDF'}</dd>`}
      <dt>Od</dt><dd data-gmail-from>${escapeHtml(account || GMAIL_ANY_ACCOUNT)}</dd>
    </dl>
    ${letter ? `<div class="mail-preview" tabindex="0" aria-label="Podgląd wiadomości">${letter.html}</div>` : ''}
    <p class="gmail-send-note">${account
      ? 'Kopię wiadomości znajdziesz w „Wysłanych” w Gmailu.'
      : 'Za pierwszym razem Google poprosi o zgodę na wysyłanie e-maili w Twoim imieniu. Strona nie widzi Twojej poczty ani hasła. Jeśli Google ostrzeże, że aplikacja nie jest zweryfikowana, kliknij „Zaawansowane” i przejdź dalej. Kopię wiadomości znajdziesz w „Wysłanych”.'}</p>
    <p class="gmail-send-status" data-gmail-status role="status" aria-live="polite"></p>
    <div class="app-dialog-actions">
      <button type="button" class="btn btn-primary" data-action="send" disabled><svg class="icon"><use href="#i-mail"/></svg>Wyślij z Gmaila</button>
      <button type="button" class="btn btn-soft" data-action="other">Inna poczta</button>
      <button type="button" class="btn btn-link-muted" data-action="close">Anuluj</button>
    </div>
    ${account ? '<button type="button" class="btn btn-link-muted gmail-send-switch" data-action="switch" disabled>Wyślij z innego konta Google</button>' : ''}`;
  const message = { to, subject, body };
  const dialog = openAppDialog(GMAIL_DIALOG, html, action => {
    if (action === 'other') {
      if (!letter) sendDeclarationPdf(withSignature, { skipGmail: true });
      else openPasteMail(isPhoneLayout() ? 'telefon' : 'gmail', letter);
      return false;
    }
    if (action === 'send' || action === 'switch') {
      if (dialog.querySelector('[data-action="send"]').disabled) return true;
      startGmailSend(dialog, withSignature, input, message, action === 'switch', letter);
      return true;
    }
    return false;
  }, { sheet: true, label: 'Wysyłka deklaracji z Gmaila', onClose: () => { gmailSendRun++; } });

  if (!isMailAddress(to)) {
    setGmailDialogState(dialog, { locked: true, error: true, message: `Adres odbiorcy „${to}” wygląda na niepełny. Popraw go w polu „E-mail odbiorcy” (Wyślij e-mailem).` });
    return;
  }
  setGmailDialogState(dialog, { locked: true, message: 'Łączę z Google...' });
  loadGmailLibrary().then(
    () => setGmailDialogState(dialog, {}),
    error => {
      if (error && error.code === 'library') console.error('Wysyłka z Gmaila:', error);
      setGmailDialogState(dialog, { locked: true, error: true, message: describeGmailError(gmailError('library')) });
    }
  );
}

function startGmailSend(dialog, withSignature, input, message, otherAccount, letter = null) {
  const run = ++gmailSendRun;
  if (otherAccount) {
    // Zapamiętane konto zostaje, dopóki nowe nie wyśle wiadomości
    gmailAuth = null;
    dialog.querySelector('[data-gmail-from]').textContent = 'konto wybrane w oknie Google';
  }
  const cached = hasGmailToken();
  let tokenPromise;
  try {
    tokenPromise = requestGmailToken(otherAccount);
  } catch (error) {
    tokenPromise = Promise.reject(error);
  }
  // PDF powstaje, kiedy rodzic klika w oknie Google
  const pdfPromise = letter ? Promise.resolve(null) : buildDeclarationPdf(input);
  pdfPromise.catch(() => {});
  setGmailDialogState(dialog, { busy: true, message: cached ? 'Wysyłam deklarację...' : 'Dokończ w oknie Google...' });

  (async () => {
    let token;
    try {
      token = await tokenPromise;
    } catch (error) {
      if (run === gmailSendRun) handleGmailFailure(dialog, error);
      return;
    }
    if (run !== gmailSendRun || !dialog.isConnected) return; // okienko zamknięte: nic nie wysyłamy
    setGmailDialogState(dialog, { busy: true, message: 'Wysyłam deklarację...' });
    const known = otherAccount ? '' : getGmailAccount();
    const accountPromise = known ? Promise.resolve(known) : fetchGmailAccount(token);
    try {
      const pdf = await pdfPromise;
      if (run !== gmailSendRun || !dialog.isConnected) return;
      const mime = letter
        ? buildDeclarationLetterMime(letter)
        : buildDeclarationMime({ ...message, fileName: pdf.fileName, pdf: new Uint8Array(pdf.doc.output('arraybuffer')) });
      await sendGmailMessage(token, mime);
    } catch (error) {
      handleGmailFailure(dialog, error);
      return;
    }
    const account = await accountPromise;
    if (account) setGmailAccount(account);
    recordDeclarationSend(letter ? 'gmail' : withSignature ? 'pdf-podpis-gmail' : 'pdf-gmail', message.to);
    closeAppDialog(GMAIL_DIALOG);
    showSimpleToast(`✅ Deklaracja wysłana do ${message.to}${account ? ' z konta ' + account : ''}. Kopia jest w „Wysłanych” w Gmailu.`, 'success');
  })();
}

// ============================================
// CZĘŚĆ 11: PODPIS (CANVAS)
// ============================================

function initSignatureCanvas() {
  signatureCanvas = document.getElementById('signatureCanvas');
  if (!signatureCanvas) return;
  
  signatureCtx = signatureCanvas.getContext('2d');
  
  signatureCtx.strokeStyle = '#000000';
  signatureCtx.lineWidth = 3;
  signatureCtx.lineCap = 'round';
  signatureCtx.lineJoin = 'round';
  
  signatureCanvas.addEventListener('mousedown', startDrawing);
  signatureCanvas.addEventListener('mousemove', draw);
  signatureCanvas.addEventListener('mouseup', stopDrawing);
  signatureCanvas.addEventListener('mouseout', stopDrawing);
  
  signatureCanvas.addEventListener('touchstart', handleTouchStart);
  signatureCanvas.addEventListener('touchmove', handleTouchMove);
  signatureCanvas.addEventListener('touchend', stopDrawing);
  
  // DODAJ TEN FRAGMENT NA KOŃCU:
  // Załaduj zapisany podpis
  const savedSignature = localStorage.getItem(STORAGE_KEYS.signature);
  if (savedSignature) {
    const img = new Image();
    img.onload = function() {
      signatureCtx.drawImage(img, 0, 0);
    };
    img.src = savedSignature;
  }
}

// Pozycja kursora/palca w układzie współrzędnych canvasa. Na telefonie
// canvas jest zmniejszony przez CSS, więc trzeba przeliczyć skalę.
function getSignaturePoint(clientX, clientY) {
  const rect = signatureCanvas.getBoundingClientRect();
  return {
    x: (clientX - rect.left) * (signatureCanvas.width / rect.width),
    y: (clientY - rect.top) * (signatureCanvas.height / rect.height)
  };
}

function startDrawing(e) {
  isDrawing = true;
  const point = getSignaturePoint(e.clientX, e.clientY);
  signatureCtx.beginPath();
  signatureCtx.moveTo(point.x, point.y);
}

function draw(e) {
  if (!isDrawing) return;

  const point = getSignaturePoint(e.clientX, e.clientY);
  signatureCtx.lineTo(point.x, point.y);
  signatureCtx.stroke();
}

function stopDrawing() {
  if (isDrawing) {
    // Zapisz podpis do localStorage
    if (signatureCanvas) {
      const signatureData = signatureCanvas.toDataURL('image/png');
      localStorage.setItem(STORAGE_KEYS.signature, signatureData);
    }
  }
  isDrawing = false;
  signatureCtx.beginPath();
}

function handleTouchStart(e) {
  e.preventDefault();
  const touch = e.touches[0];
  const point = getSignaturePoint(touch.clientX, touch.clientY);
  isDrawing = true;
  signatureCtx.beginPath();
  signatureCtx.moveTo(point.x, point.y);
}

function handleTouchMove(e) {
  e.preventDefault();
  if (!isDrawing) return;

  const touch = e.touches[0];
  const point = getSignaturePoint(touch.clientX, touch.clientY);
  signatureCtx.lineTo(point.x, point.y);
  signatureCtx.stroke();
}

function clearSignature() {
  if (!signatureCtx || !signatureCanvas) return;
  signatureCtx.clearRect(0, 0, signatureCanvas.width, signatureCanvas.height);
  // Usuń zapisany podpis
  localStorage.removeItem(STORAGE_KEYS.signature);
}

function changeSignatureColor(color) {
  if (!signatureCtx) return;
  signatureCtx.strokeStyle = color;
}

function changeSignatureThickness(thickness) {
  if (!signatureCtx) return;
  signatureCtx.lineWidth = thickness;
}

// ============================================
// CZĘŚĆ 12: TOAST NOTIFICATIONS
// ============================================

// Wygląd i animacje powiadomień są w styles.css (.app-toast).
// Kilka powiadomień naraz układa się jedno pod drugim w #toastStack.
function showSimpleToast(message, type = 'info') {
  if (type === 'error') {
    ErrorReporter.report('komunikat', message);
    countUsage('problem_komunikat');
  }
  let stack = document.getElementById('toastStack');
  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'toastStack';
    stack.setAttribute('aria-live', 'polite');
    document.body.appendChild(stack);
  }

  const toast = document.createElement('div');
  toast.className = `app-toast app-toast-${type}`;
  toast.textContent = message;
  stack.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('app-toast-hide');
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

// ============================================
// CZĘŚĆ 13: FUNKCJA TWORZENIA PDF (jsPDF)
// ============================================

// Układ wzoru szkoły (WZÓR_DEKLARACJI_NA_OBIADY_2026.doc): A4, marginesy 2 cm, Times New Roman 12 pt
// (Tinos ma te same szerokości znaków). Współrzędne w mm zmierzone w PDF-ie wzoru zapisanym
// z Worda; y to linia bazowa tekstu liczona od góry strony.
const DECLARATION_LAYOUT = {
  center: 105,
  titleCenter: 106.02,
  left: 19.99,
  headerY: [28.79, 33.66, 38.53],
  requestY: 53.14,
  labelY: 57.03,
  nameLabelX: 82.53,
  classLabelX: 157.6,
  monthY: 68.67,
  legendY: [75.66, 82.64, 89.63],
  tableTop: 92.76,
  // Linie siatki tabeli (środek linii 0,5 pt) i wysokości kolejnych wierszy jak we wzorze
  columnsX: [18.075, 52.585, 87.055, 121.565, 156.075, 190.585],
  rowHeights: [9.67, 7.32, 7.71, 7.28, 7.66],
  rowHeight: 7.32,
  lineWidth: 0.176,
  cellPadX: 1.91,
  cellBaseline: 4.03,
  // Od dolnej krawędzi tabeli do „Zobowiązuję się do:”, dalej wszystko względem tego wiersza
  afterTable: 4.02,
  numberX: 24.99,
  textX: 31.34,
  indentX: 32.69,
  list: {
    p1: 13.97, p2: 20.95, p2b: 25.83, p3: 32.81, p3b: 37.68, p4: 44.66, p5: 51.65,
    p6: 58.63, p6b: 63.5, p7: 70.49, p7b: 75.36, menuNote: 82.3, p8: 89.29, p8b: 96.28,
    place: 122.74, signLabel: 126.63
  },
  signLabelX: 89.85,
  // Wpisane dane stoją 1,5 mm nad kropkami, jak pismo nad linią
  fillRaise: 1.5
};
const DECLARATION_DOTS = {
  name: '.'.repeat(79),
  className: '…'.repeat(7),
  health: '…'.repeat(11) + '.'.repeat(38),
  healthMore: '…'.repeat(37),
  date: '…'.repeat(8),
  signature: '…'.repeat(20)
};

// Odczyt tabeli deklaracji ze strony: wiersze po 5 dni (pon.-pt.); null = dzień spoza miesiąca
function readDeclarationGrid(table) {
  return [...table.querySelectorAll('tr')].map(tr => [...tr.querySelectorAll('td')].slice(0, 5).map(td => {
    const parts = td.querySelectorAll('div');
    if (parts.length < 2) return null;
    return { date: parts[0].textContent.trim(), value: parts[1].textContent.trim() };
  })).filter(row => row.length);
}

// Tabela w PDF jak w wypełnionych wzorach szkoły (wrzesień 2026, styczeń 2027): zawsze 5 wierszy,
// od pierwszego tygodnia z obiadami (tydzień z samym świętem 1 stycznia szkoła pomija),
// a brakujące wiersze na końcu to same „X”
const DECLARATION_ROWS = 5;
function fitDeclarationGrid(grid) {
  const hasLunch = row => row.some(cell => cell && cell.value !== 'X');
  const first = grid.findIndex(hasLunch);
  const rows = first > 0 ? grid.slice(first) : grid.slice();
  while (rows.length && rows.length < DECLARATION_ROWS) rows.push([null, null, null, null, null]);
  return rows;
}

// Cena jak we wzorze: 8,50
function formatDeclarationPrice(value, fallback) {
  const number = parseFloat(String(value ?? '').replace(',', '.'));
  return (Number.isFinite(number) ? number : fallback).toFixed(2).replace('.', ',');
}

async function createPDFDocument(childName, childClass, monthYear, firstPrice, secondPrice, totalPrice, healthNotes, table, signatureImage) {
  await loadPdfLibraries();
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({
    orientation: 'p',
    unit: 'mm',
    format: 'a4',
    putOnlyUsedFonts: true,
    compress: true,
  });

  if (typeof registerTinosFonts === 'function') {
    try {
      await registerTinosFonts(doc);
    } catch (error) {
      console.error('❌ Błąd rejestracji czcionek:', error);
    }
  } else {
    console.error('❌ Funkcja registerTinosFonts NIE ISTNIEJE!');
  }

  const L = DECLARATION_LAYOUT;
  const RED = [255, 0, 0];
  const BLACK = [0, 0, 0];

  function font(style, size = 12) {
    doc.setFont('Tinos', style);
    doc.setFontSize(size);
  }
  function width(text, style, size = 12) {
    font(style, size);
    return doc.getTextWidth(text);
  }
  // Wiersz z kawałków o różnym kroju i kolorze: [tekst, 'normal'|'bold'|'italic', kolor]
  function runs(x, y, parts, size = 12) {
    parts.forEach(([text, style = 'normal', color = BLACK]) => {
      font(style, size);
      doc.setTextColor(...color);
      doc.text(text, x, y);
      x += doc.getTextWidth(text);
    });
    doc.setTextColor(...BLACK);
    return x;
  }
  // Wpisana wartość nad kropkami: wyśrodkowana na `center`, ale w granicach [from, to];
  // za długa dostaje mniejszą czcionkę
  function fill(text, y, from, to, center) {
    if (!text) return;
    let size = 12;
    while (size > 7 && width(text, 'bold', size) > to - from) size -= 0.5;
    const w = width(text, 'bold', size);
    const x = Math.min(Math.max(center - w / 2, from), to - w);
    font('bold', size);
    doc.text(text, x, y - L.fillRaise);
  }

  // Nagłówek wyśrodkowany; pierwszy wiersz wzoru zaczyna się dwiema spacjami, więc jego środek
  // jest 1 mm na prawo od środka strony
  font('bold');
  doc.text('KARTA ZGŁOSZENIA DZIECKA NA OBIADY', L.titleCenter, L.headerY[0], { align: 'center' });
  doc.text('w Katolickiej Szkole Podstawowej im. św. Jana Pawła II w Gdyni', L.center, L.headerY[1], { align: 'center' });
  doc.text(`rok szkolny ${getSchoolYear()}`, L.center, L.headerY[2], { align: 'center' });

  // Proszę o przyjęcie dziecka ...... imię i nazwisko ...... klasa
  const request = 'Proszę o przyjęcie dziecka';
  const nameFrom = L.left + width(request, 'normal');
  const nameTo = nameFrom + width(DECLARATION_DOTS.name, 'normal');
  const classFrom = runs(L.left, L.requestY, [[request + DECLARATION_DOTS.name + ' ']]);
  const classTo = runs(classFrom, L.requestY, [[DECLARATION_DOTS.className]]);
  font('italic', 9);
  doc.text('imię i nazwisko', L.nameLabelX, L.labelY);
  doc.text('klasa', L.classLabelX, L.labelY);
  const name = (childName || '').trim();
  fill(name, L.requestY, nameFrom + 1, nameTo, L.nameLabelX + width('imię i nazwisko', 'italic', 9) / 2);
  fill((childClass || '').trim(), L.requestY, classFrom + 1, classTo, L.classLabelX + width('klasa', 'italic', 9) / 2);

  // na obiady –MIESIĄC rok roku
  const period = (monthYear || '').trim();
  const split = period.lastIndexOf(' ');
  const monthName = (split > 0 ? period.slice(0, split) : period || 'PAŹDZIERNIK').toUpperCase();
  const monthYearNumber = split > 0 ? period.slice(split + 1) : String(new Date().getFullYear());
  runs(L.left, L.monthY, [['na obiady –'], [monthName + ' ', 'bold'], [monthYearNumber + ' roku ']]);

  // Ceny (pisownia jak we wzorze, razem z jego myślnikami i spacjami)
  const soup = formatDeclarationPrice(firstPrice, 8.5);
  const main = formatDeclarationPrice(secondPrice, 18);
  const both = formatDeclarationPrice(totalPrice, 23.5);
  runs(L.left, L.legendY[0], [['wpisz '], ['1', 'bold'], [' – jeśli decydujesz się '], [`tylko na zupę cena – ${soup} zł `, 'bold']]);
  runs(L.left, L.legendY[1], [['wpisz '], ['2', 'bold'], [' – jeśli decydujesz się na '], [`drugie danie - ${main} zł `, 'bold']]);
  runs(L.left, L.legendY[2], [['wpisz '], ['3 ', 'bold'], ['– jeśli decydujesz się na '], [`zupę i drugie danie –${both}zł`, 'bold']]);

  // Tabela: data w lewym górnym rogu komórki, wybór (1, 2, 3) pogrubiony na środku;
  // dzień bez obiadów i dzień spoza miesiąca to samo „X”, jak we wzorze
  const grid = fitDeclarationGrid(table ? readDeclarationGrid(table) : []);
  const rowsY = [L.tableTop];
  grid.forEach((row, i) => rowsY.push(rowsY[i] + (L.rowHeights[i] || L.rowHeight)));
  const tableBottom = rowsY[rowsY.length - 1];
  grid.forEach((row, r) => {
    const baseline = rowsY[r] + L.cellBaseline;
    for (let c = 0; c < 5; c++) {
      const cell = row[c] || null;
      const cellLeft = L.columnsX[c];
      const cellCenter = (L.columnsX[c] + L.columnsX[c + 1]) / 2;
      font('normal');
      if (!cell || cell.value === 'X') {
        doc.text('X', cellCenter, baseline, { align: 'center' });
        continue;
      }
      doc.text(cell.date, cellLeft + L.cellPadX, baseline);
      font('bold');
      doc.text(cell.value, cellCenter, baseline, { align: 'center' });
    }
  });
  if (grid.length) {
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(L.lineWidth);
    rowsY.forEach(y => doc.line(L.columnsX[0], y, L.columnsX[5], y));
    L.columnsX.forEach(x => doc.line(x, L.tableTop, x, tableBottom));
  }

  // Zobowiązuję się do:
  const base = (grid.length ? tableBottom : L.tableTop) + L.afterTable;
  const at = key => base + L.list[key];
  runs(L.left, base, [['Zobowiązuję się do:']]);

  const number = (n, y, style = 'bold', color = BLACK) => runs(L.numberX, y, [[`${n}.`, style, color]]);

  number(1, at('p1'));
  const cashX = runs(L.textX, at('p1'), [['Regularnego wpłacania należności za obiady z góry ']]);
  const cash = 'gotówką';
  const cashW = width(cash, 'bold');
  doc.setFillColor(255, 255, 0);
  doc.rect(cashX, at('p1') - 3.94, cashW, 4.87, 'F');
  doc.setFillColor(0, 0, 0);
  doc.rect(cashX, at('p1') + 0.46, cashW, 0.42, 'F');
  runs(cashX, at('p1'), [[cash, 'bold'], [' -  za zamówiony okres.']]);

  number(2, at('p2'));
  runs(L.textX, at('p2'), [['Wpłaty przyjmowane będą '], ['tylko do 10 dnia', 'bold', RED], [' miesiąca za miesiąc bieżący w sekretariacie']]);
  runs(L.textX, at('p2b'), [['szkoły.']]);

  number(3, at('p3'));
  runs(L.textX, at('p3'), [['Zgłaszania nieobecności dziecka na obiadach najpóźniej '], ['do dnia następnego do godz. 8.00', 'bold']]);
  runs(L.textX, at('p3b'), [['mailem na adres: ', 'bold'], ['agnieszkakupczyk@katolik.info.pl', 'bold', RED]]);

  number(4, at('p4'));
  runs(L.textX, at('p4'), [['Po godz. 8.00 zgłoszenia nieobecności nie będą uwzględniane.', 'bold']]);

  number(5, at('p5'));
  runs(L.textX, at('p5'), [['Tylko zgłoszone nieobecności będą odliczone przy płatności w następnym miesiącu.', 'bold']]);

  number(6, at('p6'), 'bold', RED);
  runs(L.textX, at('p6'), [['Deklaracje należy składać  tylko  elektronicznie na adres', 'normal', RED]]);
  runs(L.textX, at('p6b'), [['agnieszkakupczyk@katolik.info.pl', 'bold', RED]]);

  number(7, at('p7'));
  runs(L.textX, at('p7'), [['Deklaracje na obiady należy składać  do ostatniego dnia każdego miesiąca na kolejny', 'bold']]);
  runs(L.textX, at('p7b'), [['miesiąc.', 'bold']]);

  runs(L.indentX, at('menuNote'), [['Bieżący jadłospis jest wywieszany na tablicy ogłoszeń w skrzydle edukacji wczesnoszkolnej ']]);

  // 8. Zalecenia zdrowotne: wpis nad kropkami, a gdy się nie mieści, ciąg dalszy w drugim wierszu
  number(8, at('p8'), 'normal');
  const healthLabel = 'Ewentualne zalecenia zdrowotne dziecka';
  const healthFrom = runs(L.textX, at('p8'), [[healthLabel]]);
  const healthTo = runs(healthFrom, at('p8'), [[DECLARATION_DOTS.health]]);
  const moreTo = runs(L.indentX, at('p8b'), [[DECLARATION_DOTS.healthMore]]);
  const notes = (healthNotes || '').trim();
  if (notes) {
    let size = 12;
    let lines;
    const firstWidth = healthTo - healthFrom - 2;
    const moreWidth = moreTo - L.indentX - 2;
    for (;;) {
      font('bold', size);
      const first = doc.splitTextToSize(notes, firstWidth);
      const rest = first.length > 1 ? doc.splitTextToSize(first.slice(1).join(' '), moreWidth) : [];
      lines = [first[0], ...rest];
      if (lines.length <= 2 || size <= 7) break;
      size -= 0.5;
    }
    font('bold', size);
    doc.text(lines[0], healthFrom + 2, at('p8') - L.fillRaise);
    if (lines[1]) doc.text(lines.slice(1).join(' '), L.indentX + 2, at('p8b') - L.fillRaise);
  }

  // Gdynia, ……dd.mm.……rok r.  .. ……podpis……
  const now = new Date();
  const dayMonth = `${String(now.getDate()).padStart(2, '0')}.${String(now.getMonth() + 1).padStart(2, '0')}.`;
  const dateFrom = runs(L.left, at('place'), [['Gdynia, ']]);
  const dateTo = runs(dateFrom, at('place'), [[DECLARATION_DOTS.date]]);
  const signFrom = runs(dateTo, at('place'), [[`${now.getFullYear()} r.  .. `]]);
  const signTo = runs(signFrom, at('place'), [[DECLARATION_DOTS.signature + '. ']]);
  fill(dayMonth, at('place'), dateFrom, dateTo, (dateFrom + dateTo) / 2);
  runs(L.signLabelX, at('signLabel'), [['podpisy rodziców /prawnych opiekunów', 'italic']], 9);

  if (signatureImage) {
    const signatureWidth = 50;
    const signatureHeight = 20;
    doc.addImage(signatureImage, 'PNG', (signFrom + signTo) / 2 - signatureWidth / 2, at('place') - 18, signatureWidth, signatureHeight);
  }

  // Nazwa pliku
  let firstName = '';
  let lastName = '';
  
  if (childName && childName.trim()) {
    const nameParts = childName.trim().split(/\s+/);
    if (nameParts.length >= 2) {
      firstName = nameParts[0];
      lastName = nameParts.slice(1).join('_').toUpperCase(); // Nazwisko WIELKIMI LITERAMI
    } else {
      firstName = nameParts[0];
    }
  }
  
  // Wyczyść znaki specjalne
  const cleanFirstName = firstName.replace(/[^a-zA-ZąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/g, '');
  const cleanLastName = lastName.replace(/[^a-zA-ZąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/g, '');
  
  // Format: Deklaracja_Imię_NAZWISKO_STYCZEŃ_2026.pdf
  let fileName = 'Deklaracja';
  if (cleanFirstName) fileName += `_${cleanFirstName}`;
  if (cleanLastName) fileName += `_${cleanLastName}`;
  if (monthYear) fileName += `_${monthYear.replace(/\s+/g, '_')}`;
  fileName += '.pdf';

  return { doc, fileName };
}

// ============================================
// CZĘŚĆ 14: OBSŁUGA RESPONSIVE
// ============================================

let resizeTimer;
window.addEventListener('resize', function() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(function() {
    const rows = document.querySelectorAll('#menuTable tbody tr');
    rows.forEach((row) => {
      const dateCell = row.cells[1];
      const dayCell = row.cells[2];
      if (dateCell && dayCell) {
        const dateParts = dateCell.textContent.split('.');
        if (dateParts.length === 2) {
          const day = parseInt(dateParts[0]);
          const month = parseInt(dateParts[1]);
          const year = menuYearFromFile || new Date().getFullYear();
          const date = new Date(year, month - 1, day);
          dayCell.textContent = getDayOfWeekPL(date.getDay(), window.innerWidth <= 768);
        }
      }
    });
    
    document.querySelectorAll('.dish-name').forEach(cell => {
      const row = cell.parentElement;
      const checkboxes = row.querySelectorAll('.dish-checkbox');
      
      let checkbox = null;
      if (cell.classList.contains('cell-first-dish')) {
        checkbox = checkboxes[0];
      } else if (cell.classList.contains('cell-second-dish')) {
        checkbox = checkboxes[1];
      }
      
      if (checkbox) {
        updateDishVisualState(cell, checkbox.checked);
      }
    });
    
    if (window.innerWidth > 768) {
      attachTooltipListeners();
    }
  }, 250);
});

// ============================================
// NOWA FUNKCJA: Toggle dla kolumn mobilnych
// ============================================

window.toggleMobileColumn = function(column) {
  const rows = document.querySelectorAll('#menuTable tbody tr');
  const columnIndex = column === 'first' ? 0 : 1;
  
  // Sprawdź aktualny stan
  let checkedCount = 0;
  let totalCount = 0;
  
  rows.forEach(row => {
    if (!row.classList.contains('table-secondary')) {
      const checkboxes = row.querySelectorAll('input[type="checkbox"]');
      if (checkboxes[columnIndex]) {
        totalCount++;
        if (checkboxes[columnIndex].checked) {
          checkedCount++;
        }
      }
    }
  });
  
  // Określ nowy stan (cycle: none -> all -> none)
  let newState;
  if (checkedCount === 0) {
    newState = true; // Zaznacz wszystkie
  } else {
    newState = false; // Odznacz wszystkie
  }
  
  // Zastosuj nowy stan
  rows.forEach(row => {
    if (!row.classList.contains('table-secondary')) {
      const checkboxes = row.querySelectorAll('input[type="checkbox"]');
      if (checkboxes[columnIndex]) {
        checkboxes[columnIndex].checked = newState;
        const cellClass = column === 'first' ? '.cell-first-dish' : '.cell-second-dish';
        const cell = row.querySelector(cellClass);
        if (cell) {
          updateDishVisualState(cell, newState);
        }
        checkboxes[columnIndex].dispatchEvent(new Event('change'));
      }
    }
  });
  
  // Zaktualizuj przycisk
  updateMobileButtonState(column);
  
  // Zaktualizuj checkbox w nagłówku
  const selectAllId = column === 'first' ? 'selectAllFirst' : 'selectAllSecond';
  const selectAllCheckbox = document.getElementById(selectAllId);
  if (selectAllCheckbox) {
    selectAllCheckbox.checked = newState;
    selectAllCheckbox.indeterminate = false;
    selectAllCheckbox.classList.remove('indeterminate');
  }
  
  // Toast
  const message = newState 
    ? `✅ Zaznaczono wszystkie ${column === 'first' ? 'zupy' : 'drugie dania'}`
    : `❌ Odznaczono wszystkie ${column === 'first' ? 'zupy' : 'drugie dania'}`;
  showSimpleToast(message, 'success');
};

function updateMobileButtonState(column) {
  const rows = document.querySelectorAll('#menuTable tbody tr');
  const columnIndex = column === 'first' ? 0 : 1;
  const button = document.querySelector(`.mobile-toggle-btn[data-column="${column}"]`);
  
  if (!button) return;
  
  let checkedCount = 0;
  let totalCount = 0;
  
  rows.forEach(row => {
    if (!row.classList.contains('table-secondary')) {
      const checkboxes = row.querySelectorAll('input[type="checkbox"]');
      if (checkboxes[columnIndex]) {
        totalCount++;
        if (checkboxes[columnIndex].checked) {
          checkedCount++;
        }
      }
    }
  });
  
  // Usuń wszystkie klasy stanu
  button.classList.remove('state-all', 'state-none', 'state-partial');
  
  // Dodaj odpowiednią klasę
  if (checkedCount === 0) {
    button.classList.add('state-none');
  } else if (checkedCount === totalCount) {
    button.classList.add('state-all');
  } else {
    button.classList.add('state-partial');
  }
}

// Dodaj wywołanie updateMobileButtonState w attachSummaryListeners

// ============================================
// CZĘŚĆ 15: ANALYTICS (Privacy-friendly)
// ============================================

// Klucz bieżącej wizyty (losowy, niezapamiętywany); wysyłany też przy wgrywaniu pliku,
// żeby statystyki wiedziały, z jakiego urządzenia wgrano jadłospis
let analyticsVisitKey = '';

(function() {
  const userAgent = navigator.userAgent.toLowerCase();
  const isBot = /bot|crawler|spider|crawling/i.test(userAgent);
  
  if (isBot) {
    console.log('🤖 Bot wykryty - pomijam logowanie');
    return;
  }
  
  // Losowy klucz tej jednej wizyty (nie jest zapamiętywany): późniejsze sygnały
  // aktualizują ten sam wiersz w statystykach zamiast dopisywać nowe
  function randomVisitKey() {
    try {
      const bytes = new Uint8Array(8);
      crypto.getRandomValues(bytes);
      return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    } catch (e) {
      return (Date.now().toString(16) + Math.random().toString(16).slice(2)).slice(0, 16);
    }
  }

  // Skąd ktoś przyszedł: tylko nazwa strony (np. l.facebook.com), bez pełnego adresu
  function detectVisitSource() {
    try {
      const standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
        || window.navigator.standalone === true;
      if (standalone) return 'ikona';
      if (!document.referrer) return '';
      const host = new URL(document.referrer).hostname.toLowerCase();
      return host === window.location.hostname.toLowerCase() ? 'ta strona' : host;
    } catch (e) {
      return '';
    }
  }

  analyticsVisitKey = randomVisitKey();
  const analyticsData = {
    page: window.location.pathname,
    screen: screen.width + 'x' + screen.height,
    lang: navigator.language || navigator.userLanguage || 'unknown',
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'unknown',
    device: getDeviceType(),
    visit: analyticsVisitKey,
    source: detectVisitSource(),
    event: 'open',
    time: 0,
    scroll: 0
  };
  
  function getDeviceType() {
    const ua = navigator.userAgent;
    if (/(tablet|ipad|playbook|silk)|(android(?!.*mobi))/i.test(ua)) {
      return 'tablet';
    }
    if (/Mobile|Android|iP(hone|od)|IEMobile|BlackBerry|Kindle|Silk-Accelerated|(hpw|web)OS|Opera M(obi|ini)/.test(ua)) {
      return 'mobile';
    }
    return 'desktop';
  }
  
  const startTime = Date.now();
  
  let maxScroll = 0;
  function updateScroll() {
    const scrolled = window.scrollY;
    const height = document.documentElement.scrollHeight - window.innerHeight;
    const scrollPercent = height > 0 ? Math.round((scrolled / height) * 100) : 0;
    maxScroll = Math.max(maxScroll, scrollPercent);
  }
  
  window.addEventListener('scroll', updateScroll, { passive: true });
  
  function sendAnalytics(isUpdate = false) {
    const payload = Object.assign({}, analyticsData);
    if (isUpdate) {
      payload.event = 'update';
      payload.time = Math.max(1, Math.round((Date.now() - startTime) / 1000));
      payload.scroll = maxScroll;
    }

    // Statystyki nie są ważne dla rodzica: błąd wysyłki pomijamy po cichu
    fetch('log_visit.php', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      keepalive: true
    }).catch(() => {});
  }

  sendAnalytics(false);

  // Telefony często nie wysyłają beforeunload; schowanie karty i pagehide działają pewniej
  document.addEventListener('visibilitychange', function() {
    if (document.visibilityState === 'hidden') sendAnalytics(true);
  });
  window.addEventListener('pagehide', function() {
    sendAnalytics(true);
  });

  setTimeout(function() {
    sendAnalytics(true);
  }, 30000);
  
})();

// ============================================
// CZĘŚĆ 16: KALENDARZ NA LODÓWKĘ (TXT, DOCX, PDF)
// ============================================
// Miesięczny kalendarz dni szkolnych (pon-pt): w które dni dziecko ma
// zamówioną zupę i/lub drugie danie. Opcjonalnie z nazwami dań.

const FRIDGE_STATUSES = {
  full:    { label: 'Zupa + drugie danie',     fill: 'E3F5EA', accent: '1F9D63' },
  main:    { label: 'Tylko drugie danie',      fill: 'E5EEFC', accent: '2F74E0' },
  soup:    { label: 'Tylko zupa',              fill: 'FDF0D9', accent: 'B9740A' },
  nothing: { label: 'Nic nie wybrano',         fill: 'FFFFFF', accent: '6B7A72' },
  none:    { label: 'Dzień bez obiadu w menu', fill: 'EEF1ED', accent: '6B7A72' }
};

const FRIDGE_DISHES = {
  soup: { label: 'Zupa', color: 'D98B0F' },
  main: { label: 'Drugie danie', color: '2F74E0' }
};

const FRIDGE_WEEKDAYS = ['Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek'];
const FRIDGE_DETAIL_KEY = 'fridge_calendar_detail';
const FRIDGE_AMOUNTS_KEY = 'fridge_calendar_amounts';
const FRIDGE_CHOICES = {
  fridgeDetail: FRIDGE_DETAIL_KEY,
  fridgeSize: 'fridge_calendar_size',
  fridgeOrientation: 'fridge_calendar_orientation'
};

// Zapamiętany wybór: z nazwami dań czy bez, rozmiar kartki, układ, "z kwotami"
Object.entries(FRIDGE_CHOICES).forEach(([name, key]) => {
  document.querySelectorAll(`input[name="${name}"]`).forEach(input => {
    if (input.value === localStorage.getItem(key)) input.checked = true;
    input.addEventListener('change', () => {
      localStorage.setItem(key, input.value);
      updateFridgeFormatNote();
    });
  });
});

function getFridgeFormat() {
  const value = name => document.querySelector(`input[name="${name}"]:checked`)?.value;
  return {
    size: value('fridgeSize') === 'a5' ? 'a5' : 'a4',
    orientation: value('fridgeOrientation') === 'landscape' ? 'landscape' : 'portrait'
  };
}

// Podpowiedź pod przełącznikami: jak wydrukować wybrany format
function updateFridgeFormatNote() {
  const note = document.getElementById('fridgeFormatNote');
  if (!note) return;
  const { size, orientation } = getFridgeFormat();
  const texts = [];
  if (size === 'a5') texts.push('PDF: dwie kopie na jednej kartce A4, przetnij ją na pół. Word: kartka A5.');
  if (orientation === 'landscape') texts.push('W PDF kalendarz leży bokiem, żeby wydrukował się na całej kartce.');
  note.textContent = texts.join(' ');
  note.classList.toggle('d-none', !texts.length);
}
updateFridgeFormatNote();
(function rememberFridgeAmounts() {
  const input = document.getElementById('fridgeAmounts');
  if (!input) return;
  input.checked = localStorage.getItem(FRIDGE_AMOUNTS_KEY) === '1';
  input.addEventListener('change', () => localStorage.setItem(FRIDGE_AMOUNTS_KEY, input.checked ? '1' : '0'));
})();

async function downloadFridgeCalendar(format) {
  countUsage('lodowka_' + format);
  const cal = collectFridgeCalendar();
  if (!cal) {
    alert('❌ Najpierw wczytaj jadłospis i wybierz obiady!');
    return;
  }
  cal.withNames = document.querySelector('input[name="fridgeDetail"]:checked')?.value === 'names';
  cal.withAmounts = !!document.getElementById('fridgeAmounts')?.checked;
  Object.assign(cal, getFridgeFormat());
  if (cal.withAmounts) countUsage('lodowka_kwoty');
  if (format !== 'txt' && cal.size === 'a5') countUsage('lodowka_a5');
  if (format !== 'txt' && cal.orientation === 'landscape') countUsage('lodowka_poziomo');

  try {
    const fileName = getFridgeCalendarFileName(cal, format);
    if (format === 'txt') {
      // BOM, żeby Notatnik na pewno rozpoznał polskie znaki
      downloadBlob(new Blob(['﻿' + buildFridgeCalendarText(cal)], { type: 'text/plain;charset=utf-8' }), fileName);
    } else if (format === 'docx') {
      downloadBlob(new Blob([buildFridgeCalendarDocx(cal)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), fileName);
    } else if (format === 'pdf') {
      showSimpleToast('📄 Generowanie PDF...', 'info');
      const doc = await buildFridgeCalendarPdf(cal);
      doc.save(fileName);
    }
    showSimpleToast('✅ Kalendarz pobrany!', 'success');
  } catch (error) {
    console.error('Błąd generowania kalendarza:', error);
    showSimpleToast('❌ Błąd podczas generowania kalendarza', 'error');
  }
}

// Zbiera z tabeli #menuTable stan każdego dnia roboczego i nazwy zamówionych
// dań, pogrupowane w tygodnie po 5 dni (null = dzień spoza miesiąca).
function collectFridgeCalendar() {
  const rows = [...document.querySelectorAll('#menuTable tbody tr')];
  const monthYear = getMonthYear();
  if (!rows.length || !monthYear) return null;

  // Rok bierzemy z getMonthYear(), żeby zgadzał się z deklaracją
  const year = parseInt(monthYear.split(' ').pop(), 10);
  const weeks = [];
  const counts = { full: 0, main: 0, soup: 0, nothing: 0, none: 0 };
  const prices = getMealPrices();
  let total = 0;
  let week = null;
  let lastWeekday = 0;

  rows.forEach(row => {
    const dateKey = (row.cells[1]?.textContent || '').trim();
    const [dd, mm] = dateKey.split('.').map(Number);
    if (!dd || !mm) return;
    const date = new Date(year, mm - 1, dd);
    const weekday = date.getDay();
    if (weekday === 0 || weekday === 6) return;

    const checkboxes = row.querySelectorAll('input[type="checkbox"]');
    const soupChecked = !!checkboxes[0]?.checked;
    const mainChecked = !!checkboxes[1]?.checked;
    let status = 'nothing';
    if (row.classList.contains('table-secondary')) status = 'none';
    else if (soupChecked && mainChecked) status = 'full';
    else if (mainChecked) status = 'main';
    else if (soupChecked) status = 'soup';
    counts[status]++;
    // Cena dnia jak w podsumowaniu: zestaw, sama zupa albo samo drugie danie
    const price = status === 'full' ? prices.combo : status === 'soup' ? prices.first : status === 'main' ? prices.second : 0;
    total += price;

    if (!week || weekday <= lastWeekday) {
      week = [null, null, null, null, null];
      weeks.push(week);
    }
    lastWeekday = weekday;

    week[weekday - 1] = {
      date,
      dateKey,
      status,
      soup: soupChecked ? row.cells[3].textContent.trim() : '',
      main: mainChecked ? row.cells[5].textContent.trim() : '',
      price
    };
  });

  if (!weeks.length) return null;

  const childName = (document.getElementById('childName')?.value || document.getElementById('childNamePDF')?.value || '').trim();
  const childClass = (document.getElementById('childClass')?.value || document.getElementById('childClassPDF')?.value || '').trim();
  const period = getMenuPeriod();
  const declared = Math.round(total * 100) / 100;
  // Kwota do wpłaty: minus zgłoszone nieobecności z poprzedniego miesiąca (CZĘŚĆ 15)
  const pay = period ? getPaymentBreakdown(period, declared, childName) : null;
  return {
    monthYear, childName, childClass, weeks, counts, withNames: false, withAmounts: false,
    total: declared,
    pay,
    monthName: period ? DECLARATION_MONTHS[period.month].toLowerCase() : '',
    payDay: period ? getPaymentDay(period) : null,
    absenceEmail: (document.getElementById('emailTo')?.value || '').trim() || SCHOOL_EMAIL
  };
}

// "czwartku 10.12" (po „do”)
const WEEKDAY_GENITIVE = ['niedzieli', 'poniedziałku', 'wtorku', 'środy', 'czwartku', 'piątku', 'soboty'];

function formatFridgePayDay(date) {
  return `${WEEKDAY_GENITIVE[date.getDay()]} ${formatDayMonth(date)}`;
}

// Kwota do wpłaty: obiady z kartki minus zgłoszone nieobecności z poprzedniego miesiąca
function getFridgeAmountDue(cal) {
  const deduction = (cal.pay && cal.pay.deduction) || 0;
  return Math.max(0, Math.round((cal.total - deduction) * 100) / 100);
}

// Zasady z deklaracji: zgłoszona nieobecność jest odliczana od wpłaty w następnym miesiącu
function getFridgeAmountNotes(cal) {
  return [
    cal.pay && cal.pay.deduction ? `Do zapłaty: ${describeDeduction(cal.pay)}.` : null,
    'Cena przy dniu to koszt obiadu w tym dniu. Za zgłoszoną nieobecność ta kwota jest odliczana przy wpłacie w następnym miesiącu.',
    `Nieobecność zgłoś mailem najpóźniej do godz. 8:00 w dniu obiadu: ${cal.absenceEmail}`
  ].filter(Boolean);
}

// Dania zamówione danego dnia: [['soup', nazwa], ['main', nazwa]]
function getFridgeDayDishes(day) {
  const dishes = [];
  if (day.status === 'full' || day.status === 'soup') dishes.push(['soup', day.soup]);
  if (day.status === 'full' || day.status === 'main') dishes.push(['main', day.main]);
  return dishes;
}

// "PAŹDZIERNIK 2026" -> "Październik 2026"
function formatFridgeMonthTitle(monthYear) {
  const [month, year] = monthYear.split(' ');
  return month.charAt(0) + month.slice(1).toLowerCase() + ' ' + year;
}

function getFridgeCalendarSubtitle(cal) {
  return [cal.childName, cal.childClass ? `klasa ${cal.childClass}` : ''].filter(Boolean).join(', ');
}

function formatDaysCount(count) {
  return `${count} ${count === 1 ? 'dzień' : 'dni'}`;
}

// Format: Kalendarz_obiadow_Imię_NAZWISKO_WRZESIEŃ_2026.pdf
function getFridgeCalendarFileName(cal, extension) {
  const clean = text => text.replace(/[^a-zA-ZąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/g, '');
  const nameParts = cal.childName.split(/\s+/).filter(Boolean);
  const parts = ['Kalendarz_obiadow'];
  if (nameParts.length) parts.push(clean(nameParts[0]));
  if (nameParts.length > 1) parts.push(clean(nameParts.slice(1).join('')).toUpperCase());
  parts.push(cal.monthYear.replace(/\s+/g, '_'));
  if (extension !== 'txt' && cal.size === 'a5') parts.push('A5');
  if (extension !== 'txt' && cal.orientation === 'landscape') parts.push('poziomo');
  return parts.filter(Boolean).join('_') + '.' + extension;
}

function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildFridgeCalendarText(cal) {
  const indent = ' '.repeat(13);
  const lines = [`KALENDARZ OBIADÓW: ${formatFridgeMonthTitle(cal.monthYear)}`];
  const subtitle = getFridgeCalendarSubtitle(cal);
  if (subtitle) lines.push(subtitle);

  cal.weeks.forEach((week, index) => {
    const days = week.filter(Boolean);
    lines.push('', `TYDZIEŃ ${index + 1} (${days[0].dateKey} do ${days[days.length - 1].dateKey})`);
    days.forEach(day => {
      const weekday = getDayOfWeekPL(day.date.getDay(), true).padEnd(3);
      const label = FRIDGE_STATUSES[day.status].label;
      const price = cal.withAmounts && day.price > 0 ? label.padEnd(25) + formatMoney(day.price) : label;
      lines.push(`  ${weekday} ${day.dateKey}  ${price}`);
      if (cal.withNames) {
        getFridgeDayDishes(day).forEach(([key, name]) => {
          if (name) lines.push(`${indent}${FRIDGE_DISHES[key].label.toLowerCase()}: ${name}`);
        });
      }
    });
  });

  lines.push('', 'PODSUMOWANIE');
  Object.entries(FRIDGE_STATUSES).forEach(([key, s]) => {
    if (cal.counts[key]) lines.push(`  ${s.label.padEnd(25)}${formatDaysCount(cal.counts[key])}`);
  });
  if (cal.withAmounts) {
    lines.push('', `DO ZAPŁATY: ${formatMoney(getFridgeAmountDue(cal))}` +
      (cal.payDay ? ` (wpłata gotówką w sekretariacie do ${formatFridgePayDay(cal.payDay)})` : ''));
    getFridgeAmountNotes(cal).forEach(note => lines.push(note));
  }

  return lines.join('\r\n') + '\r\n';
}

// DOCX to archiwum ZIP z kilkoma plikami XML. Składamy je ręcznie,
// żeby nie dociągać kolejnej biblioteki z CDN. Dni to kolorowe kafelki:
// komórki tabeli z odstępem między nimi (tblCellSpacing). Word sam drukuje
// stronę poziomą i A5, więc kartka ma po prostu wybrany rozmiar i układ.
function buildFridgeCalendarDocx(cal) {
  const W_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const OFFICE_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const INK = '17211B';
  const MUTED = '6B7A72';

  // Wymiary w twipach (1/1440 cala): A4 11906 x 16838, A5 8391 x 11906
  const landscape = cal.orientation === 'landscape';
  const small = cal.size === 'a5';
  const SHEET = small ? { w: 8391, h: 11906 } : { w: 11906, h: 16838 };
  const PAGE_W = landscape ? SHEET.h : SHEET.w;
  const PAGE_H = landscape ? SHEET.w : SHEET.h;
  const MARGIN = small ? 454 : 567;
  const COL_W = Math.floor((PAGE_W - 2 * MARGIN) / 5);
  const SPACING = 45;
  const CELL_MAR = small ? { top: 70, bottom: 50, left: 110, right: 90 } : { top: 100, bottom: 80, left: 140, right: 120 };
  const textW = PAGE_W - 2 * MARGIN;
  const cellTextW = COL_W - CELL_MAR.left - CELL_MAR.right;
  const dishLabel = key => small ? FRIDGE_DISH_SHORT[key] : FRIDGE_DISHES[key].label;

  // Wysokość tekstu szacujemy z liczby znaków (Calibri: średnio ok. pół wysokości
  // czcionki na znak), a potem dobieramy wielkość napisów i wysokość wierszy tak,
  // żeby cały miesiąc zmieścił się na jednej stronie
  const lineTw = hp => Math.ceil(hp * 12.2);
  const linesOf = (text, hp, width) => Math.max(1, Math.ceil(String(text).length * hp * 5.2 / width));
  const subtitle = getFridgeCalendarSubtitle(cal);
  const payText = cal.payDay ? `   wpłata gotówką w sekretariacie do ${formatFridgePayDay(cal.payDay)}` : '';
  const amountsText = `Do zapłaty za ${cal.monthName}: ${formatMoney(getFridgeAmountDue(cal))}${payText}`;
  const legendText = Object.entries(FRIDGE_STATUSES).filter(([key]) => cal.counts[key])
    .map(([key, s]) => ` ${s.label}  ${formatDaysCount(cal.counts[key])}      `).join('');
  const notes = cal.withAmounts ? getFridgeAmountNotes(cal) : [];
  const days = cal.weeks.flat().filter(Boolean);

  const planLayout = scale => {
    const sz = hp => Math.max(11, Math.round(hp * scale));
    let fixed = lineTw(sz(17)) + lineTw(sz(50)) + (subtitle || cal.withAmounts ? 0 : 160);
    if (subtitle) fixed += lineTw(sz(23)) + (cal.withAmounts ? 60 : 160);
    if (cal.withAmounts) fixed += linesOf(amountsText, sz(21), textW) * lineTw(sz(26)) + 160;
    fixed += lineTw(sz(16)) + CELL_MAR.top + CELL_MAR.bottom + 2 * SPACING; // wiersz z dniami tygodnia
    fixed += 140 + linesOf(legendText, sz(17), textW) * lineTw(sz(17));
    notes.forEach((note, i) => { fixed += (i ? 0 : 120) + linesOf(note, sz(16), textW) * lineTw(sz(16)); });
    // Word dolicza do wysokości wiersza marginesy komórek i odstępy między nimi
    const rowExtra = CELL_MAR.top + CELL_MAR.bottom + 2 * SPACING;
    const rowHeight = Math.min(Math.round(2500 * scale), Math.floor((PAGE_H - 2 * MARGIN - fixed * 1.08 - 500) / cal.weeks.length) - rowExtra);

    const numberTw = lineTw(sz(cal.withNames ? 30 : 34)) + 40;
    const dishesTw = list => list.reduce((sum, [key, name]) => sum + (cal.withNames
      ? linesOf(`● ${dishLabel(key)}: ${name || ''}`, sz(15), cellTextW) * lineTw(sz(15)) + 30
      : lineTw(sz(21)) + 20), 0);
    const dishes = {};
    let fits = rowHeight > 0;
    days.forEach(day => {
      let list = getFridgeDayDishes(day);
      let height = numberTw + (list.length ? dishesTw(list) : linesOf(FRIDGE_STATUSES[day.status].label, sz(19), cellTextW) * lineTw(sz(19)));
      // Nazwy bez dodatków (część przed przecinkiem), gdy pełne się nie mieszczą
      const short = cal.withNames && height > rowHeight ? shortenFridgeDishes(list) : null;
      if (short) {
        list = short;
        height = numberTw + dishesTw(list);
      }
      dishes[day.dateKey] = list;
      if (height > rowHeight) fits = false;
    });
    return { sz, rowHeight, dishes, fits };
  };
  let layout = null;
  for (let scale = small ? 0.85 : 1; scale >= 0.6 && !(layout && layout.fits); scale = Math.round((scale - 0.05) * 100) / 100) {
    layout = planLayout(scale);
  }
  const { sz } = layout;

  const esc = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const run = (text, { bold = false, italic = false, caps = false, size = 20, color = INK, spacing = 0, fill = '' } = {}) =>
    '<w:r><w:rPr>' +
    (bold ? '<w:b/>' : '') + (italic ? '<w:i/>' : '') + (caps ? '<w:caps/>' : '') +
    `<w:color w:val="${color}"/>` + (spacing ? `<w:spacing w:val="${spacing}"/>` : '') +
    `<w:sz w:val="${sz(size)}"/>` +
    (fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : '') +
    `</w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
  const para = (runs, { align = '', before = 0, after = 0 } = {}) =>
    `<w:p><w:pPr><w:spacing w:before="${before}" w:after="${after}"/>${align ? `<w:jc w:val="${align}"/>` : ''}</w:pPr>${runs}</w:p>`;
  const dashed = ['top', 'left', 'bottom', 'right']
    .map(side => `<w:${side} w:val="dashed" w:sz="8" w:space="0" w:color="C2CCBF"/>`).join('');
  const cell = (content, fill = '', borders = '') =>
    `<w:tc><w:tcPr><w:tcW w:w="${COL_W}" w:type="dxa"/>` +
    (borders ? `<w:tcBorders>${borders}</w:tcBorders>` : '') +
    (fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : '') +
    `</w:tcPr>${content || para('')}</w:tc>`;

  const dayCell = day => {
    if (!day) return cell('');
    const s = FRIDGE_STATUSES[day.status];
    const dishes = layout.dishes[day.dateKey] || getFridgeDayDishes(day);
    const price = cal.withAmounts && day.price > 0 ? run(`   ${formatMoney(day.price)}`, { bold: true, size: 16, color: '3D4A43' }) : '';
    let content = para(run(String(day.date.getDate()), { bold: true, size: cal.withNames ? 30 : 34, color: dishes.length ? INK : '8A9790' }) + price, { after: 40 });

    if (!dishes.length) {
      const nothing = day.status === 'nothing';
      content += para(run(s.label, { bold: nothing, italic: !nothing, size: nothing ? 19 : 17, color: MUTED }));
      return cell(content, nothing ? '' : s.fill, nothing ? dashed : '');
    }

    dishes.forEach(([key, name]) => {
      const dish = FRIDGE_DISHES[key];
      if (cal.withNames) {
        content += para(
          run('● ', { size: 15, color: dish.color }) +
          run(`${dishLabel(key)}: `, { bold: true, size: 15 }) +
          run(name || '', { size: 15, color: '3D4A43' }), { after: 30 });
      } else {
        content += para(run('● ', { size: 20, color: dish.color }) + run(dish.label, { bold: true, size: 21 }), { after: 20 });
      }
    });
    return cell(content, s.fill);
  };

  const headerRow = '<w:tr><w:trPr><w:tblHeader/></w:trPr>' +
    FRIDGE_WEEKDAYS.map(name => cell(para(run(name, { bold: true, caps: true, size: 16, color: MUTED, spacing: 10 }), { align: 'center' }))).join('') +
    '</w:tr>';
  const weekRows = cal.weeks.map(week =>
    `<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="${layout.rowHeight}" w:hRule="atLeast"/></w:trPr>${week.map(dayCell).join('')}</w:tr>`
  ).join('');

  const noBorder = side => `<w:${side} w:val="nil"/>`;
  const table = '<w:tbl><w:tblPr>' +
    `<w:tblW w:w="${COL_W * 5}" w:type="dxa"/>` +
    `<w:tblCellSpacing w:w="${SPACING}" w:type="dxa"/>` +
    `<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(noBorder).join('')}</w:tblBorders>` +
    '<w:tblLayout w:type="fixed"/>' +
    `<w:tblCellMar><w:top w:w="${CELL_MAR.top}" w:type="dxa"/><w:left w:w="${CELL_MAR.left}" w:type="dxa"/>` +
    `<w:bottom w:w="${CELL_MAR.bottom}" w:type="dxa"/><w:right w:w="${CELL_MAR.right}" w:type="dxa"/></w:tblCellMar>` +
    `</w:tblPr><w:tblGrid>${`<w:gridCol w:w="${COL_W}"/>`.repeat(5)}</w:tblGrid>${headerRow}${weekRows}</w:tbl>`;

  const legend = para(Object.entries(FRIDGE_STATUSES)
    .filter(([key]) => cal.counts[key])
    .map(([key, s]) =>
      run(` ${s.label} `, { bold: true, size: 17, color: s.accent, fill: key === 'nothing' ? 'F1F3F0' : s.fill }) +
      run(` ${formatDaysCount(cal.counts[key])}      `, { size: 17, color: MUTED }))
    .join(''), { before: 100 });

  const amounts = cal.withAmounts
    ? para(run(`Do zapłaty za ${cal.monthName}: `, { size: 22 }) + run(formatMoney(getFridgeAmountDue(cal)), { bold: true, size: 26, color: '1F9D63' }) +
      (payText ? run(payText, { size: 19, color: MUTED }) : ''), { after: 160 })
    : '';
  const notesXml = notes.map((note, i) => para(run(note, { size: 16, color: MUTED }), { before: i ? 0 : 120 })).join('');

  const body =
    para(run('Kalendarz obiadów', { bold: true, caps: true, size: 17, color: '1F9D63', spacing: 30 })) +
    para(run(formatFridgeMonthTitle(cal.monthYear), { bold: true, size: 50 }), { after: subtitle || amounts ? 0 : 160 }) +
    (subtitle ? para(run(subtitle, { size: 23, color: MUTED }), { after: amounts ? 60 : 160 }) : '') +
    amounts + table + legend + notesXml;

  const documentXml = `${XML_HEADER}<w:document ${W_NS}><w:body>${body}` +
    `<w:sectPr><w:pgSz w:w="${PAGE_W}" w:h="${PAGE_H}"${landscape ? ' w:orient="landscape"' : ''}/>` +
    `<w:pgMar w:top="${MARGIN}" w:right="${MARGIN}" w:bottom="${MARGIN}" w:left="${MARGIN}" w:header="0" w:footer="0" w:gutter="0"/>` +
    '</w:sectPr></w:body></w:document>';

  const stylesXml = `${XML_HEADER}<w:styles ${W_NS}><w:docDefaults>` +
    '<w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/>' +
    '<w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="pl-PL"/></w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault>' +
    '</w:docDefaults></w:styles>';

  return createZip([
    { name: '[Content_Types].xml', content: XML_HEADER +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
      '</Types>' },
    { name: '_rels/.rels', content: XML_HEADER +
      `<Relationships xmlns="${REL_NS}"><Relationship Id="rId1" Type="${OFFICE_REL}/officeDocument" Target="word/document.xml"/></Relationships>` },
    { name: 'word/_rels/document.xml.rels', content: XML_HEADER +
      `<Relationships xmlns="${REL_NS}"><Relationship Id="rId1" Type="${OFFICE_REL}/styles" Target="styles.xml"/></Relationships>` },
    { name: 'word/document.xml', content: documentXml },
    { name: 'word/styles.xml', content: stylesXml }
  ]);
}

// Minimalny zapis ZIP bez kompresji (metoda "stored"), w zupełności
// wystarcza dla pliku DOCX. Zwraca Uint8Array.
function createZip(files) {
  const encoder = new TextEncoder();
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    return c >>> 0;
  });
  const crc32 = bytes => {
    let crc = 0xFFFFFFFF;
    for (const b of bytes) crc = crcTable[(crc ^ b) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  };

  const localParts = [];
  const centralParts = [];
  let offset = 0;

  files.forEach(({ name, content }) => {
    const nameBytes = encoder.encode(name);
    const data = encoder.encode(content);
    const crc = crc32(data);

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);  // sygnatura nagłówka pliku
    local.setUint16(4, 20, true);          // wersja potrzebna do rozpakowania
    local.setUint16(6, 0x0800, true);      // nazwy plików w UTF-8
    local.setUint16(12, 0x0021, true);     // data 1980-01-01
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    localParts.push(new Uint8Array(local.buffer), nameBytes, data);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true); // sygnatura wpisu katalogu centralnego
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(8, 0x0800, true);
    central.setUint16(14, 0x0021, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, data.length, true);
    central.setUint32(24, data.length, true);
    central.setUint16(28, nameBytes.length, true);
    central.setUint32(42, offset, true);
    centralParts.push(new Uint8Array(central.buffer), nameBytes);

    offset += 30 + nameBytes.length + data.length;
  });

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);       // sygnatura końca archiwum
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);

  const parts = [...localParts, ...centralParts, new Uint8Array(end.buffer)];
  const zip = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let position = 0;
  parts.forEach(part => {
    zip.set(part, position);
    position += part.length;
  });
  return zip;
}

// Czcionka Plus Jakarta Sans (ta sama co na stronie) leży w folderze fonts/.
// Gdyby się nie wczytała, PDF powstaje z czcionką Tinos z fonts.js.
const CALENDAR_FONT_FILES = [
  ['PlusJakartaSans-Regular.ttf', 'Jakarta', 'normal'],
  ['PlusJakartaSans-SemiBold.ttf', 'Jakarta', 'bold'],
  ['PlusJakartaSans-ExtraBold.ttf', 'JakartaHeavy', 'normal']
];
let calendarFontData = null;

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

async function registerCalendarFonts(doc) {
  try {
    if (!calendarFontData) {
      calendarFontData = await Promise.all(CALENDAR_FONT_FILES.map(async ([file]) => {
        const response = await fetch('fonts/' + file);
        if (!response.ok) throw new Error('HTTP ' + response.status + ' dla ' + file);
        return arrayBufferToBase64(await response.arrayBuffer());
      }));
    }
    CALENDAR_FONT_FILES.forEach(([file, family, style], i) => {
      doc.addFileToVFS(file, calendarFontData[i]);
      doc.addFont(file, family, style);
    });
    return { regular: ['Jakarta', 'normal'], bold: ['Jakarta', 'bold'], heavy: ['JakartaHeavy', 'normal'] };
  } catch (error) {
    console.warn('Czcionka kalendarza niedostępna, używam Tinos:', error);
    await loadScriptOnce(LAZY_SCRIPTS.fonts);
    await registerTinosFonts(doc);
    return { regular: ['Tinos', 'normal'], bold: ['Tinos', 'bold'], heavy: ['Tinos', 'bold'] };
  }
}

// Kartka PDF ma zawsze wymiary pionowej A4, bo tak drukują telefony i domowe drukarki:
// stronę poziomą zmniejszały i stawiały na środku kartki. Kalendarz poziomy leży więc
// na kartce bokiem, a A5 to dwie kopie na połówkach A4 (do przecięcia). Sam kalendarz
// rysujemy zawsze w wymiarach A4 (210x297 albo 297x210 mm). A5 to ten sam rysunek
// zmniejszony o 1/√2, z trochę większymi drobnymi napisami.
const FRIDGE_SHEET = { w: 210, h: 297 };
const FRIDGE_INK = '17211B';
const FRIDGE_MUTED = '6B7A72';

function fridgeRgb(hex) {
  return [0, 2, 4].map(i => parseInt(hex.substr(i, 2), 16));
}

function getFridgeCardSetup(cal) {
  const landscape = cal.orientation === 'landscape';
  const small = cal.size === 'a5';
  return {
    card: { w: landscape ? 297 : 210, h: landscape ? 210 : 297 },
    landscape,
    // Obrócone na kartce: A4 pozioma i A5 pionowa (połówka A4 leży poziomo)
    rotated: small ? !landscape : landscape,
    scale: small ? Math.SQRT1_2 : 1,
    textScale: small ? 1.12 : 1,
    // Nazwy dań w punktach na wydruku: największa, najmniejsza wspólna dla całej kartki, najmniejsza
    names: small ? { max: 7.5, common: 6.5, min: 6 } : { max: 9, common: 7.5, min: 6.5 },
    tops: small ? [0, FRIDGE_SHEET.h / 2] : [0]
  };
}

// Punkt kalendarza (x, y w mm od lewego górnego rogu) na kartce A4:
// X = A*x + C*y + E, Y = B*x + D*y + F. Obrócony kalendarz leży tak,
// że jego góra jest przy lewym brzegu kartki.
function getFridgeTransform(setup, top) {
  const s = setup.scale;
  return setup.rotated
    ? { A: 0, B: -s, C: s, D: 0, E: 0, F: top + s * setup.card.w }
    : { A: s, B: 0, C: 0, D: s, E: 0, F: top };
}

function fridgeToSheet(t, x, y) {
  return [t.A * x + t.C * y + t.E, t.B * x + t.D * y + t.F];
}

// To samo przekształcenie w jednostkach PDF (jsPDF liczy punkty od dołu strony)
function getFridgePdfMatrix(doc, t) {
  const k = doc.internal.scaleFactor;
  const H = FRIDGE_SHEET.h;
  return new doc.Matrix(t.A, -t.B, -t.C, t.D, k * (t.C * H + t.E), k * (H * (1 - t.D) - t.F));
}

async function buildFridgeCalendarPdf(cal) {
  await loadScriptOnce(LAZY_SCRIPTS.jspdf);
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4', compress: true });
  const font = await registerCalendarFonts(doc);
  const setup = getFridgeCardSetup(cal);

  const cards = setup.tops.map(top => {
    const transform = getFridgeTransform(setup, top);
    doc.saveGraphicsState();
    doc.setCurrentTransformationMatrix(getFridgePdfMatrix(doc, transform));
    const card = drawFridgeCard(doc, font, cal, setup);
    doc.restoreGraphicsState();
    return { transform, ...card };
  });
  if (cards.length > 1) drawFridgeCutLine(doc, font);

  doc.fridgeLayout = { setup, cards }; // położenie kafelków (dla testów)
  return doc;
}

// Przerywana linia między dwiema kopiami A5
function drawFridgeCutLine(doc, font) {
  const y = FRIDGE_SHEET.h / 2;
  doc.setDrawColor(...fridgeRgb('B5BFB8'));
  doc.setLineWidth(0.25);
  doc.setLineDashPattern([2, 1.5], 0);
  doc.line(4, y, FRIDGE_SHEET.w - 4, y);
  doc.setLineDashPattern([], 0);
  doc.setFont(...font.regular);
  doc.setFontSize(6);
  doc.setTextColor(...fridgeRgb('8A9790'));
  doc.text('przetnij tutaj', FRIDGE_SHEET.w / 2, y - 1.2, { align: 'center' });
}

// Największa czcionka (od size w dół), przy której tekst ma najwyżej maxW mm
// szerokości. Krój musi być już ustawiony.
function fitFridgeTextSize(doc, text, maxW, size) {
  doc.setFontSize(size);
  const width = doc.getTextWidth(text);
  return width > maxW ? Math.floor(size * maxW / width * 10) / 10 : size;
}

// Jeden kalendarz w wymiarach A4 (setup.card). Zwraca położenie kafelków i dół treści.
function drawFridgeCard(doc, font, cal, setup) {
  const rgb = fridgeRgb;
  const { w: W, h: H } = setup.card;
  const ts = setup.textScale;
  const wide = setup.landscape;
  const M = wide ? 10 : 12;
  const GAP = wide ? 2.2 : 2.5;
  const colW = (W - 2 * M - 4 * GAP) / 5;
  const pos = wide
    ? { eyebrow: 13, title: 23, titleSize: 24, name: 15.5, cls: 21.5, first: 31, lineGap: 8 }
    : { eyebrow: 15, title: 26, titleSize: 26, name: 19, cls: 25.5, first: 35, lineGap: 9 };

  // Nagłówek: miesiąc po lewej, dziecko po prawej
  doc.setFont(...font.bold);
  doc.setFontSize(9 * ts);
  doc.setTextColor(...rgb('1F9D63'));
  doc.text('KALENDARZ OBIADÓW', M, pos.eyebrow, { charSpace: 0.5 });
  const title = formatFridgeMonthTitle(cal.monthYear);
  doc.setFont(...font.heavy);
  doc.setFontSize(pos.titleSize);
  doc.setTextColor(...rgb(FRIDGE_INK));
  doc.text(title, M, pos.title);
  const sideW = W - 2 * M - doc.getTextWidth(title) - 8;
  if (cal.childName) {
    doc.setFont(...font.bold);
    doc.setFontSize(fitFridgeTextSize(doc, cal.childName, sideW, 14));
    doc.text(cal.childName, W - M, pos.name, { align: 'right' });
  }
  if (cal.childClass) {
    const text = `klasa ${cal.childClass}`;
    doc.setFont(...font.regular);
    doc.setFontSize(fitFridgeTextSize(doc, text, sideW, 10.5 * ts));
    doc.setTextColor(...rgb(FRIDGE_MUTED));
    doc.text(text, W - M, cal.childName ? pos.cls : pos.name, { align: 'right' });
  }

  // Kwota do zapłaty za cały miesiąc i termin wpłaty (termin w drugiej linii, gdy się nie mieści)
  let y = pos.first;
  if (cal.withAmounts) {
    let x = M;
    [[`Do zapłaty za ${cal.monthName}: `, font.regular, 11, FRIDGE_INK],
      [formatMoney(getFridgeAmountDue(cal)), font.heavy, 13, '1F9D63']].forEach(([text, style, size, color]) => {
      doc.setFont(...style);
      doc.setFontSize(size);
      doc.setTextColor(...rgb(color));
      doc.text(text, x, y);
      x += doc.getTextWidth(text);
    });
    if (cal.payDay) {
      const pay = `wpłata gotówką w sekretariacie do ${formatFridgePayDay(cal.payDay)}`;
      doc.setFont(...font.regular);
      doc.setFontSize(10);
      doc.setTextColor(...rgb(FRIDGE_MUTED));
      if (x + 4 + doc.getTextWidth(pay) <= W - M) {
        doc.text(pay, x + 4, y);
      } else {
        y += 5;
        doc.text(pay, M, y);
      }
    }
    y += pos.lineGap;
  }

  // Nazwy dni tygodnia (mniejsze, gdyby nie zmieściły się nad wąskim kafelkiem)
  doc.setFont(...font.bold);
  const labelSize = Math.min(...FRIDGE_WEEKDAYS.map(name => fitFridgeTextSize(doc, name.toUpperCase(), colW - 1, 8.5 * ts)));
  doc.setFontSize(labelSize);
  doc.setTextColor(...rgb(FRIDGE_MUTED));
  FRIDGE_WEEKDAYS.forEach((name, i) => {
    doc.text(name.toUpperCase(), M + (colW + GAP) * i + colW / 2, y, { align: 'center' });
  });

  // Legenda i uwagi o zwrocie: najpierw ich wysokość, żeby kafelki ich nie zasłoniły
  const legend = layoutFridgeLegend(doc, font, cal, W - 2 * M, ts);
  const legendGap = 6 * ts;
  const legendLineH = 6 * ts;
  const noteSize = 8.5 * ts;
  const noteLineH = noteSize * 0.494; // 8,5 pt -> 4,2 mm
  const notesGap = 7 * ts;
  doc.setFont(...font.regular);
  doc.setFontSize(noteSize);
  const noteLines = cal.withAmounts
    ? getFridgeAmountNotes(cal).flatMap(note => doc.splitTextToSize(note, W - 2 * M))
    : [];
  const bottomH = legendGap + (legend.lines - 1) * legendLineH +
    (noteLines.length ? notesGap + (noteLines.length - 1) * noteLineH : 0) + 1.5 * ts;

  // Kafelki dni: jeden wiersz na tydzień, od góry kartki
  const gridTop = y + 3;
  const rows = cal.weeks.length;
  const cellH = Math.min(cal.withNames ? 54 : 46, (H - M - bottomH - gridTop - GAP * (rows - 1)) / rows);
  const style = {
    ts,
    numSize: wide ? 15 : 17,
    tileTop: wide ? 11 : 12.5, // miejsce na numer dnia i cenę
    nameMax: setup.names.max / setup.scale,
    nameMin: setup.names.min / setup.scale
  };
  // Nazwy dań jedną wielkością na całej kartce; mniejsza tylko tam, gdzie tekst się nie mieści
  style.nameFont = style.nameMax;
  if (cal.withNames) {
    const sizes = cal.weeks.flat().filter(day => day && getFridgeDayDishes(day).length).map(day => {
      const fit = fitFridgeNames(doc, font, getFridgeDayDishes(day), colW, cellH - style.tileTop - 1.2, style.nameMax, style.nameMin);
      return fit.shortened ? style.nameMin : fit.fontSize;
    });
    style.nameFont = Math.max(setup.names.common / setup.scale, Math.min(style.nameMax, ...sizes));
  }

  const tiles = [];
  cal.weeks.forEach((week, w) => {
    week.forEach((day, d) => {
      if (!day) return;
      const tile = { x: M + (colW + GAP) * d, y: gridTop + (cellH + GAP) * w, w: colW, h: cellH };
      const info = drawFridgePdfDay(doc, font, day, tile, cal, style);
      tiles.push({ dateKey: day.dateKey, ...tile, ...info });
    });
  });
  const gridBottom = gridTop + rows * cellH + (rows - 1) * GAP;

  // Legenda z liczbą dni
  const legendY = gridBottom + legendGap;
  const box = 4.6 * ts;
  legend.items.forEach(item => {
    const x = M + item.x;
    const itemY = legendY + (item.line - 1) * legendLineH;
    doc.setFillColor(...rgb(item.status.fill));
    doc.setDrawColor(...rgb('C2CCBF'));
    doc.setLineWidth(0.3);
    if (item.key === 'nothing') doc.setLineDashPattern([0.8, 0.6], 0);
    doc.roundedRect(x, itemY - 3.6 * ts, box, box, 1.2, 1.2, item.key === 'nothing' || item.key === 'none' ? 'FD' : 'F');
    doc.setLineDashPattern([], 0);
    doc.setFontSize(legend.size);
    doc.setFont(...font.regular);
    doc.setTextColor(...rgb(FRIDGE_INK));
    doc.text(item.label, x + 7 * ts, itemY);
    doc.setFont(...font.bold);
    doc.text(item.count, x + 7 * ts + item.labelW, itemY);
  });
  let bottom = legendY + (legend.lines - 1) * legendLineH;

  // Za zgłoszoną nieobecność szkoła odlicza cenę dnia
  if (noteLines.length) {
    doc.setFont(...font.regular);
    doc.setFontSize(noteSize);
    doc.setTextColor(...rgb(FRIDGE_MUTED));
    noteLines.forEach((line, i) => {
      bottom = legendY + (legend.lines - 1) * legendLineH + notesGap + i * noteLineH;
      doc.text(line, M, bottom);
    });
  }

  return { tiles, gridTop, gridBottom, contentBottom: bottom + 1.5 * ts, margin: M };
}

// Pozycje elementów legendy; zawija się do kolejnej linii, gdy brakuje miejsca
function layoutFridgeLegend(doc, font, cal, maxW, ts) {
  const size = 9.5 * ts;
  const items = [];
  let x = 0;
  let line = 1;
  Object.entries(FRIDGE_STATUSES).forEach(([key, status]) => {
    if (!cal.counts[key]) return;
    const label = `${status.label}: `;
    const count = formatDaysCount(cal.counts[key]);
    doc.setFontSize(size);
    doc.setFont(...font.regular);
    const labelW = doc.getTextWidth(label);
    doc.setFont(...font.bold);
    const itemW = 7 * ts + labelW + doc.getTextWidth(count);
    if (x > 0 && x + itemW > maxW) {
      x = 0;
      line++;
    }
    items.push({ key, status, label, count, labelW, x, line });
    x += itemW + 8 * ts;
  });
  return { items, lines: line, size };
}

// Krótkie etykiety dań w PDF z nazwami: kafelek jest wąski
const FRIDGE_DISH_SHORT = { soup: 'Zupa', main: 'Drugie' };

// Dania bez dodatków: "Pieczony kurczak, ziemniaki, surówka" -> "Pieczony kurczak",
// a przy zupie bez powtórzonego słowa: "Zupa: Zupa koperkowa" -> "Zupa: koperkowa".
// Zwraca null, gdy nie ma czego skrócić.
function shortenFridgeDishes(dishes) {
  let changed = false;
  const list = dishes.map(([key, name]) => {
    let short = String(name || '').split(',')[0].trim();
    if (key === 'soup') short = short.replace(/^zupa\s+(?=\S)/i, '');
    if (short && short !== name) changed = true;
    return [key, short || name];
  });
  return changed ? list : null;
}

// Gdy tekst nie mieści się nawet po skróceniu: każde danie dostaje co najmniej
// jedną linię, resztę dostaje to, któremu brakuje najwięcej. Ucięta linia kończy się "...".
function trimFridgeLines(lines, maxLines) {
  const groups = [];
  lines.forEach(line => {
    if (line.prefix || !groups.length) groups.push([]);
    groups[groups.length - 1].push(line);
  });
  const take = groups.map(() => 0);
  for (let left = maxLines; left > 0; left--) {
    let best = -1;
    groups.forEach((group, i) => {
      if (take[i] >= group.length) return;
      if (best < 0 || (take[i] === 0 && take[best] > 0) ||
        ((take[i] > 0) === (take[best] > 0) && group.length - take[i] > groups[best].length - take[best])) best = i;
    });
    if (best < 0) break;
    take[best]++;
  }
  return groups.flatMap((group, i) => {
    const kept = group.slice(0, take[i]).map(line => ({ ...line }));
    if (kept.length && kept.length < group.length) {
      const last = kept[kept.length - 1];
      const cut = last.text.replace(/\s*\S*$/, '');
      last.text = (cut.length > last.prefix.length ? cut : last.text) + '...';
    }
    return kept;
  });
}

// Największa czcionka (od maxFont do minFont), przy której nazwy dań mieszczą się
// w kafelku. Gdy pełne nazwy nie mieszczą się nawet najmniejszą, próbujemy nazw
// bez dodatków (część przed pierwszym przecinkiem).
function fitFridgeNames(doc, font, dishes, w, availableH, maxFont, minFont) {
  const textW = w - 7.6 - 2.5;
  doc.setFont(...font.regular);
  const layout = (list, fontSize) => {
    doc.setFontSize(fontSize);
    const lineH = fontSize * 0.3528 * 1.22;
    const lines = list.flatMap(([key, name]) => {
      const prefix = FRIDGE_DISH_SHORT[key] + ': ';
      return doc.splitTextToSize(prefix + (name || ''), textW)
        .map((text, i) => ({ text, key, prefix: i === 0 ? prefix : '' }));
    });
    return { fontSize, lineH, lines, availableH, fits: lines.length * lineH <= availableH };
  };
  const variants = [dishes];
  const short = shortenFridgeDishes(dishes);
  if (short) variants.push(short);
  for (let v = 0; v < variants.length; v++) {
    for (let size = maxFont; size >= minFont - 0.01; size -= 0.5) {
      const fit = layout(variants[v], size);
      if (fit.fits) return { ...fit, shortened: v > 0 };
    }
  }
  return { ...layout(variants[variants.length - 1], minFont), shortened: variants.length > 1 };
}

function drawFridgePdfDay(doc, font, day, tile, cal, style) {
  const rgb = fridgeRgb;
  const { x, y, w, h } = tile;
  const ts = style.ts;
  const s = FRIDGE_STATUSES[day.status];
  const dishes = getFridgeDayDishes(day);
  const info = { shortened: false, truncated: false };

  // Tło kafelka; "nic nie wybrano" ma białe tło z przerywaną ramką
  doc.setFillColor(...rgb(s.fill));
  if (day.status === 'nothing') {
    doc.setDrawColor(...rgb('C2CCBF'));
    doc.setLineWidth(0.35);
    doc.setLineDashPattern([1.2, 1], 0);
    doc.roundedRect(x, y, w, h, 3, 3, 'FD');
    doc.setLineDashPattern([], 0);
  } else {
    doc.roundedRect(x, y, w, h, 3, 3, 'F');
  }

  doc.setFont(...font.heavy);
  doc.setFontSize(style.numSize);
  doc.setTextColor(...rgb(dishes.length ? FRIDGE_INK : '8A9790'));
  doc.text(String(day.date.getDate()), x + 4, y + style.numSize / 2);

  // Cena dnia (tyle wraca za zgłoszoną nieobecność)
  if (cal.withAmounts && day.price > 0) {
    doc.setFont(...font.bold);
    doc.setFontSize(8.5 * ts);
    doc.setTextColor(...rgb('3D4A43'));
    doc.text(formatMoney(day.price), x + w - 2.5, y + style.numSize / 2 - 0.9, { align: 'right' });
  }

  // Dzień bez obiadu: opis w kilku liniach, mniejszy w niskim kafelku
  if (!dishes.length) {
    const nothing = day.status === 'nothing';
    const room = h - style.tileTop - 1.2;
    let size = (nothing ? 10.5 : 9) * ts;
    let lineH;
    let lines;
    doc.setFont(...(nothing ? font.bold : font.regular));
    for (;;) {
      doc.setFontSize(size);
      lineH = size * 0.42;
      lines = doc.splitTextToSize(s.label, w - 7);
      if (lines.length * lineH <= room || size <= 6) break;
      size -= 0.5;
    }
    doc.setTextColor(...rgb(FRIDGE_MUTED));
    lines.forEach((line, i) => doc.text(line, x + 4, y + style.tileTop + lineH * (i + 0.8)));
    return info;
  }

  // Bez nazw: kolorowa kropka i rodzaj dania
  if (!cal.withNames) {
    doc.setFont(...font.bold);
    const size = Math.min(...Object.values(FRIDGE_DISHES).map(dish => fitFridgeTextSize(doc, dish.label, w - 8.6 - 1.5, 11 * ts)));
    const first = Math.min(17, h - 9.5);
    const step = Math.min(6.8, h - first - 2.2);
    dishes.forEach(([key], i) => {
      const dish = FRIDGE_DISHES[key];
      const rowY = y + first + step * i;
      doc.setFillColor(...rgb(dish.color));
      doc.circle(x + 5.4, rowY - size * 0.127, 1.5 * size / 11, 'F');
      doc.setFont(...font.bold);
      doc.setFontSize(size);
      doc.setTextColor(...rgb(FRIDGE_INK));
      doc.text(dish.label, x + 8.6, rowY);
    });
    return info;
  }

  // Z nazwami: wspólna wielkość czcionki z całej kartki, mniejsza tylko gdy tekst się nie mieści
  const room = h - style.tileTop - 1.2;
  const fit = fitFridgeNames(doc, font, dishes, w, room, style.nameFont, style.nameMin);
  const { fontSize, lineH } = fit;
  let lines = fit.lines;
  info.shortened = fit.shortened;
  doc.setFontSize(fontSize);

  const maxLines = Math.max(1, Math.floor(room / lineH));
  if (lines.length > maxLines) {
    lines = trimFridgeLines(lines, maxLines);
    info.truncated = true;
  }

  const textX = x + 7.6;
  lines.forEach((line, i) => {
    const lineY = y + style.tileTop + lineH * (i + 0.8);
    let text = line.text;
    let lineX = textX;
    if (line.prefix && text.startsWith(line.prefix)) {
      doc.setFillColor(...rgb(FRIDGE_DISHES[line.key].color));
      doc.circle(x + 4.6, lineY - fontSize * 0.12, 1.1 * Math.min(1.2, fontSize / 9), 'F');
      doc.setFont(...font.bold);
      doc.setTextColor(...rgb(FRIDGE_INK));
      doc.text(line.prefix, lineX, lineY);
      lineX += doc.getTextWidth(line.prefix);
      text = text.slice(line.prefix.length);
    }
    doc.setFont(...font.regular);
    doc.setTextColor(...rgb('3D4A43'));
    doc.text(text, lineX, lineY);
  });
  info.fontSize = fontSize;
  return info;
}

// ============================================
// CZĘŚĆ 15: MOJE DEKLARACJE (ZAPIS TYLKO W PRZEGLĄDARCE)
// ============================================
// Każdy zdeklarowany miesiąc (osobno dla każdego dziecka) zapisujemy w
// localStorage: wybrane obiady z nazwami dań, ceny, kwotę do zapłaty oraz
// historię wysyłek z treścią wysłanej deklaracji. Nic nie trafia na serwer.

const DECLARATIONS_KEY = 'meal_declarations_v1';
const DECLARATION_MONTHS = ['', 'Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec',
  'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'];
const DECLARATION_SEND_LABELS = {
  gmail: 'e-mail (Gmail)',
  outlook: 'e-mail (Outlook)',
  local: 'e-mail (program pocztowy)',
  pdf: 'PDF',
  'pdf-podpis': 'PDF z podpisem',
  'pdf-mail': 'PDF e-mailem',
  'pdf-podpis-mail': 'PDF z podpisem e-mailem',
  'pdf-gmail': 'PDF wysłany z Gmaila',
  'pdf-podpis-gmail': 'PDF z podpisem wysłany z Gmaila',
  kopia: 'skopiowana tabela',
  telefon: 'e-mail z telefonu'
};
const DECLARATION_MAX_SENDS = 10;      // tyle wysyłek pamiętamy na miesiąc
const DECLARATION_HTML_SENDS = 3;      // treść deklaracji tylko dla ostatnich wysyłek
const openDeclarationKeys = new Set(); // rozwinięte pozycje zostają rozwinięte po odświeżeniu listy

// Jadłospis, z którego powstała tabela (do ponownego otwarcia miesiąca z listy)
let currentMenuSource = null;

function loadDeclarations() {
  try {
    const data = JSON.parse(localStorage.getItem(DECLARATIONS_KEY) || '{}');
    return data && typeof data === 'object' && data.entries ? data.entries : {};
  } catch (e) {
    return {};
  }
}

function storeDeclarations(entries) {
  const write = () => localStorage.setItem(DECLARATIONS_KEY, JSON.stringify({ entries }));
  try {
    write();
  } catch (e) {
    // Brak miejsca: usuwamy treść najstarszych wysyłek, dane i kwoty zostają
    Object.values(entries).forEach(entry => entry.sends.slice(0, -1).forEach(send => { delete send.html; }));
    try {
      write();
    } catch (e2) {
      console.warn('Nie udało się zapisać deklaracji w przeglądarce:', e2);
    }
  }
}

function formatMoney(value) {
  return Number(value || 0).toFixed(2).replace('.', ',') + ' zł';
}

function formatDateTime(iso, withTime) {
  const d = new Date(iso);
  const pad = n => String(n).padStart(2, '0');
  const date = `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
  return withTime ? `${date}, ${pad(d.getHours())}:${pad(d.getMinutes())}` : date;
}

// Miesiąc i rok jadłospisu w tabeli (ta sama zasada co w getMonthYear)
function getMenuPeriod() {
  const label = getMonthYear();
  const firstDate = document.querySelector('#menuTable tbody tr')?.cells[1]?.textContent || '';
  const month = parseInt(firstDate.split('.')[1], 10);
  const year = parseInt(label.split(' ')[1], 10);
  return month && year ? { month, year } : null;
}

function getDeclarationChild() {
  const value = (id, fallbackId) => (document.getElementById(id)?.value || document.getElementById(fallbackId)?.value || '').trim();
  return {
    name: value('childName', 'childNamePDF'),
    cls: value('childClass', 'childClassPDF'),
    health: value('healthNotes', 'healthNotesPDF') || 'brak'
  };
}

function getDeclarationKey(period, childName) {
  return `${period.year}-${String(period.month).padStart(2, '0')}|${childName.toLowerCase().replace(/\s+/g, ' ')}`;
}

// Stan tabeli i podsumowania w tej chwili: dni, wybory, ceny i kwota (jak w updateSummary)
function buildDeclarationSnapshot() {
  const period = getMenuPeriod();
  const rows = [...document.querySelectorAll('#menuTable tbody tr')];
  if (!period || !rows.length) return null;

  const counts = { combo: 0, first: 0, second: 0 };
  const days = [];
  rows.forEach(row => {
    if (row.classList.contains('weekend-row')) return;
    const date = row.cells[1]?.textContent.trim();
    if (!date) return;
    const boxes = row.querySelectorAll('input[type="checkbox"]');
    const noLunch = row.classList.contains('table-secondary') || boxes.length < 2;
    const first = !noLunch && boxes[0].checked;
    const second = !noLunch && boxes[1].checked;
    if (first && second) counts.combo++;
    else if (first) counts.first++;
    else if (second) counts.second++;
    days.push({
      date,
      soup: noLunch ? '' : row.cells[3].textContent.trim(),
      main: noLunch ? '' : row.cells[5].textContent.trim(),
      first,
      second,
      noLunch
    });
  });

  const { first: priceFirst, second: priceSecond, combo: priceCombo } = getMealPrices();
  const total = Math.round((counts.first * priceFirst + counts.second * priceSecond + counts.combo * priceCombo) * 100) / 100;

  return {
    period,
    monthYear: getMonthYear(),
    child: getDeclarationChild(),
    prices: { first: priceFirst, second: priceSecond, combo: priceCombo },
    counts,
    total,
    days
  };
}

// Ceny z formularza: zupa, drugie danie i zestaw (zestaw pusty = suma obu cen)
function getMealPrices() {
  const first = parseFloat(document.getElementById('firstCoursePrice')?.value) || 0;
  const second = parseFloat(document.getElementById('secondCoursePrice')?.value) || 0;
  const comboInput = document.getElementById('comboPrice');
  const combo = comboInput && comboInput.value !== '' ? (parseFloat(comboInput.value) || 0) : first + second;
  return { first, second, combo };
}

// Zapisuje bieżący stan miesiąca; z $send dopisuje też wysyłkę (co i jak wysłano)
function saveDeclarationSnapshot(send) {
  const snapshot = buildDeclarationSnapshot();
  if (!snapshot) return;
  const entries = loadDeclarations();
  const key = getDeclarationKey(snapshot.period, snapshot.child.name);
  const now = new Date().toISOString();
  const entry = entries[key] || { createdAt: now, sends: [], paidAt: null };

  Object.assign(entry, {
    month: snapshot.period.month,
    year: snapshot.period.year,
    monthYear: snapshot.monthYear,
    child: snapshot.child,
    prices: snapshot.prices,
    counts: snapshot.counts,
    total: snapshot.total,
    days: snapshot.days,
    menu: currentMenuSource || entry.menu || null,
    updatedAt: now
  });

  if (send) {
    entry.sends.push({
      at: now,
      method: send.method,
      to: send.to || null,
      total: snapshot.total,
      counts: snapshot.counts,
      days: snapshot.days,
      html: send.html || null
    });
    entry.sends = entry.sends.slice(-DECLARATION_MAX_SENDS);
    entry.sends.slice(0, -DECLARATION_HTML_SENDS).forEach(old => { delete old.html; });
    setTimeout(renderCheatSheet, 0); // ściągawka pokazuje ostatnią wysłaną deklarację
  }

  // Deklaracja zrobiona przed wpisaniem imienia dziecka i niewysłana: zastępujemy ją
  if (snapshot.child.name) {
    const unnamedKey = getDeclarationKey(snapshot.period, '');
    if (entries[unnamedKey] && !entries[unnamedKey].sends.length) {
      delete entries[unnamedKey];
      noteEntryDeleted(unnamedKey);
    }
  }

  entries[key] = entry;
  storeDeclarations(entries);
  renderDeclarationArchive();
}

// Wysyłka zapamiętana razem z treścią deklaracji (jak w e-mailu)
function recordDeclarationSend(method, to) {
  countUsage('deklaracja_' + String(method).replace(/-/g, '_'));
  const child = getDeclarationChild();
  const firstPrice = document.getElementById('firstCoursePrice')?.value || '';
  const secondPrice = document.getElementById('secondCoursePrice')?.value || '';
  const tableHTML = document.querySelector('#declarationTableContainer table')?.outerHTML || '';
  const html = tableHTML
    ? declarationDocument({ childName: child.name, childClass: child.cls, healthNotes: child.health, monthYear: getMonthYear(),
        firstPrice, secondPrice, totalPrice: getComboPriceValue(firstPrice, secondPrice), tableHTML })
    : null;
  saveDeclarationSnapshot({ method, to, html });
}

function describeDeclarationChoice(day) {
  if (day.noLunch) return 'Dzień bez obiadu';
  if (day.first && day.second) return 'Zupa i drugie danie';
  if (day.first) return 'Tylko zupa';
  if (day.second) return 'Tylko drugie danie';
  return 'Nic nie wybrano';
}

function declarationStatus(entry) {
  const last = entry.sends[entry.sends.length - 1];
  if (!last) return { text: 'Niewysłana', cls: 'is-draft' };
  const date = formatDateTime(last.at).slice(0, 5);
  if (last.method === 'pdf' || last.method === 'pdf-podpis') return { text: `PDF pobrany ${date}`, cls: 'is-sent' };
  if (last.method === 'kopia') return { text: `Tabela skopiowana ${date}`, cls: 'is-sent' };
  return { text: `Wysłana ${date}`, cls: 'is-sent' };
}

function describeCounts(counts, prices) {
  const parts = [];
  if (counts.combo) parts.push(`${formatDaysCount(counts.combo)} zupa i drugie danie po ${formatMoney(prices.combo)}`);
  if (counts.first) parts.push(`${formatDaysCount(counts.first)} tylko zupa po ${formatMoney(prices.first)}`);
  if (counts.second) parts.push(`${formatDaysCount(counts.second)} tylko drugie danie po ${formatMoney(prices.second)}`);
  return parts.length ? parts.join(', ') : 'Nie wybrano żadnego obiadu';
}

// Przyciski w liście obsługuje jeden nasłuch (klucz pozycji jest w data-key, bez wstawiania do kodu JS)
function initDeclarationArchive() {
  const list = document.getElementById('declarationArchiveList');
  if (!list) return;
  list.addEventListener('click', event => {
    const button = event.target.closest('button[data-action]');
    const key = button?.closest('details')?.dataset.key;
    if (!key) return;
    if (button.dataset.action === 'show') showArchivedDeclaration(key, Number(button.dataset.index));
    if (button.dataset.action === 'open') openArchivedMonth(key);
    if (button.dataset.action === 'delete') deleteArchivedDeclaration(key);
    if (button.dataset.action === 'cancel') {
      const entry = loadDeclarations()[key];
      if (entry) openAbsenceDialog(entry.child.name);
    }
    if (button.dataset.action === 'remind') {
      const entries = loadDeclarations();
      const entry = entries[key];
      if (!entry) return;
      const period = { month: entry.month, year: entry.year };
      openReminderDialog(period, getPaymentBreakdown(period, (entry.sends[entry.sends.length - 1] || entry).total, entry.child.name, entries));
    }
  });
  list.addEventListener('change', event => {
    const key = event.target.closest('details')?.dataset.key;
    if (key && event.target.dataset.action === 'paid') setDeclarationPaid(key, event.target.checked);
    if (key && event.target.dataset.action === 'absence') setDeclarationAbsence(key, event.target.dataset.date, event.target.checked);
  });
  // Imię dziecka wybiera deklarację z poprzedniego miesiąca do odliczenia
  ['childName', 'childNamePDF'].forEach(id => document.getElementById(id)?.addEventListener('input', updatePaymentDeduction));
  renderDeclarationArchive();
}

function renderDeclarationArchive() {
  const section = document.getElementById('declarationArchive');
  const list = document.getElementById('declarationArchiveList');
  if (!section || !list) return;
  const entries = loadDeclarations();
  const keys = Object.keys(entries).sort((a, b) => {
    const ea = entries[a];
    const eb = entries[b];
    return (eb.year * 100 + eb.month) - (ea.year * 100 + ea.month) || String(eb.updatedAt).localeCompare(String(ea.updatedAt));
  });

  section.classList.toggle('d-none', keys.length === 0);
  document.querySelector('.app-grid')?.classList.toggle('has-archive', keys.length > 0);
  list.innerHTML = keys.map(key => renderDeclarationEntry(key, entries[key], entries)).join('');
  list.querySelectorAll('details').forEach(details => {
    details.addEventListener('toggle', () => {
      if (details.open) openDeclarationKeys.add(details.dataset.key);
      else openDeclarationKeys.delete(details.dataset.key);
    });
  });
}

function renderDeclarationEntry(key, entry, entries) {
  const lastSend = entry.sends[entry.sends.length - 1] || null;
  // Pokazujemy to, co wysłano; bez wysyłki bieżący stan
  const shown = lastSend || entry;
  const pay = getPaymentBreakdown({ month: entry.month, year: entry.year }, shown.total, entry.child.name, entries);
  const own = getEntryAbsences(entry);
  const absent = new Set(Array.isArray(entry.absences) ? entry.absences : []);
  const deductionMonth = DECLARATION_MONTHS[getDeductionPeriod(entry).month].toLowerCase();
  const now = new Date();
  const canCancel = !!lastSend && lastSend.days.some(day => !absent.has(day.date) && canStillCancel(entry, day, now));
  const status = declarationStatus(entry);
  const childLine = [entry.child.name, entry.child.cls && `klasa ${entry.child.cls}`].filter(Boolean).join(', ');
  const due = `10.${String(entry.month).padStart(2, '0')}.${entry.year}`;
  const changedAfterSend = lastSend && JSON.stringify(lastSend.days) !== JSON.stringify(entry.days);

  const sends = entry.sends.slice().reverse().map((send, i) => `
    <li>
      <span>${formatDateTime(send.at, true)} · ${escapeHtml(DECLARATION_SEND_LABELS[send.method] || send.method)}${send.to ? ` do ${escapeHtml(send.to)}` : ''} · ${formatMoney(send.total)}</span>
      ${send.html ? `<button type="button" class="btn btn-soft btn-sm" data-action="show" data-index="${entry.sends.length - 1 - i}">Pokaż</button>` : ''}
    </li>`).join('');

  const days = shown.days.map(day => {
    const names = [day.first && day.soup, day.second && day.main].filter(Boolean).map(escapeHtml).join(' · ');
    const weekday = getDayOfWeekPL(new Date(entry.year, entry.month - 1, parseInt(day.date, 10)).getDay(), true);
    const off = day.noLunch || (!day.first && !day.second);
    const isAbsent = !off && absent.has(day.date);
    const report = isAbsent ? findAbsenceReport(entry, day.date) : null;
    const absence = off ? '' : `
        <label class="archive-absence">
          <input type="checkbox" class="form-check-input" data-action="absence" data-date="${escapeHtml(day.date)}" ${isAbsent ? 'checked' : ''}>
          Nieobecność
        </label>`;
    return `
      <li class="${off ? 'is-off' : ''}${isAbsent ? ' is-absent' : ''}">
        <span class="archive-day-date">${escapeHtml(day.date)} <small>${weekday}</small></span>
        <span class="archive-day-choice">${describeDeclarationChoice(day)}${names ? `<small>${names}</small>` : ''}${report ? `<small class="archive-report">odwołano e-mailem ${formatDateTime(report.at, true)}</small>` : ''}</span>${absence}
      </li>`;
  }).join('');

  return `
    <details class="archive-item" data-key="${escapeHtml(key)}" ${openDeclarationKeys.has(key) ? 'open' : ''}>
      <summary>
        <span class="archive-head">
          <strong>${DECLARATION_MONTHS[entry.month]} ${entry.year}</strong>
          ${childLine ? `<small>${escapeHtml(childLine)}</small>` : ''}
        </span>
        <span class="archive-total">${formatMoney(pay.toPay)}</span>
        <span class="archive-status ${status.cls}">${status.text}</span>
        ${entry.paidAt ? '<span class="archive-status is-paid">Zapłacona</span>' : ''}
      </summary>
      <div class="archive-body">
        <div class="archive-pay">
          <div>
            <span class="archive-label">Do zapłaty</span>
            <strong>${formatMoney(pay.toPay)}</strong>
            ${pay.deduction ? `<small>${escapeHtml(describeDeduction(pay))}</small>` : ''}
            <small>${entry.paidAt ? `zapłacono ${formatDateTime(entry.paidAt)}` : `wpłata do ${due} w sekretariacie`}</small>
          </div>
          <label class="archive-paid">
            <input type="checkbox" class="form-check-input" data-action="paid" ${entry.paidAt ? 'checked' : ''}>
            Zapłacone
          </label>
        </div>
        <p class="archive-note">${describeCounts(shown.counts, entry.prices)}.</p>
        ${changedAfterSend ? `<p class="archive-note archive-warn">Po ostatnim wysłaniu wybór obiadów zmienił się (teraz ${formatMoney(entry.total)}). Poniżej jest wersja wysłana.</p>` : ''}

        <h4 class="archive-subtitle">${entry.sends.length ? 'Wysłano' : 'Jeszcze nie wysłano'}</h4>
        ${sends ? `<ul class="archive-sends">${sends}</ul>` : '<p class="archive-note">Deklaracja jest przygotowana, ale nie została wysłana ani pobrana.</p>'}

        <h4 class="archive-subtitle">Wybrane obiady</h4>
        ${shown.days.some(isOrderedDay) ? `<p class="archive-note archive-absence-note">${own.days.length
          ? `Zgłoszone nieobecności: ${formatDaysCount(own.days.length)}, ${formatMoney(own.amount)}. Szkoła odliczy tę kwotę przy wpłacie za ${deductionMonth}.`
          : `Zaznacz „Nieobecność” przy dniach, w które zgłoszono nieobecność dziecka (e-mailem, najpóźniej do 8:00 w dniu obiadu), albo użyj przycisku „Odwołaj obiady”. Szkoła odliczy te obiady przy wpłacie za ${deductionMonth}.`}</p>` : ''}
        <ul class="archive-days">${days}</ul>

        <div class="archive-actions">
          ${canCancel ? '<button type="button" class="btn btn-primary btn-sm" data-action="cancel">Odwołaj obiady</button>' : ''}
          ${entry.menu ? '<button type="button" class="btn btn-soft btn-sm" data-action="open">Otwórz ten miesiąc w tabeli</button>' : ''}
          ${!entry.paidAt && getReminderPlan({ month: entry.month, year: entry.year }, pay).length ? '<button type="button" class="btn btn-soft btn-sm" data-action="remind">Przypomnij w kalendarzu</button>' : ''}
          <button type="button" class="btn btn-link-muted btn-sm" data-action="delete">Usuń z tej przeglądarki</button>
        </div>
      </div>
    </details>`;
}

function setDeclarationPaid(key, paid) {
  if (paid) countUsage('oplacone');
  const entries = loadDeclarations();
  if (!entries[key]) return;
  entries[key].paidAt = paid ? new Date().toISOString() : null;
  entries[key].updatedAt = new Date().toISOString();
  storeDeclarations(entries);
  renderDeclarationArchive();
}

// Zgłoszone nieobecności (zasady z deklaracji): rodzic zaznacza w „Moich deklaracjach”
// albo w ściągawce dni, w które zgłosił szkole nieobecność dziecka. Szkoła odlicza
// cenę tych obiadów przy wpłacie w następnym miesiącu (za czerwiec we wrześniu).
// Zaznaczone dni są w pozycji miesiąca (entry.absences), tylko w tej przeglądarce.

const MONTHS_LOCATIVE = ['', 'styczniu', 'lutym', 'marcu', 'kwietniu', 'maju', 'czerwcu',
  'lipcu', 'sierpniu', 'wrześniu', 'październiku', 'listopadzie', 'grudniu'];

// Dni z wersji wysłanej do szkoły (bez wysyłki bieżący stan)
function getEntryDays(entry) {
  const last = entry.sends && entry.sends[entry.sends.length - 1];
  return (last && Array.isArray(last.days) ? last.days : entry.days) || [];
}

function isOrderedDay(day) {
  return !!day && !day.noLunch && !!(day.first || day.second);
}

// Cena obiadu z danego dnia: zestaw, sama zupa albo samo drugie danie
function getDayPrice(day, prices) {
  if (!isOrderedDay(day)) return 0;
  const p = prices || {};
  return Number(day.first && day.second ? p.combo : day.first ? p.first : p.second) || 0;
}

function getEntryAbsences(entry) {
  const marked = new Set(Array.isArray(entry.absences) ? entry.absences : []);
  const days = getEntryDays(entry).filter(day => isOrderedDay(day) && marked.has(day.date));
  const amount = days.reduce((sum, day) => sum + getDayPrice(day, entry.prices), 0);
  return { days, amount: Math.round(amount * 100) / 100 };
}

// Przy wpłacie za który miesiąc szkoła odliczy nieobecności (w lipcu i sierpniu obiadów nie ma)
function getDeductionPeriod(period) {
  const month = period.month === 12 ? 1 : period.month + 1;
  const year = period.month === 12 ? period.year + 1 : period.year;
  return { month: month === 7 || month === 8 ? 9 : month, year };
}

// Z którego miesiąca nieobecności odlicza się przy wpłacie za dany miesiąc
function getAbsencePeriod(period) {
  if (period.month === 9) return { month: 6, year: period.year };
  return period.month === 1 ? { month: 12, year: period.year - 1 } : { month: period.month - 1, year: period.year };
}

// Deklaracja tego samego dziecka z poprzedniego miesiąca. Gdy w jednej z nich nie ma
// imienia, wystarczy, że w tamtym miesiącu jest tylko jedna deklaracja.
function findAbsenceEntry(period, childName, entries) {
  const prev = getAbsencePeriod(period);
  const exact = entries[getDeclarationKey(prev, childName || '')];
  if (exact) return exact;
  const prefix = `${prev.year}-${pad2(prev.month)}|`;
  const keys = Object.keys(entries).filter(key => key.startsWith(prefix));
  if (keys.length !== 1) return null;
  const other = entries[keys[0]];
  return !childName || !(other.child && other.child.name) ? other : null;
}

// Kwota do wpłaty: deklaracja minus zgłoszone nieobecności z poprzedniego miesiąca
function getPaymentBreakdown(period, declared, childName, entries = loadDeclarations()) {
  const source = period ? findAbsenceEntry(period, childName, entries) : null;
  const absences = source ? getEntryAbsences(source) : { days: [], amount: 0 };
  const total = Number(declared) || 0;
  return {
    declared: total,
    deduction: absences.amount,
    days: absences.days.length,
    fromMonth: source ? source.month : null,
    toPay: Math.max(0, Math.round((total - absences.amount) * 100) / 100),
    left: Math.max(0, Math.round((absences.amount - total) * 100) / 100)
  };
}

// "410,00 zł z deklaracji minus 70,50 zł za zgłoszone nieobecności w grudniu (3 dni)"
function describeDeduction(pay) {
  const text = `${formatMoney(pay.declared)} z deklaracji minus ${formatMoney(pay.deduction)} ` +
    `za zgłoszone nieobecności w ${MONTHS_LOCATIVE[pay.fromMonth]} (${formatDaysCount(pay.days)})`;
  return pay.left
    ? `${text}. Nieobecności są warte o ${formatMoney(pay.left)} więcej niż ta wpłata, zapytaj w sekretariacie, jak je rozliczą`
    : text;
}

function setDeclarationAbsence(key, date, absent) {
  const entries = loadDeclarations();
  const entry = entries[key];
  if (!entry || !date) return;
  const marked = new Set(Array.isArray(entry.absences) ? entry.absences : []);
  if (absent) marked.add(date);
  else marked.delete(date);
  entry.absences = [...marked].sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
  entry.updatedAt = new Date().toISOString();
  if (absent) countUsage('nieobecnosc');
  storeDeclarations(entries);
  renderDeclarationArchive();
  renderCheatSheet();
  updatePaymentDeduction();
}

// Podsumowanie: kwota do wpłaty po odliczeniu nieobecności z poprzedniego miesiąca
function updatePaymentDeduction() {
  const box = document.getElementById('paymentDeduction');
  if (!box) return;
  const period = getMenuPeriod();
  const declared = parseFloat(document.getElementById('totalCostAllMeals')?.textContent) || 0;
  const pay = period ? getPaymentBreakdown(period, declared, getDeclarationChild().name) : null;
  const show = !!(pay && pay.deduction);
  box.classList.toggle('d-none', !show);
  box.innerHTML = show
    ? `<span class="pay-deduction-label">Do wpłaty w sekretariacie</span><strong>${formatMoney(pay.toPay)}</strong><small>${escapeHtml(describeDeduction(pay))}</small>`
    : '';
}

function deleteArchivedDeclaration(key) {
  const entries = loadDeclarations();
  const entry = entries[key];
  if (!entry) return;
  const label = `${DECLARATION_MONTHS[entry.month].toLowerCase()} ${entry.year}${entry.child.name ? ` (${entry.child.name})` : ''}`;
  if (!confirm(`Usunąć zapisaną deklarację na ${label} z tej przeglądarki?`)) return;
  delete entries[key];
  openDeclarationKeys.delete(key);
  noteEntryDeleted(key);
  storeDeclarations(entries);
  renderDeclarationArchive();
  // Ściągawka i kwota po odliczeniu też biorą dane z Moich deklaracji
  renderCheatSheet();
  updatePaymentDeduction();
}

// Wczytuje zapisany jadłospis miesiąca z wyborami i cenami z deklaracji
function openArchivedMonth(key) {
  countUsage('moje_deklaracje');
  const entry = loadDeclarations()[key];
  if (!entry || !entry.menu) return;
  parseMenu(entry.menu);
  const selections = {};
  entry.days.forEach(day => {
    if (!day.noLunch) selections[day.date] = { first: day.first, second: day.second };
  });
  applySelections(selections);
  saveSelections();
  [['firstCoursePrice', entry.prices.first], ['secondCoursePrice', entry.prices.second], ['comboPrice', entry.prices.combo]].forEach(([id, value]) => {
    const input = document.getElementById(id);
    if (input) {
      input.value = Number(value).toFixed(2);
      input.dispatchEvent(new Event('input'));
    }
  });
  document.querySelector('.area-menu')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  showSimpleToast(`Otwarto ${DECLARATION_MONTHS[entry.month].toLowerCase()} ${entry.year}`, 'success');
}

// Podgląd wysłanej deklaracji (tylko do odczytu, z możliwością skopiowania)
function showArchivedDeclaration(key, index) {
  countUsage('moje_deklaracje');
  const send = loadDeclarations()[key]?.sends[index];
  if (!send || !send.html) return;
  document.getElementById('archiveViewer')?.remove();
  const viewer = document.createElement('div');
  viewer.id = 'archiveViewer';
  viewer.className = 'archive-viewer';
  viewer.innerHTML = `
    <div class="archive-viewer-box" role="dialog" aria-modal="true" aria-label="Wysłana deklaracja">
      <div class="archive-viewer-head">
        <strong>Deklaracja z ${formatDateTime(send.at, true)}</strong>
        <div class="archive-viewer-buttons">
          <button type="button" class="btn btn-soft btn-sm" data-action="copy">Kopiuj</button>
          <button type="button" class="btn btn-primary btn-sm" data-action="close">Zamknij</button>
        </div>
      </div>
      <iframe sandbox title="Treść deklaracji"></iframe>
    </div>`;
  viewer.querySelector('iframe').srcdoc = send.html;
  viewer.addEventListener('click', event => {
    const action = event.target.dataset.action;
    if (action === 'close' || event.target === viewer) viewer.remove();
    if (action === 'copy') {
      copyDeclarationLetter(letterFromDocument(send.html), ok => showSimpleToast(ok ? 'Deklaracja skopiowana' : 'Nie udało się skopiować', ok ? 'success' : 'error'));
    }
  });
  document.body.appendChild(viewer);
}

// ============================================
// CZĘŚĆ 17: UDOGODNIENIA
// ============================================
// Deklaracja aktualna razem z zaznaczeniami, szybki wybór dni tygodnia,
// opis dań z danego dnia (także na telefonie), wspólne okno dialogowe
// i kopia danych z tej przeglądarki do pliku.

let declarationMonthShown = null;   // miesiąc, dla którego wygenerowano tabelę deklaracji
let declarationRefreshTimer = null;
let dayInfoRow = null;              // wiersz dnia pokazany w oknie z opisem dań
const WEEKDAY_PLURALS = { 1: 'poniedziałki', 2: 'wtorki', 3: 'środy', 4: 'czwartki', 5: 'piątki' };
const WEEKDAY_FULL = ['Niedziela', 'Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota'];
const BACKUP_APP_ID = 'obiady-deklaracja';

// -------------------------------------------------------
// Deklaracja zawsze zgodna z tym, co zaznaczono
// -------------------------------------------------------
// Po wygenerowaniu tabeli każda zmiana zaznaczeń albo cen odświeża ją
// (z opóźnieniem, żeby "Wszystkie zupy" nie przeliczało tabeli 20 razy).
// Przed wysłaniem, kopiowaniem i PDF czekające odświeżenie robimy od razu.

function scheduleDeclarationRefresh() {
  if (!declarationMonthShown) return;
  clearTimeout(declarationRefreshTimer);
  declarationRefreshTimer = setTimeout(refreshDeclarationNow, 250);
}

function refreshDeclarationNow() {
  clearTimeout(declarationRefreshTimer);
  declarationRefreshTimer = null;
  if (declarationMonthShown && declarationMonthShown === getMonthYear()) generateDeclaration();
}

function flushDeclarationRefresh() {
  if (declarationRefreshTimer) refreshDeclarationNow();
}

// Inny miesiąc w tabeli: deklaracja poprzedniego znika, żeby nie wysłać jej przez pomyłkę
function resetDeclarationIfOtherMonth() {
  if (!declarationMonthShown || declarationMonthShown === getMonthYear()) return;
  clearTimeout(declarationRefreshTimer);
  declarationRefreshTimer = null;
  declarationMonthShown = null;
  document.getElementById('declarationTableContainer').innerHTML = '';
  ['declarationActions', 'emailFormSection', 'pdfFormSection', 'declarationLiveNote'].forEach(id => {
    document.getElementById(id)?.classList.add('d-none');
  });
}

// Wywoływane po zbudowaniu tabeli jadłospisu (renderMenuCalendar)
function afterMenuRendered() {
  resetDeclarationIfOtherMonth();
  scheduleDeclarationRefresh();
  const period = getMenuPeriod();
  const badge = document.getElementById('menuMonthBadge');
  if (badge && period) {
    badge.textContent = `${DECLARATION_MONTHS[period.month]} ${period.year}`;
    badge.classList.remove('d-none');
  }
  document.getElementById('menuHint')?.classList.remove('d-none');
  closeAppDialog('dayInfo');
  updateWeekdayChips();
}

// -------------------------------------------------------
// Dni tygodnia jednym kliknięciem (np. w piątki bez obiadu)
// -------------------------------------------------------

// Pola wyboru dań z danego dnia tygodnia (tylko tam, gdzie danie jest w jadłospisie)
function weekdayBoxes(weekday) {
  const boxes = [];
  document.querySelectorAll('#menuTable tbody tr.has-info').forEach(row => {
    if (Number(row.dataset.wd) !== weekday) return;
    row.querySelectorAll('.dish-checkbox').forEach(box => {
      if (box.parentElement.previousElementSibling?.textContent.trim()) boxes.push(box);
    });
  });
  return boxes;
}

function updateWeekdayChips() {
  const bar = document.getElementById('weekdayBar');
  if (!bar) return;
  let anyDays = false;
  bar.querySelectorAll('.weekday-chip').forEach(chip => {
    const boxes = weekdayBoxes(Number(chip.dataset.wd));
    const checked = boxes.filter(box => box.checked).length;
    chip.disabled = boxes.length === 0;
    chip.classList.toggle('is-all', boxes.length > 0 && checked === boxes.length);
    chip.classList.toggle('is-none', boxes.length > 0 && checked === 0);
    chip.classList.toggle('is-partial', checked > 0 && checked < boxes.length);
    chip.setAttribute('aria-pressed', checked > 0 ? 'true' : 'false');
    if (boxes.length) anyDays = true;
  });
  bar.classList.toggle('d-none', !anyDays);
}

// Gdy w te dni coś jest zaznaczone, odznaczamy wszystko; gdy nic, zaznaczamy wszystko
function toggleWeekday(weekday) {
  countUsage('dni_tygodnia');
  const boxes = weekdayBoxes(weekday);
  if (!boxes.length) return;
  const select = boxes.every(box => !box.checked);
  boxes.forEach(box => {
    if (box.checked === select) return;
    box.checked = select;
    box.dispatchEvent(new Event('change'));
  });
  updateWeekdayChips();
  showSimpleToast(`${select ? 'Zaznaczono' : 'Odznaczono'} obiady we wszystkie ${WEEKDAY_PLURALS[weekday]}`, 'success');
}

// -------------------------------------------------------
// Wspólne okno dialogowe
// -------------------------------------------------------
// Przyciski z data-action trafiają do onAction; "close", tło i Escape zamykają.
// onAction zwraca true, gdy okno ma zostać otwarte (np. zmiana wyboru w oknie dnia).

function openAppDialog(id, html, onAction, options = {}) {
  let dialog = document.getElementById(id);
  if (!dialog) {
    dialog = document.createElement('div');
    dialog.id = id;
    dialog.className = 'app-dialog' + (options.sheet ? ' is-sheet' : '');
    dialog.innerHTML = '<div class="app-dialog-box" role="dialog" aria-modal="true"></div>';
    dialog.addEventListener('click', event => {
      const button = event.target.closest('[data-action]');
      if (event.target === dialog || button?.dataset.action === 'close') {
        closeAppDialog(id);
        return;
      }
      if (button && dialog._onAction) {
        const keepOpen = dialog._onAction(button.dataset.action);
        if (keepOpen !== true) closeAppDialog(id);
      }
    });
    document.body.appendChild(dialog);
  }
  dialog._onAction = onAction;
  dialog._onClose = options.onClose || null;
  const box = dialog.querySelector('.app-dialog-box');
  const hadFocus = dialog.contains(document.activeElement);
  box.innerHTML = html;
  box.setAttribute('aria-label', options.label || '');
  if (!hadFocus) box.querySelector('button')?.focus({ preventScroll: true });
  return dialog;
}

function closeAppDialog(id) {
  const dialog = document.getElementById(id);
  if (!dialog) return;
  dialog.remove();
  if (dialog._onClose) dialog._onClose();
}

// -------------------------------------------------------
// Opis dań z danego dnia (kliknięcie daty w tabeli)
// -------------------------------------------------------

function openDayInfo(row) {
  if (!row || !row.classList.contains('has-info')) return;
  countUsage('dzien_szczegoly');
  dayInfoRow = row;
  renderDayInfo();
  const dishes = [row.cells[3], row.cells[5]]
    .filter(cell => cell.textContent.trim())
    .map(cell => ({ name: cell.textContent.trim(), kind: cell.classList.contains('cell-first-dish') ? 'zupa' : 'drugie' }));
  fetchDishDescriptions(dishes);
}

function dayInfoDishHtml(row, index) {
  const cell = row.cells[index === 0 ? 3 : 5];
  const box = row.querySelectorAll('.dish-checkbox')[index];
  const name = cell.textContent.trim();
  if (!name || !box) return '';
  const info = dishDescriptions.get(name);
  let description;
  if (!info) {
    description = '<p class="day-info-note">Wczytuję opis dania</p>';
  } else if (info.text) {
    description = `<p>${escapeHtml(info.text)}</p>` +
      (DISH_SOURCE_LABELS[info.source] ? `<small class="day-info-note">${DISH_SOURCE_LABELS[info.source]}</small>` : '');
  } else {
    description = '<p class="day-info-note">Brak opisu tego dania</p>';
  }
  const extras = dishExtraLines(cell).map(text => `<small>${text}</small>`).join('');
  return `
    <section class="day-info-dish ${index === 0 ? 'is-soup' : 'is-main'}">
      <span class="day-info-kind">${index === 0 ? 'Zupa' : 'Drugie danie'}</span>
      <strong>${escapeHtml(name)}</strong>
      ${description}
      ${extras}
      <button type="button" class="day-info-toggle ${box.checked ? 'is-on' : ''}" data-action="toggle-${index}" aria-pressed="${box.checked}">
        ${box.checked ? 'Zamówione' : 'Nie zamawiam'}
      </button>
    </section>`;
}

function renderDayInfo() {
  const row = dayInfoRow;
  if (!row || !row.isConnected) return;
  const html = `
    <div class="app-dialog-head">
      <h3 class="app-dialog-title">${WEEKDAY_FULL[Number(row.dataset.wd)] || ''}, ${escapeHtml(row.cells[1].textContent.trim())}</h3>
      <button type="button" class="btn btn-primary btn-sm" data-action="close">Zamknij</button>
    </div>
    ${dayInfoDishHtml(row, 0)}
    ${dayInfoDishHtml(row, 1)}`;
  openAppDialog('dayInfo', html, action => {
    const index = action === 'toggle-0' ? 0 : action === 'toggle-1' ? 1 : -1;
    const box = index >= 0 ? row.querySelectorAll('.dish-checkbox')[index] : null;
    if (box) {
      box.checked = !box.checked;
      box.dispatchEvent(new Event('change'));
      renderDayInfo();
    }
    return true;
  }, { sheet: true, label: 'Opis dań z wybranego dnia', onClose: () => { dayInfoRow = null; } });
}

function refreshDayInfo() {
  if (dayInfoRow && document.getElementById('dayInfo')) renderDayInfo();
}

// -------------------------------------------------------
// Kopia danych z tej przeglądarki (plik na telefonie lub komputerze)
// -------------------------------------------------------
// Dane są tylko w localStorage, więc giną przy czyszczeniu przeglądarki
// albo zmianie telefonu. Kopia to zwykły plik JSON, który zostaje u rodzica;
// wczytanie dopisuje brakujące dane i niczego nie kasuje.

function isBackupKey(key) {
  return key === DECLARATIONS_KEY || key.startsWith(STORAGE_KEYS.selectionsPrefix) ||
    key === FOOD_PREFS_KEY || key.startsWith(FOOD_APPLIED_PREFIX) ||
    [STORAGE_KEYS.childName, STORAGE_KEYS.childClass, STORAGE_KEYS.healthNotes, STORAGE_KEYS.signature].includes(key);
}

function exportLocalData() {
  countUsage('kopia_zapis');
  const data = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (isBackupKey(key)) data[key] = localStorage.getItem(key);
  }
  const declarations = Object.keys(loadDeclarations()).length;
  const months = Object.keys(data).filter(key => key.startsWith(STORAGE_KEYS.selectionsPrefix)).length;
  if (!declarations && !months) {
    showSimpleToast('Na tym urządzeniu nie ma jeszcze zapisanych wyborów ani deklaracji', 'info');
    return;
  }
  const now = new Date();
  const stamp = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  const file = JSON.stringify({ app: BACKUP_APP_ID, version: 1, exportedAt: now.toISOString(), data });
  downloadBlob(new Blob([file], { type: 'application/json' }), `obiady-kopia-${stamp}.json`);
  showSimpleToast(`Zapisano kopię: ${describeBackup(declarations, months)}`, 'success');
}

function describeBackup(declarations, months) {
  return `${declarations} ${polishPlural(declarations, 'deklaracja', 'deklaracje', 'deklaracji')}, ` +
    `${months} ${polishPlural(months, 'miesiąc', 'miesiące', 'miesięcy')} z wyborami`;
}

// Pozycja "Moje deklaracje" z pliku: tylko poprawne dane (liczby jako liczby)
function cleanImportedDeclaration(entry) {
  if (!entry || typeof entry !== 'object' || !Array.isArray(entry.sends) || !Array.isArray(entry.days)) return null;
  const month = Number(entry.month);
  const year = Number(entry.year);
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2000 || year > 2100) return null;
  const numbers = obj => Object.fromEntries(Object.entries(obj && typeof obj === 'object' ? obj : {}).map(([k, v]) => [k, Number(v) || 0]));
  return Object.assign({}, entry, {
    month,
    year,
    child: entry.child && typeof entry.child === 'object' ? entry.child : { name: '', cls: '', health: 'brak' },
    prices: numbers(entry.prices),
    counts: numbers(entry.counts),
    total: Number(entry.total) || 0,
    absences: Array.isArray(entry.absences)
      ? entry.absences.filter(date => typeof date === 'string' && /^\d{1,2}\.\d{1,2}\.?$/.test(date)).slice(0, 31)
      : [],
    absenceReports: Array.isArray(entry.absenceReports)
      ? entry.absenceReports.filter(report => report && typeof report.at === 'string' && Array.isArray(report.dates))
        .map(report => ({
          at: report.at.slice(0, 40),
          method: String(report.method || '').slice(0, 20),
          to: String(report.to || '').slice(0, 120),
          dates: report.dates.filter(date => typeof date === 'string' && /^\d{1,2}\.\d{1,2}\.?$/.test(date)).slice(0, 31)
        })).slice(-40)
      : [],
    sends: entry.sends.filter(send => send && typeof send === 'object' && Array.isArray(send.days))
      .map(send => Object.assign({}, send, { total: Number(send.total) || 0, counts: numbers(send.counts) }))
  });
}

async function importLocalData(file) {
  countUsage('kopia_wczytanie');
  let backup = null;
  try {
    backup = JSON.parse(await file.text());
  } catch (error) {
    backup = null;
  }
  if (!backup || backup.app !== BACKUP_APP_ID || !backup.data || typeof backup.data !== 'object') {
    showSimpleToast('To nie jest plik z kopią danych z tej strony', 'error');
    return;
  }

  let declarations = 0;
  let months = 0;
  Object.entries(backup.data).forEach(([key, value]) => {
    if (typeof value !== 'string' || !isBackupKey(key)) return;
    if (key === DECLARATIONS_KEY) {
      let imported = {};
      try {
        imported = JSON.parse(value).entries || {};
      } catch (error) {
        imported = {};
      }
      const entries = loadDeclarations();
      Object.entries(imported).forEach(([entryKey, raw]) => {
        const entry = cleanImportedDeclaration(raw);
        if (!entry) return;
        // Ta sama deklaracja na obu urządzeniach: zostaje nowsza
        if (!entries[entryKey] || String(entry.updatedAt) > String(entries[entryKey].updatedAt)) {
          entries[entryKey] = entry;
          declarations++;
        }
      });
      storeDeclarations(entries);
    } else if (key === FOOD_PREFS_KEY) {
      // Lista "nie je" z obu urządzeń razem
      let imported = null;
      try {
        imported = JSON.parse(value);
      } catch (error) {
        imported = null;
      }
      if (imported && typeof imported === 'object') {
        const prefs = loadFoodPrefs();
        (Array.isArray(imported.rules) ? imported.rules : []).forEach(id => {
          if (FOOD_RULES.some(rule => rule.id === id) && !prefs.rules.includes(id)) prefs.rules.push(id);
        });
        (Array.isArray(imported.words) ? imported.words : []).forEach(word => {
          if (typeof word !== 'string' || !word.trim()) return;
          if (!prefs.words.some(existing => foodWordStem(existing) === foodWordStem(word))) prefs.words.push(word.trim().slice(0, 40));
        });
        saveFoodPrefs({ rules: prefs.rules, words: prefs.words.slice(0, 30) });
      }
    } else if (key.startsWith(STORAGE_KEYS.selectionsPrefix)) {
      // Wybory zrobione już na tym urządzeniu mają pierwszeństwo
      if (localStorage.getItem(key) === null) {
        localStorage.setItem(key, value);
        months++;
      }
    } else if (!localStorage.getItem(key) || (key === STORAGE_KEYS.healthNotes && localStorage.getItem(key) === 'brak')) {
      localStorage.setItem(key, value);
    }
  });

  loadSavedData();
  renderDeclarationArchive();
  const monthYear = getMonthYear();
  if (monthYear) {
    applySelections(loadSelections(monthYear));
    reconcileFoodRules(false);
  }
  showSimpleToast(declarations || months
    ? `Wczytano z kopii: ${describeBackup(declarations, months)}`
    : 'Wszystko z tej kopii jest już na tym urządzeniu', 'success');
}

function initComfortFeatures() {
  // Zmiany zaznaczeń (także wywołane z kodu, bez bąbelkowania) łapiemy w fazie przechwytywania
  document.getElementById('menuTable')?.addEventListener('change', event => {
    if (!event.target.classList || !event.target.classList.contains('dish-checkbox')) return;
    scheduleDeclarationRefresh();
    updateWeekdayChips();
  }, true);
  ['firstCoursePrice', 'secondCoursePrice', 'comboPrice'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', scheduleDeclarationRefresh);
  });
  document.getElementById('weekdayBar')?.addEventListener('click', event => {
    const chip = event.target.closest('.weekday-chip');
    if (chip && !chip.disabled) toggleWeekday(Number(chip.dataset.wd));
  });
  document.getElementById('exportDataBtn')?.addEventListener('click', exportLocalData);
  const importInput = document.getElementById('importDataInput');
  importInput?.addEventListener('change', () => {
    const file = importInput.files[0];
    if (file) importLocalData(file).finally(() => { importInput.value = ''; });
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') document.querySelectorAll('.app-dialog').forEach(dialog => closeAppDialog(dialog.id));
  });
}

// ============================================
// CZĘŚĆ 18: CZEGO DZIECKO NIE JE
// ============================================
// Rodzic raz zaznacza, czego dziecko nie je (np. kurczak, ryby, grzyby), albo wpisuje
// własne słowo. Dania rozpoznajemy po nazwie, także pośrednio: filet z piersi, udko,
// nuggetsy i kotlet pożarski to kurczak, schab i szynka to wieprzowina, pierogi ruskie
// mają twaróg. Liczą się też numery alergenów z jadłospisu (np. 3 = jaja).
// Pewne dopasowania odznaczamy, prawdopodobne tylko oznaczamy "sprawdź".
// W nowym miesiącu reguły działają same. Gdy rodzic już coś w miesiącu zmieniał,
// nie ruszamy jego wyborów, tylko proponujemy odznaczenie jednym kliknięciem.
// Wyłączenie reguły zaznacza z powrotem dania, które ta reguła odznaczyła.

const FOOD_PREFS_KEY = 'meal_food_exclusions';
const FOOD_APPLIED_PREFIX = 'meal_food_applied_'; // + MIESIAC_ROK: które reguły odznaczyły które dania
const ALLERGEN_NAMES = {
  1: 'gluten', 2: 'skorupiaki', 3: 'jaja', 4: 'ryby', 5: 'orzeszki ziemne', 6: 'soja', 7: 'mleko',
  8: 'orzechy', 9: 'seler', 10: 'gorczyca', 11: 'sezam', 12: 'siarczyny', 13: 'łubin', 14: 'mięczaki'
};
const PLANT_BASED_RE = /\bwegansk|\bwegetarian|\bwege\b|caly obiad roslinny/;
// Mięso bez nazwy zwierzęcia (klopsy, mielone, gołąbki) i słowa, które mówią, co to za mięso
const UNNAMED_MEAT_RE = /\bmielon|\bklops|\bpulpe|\bfrykadel|\bgolab|\bpierog\w* z mies|\bbolognese|\bbolonsk|\blasagn|\bburger|\bgulasz|\bzur(ek|ku|kiem)\b/;
const NAMED_FOOD_RE = /drob|indy|kurcz|ryb|warzyw|soj|soczewic|ciecierz|wege|kalafior|wolow|wieprz|schab|szynk|\bwp\./;

// p: wzorzec na tekście bez polskich znaków, why: wyjaśnienie dla rodzica,
// maybe: tylko prawdopodobne (oznaczamy, nie odznaczamy), unless: wyklucza dopasowanie.
// core: liczy się tylko samo danie, bez dodatków (surówka z kapusty nie odznacza kotleta).
const FOOD_RULES = [
  { id: 'kurczak', label: 'Kurczak', group: 'meat', meat: true,
    aliases: ['kurczak', 'kurczaki', 'kurczęta', 'kurczę', 'pierś', 'drób', 'drobiowe'],
    note: 'Kurczak to też filet z piersi, udko, nuggetsy, popsy, kotlet pożarski i dania drobiowe.',
    patterns: [
      { p: /\bkurcz/, why: 'kurczak' },
      { p: /\bpiers/, unless: /indy|kacz/, why: 'filet z piersi (kurczak)' },
      { p: /\budk|\budzi?ec|\bpodud|\bskrzyd/, unless: /indy|kacz/, why: 'udko lub skrzydełka (kurczak)' },
      { p: /\bnug+ets|\bpops|\bstrips/, unless: /ryb|ser|warzyw/, why: 'nuggetsy, popsy lub stripsy (z kurczaka)' },
      { p: /\bpozarsk/, why: 'kotlet pożarski (z kurczaka)' },
      { p: /\bde ?vol|\bdevol/, why: 'de volaille (kurczak)' },
      { p: /\bdrob\b|\bdrobi/, unless: /wywar|rosol/, why: 'drób (zwykle kurczak)' },
      { p: /\bgyros|\bkebab|\bszoarm|\bshoarm/, unless: /wieprz|wolow|indy|soj|warzyw/, maybe: true, why: 'gyros lub kebab (zwykle z kurczaka)' },
      { p: /\bfilecik/, unless: /ryb|dorsz|mintaj|mirun|morszczuk|losos|indy/, maybe: true, keepMaybe: true, why: 'fileciki (kurczak albo ryba)' }
    ] },
  { id: 'indyk', label: 'Indyk', group: 'meat', meat: true,
    aliases: ['indyk', 'indyka', 'indyczka'],
    patterns: [
      { p: /\bindy[kc]/, why: 'indyk' },
      { p: /\bdrob\b|\bdrobi/, unless: /wywar|rosol/, maybe: true, why: 'drób (może być indyk)', whyMeat: 'drób' }
    ] },
  { id: 'wieprzowina', label: 'Wieprzowina', group: 'meat', meat: true,
    aliases: ['wieprzowina', 'wieprzowe', 'świnina', 'schab', 'szynka', 'kiełbasa', 'boczek'],
    note: 'Wieprzowina to też schab, szynka, kiełbasa i boczek. Kotlet mielony, klopsy i gołąbki bez podanego mięsa oznaczamy do sprawdzenia.',
    patterns: [
      { p: /\bwieprz|\bwp\./, why: 'wieprzowina' },
      { p: /\bschab|\bpo parysku/, why: 'schab (wieprzowina)' },
      { p: /\bszynk|\bbocz(ek|ku|kiem)\b|\bkielbas|\bparow(ek|k)|\bkabanos|\bkarkow|\bzeber|\blopatk|\bgolon|\bslonin|\bsmalec|\bsalami|\bpancet/, why: 'wędlina lub wieprzowina' },
      { p: /\bbigos|\bpo bretonsku/, why: 'z kiełbasą lub boczkiem' },
      { p: UNNAMED_MEAT_RE, unless: NAMED_FOOD_RE, maybe: true, why: 'mięso bez nazwy (często wieprzowina)', whyMeat: 'mięso mielone, klopsy lub gołąbki' }
    ] },
  { id: 'wolowina', label: 'Wołowina', group: 'meat', meat: true,
    aliases: ['wołowina', 'wołowe', 'cielęcina'],
    patterns: [
      { p: /\bwolow|\bbefsztyk|\brostbef|\bstek\b|\bcielec/, why: 'wołowina lub cielęcina' },
      { p: /\bstrogonow|\bstrogonof/, maybe: true, why: 'strogonow (zwykle wołowina)', whyMeat: 'strogonow' },
      { p: UNNAMED_MEAT_RE, unless: NAMED_FOOD_RE, maybe: true, why: 'mięso bez nazwy (bywa wołowina)', whyMeat: 'mięso mielone, klopsy lub gołąbki' }
    ] },
  { id: 'mieso', label: 'Każde mięso', short: 'mięso', group: 'meat', meat: true,
    aliases: ['mięso', 'mięsne', 'wegetarianin', 'wegetariańskie', 'wege', 'bez mięsa'],
    note: 'Każde mięso to dania z mięsem i drobiem. Ryby i zupy na mięsie wybierz osobno.',
    patterns: [] }, // uzupełniane niżej z reguł kurczaka, indyka, wieprzowiny i wołowiny
  { id: 'wywar', label: 'Zupy na mięsie', short: 'wywar mięsny', group: 'meat', soupOnly: true,
    aliases: ['rosół', 'wywar', 'zupy na mięsie', 'wywar mięsny'],
    note: 'Zupy na mięsie to rosół i zupy na wywarze mięsnym lub drobiowym. Zupy bez podanego wywaru oznaczamy do sprawdzenia.',
    patterns: [
      { p: /\brosol/, unless: /rosol\w* warzywn|wywar\w* warzywn/, why: 'rosół' },
      { p: /\bwywar\w* (miesn|drob|wolow|wieprz|z kurcz|z indy|z kosc)|\bna miesie|\bna kosciach/, why: 'wywar mięsny' },
      { p: /\bz (kurczak|indyk|miesem|kielbas|boczk|zeberk|szynk)/, why: 'mięso w zupie' },
      { p: /\bkrupnik|\bkapusniak|\bgroch|\bzur(ek|ku)?\b|\bfasol|\bbarszcz ukrainsk|\bgulaszow|\bflaki|\bjarzynow|\bogorkow|\bpomidorow|\bkalafiorow|\bbrokulow|\bkoperkow|\bporow|\bwielowarzywn|\bburaczkow|\bszczawiow|\bminestrone|\bryzow/, unless: /wywar\w* warzywn|na wodzie|wege|roslinn/, maybe: true, why: 'nie podano, na jakim wywarze' }
    ] },
  { id: 'ryby', label: 'Ryby', group: 'other', allergens: [4],
    aliases: ['ryba', 'ryby', 'rybka'],
    note: 'Ryby to też paluszki rybne, dorsz, mintaj, morszczuk, łosoś i ryba po grecku.',
    patterns: [
      { p: /\bryb|\bdorsz|\bmintaj|\bmirun|\bmorszczuk|\blosos|\btunczyk|\bpstrag|\bmakrel|\bsledz|\bsola\b|\btilapi|\bpanga|\bkarmazyn|\bhalibut|\bfish|\bkrewet|\bsurimi|\bsardyn|\bszprot|\bpo grecku/, why: 'ryba' },
      { p: /\bfilecik/, unless: /kurcz|drob|indy/, maybe: true, why: 'fileciki (ryba albo kurczak)' }
    ] },
  { id: 'jajka', label: 'Jajka', group: 'other', allergens: [3],
    aliases: ['jajka', 'jajko', 'jaja', 'jajek', 'jajecznica'],
    note: 'Jajka to też kotlet jajeczny, schab po parysku i zupa z jajkiem. Jajko w cieście lub panierce pokazuje numer alergenu 3 w jadłospisie (oznaczamy wtedy obiad do sprawdzenia).',
    patterns: [
      { p: /\bjaj|\bomlet|\bfrittat|\bszakszuk/, why: 'jajko' },
      { p: /\bpo parysku/, why: 'w cieście z jajkiem (po parysku)' }
    ] },
  { id: 'grzyby', label: 'Grzyby', group: 'other', core: true,
    aliases: ['grzyby', 'grzyb', 'pieczarki', 'pieczarka'],
    patterns: [
      { p: /\bgrzyb|\bpieczar|\bborowik|\bpodgrzyb|\bboczniak|\bkurk(i|ami|ach)\b|\bkurek\b|\bshiitake|\bmaslak/, why: 'grzyby' },
      { p: /\blesn(y|ym|e|ymi)\b|\bstrogonow|\bstrogonof/, maybe: true, why: 'zwykle z grzybami' }
    ] },
  { id: 'nabial', label: 'Mleko i nabiał', short: 'nabiał', group: 'other', allergens: [7],
    aliases: ['mleko', 'nabiał', 'laktoza', 'mleczne'],
    note: 'Nabiał to ser, twaróg (też pierogi ruskie i leniwe), jogurt, śmietana, masło i mleko. Mleko w cieście czy puree pokazuje numer alergenu 7 w jadłospisie.',
    patterns: [
      { p: /\bser\b|\bsera\b|\bserem\b|\bserow|\bserek|\bserk|\bsernik|\bmozz?arel|\bparmezan|\bfeta\b|\bgouda|\bcheddar|\bricott|\bmascarpon|\bpizz/, unless: /bez sera/, why: 'ser' },
      { p: /\btwar[oa]|\bruski|\bleniw/, why: 'twaróg' },
      { p: /\bjogurt|\bkefir|\bmaslank|\bmlek|\bmlecz|\bsmietan|\bzabiel|\bmasl(o|a|e|em|an|ow)|\bbeszamel|\bbudyn/, unless: /roslinn|sojow|kokos|owsian/, why: 'mleko, śmietana lub masło' }
    ] },
  { id: 'gluten', label: 'Gluten', group: 'other', allergens: [1],
    aliases: ['gluten', 'pszenica', 'mąka', 'bezglutenowe', 'celiakia'],
    note: 'Gluten jest w makaronie, pierogach, naleśnikach, panierce, kaszy jęczmiennej, bulgurze i kuskusie.',
    patterns: [
      { p: /\bmakaron|\bspaghetti|\bpenne|\bfusilli|\btagliatel|\blazank|\blasagn|\bklus|\bkopytk|\bgnocchi|\bpierog|\bnalesnik|\bracuch|\bpampuch|\bpizz|\btortill|\bburger|\bbulk|\bbulecz|\bchleb|\bgrzank|\bkruton|\bzacierk|\bw ciescie|\bciast|\bbiszkopt|\bherbatnik|\bwafl|\bkrupnik|\bjeczmien|\bbulgur|\bkuskus|\bmanna|\bpeczak|\bpaluszk|\bpszen|\bzytni/, unless: /bezglut|makaron\w* ryzow/, why: 'mąka, makaron lub kasza z glutenem' },
      { p: /\bpanier/, unless: /kukurydz|bezglut/, why: 'panierka' },
      { p: /\bpanier\w* kukurydz|\bkasz/, unless: /gryczan|jaglan|ryzow|jeczmien|bulgur|kuskus|manna|peczak|bezglut/, maybe: true, why: 'panierka lub kasza (rodzaj nie podany)' },
      { p: /\bpozarsk|\bmielon|\bklops|\bpulpe|\bnug+ets|\bstrips|\bpops/, unless: /bezglut/, maybe: true, why: 'zwykle z bułką tartą' }
    ] },
  { id: 'seler', label: 'Seler', group: 'other', allergens: [9],
    aliases: ['seler', 'selerowa'],
    note: 'Seler bywa w zupach i wywarach bez podania w nazwie, wtedy pokazuje go numer alergenu 9 w jadłospisie.',
    patterns: [
      { p: /\bseler/, why: 'seler' }
    ] },
  { id: 'orzechy', label: 'Orzechy', group: 'other', allergens: [5, 8],
    aliases: ['orzechy', 'orzeszki', 'migdały', 'orzech'],
    patterns: [
      { p: /\borzech|\borzesz|\bmigdal|\bnerkowc|\bpistacj|\bnutell|\bpralin|\bmarcepan|\bsatay/, why: 'orzechy' }
    ] },
  { id: 'soja', label: 'Soja', group: 'other', allergens: [6],
    aliases: ['soja', 'sojowe'],
    patterns: [
      { p: /\bsoj|\btofu|\bedamame/, why: 'soja' }
    ] }
];
const FOOD_GROUP_TITLES = { meat: 'Mięso', other: 'Inne i alergeny' };

// "Każde mięso" = wszystko z reguł mięsnych (prawdopodobne też, bo i tak to mięso)
(function buildMeatPatterns() {
  const meat = FOOD_RULES.find(rule => rule.id === 'mieso');
  meat.patterns = [
    { p: /\bmies(o|a|em|ne|ny|na|nym|nymi)?\b/, unless: /wywar|rosol|bez mies/, why: 'mięso' },
    { p: /\bkacz|\bkrolik|\bbaran|\bjagni|\bwatrob|\bpodrob|\bzoladk|\bdziczyz/, why: 'mięso' },
    { p: /\bkotlet\b|\bkotlecik/, unless: /ryb|jajeczn|ziemniacz|warzyw|kalafior|ciecierz|soczewic|soj|ser|brokul|marchew|fasol|groch|szpinak|kasz|ryz/, maybe: true, why: 'kotlet (zwykle mięsny)' }
  ];
  FOOD_RULES.filter(rule => ['kurczak', 'indyk', 'wieprzowina', 'wolowina'].includes(rule.id)).forEach(rule => {
    rule.patterns.forEach(pattern => {
      meat.patterns.push(Object.assign({}, pattern, { maybe: !!pattern.keepMaybe, why: pattern.whyMeat || pattern.why }));
    });
  });
})();

// Własne słowa rodzica: odmiana (brokuły, brokułowa, brokułami) i kilka oczywistych
// powiązań (kapusta to też kapuśniak, gołąbki i bigos)
const FOOD_WORD_GROUPS = [
  ['kapust', 'kapusn', 'golab', 'bigos'],
  ['burak', 'buracz', 'botwin', 'barszcz czerw'],
  ['ogor', 'mizeri'],
  ['pomidor', 'napoli', 'ketchup', 'keczup'],
  ['fasol', 'po bretonsku'],
  ['groch', 'grosz'],
  ['ciecierzyc', 'hummus', 'falafel'],
  ['marchew', 'marchw', 'karotk'],
  ['dyni'],
  ['papryk', 'leczo'],
  ['ziemniak', 'ziemniacz', 'pure', 'frytk', 'kopytk', 'pyz'],
  ['makaron', 'spaghetti', 'penne', 'fusilli', 'lazank', 'lasagn', 'tagliatel', 'klusk', 'klusecz'],
  ['kasz', 'krupnik', 'bulgur', 'kuskus', 'peczak'],
  ['ryz', 'risott'],
  ['jabl', 'szarlotk'],
  ['owoc', 'jagod', 'truskaw', 'malin', 'wisn', 'borowk', 'grusz', 'sliw', 'brzoskwin', 'banan', 'mandaryn']
];

let foodAnalysis = new Map(); // "dd.mm:1" (zupa) albo "dd.mm:2" (drugie) -> { row, slot, cell, box, hits }

// Bez polskich znaków i wielkich liter; gramatury w nawiasach usuwamy, inne nawiasy zostają
function foldFoodText(text) {
  return String(text || '').toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\([^)]*\d[^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Danie i dodatki osobno: "Kotlet z kurczaka, ziemniaki | surówka"
function foodSegments(text) {
  return foldFoodText(text).split(/\s*[,|;]\s*/).filter(Boolean);
}

// Rdzeń słowa: brokuły -> brokul, rodzynki -> rodzyn, koperek -> koper
function foodWordStem(word) {
  let stem = foldFoodText(word).replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
  if (stem.includes(' ')) return stem;
  const endings = ['ami', 'ach', 'owi', 'ego', 'emu', 'ymi', 'ow', 'om', 'em', 'ie', 'a', 'e', 'i', 'o', 'u', 'y'];
  const ending = endings.find(end => stem.endsWith(end) && stem.length - end.length >= 3);
  if (ending) {
    stem = stem.slice(0, -ending.length);
    if (stem.length >= 6 && stem.endsWith('k')) stem = stem.slice(0, -1);
  } else if (stem.length >= 6 && stem.endsWith('ek')) {
    stem = stem.slice(0, -2);
  }
  return stem;
}

// Wpisane słowo, które jest gotową opcją (np. "kurczaka", "pieczarki", "mięsa")
function findFoodPreset(word) {
  const words = foodWordStem(word).split(' ');
  for (const stem of words) {
    if (stem.length < 3) continue;
    const rule = FOOD_RULES.find(candidate => [candidate.label, ...(candidate.aliases || [])].some(alias => {
      const aliasStem = foodWordStem(alias);
      if (aliasStem.includes(' ')) return false;
      return aliasStem === stem || (stem.length >= 4 && aliasStem.length >= 4 && (aliasStem.startsWith(stem) || stem.startsWith(aliasStem)));
    }));
    if (rule) return rule;
  }
  return null;
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function customFoodRule(word) {
  const label = word.trim().toLowerCase();
  const stem = foodWordStem(word);
  const group = stem.includes(' ') ? null : FOOD_WORD_GROUPS.find(entries => entries.some(entry => entry.startsWith(stem) || stem.startsWith(entry)));
  const stems = [...new Set([stem, ...(group || [])])];
  return {
    id: 'w:' + stem,
    label,
    custom: true,
    core: true,
    patterns: stems.map(part => ({ p: new RegExp('\\b' + escapeRegExp(part)), why: label }))
  };
}

function foodRuleShort(rule) {
  return rule.short || rule.label.toLowerCase();
}

function loadFoodPrefs() {
  try {
    const data = JSON.parse(localStorage.getItem(FOOD_PREFS_KEY) || '{}') || {};
    return {
      rules: Array.isArray(data.rules) ? data.rules.filter(id => FOOD_RULES.some(rule => rule.id === id)) : [],
      words: Array.isArray(data.words) ? data.words.filter(word => typeof word === 'string' && word.trim()).slice(0, 30) : []
    };
  } catch (e) {
    return { rules: [], words: [] };
  }
}

function saveFoodPrefs(prefs) {
  try {
    localStorage.setItem(FOOD_PREFS_KEY, JSON.stringify({ rules: prefs.rules, words: prefs.words }));
  } catch (e) {
    console.warn('Nie udało się zapisać listy „nie je”:', e);
  }
}

function getActiveFoodRules(prefs = loadFoodPrefs()) {
  const rules = FOOD_RULES.filter(rule => prefs.rules.includes(rule.id));
  const seen = new Set();
  prefs.words.forEach(word => {
    const rule = customFoodRule(word);
    if (rule.patterns.length && !seen.has(rule.id)) {
      seen.add(rule.id);
      rules.push(rule);
    }
  });
  return rules;
}

function parseAllergenCodes(text) {
  return [...new Set((String(text || '').match(/\d{1,2}/g) || []).map(Number).filter(code => code >= 1 && code <= 14))];
}

function describeAllergens(text) {
  const codes = parseAllergenCodes(text);
  return codes.length ? codes.map(code => `${code} (${ALLERGEN_NAMES[code]})`).join(', ') : String(text || '');
}

// Trafienia reguł w jednym daniu: [{ rule, level: 'tak' | 'moze', why }]
function matchDish(rules, slot, text, extrasText) {
  // Zupa to jedno danie ("Zupa jarzynowa, wywar warzywny"), drugie danie ma dodatki po przecinku
  const segments = slot === 1 ? [foldFoodText(text)].filter(Boolean) : foodSegments(text);
  const extras = foodSegments(extrasText);
  const plantBased = PLANT_BASED_RE.test(segments.join(' '));
  const hits = [];
  rules.forEach(rule => {
    if (rule.soupOnly && slot !== 1) return;
    if (rule.meat && plantBased) return;
    // W zupie liczy się całość; w drugim daniu reguły "core" patrzą tylko na samo danie
    const pools = [{ texts: slot === 1 || !rule.core ? segments : segments.slice(0, 1), extra: false }];
    if (!rule.core && !rule.soupOnly && extras.length) pools.push({ texts: extras, extra: true });
    let best = null;
    pools.forEach(pool => pool.texts.forEach(segment => rule.patterns.forEach(pattern => {
      if (!pattern.p.test(segment) || (pattern.unless && pattern.unless.test(segment))) return;
      const level = pattern.maybe || pool.extra ? 'moze' : 'tak';
      if (!best || (best.level === 'moze' && level === 'tak')) {
        best = { rule, level, why: pool.extra ? `w dodatkach: ${pattern.why}` : pattern.why };
      }
    })));
    if (best) hits.push(best);
  });
  return hits;
}

function analyzeFoodMenu(rules) {
  const result = new Map();
  if (!rules.length) return result;
  document.querySelectorAll('#menuTable tbody tr.has-info').forEach(row => {
    const date = row.cells[1].textContent.trim();
    const boxes = row.querySelectorAll('.dish-checkbox');
    const mainCell = row.cells[5];
    const codes = parseAllergenCodes(mainCell.dataset.alergeny);
    const extrasText = [mainCell.dataset.dodatki, mainCell.dataset.deser].filter(Boolean).join(', ');
    const dishes = [1, 2].map(slot => {
      const cell = row.cells[slot === 1 ? 3 : 5];
      const text = cell.textContent.trim();
      const box = boxes[slot - 1];
      if (!text || !box) return null;
      return { key: `${date}:${slot}`, row, slot, cell, box, hits: matchDish(rules, slot, text, slot === 2 ? extrasText : '') };
    });
    // Numer alergenu podany dla całego obiadu: jeśli nazwa żadnego dania go nie
    // tłumaczy, oba dania oznaczamy do sprawdzenia
    rules.forEach(rule => {
      const found = (rule.allergens || []).filter(code => codes.includes(code));
      if (!found.length) return;
      if (dishes.some(dish => dish && dish.hits.some(hit => hit.rule === rule && hit.level === 'tak'))) return;
      const why = `alergen ${found.map(code => `${code} (${ALLERGEN_NAMES[code]})`).join(', ')} w obiedzie tego dnia`;
      dishes.forEach(dish => {
        if (dish && !dish.hits.some(hit => hit.rule === rule)) dish.hits.push({ rule, level: 'moze', why });
      });
    });
    dishes.forEach(dish => { if (dish) result.set(dish.key, dish); });
  });
  return result;
}

function foodRecordKey() {
  const monthYear = getMonthYear();
  return monthYear ? FOOD_APPLIED_PREFIX + monthYear.replace(/\s+/g, '_') : null;
}

function loadFoodRecord(key) {
  try {
    const data = JSON.parse(localStorage.getItem(key) || 'null');
    return data && data.rules && typeof data.rules === 'object' ? data : { rules: {} };
  } catch (e) {
    return { rules: {} };
  }
}

function setDishChecked(dish, checked) {
  if (dish.box.checked === checked) return;
  dish.box.checked = checked;
  dish.box.dispatchEvent(new Event('change'));
}

// Rozpoznaje dania w tabeli i uzgadnia zaznaczenia z listą "nie je".
// applyNew: reguły jeszcze nieużyte w tym miesiącu odznaczają pasujące dania.
function reconcileFoodRules(applyNew) {
  const rules = getActiveFoodRules();
  foodAnalysis = analyzeFoodMenu(rules);
  const result = { unchecked: 0, rechecked: 0, names: new Set() };
  const key = foodRecordKey();
  if (key && document.querySelector('#menuTable tbody tr.has-info')) {
    const record = loadFoodRecord(key);
    const activeIds = new Set(rules.map(rule => rule.id));
    let changed = false;
    Object.keys(record.rules).forEach(id => {
      if (activeIds.has(id)) return;
      (Array.isArray(record.rules[id]) ? record.rules[id] : []).forEach(dishKey => {
        const dish = foodAnalysis.get(dishKey) || findDishByKey(dishKey);
        if (dish && !dish.box.checked && !(dish.hits || []).some(hit => hit.level === 'tak')) {
          setDishChecked(dish, true);
          result.rechecked++;
        }
      });
      delete record.rules[id];
      changed = true;
    });
    if (applyNew) {
      rules.forEach(rule => {
        if (record.rules[rule.id]) return;
        const keys = [];
        foodAnalysis.forEach((dish, dishKey) => {
          if (!dish.box.checked || !dish.hits.some(hit => hit.rule.id === rule.id && hit.level === 'tak')) return;
          setDishChecked(dish, false);
          keys.push(dishKey);
          result.unchecked++;
          result.names.add(foodRuleShort(rule));
        });
        record.rules[rule.id] = keys;
        changed = true;
      });
    }
    if (changed) {
      try {
        localStorage.setItem(key, JSON.stringify(record));
      } catch (e) {
        console.warn('Nie udało się zapisać odznaczeń z listy „nie je”:', e);
      }
    }
  }
  renderFoodMarks();
  renderFoodBar();
  return result;
}

// Danie bez trafień (np. po wyłączeniu ostatniej reguły nie ma go w foodAnalysis)
function findDishByKey(dishKey) {
  const [date, slot] = dishKey.split(':');
  const row = [...document.querySelectorAll('#menuTable tbody tr.has-info')].find(tr => tr.cells[1].textContent.trim() === date);
  const box = row ? row.querySelectorAll('.dish-checkbox')[Number(slot) - 1] : null;
  return box ? { box, hits: [] } : null;
}

function describeFoodChange(result) {
  const parts = [];
  if (result.unchecked) {
    parts.push(`Odznaczono ${result.unchecked} ${polishPlural(result.unchecked, 'danie', 'dania', 'dań')}, których dziecko nie je (${[...result.names].join(', ')})`);
  }
  if (result.rechecked) {
    parts.push(`Zaznaczono z powrotem ${result.rechecked} ${polishPlural(result.rechecked, 'danie', 'dania', 'dań')}`);
  }
  return parts.join('. ');
}

function renderFoodMarks() {
  document.querySelectorAll('#menuTable td.dish-name[data-food]').forEach(cell => {
    delete cell.dataset.food;
    delete cell.dataset.foodLabel;
  });
  foodAnalysis.forEach(dish => {
    if (!dish.hits.length) return;
    const sure = dish.hits.filter(hit => hit.level === 'tak');
    const shown = sure.length ? sure : dish.hits;
    dish.cell.dataset.food = sure.length ? 'tak' : 'moze';
    dish.cell.dataset.foodLabel = (sure.length ? 'nie je: ' : 'sprawdź: ') + [...new Set(shown.map(hit => foodRuleShort(hit.rule)))].join(', ');
  });
  refreshDishTooltips();
}

function foodHitsForCell(cell) {
  const row = cell.closest('tr');
  if (!row || !row.cells[1]) return [];
  const slot = cell.classList.contains('cell-first-dish') ? 1 : 2;
  const dish = foodAnalysis.get(`${row.cells[1].textContent.trim()}:${slot}`);
  return dish && dish.cell === cell ? dish.hits : [];
}

// Liczby do paska nad tabelą i do okna "Czego dziecko nie je?"
function countFoodDishes() {
  const key = foodRecordKey();
  const record = key ? loadFoodRecord(key) : { rules: {} };
  const counts = { off: 0, check: 0, pending: 0 };
  foodAnalysis.forEach(dish => {
    const sure = dish.hits.filter(hit => hit.level === 'tak');
    if (sure.length && !dish.box.checked) counts.off++;
    if (!sure.length && dish.hits.length && dish.box.checked) counts.check++;
    if (dish.box.checked && sure.some(hit => !record.rules[hit.rule.id])) counts.pending++;
  });
  return counts;
}

function describeFoodCounts(counts) {
  const parts = [];
  if (counts.off) parts.push(`Odznaczone: ${counts.off} ${polishPlural(counts.off, 'danie', 'dania', 'dań')}.`);
  if (counts.check) parts.push(`Do sprawdzenia: ${counts.check} (oznaczone „sprawdź”).`);
  if (counts.pending) parts.push(`Jeszcze zaznaczone: ${counts.pending} ${polishPlural(counts.pending, 'danie', 'dania', 'dań')}.`);
  if (!parts.length) parts.push('W tym jadłospisie nie ma takich dań.');
  return parts.join(' ');
}

function renderFoodBar() {
  const bar = document.getElementById('foodBar');
  const button = document.getElementById('foodPrefsBtn');
  const note = document.getElementById('foodNote');
  if (!bar || !button || !note) return;
  bar.classList.toggle('d-none', !document.querySelector('#menuTable tbody tr.has-info'));
  const rules = getActiveFoodRules();
  if (!rules.length) {
    button.textContent = 'Czego dziecko nie je?';
    button.classList.remove('is-set');
    note.classList.add('d-none');
    note.textContent = '';
    return;
  }
  button.textContent = `Nie je: ${rules.map(foodRuleShort).join(', ')}`;
  button.classList.add('is-set');
  const counts = countFoodDishes();
  note.innerHTML = escapeHtml(describeFoodCounts(counts)) + (counts.pending
    ? ` <button type="button" class="btn btn-soft btn-sm" data-food-action="apply">Odznacz ${counts.pending === 1 ? 'je' : 'je wszystkie'}</button>`
    : '');
  note.classList.remove('d-none');
}

function applyPendingFoodRules() {
  const result = reconcileFoodRules(true);
  if (result.unchecked) showSimpleToast(describeFoodChange(result), 'success');
}

function updateFoodPrefs(prefs, note) {
  countUsage('nie_je_zmiana');
  saveFoodPrefs(prefs);
  const result = reconcileFoodRules(true);
  const message = [note, describeFoodChange(result)].filter(Boolean).join('. ');
  if (document.getElementById('foodPrefs')) openFoodPrefsDialog(message);
  else if (message) showSimpleToast(message, 'success');
}

function addFoodWords(text) {
  const prefs = loadFoodPrefs();
  const turnedOn = [];
  String(text || '').split(/[,;\n]+/).map(word => word.trim().replace(/\s+/g, ' ').slice(0, 40)).forEach(word => {
    if (foodWordStem(word).replace(/ /g, '').length < 3) return;
    const preset = findFoodPreset(word);
    if (preset) {
      if (!prefs.rules.includes(preset.id)) prefs.rules.push(preset.id);
      turnedOn.push(preset.label);
    } else if (!prefs.words.some(existing => foodWordStem(existing) === foodWordStem(word)) && prefs.words.length < 30) {
      prefs.words.push(word);
    }
  });
  updateFoodPrefs(prefs, turnedOn.length ? `Włączono gotową opcję: ${turnedOn.join(', ')}` : '');
}

function openFoodPrefsDialog(message) {
  countUsage('nie_je_okno');
  const prefs = loadFoodPrefs();
  const chips = group => FOOD_RULES.filter(rule => rule.group === group).map(rule => {
    const on = prefs.rules.includes(rule.id);
    return `<button type="button" class="food-chip ${on ? 'is-on' : ''}" data-action="rule:${rule.id}" aria-pressed="${on}">${escapeHtml(rule.label)}</button>`;
  }).join('');
  const words = prefs.words.map((word, index) =>
    `<button type="button" class="food-chip is-on is-word" data-action="word:${index}" aria-label="Usuń: ${escapeHtml(word)}">${escapeHtml(word)} <span aria-hidden="true">✕</span></button>`
  ).join('');
  const notes = FOOD_RULES.filter(rule => rule.note && prefs.rules.includes(rule.id)).map(rule => `<li>${escapeHtml(rule.note)}</li>`).join('');
  const hasMenu = !!document.querySelector('#menuTable tbody tr.has-info');
  const summary = hasMenu && (prefs.rules.length || prefs.words.length) ? describeFoodCounts(countFoodDishes()) : '';
  const html = `
    <div class="app-dialog-head">
      <h3 class="app-dialog-title">Czego dziecko nie je?</h3>
      <button type="button" class="btn btn-primary btn-sm" data-action="close">Gotowe</button>
    </div>
    <p class="food-intro">Takie dania odznaczymy w każdym nowym jadłospisie. Rozpoznajemy je po nazwie, np. filet z piersi i nuggetsy to kurczak, a pierogi ruskie mają twaróg.</p>
    ${Object.entries(FOOD_GROUP_TITLES).map(([group, title]) => `
      <h4 class="food-group-title">${title}</h4>
      <div class="food-chips">${chips(group)}</div>`).join('')}
    <h4 class="food-group-title">Coś jeszcze?</h4>
    <form class="food-word-form" novalidate>
      <input type="text" class="form-control" id="foodWordInput" maxlength="80" placeholder="np. brokuły, cebula, rodzynki" autocomplete="off" aria-label="Czego jeszcze dziecko nie je">
      <button type="submit" class="btn btn-soft">Dodaj</button>
    </form>
    ${words ? `<div class="food-chips">${words}</div>` : ''}
    ${message ? `<p class="food-message" role="status">${escapeHtml(message)}</p>` : ''}
    ${summary ? `<p class="food-summary"><strong>W tym jadłospisie:</strong> ${escapeHtml(summary)}</p>` : ''}
    ${notes ? `<ul class="food-notes">${notes}</ul>` : ''}
    <p class="food-disclaimer">To pomoc, a nie gwarancja: rozpoznajemy dania po nazwach i numerach alergenów z jadłospisu. Przy alergii zawsze sprawdź jadłospis i zapytaj w szkole.</p>`;
  const inputHadFocus = document.activeElement && document.activeElement.id === 'foodWordInput';
  const dialog = openAppDialog('foodPrefs', html, action => {
    const current = loadFoodPrefs();
    if (action.startsWith('rule:')) {
      const id = action.slice(5);
      current.rules = current.rules.includes(id) ? current.rules.filter(ruleId => ruleId !== id) : [...current.rules, id];
    } else if (action.startsWith('word:')) {
      current.words.splice(Number(action.slice(5)), 1);
    } else {
      return false;
    }
    updateFoodPrefs(current);
    return true;
  }, { sheet: true, label: 'Czego dziecko nie je' });
  const input = dialog.querySelector('#foodWordInput');
  dialog.querySelector('.food-word-form').addEventListener('submit', event => {
    event.preventDefault();
    const value = input.value;
    input.value = '';
    addFoodWords(value);
  });
  if (inputHadFocus) document.getElementById('foodWordInput')?.focus();
}

function initFoodPrefs() {
  document.getElementById('foodPrefsBtn')?.addEventListener('click', () => openFoodPrefsDialog());
  document.getElementById('foodNote')?.addEventListener('click', event => {
    if (event.target.closest('[data-food-action="apply"]')) applyPendingFoodRules();
  });
  // Liczby na pasku zmieniają się razem z zaznaczeniami
  document.getElementById('menuTable')?.addEventListener('change', event => {
    if (event.target.classList && event.target.classList.contains('dish-checkbox') && foodAnalysis.size) renderFoodBar();
  }, true);
}

// ============================================
// CZĘŚĆ 19: PRZYPOMNIENIA W KALENDARZU
// ============================================
// Terminy z deklaracji: wpłata gotówką w sekretariacie do 10. dnia miesiąca, deklaracja
// na kolejny miesiąc do ostatniego dnia miesiąca. Wydarzenie z przypomnieniem trafia
// do Kalendarza Google (link) albo do kalendarza w telefonie (plik z calendar.php).

const PAYMENT_DUE_DAY = 10;
const SCHOOL_EMAIL = 'agnieszkakupczyk@katolik.info.pl';

function pad2(number) {
  return String(number).padStart(2, '0');
}

function formatDayMonth(date) {
  return `${pad2(date.getDate())}.${pad2(date.getMonth() + 1)}`;
}

function appBaseUrl() {
  return location.origin + location.pathname.replace(/[^/]*$/, '');
}

function reminderStamp(date) {
  return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}${pad2(date.getHours())}${pad2(date.getMinutes())}`;
}

function dateStamp(date) {
  return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}`;
}

function formatReminderTime(date) {
  return `${WEEKDAY_FULL[date.getDay()].toLowerCase()} ${formatDayMonth(date)}, godz. ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

// Wpłata do 10. dnia miesiąca; sekretariat w weekend jest zamknięty, więc wtedy najpóźniej w piątek
function getPaymentDay(period) {
  const payDay = new Date(period.year, period.month - 1, PAYMENT_DUE_DAY);
  while (payDay.getDay() === 0 || payDay.getDay() === 6) payDay.setDate(payDay.getDate() - 1);
  return payDay;
}

// Wydarzenia dla deklaracji na dany miesiąc (tylko te, które są jeszcze przed nami).
// $pay: kwota albo wynik getPaymentBreakdown (kwota po odliczeniu nieobecności).
function getReminderPlan(period, pay, now = new Date()) {
  const plan = [];
  const monthName = DECLARATION_MONTHS[period.month].toLowerCase();
  const payment = pay && typeof pay === 'object' ? pay : { toPay: Number(pay) || 0, deduction: 0 };
  const total = payment.toPay;

  const due = new Date(period.year, period.month - 1, PAYMENT_DUE_DAY);
  const payDay = getPaymentDay(period);
  let payAt = new Date(payDay.getFullYear(), payDay.getMonth(), payDay.getDate() - 3, 19, 0);
  if (payAt <= now) payAt = new Date(payDay.getFullYear(), payDay.getMonth(), payDay.getDate(), 7, 0);
  if (Number(total) > 0 && payAt > now) {
    const moved = payDay.getDate() !== PAYMENT_DUE_DAY;
    plan.push({
      type: 'wplata',
      at: payAt,
      deadline: payDay,
      heading: `Wpłata ${formatMoney(total)} za ${monthName}`,
      title: `Obiady: wpłata ${formatMoney(total)} za ${monthName}`,
      when: `Termin: ${WEEKDAY_FULL[payDay.getDay()].toLowerCase()} ${formatDayMonth(payDay)}, gotówką w sekretariacie`,
      details: [
        `Obiady na ${monthName} ${period.year}: ${formatMoney(total)}, gotówką w sekretariacie szkoły.`,
        payment.deduction ? `${describeDeduction(payment)}.` : null,
        `Wpłaty są przyjmowane tylko do ${PAYMENT_DUE_DAY}. dnia miesiąca.` +
          (moved ? ` ${formatDayMonth(due)} wypada w weekend, więc najpóźniej w piątek ${formatDayMonth(payDay)}.` : ''),
        appBaseUrl()
      ].filter(Boolean).join('\n')
    });
  }

  // Deklaracja na kolejny miesiąc (bez lipca i sierpnia)
  const nextMonth = period.month === 12 ? 1 : period.month + 1;
  if (nextMonth !== 7 && nextMonth !== 8) {
    const deadline = new Date(period.year, period.month, 0);
    let at = new Date(deadline.getFullYear(), deadline.getMonth(), deadline.getDate() - 2, 18, 0);
    if (at <= now) at = new Date(deadline.getFullYear(), deadline.getMonth(), deadline.getDate(), 12, 0);
    if (at > now) {
      const nextName = DECLARATION_MONTHS[nextMonth].toLowerCase();
      plan.push({
        type: 'deklaracja',
        at,
        deadline,
        heading: `Deklaracja na ${nextName}`,
        title: `Obiady: deklaracja na ${nextName} (termin ${formatDayMonth(deadline)})`,
        when: `Termin: ${WEEKDAY_FULL[deadline.getDay()].toLowerCase()} ${formatDayMonth(deadline)}, e-mailem do szkoły`,
        details: [
          `Deklaracje na kolejny miesiąc składa się do ostatniego dnia miesiąca, e-mailem na adres ${SCHOOL_EMAIL}.`,
          `Jadłospis i gotowa deklaracja: ${appBaseUrl()}`
        ].join('\n')
      });
    }
  }
  return plan;
}

function googleCalendarUrl(event) {
  const format = date => `${dateStamp(date)}T${pad2(date.getHours())}${pad2(date.getMinutes())}00`;
  const end = new Date(event.at.getTime() + 15 * 60000);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${format(event.at)}/${format(end)}`,
    details: event.details,
    ctz: 'Europe/Warsaw'
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

function reminderIcsUrl(period, pay, plan) {
  const params = new URLSearchParams({ m: period.month, r: period.year });
  const payment = plan.find(event => event.type === 'wplata');
  const declaration = plan.find(event => event.type === 'deklaracja');
  if (payment) {
    params.set('kwota', Number(pay.toPay).toFixed(2));
    params.set('w', reminderStamp(payment.at));
    params.set('wt', dateStamp(payment.deadline));
    // Odliczenie za nieobecności: kwota, miesiąc i liczba dni (do opisu wydarzenia)
    if (pay.deduction) {
      params.set('odl', Number(pay.deduction).toFixed(2));
      params.set('odm', pay.fromMonth);
      params.set('odd', pay.days);
    }
  }
  if (declaration) {
    params.set('d', reminderStamp(declaration.at));
    params.set('dt', dateStamp(declaration.deadline));
  }
  return `calendar.php?${params}`;
}

function isAppleMobile() {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

function openReminderDialog(period, pay) {
  countUsage('przypomnienie_okno');
  const plan = getReminderPlan(period, pay);
  if (!plan.length) {
    showSimpleToast('Terminy tej deklaracji już minęły', 'info');
    return;
  }
  const apple = isAppleMobile();
  const items = plan.map(event => `
    <li class="reminder-item">
      <div>
        <strong>${escapeHtml(event.heading)}</strong>
        <small>${escapeHtml(event.when)}</small>
        <small>Przypomnienie: ${escapeHtml(formatReminderTime(event.at))}</small>
      </div>
      <a class="btn btn-soft btn-sm" href="${escapeHtml(googleCalendarUrl(event))}" target="_blank" rel="noopener" data-usage="przypomnienie_google">Kalendarz Google</a>
    </li>`).join('');
  const html = `
    <div class="app-dialog-head">
      <h3 class="app-dialog-title">Przypomnienia w kalendarzu</h3>
      <button type="button" class="btn btn-soft btn-sm" data-action="close">Zamknij</button>
    </div>
    <p class="reminder-intro">Terminy z deklaracji: wpłata do ${PAYMENT_DUE_DAY}. dnia miesiąca, deklaracja na kolejny miesiąc do końca miesiąca.</p>
    <ul class="reminder-list">${items}</ul>
    <div class="app-dialog-actions">
      <a class="btn btn-primary" id="reminderIcsLink" href="${escapeHtml(reminderIcsUrl(period, pay, plan))}" data-usage="przypomnienie_ics">${apple ? 'Dodaj do Kalendarza w iPhonie' : `Dodaj ${plan.length > 1 ? 'oba' : ''} do kalendarza (plik .ics)`}</a>
    </div>
    <p class="reminder-note">${apple
      ? 'iPhone pokaże wydarzenia i zapyta o dodanie ich do Kalendarza.'
      : 'Plik otworzy Outlook, Kalendarz Apple i większość kalendarzy. Na Androidzie najprościej użyć przycisku Kalendarz Google.'}</p>
    ${pay.deduction && plan.some(event => event.type === 'wplata')
      ? `<p class="reminder-note">Kwota wpłaty uwzględnia nieobecności z ${MONTHS_GENITIVE[pay.fromMonth]} zaznaczone do dziś (odliczenie ${formatMoney(pay.deduction)}).</p>`
      : ''}`;
  openAppDialog('reminders', html, () => false, { sheet: true, label: 'Przypomnienia w kalendarzu' });
}

function initReminders() {
  document.getElementById('reminderBtn')?.addEventListener('click', () => {
    flushDeclarationRefresh();
    const snapshot = buildDeclarationSnapshot();
    if (snapshot) openReminderDialog(snapshot.period, getPaymentBreakdown(snapshot.period, snapshot.total, snapshot.child.name));
  });
}

// ============================================
// CZĘŚĆ 20: STRONA JAK APLIKACJA NA TELEFONIE
// ============================================
// manifest.php i ikony pozwalają dodać stronę do ekranu telefonu. Trybu bez
// internetu (service worker) nie ma: ochrona hostingu przed botami odsyłała jego
// zapytaniom stronę ze sprawdzaniem przeglądarki zamiast danych. Na iPhonie
// aplikacja z ekranu początkowego ma osobną pamięć, więc przy pierwszym
// uruchomieniu bez danych proponujemy wczytanie kopii zapisanej w Safari.

const APP_FIRST_RUN_KEY = 'obiady_app_first_run_done';
let installPromptEvent = null;

function isStandaloneApp() {
  return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
}

function updateInstallButtons() {
  const visible = !isStandaloneApp() && (!!installPromptEvent || isAppleMobile());
  document.querySelectorAll('[data-install-app]').forEach(button => button.classList.toggle('d-none', !visible));
}

async function installApp() {
  countUsage('instalacja_klik');
  if (installPromptEvent) {
    const promptEvent = installPromptEvent;
    installPromptEvent = null;
    promptEvent.prompt();
    try {
      await promptEvent.userChoice;
    } catch (e) {
      // przeglądarka sama pokazuje wynik
    }
    updateInstallButtons();
    return;
  }
  const hasData = Object.keys(localStorage).some(key => isBackupKey(key));
  const html = `
    <div class="app-dialog-head">
      <h3 class="app-dialog-title">Dodaj do ekranu telefonu</h3>
      <button type="button" class="btn btn-soft btn-sm" data-action="close">Zamknij</button>
    </div>
    <ol class="install-steps">
      <li>Stuknij przycisk <strong>Udostępnij</strong> (kwadrat ze strzałką w górę).</li>
      <li>Wybierz <strong>Do ekranu początkowego</strong>.</li>
      <li>Stuknij <strong>Dodaj</strong>. Ikona Obiady pojawi się obok innych aplikacji.</li>
    </ol>
    ${hasData ? `<p class="install-note">Aplikacja z ekranu początkowego może nie widzieć danych zapisanych w Safari. Zapisz kopię danych teraz, a po otwarciu aplikacji wczytaj ją (przycisk na dole strony).</p>
    <div class="app-dialog-actions"><button type="button" class="btn btn-primary" data-action="export">Zapisz kopię danych</button></div>` : ''}`;
  openAppDialog('installApp', html, action => {
    if (action === 'export') exportLocalData();
    return true;
  }, { sheet: true, label: 'Dodaj stronę do ekranu telefonu' });
}

// Pierwsze uruchomienie z ekranu iPhone'a bez żadnych danych: propozycja wczytania kopii
function offerBackupInNewApp() {
  if (!isStandaloneApp() || !isAppleMobile()) return;
  try {
    if (localStorage.getItem(APP_FIRST_RUN_KEY)) return;
    localStorage.setItem(APP_FIRST_RUN_KEY, '1');
  } catch (e) {
    return;
  }
  if (Object.keys(localStorage).some(key => isBackupKey(key))) return;
  const html = `
    <h3 class="app-dialog-title">Witaj w aplikacji Obiady</h3>
    <p>Masz kopię danych zapisaną wcześniej w Safari? Wczytaj ją, a wróci lista „Moje deklaracje”, dane dziecka i zaznaczenia.</p>
    <div class="app-dialog-actions">
      <button type="button" class="btn btn-primary" data-action="import">Wczytaj kopię</button>
      <button type="button" class="btn btn-soft" data-action="close">Zaczynam od nowa</button>
    </div>`;
  openAppDialog('appFirstRun', html, action => {
    if (action === 'import') document.getElementById('importDataInput')?.click();
    return false;
  }, { label: 'Pierwsze uruchomienie aplikacji' });
}

function initInstallApp() {
  // Service worker z 06.11.2026 (tryb bez internetu) psuł zapytania na tym hostingu:
  // wyrejestrowujemy go u tych, którzy zdążyli go dostać
  if ('serviceWorker' in navigator && navigator.serviceWorker.getRegistrations) {
    navigator.serviceWorker.getRegistrations().then(registrations => {
      registrations.forEach(registration => registration.unregister());
    }).catch(() => {});
  }
  // Dane w przeglądarce mają nie znikać przy porządkach w pamięci telefonu
  if (navigator.storage && navigator.storage.persist && isStandaloneApp()) {
    navigator.storage.persist().catch(() => {});
  }
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPromptEvent = event;
    updateInstallButtons();
  });
  window.addEventListener('appinstalled', () => {
    countUsage('instalacja_gotowa');
    installPromptEvent = null;
    updateInstallButtons();
    showSimpleToast('Gotowe: Obiady są na ekranie telefonu', 'success');
  });
  document.querySelectorAll('[data-install-app]').forEach(button => button.addEventListener('click', installApp));
  updateInstallButtons();
  offerBackupInNewApp();
}

// ============================================
// CZĘŚĆ 21: ŚCIĄGAWKA NA TEN TYDZIEŃ
// ============================================
// Przy wejściu w trakcie miesiąca: co dziecko ma zamówione w tym tygodniu według
// ostatniej wysłanej deklaracji (Moje deklaracje), z nazwami dań. W weekend
// pokazujemy kolejny tydzień. Dane są tylko w tej przeglądarce.

const CHEAT_WEEKDAYS = ['Nd', 'Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'Sb'];
const MONTHS_GENITIVE = ['', 'stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca',
  'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];

function isoDay(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

// Pon–pt bieżącego tygodnia, a w sobotę i niedzielę następnego
function getCheatSheetWeek(now = new Date()) {
  const weekday = now.getDay();
  const weekend = weekday === 0 || weekday === 6;
  const shift = weekend ? (weekday === 6 ? 2 : 1) : 1 - weekday;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + shift);
  const days = Array.from({ length: 5 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
  return { days, next: weekend };
}

// "7–11 grudnia" albo "29 grudnia – 2 stycznia"
function formatCheatWeek(days) {
  const first = days[0];
  const last = days[days.length - 1];
  if (first.getMonth() === last.getMonth()) return `${first.getDate()}–${last.getDate()} ${MONTHS_GENITIVE[last.getMonth() + 1]}`;
  return `${first.getDate()} ${MONTHS_GENITIVE[first.getMonth() + 1]} – ${last.getDate()} ${MONTHS_GENITIVE[last.getMonth() + 1]}`;
}

// Dni z ostatniej wysyłki każdej deklaracji, osobno dla każdego dziecka
function getDeclaredDays() {
  const children = new Map();
  Object.entries(loadDeclarations()).forEach(([key, entry]) => {
    const send = entry.sends && entry.sends[entry.sends.length - 1];
    if (!send || !Array.isArray(send.days)) return;
    const name = (entry.child && entry.child.name) || '';
    if (!children.has(name)) children.set(name, { name, days: new Map() });
    const child = children.get(name);
    const absences = new Set(Array.isArray(entry.absences) ? entry.absences : []);
    send.days.forEach(day => {
      const [dd, mm] = String(day.date).split('.').map(Number);
      if (!dd || !mm) return;
      const absent = isOrderedDay(day) && absences.has(day.date);
      child.days.set(`${entry.year}-${pad2(mm)}-${pad2(dd)}`, {
        day, key, entry, sentAt: send.at, absent, report: absent ? findAbsenceReport(entry, day.date) : null
      });
    });
  });
  return [...children.values()];
}

function describeCheatDay(day) {
  if (day.noLunch) return { cls: 's-none', text: 'Dzień bez obiadu' };
  if (day.first && day.second) return { cls: 's-full', text: 'Zupa + drugie danie' };
  if (day.first) return { cls: 's-soup', text: 'Tylko zupa' };
  if (day.second) return { cls: 's-main', text: 'Tylko drugie danie' };
  return { cls: 's-nothing', text: 'Bez obiadu (nie zamówiono)' };
}

function renderCheatSheet(now = new Date()) {
  const box = document.getElementById('cheatSheet');
  if (!box) return;
  const { days, next } = getCheatSheetWeek(now);
  const today = isoDay(now);

  const cards = getDeclaredDays().map(child => {
    const rows = days.map(date => ({ date, found: child.days.get(isoDay(date)) }));
    const found = rows.filter(row => row.found);
    if (!found.length) return '';
    const latest = found.reduce((a, b) => (String(b.found.sentAt) > String(a.found.sentAt) ? b : a)).found;

    const items = rows.map(({ date, found: item }) => {
      const iso = isoDay(date);
      const classes = ['cheat-day', iso === today ? 'is-today' : '', iso < today ? 'is-past' : ''].filter(Boolean).join(' ');
      const label = `${CHEAT_WEEKDAYS[date.getDay()]} ${formatDayMonth(date)}`;
      if (!item) {
        return `<li class="${classes}"><div class="cheat-date"><strong>${label}</strong></div>
          <div class="cheat-body"><span class="cheat-status s-unknown">Brak w deklaracji</span></div></li>`;
      }
      const status = item.absent
        ? { cls: 's-absent', text: item.report ? `Odwołany e-mailem ${formatDateTime(item.report.at).slice(0, 5)}` : 'Nieobecność' }
        : describeCheatDay(item.day);
      const cancel = !item.absent && canStillCancel(item.entry, item.day, now)
        ? `<button type="button" class="btn btn-soft btn-sm" data-cheat-cancel="${escapeHtml(child.name)}" data-day="${iso}">Odwołaj obiad</button>`
        : '';
      const absence = isOrderedDay(item.day) ? `
          <div class="cheat-actions">${cancel}
          <label class="cheat-absence">
            <input type="checkbox" class="form-check-input" data-cheat-absence data-key="${escapeHtml(item.key)}" data-date="${escapeHtml(item.day.date)}" ${item.absent ? 'checked' : ''}>
            Zgłoszono nieobecność
          </label></div>` : '';
      const dishes = [];
      if (!item.day.noLunch && item.day.first && item.day.soup) dishes.push(`<li><b>Zupa:</b> ${escapeHtml(item.day.soup)}</li>`);
      if (!item.day.noLunch && item.day.second && item.day.main) dishes.push(`<li><b>Drugie:</b> ${escapeHtml(item.day.main)}</li>`);
      return `<li class="${classes}">
        <div class="cheat-date"><strong>${label}</strong>${iso === today ? '<span class="cheat-today">dziś</span>' : ''}</div>
        <div class="cheat-body"><span class="cheat-status ${status.cls}">${status.text}</span>${dishes.length ? `<ul class="cheat-dishes${item.absent ? ' is-absent' : ''}">${dishes.join('')}</ul>` : ''}${absence}</div>
      </li>`;
    }).join('');

    const who = child.name ? `${escapeHtml(child.name)} · ` : '';
    const canCancel = [...child.days.values()].some(item => !item.absent && canStillCancel(item.entry, item.day, now));
    return `<div class="cheat-card">
      <header class="cheat-head">
        <div>
          <p class="cheat-eyebrow">Ściągawka z deklaracji</p>
          <h2 class="cheat-title">${next ? 'Przyszły tydzień' : 'Ten tydzień'}: ${formatCheatWeek(days)}</h2>
          <p class="cheat-sub">${who}deklaracja wysłana ${formatDateTime(latest.sentAt)}</p>
        </div>
        <div class="cheat-head-actions">
          ${canCancel ? `<button type="button" class="btn btn-primary btn-sm" data-cheat-cancel="${escapeHtml(child.name)}">Odwołaj obiad</button>` : ''}
          <button type="button" class="btn btn-soft btn-sm" data-cheat-open="${escapeHtml(latest.key)}">Cały miesiąc</button>
        </div>
      </header>
      <ol class="cheat-days">${items}</ol>
    </div>`;
  }).filter(Boolean);

  box.innerHTML = cards.join('');
  box.classList.toggle('d-none', !cards.length);
  if (cards.length) countUsage('sciagawka');
}

// Wybory z ostatniej wysłanej deklaracji na dany miesiąc (gdy przeglądarka nie ma
// zapisanych zaznaczeń, np. po wyczyszczeniu danych). Najpierw deklaracja dziecka
// z formularza, potem ostatnio wysłana.
function getDeclaredSelections(period) {
  if (!period) return null;
  const prefix = `${period.year}-${pad2(period.month)}|`;
  const childKey = prefix + getDeclarationChild().name.toLowerCase().replace(/\s+/g, ' ');
  const candidates = Object.entries(loadDeclarations())
    .filter(([key, entry]) => key.startsWith(prefix) && entry.sends && entry.sends.length)
    .map(([key, entry]) => ({ key, send: entry.sends[entry.sends.length - 1] }))
    .filter(item => Array.isArray(item.send.days));
  if (!candidates.length) return null;
  const pick = candidates.find(item => item.key === childKey) ||
    candidates.sort((a, b) => String(b.send.at).localeCompare(String(a.send.at)))[0];
  const selections = {};
  pick.send.days.forEach(day => {
    if (!day.noLunch) selections[day.date] = { first: !!day.first, second: !!day.second };
  });
  return { selections, sentAt: pick.send.at };
}

function initCheatSheet() {
  const box = document.getElementById('cheatSheet');
  if (!box) return;
  box.addEventListener('click', event => {
    const cancel = event.target.closest('[data-cheat-cancel]');
    if (cancel) {
      openAbsenceDialog(cancel.dataset.cheatCancel, cancel.dataset.day || '');
      return;
    }
    const button = event.target.closest('[data-cheat-open]');
    if (!button) return;
    countUsage('sciagawka_miesiac');
    openArchivedMonth(button.dataset.cheatOpen);
  });
  box.addEventListener('change', event => {
    const input = event.target.closest('[data-cheat-absence]');
    if (input) setDeclarationAbsence(input.dataset.key, input.dataset.date, input.checked);
  });
  renderCheatSheet();
}

function initExtraFeatures() {
  initFoodPrefs();
  initReminders();
  initInstallApp();
  initCheatSheet();
  initAccount();
  initPrivacyLink();
}

// Link …/katolik/#prywatnosc (polityka prywatności na ekranie zgody Google) otwiera sekcję „Prywatność”
function initPrivacyLink() {
  const open = () => {
    if (location.hash !== '#prywatnosc') return;
    const note = document.getElementById('prywatnosc');
    if (!note) return;
    note.open = true;
    note.scrollIntoView({ block: 'start' });
  };
  open();
  window.addEventListener('hashchange', open);
}

// ============================================
// CZĘŚĆ 22: ODWOŁANIE OBIADU (NIEOBECNOŚĆ DZIECKA)
// ============================================
// Zasady z deklaracji: nieobecność zgłasza się e-mailem do szkoły, najpóźniej do 8:00
// w dniu obiadu (po 8:00 zgłoszenie nie jest uwzględniane), a szkoła odlicza zgłoszone
// obiady przy wpłacie w następnym miesiącu. Rodzic zaznacza dni z wysłanej deklaracji,
// strona wysyła gotowy e-mail z jego Gmaila (albo otwiera program pocztowy), zaznacza
// nieobecność i sama dolicza obiady do odliczenia (CZĘŚĆ 15).

const ABSENCE_DEADLINE_HOUR = 8;
const ABSENCE_DIALOG = 'absenceSend';
const ABSENCE_DAYS_SHOWN = 15;
const ABSENCE_MAX_REPORTS = 40;
const CHEAT_WEEKDAY_LABEL = ['Nd', 'Pn', 'Wt', 'Śr', 'Czw', 'Pt', 'Sb'];
let absenceSendRun = 0;

function normalizeChildName(name) {
  return String(name || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// Data obiadu z pozycji miesiąca ("18.12" w deklaracji na grudzień 2026)
function getDeclarationDayDate(entry, day) {
  const [dd, mm] = String(day && day.date).split('.').map(Number);
  if (!dd || !mm || !entry.year) return null;
  return new Date(entry.year, mm - 1, dd);
}

function getAbsenceDeadline(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), ABSENCE_DEADLINE_HOUR, 0);
}

function canStillCancel(entry, day, now = new Date()) {
  const date = isOrderedDay(day) ? getDeclarationDayDate(entry, day) : null;
  return !!date && now < getAbsenceDeadline(date);
}

// Ostatnie zgłoszenie e-mailem, w którym był ten dzień
function findAbsenceReport(entry, date) {
  const reports = Array.isArray(entry.absenceReports) ? entry.absenceReports : [];
  for (let i = reports.length - 1; i >= 0; i--) {
    if (Array.isArray(reports[i].dates) && reports[i].dates.includes(date)) return reports[i];
  }
  return null;
}

// Zamówione dni z wysłanych deklaracji dziecka, które jeszcze da się odwołać
function getUpcomingLunches(childName, now = new Date()) {
  const wanted = normalizeChildName(childName);
  const days = [];
  Object.entries(loadDeclarations()).forEach(([key, entry]) => {
    if (normalizeChildName(entry.child && entry.child.name) !== wanted) return;
    const send = entry.sends && entry.sends[entry.sends.length - 1];
    if (!send || !Array.isArray(send.days)) return;
    const absent = new Set(Array.isArray(entry.absences) ? entry.absences : []);
    send.days.forEach(day => {
      if (!canStillCancel(entry, day, now)) return;
      days.push({
        id: `${key}#${day.date}`,
        key,
        entry,
        day,
        date: getDeclarationDayDate(entry, day),
        absent: absent.has(day.date),
        report: findAbsenceReport(entry, day.date),
        price: getDayPrice(day, entry.prices)
      });
    });
  });
  return days.sort((a, b) => a.date - b.date);
}

function describeOrderedLunch(day) {
  if (day.first && day.second) return 'zupa i drugie danie';
  return day.first ? 'tylko zupa' : 'tylko drugie danie';
}

function formatLunchDay(date) {
  return `${WEEKDAY_FULL[date.getDay()].toLowerCase()} ${formatDayMonth(date)}.${date.getFullYear()}`;
}

// Gotowy e-mail do szkoły: kto, które dni, prośba o odliczenie
function buildAbsenceMail(child, items) {
  const who = [child.name, child.cls ? `klasa ${child.cls}` : ''].filter(Boolean).join(', ');
  const many = items.length > 1;
  return {
    to: SCHOOL_EMAIL,
    subject: `Nieobecność na obiedzie - ${child.name} - ${items.map(item => formatDayMonth(item.date)).join(', ')}`,
    body: `Dzień dobry,\n\nzgłaszam nieobecność dziecka na obiedzie: ${who}.\n\n` +
      `${many ? 'Dni' : 'Dzień'}:\n${items.map(item => `- ${formatLunchDay(item.date)} (${describeOrderedLunch(item.day)})`).join('\n')}\n\n` +
      `Proszę o odwołanie ${many ? 'obiadów i odliczenie ich' : 'obiadu i odliczenie go'} przy płatności w następnym miesiącu.\n\nPozdrawiam`
  };
}

// "23,50 zł przy wpłacie za styczeń" (dni z dwóch miesięcy: dwie kwoty)
function describeAbsenceDeduction(items) {
  const byMonth = new Map();
  items.forEach(item => {
    const name = DECLARATION_MONTHS[getDeductionPeriod(item.entry).month].toLowerCase();
    byMonth.set(name, (byMonth.get(name) || 0) + item.price);
  });
  return [...byMonth].map(([name, sum]) => `${formatMoney(Math.round(sum * 100) / 100)} przy wpłacie za ${name}`).join(', ');
}

// Wiadomość bez załącznika (Gmail API)
function buildPlainMime(message) {
  return [
    'To: ' + message.to,
    'Subject: ' + encodeMailHeader(message.subject),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(utf8ToBase64(message.body.replace(/\r?\n/g, '\r\n'))),
    ''
  ].join('\r\n');
}

// Zapis zgłoszenia: nieobecność w pozycjach miesięcy i historia wysłanych e-maili
function recordAbsenceReport(items, method, to) {
  const entries = loadDeclarations();
  const at = new Date().toISOString();
  const byKey = new Map();
  items.forEach(item => byKey.set(item.key, (byKey.get(item.key) || []).concat(item.day.date)));
  byKey.forEach((dates, key) => {
    const entry = entries[key];
    if (!entry) return;
    const marked = new Set(Array.isArray(entry.absences) ? entry.absences : []);
    dates.forEach(date => marked.add(date));
    entry.absences = [...marked].sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
    entry.absenceReports = (Array.isArray(entry.absenceReports) ? entry.absenceReports : [])
      .concat({ at, method, to, dates }).slice(-ABSENCE_MAX_REPORTS);
    entry.updatedAt = at;
  });
  storeDeclarations(entries);
  countUsage(method === 'gmail' ? 'odwolanie_gmail' : 'odwolanie_poczta');
  renderDeclarationArchive();
  renderCheatSheet();
  updatePaymentDeduction();
}

function absenceDayHtml(item, now, checked) {
  const today = isoDay(item.date) === isoDay(now);
  const label = `${CHEAT_WEEKDAY_LABEL[item.date.getDay()]} ${formatDayMonth(item.date)}`;
  const done = item.absent
    ? `<span class="absence-badge is-done">${item.report ? `odwołany ${formatDateTime(item.report.at).slice(0, 5)}` : 'nieobecność'}</span>`
    : (today ? `<span class="absence-badge">dziś do ${ABSENCE_DEADLINE_HOUR}:00</span>` : '');
  return `
    <li>
      <label class="absence-day${item.absent ? ' is-done' : ''}">
        <input type="checkbox" class="form-check-input" value="${escapeHtml(item.id)}" ${item.absent || checked ? 'checked' : ''} ${item.absent ? 'disabled' : ''}>
        <span class="absence-day-main"><strong>${label}</strong><small>${describeOrderedLunch(item.day)} · ${formatMoney(item.price)}</small></span>
        ${done}
      </label>
    </li>`;
}

function openAbsenceDialog(childName, preselectDay) {
  countUsage('odwolanie_okno');
  const now = new Date();
  const items = getUpcomingLunches(childName, now);
  const open = items.filter(item => !item.absent);
  if (!open.length) {
    showSimpleToast(items.length
      ? 'Wszystkie najbliższe obiady są już odwołane'
      : `Nie ma obiadów, które da się jeszcze odwołać. Obiad odwołuje się najpóźniej do ${ABSENCE_DEADLINE_HOUR}:00 w dniu obiadu.`, 'info');
    return;
  }
  const first = (preselectDay && open.find(item => isoDay(item.date) === preselectDay)) || open[0];
  const shown = items.slice(0, ABSENCE_DAYS_SHOWN);
  if (!shown.includes(first)) shown.push(first);

  // Imię z deklaracji; bez niego szkoła nie wie, kogo dotyczy zgłoszenie
  const latest = items.reduce((a, b) => (String(b.entry.updatedAt) > String(a.entry.updatedAt) ? b : a)).entry;
  const formChild = getDeclarationChild();
  const child = { name: (latest.child && latest.child.name) || '', cls: (latest.child && latest.child.cls) || '' };
  const askName = !child.name;
  const gmail = isGmailSendEnabled();
  const account = getGmailAccount();

  const html = `
    <h3 class="app-dialog-title">Odwołaj obiad</h3>
    <p class="absence-intro">E-mail do szkoły (${escapeHtml(SCHOOL_EMAIL)}). Obiad odwołasz najpóźniej do ${ABSENCE_DEADLINE_HOUR}:00 w dniu obiadu, szkoła odliczy go przy wpłacie w następnym miesiącu.</p>
    ${askName ? `
    <div class="absence-child">
      <label>Imię i nazwisko dziecka<input type="text" class="form-control" id="absenceChildName" value="${escapeHtml(formChild.name)}" autocomplete="off"></label>
      <label>Klasa<input type="text" class="form-control" id="absenceChildClass" value="${escapeHtml(formChild.cls)}" autocomplete="off"></label>
    </div>` : `<p class="absence-who">${escapeHtml(child.name)}${child.cls ? `, klasa ${escapeHtml(child.cls)}` : ''}</p>`}
    <ul class="absence-days">${shown.map(item => absenceDayHtml(item, now, item === first)).join('')}</ul>
    <p class="absence-sum" data-absence-sum></p>
    <p class="gmail-send-note">${gmail
      ? (account ? `Wyślemy z Twojego Gmaila (${escapeHtml(account)}), kopia będzie w „Wysłanych”.` : 'Za pierwszym razem Google poprosi o zgodę na wysyłanie e-maili w Twoim imieniu. Strona nie widzi Twojej poczty. Jeśli Google ostrzeże, że aplikacja nie jest zweryfikowana, kliknij „Zaawansowane” i przejdź dalej.')
      : 'Otworzy się Twój program pocztowy z gotową wiadomością.'}</p>
    <p class="gmail-send-status" data-gmail-status role="status" aria-live="polite"></p>
    <div class="app-dialog-actions">
      ${gmail ? '<button type="button" class="btn btn-primary" data-action="send" disabled><svg class="icon"><use href="#i-mail"/></svg>Wyślij z Gmaila</button>' : ''}
      <button type="button" class="btn ${gmail ? 'btn-soft' : 'btn-primary'}" data-action="other">${gmail ? 'Inna poczta' : 'Wyślij e-mail'}</button>
      <button type="button" class="btn btn-link-muted" data-action="close">Anuluj</button>
    </div>`;

  const dialog = openAppDialog(ABSENCE_DIALOG, html, action => {
    if (action !== 'send' && action !== 'other') return false;
    if (action === 'send' && dialog.querySelector('[data-action="send"]').disabled) return true;
    const chosen = readAbsenceChoice(dialog, items, child);
    if (!chosen) return true;
    if (action === 'send') startAbsenceGmailSend(dialog, chosen.mail, chosen.items);
    else showAbsenceOtherMail(chosen.mail, chosen.items);
    return true;
  }, { sheet: true, label: 'Odwołanie obiadu', onClose: () => { absenceSendRun++; } });

  const updateSum = () => {
    const picked = pickedAbsenceItems(dialog, items);
    dialog.querySelector('[data-absence-sum]').textContent = picked.length
      ? `Do odliczenia: ${describeAbsenceDeduction(picked)}`
      : '';
  };
  dialog.onchange = updateSum;
  updateSum();

  if (!gmail) return;
  setGmailDialogState(dialog, { locked: true, message: 'Łączę z Google...' });
  loadGmailLibrary().then(
    () => setGmailDialogState(dialog, {}),
    () => setGmailDialogState(dialog, { locked: true, error: true, message: 'Nie udało się połączyć z Google. Wybierz „Inna poczta”.' })
  );
}

function pickedAbsenceItems(dialog, items) {
  const ids = [...dialog.querySelectorAll('.absence-days input:checked:not(:disabled)')].map(input => input.value);
  return items.filter(item => ids.includes(item.id));
}

// Wybrane dni i gotowa wiadomość; null, gdy czegoś brakuje (komunikat w okienku)
function readAbsenceChoice(dialog, items, child) {
  const status = message => setGmailDialogState(dialog, { message, error: true });
  const now = new Date();
  const picked = pickedAbsenceItems(dialog, items);
  const late = picked.filter(item => now >= getAbsenceDeadline(item.date));
  const chosen = picked.filter(item => !late.includes(item));
  if (late.length) {
    late.forEach(item => {
      const input = dialog.querySelector(`.absence-days input[value="${CSS.escape(item.id)}"]`);
      if (input) { input.checked = false; input.disabled = true; }
    });
    status(`Minęła ${ABSENCE_DEADLINE_HOUR}:00: obiadu z ${late.map(item => formatDayMonth(item.date)).join(', ')} nie da się już odwołać.`);
    return null;
  }
  if (!chosen.length) {
    status('Zaznacz co najmniej jeden dzień.');
    return null;
  }
  const nameInput = dialog.querySelector('#absenceChildName');
  const who = {
    name: nameInput ? nameInput.value.trim().replace(/\s+/g, ' ') : child.name,
    cls: nameInput ? (dialog.querySelector('#absenceChildClass')?.value || '').trim() : child.cls
  };
  if (!who.name) {
    status('Wpisz imię i nazwisko dziecka, żeby szkoła wiedziała, kogo dotyczy zgłoszenie.');
    nameInput?.focus();
    return null;
  }
  // Imię wpisane w okienku zostaje w formularzu (tylko gdy było puste)
  if (nameInput && !getDeclarationChild().name) {
    ['childName', 'childNamePDF'].forEach(id => { const input = document.getElementById(id); if (input) input.value = who.name; });
    ['childClass', 'childClassPDF'].forEach(id => { const input = document.getElementById(id); if (input && !input.value) input.value = who.cls; });
    saveData();
  }
  return { items: chosen, mail: buildAbsenceMail(who, chosen) };
}

function startAbsenceGmailSend(dialog, mail, items) {
  const run = ++absenceSendRun;
  const cached = hasGmailToken();
  let tokenPromise;
  try {
    tokenPromise = requestGmailToken(false);
  } catch (error) {
    tokenPromise = Promise.reject(error);
  }
  setGmailDialogState(dialog, { busy: true, message: cached ? 'Wysyłam e-mail do szkoły...' : 'Dokończ w oknie Google...' });
  (async () => {
    let token;
    try {
      token = await tokenPromise;
    } catch (error) {
      if (run === absenceSendRun) handleGmailFailure(dialog, error);
      return;
    }
    if (run !== absenceSendRun || !dialog.isConnected) return;
    setGmailDialogState(dialog, { busy: true, message: 'Wysyłam e-mail do szkoły...' });
    const known = getGmailAccount();
    const accountPromise = known ? Promise.resolve(known) : fetchGmailAccount(token);
    try {
      await sendGmailMessage(token, buildPlainMime(mail));
    } catch (error) {
      handleGmailFailure(dialog, error);
      return;
    }
    const account = await accountPromise;
    if (account) setGmailAccount(account);
    finishAbsence(items, 'gmail', mail.to);
  })();
}

function finishAbsence(items, method, to) {
  recordAbsenceReport(items, method, to);
  closeAppDialog(ABSENCE_DIALOG);
  showSimpleToast(`✅ Odwołano: ${items.map(item => formatDayMonth(item.date)).join(', ')}. Do odliczenia: ${describeAbsenceDeduction(items)}.` +
    (method === 'gmail' ? ' Kopia e-maila jest w „Wysłanych”.' : ''), 'success');
}

// Inna poczta: gotowa wiadomość w programie pocztowym, a po wysłaniu „Wysłane”
function showAbsenceOtherMail(mail, items) {
  openMailtoLink(buildMailtoUrl(mail.to, mail.subject, mail.body));
  const previous = document.getElementById(ABSENCE_DIALOG);
  if (previous) previous.onchange = null;
  const html = `
    <h3 class="app-dialog-title">Wyślij wiadomość</h3>
    <p class="absence-intro">Otworzyliśmy gotową wiadomość w programie pocztowym. Po wysłaniu kliknij „Wysłane”: strona zaznaczy nieobecność i doliczy obiad do odliczenia.</p>
    <dl class="gmail-send-summary">
      <dt>Do</dt><dd>${escapeHtml(mail.to)}</dd>
      <dt>Temat</dt><dd>${escapeHtml(mail.subject)}</dd>
    </dl>
    <pre class="absence-mail">${escapeHtml(mail.body)}</pre>
    <p class="gmail-send-status" data-gmail-status role="status" aria-live="polite"></p>
    <div class="app-dialog-actions">
      <button type="button" class="btn btn-primary" data-action="sent">Wysłane</button>
      <button type="button" class="btn btn-soft" data-action="gmail-web">Otwórz w Gmailu</button>
      <button type="button" class="btn btn-soft" data-action="copy">Kopiuj treść</button>
      <button type="button" class="btn btn-link-muted" data-action="close">Anuluj</button>
    </div>`;
  const dialog = openAppDialog(ABSENCE_DIALOG, html, action => {
    if (action === 'gmail-web') {
      openGmailCompose(mail.to, mail.subject, mail.body);
      return true;
    }
    if (action === 'copy') {
      copyTextQuietly(`${mail.to}\n${mail.subject}\n\n${mail.body}`).then(ok => showSimpleToast(ok ? 'Skopiowano adres, temat i treść' : 'Nie udało się skopiować', ok ? 'success' : 'error'));
      return true;
    }
    if (action !== 'sent') return false;
    const now = new Date();
    const late = items.filter(item => now >= getAbsenceDeadline(item.date));
    const onTime = items.filter(item => !late.includes(item));
    if (late.length) {
      showSimpleToast(`Po ${ABSENCE_DEADLINE_HOUR}:00 szkoła nie uwzględnia zgłoszenia: ${late.map(item => formatDayMonth(item.date)).join(', ')} bez odliczenia.`, 'info');
    }
    if (onTime.length) finishAbsence(onTime, 'poczta', mail.to);
    return false;
  }, { sheet: true, label: 'Wysłanie odwołania obiadu' });
  return dialog;
}

// ============================================
// CZĘŚĆ 23: KONTO GOOGLE (TE SAME DANE NA KAŻDYM URZĄDZENIU)
// ============================================
// Logowanie jest dobrowolne: bez niego wszystko zostaje w tej przeglądarce, jak dotąd.
// Po zalogowaniu te same dane co w kopii w pliku (wybory, dane dziecka, Moje deklaracje
// z nieobecnościami i odwołaniami, lista „nie je”, podpis) zapisują się w ukrytym folderze
// tej strony na Dysku Google rodzica (zakres drive.appdata: strona widzi tylko swój plik,
// nie resztę Dysku). Serwer strony tych danych nie dostaje. Ta sama zgoda obejmuje
// wysyłanie e-maili z Gmaila (odwołania obiadów i deklaracje jednym kliknięciem).
// Klucz od Google jest ważny około godziny i jest tylko w pamięci karty: przy kolejnej
// wizycie wystarczy kliknąć „Synchronizuj”. Zmiany zrobione, gdy klucz jest ważny,
// trafiają na konto same kilka sekund później.
// Scalanie: Moje deklaracje pozycja po pozycji (wygrywa nowsza zmiana, usunięte zostają
// usunięte), reszta klucz po kluczu według czasu ostatniej zmiany. Przy pierwszym
// logowaniu na urządzeniu wygrywa to, co już jest na koncie.

const ACCOUNT_SYNC = {
  // Projekt Google Cloud „Obiady”: Google Drive API włączone, zakres drive.appdata dodany (17.12.2026)
  enabled: true,
  scope: 'https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/gmail.send email',
  driveScope: 'https://www.googleapis.com/auth/drive.appdata',
  files: 'https://www.googleapis.com/drive/v3/files',
  upload: 'https://www.googleapis.com/upload/drive/v3/files',
  fileName: 'obiady-dane.json',
  accountKey: 'obiady_sync_account',
  metaKey: 'obiady_sync_meta',
  delay: 3000,
  keepDays: 400
};
const ACCOUNT_DIALOG = 'accountSync';
let accountTokenClient = null;
let accountAuth = null;      // { token, expiresAt }
let accountWaiter = null;
let syncApplying = false;    // zapis danych z konta: bez zapamiętywania jako zmiana
let syncTimer = null;
let syncRunning = null;
let syncAgain = false;
let syncStatus = { state: 'idle', message: '' };

function getSyncAccount() {
  try {
    return localStorage.getItem(ACCOUNT_SYNC.accountKey) || '';
  } catch (error) {
    return '';
  }
}

function plainObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function stringMap(value) {
  const out = {};
  Object.entries(plainObject(value)).forEach(([key, stamp]) => { if (typeof stamp === 'string') out[key] = stamp; });
  return out;
}

function loadSyncMeta() {
  let meta = {};
  try {
    meta = plainObject(JSON.parse(localStorage.getItem(ACCOUNT_SYNC.metaKey) || '{}'));
  } catch (error) {
    meta = {};
  }
  return {
    stamps: stringMap(meta.stamps),
    deleted: stringMap(meta.deleted),
    deletedEntries: stringMap(meta.deletedEntries),
    lastSync: typeof meta.lastSync === 'string' ? meta.lastSync : '',
    fileId: typeof meta.fileId === 'string' ? meta.fileId : '',
    pending: !!meta.pending
  };
}

function saveSyncMeta(meta) {
  try {
    localStorage.setItem(ACCOUNT_SYNC.metaKey, JSON.stringify(meta));
  } catch (error) {
    console.warn('Nie udało się zapisać stanu synchronizacji:', error);
  }
}

// Zmiana danych z kopii (tylko po zalogowaniu): czas zmiany i synchronizacja za chwilę
function noteSyncChange(key, removed) {
  if (syncApplying || !getSyncAccount()) return;
  const meta = loadSyncMeta();
  const now = new Date().toISOString();
  if (removed) {
    delete meta.stamps[key];
    meta.deleted[key] = now;
  } else {
    meta.stamps[key] = now;
    delete meta.deleted[key];
  }
  meta.pending = true;
  saveSyncMeta(meta);
  scheduleSync();
}

// Usunięta pozycja Moich deklaracji nie wraca z konta ani z innego urządzenia
function noteEntryDeleted(key) {
  if (!getSyncAccount()) return;
  const meta = loadSyncMeta();
  meta.deletedEntries[key] = new Date().toISOString();
  saveSyncMeta(meta);
}

// Zapisy do localStorage zostają takie same; dla danych z kopii dochodzi tylko czas zmiany
(function trackSyncedStorage() {
  let local = null;
  try {
    local = window.localStorage;
  } catch (error) {
    return;
  }
  if (!local || !window.Storage) return;
  const proto = Storage.prototype;
  const setItem = proto.setItem;
  const removeItem = proto.removeItem;
  const getItem = proto.getItem;
  const note = (key, removed) => {
    try {
      noteSyncChange(key, removed);
    } catch (error) {
      console.warn('Synchronizacja: nie udało się zapamiętać zmiany', error);
    }
  };
  proto.setItem = function (key, value) {
    if (this !== local) return setItem.call(this, key, value);
    const name = String(key);
    const watched = isBackupKey(name);
    const before = watched ? getItem.call(this, name) : null;
    const result = setItem.call(this, name, value);
    if (watched && before !== String(value)) note(name, false);
    return result;
  };
  proto.removeItem = function (key) {
    if (this !== local) return removeItem.call(this, key);
    const name = String(key);
    const watched = isBackupKey(name) && getItem.call(this, name) !== null;
    const result = removeItem.call(this, name);
    if (watched) note(name, true);
    return result;
  };
})();

function hasAccountToken() {
  return Boolean(accountAuth && accountAuth.expiresAt - 60000 > Date.now());
}

function loadAccountClient() {
  return loadGmailLibrary().then(() => {
    if (!accountTokenClient) {
      accountTokenClient = google.accounts.oauth2.initTokenClient({
        client_id: GMAIL_SEND.clientId,
        scope: ACCOUNT_SYNC.scope,
        callback: response => settleAccountToken(response, null),
        error_callback: failure => settleAccountToken(null, failure)
      });
    }
    return accountTokenClient;
  });
}

function settleAccountToken(response, failure) {
  const waiter = accountWaiter;
  accountWaiter = null;
  if (!waiter) return;
  if (failure) {
    waiter.reject(gmailError(failure.type || 'unknown'));
  } else if (!response || response.error || !response.access_token) {
    waiter.reject(gmailError((response && response.error) || 'unknown'));
  } else if (!google.accounts.oauth2.hasGrantedAllScopes(response, ACCOUNT_SYNC.driveScope)) {
    waiter.reject(gmailError('no_drive_scope'));
  } else {
    accountAuth = {
      token: response.access_token,
      expiresAt: Date.now() + (Number(response.expires_in) || 3600) * 1000,
      canSend: google.accounts.oauth2.hasGrantedAllScopes(response, GMAIL_SEND.sendScope)
    };
    waiter.resolve(accountAuth.token);
  }
}

// Wywołanie prosto z kliknięcia: później przeglądarka zablokowałaby okno Google
function requestAccountToken(otherAccount) {
  if (!otherAccount && hasAccountToken()) return Promise.resolve(accountAuth.token);
  if (accountWaiter) accountWaiter.reject(gmailError('popup_closed'));
  const account = otherAccount ? '' : getSyncAccount();
  const options = { prompt: account ? '' : 'select_account' };
  if (account) options.login_hint = account;
  return new Promise((resolve, reject) => {
    accountWaiter = { resolve, reject };
    accountTokenClient.requestAccessToken(options);
  });
}

// Zgoda z logowania wystarcza też do wysyłki z Gmaila (to samo konto)
function shareAccountTokenWithGmail(email) {
  if (!accountAuth || !accountAuth.canSend) return;
  const gmailAccount = getGmailAccount();
  if (gmailAccount && gmailAccount !== email) return;
  gmailAuth = { token: accountAuth.token, expiresAt: accountAuth.expiresAt };
  setGmailAccount(email);
}

async function driveRequest(url, options = {}) {
  if (!hasAccountToken()) throw gmailError('no_token', 401);
  const response = await fetch(url, Object.assign({}, options, {
    headers: Object.assign({ Authorization: 'Bearer ' + accountAuth.token }, options.headers || {})
  }));
  if (response.ok) return response;
  let reason = '';
  try {
    const data = await response.json();
    const error = data && data.error;
    reason = (error && ((error.errors && error.errors[0] && error.errors[0].reason) || error.status)) || '';
  } catch (e) {
    // odpowiedź bez szczegółów
  }
  if (response.status === 401) accountAuth = null;
  throw gmailError(reason || 'http', response.status);
}

async function findSyncFile() {
  const params = new URLSearchParams({
    spaces: 'appDataFolder',
    q: `name = '${ACCOUNT_SYNC.fileName}' and trashed = false`,
    fields: 'files(id,modifiedTime)',
    orderBy: 'modifiedTime desc',
    pageSize: '10'
  });
  const data = await (await driveRequest(`${ACCOUNT_SYNC.files}?${params}`)).json();
  return data && Array.isArray(data.files) && data.files[0] ? data.files[0].id : '';
}

async function downloadSyncFile(id) {
  const text = await (await driveRequest(`${ACCOUNT_SYNC.files}/${encodeURIComponent(id)}?alt=media`)).text();
  try {
    return JSON.parse(text);
  } catch (error) {
    return null;
  }
}

async function uploadSyncFile(id, text) {
  if (id) {
    await driveRequest(`${ACCOUNT_SYNC.upload}/${encodeURIComponent(id)}?uploadType=media`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: text
    });
    return id;
  }
  const boundary = 'obiady_' + Date.now().toString(36) + Math.random().toString(36).slice(2);
  const metadata = JSON.stringify({ name: ACCOUNT_SYNC.fileName, parents: ['appDataFolder'], mimeType: 'application/json' });
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${text}\r\n--${boundary}--`;
  const data = await (await driveRequest(`${ACCOUNT_SYNC.upload}?uploadType=multipart&fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body
  })).json();
  return (data && data.id) || '';
}

function collectSyncData(meta) {
  const data = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (isBackupKey(key)) data[key] = localStorage.getItem(key);
  }
  return { data, stamps: meta.stamps, deleted: meta.deleted, deletedEntries: meta.deletedEntries };
}

// Plik z konta: tylko klucze z kopii i napisy (to samo sprawdzanie co przy wczytaniu kopii)
function readRemoteSync(remote) {
  const ok = remote && typeof remote === 'object' && remote.app === BACKUP_APP_ID && remote.data && typeof remote.data === 'object';
  const data = {};
  if (ok) {
    Object.entries(remote.data).forEach(([key, value]) => {
      if (isBackupKey(key) && typeof value === 'string') data[key] = value;
    });
  }
  return {
    data,
    stamps: ok ? stringMap(remote.stamps) : {},
    deleted: ok ? stringMap(remote.deleted) : {},
    deletedEntries: ok ? stringMap(remote.deletedEntries) : {}
  };
}

function laterStamp(a, b) {
  return String(a || '') > String(b || '') ? a : (b || a || '');
}

function parseDeclarationEntries(text) {
  try {
    const data = JSON.parse(text || '{}');
    return data && data.entries && typeof data.entries === 'object' ? data.entries : {};
  } catch (error) {
    return {};
  }
}

function mergeDeclarationEntries(localText, remoteText, deletedEntries) {
  const mine = parseDeclarationEntries(localText);
  const theirs = parseDeclarationEntries(remoteText);
  const out = {};
  new Set([...Object.keys(mine), ...Object.keys(theirs)]).forEach(key => {
    const local = mine[key] || null;
    const remote = theirs[key] ? cleanImportedDeclaration(theirs[key]) : null;
    let entry = local || remote;
    if (local && remote && String(remote.updatedAt || '') > String(local.updatedAt || '')) entry = remote;
    if (!entry) return;
    const removed = deletedEntries[key];
    if (removed && removed >= String(entry.updatedAt || '')) return;
    out[key] = entry;
  });
  return out;
}

function mergeSyncData(local, remote, firstSync, now = new Date().toISOString()) {
  const merged = { data: {}, stamps: {}, deleted: {}, deletedEntries: {} };
  const oldest = new Date(Date.now() - ACCOUNT_SYNC.keepDays * 86400000).toISOString();
  [local.deletedEntries, remote.deletedEntries].forEach(map => Object.entries(map).forEach(([key, stamp]) => {
    if (stamp >= oldest) merged.deletedEntries[key] = laterStamp(merged.deletedEntries[key], stamp);
  }));

  const keys = new Set([...Object.keys(local.data), ...Object.keys(remote.data), ...Object.keys(local.deleted), ...Object.keys(remote.deleted)]);
  keys.delete(DECLARATIONS_KEY);
  keys.forEach(key => {
    const hasLocal = Object.prototype.hasOwnProperty.call(local.data, key);
    const hasRemote = Object.prototype.hasOwnProperty.call(remote.data, key);
    const localStamp = local.stamps[key] || '';
    const remoteStamp = remote.stamps[key] || '';
    let value;
    let stamp = '';
    if (hasLocal && hasRemote) {
      // Pierwsze logowanie na urządzeniu: wygrywa konto, chyba że tu zmieniono później
      const remoteWins = firstSync ? remoteStamp >= localStamp : remoteStamp > localStamp;
      value = remoteWins ? remote.data[key] : local.data[key];
      stamp = remoteWins ? remoteStamp : localStamp;
    } else if (hasLocal) {
      value = local.data[key];
      stamp = localStamp;
    } else if (hasRemote) {
      value = remote.data[key];
      stamp = remoteStamp;
    }
    const removed = laterStamp(local.deleted[key], remote.deleted[key]);
    if (value !== undefined && !(removed && removed >= stamp)) {
      merged.data[key] = value;
      merged.stamps[key] = stamp || now;
    } else if (removed && removed >= oldest) {
      merged.deleted[key] = removed;
    }
  });

  const hasDeclarations = Object.prototype.hasOwnProperty.call(local.data, DECLARATIONS_KEY) ||
    Object.prototype.hasOwnProperty.call(remote.data, DECLARATIONS_KEY);
  if (hasDeclarations) {
    const entries = mergeDeclarationEntries(local.data[DECLARATIONS_KEY], remote.data[DECLARATIONS_KEY], merged.deletedEntries);
    merged.data[DECLARATIONS_KEY] = JSON.stringify({ entries });
    merged.stamps[DECLARATIONS_KEY] = laterStamp(local.stamps[DECLARATIONS_KEY], remote.stamps[DECLARATIONS_KEY]) || now;
  }
  return merged;
}

// Zapis scalonych danych w tej przeglądarce; zwraca klucze, które się zmieniły
function applySyncData(merged) {
  const changed = [];
  syncApplying = true;
  try {
    Object.entries(merged.data).forEach(([key, value]) => {
      if (localStorage.getItem(key) === value) return;
      try {
        localStorage.setItem(key, value);
        changed.push(key);
      } catch (error) {
        console.warn('Synchronizacja: nie udało się zapisać', key, error);
      }
    });
    Object.keys(merged.deleted).forEach(key => {
      if (localStorage.getItem(key) === null) return;
      localStorage.removeItem(key);
      changed.push(key);
    });
  } finally {
    syncApplying = false;
  }
  return changed;
}

// Po danych z konta: formularz, tabela, Moje deklaracje, ściągawka i kwoty jak po wczytaniu kopii
function refreshAfterSync(changed) {
  const childKeys = [STORAGE_KEYS.childName, STORAGE_KEYS.childClass, STORAGE_KEYS.healthNotes, STORAGE_KEYS.signature];
  if (changed.includes(STORAGE_KEYS.signature) && signatureCanvas && signatureCtx) {
    signatureCtx.clearRect(0, 0, signatureCanvas.width, signatureCanvas.height);
  }
  if (changed.some(key => childKeys.includes(key))) loadSavedData();
  renderDeclarationArchive();
  const monthYear = getMonthYear();
  if (monthYear && changed.includes(getSelectionsKey(monthYear))) applySelections(loadSelections(monthYear));
  if (monthYear && changed.some(key => key === FOOD_PREFS_KEY || key.startsWith(FOOD_APPLIED_PREFIX))) reconcileFoodRules(false);
  renderCheatSheet();
  updatePaymentDeduction();
}

function setSyncStatus(state, message = '') {
  syncStatus = { state, message };
  updateAccountButton();
  if (document.getElementById(ACCOUNT_DIALOG)) renderAccountDialog();
}

async function runSync() {
  if (syncRunning) {
    syncAgain = true;
    return syncRunning;
  }
  clearTimeout(syncTimer);
  syncRunning = (async () => {
    setSyncStatus('syncing');
    const startedAt = new Date().toISOString();
    const meta = loadSyncMeta();
    let fileId = meta.fileId;
    let remote = null;
    if (fileId) {
      try {
        remote = await downloadSyncFile(fileId);
      } catch (error) {
        if (error.status !== 404) throw error;
        fileId = '';
      }
    }
    if (!fileId) {
      fileId = await findSyncFile();
      if (fileId) remote = await downloadSyncFile(fileId);
    }
    const merged = mergeSyncData(collectSyncData(loadSyncMeta()), readRemoteSync(remote), !meta.lastSync);
    const changed = applySyncData(merged);
    const payload = JSON.stringify({
      app: BACKUP_APP_ID, version: 2, savedAt: new Date().toISOString(),
      data: merged.data, stamps: merged.stamps, deleted: merged.deleted, deletedEntries: merged.deletedEntries
    });
    fileId = await uploadSyncFile(fileId, payload);

    // Zmiany zrobione w trakcie synchronizacji czekają na kolejną
    const fresh = loadSyncMeta();
    const later = map => Object.entries(map).filter(([, stamp]) => stamp > startedAt);
    const stamps = Object.assign({}, merged.stamps, Object.fromEntries(later(fresh.stamps)));
    const deleted = Object.assign({}, merged.deleted, Object.fromEntries(later(fresh.deleted)));
    const deletedEntries = Object.assign({}, merged.deletedEntries, Object.fromEntries(later(fresh.deletedEntries)));
    const pending = later(fresh.stamps).length + later(fresh.deleted).length + later(fresh.deletedEntries).length > 0;
    saveSyncMeta({ stamps, deleted, deletedEntries, lastSync: new Date().toISOString(), fileId, pending });
    if (changed.length) refreshAfterSync(changed);
    countUsage('konto_synchronizacja');
    return changed;
  })();
  try {
    const changed = await syncRunning;
    setSyncStatus('ok');
    return changed;
  } catch (error) {
    if (error && error.status === 401) accountAuth = null;
    console.warn('Synchronizacja z kontem Google:', error);
    setSyncStatus('error', describeAccountError(error));
    throw error;
  } finally {
    syncRunning = null;
    if (syncAgain) {
      syncAgain = false;
      scheduleSync();
    }
  }
}

function scheduleSync() {
  updateAccountButton();
  if (!getSyncAccount() || !hasAccountToken()) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => { runSync().catch(() => {}); }, ACCOUNT_SYNC.delay);
}

function describeAccountError(error) {
  const code = error && error.code;
  const status = (error && error.status) || 0;
  if (code === 'popup_failed_to_open') return 'Przeglądarka zablokowała okno Google. Zezwól tej stronie na wyskakujące okna i spróbuj jeszcze raz.';
  if (code === 'access_denied') return 'Bez zgody w oknie Google nie da się zapisać danych na koncie. Strona dalej działa na tym urządzeniu.';
  if (code === 'no_drive_scope') return 'W oknie Google zaznacz zgodę na zapis danych tej strony na Dysku Google i spróbuj jeszcze raz.';
  if (code === 'library') return 'Nie udało się połączyć z Google. Sprawdź internet i spróbuj jeszcze raz.';
  if (status === 401 || code === 'no_token') return 'Połączenie z kontem Google wygasło. Kliknij „Synchronizuj”.';
  if (status === 403) return 'Google nie pozwolił zapisać danych na Dysku. Spróbuj później.';
  if (status === 429 || status >= 500) return 'Dysk Google jest chwilowo zajęty. Spróbuj za chwilę.';
  return 'Nie udało się zsynchronizować danych. Sprawdź internet i spróbuj jeszcze raz.';
}

function updateAccountButton() {
  const button = document.getElementById('accountBtn');
  if (!button) return;
  const account = getSyncAccount();
  const meta = account ? loadSyncMeta() : null;
  const state = !account ? 'off'
    : syncStatus.state === 'error' ? 'error'
    : syncStatus.state === 'syncing' ? 'pending'
    : meta.pending || !hasAccountToken() ? 'pending'
    : 'ok';
  button.classList.toggle('is-linked', !!account);
  ['ok', 'pending', 'error'].forEach(name => button.classList.toggle('is-' + name, state === name));
  const label = !account ? 'Konto Google: te same dane na telefonie i komputerze'
    : state === 'error' ? `Konto Google (${account}): błąd synchronizacji`
    : state === 'ok' ? `Konto Google (${account}): zsynchronizowano`
    : `Konto Google (${account}): kliknij, żeby zsynchronizować`;
  button.title = label;
  button.setAttribute('aria-label', label);
}

function setAccountDialogBusy(dialog, busy, message, error) {
  if (!dialog || !dialog.isConnected) return;
  dialog.querySelectorAll('[data-action="login"], [data-action="sync"], [data-action="logout"], [data-action="delete"], [data-action="switch"]').forEach(button => {
    button.disabled = Boolean(busy) || (button.dataset.needsLibrary === '1' && !accountTokenClient);
  });
  const status = dialog.querySelector('[data-gmail-status]');
  if (status) {
    status.textContent = message || '';
    status.classList.toggle('is-error', Boolean(error));
  }
}

function renderAccountDialog() {
  const account = getSyncAccount();
  const meta = account ? loadSyncMeta() : null;
  const libraryReady = !!accountTokenClient;
  const lib = libraryReady ? '' : ' disabled data-needs-library="1"';
  const line = !account ? ''
    : syncStatus.state === 'syncing' ? 'Synchronizuję...'
    : meta.pending ? 'Są zmiany, których nie ma jeszcze na koncie.'
    : meta.lastSync ? `Ostatnia synchronizacja: ${formatDateTime(meta.lastSync, true)}.`
    : 'Jeszcze nie zsynchronizowano.';
  const html = account ? `
    <div class="app-dialog-head">
      <h3 class="app-dialog-title">Konto Google</h3>
      <button type="button" class="btn btn-soft btn-sm" data-action="close">Zamknij</button>
    </div>
    <p class="account-lead">Zalogowano: ${escapeHtml(account)}</p>
    <p class="account-sync-line">${escapeHtml(line)}</p>
    <p class="gmail-send-note">Wybory, dane dziecka, Moje deklaracje, odwołane obiady i kwoty do odliczenia są w ukrytym folderze tej strony na Twoim Dysku Google. Zobaczysz je na każdym urządzeniu po zalogowaniu tym kontem.${hasAccountToken() ? '' : ' Połączenie z Google trwa około godziny, potem kliknij „Synchronizuj”.'}</p>
    <p class="gmail-send-status${syncStatus.state === 'error' ? ' is-error' : ''}" data-gmail-status role="status" aria-live="polite">${syncStatus.state === 'error' ? escapeHtml(syncStatus.message) : ''}</p>
    <div class="app-dialog-actions">
      <button type="button" class="btn btn-primary" data-action="sync"${lib}>Synchronizuj</button>
      <button type="button" class="btn btn-soft" data-action="logout">Wyloguj</button>
    </div>
    <button type="button" class="btn btn-link-muted gmail-send-switch" data-action="delete"${hasAccountToken() ? '' : ' disabled'}>Usuń dane tej strony z konta Google</button>` : `
    <div class="app-dialog-head">
      <h3 class="app-dialog-title">Konto Google</h3>
      <button type="button" class="btn btn-soft btn-sm" data-action="close">Zamknij</button>
    </div>
    <p class="account-lead">Bez logowania wszystko działa jak dotąd i zostaje tylko na tym urządzeniu.</p>
    <p class="gmail-send-note">Po zalogowaniu wybory obiadów, dane dziecka, Moje deklaracje, odwołane obiady i kwoty do odliczenia zapisują się też na Twoim koncie Google, więc zobaczysz je na telefonie i na komputerze.</p>
    <ul class="account-points">
      <li>Dane trafiają do ukrytego folderu tej strony na Twoim Dysku Google. Strona nie widzi reszty Dysku, a serwer strony nie dostaje tych danych.</li>
      <li>Ta sama zgoda pozwala jednym kliknięciem wysyłać z Twojego Gmaila odwołania obiadów i deklaracje. Strona nie czyta Twojej poczty.</li>
      <li>Google może ostrzec, że aplikacja nie jest zweryfikowana: kliknij „Zaawansowane” i przejdź dalej.</li>
    </ul>
    <p class="gmail-send-status" data-gmail-status role="status" aria-live="polite"></p>
    <div class="app-dialog-actions">
      <button type="button" class="btn btn-primary" data-action="login"${lib}>Zaloguj przez Google</button>
    </div>`;
  const dialog = openAppDialog(ACCOUNT_DIALOG, html, action => {
    if (action === 'login' || action === 'sync') {
      startAccountSync(dialog, action === 'login');
      return true;
    }
    if (action === 'logout') {
      logoutAccount();
      showSimpleToast('Wylogowano. Dane zostają na tym urządzeniu.', 'success');
      renderAccountDialog();
      return true;
    }
    if (action === 'delete') {
      deleteAccountData(dialog);
      return true;
    }
    return false;
  }, { sheet: true, label: 'Konto Google' });
  if (!libraryReady) setAccountDialogBusy(dialog, false, syncStatus.state === 'error' ? syncStatus.message : '', syncStatus.state === 'error');
  return dialog;
}

function openAccountDialog() {
  countUsage('konto_okno');
  const dialog = renderAccountDialog();
  if (accountTokenClient) return;
  setAccountDialogBusy(dialog, false, 'Łączę z Google...');
  loadAccountClient().then(
    () => { if (document.getElementById(ACCOUNT_DIALOG)) renderAccountDialog(); },
    () => setAccountDialogBusy(document.getElementById(ACCOUNT_DIALOG), false, describeAccountError(gmailError('library')), true)
  );
}

// Logowanie albo „Synchronizuj”: okno Google (jeśli trzeba), potem scalenie z kontem
function startAccountSync(dialog, login) {
  let tokenPromise;
  try {
    tokenPromise = requestAccountToken(login && !getSyncAccount());
  } catch (error) {
    tokenPromise = Promise.reject(error);
  }
  setAccountDialogBusy(dialog, true, hasAccountToken() ? 'Synchronizuję...' : 'Dokończ w oknie Google...');
  (async () => {
    let token;
    try {
      token = await tokenPromise;
    } catch (error) {
      if (error && error.code === 'popup_closed') {
        setAccountDialogBusy(dialog, false, '');
        return;
      }
      setAccountDialogBusy(dialog, false, describeAccountError(error), true);
      return;
    }
    let email = getSyncAccount();
    if (!email) {
      email = await fetchGmailAccount(token);
      if (!email) {
        accountAuth = null;
        setAccountDialogBusy(dialog, false, 'Nie udało się odczytać adresu konta Google. Spróbuj jeszcze raz.', true);
        return;
      }
      localStorage.setItem(ACCOUNT_SYNC.accountKey, email);
      saveSyncMeta({ stamps: {}, deleted: {}, deletedEntries: {}, lastSync: '', fileId: '', pending: false });
      countUsage('konto_logowanie');
    }
    shareAccountTokenWithGmail(email);
    setAccountDialogBusy(dialog, true, 'Synchronizuję...');
    try {
      const changed = await runSync();
      showSimpleToast(login ? `✅ Zalogowano: ${email}. Dane są zapisane na koncie Google.`
        : changed.length ? '✅ Zsynchronizowano: pobrano zmiany z konta Google' : '✅ Zsynchronizowano z kontem Google', 'success');
    } catch (error) {
      // komunikat jest już w okienku (setSyncStatus)
    }
    if (document.getElementById(ACCOUNT_DIALOG)) renderAccountDialog();
  })();
}

function logoutAccount() {
  clearTimeout(syncTimer);
  accountAuth = null;
  syncStatus = { state: 'idle', message: '' };
  try {
    localStorage.removeItem(ACCOUNT_SYNC.accountKey);
    localStorage.removeItem(ACCOUNT_SYNC.metaKey);
  } catch (error) {
    // nic więcej do zrobienia
  }
  updateAccountButton();
}

async function deleteAccountData(dialog) {
  if (!hasAccountToken()) return;
  if (!confirm('Usunąć dane tej strony z konta Google? Na tym urządzeniu zostaną. Jeśli jesteś zalogowany na innym urządzeniu, wyloguj się tam, inaczej zapisze je ponownie.')) return;
  setAccountDialogBusy(dialog, true, 'Usuwam dane z konta Google...');
  try {
    const id = loadSyncMeta().fileId || await findSyncFile();
    if (id) await driveRequest(`${ACCOUNT_SYNC.files}/${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch (error) {
    if (!error || error.status !== 404) {
      setAccountDialogBusy(dialog, false, describeAccountError(error), true);
      return;
    }
  }
  logoutAccount();
  showSimpleToast('Usunięto dane z konta Google i wylogowano. Na tym urządzeniu wszystko zostało.', 'success');
  if (document.getElementById(ACCOUNT_DIALOG)) renderAccountDialog();
}

function initAccount() {
  const button = document.getElementById('accountBtn');
  if (!button) return;
  if (!isGmailSendEnabled() || !ACCOUNT_SYNC.enabled) {
    button.classList.add('d-none');
    document.querySelectorAll('[data-account-note]').forEach(note => { note.hidden = true; });
    return;
  }
  button.addEventListener('click', openAccountDialog);
  // Karta chowana z niezapisanymi zmianami: synchronizacja od razu
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && getSyncAccount() && hasAccountToken() && loadSyncMeta().pending) {
      runSync().catch(() => {});
    }
  });
  updateAccountButton();
}

// ============================================
// INICJALIZACJA - Czeka na załadowanie DOM
// ============================================

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', function() {
    console.log('🚀 DOM załadowany - inicjalizacja...');
    loadHistory();
    loadSavedData(); // DODAJ TĘ LINIĘ
    initDeclarationArchive();
    initComfortFeatures();
    initExtraFeatures();
    attachFormListeners(); // DODAJ TĘ LINIĘ
    console.log('✅ Aplikacja gotowa!');
  });
} else {
  console.log('🚀 DOM już załadowany - inicjalizacja...');
  loadHistory();
  loadSavedData(); // DODAJ TĘ LINIĘ
  initDeclarationArchive();
  initComfortFeatures();
  initExtraFeatures();
  attachFormListeners(); // DODAJ TĘ LINIĘ
  console.log('✅ Aplikacja gotowa!');
}

console.log('✅ Script.js załadowany - wersja uproszczona (bez modali)');