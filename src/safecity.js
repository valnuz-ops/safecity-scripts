/* SafeCity — скрипти сайту (safecity.in.ua)
 * Підключення в Хорошопі (одне поле, один рядок):
 * <script src="https://cdn.jsdelivr.net/gh/valnuz-ops/safecity-scripts@main/safecity.js" defer></script>
 */

/* ===== Вимикач для перевірки швидкості =====
 * ?sc_off=1 у будь-якій адресі — скрипт не працює до кінця сеансу вкладки; ?sc_off=0 — увімкнути знову */
(function () {
  var m = location.search.match(/[?&]sc_off=([01])/);
  try { if (m) sessionStorage.setItem('sc_off', m[1]); } catch (e) {}
  var off = m ? m[1] === '1' : (function () { try { return sessionStorage.getItem('sc_off') === '1'; } catch (e) { return false; } })();
  if (off) throw new Error('safecity.js вимкнено (sc_off=1)');
})();

/* ===== Загальні налаштування ===== */
var SC_TG_BOT = 'SafeCityUA_bot'; // username Telegram-бота БЕЗ @ (підтвердження замовлень)
var SC_CLIENT_BOT = 'SafeCityUA_bot';          // username клієнтського бота (наявність, менеджер) — для «Повідомити про наявність» і «Замовити в месенджері»; порожньо = без кнопки Telegram
var SC_PHONE  = '380503941500';     // номер для Viber і WhatsApp (лише цифри, з 380)
// Сторож (блок 20): URL веб-застосунку Google Apps Script з apps-script/health/Code.gs
// (https://script.google.com/macros/s/…/exec). Порожньо — сторож нічого не робить і нічого не надсилає.
var SC_HEALTH_URL = 'https://script.google.com/macros/s/AKfycby4kTm_6M4ZBj5-5dQfYopgYbGslziBpnenbS0dR9q1IGwSHSpOhHvJP6C8bD9RxBpBwA/exec';
// TikTok Pixel (блок 21): ID пікселя з TikTok Events Manager. Порожньо — блок нічого не робить.
var SC_TT_PIXEL = 'DBJI7JJC77U4J2JQPOCG';
// Версія збірки: build.sh підставляє дату й час збірки (UTC) через esbuild --define; без збірки — 'dev'
var SC_BUILD = typeof __SC_BUILD__ !== 'undefined' ? __SC_BUILD__ : 'dev';
var SC_PAY_IMG = 'https://valnuz-ops.github.io/safecity-scripts/img/pay/';   // логотипи способів оплати у футері (блок 32)
var SC_NP_LOGO = 'https://valnuz-ops.github.io/safecity-scripts/img/np.svg';   // знак Нової пошти (блоки 1 і 48)

/* ===== Ізоляція блоків =====
 * Кожен блок запускається через scModule, а його обробники (таймери, спостерігачі, idle) — через scSafe:
 * помилка в одному блоці пишеться в консоль і не зупиняє решту скрипту. */
function scErr(n, e) {
  try { console.warn('[safecity] блок ' + n + ':', e); } catch (x) {}
  scHealth('блок ' + n, e);
}

/* ===== Сторож: звіт про проблему (блок 20) =====
 * Надсилає на SC_HEALTH_URL: помилку блоку (з scErr) або результат перевірки опорних елементів.
 * Одна й та сама проблема — не частіше разу на добу з одного браузера (localStorage) і не більше
 * 5 звітів за перегляд сторінки. Боти не надсилають. Власні помилки сторожа глушаться тут же —
 * scErr звідси не викликається, тож рекурсії немає. */
var scHealthSent = {}, scHealthCount = 0;
/* Мережеві збої fetch (Safari: «Load failed», Chrome: «Failed to fetch», Firefox: «NetworkError…»)
 * під час переходу на іншу сторінку, згортання вкладки чи без інтернету — це не помилка коду: не звітуємо. */
var scLeaving = false;
window.addEventListener('pagehide', function () { scLeaving = true; });
window.addEventListener('beforeunload', function () { scLeaving = true; });
window.addEventListener('pageshow', function () { scLeaving = false; });
function scNetErr(e) {
  return !!e && e.name === 'TypeError' &&
    /load failed|failed to fetch|networkerror|network connection was lost|cancelled|скасовано|отменено/i.test(e.message || '');
}
function scNetIdle() { return scLeaving || document.visibilityState === 'hidden' || navigator.onLine === false; }
function scHealth(kind, e) {
  try {
    var url = window.SC_HEALTH_URL_TEST || SC_HEALTH_URL;    // SC_HEALTH_URL_TEST — лише для test/health.html
    if (!url || scHealthCount >= 5) return;
    if (scNetErr(e) && scNetIdle()) return;                  // обірваний запит при переході / без мережі
    var ua = navigator.userAgent || '';
    if (/bot|crawl|spider|lighthouse|headless/i.test(ua)) return;

    var msg = e && e.message ? (e.name ? e.name + ': ' : '') + e.message : String(e);
    var at = String((e && e.stack) || '').match(/([^\/\s(@]+\.js):(\d+):(\d+)/);   // де саме: файл:рядок:колонка
    if (at) msg += ' @ ' + at[0];
    msg = msg.slice(0, 300);

    var id = kind + '|' + msg, h = 5381;                       // короткий ключ: djb2-хеш
    for (var i = 0; i < id.length; i++) h = (h * 33 + id.charCodeAt(i)) | 0;
    var key = 'sch:' + (h >>> 0).toString(36);
    if (scHealthSent[key]) return;
    scHealthSent[key] = 1;
    try {
      var last = +localStorage.getItem(key) || 0;
      if (Date.now() - last < 86400000) return;
      localStorage.setItem(key, String(Date.now()));
    } catch (x) {}                                             // localStorage недоступний — лишається ліміт на сторінку
    scHealthCount++;

    var body = JSON.stringify({
      block: kind, msg: msg,
      url: location.origin + location.pathname,
      device: window.innerWidth < 768 ? 'mobile' : 'desktop',
      ua: ua.slice(0, 150), build: SC_BUILD
    });
    // text/plain — «простий» запит без CORS-preflight; Apps Script читає його з e.postData.contents
    var ok = false;
    try { ok = !!(navigator.sendBeacon && navigator.sendBeacon(url, body)); } catch (x) {}
    if (!ok && window.fetch) {
      fetch(url, { method: 'POST', mode: 'no-cors', keepalive: true, body: body,
                   headers: { 'Content-Type': 'text/plain;charset=UTF-8' } }).catch(function () {});
    }
  } catch (x) {}
}
function scModule(n, fn) { try { fn(); } catch (e) { scErr(n, e); } }
function scSafe(n, fn) {
  return function () { try { return fn.apply(this, arguments); } catch (e) { scErr(n, e); } };
}
// Після DOMContentLoaded (або одразу, якщо DOM уже готовий — скрипт підключено з defer)
function scReady(fn) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
  else fn();
}
// Типовий запуск блоку на картці: коли браузер вільний + повтор через 2 с (Хорошоп дорендерює сторінку).
// Повтор безпечний: кожен init() спершу перевіряє, чи його блок уже є на сторінці.
function scInit(n, init) {
  var f = scSafe(n, init);
  scIdle(function () { f(); setTimeout(f, 2000); });
}

/* ===== Спільні помічники (швидкість) ===== */
// Запуск після повного завантаження сторінки, коли браузер вільний — не заважає основному контенту
function scIdle(fn) {
  var run = function () {
    (window.requestIdleCallback || function (f) { setTimeout(f, 300); })(fn, { timeout: 3000 });
  };
  if (document.readyState === 'complete') run();
  else window.addEventListener('load', run);
}

// Запуск fn, коли елемент наближається до екрана (за margin px, типово 400) — товари в блоках підбору
// завантажуються лише тоді, коли покупець до них гортає (менше трафіку на мобільному)
function scNear(el, fn, margin) {
  margin = margin || 400;
  var done = false, t = 0, io = null;
  function stop() {
    done = true;
    window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll);
    if (io) io.disconnect();
  }
  function go() {
    if (done) return;
    stop();
    fn();
  }
  function check() {
    t = 0;
    if (done) return;
    if (!el.isConnected) { stop(); return; }          // блок прибрали зі сторінки — слухачі більше не потрібні
    var r = el.getBoundingClientRect();
    if (r.top < window.innerHeight + margin && r.bottom > -margin) go();
  }
  function onScroll() { if (!t) t = setTimeout(check, 100); }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver(function (es) { if (es[0].isIntersecting) go(); }, { rootMargin: margin + 'px 0px' });
    setTimeout(function () { if (!done && el.isConnected) io.observe(el); check(); }, 0);
  } else setTimeout(check, 0);
}

// Дані товару за URL (назва, наявність, ціна, фото). Кешуються в браузері на 1 год,
// тож повторні перегляди карток не завантажують сторінки товарів знову.
// Швидкість: сторінку читаємо потоком і обриваємо, щойно дійшли до наявності
// (мобільна ≈ ¼ сторінки, десктоп ≈ ½); одночасно не більше 2 завантажень;
// після «Купити» / відкриття кошика черга чекає 4 с, щоб кошик Хорошопа вантажився першим.
var scProduct = (function () {
  var TTL = 3600 * 1000, mem = {}, MAXC = 2, active = 0, queue = [], holdUntil = 0, held = 0;
  function read(k, ttl) {
    try {
      var v = JSON.parse(localStorage.getItem('scp2:' + k));
      if (v && v.d && Date.now() - v.t < ttl) return v;
    } catch (e) {}
    return null;
  }
  function write(k, d) {
    try { localStorage.setItem('scp2:' + k, JSON.stringify({ t: Date.now(), d: d })); } catch (e) {}
  }
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest && e.target.closest('.j-buy-button-add, [class*="buy"], [href*="cart"], .j-cart, [data-cart]');
    if (t) holdUntil = Date.now() + 4000;
  }, true);
  function pump() {
    var wait = holdUntil - Date.now();
    if (wait > 0) {                                   // один відкладений запуск замість таймера на кожен товар у черзі
      if (!held) held = setTimeout(function () { held = 0; pump(); }, wait + 50);
      return;
    }
    while (active < MAXC && queue.length) { active++; queue.shift()(); }
  }
  function decode(s) {
    var t = document.createElement('textarea'); t.innerHTML = s; return t.value;
  }
  // Читаємо HTML до мітки наявності (+ запас), решту не завантажуємо
  function readHead(url) {
    var ctrl = window.AbortController ? new AbortController() : null;
    return fetch(url, { credentials: 'same-origin', headers: { Accept: 'text/html' }, signal: ctrl && ctrl.signal }).then(function (r) {
      if (!r.body || !r.body.getReader || !window.TextDecoder) return r.text();
      var reader = r.body.getReader(), dec = new TextDecoder('utf-8'), html = '';
      return (function step() {
        return reader.read().then(function (c) {
          if (c.done) return html;
          html += dec.decode(c.value, { stream: true });
          var i = html.indexOf('itemprop="availability"');
          if (i !== -1 && html.length > i + 200) {
            // після abort() cancel() повертає відхилений проміс — гасимо, інакше в консолі
            // «Uncaught (in promise) BodyStreamBuffer was aborted» на кожен товар
            try { ctrl && ctrl.abort(); var c = reader.cancel(); if (c && c.catch) c.catch(function () {}); } catch (e) {}
            return html;
          }
          return step();
        });
      })();
    });
  }
  function parse(html) {
    var m, name = '';
    if ((m = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i))) name = decode(m[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    if (!name && (m = html.match(/property="og:title"\s+content="([^"]*)"/i))) name = decode(m[1]).trim();
    if (!name) return null;
    var av = (html.match(/itemprop="availability"\s+(?:href|content)="([^"]*)"/i) || [])[1] || '';
    var avail = /InStock/i.test(av) ? 'в наявності' : /Limited/i.test(av) ? 'закінчується'
              : /OutOfStock|Discontinued/i.test(av) ? 'немає' : /PreOrder|BackOrder/i.test(av) ? 'під замовлення' : '';
    var pn = parseFloat(((html.match(/itemprop="price"\s+content="([^"]*)"/i) || [])[1] || '').replace(',', '.'));
    var img = (html.match(/property="og:image"\s+content="([^"]*)"/i) || [])[1] || '';
    return { name: name, avail: avail, price: pn ? Math.round(pn).toLocaleString('uk-UA') + ' грн' : '', img: img };
  }
  // maxAge (мс, необов'язково) — найстаріші дані, які підходять. Без нього — кеш 1 год.
  // Перевірка наявності в пошуку (модуль 37) передає 15 хв: інакше годинний кеш з часу, коли товару не було,
  // перебивав свіжу наявність з сайту (16.11.2026 — товар щойно з'явився, а пошук показував «Немає»).
  return function (url, maxAge) {
    var ttl = maxAge || TTL, m = mem[url];
    if (m && Date.now() - m.t < ttl) return m.p;
    var cached = read(url, ttl);
    if (cached) return (mem[url] = { t: cached.t, p: Promise.resolve(cached.d) }).p;   // t — коли дані взяли з сайту
    return (mem[url] = { t: Date.now(), p: new Promise(function (resolve) {
      queue.push(function () {
        // через then: синхронна помилка fetch теж потрапить у catch, і черга не «зависне» з active++
        Promise.resolve(url).then(readHead).then(function (html) {
          var res = parse(html);
          if (res) write(url, res);
          resolve(res);
        }).catch(function () { resolve(null); }).then(function () { active--; pump(); });
      });
      pump();
    }) }).p;
  };
})();

// Характеристики товару: десктопна таблиця або будь-які пари «назва — значення» (мобільна версія).
// Обхід усього DOM — дорогий, а викликають його 7 блоків поспіль; результат тримаємо 1 с
// (повторні init через 2 с і після подій рахують заново). Об'єкт лише для читання.
var scFeatures = (function () {
  var cache = null, at = 0;
  return function () {
    var now = Date.now();
    if (!cache || now - at > 1000) { cache = scFeaturesRead(); at = now; }
    return cache;
  };
})();
function scFeaturesRead() {
  var map = {};
  function add(k, v) {
    k = String(k || '').replace(/\s+/g, ' ').trim().toLowerCase().replace(/:$/, '');
    v = String(v || '').replace(/\s+/g, ' ').trim();
    if (k && v && k.length < 80 && !(k in map)) map[k] = v;
  }
  document.querySelectorAll('.product-features__table .product-features__row').forEach(function (r) {
    var th = r.querySelector('th'), td = r.querySelector('td');
    if (th && td) add(th.textContent, td.textContent);
  });
  document.querySelectorAll('tr').forEach(function (r) {
    if (r.children.length === 2) add(r.children[0].textContent, r.children[1].textContent);
  });
  document.querySelectorAll('dt').forEach(function (dt) {
    var dd = dt.nextElementSibling;
    if (dd && dd.tagName === 'DD') add(dt.textContent, dd.textContent);
  });
  document.querySelectorAll('[class*="feature"],[class*="characteristic"],[class*="propert"],[class*="param"]').forEach(function (el) {
    var c = el.children;
    if (c.length === 2 && !c[0].children.length) add(c[0].textContent, c[1].textContent);
  });
  return map;
}
function scGet(map, re) { for (var k in map) if (re.test(k)) return map[k]; return ''; }
// «Немає в наявності» теж містить «в наявності», тому спершу відсіюємо відсутні
function scInStock(avail) {
  if (/немає|нема\b|нет в наличии|відсутн|отсутств|під замовлення|под заказ|очікується|ожидается/i.test(avail)) return false;
  return /в наявності|в наличии|закінчується|заканчивается/i.test(avail);
}

function scDesc() {
  var el = document.querySelector('.product-description') || document.querySelector('[itemprop="description"]') ||
           document.querySelector('[class*="description"]');
  return ((el || {}).textContent || '').replace(/\s+/g, ' ');
}

// Блок з кнопкою «Купити» / ціною (десктоп і мобільна версія) — у порядку пріоритету
var SC_ORDER_SELS = ['.product__section--order', '.product-card--main .product-card__order-box',
                     '.product__section--price', '.product-card--main .product-card__price-box'];

// Куди ставити блоки підказок: після блоку з кнопкою «Купити»
function scAnchor() {
  if (!document.querySelector('[itemtype*="schema.org/Product"]')) return null;
  for (var i = 0; i < SC_ORDER_SELS.length; i++) {
    var el = document.querySelector(SC_ORDER_SELS[i]);
    if (el && el.parentNode) return el;
  }
  return null;
}

// Мовний префікс посилань: /ru/…, /en/… або '' для української
var SC_LANG = /^\/(ru|en)\//.test(location.pathname) ? '/' + location.pathname.split('/')[1] : '';

// Товар у наявності (мітка schema.org на картці): «є» або «закінчується»
var SC_AVAIL_SEL = '[itemprop="availability"][href*="InStock"], [itemprop="availability"][href*="Limited"]';

// Сирий текст h1 (без обрізання — кожен блок нормалізує по-своєму)
// 25.12.2026: панель OUPES PV-360 (Voc 36 В, Vmp 30 В, Imp 12 А, Isc 12,72 А — oupes.com) → станції, до яких вона підходить.
// Одне джерело для картки (блок 19) і кошика (блок 39). Перелік — claude/safecity-pv360-compatibility.md.
// Умови: вхід станції від ~42 В (на морозі Voc зростає до ≈ 41 В) і роз'єм XT60 / Anderson (кабель у комплекті панелі)
// або кабель MC4 у комплекті станції (AC180P). НЕ підходить — вхід до 35 В: OUPES LP700-E, S012-E, S015, Marstek A300/A500 Pro,
// BigBlue CP600/CP1000, малі Kraft. Не пропонуємо: Jackery (потрібен перехідник DC8020), Sako і Kraft PGX (роз'єм не підтверджено).
// Нова станція — дописати рядок: [модель у назві, підпис].
var SC_PV360_URL = '/soniachna-panel-oupes-pv-360-360w-mc4-dlia-zariadnykh-stantsii/';
var SC_PV360 = [
  [/OUPES.*\bHP3000\b/i, '360 Вт · 1 панель або 2 паралельно'],
  [/OUPES.*\b(S024|S1)\b/i, '360 Вт · 1 панель'],
  [/OUPES.*\bS2-E\b/i, '360 Вт · 1 панель або 2 послідовно'],
  [/OUKITEL.*\b(P5000E(?! Plus)|BP2000E)\b/i, '360 Вт · 1 панель або 2 послідовно'],
  [/OUKITEL.*\b(P5000E Plus|BP5000E|P2001E|BP3000E)\b/i, '360 Вт · 1 панель'],
  [/OUKITEL.*\b(P1000E|P1500E) PLUS\b/i, '360 Вт · 1 панель, станція візьме до ≈ 330 Вт'],
  [/OUKITEL.*\bP2400E\b/i, '360 Вт · 1 панель, станція візьме до ≈ 300 Вт'],
  [/Marstek.*\bM2200\b/i, '360 Вт · по 1 панелі на кожен із 2 входів XT60'],
  [/Marstek.*\bM1200\b/i, '360 Вт · 1 панель'],
  [/BLUETTI.*\bElite 300\b/i, '360 Вт · 1 панель'],
  [/BLUETTI.*\bAC180P\b/i, '360 Вт · 1 панель через кабель станції, візьме до ≈ 300 Вт'],
  [/BigBlue.*\bCP2500\b/i, '360 Вт · 1 панель']
];
function scPv360(name) {
  if (!/^\s*портативна зарядна станція/i.test(name)) return null;
  for (var i = 0; i < SC_PV360.length; i++) if (SC_PV360[i][0].test(name)) return { url: SC_PV360_URL, note: SC_PV360[i][1] };
  return null;
}
function scH1() { return (document.querySelector('h1') || {}).textContent || ''; }

// Артикул з тексту сторінки
function scArt() { return ((document.body.innerText || '').match(/Артикул:?\s*([\w-]+)/) || [])[1] || ''; }

// <style id> один раз на сторінку
function scStyle(id, css) {
  if (document.getElementById(id)) return;
  var s = document.createElement('style');
  s.id = id; s.textContent = css;
  document.head.appendChild(s);
}

// Перше число з рядка, кома як десятковий роздільник: «1,5 А» → 1.5
function scNum(s) { var m = String(s || '').replace(',', '.').match(/\d+(\.\d+)?/); return m ? parseFloat(m[0]) : 0; }

// Сума з тексту ціни: «2 450,50 грн» → 2450.5
function scSum(text) {
  var m = String(text).replace(/[\s ]/g, '').match(/\d+(?:[.,]\d+)?/);
  return m ? parseFloat(m[0].replace(',', '.')) : 0;
}

// Форма оформлення замовлення (блоки 10, 11)
function scCheckout() { return document.getElementById('checkout-container') || document; }

// Текст обраного пункту <select>
function scOptText(s) { return s && s.selectedIndex >= 0 ? s.options[s.selectedIndex].textContent.trim() : ''; }

/* --- Доставка Новою поштою з Києва (блоки 1 — картка товару, 11 — оформлення) ---
 * Тарифи «Посилки до 30 кг» (між відділеннями, за кожне місце), жовтень 2026 */
var SC_NP = {
  freeFrom: 3000,               // від цієї суми доставка безкоштовна (блок 5)
  maxKg: 30,                    // більше — «вартість уточнимо»
  defaultKg: 1,                 // вага товару, якщо в характеристиках немає «Вага»
  local: [[2, 70], [10, 115], [30, 180]],     // Київ → Київ
  ukraine: [[2, 90], [10, 135], [30, 200]],   // Київ → інші міста
  village: 30,                  // доставка в селище / село
  postomat: 10,                 // доставка в поштомат
  courier: 60,                  // адресна доставка кур'єром (тарифи НП 2026: +60 грн до тарифу відділення)
  insFree: 500, insPct: 0.005,  // оголошена вартість: до 500 грн включно — без доплати, далі 0,5%
  extra: 15,                    // службова надбавка (не показується окремо)
  roundTo: 5
};
// Вага з тексту: «1,5 кг» → 1.5, «800 г» → 0.8; немає — 0
function scKg(s) {
  var m = String(s).replace(',', '.').match(/(\d+(?:\.\d+)?)\s*(кг|kg|г|g)(?![a-zа-яіїєґ])/i);
  if (!m) return 0;
  var v = parseFloat(m[1]);
  return /^(г|g)$/i.test(m[2]) ? v / 1000 : v;
}
// Орієнтовна вартість: вага посилки, сума замовлення, Київ чи ні, доплати (село, кур'єр…); понад 30 кг — 0
function scNpPrice(kg, sum, local, add) {
  var t = local ? SC_NP.local : SC_NP.ukraine, p = 0;
  for (var i = 0; i < t.length; i++) if (kg <= t[i][0]) { p = t[i][1]; break; }
  if (!p) return 0;
  p += add || 0;
  if (sum > SC_NP.insFree) p += sum * SC_NP.insPct;
  p += SC_NP.extra;
  return Math.round(p / SC_NP.roundTo) * SC_NP.roundTo;   // до найближчих 5 грн
}

/* --- Блоки «підберіть до товару» з картками товарів (2, 3, 9, 19) --- */
// Товар із переліку підбору (url відносно мови сайту) → дані для картки, або null, якщо ok(p) відхилив
function scPickLoad(pick, ok) {
  var u = SC_LANG + pick.url;
  return scProduct(u).then(function (p) {
    if (!p || !ok(p)) return null;
    return { url: u, name: p.name, price: p.price, img: p.img, note: pick.note || '' };
  });
}
function scAvailOk(p) { return scInStock(p.avail); }

// Картки товарів зі сторінки каталогу (HTML розділу / фільтра). Блоки 6 і 23.
function scCards(html) {
  var doc = new DOMParser().parseFromString(html, 'text/html');
  return [].filter.call(doc.querySelectorAll('.j-catalog-card'), function (c) {
    return !c.parentElement.closest('.j-catalog-card');
  }).map(function (c) {
    // дві верстки карток Хорошопа: catalogCard-* (більшість розділів) і catalog-card__* (шаблон «Альтернативна енергетика»)
    var a = c.querySelector('.catalogCard-title a, .catalog-card__title a') || c.querySelector('a[href]');
    var img = c.querySelector('img');
    var av = c.querySelector('[class*="availability"], .catalog-card__presence');
    var pr = c.querySelector('.catalogCard-price, .catalog-card__price');
    return {
      url: a ? a.getAttribute('href') : '',
      name: a ? (a.getAttribute('title') || a.textContent).trim() : '',
      img: img ? (img.getAttribute('data-src') || img.getAttribute('src') || '').replace(/\/\d+x\d+l\d+nn0\//, '/310x310l85nn0/') : '',   // 160×160 → 310×310
      avail: av ? av.textContent.replace(/\s+/g, ' ').trim() : '',
      price: pr ? pr.textContent.replace(/\s+/g, ' ').trim() : ''
    };
  });
}

// Товари в наявності зі сторінки розділу (url без мовного префікса).
// НЕ для /filter/-адрес: на запит скрипта Хорошоп віддає замість них сторінку перевірки (challenge) без товарів.
// Кеш у браузері на 1 год — переходи між картками не завантажують розділ знову. Порожню відповідь не кешуємо.
function scCatInStock(url) {
  var k = 'scc1:' + SC_LANG + url, TTL = 3600 * 1000;
  try {
    var v = JSON.parse(localStorage.getItem(k));
    if (v && Date.now() - v.t < TTL) return Promise.resolve(v.d);
  } catch (e) {}
  return fetch(SC_LANG + url, { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.text() : ''; })
    .then(function (html) {
      var list = html ? scCards(html).filter(function (p) { return p.url && p.name && scInStock(p.avail); }) : [];
      if (/j-catalog-card/.test(html)) try { localStorage.setItem(k, JSON.stringify({ t: Date.now(), d: list })); } catch (e) {}
      return list;
    })['catch'](function () { return []; });
}

// Картка товару <a>: фото, назва, підпис (якщо є клас c.info), ціна. c — імена класів блоку
function scItem(p, c) {
  var a = document.createElement('a');
  a.className = c.a; a.href = p.url;
  a.innerHTML = (p.img ? '<img class="' + c.img + '" loading="lazy" alt="">' : '') +
    (c.info ? '<span class="' + c.info + '"><span class="' + c.name + '"></span><span class="' + c.note + '"></span></span>'
            : '<span class="' + c.name + '"></span>') +
    '<span class="' + c.price + '"></span>';
  if (p.img) a.querySelector('img').src = p.img;
  a.querySelector('.' + c.name).textContent = p.name;
  if (c.info) a.querySelector('.' + c.note).textContent = p.note;
  a.querySelector('.' + c.price).textContent = p.price;
  return a;
}
// Класи у стилі БЕМ: sc-psu → sc-psu__title, sc-psu__item, …
function scBem(b) {
  var c = {};
  ['title', 'text', 'list', 'img', 'info', 'name', 'note', 'price'].forEach(function (k) { c[k] = b + '__' + k; });
  c.a = b + '__item';
  return c;
}
// Спільні стилі жовтого блоку підбору (2, 3, 19); c.links — рядок посилань під картками
function scPickCss(id, c) {
  var r = '#' + id;
  return r + '{margin:16px 0 0;padding:14px 16px;border:1px solid #f0d58a;border-radius:10px;background:#fffbea;font-size:14px;line-height:1.4}' +
    r + ' .' + c.title + '{font-weight:700;font-size:15px;margin:0 0 4px}' +
    r + ' .' + c.text + '{color:#555;margin:0 0 10px;font-size:13px}' +
    r + ' .' + c.list + '{display:flex;flex-direction:column;gap:8px}' +
    r + ' a.' + c.a + '{display:flex;align-items:center;gap:10px;padding:8px;border:1px solid #e8dcb0;border-radius:8px;background:#fff;color:#1a1a1a;text-decoration:none;transition:border-color .15s}' +
    r + ' a.' + c.a + ':hover{border-color:#2b7de9}' +
    r + ' .' + c.img + '{flex:0 0 48px;width:48px;height:48px;object-fit:contain}' +
    r + ' .' + c.info + '{flex:1;min-width:0}' +
    r + ' .' + c.name + '{font-size:13px;line-height:1.3;display:block}' +
    r + ' .' + c.note + '{font-size:12px;color:#7a828c;display:block;margin-top:2px}' +
    r + ' .' + c.price + '{flex:0 0 auto;font-weight:700;white-space:nowrap}' +
    (c.links ? r + ' .' + c.links + '{display:flex;flex-wrap:wrap;gap:4px 16px;margin-top:10px}' +
               r + ' .' + c.links + ' a{font-size:13px;color:#2b7de9;text-decoration:none}' +
               r + ' .' + c.links + ' a:hover{text-decoration:underline}' : '');
}

/* --- Блоки «Підберіть до камери / реєстратора» з посиланнями-фішками (6, 7) --- */
var SC_KIT_CSS =
  '.sc-kit{margin:16px 0 0;padding:14px 16px;border:1px solid #e3e6ea;border-radius:10px;background:#fafbfc;font-size:14px;line-height:1.4}' +
  '.sc-kit__title{font-weight:700;font-size:15px;margin:0 0 10px}' +
  '.sc-kit__row{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;padding:8px 0;border-top:1px dashed #e3e6ea}' +
  '.sc-kit__row:first-of-type{border-top:0;padding-top:0}' +
  '.sc-kit__label{flex:0 0 100%;font-weight:600;color:#333}' +
  '.sc-kit__hint{flex:0 0 100%;font-size:12px;color:#7a828c;margin-top:-2px}' +
  '.sc-kit a.sc-chip{display:inline-flex;align-items:center;padding:5px 11px;border:1px solid #cfd5dc;border-radius:16px;background:#fff;color:#1a1a1a;text-decoration:none;white-space:nowrap;transition:border-color .15s,background .15s}' +
  '.sc-kit a.sc-chip:hover{border-color:#2b7de9;background:#f0f6ff}' +
  '.sc-kit label.sc-poe{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:#444;cursor:pointer;margin-left:4px}' +
  '.sc-kit label.sc-poe input{margin:0}';
function scKitRow(box, label, hint) {
  var r = document.createElement('div');
  r.className = 'sc-kit__row';
  r.innerHTML = '<div class="sc-kit__label"></div>' + (hint ? '<div class="sc-kit__hint"></div>' : '');
  r.querySelector('.sc-kit__label').textContent = label;
  if (hint) r.querySelector('.sc-kit__hint').textContent = hint;
  box.appendChild(r);
  return r;
}
function scKitChip(r, text, href) {
  var a = document.createElement('a');
  a.className = 'sc-chip'; a.href = href; a.textContent = text;
  r.appendChild(a);
  return a;
}
// Посилання на фільтр Хорошопа: /cat/filter/a=1,2;b=3/ — параметри за алфавітом
function scFilterUrl(cat, params) {
  params = params || {};
  var keys = Object.keys(params).sort();
  var path = SC_LANG + cat;
  if (!keys.length) return path;
  return path + 'filter/' + keys.map(function (k) {
    return k + '=' + [].concat(params[k]).sort(function (a, b) { return a - b; }).join(',');
  }).join(';') + '/';
}


/* =====================================================================
 * 1. Плашка відправки на картці товару
 *    + з 10.11.2026 рядок вартості доставки: «Доставка Новою поштою ≈ 105 грн · від 3 000 грн — безкоштовно»
 *    (тарифи SC_NP, ті самі, що й на оформленні — блок 11)
 * ===================================================================== */
scModule(1, function () {
  'use strict';

  var CONFIG = {
    timezone: 'Europe/Kyiv',
    cutoffHour: 15,
    cutoffMinute: 0,
    workDays: [1, 2, 3, 4, 5],
    // графік TRINITI на свята (21.12.2026): 25.12 — скорочений день (до 12:00, рішення власника 25.12), 31.12–03.01 — вихідні
    holidays: [
      '2026-12-31',
      '2027-01-01'
    ],
    // скорочені дні: до котрої години (Київ) приймаємо замовлення на відправку того ж дня
    shortDays: {
      '2026-12-25': { hour: 12, minute: 0 }
    },
    countdownHours: 3,
    cardCountdownHours: 6,      // на картці таймер «Замовте протягом…» — з 9:00 до 15:00 (на оформленні лишається 3 год)
    logo: SC_NP_LOGO,   // логотип Нової пошти (якщо файл не відкриється — 🚚)
    showDelivery: true,
    deliveryDaysMin: 1,
    deliveryDaysMax: 2,
    deliveryDays: [0, 1, 2, 3, 4, 5, 6],
    onlyInStock: true,
    weekendFrom: { day: 5, hour: 15, minute: 0 },
    weekendTo:   { day: 0, hour: 12, minute: 0 },
    weekendMode: 'soft',
    targetSelectors: SC_ORDER_SELS,
    insertPosition: 'beforebegin',
    texts: {
      today: 'Відправимо сьогодні з Києва',
      tomorrow: 'Відправимо завтра з Києва',
      later: 'Відправимо {day} з Києва',
      delivery: 'Отримаєте орієнтовно {date}',
      countdown: 'Замовте протягом {time}, щоб відправити сьогодні',
      weekendMain: 'Отримаєте орієнтовно {date}',
      weekendSub: 'Замовлення з вихідних відправляємо {day}'
    }
  };

  var DAYS_ACC = [
    'в неділю', 'в понеділок', 'у вівторок', 'в середу',
    'в четвер', 'в п\u2019ятницю', 'в суботу'
  ];
  var MONTHS_GEN = [
    'січня', 'лютого', 'березня', 'квітня', 'травня', 'червня',
    'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'
  ];
  var WEEKDAY_MAP = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  // Старі браузери (вбудований браузер TikTok, старі iOS/Android) не знають
  // 'Europe/Kyiv' (перейменовано з 'Europe/Kiev' у 2022 р.) і кидають RangeError.
  // Тому пробуємо по черзі: Kyiv → Kiev → ручний розрахунок київського часу.
  var TZ_ALIASES = { 'Europe/Kyiv': 'Europe/Kiev', 'Europe/Kiev': 'Europe/Kyiv' };
  function makeDtf(tz) {
    try {
      var f = new Intl.DateTimeFormat('en-GB', {
        timeZone: tz,
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false
      });
      if (typeof f.formatToParts !== 'function') return null;
      f.formatToParts(new Date());
      return f;
    } catch (e) { return null; }
  }

  // Ручний київський час: UTC+2, літній UTC+3 (остання неділя березня 01:00 UTC
  // → остання неділя жовтня 01:00 UTC, як у ЄС)
  function lastSundayUTC(y, month) {
    var d = new Date(Date.UTC(y, month + 1, 0, 1, 0));
    d.setUTCDate(d.getUTCDate() - d.getUTCDay());
    return d.getTime();
  }
  function kyivManualNow() {
    var t = Date.now(), y = new Date(t).getUTCFullYear();
    var dst = t >= lastSundayUTC(y, 2) && t < lastSundayUTC(y, 9);
    var k = new Date(t + (dst ? 3 : 2) * 3600000);
    return {
      y: k.getUTCFullYear(), m: k.getUTCMonth() + 1, d: k.getUTCDate(),
      h: k.getUTCHours(), min: k.getUTCMinutes(),
      dow: k.getUTCDay()
    };
  }

  var dtf = null;                     // Intl.DateTimeFormat дорогий у створенні — один на сторінку
  var dtfFailed = false;
  function getNow() {
    if (!dtf && !dtfFailed) {
      dtf = makeDtf(CONFIG.timezone) || (TZ_ALIASES[CONFIG.timezone] && makeDtf(TZ_ALIASES[CONFIG.timezone]));
      if (!dtf) dtfFailed = true;
    }
    if (!dtf) return kyivManualNow();
    var parts = dtf.formatToParts(new Date());
    var o = {};
    parts.forEach(function (p) { o[p.type] = p.value; });
    return {
      y: +o.year, m: +o.month, d: +o.day,
      h: (+o.hour) % 24, min: +o.minute,
      dow: WEEKDAY_MAP[o.weekday]
    };
  }

  function weekMinutes(dow, h, m) {
    return ((dow + 6) % 7) * 1440 + h * 60 + m;
  }

  function dateKey(y, m, d) { return y + '-' + pad(m) + '-' + pad(d); }

  // Година, до якої відправляємо того ж дня: звичайна або зі скороченого дня
  function cutoffFor(now) {
    return CONFIG.shortDays[dateKey(now.y, now.m, now.d)] || { hour: CONFIG.cutoffHour, minute: CONFIG.cutoffMinute };
  }

  function isWeekendPeriod() {
    if (!CONFIG.weekendMode || !CONFIG.weekendFrom || !CONFIG.weekendTo) return false;
    var now = getNow();
    var cur = weekMinutes(now.dow, now.h, now.min);
    var f = CONFIG.weekendFrom, t = CONFIG.weekendTo;
    // скорочена п'ятниця: «вихідні» починаються з її години, а не з 15:00
    if (now.dow === f.day && CONFIG.shortDays[dateKey(now.y, now.m, now.d)]) {
      var c = cutoffFor(now);
      f = { day: f.day, hour: c.hour, minute: c.minute };
    }
    var from = weekMinutes(f.day, f.hour, f.minute);
    var to = weekMinutes(t.day, t.hour, t.minute);
    return from <= to ? (cur >= from && cur < to) : (cur >= from || cur < to);
  }

  function shouldHide() {
    return CONFIG.weekendMode === 'hide' && isWeekendPeriod();
  }

  function isWorkDay(dateUTC) {
    var key = dateKey(dateUTC.getUTCFullYear(), dateUTC.getUTCMonth() + 1, dateUTC.getUTCDate());
    return CONFIG.workDays.indexOf(dateUTC.getUTCDay()) !== -1 &&
           CONFIG.holidays.indexOf(key) === -1;
  }

  function calculate() {
    var now = getNow();
    var day = new Date(Date.UTC(now.y, now.m - 1, now.d));
    var minutesNow = now.h * 60 + now.min;
    var c = cutoffFor(now);
    var cutoff = c.hour * 60 + c.minute;

    if (isWorkDay(day) && minutesNow < cutoff) {
      var left = cutoff - minutesNow;
      return { offset: 0, minutesLeft: left, cutoff: c.hour + ':' + pad(c.minute), weekday: day.getUTCDay(), shipDate: new Date(day.getTime()) };
    }

    var offset = 0;
    do {
      day.setUTCDate(day.getUTCDate() + 1);
      offset++;
    } while (!isWorkDay(day) && offset < 14);

    return { offset: offset, weekday: day.getUTCDay(), shipDate: new Date(day.getTime()) };
  }

  function isDeliveryDay(d) {
    var days = CONFIG.deliveryDays;
    return !days.length || days.indexOf(d.getUTCDay()) !== -1;
  }

  function addDeliveryDays(from, n) {
    var d = new Date(from.getTime());
    var added = 0;
    while (added < n) {
      d.setUTCDate(d.getUTCDate() + 1);
      if (isDeliveryDay(d)) added++;
    }
    return d;
  }

  function formatRange(d1, d2) {
    var a = d1.getUTCDate(), b = d2.getUTCDate();
    var m1 = d1.getUTCMonth(), m2 = d2.getUTCMonth();
    if (d1.getTime() === d2.getTime()) return a + ' ' + MONTHS_GEN[m1];
    if (m1 === m2) return a + '\u2013' + b + ' ' + MONTHS_GEN[m1];
    return a + ' ' + MONTHS_GEN[m1] + ' \u2013 ' + b + ' ' + MONTHS_GEN[m2];
  }

  function buildText() {
    var r = calculate();
    var T = CONFIG.texts;
    var out = { main: '', lines: [] };

    var deliveryRange = '';
    if (CONFIG.showDelivery) {
      var min = CONFIG.deliveryDaysMin;
      var max = Math.max(min, CONFIG.deliveryDaysMax);
      deliveryRange = formatRange(
        addDeliveryDays(r.shipDate, min),
        addDeliveryDays(r.shipDate, max)
      );
    }

    if (CONFIG.weekendMode === 'soft' && isWeekendPeriod()) {
      var sub = T.weekendSub.replace('{day}', DAYS_ACC[r.weekday]);
      if (deliveryRange) {
        out.main = T.weekendMain.replace('{date}', deliveryRange);
        out.lines.push(sub);
      } else {
        out.main = sub;
      }
      return out;
    }

    if (r.offset === 0) out.main = T.today;
    else if (r.offset === 1) out.main = T.tomorrow;
    else out.main = T.later.replace('{day}', DAYS_ACC[r.weekday]);

    if (deliveryRange) {
      out.lines.push(T.delivery.replace('{date}', deliveryRange));
    }

    if (r.offset === 0 && r.minutesLeft <= CONFIG.countdownHours * 60) {
      var h = Math.floor(r.minutesLeft / 60);
      var m = r.minutesLeft % 60;
      var time = (h ? h + ' год ' : '') + m + ' хв';
      out.lines.push(T.countdown.replace('{time}', time));
    }
    return out;
  }

  // Той самий розрахунок використовує сторінка оформлення (блок 10)
  window.scShipText = buildText;
  // Сирий розрахунок відправки (offset, minutesLeft, weekday) — для верхньої стрічки (блок 47)
  window.scShipCalc = function () { var r = calculate(); r.weekend = isWeekendPeriod(); return r; };
  // Орієнтовна дата доставки (YYYY-MM-DD) для Google Customer Reviews (блок 12)
  window.scDeliveryDate = function () {
    var r = calculate();
    var d = addDeliveryDays(r.shipDate, Math.max(CONFIG.deliveryDaysMin, CONFIG.deliveryDaysMax));
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  };

  // Вартість доставки одразу на картці (до кошика): «Нова пошта ≈ 105 грн · від 3000 грн — безкоштовно».
  // Вага — з характеристик картки, ціна — зі schema.org; тариф «Київ → інші міста» (блок 11 рахує точніше за містом)
  var dlvLine = null;
  function deliveryLine() {
    if (dlvLine !== null) return dlvLine;
    var pm = document.querySelector('[itemprop="offers"] [itemprop="price"], .product-card__price [itemprop="price"]');
    var price = pm ? parseFloat(pm.getAttribute('content')) : 0;
    if (!price) return '';                                   // ціна ще не намальована — спробуємо наступного разу
    var kg = 0;
    [].some.call(document.querySelectorAll('tr'), function (tr) {
      if (tr.children.length === 2 && /^\s*вага\s*$/i.test(tr.children[0].textContent)) { kg = scKg(tr.children[1].textContent); return kg > 0; }
      return false;
    });
    var free = scNum(SC_NP.freeFrom).toLocaleString('uk-UA');
    if (price >= SC_NP.freeFrom) dlvLine = 'Доставка Новою поштою — <b>безкоштовно</b>';
    else {
      var p = scNpPrice(kg || SC_NP.defaultKg, price, false, 0);
      dlvLine = p ? 'Доставка Новою поштою ≈ ' + p + ' грн · від ' + free + ' грн — безкоштовно'
                  : 'Доставка Новою поштою за тарифами перевізника · від ' + free + ' грн — безкоштовно';
    }
    return dlvLine;
  }

  // Картка: логотип НП · крупно дата отримання · відправка · таймер до 15:00 · вартість доставки.
  // Оформлення (блок 10) і далі бере текст зі scShipText — там нічого не змінюється.
  function render(box) {
    var r = calculate();
    var T = CONFIG.texts;
    var weekend = CONFIG.weekendMode === 'soft' && isWeekendPeriod();
    var range = '';
    if (CONFIG.showDelivery) {
      var min = CONFIG.deliveryDaysMin, max = Math.max(min, CONFIG.deliveryDaysMax);
      range = formatRange(addDeliveryDays(r.shipDate, min), addDeliveryDays(r.shipDate, max));
    }
    var ship = weekend ? T.weekendSub.replace('{day}', DAYS_ACC[r.weekday])
      : r.offset === 0 ? T.today : r.offset === 1 ? T.tomorrow : T.later.replace('{day}', DAYS_ACC[r.weekday]);
    var title = range ? 'Отримаєте <span class="ship-info__date">' + range + '</span>' : ship;
    var lines = range ? [ship] : [];
    var timer = '';
    // з таймером рядок «Відправимо сьогодні з Києва» не дублюємо — він у самій плашці
    if (!weekend && r.offset === 0 && r.minutesLeft <= CONFIG.cardCountdownHours * 60) {
      var h = Math.floor(r.minutesLeft / 60), m = r.minutesLeft % 60;
      timer = '<div class="ship-info__timer' + (r.minutesLeft <= 60 ? ' ship-info__timer--hot' : '') + '">' +
        '<span aria-hidden="true">⏱</span> Замовте протягом <b>' + (h ? h + ' год ' : '') + m + ' хв</b> — відправимо сьогодні з Києва</div>';
      if (range) lines = [];
    }
    var dl = deliveryLine();
    var html =
      '<span class="ship-info__logo">' + (logoOk ? '<img src="' + CONFIG.logo + '" alt="Нова пошта" width="34" height="34">' : '<span class="ship-info__emoji" aria-hidden="true">🚚</span>') + '</span>' +
      '<div class="ship-info__body"><div class="ship-info__title">' + title + '</div>' +
      lines.map(function (l) { return '<div class="ship-info__sub">' + l + '</div>'; }).join('') +
      timer +
      (dl ? '<div class="ship-info__sub ship-info__cost">' + dl + '</div>' : '') +
      '</div>';
    // щохвилинне оновлення: не перемальовуємо без змін (зайві мутації будять спостерігачі блоків 1 і 5)
    if (box._scHtml !== html) {
      box.innerHTML = html; box._scHtml = html;
      var img = box.querySelector('.ship-info__logo img');
      if (img) img.onerror = function () { logoOk = false; box._scHtml = ''; render(box); };
    }
  }
  var logoOk = !!CONFIG.logo;

  function isMulti(el) {
    var cs = window.getComputedStyle(el);
    var d = cs.display;
    if (d === 'grid' || d === 'inline-grid') return true;
    return (d === 'flex' || d === 'inline-flex') && cs.flexDirection.indexOf('row') === 0;
  }

  function outOfRow(el) {
    var node = el, p;
    while ((p = node.parentElement) && p !== document.body) {
      if (!isMulti(p)) break;
      node = p;
    }
    return node;
  }

  function findRow(el) {
    var n = el, i = 0;
    while ((n = n.parentElement) && i++ < 8) {
      if (isMulti(n)) return n;
    }
    return null;
  }

  function findTarget() {
    var pos = CONFIG.insertPosition;
    for (var i = 0; i < CONFIG.targetSelectors.length; i++) {
      var el = document.querySelector(CONFIG.targetSelectors[i]);
      if (el) {
        if (pos === 'beforebegin' || pos === 'afterend') el = outOfRow(el);
        return { el: el, pos: pos };
      }
    }
    var btns = document.querySelectorAll('button, a, input[type="button"], input[type="submit"]');
    for (var j = 0; j < btns.length; j++) {
      var label = (btns[j].textContent || btns[j].value || '').trim();
      if (/^(купити|в кошик|до кошика|придбати)/i.test(label)) {
        var row = findRow(btns[j]);
        var base = row ? outOfRow(row) : (btns[j].parentElement || btns[j]);
        return { el: base, pos: 'beforebegin' };
      }
    }
    return null;
  }

  function isInStock() {
    if (!CONFIG.onlyInStock) return true;
    var a = document.querySelector('[itemprop="availability"]');
    if (!a) return true;
    var v = a.getAttribute('href') || a.getAttribute('content') || '';
    return /InStock/i.test(v);
  }

  var CSS =
    '#ship-info{box-sizing:border-box;width:100%;flex:0 0 100%;clear:both;margin:12px 0;padding:12px 14px;border-radius:10px;' +
    'background:#f6faf6;border:1px solid #cfe5cf;font-size:14px;line-height:1.4;display:flex;align-items:center;gap:14px}' +
    '#ship-info .ship-info__logo{flex:0 0 34px;width:34px;height:34px;display:flex;align-items:center;justify-content:center}' +
    '#ship-info .ship-info__logo img{width:34px;height:34px;display:block;object-fit:contain}' +
    '#ship-info .ship-info__emoji{font-size:24px;line-height:1}' +
    '#ship-info .ship-info__body{flex:1;min-width:0}' +
    '#ship-info .ship-info__title{font-size:16px;font-weight:700;color:#1a1a1a}' +
    '#ship-info .ship-info__date{color:#1a7f37}' +
    '#ship-info .ship-info__sub{font-size:13px;color:#555;margin-top:2px}' +
    '#ship-info .ship-info__cost{color:#777}' +
    '#ship-info .ship-info__timer{display:inline-block;margin:6px 0 2px;padding:4px 10px;border-radius:14px;background:#fff4e0;' +
    'border:1px solid #f5c26b;color:#7a4b00;font-size:13px}' +
    '#ship-info .ship-info__timer--hot{background:#ffe8e6;border-color:#f19a92;color:#a0251a}';

  function removeBox() {
    var box = document.getElementById('ship-info');
    if (box && box.parentNode) box.parentNode.removeChild(box);
  }

  function mount() {
    if (shouldHide()) { removeBox(); return; }
    var existing = document.getElementById('ship-info');
    if (existing && document.body.contains(existing)) return;
    if (!document.querySelector('.product[itemtype*="schema.org/Product"]')) return;
    if (!isInStock()) return;

    var target = findTarget();
    if (!target) return;

    scStyle('ship-info-style', CSS);
    var box = document.createElement('div');
    box.id = 'ship-info';
    render(box);
    target.el.insertAdjacentElement(target.pos, box);
  }

  function init() {
    var safeMount = scSafe(1, mount);
    safeMount();

    var timer;
    new MutationObserver(function () {
      clearTimeout(timer);
      timer = setTimeout(safeMount, 200);
    }).observe(document.body, { childList: true, subtree: true });

    setInterval(scSafe(1, function () {
      if (shouldHide()) { removeBox(); return; }
      var box = document.getElementById('ship-info');
      if (box) render(box);
      else mount();
    }), 60000);
  }

  scReady(scSafe(1, init));
});


/* =====================================================================
 * 2. Картка ДБЖ для роутера без БП у комплекті → пропонуємо БП 12 В 2/3 А
 *    (10.12.2026 картки БП прибирали за статистикою — власник попросив повернути)
 * ===================================================================== */
scModule(2, function () {
  'use strict';

  var CFG = {
    picks: [
      { url: '/blok-zhyvlennia-krf-1202ps-kraft-12v-2a/', note: '2 А — для більшості роутерів' },
      { url: '/blok-zhyvlennia-krf-1203ps-kraft-12v-3a/', note: '3 А — із запасом: живить роутер і заряджає ДБЖ одночасно' }
    ],
    allUrl: '/bloky-zhyvlennia-12-24-48v/filter/presence=1;tipVikonannja=6;vixdnaNapruga=1;vixdniyStrum=8,11/'
  };

  var C = scBem('sc-psu');
  var CSS = scPickCss('sc-psu', C) +
    '#sc-psu a.sc-psu__all{display:inline-block;margin-top:10px;font-size:13px;color:#2b7de9;text-decoration:none}' +
    '#sc-psu a.sc-psu__all:hover{text-decoration:underline}';

  var langPrefix = SC_LANG;
  var features = scFeatures, get = scGet;

  function needsPsu() {
    var f = features();
    var type = get(f, /^тип (пристрою|устройства)$/);
    if (!/безперебійн|бесперебойн/i.test(type)) return false;

    var vin = get(f, /^вхідна напруга$|^входное напряжение$/);
    if (!/dc|12\s?(в|v)/i.test(vin) || /220|230|240/.test(vin)) return false;

    var title = scH1();
    if (/з блоком живлення|с блоком питания/i.test(title)) return false;

    var desc = scDesc();
    var kit = (desc.match(/Комплектаці[^.]{0,200}/i) || [''])[0];
    if (/блок живлення (не входить|окремо)|без блока живлення|блок питания не входит/i.test(desc)) return true;
    if (/блок живлення|блок питания|адаптер/i.test(kit)) return false;
    return true;
  }

  // тут ховаємо лише «немає»; «під замовлення» показуємо (на відміну від блоків 3 і 19)
  function loadProduct(pick) {
    return scPickLoad(pick, function (p) { return !/немає|нет в наличии/i.test(p.avail); });
  }

  function init() {
    if (document.getElementById('sc-psu')) return;
    var anchor = scAnchor();
    if (!anchor || !needsPsu()) return;

    scStyle('sc-psu-style', CSS);
    var box = document.createElement('div');
    box.id = 'sc-psu';
    box.innerHTML =
      '<div class="sc-psu__title">⚡ Блок живлення не входить у комплект</div>' +
      '<div class="sc-psu__text">Для роботи ДБЖ потрібен адаптер 12 В на 2–3 А. Якщо старий БП роутера має менший струм — краще взяти новий.</div>' +
      '<div class="sc-psu__list"></div>' +
      '<a class="sc-psu__all" href="' + langPrefix + CFG.allUrl + '">Усі блоки живлення 12 В 2–3 А →</a>';
    anchor.parentNode.insertBefore(box, anchor.nextSibling);

    var list = box.querySelector('.sc-psu__list');
    scNear(box, function () { Promise.all(CFG.picks.map(loadProduct)).then(function (items) {
      items.filter(Boolean).forEach(function (p) { list.appendChild(scItem(p, C)); });
      if (!list.children.length) list.remove();
    }); });
  }

  scInit(2, init);
});


/* =====================================================================
 * 3. Картки інверторів і ДБЖ 12-24V → підбір АКБ
 *    + з 24.11.2026 навпаки: картка АКБ → «До яких ДБЖ / інверторів підходить» (#sc-akbfit),
 *      за тими самими правилами (cfgFor), пристрої в наявності з індексу пошуку
 * ===================================================================== */
scModule(3, function () {
  'use strict';

  // Кандидати йдуть у порядку пріоритету; показуються перші MAX, що є в наявності.
  var MAX = 3;
  var P = {
    // Інвертори
    inv12: [
      { url: '/akumuliatorna-batareia-12.8v-100ah-lifepo4-cyclen/' },
      { url: '/akumuliatorna-batareia-lfp-12v100ah-lifepo4-trinix-litii-zalizo-fosfatna/', maxA: 50, note: 'Розряд до 50 А — навантаження до ≈ 550 Вт' },
      { url: '/akumuliatorna-batareia-litime-lifepo4-12v100ah-xtramini-bluetooth-l12v100-100-xtra-mini-bt-4-a55-litime/' },
      { url: '/akumuliatorna-batareia-power-queen-lifepo4-12v100ah-low-temp-p12v100-100-ltp-4-a100-power-queen/' }
    ],
    inv24: [
      { url: '/akumuliatorna-batareia-sk-25.6v100ah-li-sun-series-lifepo4-sako/' },
      { url: '/akumuliatorna-batareia-power-queen-lifepo4-24v100ah-bluetooth-p24v100-100-basic-bt-8-a160-power-queen/' },
      { url: '/akumuliatorna-batareia-litii-zalizo-fosfatna-z-bluetooth-25-6v-100a-hod-lifepo4-litime-l24/' },   // LiTime L24V100 BT (24309)
      { url: '/akumuliatorna-batareia-100-ah-24v-tlfp-24100-ultra-lifepo4-trinix/' }
    ],
    inv48: [
      { url: '/akumuliatorna-batareia-lv-bat-w5.12ac-51.2v-100ah-lithium-valley/' },
      { url: '/akumuliatorna-batareia-litime-lifepo4-51.2v100ah-communication-l51.2v100-100-com-16-s3u-litime/' },
      { url: '/akumuliatorna-batareia-power-queen-lifepo4-51.2v100ah-communication-p51.2v100-100-com-16-s3u-power-queen/' },
      { url: '/akumuliatorna-batareia-v10-classic-voltsmile/' }
    ],
    // ДБЖ 12-24V: відсік під АКБ 7 А·год
    ups7lead: [
      { url: '/akumuliatorna-batareia-12v7.2ah-20hr-trinix-svyntsevo-kyslotna/' },
      { url: '/akumuliatorna-batareia-12v9ah-20hr-trinix-super-charge-svyntsevo-kyslotna/', note: '9 А·год — той самий розмір, що й 7 А·год' },
      { url: '/akumuliatorna-batareia-12v7.2ah-20hr-kraft-svyntsevo-kyslotna/' },
      { url: '/akumuliatorna-batareia-12v7ah-20hr-f2-kraft-svyntsevo-kyslotna/' },
      { url: '/akumuliatorna-batareia-tgl12v7.2ah-20hr-trinix-gel/' },
      { url: '/akumuliatorna-batareia-tgl12v9ah-20hr-trinix-gel-super-charge/', note: '9 А·год — той самий розмір, що й 7 А·год' }
    ],
    ups7lfp: [
      { url: '/akumuliatorna-batareia-litii-zalizo-fosfatna-12.8v-9.2ahod-trinix-tlfp-1209-ultra-lifepo4/', note: 'LiFePO4: легша і служить довше. Джампер ДБЖ — на 14,4 В', maxOut: 9.2 },
      { url: '/akumuliatorna-batareia-lfp-12v6ah-lifepo4-trinix-litii-zalizo-fosfatna/', note: 'LiFePO4: легша і служить довше. Джампер ДБЖ — на 14,4 В', maxOut: 6, maxChg: 3 }
    ],
    // ДБЖ 12-24V: відсік під АКБ 18 А·год
    ups18lead: [
      { url: '/akumuliatorna-batareia-12v18ah-20hr-trinix-svyntsevo-kyslotna/' },
      { url: '/akumuliatorna-batareia-tgl12v18ah-20hr-trinix-gel/' }
    ],
    ups18lfp: [
      { url: '/akumuliatorna-batareia-18-ah-12v-tlfp-1218-ultra-lifepo4-trinix/', note: 'LiFePO4: легша і служить довше. Джампер ДБЖ — на 14,4 В', maxOut: 18 }
    ]
  };
  var LINKS = {
    leadAll: { text: 'Усі AGM та GEL акумулятори →', url: '/akumuliatory-dlia-dbzh/filter/tipAkumuljatora=2,4/' },
    lfpAll:  { text: 'Усі LiFePO4 акумулятори →',    url: '/akumuliatory-dlia-dbzh/filter/tipAkumuljatora=3/' },
    cables:  { text: 'Кабелі для з’єднання АКБ →',  url: '/avtonomne-zhyvlennia/filter/tipPristrou=85/' }
  };

  var C = scBem('sc-akb');
  C.links = 'sc-akb__links';
  var CSS = scPickCss('sc-akb', C);

  var langPrefix = SC_LANG;
  var features = scFeatures, get = scGet;

  // 24.11.2026: дані пристрою (інвертор / ДБЖ 12-24V) окремо від правил підбору (cfgFor) —
  // ті самі правила працюють в обидва боки: на картці ДБЖ / інвертора → АКБ, на картці АКБ → ДБЖ / інвертори.
  // Тут — з характеристик відкритої сторінки; devFromName нижче — з назви товару в індексі пошуку.
  function readDev() {
    var f = features();
    var type = get(f, /^тип (пристрою|устройства)$/);
    var title = scH1();
    var desc = scDesc();

    // --- Інвертор ---
    if (/інвертор|инвертор/i.test(type)) {
      if (/вбудован/i.test(title)) return null;
      var bat = get(f, /^напруга акумуляторної батареї$/);
      var nums = (bat.match(/\d+(\.\d+)?/g) || []).map(parseFloat);
      if (!nums.length || Math.max.apply(null, nums) > 70) return null;
      var v = Math.max.apply(null, nums);
      // 18.11.2026: АКБ 100 А·год віддає не більше 100 А (BMS) — для потужного інвертора однієї замало.
      // Струм від АКБ: «Струм розряду» інвертора з характеристик, інакше потужність / ККД 0,9 / напруга АКБ.
      var vn = v <= 14 ? 12.8 : v <= 30 ? 25.6 : 51.2;
      var pw = scNum(get(f, /^потужність, вт$/));
      if (!pw) { var pm = get(f, /^потужність$/).match(/(\d+(?:[.,]\d+)?)\s*(кВт|Вт)(?!.*(?:кВт|Вт))/); if (pm) pw = parseFloat(pm[1].replace(',', '.')) * (pm[2] === 'кВт' ? 1000 : 1); }
      var amp = scNum(get(f, /^струм розряду$/)) || (pw ? pw / 0.9 / vn : 0);
      return { inv: true, v: v, vn: vn, amp: amp };
    }

    // --- ДБЖ 12-24V (бокс або плата) ---
    var board = /плата/i.test(type) || /^плата/i.test(title.trim()) || /PSU-\S*DIN/i.test(title);
    if (/безперебійн|бесперебойн/i.test(type) && /PSU-/i.test(title) &&
        (board || /купується окремо|не входить|підключається окремо/i.test(desc))) {
      var cap = get(f, /^ємність акумулятора$/);
      return {
        ups: true, board: board,
        lfp: /LiFePO4/i.test(title) || /літій-залізо-фосфатні/i.test(desc),
        two: /2\s*шт/i.test(cap),
        slot: parseFloat(cap) || parseFloat((desc.match(/12 В \/ (\d+) А·год/) || [])[1]) || 0,
        iout: scNum(get(f, /^вихідний струм$/)),
        fastChg: /\((MH|PH|BH)\)/i.test(title)
      };
    }
    return null;
  }

  // Пристрій з назви в індексі пошуку (назви на сайті однакові за шаблоном):
  //   «ДБЖ Kraft PSU-1205LED(P) 12V 5A, пластиковий бокс, під АКБ 7Ah», «Плата ДБЖ … на DIN-рейку»,
  //   «Гібридний однофазний інвертор 6kW 48V Deye …», «Інвертор з функцією ДБЖ Kraft KRF-AVR1000VA/800W-12V …»
  function devFromName(it) {
    var n = it.n, m;
    if (/інвертор/i.test(n)) {
      if (/мікроінвертор|вбудован|високовольт|\bHV\b/i.test(n)) return null;
      var vs = (n.match(/\b\d+(?:\.\d+)?V\b/g) || []).map(parseFloat).filter(function (x) { return x <= 70; });
      if (!vs.length) return null;
      var v = Math.max.apply(null, vs), vn = v <= 14 ? 12.8 : v <= 30 ? 25.6 : 51.2;
      // потужність: «6kW», «6.2kW», «/800W», «/1.5kW» — береться остання (у «6.5KVA 6200W» — Вт, не ВА)
      var pw = 0, re = /(\d+(?:\.\d+)?)\s*(kW|W)\b/gi;
      while ((m = re.exec(n))) pw = parseFloat(m[1]) * (/k/i.test(m[2]) ? 1000 : 1);
      return { inv: true, v: v, vn: vn, amp: pw ? pw / 0.9 / vn : 0, pw: pw };
    }
    if (/PSU-/i.test(n) && /^(?:ДБЖ|Плата)/i.test(n)) {
      var board = /^Плата/i.test(n) || /PSU-\S*DIN/i.test(n);
      var slot = parseFloat((n.match(/під АКБ\s*(\d+(?:\.\d+)?)\s*Ah/i) || [])[1]) || 0;
      if (!board && !slot) return null;
      var iout = parseFloat((n.match(/\b\d+V\s+(\d+(?:\.\d+)?)A\b/) || [])[1]) || 0, v24 = /\b24V\b/.test(n);
      return {
        ups: true, board: board, lfp: /LiFePO4/i.test(n), slot: slot, v24: v24, iout: iout,
        // «Ємність акумулятора: … (2 шт.)» на сторінках (перевірено 24.11.2026): усі боксові ДБЖ 24 В
        // і ДБЖ 12 В / 20 А (PSU-1220LED, PSU-1220/16CH) — у назві цього немає
        two: !!slot && (v24 || iout >= 20),
        fastChg: /\((MH|PH|BH)\)/i.test(n)
      };
    }
    return null;
  }

  // Правила підбору АКБ до пристрою: список кандидатів (P) + фільтри сумісності
  function cfgFor(d) {
    if (d.inv) {
      var v = d.v, vn = d.vn, amp = d.amp;
      var need = amp ? Math.ceil(amp / 100 - 0.02) : 1;
      var more = need > 1
        ? ' Одна АКБ 100 А·год віддає до 100 А — це до ≈ ' + String(Math.round(vn * 100 * 0.9 / 100) / 10).replace('.', ',') +
          ' кВт навантаження. Щоб інвертор працював на повну потужність, потрібно щонайменше ' + need + ' такі АКБ паралельно (або одна більшої ємності).'
        : '';
      var fitA = function (list) { return list.filter(function (b) { return !b.maxA || !amp || amp <= b.maxA; }); };
      if (v <= 14) return {
        list: fitA(P.inv12), links: [LINKS.lfpAll, LINKS.cables], need: need,
        title: 'Підберіть акумулятор 12 В',
        text: 'Інвертор працює від АКБ 12 В. LiFePO4 12,8 В / 100 А·год ≈ 1,28 кВт·год запасу.' + more
      };
      if (v <= 30) return {
        list: fitA(P.inv24), links: [LINKS.lfpAll, LINKS.cables], need: need,
        title: 'Підберіть акумулятор 24 В',
        text: 'Потрібна АКБ 24 В: LiFePO4 25,6 В або дві однакові АКБ 12 В, з’єднані послідовно.' + more
      };
      return {
        list: fitA(P.inv48), links: [LINKS.lfpAll, LINKS.cables], need: need,
        title: 'Підберіть акумулятор 48 В',
        text: 'Потрібна АКБ 48 В (LiFePO4 51,2 В). Для роботи з BMS перевірте, чи є батарея у списку сумісності інвертора — підкажемо.' + more
      };
    }

    var board = d.board, lfp = d.lfp, slot = d.slot, list, links;
    if (board && !slot) {
      list = lfp
        ? [P.ups7lead[0], P.ups7lfp[0], P.ups18lfp[0], P.ups18lead[0], P.ups7lead[1]]
        : [P.ups7lead[0], P.ups7lead[1], P.ups18lead[0]].concat(P.ups7lead.slice(2), P.ups18lead.slice(1));
    } else if (slot >= 15) {
      list = lfp ? P.ups18lead.concat(P.ups18lfp) : P.ups18lead;
    } else {
      list = lfp ? [P.ups7lead[0], P.ups7lfp[0], P.ups7lead[1], P.ups7lfp[1]].concat(P.ups7lead.slice(2)) : P.ups7lead;
    }
    links = lfp ? [LINKS.leadAll, LINKS.lfpAll] : [LINKS.leadAll];
    // 18.11.2026: LiFePO4 з малим струмом розряду / заряду не радимо до ДБЖ, який бере чи дає більше
    // (TLFP-1209 — до 9,2 А, LFP 12V6Ah — розряд до 6 А, заряд до 3 А; ДБЖ (MH)/(PH)/(BH) заряджають до 4 А)
    var iout = d.iout, fastChg = d.fastChg;
    list = list.filter(function (b) { return !(b.maxOut && iout > b.maxOut) && !(b.maxChg && fastChg); });

    var text = board && !slot
      ? 'Плата ставиться на DIN-рейку, акумулятор 12 В розміщується поруч — ємність обирайте під навантаження.'
      : 'У боксі є місце під АКБ 12 В / ' + slot + ' А·год' + (d.two ? ' — потрібно 2 шт.' : '') + '.';
    if (lfp) text += ' Підтримує свинцево-кислотні та LiFePO4 АКБ.';
    else text += ' Підходять свинцево-кислотні АКБ (AGM або GEL).';

    return { list: list, links: links, title: '🔋 Акумулятор не входить у комплект', text: text, slot: slot, lfp: lfp };
  }

  function detect() { var d = readDev(); return d && cfgFor(d); }

  function loadProduct(pick) { return scPickLoad(pick, scAvailOk); }

  // Завантажуємо кандидатів по 3 і зупиняємось, щойно набрали max у наявності
  function pickInStock(list, cb, max) {
    max = max || MAX;
    var found = [], i = 0;
    (function next() {
      if (found.length >= max || i >= list.length) return cb(found.slice(0, max));
      var batch = list.slice(i, i + 3); i += 3;
      Promise.all(batch.map(loadProduct)).then(function (res) {
        res.forEach(function (p) { if (p && found.length < max) found.push(p); });
        next();
      });
    })();
  }

  /* ---------- 24.11.2026: картка АКБ → «Підходить до» (ДБЖ 12-24V та інвертори) ----------
   * Показується лише на АКБ, які блок 3 сам пропонує хоч до одного пристрою (є в списках P).
   * Пристрої — з індексу пошуку (блок 37) у наявності; для кожного той самий cfgFor, що й на його
   * картці: АКБ підходить, якщо вона є в його списку після всіх фільтрів (струм, LiFePO4, розмір відсіку).
   * Без пристроїв, які вже є в штатних «Комплектах» Хорошопа на цій сторінці. До REV_MAX у наявності.
   * Перевірка з консолі: SC_AKBFIT_TEST('/url-акумулятора/') → список пристроїв і підписів. */
  var REV_MAX = 4;
  var REV_LINKS = {
    ups: { text: 'Усі ДБЖ 12-24V →', url: '/dbzh-12-24v/' },
    inv: { text: 'Усі інвертори →',  url: '/invertory-dlia-soniachnykh-panelei/2335/' }
  };
  function batPath() {
    var p = location.pathname;
    return SC_LANG && p.indexOf(SC_LANG + '/') === 0 ? p.slice(SC_LANG.length) : p;
  }
  function inP(u) {
    for (var k in P) for (var i = 0; i < P[k].length; i++) if (P[k][i].url === u) return true;
    return false;
  }
  // пристрої з індексу, до яких підходить АКБ u: [{ it, d, note }]
  function fitsFor(items, u, all) {
    var out = [];
    items.forEach(function (it) {
      if (!all && !it.s) return;
      var d = devFromName(it);
      if (!d) return;
      var cfg = cfgFor(d), b = null;
      for (var i = 0; i < cfg.list.length; i++) if (cfg.list[i].url === u) { b = cfg.list[i]; break; }
      if (!b) return;
      out.push({ it: it, d: d, note: revNote(d, cfg, b) });
    });
    // порядок: ДБЖ у боксі під цю АКБ → плати / DIN (АКБ поруч) → де потрібно 2 АКБ (24 В, 20 А) → інвертори;
    // усередині — дешевші першими
    function rank(x) { return x.d.inv ? 3 : x.d.two || x.d.v24 ? 2 : x.d.slot ? 0 : 1; }
    out.sort(function (a, b) { return rank(a) - rank(b) || a.it.p - b.it.p; });
    return out;
  }
  function revNote(d, cfg, b) {
    var t;
    // кількість АКБ для інвертора тут не пишемо: на його картці вона рахується від «Струму розряду» з
    // характеристик, а в назві його немає (оцінка за потужністю: Megarevo 05KL1D — 108 А проти 100 А на сторінці).
    // Тому й «кілька» — лише з запасом, від 120 А за оцінкою (звірено з усіма інверторами 24.11.2026)
    if (d.inv) return 'Інвертор ' + d.v + ' В' + (d.amp > 120 ? ' — на повну потужність потрібно кілька таких АКБ паралельно' : '');
    t = d.board && !d.slot ? 'АКБ ставиться поруч з ДБЖ' : 'Бокс під АКБ ' + d.slot + ' А·год';
    if (d.two) t += ' — потрібно 2 такі АКБ';
    else if (d.v24) t += ' · ДБЖ 24 В — потрібно 2 такі АКБ послідовно';
    if (/джампер/i.test(b.note || '')) t += ' · джампер — на 14,4 В';
    return t;
  }
  // товари з посиланнями в штатних «Комплектах» Хорошопа (той самий ДБЖ уже запропоновано з АКБ)
  function kitUrls() {
    var have = {};
    [].forEach.call(document.querySelectorAll('.product-set__block a[href]'), function (x) {
      var h = (x.getAttribute('href') || '').replace(/^https?:\/\/[^/]+/, '').replace(/[?#].*$/, '');
      if (SC_LANG && h.indexOf(SC_LANG + '/') === 0) h = h.slice(SC_LANG.length);
      if (h.length > 1) have[h] = 1;
    });
    return have;
  }
  window.SC_AKBFIT_TEST = function (u, all) {
    var api = window.scSearchApi;
    if (!api) return 'немає пошуку';
    var items = api.items();
    if (!items.length) { api.load(function () {}); return 'індекс ще вантажиться'; }
    if (!inP(u)) return 'цієї АКБ немає в списках блоку 3';
    return fitsFor(items, u, all).map(function (x) { return (x.it.s ? '+ ' : '- ') + x.it.n.slice(0, 70) + ' — ' + x.note; });
  };

  function initRev(anchor) {
    if (document.getElementById('sc-akbfit')) return;
    var u = batPath();
    if (!inP(u)) return;
    var api = window.scSearchApi;
    if (!api) return;

    scStyle('sc-akbfit-style', scPickCss('sc-akbfit', C));   // ті самі класи sc-akb__*, але під #sc-akbfit
    var box = document.createElement('div');
    box.id = 'sc-akbfit';
    box.innerHTML = '<div class="sc-akb__title"></div><div class="sc-akb__text"></div><div class="sc-akb__list"></div><div class="sc-akb__links"></div>';
    box.style.display = 'none';                         // показуємо, коли знайдено хоч один пристрій
    anchor.parentNode.insertBefore(box, anchor.nextSibling);

    scNear(box, function () { api.load(scSafe(3, function () {
      var kits = kitUrls();
      var fits = fitsFor(api.items(), u).filter(function (x) { return !kits[x.it.u]; });
      if (!fits.length) return box.remove();
      var notes = {};
      fits.forEach(function (x) { notes[x.it.u] = x.note; });
      var hasUps = fits.some(function (x) { return x.d.ups; }), hasInv = fits.some(function (x) { return x.d.inv; });
      box.querySelector('.sc-akb__title').textContent = hasUps && !hasInv ? '🔌 До яких ДБЖ підходить цей акумулятор'
        : !hasUps ? '🔌 До яких інверторів підходить цей акумулятор' : '🔌 До чого підходить цей акумулятор';
      box.querySelector('.sc-akb__text').textContent = hasInv && !hasUps
        ? 'Інвертори в наявності, до яких ми самі радимо цю АКБ. Сумісність BMS з інвертором уточнюйте — підкажемо.'
        : 'Моделі в наявності, до яких ми самі радимо цю АКБ: вона поміщається у відсік і підходить за струмом заряду.';
      var linksEl = box.querySelector('.sc-akb__links');
      [hasUps && REV_LINKS.ups, hasInv && REV_LINKS.inv].forEach(function (l) {
        if (!l) return;
        var a = document.createElement('a'); a.href = SC_LANG + l.url; a.textContent = l.text; linksEl.appendChild(a);
      });
      var listEl = box.querySelector('.sc-akb__list');
      // наявність і ціна — зі сторінки пристрою (свіжіше за індекс), як у прямому підборі
      pickInStock(fits.map(function (x) { return { url: x.it.u, note: notes[x.it.u] }; }), function (items) {
        if (!items.length) return box.remove();
        items.forEach(function (p) { listEl.appendChild(scItem(p, C)); });
        box.style.display = '';
      }, REV_MAX);
    })); });
  }

  function init() {
    if (document.getElementById('sc-akb')) return;
    var anchor = scAnchor();
    if (!anchor) return;
    var cfg = detect();
    if (!cfg) return initRev(anchor);

    scStyle('sc-akb-style', CSS);
    var box = document.createElement('div');
    box.id = 'sc-akb';
    box.innerHTML = '<div class="sc-akb__title"></div><div class="sc-akb__text"></div><div class="sc-akb__list"></div><div class="sc-akb__links"></div>';
    box.querySelector('.sc-akb__title').textContent = cfg.title;
    box.querySelector('.sc-akb__text').textContent = cfg.text;
    var linksEl = box.querySelector('.sc-akb__links');
    cfg.links.forEach(function (l) {
      var a = document.createElement('a'); a.href = langPrefix + l.url; a.textContent = l.text; linksEl.appendChild(a);
    });
    var after = document.getElementById('sc-psu') || anchor;
    after.parentNode.insertBefore(box, after.nextSibling);

    var listEl = box.querySelector('.sc-akb__list');
    scNear(box, function () { pickInStock(cfg.list, function (items) {
      items.forEach(function (p) { listEl.appendChild(scItem(p, C)); });
      if (!listEl.children.length) listEl.remove();
      // Для калькулятора автономності (блок 8): ті самі сумісні АКБ у наявності
      if (cfg.slot !== undefined) {
        window.scAkb = { items: items, slot: cfg.slot, lfp: cfg.lfp };
        document.dispatchEvent(new CustomEvent('sc-akb'));
      }
    }); });
  }

  scInit(3, init);
});


/* =====================================================================
 * 4. Сторінка «Ваше замовлення отримано» → кнопка підтвердження в Telegram
 * ===================================================================== */
scModule(4, function () {
  'use strict';
  if (!/checkout.*complete|complete.*order/i.test(location.pathname)) return;

  // Номер замовлення: «замовлення №123», «Номер замовлення: 123», «№ 123» (мобільна тема пише інакше)
  function findNum() {
    var t = (document.body && document.body.innerText) || '';
    var m = t.match(/замовлен\S*\s*(?:№|#|N\s*[o°]?)?\s*(\d{3,10})/i) ||
            t.match(/номер\S*\s*(?:вашого\s*)?замовлен\S*\s*[:№#]?\s*(\d{3,10})/i) ||
            t.match(/№\s*(\d{4,10})/);
    return m ? m[1] : null;
  }

  // Перший ВИДИМИЙ h1; у мобільній темі h1 немає — тоді напис «Ваше замовлення отримано»
  function anchor() {
    var hs = document.querySelectorAll('h1');
    for (var i = 0; i < hs.length; i++) if (hs[i].offsetParent !== null) return hs[i];
    var els = document.querySelectorAll('h2,h3,div,p,span,strong');
    for (var j = 0; j < els.length; j++) {
      var e = els[j];
      if (e.children.length === 0 && e.offsetParent !== null &&
          /^\s*ваше замовлення отримано/i.test(e.textContent)) return e;
    }
    return null;
  }

  // Ширина — як у картки замовлення під блоком (на десктопі вона вужча за 1100 px)
  function fitWidth(box) {
    var next = box.nextElementSibling;
    while (next && !next.offsetWidth) next = next.nextElementSibling;
    if (next && next.offsetWidth > 200) box.style.maxWidth = next.offsetWidth + 'px';
  }

  function inject() {
    if (document.getElementById('sc-tg')) return true;
    var num = findNum();
    if (!num) return false;

    var msg = 'Добрий день! Підтверджую замовлення №' + num + ' на сайті SafeCity.';
    var btn = 'display:inline-flex;align-items:center;justify-content:center;gap:6px;flex:1 1 180px;max-width:240px;' +
              'color:#fff;text-decoration:none;padding:12px 16px;border-radius:10px;font-size:16px;font-weight:600;box-sizing:border-box';
    var box = document.createElement('div');
    box.id = 'sc-tg';
    box.style.cssText = 'margin:0 0 24px;padding:18px;border:1px solid #d6ecf8;border-radius:12px;background:#f3faff;text-align:center;max-width:1100px;box-sizing:border-box';
    box.innerHTML =
      '<div style="font-size:17px;font-weight:600;margin-bottom:6px">Підтвердіть замовлення №' + num + ' в один клік</div>' +
      '<div style="font-size:14px;color:#555;margin-bottom:14px">Без дзвінка менеджера — оберіть зручний месенджер</div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center">' +
        '<a href="https://t.me/' + SC_TG_BOT + '?start=order_' + num + '" target="_blank" rel="noopener" style="' + btn + ';background:#2AABEE">✈️ Telegram</a>' +
        '<a href="viber://chat?number=%2B' + SC_PHONE + '&draft=' + encodeURIComponent(msg) + '" style="' + btn + ';background:#7360F2">📞 Viber</a>' +
        '<a href="https://wa.me/' + SC_PHONE + '?text=' + encodeURIComponent(msg) + '" target="_blank" rel="noopener" style="' + btn + ';background:#25D366">💬 WhatsApp</a>' +
      '</div>';

    var h1 = anchor();
    if (h1 && h1.parentNode) h1.parentNode.insertBefore(box, h1.nextSibling);
    else (document.querySelector('main') || document.body).prepend(box);
    fitWidth(box);
    window.addEventListener('resize', function () { fitWidth(box); });
    return true;
  }

  function start() {
    if (inject()) return;
    // inject() читає body.innerText (перерахунок макета) — не частіше ніж раз на 100 мс, а не на кожну мутацію
    var t = 0, done = false;
    var obs = new MutationObserver(function () {
      if (t || done) return;
      t = setTimeout(scSafe(4, function () { t = 0; if (!done && inject()) { done = true; obs.disconnect(); } }), 100);
    });
    obs.observe(document.body, { childList: true, subtree: true });
    setTimeout(function () { done = true; obs.disconnect(); }, 60000);
  }

  scReady(scSafe(4, start));
});


/* =====================================================================
 * 5. Кошик і оформлення → прогрес до безкоштовної доставки (від 3000 грн)
 * ===================================================================== */
scModule(5, function () {
  'use strict';

  /* ================= НАСТРОЙКИ ================= */
  var CONFIG = {
    threshold: 3000,                      // бесплатная доставка от этой суммы (грн)
    cartSelector: '#cart',                // окно корзины
    totalSelector: '.j-total-sum',        // элемент с итоговой суммой внутри корзины
    // Перед каким элементом вставлять блок (берётся первый найденный):
    // .cart-summary / .cart-footer - корзина на десктопе,
    // .order-details__cost - страница оформления заказа в мобильной версии,
    // .order-summary - страница оформления заказа на десктопе.
    // Если ничего не найдено, блок вставляется прямо перед итоговой суммой.
    insertBeforeSelectors: ['.cart-summary', '.order-details__cost', '.order-summary', '.cart-footer'],
    texts: {
      remaining: 'До безкоштовної доставки залишилось <strong>{sum} грн</strong>',
      reached: '🎉 Доставка безкоштовна'
    },
    colors: {
      bar: '#17b260',                     // цвет полосы прогресса
      track: '#e3e8e5',                   // цвет подложки
      bg: '#f1f8f1',                      // фон блока
      border: '#cfe5cf'
    }
  };
  /* ============================================== */

  var parseSum = scSum;

  function fmt(n) {
    return Math.ceil(n).toLocaleString('uk-UA');
  }

  var c = CONFIG.colors;
  var CSS =
    '#free-ship{box-sizing:border-box;margin:12px 0;padding:10px 14px;border-radius:8px;' +
    'background:' + c.bg + ';border:1px solid ' + c.border + ';font-size:15px;line-height:1.4}' +
    '#free-ship .free-ship__track{height:8px;margin-top:8px;border-radius:4px;' +
    'background:' + c.track + ';overflow:hidden}' +
    '#free-ship .free-ship__bar{height:100%;border-radius:4px;background:' + c.bar + ';' +
    'transition:width .3s ease}';

  function findAnchor(cart) {
    for (var i = 0; i < CONFIG.insertBeforeSelectors.length; i++) {
      var el = cart.querySelector(CONFIG.insertBeforeSelectors[i]);
      if (el && el.parentNode) return el;
    }
    return null;
  }

  function update() {
    var cart = document.querySelector(CONFIG.cartSelector);
    if (!cart) return;

    var totalEl = cart.querySelector(CONFIG.totalSelector);
    if (!totalEl) return;

    var box = cart.querySelector('#free-ship');
    var sum = parseSum(totalEl.textContent);

    // Пустая корзина - блок не нужен
    if (sum <= 0) {
      if (box) box.parentNode.removeChild(box);
      return;
    }

    var anchor = findAnchor(cart) || totalEl;
    if (!anchor || !anchor.parentNode) return;

    scStyle('free-ship-style', CSS);
    if (!box) {
      box = document.createElement('div');
      box.id = 'free-ship';
      anchor.parentNode.insertBefore(box, anchor);
    }

    var pct = Math.min(100, Math.round(sum / CONFIG.threshold * 100));
    var text = sum >= CONFIG.threshold
      ? CONFIG.texts.reached
      : CONFIG.texts.remaining.replace('{sum}', fmt(CONFIG.threshold - sum));

    var html = '<div>' + text + '</div>' +
      '<div class="free-ship__track"><div class="free-ship__bar" style="width:' + pct + '%"></div></div>';

    // Обновляем только при изменении, чтобы не зациклить наблюдатель
    if (box.getAttribute('data-state') !== html) {
      box.innerHTML = html;
      box.setAttribute('data-state', html);
    }
  }

  function init() {
    var safeUpdate = scSafe(5, update);
    safeUpdate();

    // Корзина перерисовывается через AJAX (иногда целиком), поэтому следим за всей страницей.
    // update() ничего не меняет, если текст блока не изменился - зацикливания нет.
    var timer;
    new MutationObserver(function () {
      clearTimeout(timer);
      timer = setTimeout(safeUpdate, 150);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  scReady(scSafe(5, init));
});


/* =====================================================================
 * 6. Картка відеокамери → «Підберіть до цієї камери» (реєстратори того ж бренду: TVT, Hikvision, Dahua, Ajax)
 *    + камери зі слотом microSD: карти пам’яті в наявності (до макс. обсягу камери, спершу для відеоспостереження)
 * ===================================================================== */
scModule(6, function () {
  'use strict';

  var CFG = {
    nvrCat: '/videoreiestratory/',
    nvrTypeIP: [47],               // NVR-відеореєстратор
    nvrTypeAnalog: [66],           // MHD-відеореєстратор
    tvt: 101, ajax: 96,
    // реєстратори пропонуємо лише того ж бренду, що й камера; інші бренди (Light Vision, IMOU, Ezviz…) — без рядка «Відеореєстратор»
    nvrBrands: [[/\btvt\b/i, 101, 'TVT'], [/hikvision/i, 131, 'Hikvision'], [/dahua/i, 135, 'Dahua']],
    // [кількість каналів, ID значення фільтра «Кількість каналів IP»]
    channels:     [[4, 5], [8, 1], [16, 2], [32, 4]],
    channelsAjax: [[8, 1], [16, 2]],
    switches: '/komutatory/',
    psu: '/bloky-zhyvlennia-12-24-48v/', psu12: 1,
    utp: '/kabel-vyta-para/2348/',
    coax: '/koaksialnyi-kabel/',
    connectors: '/patch-kordy/2378/',
    storage: '/nakopychuvachi/2297/', sd: 151
  };

  var url = scFilterUrl;   // Хорошоп: /cat/filter/a=1,2;b=3/ — параметри за алфавітом

  function init() {
    if (document.getElementById('sc-cam')) return;
    var anchor = scAnchor();
    if (!anchor) return;

    var f = scFeatures();
    var type = scGet(f, /^тип (пристрою|устройства)$/);
    if (!/відеокамер|видеокамер/i.test(type) || /web/i.test(type)) return;

    var title    = scH1();
    var isAnalog = /hdtvi|hdcvi|ahd|mhd|аналог/i.test(type);
    var poe      = /так|да|yes/i.test(scGet(f, /^poe$/));
    var power    = scGet(f, /^(живлення|питание)$/);
    var wireless = /бездрот|беспровод|wi-?fi/i.test(scGet(f, /^(підключення|подключение)$/));
    // «Карта пам'яті»: у фільтрі Так/Ні, у старих картках — текст («microSD до 256 ГБ»)
    var sdVal    = scGet(f, /^карта пам/);
    var hasSD    = /так|да|yes|sd|карт|\d\s?(гб|gb|тб|tb)/i.test(sdVal) && !/^(ні|нет|no|відсутн|отсутств)/i.test(sdVal);
    var isAjax   = /ajax/i.test(title);
    var brandTxt = scGet(f, /^(бренд|виробник|производитель|торгова марка)$/);
    // бренд реєстратора = бренд камери: спершу за характеристикою «Бренд», потім за назвою
    var nvrBrand = null;
    CFG.nvrBrands.some(function (b) { if (b[0].test(brandTxt)) { nvrBrand = b; return true; } });
    if (!nvrBrand && !brandTxt) CFG.nvrBrands.some(function (b) { if (b[0].test(title)) { nvrBrand = b; return true; } });

    scStyle('sc-kit-style', SC_KIT_CSS);
    var box = document.createElement('div');
    box.id = 'sc-cam'; box.className = 'sc-kit';
    box.innerHTML = '<div class="sc-kit__title">Підберіть до цієї камери</div>';

    function row(label, hint) { return scKitRow(box, label, hint); }
    var chip = scKitChip;

    // 1. Відеореєстратор — лише того ж бренду (Ajax → Ajax NVR, TVT → TVT, Hikvision → Hikvision, Dahua → Dahua)
    if (!isAjax && !nvrBrand) {
      // реєстраторів іншого бренду не пропонуємо
    } else if (isAnalog) {
      if (!isAjax) {
        var ar = row('Відеореєстратор', 'Аналогові HD-камери ' + nvrBrand[2] + ' — з MHD-реєстраторами ' + nvrBrand[2]);
        chip(ar, 'Реєстратори ' + nvrBrand[2] + ' →', url(CFG.nvrCat, { brand: nvrBrand[1], tipPristrou: CFG.nvrTypeAnalog }));
      }
    } else {
      var nr = row('Відеореєстратор', isAjax
        ? 'Для камер Ajax — реєстратори Ajax NVR. Оберіть кількість камер:'
        : 'Реєстратори ' + nvrBrand[2] + '. Скільки камер плануєте підключити?');
      var chips = (isAjax ? CFG.channelsAjax : CFG.channels).map(function (c) {
        return { id: c[1], el: chip(nr, 'до ' + c[0] + ' камер', '#') };
      });

      var poeBox = null;
      if (poe && !isAjax && !wireless) {
        var lbl = document.createElement('label');
        lbl.className = 'sc-poe';
        lbl.innerHTML = '<input type="checkbox" checked> з вбудованим PoE';
        nr.appendChild(lbl);
        poeBox = lbl.querySelector('input');
      }
      var refresh = function () {
        chips.forEach(function (c) {
          var p = isAjax ? { brand: CFG.ajax } : { brand: nvrBrand[1], tipPristrou: CFG.nvrTypeIP };
          if (poeBox && poeBox.checked) p.poe = 1;
          p.klkstKanalvIp = c.id;
          c.el.href = url(CFG.nvrCat, p);
        });
      };
      if (poeBox) poeBox.addEventListener('change', refresh);
      refresh();
    }

    // 2. Живлення
    if (!isAnalog && poe && !wireless) {
      var pr = row('Живлення', 'PoE-комутатор потрібен, якщо реєстратор без PoE або камер більше, ніж PoE-портів');
      chip(pr, 'PoE-комутатори →', url(CFG.switches, { poe: 1, presence: 1 }));
    }
    if (/12\s?(в|v)/i.test(power) && (!poe || isAnalog || wireless)) {
      var pr2 = row('Живлення', 'Камера живиться від 12 В');
      chip(pr2, 'Блоки живлення 12 В →', url(CFG.psu, { presence: 1, vixdnaNapruga: CFG.psu12 }));
    }

    // 3. Кабель і роз'єми
    if (!wireless) {
      var cr = row('Кабель і роз’єми');
      if (isAnalog) chip(cr, 'Коаксіальний кабель →', url(CFG.coax, { presence: 1 }));
      else chip(cr, 'Вита пара →', url(CFG.utp, { presence: 1 }));
      chip(cr, 'Роз’єми та патч-корди →', url(CFG.connectors, { presence: 1 }));
    }

    // 4. Карта пам'яті (якщо в камері є слот) → карти, які є в наявності, у межах обсягу камери
    if (hasSD) {
      var maxKnown = sdMaxGB(f), maxGB = maxKnown || SD_DEFAULT_MAX;
      var sr = row('Запис на камеру', 'Камера може писати на microSD без реєстратора' +
        (maxKnown ? ' (карти до ' + gbText(maxKnown) + ')' : ''));
      var sdList = document.createElement('div');
      sdList.className = SD.list;
      sr.appendChild(sdList);
      chip(sr, 'Усі карти пам’яті →', url(CFG.storage, { presence: 1, tipPristrou: CFG.sd }));
      scNear(box, function () {
        scCatInStock(CFG.storage)   // сам розділ, не /filter/ (див. scCatInStock); карти відбираємо за назвою
          .then(scSafe(6, function (list) {
            pickCards(list.filter(function (p) { return SD_CARD.test(p.name) && !/диск|hdd|ssd/i.test(p.name); }), maxGB).forEach(function (p) { sdList.appendChild(scItem(p, SD)); });
            if (sdList.children.length) scStyle('sc-sd-style', SD_CSS);
            else sdList.remove();
          }));
      });
    }

    anchor.parentNode.insertBefore(box, anchor.nextSibling);
  }

  /* --- Карти пам'яті для камери --- */
  var SD_MAX = 3;   // скільки карт показувати
  // обсяг не вказано ні в характеристиках, ні в описі — не пропонуємо карти більші за цей (ГБ),
  // щоб не продати карту, яку камера не побачить
  var SD_DEFAULT_MAX = 256;
  var SD_CARD = /карт[аи] пам|microsd|micro sd/i;   // у розділі «Накопичувачі» є ще жорсткі диски
  // карти для відеоспостереження (розраховані на постійний перезапис) — показуємо першими
  var SD_ENDURANCE = /endurance|purple|surveillance|monitoring|відеоспостереж|видеонаблюд|для камер|для відео/i;
  var SD = scBem('sc-sd');
  var SD_CSS =
    '.sc-sd__list{flex:0 0 100%;display:flex;flex-direction:column;gap:6px;margin:2px 0 4px}' +
    '.sc-kit a.sc-sd__item{display:flex;align-items:center;gap:10px;padding:6px 8px;border:1px solid #e3e6ea;border-radius:8px;background:#fff;color:#1a1a1a;text-decoration:none;transition:border-color .15s}' +
    '.sc-kit a.sc-sd__item:hover{border-color:#2b7de9}' +
    '.sc-sd__img{flex:0 0 40px;width:40px;height:40px;object-fit:contain}' +
    '.sc-sd__info{flex:1;min-width:0}' +
    '.sc-sd__name{font-size:13px;line-height:1.3;display:block}' +
    '.sc-sd__note{font-size:12px;color:#2e9e4f;display:block;margin-top:2px}' +
    '.sc-sd__note:empty{display:none}' +
    '.sc-sd__price{flex:0 0 auto;font-weight:700;white-space:nowrap}';

  // «256 ГБ», «1 ТБ», «512GB» → гігабайти; 0 — не знайдено
  function toGB(n, u) { n = parseFloat(String(n).replace(',', '.')); return /т|t/i.test(u) ? n * 1024 : n; }
  function capGB(s) {
    s = String(s || '');
    var m = s.match(/(\d+(?:[.,]\d+)?)\s?(гб|gb|тб|tb)(?![a-zа-я])/i);
    if (m) return toGB(m[1], m[2]);
    // обсяг у коді моделі: Hikvision HS-TF-P1/128G, IMOU ST2-64-S1
    m = s.match(/[-\/](16|32|64|128|256|512)(?:g\b|-)/i);
    return m ? +m[1] : 0;
  }
  function gbText(gb) { return gb >= 1024 ? (gb / 1024) + ' ТБ' : gb + ' ГБ'; }

  // Максимальний обсяг карти, який підтримує камера: з характеристик, інакше з опису.
  // Не знайшли — 0 (тоді діє SD_DEFAULT_MAX).
  function sdMaxGB(f) {
    var best = 0;
    for (var k in f) {
      if (!/карт|sd|пам/i.test(k)) continue;
      var re = /(\d+(?:[.,]\d+)?)\s?(гб|gb|тб|tb)(?![a-zа-я])/gi, m;
      while ((m = re.exec(f[k]))) best = Math.max(best, toGB(m[1], m[2]));
    }
    if (best) return best;
    var d = scDesc().match(/(?:micro\s?sd|sd-карт|карт[аиу]? пам\S*)[^.;]{0,60}?(?:до|up to|max\.?|макс\.?)\s*(\d+(?:[.,]\d+)?)\s?(гб|gb|тб|tb)(?![a-zа-я])/i);
    return d ? toGB(d[1], d[2]) : 0;
  }

  // Порядок: карти для відеоспостереження → більший обсяг (довше зберігається запис).
  // Спершу різні обсяги, щоб покупець бачив вибір, потім решта. Більші за maxGB — не показуємо
  // (карти без обсягу в назві — показуємо, але в кінці).
  function pickCards(list, maxGB) {
    var seen = {}, c = list.map(function (p) {
      return { p: p, gb: capGB(p.name), end: SD_ENDURANCE.test(p.name) ? 1 : 0 };
    }).filter(function (x) {
      if (seen[x.p.url]) return false;
      seen[x.p.url] = 1;
      return !maxGB || !x.gb || x.gb <= maxGB;
    });
    c.sort(function (a, b) { return (!a.gb - !b.gb) || (b.end - a.end) || (b.gb - a.gb); });
    var out = [], caps = {};
    c.forEach(function (x) { if (out.length < SD_MAX && !caps[x.gb]) { caps[x.gb] = 1; out.push(x); } });
    c.forEach(function (x) { if (out.length < SD_MAX && out.indexOf(x) < 0) out.push(x); });
    return out.map(function (x) {
      return { url: x.p.url, name: x.p.name, price: x.p.price, img: x.p.img,
               note: x.end ? 'Для відеоспостереження — розрахована на постійний перезапис' : '' };
    });
  }

  scInit(6, init);
});


/* =====================================================================
 * 7. Картка відеореєстратора → «Підберіть до цього реєстратора» (камери того ж бренду: TVT, Hikvision, Dahua, Ajax)
 * ===================================================================== */
scModule(7, function () {
  'use strict';

  var CFG = {
    cams: '/videokamery/',
    tvt: 101, ajax: 96,
    // камери пропонуємо лише того ж бренду, що й реєстратор
    camBrands: [[/\btvt\b/i, 101, 'TVT'], [/hikvision/i, 131, 'Hikvision'], [/dahua/i, 135, 'Dahua']],
    ipCam: 50, ptz: 68,
    // групи роздільної здатності камер: [назва, макс. Мп, ID значень фільтра]
    res: [['4 Мп', 4, [3, 5]], ['5–6 Мп', 6, [1, 7, 9, 14]], ['8 Мп', 8, [2, 13]]],
    switches: '/komutatory/',
    utp: '/kabel-vyta-para/2348/',
    connectors: '/patch-kordy/2378/'
  };

  var url = scFilterUrl;   // стилі й рядки — спільні з блоком 6 (.sc-kit)
  // без заміни коми (на відміну від scNum) — як і було: «5,0 Мп» → 5
  function num(s) { var m = String(s).match(/\d+(\.\d+)?/); return m ? parseFloat(m[0]) : 0; }

  function init() {
    if (document.getElementById('sc-nvr')) return;
    var anchor = scAnchor();
    if (!anchor) return;

    var f = scFeatures();
    var title = scH1().trim();
    var type = scGet(f, /^тип (пристрою|устройства)$/) || title;   // у кількох карток характеристики не заповнені
    if (!/реєстратор|регистратор/i.test(type) || /нагрудн|автомоб|кабель|живлення/i.test(type)) return;

    var format = scGet(f, /^формат відеореєстратора$/);
    var isIP = /^ip$/i.test(format) || /nvr/i.test(type) || /^(ip-|мережев)/i.test(title) || /nvr|ds-7[6-9]\d\d/i.test(title);
    var isAjax = /ajax/i.test(title);
    var ipCh = num(scGet(f, /^кількість каналів ip$/)) || (isIP ? num((title.match(/(\d+)-канальн/) || [])[1]) : 0);
    var recMp = num(scGet(f, /^роздільна здатність запису$/)) || num((title.match(/(\d+)\s?mp/i) || [])[1]);
    var poe = /так|да|yes/i.test(scGet(f, /^poe$/)) || /poe/i.test(title);
    var poePorts = num(scGet(f, /^кількість poe-портів$/));

    if (!isAjax && !isIP && !ipCh) return;   // аналогові без IP-каналів — IP-камер для них немає
    var brandTxt = scGet(f, /^(бренд|виробник|производитель|торгова марка)$/);
    var camBrand = null;
    CFG.camBrands.some(function (b) { if (b[0].test(brandTxt)) { camBrand = b; return true; } });
    if (!camBrand && !brandTxt) CFG.camBrands.some(function (b) { if (b[0].test(title)) { camBrand = b; return true; } });

    scStyle('sc-kit-style', SC_KIT_CSS);
    var box = document.createElement('div');
    box.id = 'sc-nvr'; box.className = 'sc-kit';
    box.innerHTML = '<div class="sc-kit__title">Підберіть до цього реєстратора</div>';

    function row(label, hint) { return scKitRow(box, label, hint); }
    var chip = scKitChip;

    // 1. Камери
    if (isAjax) {
      var ar = row('Камери', 'Для Ajax NVR — камери Ajax');
      chip(ar, 'Камери Ajax →', url(CFG.cams, { brand: CFG.ajax, presence: 1 }));
    } else if (camBrand) {
      var hint = isIP
        ? (ipCh ? 'До ' + ipCh + ' IP-камер' : 'Мережевий реєстратор') + (recMp ? ' · запис до ' + recMp + ' Мп' : '')
        : 'Гібридний: можна додати до ' + ipCh + ' IP-камер';
      var cr = row('IP-камери ' + camBrand[2], hint);
      CFG.res.forEach(function (g) {
        if (recMp && g[1] > recMp) return;          // реєстратор не запише таку роздільну здатність
        chip(cr, g[0], url(CFG.cams, { brand: camBrand[1], presence: 1, rozdlnaZdatnstKameri: g[2], tipPristrou: CFG.ipCam }));
      });
      chip(cr, 'Поворотні PTZ', url(CFG.cams, { brand: camBrand[1], presence: 1, tipPristrou: CFG.ptz }));
      chip(cr, 'Усі камери ' + camBrand[2] + ' →', url(CFG.cams, { brand: camBrand[1], presence: 1, tipPristrou: [CFG.ipCam, CFG.ptz] }));
    }

    // 2. Жорсткий диск (купується окремо)
    var hdds = num(scGet(f, /^кількість жорстких дисків$/));
    var hr = row('Жорсткий диск', 'Диск купується окремо' + (hdds > 1 ? ': ' + hdds + ' відсіки' : '') + ' — без нього реєстратор не записує');
    chip(hr, 'Жорсткі диски →', '/katalog/search/?q=' + encodeURIComponent('жорсткий диск'));

    // 3. Живлення камер (камери Ajax теж живляться по PoE)
    if (isIP) {
      var pr;
      if (poe) {
        var ports = poePorts || ipCh;
        pr = row('Живлення камер', 'Вбудований PoE' + (ports ? ' на ' + ports + ' портів' : '') +
          ' — камери живляться по кабелю від реєстратора. Для додаткових камер — PoE-комутатор.');
      } else {
        pr = row('Живлення камер', 'Реєстратор без PoE: камерам потрібен PoE-комутатор');
      }
      chip(pr, 'PoE-комутатори →', url(CFG.switches, { poe: 1, presence: 1 }));
    }

    // 4. Кабель
    var kr = row('Кабель і роз’єми');
    chip(kr, 'Вита пара →', url(CFG.utp, { presence: 1 }));
    chip(kr, 'Роз’єми та патч-корди →', url(CFG.connectors, { presence: 1 }));

    anchor.parentNode.insertBefore(box, anchor.nextSibling);
  }

  scInit(7, init);
});


/* =====================================================================
 * 8. Картки зарядних станцій, систем накопичення і ДБЖ 12 В → калькулятор автономності
 *    + з 18.11.2026 — ДБЖ для роутера (Вт·год з назви, ×0.85) і повербанки (мА·год × 3,7 В × 0,7, як у статті
 *    про повербанки): свій короткий список пристроїв і рядок-підсумок під «Купити» («Роутер + ONU — ~2 год»)
 *    Коефіцієнти — як у текстах описів:
 *    станції ×0.85, системи накопичення ×0.9×0.9 = 0.81, ДБЖ 12 В — А·год ÷ А без втрат
 * ===================================================================== */
scModule(8, function () {
  'use strict';

  var DEV_AC = [
    { id: 'router', name: 'Роутер (+ ONT)', v: 10 },
    { id: 'laptop', name: 'Ноутбук', v: 50 },
    { id: 'fridge', name: 'Холодильник', v: 150, hint: 'середнє споживання з урахуванням циклів компресора' },
    { id: 'boiler', name: 'Газовий котел', v: 100, hint: 'з насосом — близько 120 Вт' },
    { id: 'lamp',   name: 'LED-лампа', v: 10, qty: true },
    { id: 'tv',     name: 'Телевізор', v: 80 },
    { id: 'cam',    name: 'Відеокамера', v: 5, qty: true },
    { id: 'micro',  name: 'Мікрохвильовка', v: 1200 },
    { id: 'tool',   name: 'Електроінструмент', v: 1500 },
    { id: 'kettle', name: 'Чайник', v: 2000 }
  ];
  var DEV_DC = [
    { id: 'cam',      name: 'Камера 12 В', v: 0.5, qty: true },
    { id: 'nvr',      name: 'Відеореєстратор', v: 1.5 },
    { id: 'router',   name: 'Роутер 12 В', v: 1 },
    { id: 'intercom', name: 'Домофон / відеопанель', v: 0.5, qty: true },
    { id: 'lock',     name: 'Електромагнітний замок', v: 0.5, qty: true }
  ];

  // ДБЖ для роутера і повербанки: споживання — ті самі орієнтири, що в калькуляторі статей (блок 22)
  var DEV_MINI = [
    { id: 'router', name: 'Wi-Fi роутер', v: 8 },
    { id: 'ont',    name: 'ONU / оптичний термінал', v: 6, hint: 'коробочка провайдера, до якої підключено оптику' },
    { id: 'cam',    name: 'IP-камера', v: 6.5, qty: true }
  ];
  function devPb(maxW) {
    var l = [
      { id: 'router', name: 'Wi-Fi роутер', v: 8, hint: 'через кабель-тригер USB → 9/12 В' },
      { id: 'ont',    name: 'ONU / оптичний термінал', v: 6 }
    ];
    if (maxW >= 45) l.push({ id: 'laptop', name: 'Ноутбук (USB-C)', v: 45 });
    if (maxW >= 65) l.push({ id: 'mini', name: 'Starlink Mini', v: 40, hint: 'у середньому 25–40 Вт' });
    return l;
  }

  var CSS =
    '#sc-calc-sum{margin:10px 0;padding:9px 12px;border-radius:8px;background:#f1f8f3;font-size:14px;line-height:1.4;color:#1d2733}' +
    '#sc-calc-sum a{white-space:nowrap}' +
    '#sc-calc{margin:20px 0;padding:16px;border:1px solid #d6e4f0;border-radius:10px;background:#f7fbff;font-size:14px;line-height:1.4;color:#1d2733;max-width:900px;box-sizing:border-box}' +
    '#sc-calc *{box-sizing:border-box}' +
    '#sc-calc .scc-t{font-weight:700;font-size:16px;margin:0 0 4px}' +
    '#sc-calc .scc-s{color:#5f6b78;font-size:13px;margin:0 0 12px}' +
    '#sc-calc .scc-bat{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin:0 0 10px}' +
    '#sc-calc .scc-bat select{max-width:100%;min-width:0;padding:6px 8px;border:1px solid #cfd8e2;border-radius:6px;background:#fff;color:#1d2733;font:inherit}' +
    '#sc-calc .scc-rows{display:flex;flex-direction:column;gap:6px}' +
    '#sc-calc .scc-r{display:flex;align-items:center;gap:8px;padding:7px 10px;border:1px solid #dde3ea;border-radius:8px;background:#fff}' +
    '#sc-calc .scc-r.on{background:#e8f3fc;border-color:#b9d8f2}' +
    '#sc-calc .scc-r input[type=checkbox]{width:18px;height:18px;margin:0;accent-color:#1b7fd1;flex:0 0 auto}' +
    '#sc-calc .scc-r label{flex:1 1 auto;min-width:0;cursor:pointer;margin:0;overflow-wrap:break-word}' +
    '#sc-calc .scc-ctl{display:flex;align-items:center;gap:6px;flex:0 0 auto;margin-left:auto}' +
    '#sc-calc .scc-h{display:block;font-size:12px;color:#7a828c}' +
    '#sc-calc .scc-q{display:flex;align-items:center;border:1px solid #cfd8e2;border-radius:6px;background:#fff}' +
    '#sc-calc .scc-q button{width:28px;height:30px;border:0;background:none;font-size:17px;cursor:pointer;color:#1d2733;padding:0}' +
    '#sc-calc .scc-q span{min-width:20px;text-align:center;font-weight:500}' +
    '#sc-calc .scc-w{display:flex;align-items:center;gap:4px;color:#5f6b78;font-size:13px}' +
    '#sc-calc .scc-w input{width:58px;padding:5px 6px;border:1px solid #cfd8e2;border-radius:6px;text-align:right;font:inherit;color:#1d2733;background:#fff}' +
    '#sc-calc .scc-res{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:4px 16px;margin-top:12px;padding:12px 14px;border-radius:8px;background:#e7f6ed}' +
    '#sc-calc .scc-res>div:nth-child(2){margin-left:auto;text-align:right}' +
    '#sc-calc .scc-res.warn{background:#fdf2e3}#sc-calc .scc-res.bad{background:#fdeaea}' +
    '#sc-calc .scc-l{font-size:12px;color:#5f6b78}' +
    '#sc-calc .scc-load{font-weight:500;font-size:15px}' +
    '#sc-calc .scc-hours{font-weight:700;font-size:26px;line-height:1.1;color:#1f8a4c;text-align:right}' +
    '#sc-calc .scc-res.warn .scc-hours{color:#b45309}#sc-calc .scc-res.bad .scc-hours{color:#c62828}' +
    '#sc-calc .scc-msg{flex:1 1 100%;font-size:13px;margin-top:4px}' +
    '#sc-calc .scc-f{font-size:12px;color:#7a828c;margin:10px 0 0}';

  var num = scNum;
  function watts(s) { var v = num(s); return /к(Вт|ВА)/i.test(s) ? v * 1000 : v; }

  function detect() {
    var f = scFeatures(), get = scGet;
    var type = get(f, /^тип (пристрою|устройства)$/);
    var title = scH1();

    if (/зарядна станція|зарядная станция/i.test(type)) {
      var wh = num(get(f, /^ємність$|^емкость$/));
      var w = watts(get(f, /^номінальна потужність$|^номинальная мощность$/));
      if (!wh || !w) return null;
      return { mode: 'wh', wh: wh, k: 0.85, maxW: w, preset: { fridge: 1 },
        formula: 'Розрахунково: ємність ' + wh + ' Вт·год × 0.85 ÷ навантаження. 0.85 — запас на втрати інвертора; реальний час залежить від приладів.' };
    }
    if (/система накопичення|система накопления/i.test(type)) {
      var e = get(f, /енергоємність|энергоемкость/);
      var wh2 = /квт/i.test(e) ? num(e) * 1000 : num(e);
      var w2 = watts(get(f, /^потужність$|^мощность$/));
      if (!wh2 || !w2) return null;
      return { mode: 'wh', wh: wh2, k: 0.81, maxW: w2, preset: { fridge: 1, boiler: 1, router: 1, lamp: 4 },
        formula: 'Розрахунково: ' + wh2 + ' Вт·год × 0.9 (глибина розряду) × 0.9 (ККД) ÷ навантаження.' };
    }
    var whT = (title.replace(',', '.').match(/(\d+(?:\.\d+)?)\s?Wh\b/i) || [])[1];
    if (/безперебійн|бесперебойн/i.test(type) && whT && !/PSU-/i.test(title)) {
      var wm = watts(get(f, /^вихідна потужність$|^выходная мощность$|^потужність, вт$/)) || 1e9;
      return { mode: 'wh', wh: +whT, k: 0.85, maxW: wm, preset: { router: 1, ont: 1 }, devs: DEV_MINI,
        sum: [['Роутер + ONU', 14], ['лише роутер', 8]],
        formula: 'Розрахунково: ємність ' + String(+whT).replace('.', ',') + ' Вт·год × 0.85 ÷ навантаження. 0.85 — запас на втрати перетворення; споживання свого роутера дивіться на його блоці живлення (В × А — це максимум, у роботі зазвичай удвічі менше).' };
    }
    // 01.12.2026: повербанк, що кріпиться до Starlink Mini (Choetech B901) — калькулятор не показуємо
    // (власник: розрахунок при 25–40 Вт помітно нижчий за «до 5 год» виробника — збиває з пантелику)
    if (/повербанк|павербанк|power\s?bank/i.test(type) && /для Starlink Mini/i.test(title)) return null;
    if (/повербанк|павербанк|power\s?bank/i.test(type)) {
      var mah = num(get(f, /^ємність, ма·год$|^ємність батареї$|^емкость/)) || +((title.match(/(\d{4,6})\s?mAh/i) || [])[1] || 0);
      if (!mah) return null;
      var whP = Math.round(mah * 3.7 / 100) / 10, wp = watts(get(f, /^вихідна потужність$|^выходная мощность$|^потужність, вт$/)) || 1e9;
      var ph = Math.round(whP * 0.7 / 19.25 * 10) / 10;
      return { mode: 'wh', wh: whP, k: 0.7, maxW: wp, preset: { router: 1 }, devs: devPb(wp),
        sum: [['Роутер', 8]], sumExtra: 'смартфон 5000 мА·год — ≈' + String(ph).replace('.', ',') + ' заряду',
        formula: 'Розрахунково: ' + mah + ' мА·год × 3,7 В = ' + String(whP).replace('.', ',') + ' Вт·год × 0.7 ÷ навантаження. 0.7 — втрати на підвищення напруги й кабель. Смартфон з батареєю 5000 мА·год зарядить приблизно ' + String(ph).replace('.', ',') + ' раза.' };
    }
    if (/безперебійн|бесперебойн/i.test(type) && /PSU-/i.test(title)) {
      var a = num(get(f, /^вихідний струм$|^выходной ток$/));
      if (!a) return null;
      return { mode: 'ah', maxA: a, preset: { cam: 4 } };
    }
    return null;
  }

  function fmtH(h) {
    if (!isFinite(h)) return '—';
    if (h < 1.5) return '~' + String(Math.round(h * 10) / 10).replace('.', ',') + ' год';
    return '~' + Math.round(h) + ' год';
  }
  function ahOf(name, fallback) {
    var m = String(name).replace(',', '.').match(/(\d+(?:\.\d+)?)\s*(?:Ah|А\*?·?год|Аг|Ач|А·ч)/i);
    return m ? parseFloat(m[1]) : fallback;
  }

  function build(cfg, bats) {
    var list = cfg.devs || (cfg.mode === 'ah' ? DEV_DC : DEV_AC), unit = cfg.mode === 'ah' ? 'А' : 'Вт';
    var state = {};
    list.forEach(function (d) { state[d.id] = { on: !!cfg.preset[d.id], qty: cfg.preset[d.id] || 1, v: d.v }; });

    var box = document.createElement('div');
    box.id = 'sc-calc';
    var sub = cfg.mode === 'ah'
      ? 'Акумулятор не входить у комплект. Оберіть сумісну АКБ і пристрої 12 В, які живляться від ДБЖ.'
      : 'Позначте, що буде працювати одночасно під час відключення. Потужність можна змінити під свій прилад.';
    var html = '<div class="scc-t">Скільки пропрацює: порахуйте для свого набору</div><div class="scc-s">' + sub + '</div>';
    if (cfg.mode === 'ah') html += '<div class="scc-bat"><label for="scc-bat">Акумулятор:</label><select id="scc-bat"></select></div>';
    html += '<div class="scc-rows">';
    list.forEach(function (d) {
      html += '<div class="scc-r" id="scc-r-' + d.id + '"><input type="checkbox" id="scc-c-' + d.id + '">' +
        '<label for="scc-c-' + d.id + '">' + d.name + (d.hint ? '<span class="scc-h">' + d.hint + '</span>' : '') + '</label><span class="scc-ctl">' +
        (d.qty ? '<div class="scc-q"><button type="button" data-d="' + d.id + '" data-s="-1" aria-label="Менше">−</button><span id="scc-q-' + d.id + '"></span><button type="button" data-d="' + d.id + '" data-s="1" aria-label="Більше">+</button></div>' : '') +
        '<span class="scc-w"><input id="scc-w-' + d.id + '" inputmode="decimal" aria-label="' + unit + ': ' + d.name + '"> ' + unit + '</span></span></div>';
    });
    html += '</div><div class="scc-res" aria-live="polite"><div><div class="scc-l">Одночасне навантаження</div><div class="scc-load"></div></div>' +
      '<div><div class="scc-l" style="text-align:right">Пропрацює приблизно</div><div class="scc-hours"></div></div><div class="scc-msg"></div></div>' +
      '<p class="scc-f"></p>';
    box.innerHTML = html;

    var $ = function (id) { return box.querySelector('#' + id); };
    var sel = $('scc-bat');
    if (sel) {
      bats.forEach(function (b, i) {
        var o = document.createElement('option');
        o.value = i;
        o.textContent = b.name + (b.price ? ' — ' + b.price : '');
        sel.appendChild(o);
      });
      sel.onchange = calc;
      box.querySelector('.scc-f').textContent = 'Розрахунково: ємність АКБ (А·год) ÷ сумарний струм (А). Струм пристроїв — типові значення, точний дивіться на корпусі або в паспорті.';
    } else {
      box.querySelector('.scc-f').textContent = cfg.formula;
    }

    list.forEach(function (d) {
      var ck = $('scc-c-' + d.id), w = $('scc-w-' + d.id);
      ck.checked = state[d.id].on;
      w.value = String(d.v).replace('.', ',');
      ck.onchange = function () { state[d.id].on = ck.checked; calc(); };
      w.oninput = function () {
        var v = parseFloat(w.value.replace(',', '.'));
        state[d.id].v = isNaN(v) ? 0 : v;
        if (!state[d.id].on) { state[d.id].on = true; ck.checked = true; }
        calc();
      };
    });
    box.querySelectorAll('.scc-q button').forEach(function (b) {
      b.onclick = function () {
        var s = state[b.getAttribute('data-d')];
        s.qty = Math.max(1, Math.min(32, s.qty + Number(b.getAttribute('data-s'))));
        s.on = true; $('scc-c-' + b.getAttribute('data-d')).checked = true;
        calc();
      };
    });

    function calc() {
      var total = 0;
      list.forEach(function (d) {
        var s = state[d.id];
        $('scc-r-' + d.id).classList.toggle('on', s.on);
        var q = $('scc-q-' + d.id); if (q) q.textContent = s.qty;
        if (s.on) total += s.v * (d.qty ? s.qty : 1);
      });
      var res = box.querySelector('.scc-res'), msg = '', h, loadTxt;
      res.className = 'scc-res';
      if (cfg.mode === 'ah') {
        total = Math.round(total * 100) / 100;
        loadTxt = String(total).replace('.', ',') + ' А';
        var ah = bats.length ? bats[+sel.value].ah : 0;
        h = total > 0 && ah ? ah / total : NaN;
        if (total > cfg.maxA) { res.classList.add('bad'); msg = 'ДБЖ видає до ' + String(cfg.maxA).replace('.', ',') + ' А — для такого навантаження потрібна потужніша модель.'; }
        else if (h < 6) { res.classList.add('warn'); msg = 'Більша АКБ у бокс не поміститься. Для довших відключень потрібен ДБЖ із більшим відсіком або виносна АКБ.'; }
      } else {
        loadTxt = Math.round(total) + ' Вт';
        h = total > 0 ? cfg.wh * cfg.k / total : NaN;
        if (total > cfg.maxW) { res.classList.add('bad'); msg = 'Навантаження більше ' + cfg.maxW + ' Вт — пристрій не потягне все одночасно. Вимкніть щось потужне або оберіть потужнішу модель.'; }
        else if (h < 6) { res.classList.add('warn'); msg = 'На тривалі відключення може не вистачити — зверніть увагу на моделі з більшою ємністю.'; }
        else if (h >= 48) { var dd = Math.floor(h / 24); msg = 'Це приблизно ' + dd + (dd % 10 >= 2 && dd % 10 <= 4 && (dd % 100 < 12 || dd % 100 > 14) ? ' доби' : ' діб') + ' без підзарядки.'; }
      }
      box.querySelector('.scc-load').textContent = total > 0 ? loadTxt : 'нічого не обрано';
      box.querySelector('.scc-hours').textContent = total > 0 ? fmtH(h) : '—';
      var m = box.querySelector('.scc-msg'); m.textContent = msg; m.hidden = !msg;
    }
    calc();
    return box;
  }

  function place(box) {
    var desc = document.querySelector('.product-description') || document.querySelector('[itemprop="description"]');
    if (desc && desc.parentNode) { desc.parentNode.insertBefore(box, desc.nextSibling); return true; }
    var after = document.getElementById('sc-akb') || scAnchor();
    if (after && after.parentNode) { after.parentNode.insertBefore(box, after.nextSibling); return true; }
    return false;
  }

  function batteries() {
    var a = window.scAkb;
    if (!a) return null;
    var out = a.items.map(function (p) { return { name: p.name, price: p.price, note: p.note, ah: ahOf(p.name, a.slot) }; });
    if (!out.length && a.slot) out.push({ name: 'АКБ 12 В / ' + a.slot + ' А·год (під замовлення)', ah: a.slot });
    return out;
  }

  var waiting = false;
  function init() {
    if (document.getElementById('sc-calc')) return;
    if (!document.querySelector('[itemtype*="schema.org/Product"]')) return;
    var cfg = detect();
    if (!cfg) return;
    if (cfg.mode === 'ah') {
      var bats = batteries();
      if (!bats) {
        // АКБ від блоку 3 ще не підвантажені — чекаємо його подію (один слухач, хоч init і викликається двічі)
        if (!waiting) { waiting = true; document.addEventListener('sc-akb', scSafe(8, function () { waiting = false; init(); }), { once: true }); }
        return;
      }
      if (!bats.length) return;
      cfg.bats = bats;
    }
    scStyle('sc-calc-style', CSS);
    place(build(cfg, cfg.bats || []));
    // короткий підсумок під «Купити» — щоб відповідь «на скільки вистачить» була на першому екрані
    var anchor = cfg.sum && scAnchor();
    if (anchor && !document.getElementById('sc-calc-sum')) {
      var sm = document.createElement('div');
      sm.id = 'sc-calc-sum';
      sm.innerHTML = '🔋 ' + cfg.sum.map(function (p) { return p[0] + ' (' + p[1] + ' Вт) — <b>' + fmtH(cfg.wh * cfg.k / p[1]) + '</b>'; }).join(' · ') +
        (cfg.sumExtra ? ' · ' + cfg.sumExtra : '') + '. <a href="#sc-calc">Порахувати для свого</a>';
      sm.querySelector('a').onclick = function (e) {
        var c = document.getElementById('sc-calc');
        if (c) { e.preventDefault(); c.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      };
      anchor.parentNode.insertBefore(sm, anchor.nextSibling);
    }
  }

  scInit(8, init);
});


/* =====================================================================
 * 9. Ajax: сумісність хабів і пристроїв
 *    На картці хаба / стартового комплекту → сумісні датчики і пристрої
 *    На картці пристрою → з якими хабами працює + хаби в наявності
 *    Дані: таблиця сумісності ajax.systems/ua/tools/devices-compatibility (жовтень 2026)
 *    Звірено з PDF-вивантаженням таблиці 30.10.2026: усі класи пристроїв збігаються; додано Curtain Outdoor Mini (G), Superior (G/P);
 *    Fibra і SpeakerPhone не показуємо (Fibra — лише Superior Hub Hybrid, SpeakerPhone — не з Hub 2 (2G))
 *    Класи: B — усі хаби; P — крім Hub (2G); G — лише Hub 2 / Hub 2 Plus / Hub BP;
 *           C — як G, а через ретранслятор лише ReX 2
 * ===================================================================== */
scModule(9, function () {
  'use strict';

  var MAX = 8;
  var U = function (w, b) { return { w: w, b: b || w }; };

  // Хаби: що підтримують
  var HUBS = {
    hub:      { name: 'Hub',        cls: ['B'],                url: U('/intelektualna-tsentral-ajax-hub-bila-z-2g-ethernet/', '/intelektualna-tsentral-ajax-hub-chorna-z-2g-ethernet/') },
    hubplus:  { name: 'Hub Plus',   cls: ['B', 'P'],           url: U('/intelektualna-tsentral-ajax-hub-plus-bila-z-wifi-2g-3g-ethernet/', '/intelektualna-tsentral-ajax-hub-plus-chorna-z-wifi-2g-3g-ethernet/') },
    hub2:     { name: 'Hub 2',      cls: ['B', 'P', 'G', 'C'], url: U('/intelektualna-tsentral-ajax-hub-2-2g-bila-z-2g-ethernet-pidtrymkoiu-datchykiv-z-fotoveryfikatsiieiu/', '/intelektualna-tsentral-ajax-hub-2-2g-chorna-z-2g-ethernet-pidtrymkoiu-datchykiv-z-fotoveryfikatsiieiu/') },
    hub24g:   { name: 'Hub 2 (4G)', cls: ['B', 'P', 'G', 'C'], url: U('/intelektualna-tsentral-ajax-hub-2-4g-bila-z-2g-3g-4g-ethernet-pidtrymkoiu-datchykiv-z-fotoveryfikatsiieiu/', '/intelektualna-tsentral-ajax-hub-2-4g-chorna-z-2g-3g-4g-ethernet-pidtrymkoiu-datchykiv-z-fotoveryfikatsiieiu/') },
    hub2plus: { name: 'Hub 2 Plus', cls: ['B', 'P', 'G', 'C'], url: U('/intelektualna-tsentral-ajax-hub-2-plus-bila-z-wifi-2g-3g-4g-ethernet-pidtrymkoiu-datchykiv-z-fotoveryfikatsiieiu/', '/intelektualna-tsentral-ajax-hub-2-plus-chorna-z-wifi-2g-3g-4g-ethernet-pidtrymkoiu-datchykiv-z-fotoveryfikatsiieiu/') },
    hubbp:    { name: 'Hub BP',     cls: ['B', 'P', 'G', 'C'], url: U('/okhoronna-tsentral-z-zhyvlenniam-vid-zovnishnoi-batarei-ajax-hub-bp-jeweller-white/', '/okhoronna-tsentral-z-zhyvlenniam-vid-zovnishnoi-batarei-ajax-hub-bp-jeweller-black/') }
  };
  var HUB_ORDER = ['hub2', 'hub24g', 'hub2plus', 'hubplus', 'hubbp', 'hub'];

  // Пристрої: клас сумісності, посилання (біла / чорна версія); порядок — пріоритет показу на картці хаба
  var DEV = [
    // Лінійка Superior (Jeweller): G3, HomeSiren, MotionCam і TouchScreen — лише Hub 2 / 2 Plus / BP; решта — усі, крім Hub
    { k: 'superiorg',  re: /Superior.*(\bG3\b|HomeSiren|MotionCam|TouchScreen)/i, cls: 'G', url: null },
    { k: 'superior',   re: /Superior/i,                       cls: 'P', url: null },
    { k: 'motioncam',  re: /MotionCam(?! Outdoor)/i,          cls: 'C', name: 'MotionCam',     url: U('/datchyk-rukhu-z-kameroiu-ajax-motioncam-with-hdr-white/', '/datchyk-rukhu-z-kameroiu-ajax-motioncam-with-hdr-black/') },
    { k: 'motion',     re: /MotionProtect(?! (Plus|Curtain|Outdoor))/i, cls: 'B', url: U('/bezdrotovyi-datchyk-rukhu-ajax-motionprotect-bilyi/', '/bezdrotovyi-datchyk-rukhu-ajax-motionprotect-chornyi/') },
    { k: 'door',       re: /DoorProtect(?! Plus)/i,           cls: 'B', url: U('/bezdrotovyi-datchyk-vidchynennia-ajax-doorprotect-bilyi/', '/bezdrotovyi-datchyk-vidchynennia-ajax-doorprotect-chornyi/') },
    { k: 'kptouch',    re: /KeyPad TouchScreen/i,             cls: 'C', reader: true, url: U('/klaviatura-ajax-keypad-touchscreen-white/', '/klaviatura-ajax-keypad-touchscreen-black/') },
    { k: 'kpplus',     re: /KeyPad Plus/i,                    cls: 'P', reader: true, url: U('/klaviatura-ajax-keypad-plus-bila/', '/klaviatura-ajax-keypad-plus-chorna/') },
    { k: 'keypad',     re: /KeyPad(?! (Plus|TouchScreen|Outdoor))/i, cls: 'B', url: U('/klaviatura-ajax-keypad-bila/', '/klaviatura-ajax-keypad-chorna/') },
    { k: 'homesiren',  re: /HomeSiren/i,                      cls: 'B', url: U('/bezdrotova-vnutrishnia-syrena-ajax-homesiren-bila/', '/bezdrotova-vnutrishnia-syrena-ajax-homesiren-chorna/') },
    // FireProtect 2 RB з датчиком диму (Heat/Smoke, Heat/Smoke/CO) працює і з Hub першої версії; решта FireProtect 2 — ні
    { k: 'fire2',      re: /диму.*FireProtect 2 RB/i,         cls: 'B', url: U('/datchyk-dymu-ta-temperatury-ajax-fireprotect-2-rb-smoke-heat-bilyi/', '/datchyk-dymu-ta-temperatury-ajax-fireprotect-2-rb-smoke-heat-chornyi/') },
    { k: 'fire2p',     re: /FireProtect 2/i,                  cls: 'P', url: null },
    { k: 'fire',       re: /FireProtect(?! 2)/i,              cls: 'B', url: U('/bezdrotovyi-datchyk-dymu-ajax-fireprotect-bilyi-z-temperaturnym-sensorom/', '/bezdrotovyi-datchyk-dymu-ajax-fireprotect-chornyi-z-temperaturnym-sensorom/') },
    { k: 'leaks',      re: /LeaksProtect/i,                   cls: 'B', url: U('/bezdrotovyi-datchyk-zatoplennia-ajax-leaksprotect-bilyi/', '/bezdrotovyi-datchyk-zatoplennia-ajax-leaksprotect-chornyi/') },
    { k: 'waterstop',  re: /WaterStop/i,                      cls: 'P', url: U('/kran-perekryttia-vody-ajax-waterstop-1-2-bilyi/', '/kran-perekryttia-vody-ajax-waterstop-1-2-chornyi/') },
    { k: 'streetsiren', re: /StreetSiren/i,                   cls: 'B', url: U('/bezdrotova-vulychna-syrena-ajax-streetsiren-bila/', '/bezdrotova-vulychna-syrena-ajax-streetsiren-chorna/') },
    { k: 'mcamout',    re: /MotionCam Outdoor/i,              cls: 'C', url: U('/bezdrotovyi-vulychnyi-datchyk-rukhu-z-kameroiu-ajax-motioncam-outdoor-phod-bilyi/') },
    { k: 'kpout',      re: /KeyPad Outdoor/i,                 cls: 'G', reader: true, url: U('/klaviatura-vulychna-ajax-keypad-outdoor-white/', '/klaviatura-vulychna-ajax-keypad-outdoor-black/') },
    { k: 'glass',      re: /GlassProtect/i,                   cls: 'B', url: U('/bezdrotovyi-datchyk-rozbyttia-skla-ajax-glassprotect-bilyi/', '/bezdrotovyi-datchyk-rozbyttia-skla-ajax-glassprotect-chornyi/') },
    { k: 'combi',      re: /CombiProtect/i,                   cls: 'B', url: U('/bezdrotovyi-datchyk-rukhu-ta-rozbyttia-ajax-combiprotect-bilyi/', '/bezdrotovyi-datchyk-rukhu-ta-rozbyttia-ajax-combiprotect-chornyi/') },
    { k: 'doorplus',   re: /DoorProtect Plus/i,               cls: 'B', url: U('/bezdrotovyi-datchyk-vidchynennia-ajax-doorprotect-plus-bilyi-z-datchykom-udaru-i-nakhylu/', '/bezdrotovyi-datchyk-vidchynennia-doorprotect-plus-chornyi-ajax-z-datchykom-udaru-i-nakhylu/') },
    { k: 'motionplus', re: /MotionProtect Plus/i,             cls: 'B', url: U('/bezdrotovyi-datchyk-rukhu-ajax-motionprotect-plus-bilyi-z-mikrokhvylovym-sensorom/', '/bezdrotovyi-datchyk-rukhu-ajax-motionprotect-plus-chornyi-z-mikrokhvylovym-sensorom/') },
    { k: 'curtain',    re: /MotionProtect Curtain/i,          cls: 'B', url: U('/bezdrotovyi-datchyk-rukhu-shtora-ajax-motionprotect-curtain-bilyi/', '/bezdrotovyi-datchyk-rukhu-shtora-ajax-motionprotect-curtain-chornyi/') },
    { k: 'motionout',  re: /MotionProtect Outdoor/i,          cls: 'B', url: U('/bezdrotovyi-vulychnyi-datchyk-rukhu-ajax-motionprotect-outdoor-bilyi/') },
    { k: 'dualcurtain', re: /DualCurtain Outdoor/i,           cls: 'P', url: U('/bezdrotovyi-vulychnyi-dvonapravlenyi-datchyk-rukhu-shtora-ajax-dualcurtain-outdoor-bilyi/') },
    { k: 'curtainmini', re: /Curtain Outdoor Mini/i,          cls: 'G', url: null },
    // без lookbehind (?<!Dual): у Safari < 16.4 він ламав увесь скрипт; «DualCurtain Outdoor» уже перехоплено правилом вище
    { k: 'curtainout', re: /Curtain Outdoor/i,                cls: 'G', url: U('/datchyk-shtora-ajax-curtain-outdoor-jeweller-white/') },
    { k: 'spacecontrol', re: /SpaceControl(?! S\b)/i,         cls: 'B', url: U('/brelok-ajax-spacecontrol-bilyi/', '/brelok-ajax-spacecontrol-chornyi/') },
    { k: 'button',     re: /\b(Double)?Button\b(?!\/)/i,      cls: 'B', url: U('/tryvozhna-knopka-ajax-button-bila/', '/tryvozhna-knopka-ajax-button-chorna/') },
    { k: 'lifequality', re: /LifeQuality/i,                   cls: 'C', url: U('/datchyk-yakosti-povitria-ajax-lifequality-bilyi/', '/datchyk-yakosti-povitria-ajax-lifequality-chornyi/') },
    { k: 'socket',     re: /Socket/i,                         cls: 'B', url: U('/rozetka-ajax-socket-bila/', '/rozetka-ajax-socket-chorna/') },
    { k: 'relay',      re: /\bRelay\b|WallSwitch/i,           cls: 'B', url: U('/kontroler-dystantsiinoho-keruvannia-ajax-relay/') },
    { k: 'mcp',        re: /ManualCallPoint/i,                cls: 'P', url: U('/bezdrotova-knopka-dlia-aktyvatsii-pozhezhnoi-tryvohy-vruchnu-ajax-manualcallpoint-red-jeweller/') },
    { k: 'light',      re: /LightSwitch|LightCore/i,          cls: 'P', url: U('/rozumnyi-odnoklavishnyi-vymykach-ajax-lightswitch-1-gang-bilyi/', '/rozumnyi-odnoklavishnyi-vymykach-ajax-lightswitch-1-gang-chornyi/') },
    { k: 'outlet',     re: /OutletCore/i,                     cls: 'P', url: null },
    { k: 'transmitter', re: /Transmitter/i,                   cls: 'B', url: U('/transmitter-ajax-multitransmitter-bilyi/', '/transmitter-ajax-multitransmitter-chornyi/') },
    { k: 'vhf',        re: /vhfBridge/i,                      cls: 'P', url: null },
    { k: 'rex2',       re: /ReX 2/i,                          cls: 'G', isRex2: true, url: U('/retransliator-syhnalu-ajax-rex-2-bilyi-z-pidtrymkoiu-datchykiv-z-fotoveryfikatsiieiu/', '/retransliator-syhnalu-ajax-rex-2-chornyi-z-pidtrymkoiu-datchykiv-z-fotoveryfikatsiieiu/') },
    { k: 'rex',        re: /\bReX\b(?! 2)/i,                  cls: 'B', isRex: true, url: U('/retransliator-syhnalu-ajax-rex-bilyi/', '/retransliator-syhnalu-ajax-rex-chornyi/') }
  ];
  var ACCESS = [
    { k: 'tag',  name: 'Tag',  url: U('/brelok-keruvannia-ajax-tag-rfid-3pcs-bilyi/', '/brelok-keruvannia-ajax-tag-rfid-3pcs-chornyi/') },
    { k: 'pass', name: 'Pass', url: U('/kartka-keruvannia-ajax-pass-3pcs-bila/', '/kartka-keruvannia-ajax-pass-3pcs-chorna/') }
  ];
  // Що показувати на картці хаба (ключі DEV)
  var FOR_HUB = ['motioncam', 'motion', 'door', 'kptouch', 'kpplus', 'keypad', 'homesiren', 'fire2', 'fire', 'leaks', 'waterstop', 'streetsiren', 'rex2', 'rex'];

  var CLS_TEXT = {
    B: 'Працює з будь-яким хабом Ajax: Hub 2, Hub 2 Plus, Hub BP, Hub Plus і Hub. Через ретранслятор — ReX або ReX 2.',
    P: 'Працює з Hub 2, Hub 2 Plus, Hub BP і Hub Plus. Не підходить лише найперша модель — Ajax Hub (без цифри 2 і без Plus у назві). Через ретранслятор — ReX або ReX 2.',
    G: 'Працює з Hub 2, Hub 2 Plus і Hub BP. Зі старими моделями Ajax Hub і Hub Plus не працює.',
    C: 'Працює з Hub 2, Hub 2 Plus і Hub BP. Зі старими моделями Ajax Hub і Hub Plus не працює. Через ретранслятор — лише ReX 2 (ReX фото не передає).'
  };

  var CSS =
    '#sc-ajax{margin:16px 0 0;padding:14px 16px;border:1px solid #cfe0f5;border-radius:10px;background:#f4f8fd;font-size:14px;line-height:1.4}' +
    '#sc-ajax .sca-t{font-weight:700;font-size:15px;margin:0 0 4px}' +
    '#sc-ajax .sca-x{color:#555;margin:0 0 10px;font-size:13px}' +
    '#sc-ajax .sca-w{color:#8a4b08;background:#fff4e2;border-radius:6px;padding:6px 8px;margin:0 0 10px;font-size:13px}' +
    '#sc-ajax .sca-l{display:flex;flex-direction:column;gap:8px}' +
    '#sc-ajax a.sca-i{display:flex;align-items:center;gap:10px;padding:8px;border:1px solid #d9e5f3;border-radius:8px;background:#fff;color:#1a1a1a;text-decoration:none;transition:border-color .15s}' +
    '#sc-ajax a.sca-i:hover{border-color:#2b7de9}' +
    '#sc-ajax .sca-img{flex:0 0 48px;width:48px;height:48px;object-fit:contain}' +
    '#sc-ajax .sca-n{flex:1;min-width:0;font-size:13px;line-height:1.3}' +
    '#sc-ajax .sca-p{flex:0 0 auto;font-weight:700;white-space:nowrap}' +
    '#sc-ajax .sca-s{font-size:12px;color:#7a828c;margin:10px 0 0}';
  var C = { a: 'sca-i', img: 'sca-img', name: 'sca-n', price: 'sca-p' };   // картка без підпису

  var langPrefix = SC_LANG;

  function title() { return scH1().replace(/\s+/g, ' ').trim(); }

  // Не показуємо на аксесуарах і товарах, яким хаб не потрібен
  var SKIP = /Smartbracket|DummyBox|муляж|кріпильна|кронштейн|корпус|Case\b|JunctionBox|Holder|тримач|Hood|навіс|PSU|блок живлення|Акумулятор Ajax|Батарея CR|ExternalAntenna|антена|EN54|відеокамера|IP-відео|NVR|відеореєстратор|DoorBell|підписка|передплата|Frame|рамка|Cover|панель|SoloButton|SideButton|CenterButton|Bypass|ocBridge|uartBridge|SpaceControl S\b|Fibra|SpeakerPhone/i;

  function detect() {
    var t = title();
    if (!/Ajax/i.test(t) || SKIP.test(t)) return null;
    // Хаб або стартовий комплект
    if (/StarterKit/i.test(t)) {
      if (/Cam Plus/i.test(t)) return { hub: 'hub2plus' };
      if (/Cam|StarterKit 2/i.test(t)) return { hub: 'hub2' };
      if (/Plus/i.test(t)) return { hub: 'hubplus' };
      return { hub: 'hub' };
    }
    if (/централь|\bHub\b/i.test(t) && !/для Hub/i.test(t)) {
      if (/Hub 2 Plus/i.test(t)) return { hub: 'hub2plus' };
      if (/Hub 2\b/i.test(t)) return { hub: /4G/i.test(t) ? 'hub24g' : 'hub2' };
      if (/Hub BP/i.test(t)) return { hub: 'hubbp' };
      if (/Hub Plus/i.test(t)) return { hub: 'hubplus' };
      if (/Hub\b/i.test(t)) return { hub: 'hub' };
    }
    if (/\b(Tag|Pass)\b/.test(t) && /брелок|картка/i.test(t)) return { access: true };
    for (var i = 0; i < DEV.length; i++) if (DEV[i].re.test(t)) return { dev: DEV[i] };
    return null;
  }

  function pickUrl(u, dark) { return langPrefix + (dark ? u.b : u.w); }

  // Спершу версія того ж кольору, що й товар; якщо її нема в наявності — іншого кольору
  function load(item, dark, retry) {
    var url = pickUrl(item.url, dark);
    return scProduct(url).then(function (p) {
      if (!p || !scInStock(p.avail)) {
        if (!retry && item.url.b !== item.url.w) return load(item, !dark, true);
        return null;
      }
      return { url: url, name: p.name, price: p.price, img: p.img, hub: !!item.hub };
    });
  }

  function pickInStock(items, dark, cb) {
    var found = [], i = 0;
    (function next() {
      if (found.length >= MAX || i >= items.length) return cb(found);
      var batch = items.slice(i, i + 4); i += 4;
      Promise.all(batch.map(function (it) { return load(it, dark); })).then(function (res) {
        res.forEach(function (p) {
          var hubs = found.filter(function (x) { return x.hub; }).length;
          if (p && found.length < MAX && !(p.hub && hubs >= 4)) found.push(p);
        });
        next();
      });
    })();
  }

  function build(cfg) {
    var dark = /чорн|black/i.test(title());
    var head, text, warn = '', items = [];

    if (cfg.hub) {
      var h = HUBS[cfg.hub];
      head = 'Сумісні датчики і пристрої';
      text = 'Пристрої Ajax, які працюють з ' + h.name + ' (за таблицею сумісності Ajax).';
      if (cfg.hub === 'hub') warn = 'Ця модель Hub (перше покоління) не підтримує KeyPad Plus, WaterStop, LightSwitch, FireProtect 2 SB, датчики з фотоверифікацією MotionCam, KeyPad TouchScreen і LifeQuality. Для них потрібен Hub 2 або Hub 2 Plus.';
      if (cfg.hub === 'hubplus') warn = 'Hub Plus не підтримує датчики з фотоверифікацією MotionCam, KeyPad TouchScreen, KeyPad Outdoor і LifeQuality. Для них потрібен Hub 2 або Hub 2 Plus.';
      FOR_HUB.forEach(function (k) {
        var d = DEV.filter(function (x) { return x.k === k; })[0];
        if (d && d.url && h.cls.indexOf(d.cls) !== -1) items.push(d);
      });
    } else if (cfg.access) {
      head = 'Потрібна клавіатура зі зчитувачем';
      text = 'Брелоки Tag і картки Pass працюють з клавіатурами KeyPad Plus, KeyPad TouchScreen і KeyPad Outdoor. Звичайна KeyPad їх не зчитує.';
      items = DEV.filter(function (x) { return x.reader; });
    } else {
      var d = cfg.dev;
      head = d.isRex || d.isRex2 ? 'З якими хабами працює' : 'Для роботи потрібен хаб Ajax';
      text = CLS_TEXT[d.cls];
      if (d.isRex2) text = 'ReX 2 працює з Hub 2, Hub 2 Plus і Hub BP і передає фото з MotionCam. З Hub і Hub Plus не працює — для них підійде ReX.';
      if (d.isRex) text = 'ReX працює з Hub, Hub Plus, Hub 2, Hub 2 Plus і Hub BP. Фото з датчиків MotionCam не передає — для них потрібен ReX 2.';
      HUB_ORDER.forEach(function (k) {
        var hb = HUBS[k];
        var ok = d.isRex2 ? hb.cls.indexOf('C') !== -1 : hb.cls.indexOf(d.cls) !== -1;
        if (ok) items.push({ url: hb.url, hub: true });   // показуємо до 4 хабів у наявності
      });
      if (d.reader) items = items.concat(ACCESS);
    }

    var box = document.createElement('div');
    box.id = 'sc-ajax';
    box.innerHTML = '<div class="sca-t"></div><div class="sca-x"></div>' + (warn ? '<div class="sca-w"></div>' : '') +
      '<div class="sca-l"></div><div class="sca-s">Сумісність — за даними Ajax Systems, за умови оновленої прошивки хаба (оновлюється автоматично).</div>';
    box.querySelector('.sca-t').textContent = head;
    box.querySelector('.sca-x').textContent = text;
    if (warn) box.querySelector('.sca-w').textContent = warn;

    var listEl = box.querySelector('.sca-l');
    scNear(box, function () { pickInStock(items, dark, function (found) {
      found.forEach(function (p) {
        if (p.url.replace(/\/$/, '') === location.pathname.replace(/\/$/, '')) return;
        listEl.appendChild(scItem(p, C));
      });
      if (!listEl.children.length) listEl.remove();
    }); });
    return box;
  }

  function init() {
    if (document.getElementById('sc-ajax')) return;
    var anchor = scAnchor();
    if (!anchor) return;
    var cfg = detect();
    if (!cfg) return;
    scStyle('sc-ajax-style', CSS);
    anchor.parentNode.insertBefore(build(cfg), anchor.nextSibling);
  }

  scInit(9, init);
});


/* =====================================================================
 * 10. Оформлення замовлення: АКБ → вантажне відділення, підказки до оплати,
 *     термін відправки (як у плашці на картці, блок 1)
 * ===================================================================== */
scModule(10, function () {
  'use strict';
  if (location.pathname.indexOf('/checkout') === -1) return;

  var MIN_AH = 7;                              // правило вантажного відділення — для АКБ від 7 А·год
  // Вантажні відділення НП: «до 200 кг», «до 1100 кг» або взагалі без ваги в назві
  // («Відділення №1: вул. …») — за даними API Нової пошти такі приймають до 1100 кг
  function isCargo(t) {
    if (/поштомат|пункт/i.test(t)) return false;
    if (/до\s*(200|1000|1100)\s*кг/i.test(t)) return true;
    return /^\s*Відділення\s*№\s*\d+\s*:/i.test(t);
  }
  var POSTOMAT = /поштомат/i;
  var NP_RULES = 'https://novaposhta.ua/forbidden-items/?from=ua&to=ua#acc-h6'; // розділ «Акумулятори та зарядні пристрої»
  // Комісія NovaPay за післяплату для отримувача (novapay.ua, жовтень 2026): 2% + 20 грн; карткою NovaPay — 1% + 10 грн
  var COD = { pct: 0.02, fix: 20, npPct: 0.01, npFix: 10 };
  var PAY_HINTS = {
    '15': 'Оплата при отриманні. Нова пошта бере комісію за післяплату: 2% + 20 грн{sum} (карткою NovaPay у застосунку — 1% + 10 грн).',
    '22': 'Оплата карткою одразу після оформлення — без комісії за післяплату{save}. Залишиться лише отримати посилку.',
    '12': 'Надішлемо рахунок для оплати. Вкажіть, будь ласка, у коментарі до замовлення назву компанії та ЄДРПОУ (для ФОП — ІПН). Відправляємо після надходження коштів на рахунок.'
  };
  function orderSum() {
    var t = document.querySelector('#checkout-container .j-total-sum, .order-summary .j-total-sum, .j-total-sum');
    return t ? scSum(t.textContent) : 0;
  }
  function codFee() { var s = orderSum(); return s > 0 ? Math.round(s * COD.pct + COD.fix) : 0; }

  var CSS =
    '.sc-co-note{box-sizing:border-box;margin:8px 0 4px;padding:9px 12px;border-radius:8px;font-size:14px;line-height:1.4}' +
    '.sc-co-note.warn{background:#fff4e2;border:1px solid #f3d29b;color:#7a4306}' +
    '.sc-co-note.info{background:#f3f7fb;border:1px solid #dbe5ef;color:#3d4a57}' +
    '#sc-co-ship{background:#f1f8f1;border:1px solid #cfe5cf;color:#1d2733;margin-bottom:12px}' +
    '#sc-co-total{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin:4px 0 12px;font-size:15px;color:#1d2733}' +
    '#sc-co-total b{font-size:18px;white-space:nowrap}#sc-co-total .sub{display:block;font-size:12.5px;color:#5f6b78;margin-top:2px}' +
    '#sc-co-ship .sub{font-size:13px;color:#4c5a67;margin-top:2px}';

  function el(id, cls, after) {
    var n = document.getElementById(id);
    if (!n) {
      n = document.createElement('div');
      n.id = id; n.className = 'sc-co-note ' + cls;
      after.parentNode.insertBefore(n, after.nextSibling);
    }
    return n;
  }
  function setText(n, text) {
    if (!text) { if (n) n.remove(); return; }
    if (n.getAttribute('data-t') !== text) { n.textContent = text; n.setAttribute('data-t', text); }
  }
  var form = scCheckout;
  function sel(q) { return form().querySelector(q); }
  function shown(s) {                          // select прихований плагіном — дивимося на його обгортку
    var box = s && s.parentElement;
    return !!(box && box.offsetParent !== null);
  }
  var optText = scOptText;
  // Видима кнопка «Оформити / Підтвердити» і її рядок форми (мобільна версія)
  function submitRow() {
    var btn = [].filter.call(document.querySelectorAll('#checkout-container button'), function (x) {
      return x.offsetParent !== null && /оформити|підтвердити/i.test(x.textContent);
    })[0];
    return btn && (btn.closest('.form-item') || btn);
  }

  function cartItems() {
    var out = [];
    document.querySelectorAll('.j-cart-product .order-i-title a, .j-cart-product .cart-item__title a').forEach(function (a) {
      var t = a.textContent.replace(/\s+/g, ' ').trim();
      var h = a.getAttribute('href');
      if (t && h && !out.some(function (x) { return x.url === h; })) out.push({ name: t, url: h });
    });
    return out;
  }
  function batteryAh(name) {
    if (!/акумулятор|акб|батаре/i.test(name)) return 0;
    var m = name.replace(',', '.').match(/(\d+(?:\.\d+)?)\s*(?:Ah|А\*?·?год|Аг|Ач)/i);
    return m ? parseFloat(m[1]) : 0;
  }

  // для блоку 48 (карта відділень): у кошику АКБ від 7 А·год → без поштоматів
  window.scCoHasBattery = function () { return cartItems().some(function (i) { return batteryAh(i.name) >= MIN_AH; }); };

  /* ---- 1. АКБ і вантажне відділення ---- */
  function batteryNote() {
    var hasBat = cartItems().some(function (i) { return batteryAh(i.name) >= MIN_AH; });
    var type = sel('select[name="Delivery[delivery_type]"]');
    var wh = sel('select[name^="Delivery[delivery_method]"]');
    var old = document.getElementById('sc-co-akb');
    if (!hasBat || !type) return setText(old, '');

    var typeText = optText(type), text = '';
    if (POSTOMAT.test(typeText)) {
      text = 'За правилами Нової пошти акумулятори не приймають у поштомати — лише у вантажних відділеннях або кур’єром на адресу. Будь ласка, оберіть доставку «Новою поштою» і відділення з позначкою «до 200 кг», «до 1100 кг» або без обмеження ваги в назві. Якщо у вашому населеному пункті такого немає — підійде звичайне відділення.';
    } else if (wh && shown(wh)) {
      var hasCargo = [].some.call(wh.options, function (o) { return isCargo(o.textContent); });
      var cur = optText(wh);
      if (hasCargo && !isCargo(cur)) {
        text = 'За правилами Нової пошти акумулятори приймають лише у вантажних відділеннях або кур’єром на адресу. Щоб посилка не затрималась, оберіть, будь ласка, відділення з позначкою «до 200 кг», «до 1100 кг» або без обмеження ваги в назві.';
      } else if (!hasCargo && POSTOMAT.test(cur)) {
        text = 'За правилами Нової пошти акумулятори не приймають у поштомати. Будь ласка, оберіть відділення Нової пошти.';
      }
    }
    if (!text) return setText(old, '');
    var anchor = (wh && shown(wh) ? wh : type).parentElement;
    var n = el('sc-co-akb', 'warn', anchor);
    if (n.getAttribute('data-t') !== text) {
      n.textContent = text + ' ';
      var a = document.createElement('a');
      a.href = NP_RULES; a.target = '_blank'; a.rel = 'noopener';
      a.textContent = 'Правила Нової пошти';
      a.style.cssText = 'color:inherit;text-decoration:underline';
      n.appendChild(a);
      n.setAttribute('data-t', text);
    }
  }

  /* ---- 2. Підказка до способу оплати ---- */
  function payNote() {
    var p = sel('select[name="Payment[payment_type]"]');
    var old = document.getElementById('sc-co-pay');
    var hint = p && shown(p) ? PAY_HINTS[p.value] : '';
    var fee = codFee();
    if (hint) hint = hint.replace('{sum}', fee ? ' — для цього замовлення ≈ ' + fee + ' грн' : '')
                         .replace('{save}', fee ? ' (економія ≈ ' + fee + ' грн)' : '');
    if (!hint) return setText(old, '');
    setText(el('sc-co-pay', 'info', p.parentElement), hint);
    if (p.value === '12') openComment();
  }

  // Безнал: лише підказка всередині поля коментаря. Кнопку «Додати коментар» НЕ натискаємо —
  // це <button> всередині форми замовлення, натискання може відправити форму.
  function openComment() {
    var ta = form().querySelector('textarea[name="Recipient[comment]"]');
    if (ta && !ta.placeholder) ta.placeholder = 'Назва компанії, ЄДРПОУ або ІПН ФОП';
  }

  /* ---- 4. Термін відправки (лише якщо всі товари в наявності) ---- */
  var stockOk = null, stockKey = '';
  function checkStock() {
    var items = cartItems(), key = items.map(function (i) { return i.url; }).join('|');
    if (!items.length || typeof scProduct !== 'function') { stockOk = false; return; }
    if (key === stockKey) return;
    stockKey = key; stockOk = null;
    Promise.all(items.map(function (i) { return scProduct(i.url); })).then(function (res) {
      if (key !== stockKey) return;
      stockOk = res.every(function (p) { return p && scInStock(p.avail); });
      shipNote();
    });
  }
  function shipNote() {
    var old = document.getElementById('sc-co-ship');
    // десктоп: .checkout-footer; мобільна: блок з кнопкою «Оформити замовлення»
    var foot = document.querySelector('#checkout-container .checkout-footer') || submitRow();
    if (!stockOk || typeof window.scShipText !== 'function' || !foot) return setText(old, '');
    var t = window.scShipText();
    var html = '🚚 <strong>' + t.main + '</strong>' + t.lines.map(function (l) { return '<div class="sub">' + l + '</div>'; }).join('');
    var n = old;
    if (!n) {
      n = document.createElement('div');
      n.id = 'sc-co-ship'; n.className = 'sc-co-note';
      foot.parentNode.insertBefore(n, foot);
    }
    if (n.getAttribute('data-t') !== html) { n.innerHTML = html; n.setAttribute('data-t', html); }
  }

  /* ---- 5. Мобільна: підсумок над кнопкою «Оформити» (кошик на мобільній — аж під кнопкою) ---- */
  function totalNote() {
    var old = document.getElementById('sc-co-total');
    var foot = submitRow();
    var sum = orderSum();
    if (window.innerWidth >= 768 || !foot || !sum || document.querySelector('#checkout-container .checkout-footer')) { if (old) old.remove(); return; }
    var dlv = window.scDlvPrice || 0;
    var html = '<span>Разом за товари' + (dlv ? '<span class="sub">+ доставка ≈ ' + dlv + ' грн — при отриманні</span>' : '') + '</span>' +
      '<b>' + Math.round(sum).toLocaleString('uk-UA') + ' грн</b>';
    if (!old) { old = document.createElement('div'); old.id = 'sc-co-total'; }
    if (old.nextElementSibling !== foot) foot.parentNode.insertBefore(old, foot);   // після плашки відправки, перед кнопкою
    if (old.getAttribute('data-t') !== html) { old.innerHTML = html; old.setAttribute('data-t', html); }
  }

  /* ---- 6. Поштомат: підпис поля «Відділення» → «Поштомат» ---- */
  function labelNote() {
    var wh = sel('select[name^="Delivery[delivery_method]"]');
    var item = wh && (wh.closest('.j-delivery-method') || wh.closest('.form-item, .form-row, .checkout-step__item'));   // десктоп: підпис у .j-delivery-method
    if (!item) return;
    var post = POSTOMAT.test(optText(sel('select[name="Delivery[delivery_type]"]')));
    [].forEach.call(item.querySelectorAll('label, div, span, dt, p'), function (e) {   // десктоп: <dt class="form-head">
      if (e.children.length) return;
      var t = e.textContent.trim();
      if (post && t === 'Відділення') e.textContent = 'Поштомат';
      else if (!post && t === 'Поштомат') e.textContent = 'Відділення';
    });
  }

  function tick() {
    try { batteryNote(); payNote(); checkStock(); shipNote(); } catch (e) {}
    try { totalNote(); labelNote(); } catch (e) {}
  }

  function start() {
    scStyle('sc-co-style', CSS);
    tick();
    // Поля оформлення — плагін selectboxit, події change ненадійні; перевіряємо стан щосекунди
    setInterval(tick, 1000);
  }
  scReady(scSafe(10, start));
});


/* =====================================================================
 * 11. Оформлення замовлення → орієнтовна вартість доставки Новою поштою з Києва
 *     Тарифи «Посилки до 30 кг» (між відділеннями, за кожне місце), жовтень 2026
 * ===================================================================== */
scModule(11, function () {
  'use strict';
  if (location.pathname.indexOf('/checkout') === -1) return;

  var CFG = SC_NP;              // тарифи — загальні з карткою товару (блок 1)

  /* ---- вага товару з картки (кеш у браузері на 7 днів) ---- */
  var wMem = {};
  var parseKg = scKg;
  function weightOf(url) {
    if (wMem[url]) return wMem[url];
    try {
      var c = JSON.parse(localStorage.getItem('scw:' + url));
      if (c && Date.now() - c.t < 7 * 86400000) return (wMem[url] = Promise.resolve(c.kg));
    } catch (e) {}
    return (wMem[url] = fetch(url, { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error(r.status);       // 404/500 не кешуємо на 7 днів — вага за замовчуванням лише цього разу
      return r.text();
    }).then(function (html) {
      var d = new DOMParser().parseFromString(html, 'text/html'), kg = 0;
      [].some.call(d.querySelectorAll('tr'), function (tr) {
        if (tr.children.length === 2 && /^\s*вага\s*$/i.test(tr.children[0].textContent)) { kg = parseKg(tr.children[1].textContent); return kg > 0; }
        return false;
      });
      try { localStorage.setItem('scw:' + url, JSON.stringify({ t: Date.now(), kg: kg })); } catch (e) {}
      return kg;
    }).catch(function () { return 0; }));
  }

  var form = scCheckout, optText = scOptText;
  function cityText() {
    var c = form().querySelector('[name="Recipient[delivery_city]"]');
    if (!c) return '';
    if (c.tagName === 'SELECT') return c.value ? optText(c) : '';   // мобільна: пункт «Виберіть місто» (value '') — місто ще не обрано
    return (c.value || '').trim();
  }
  function items() {
    return [].map.call(document.querySelectorAll('.j-cart-product'), function (li) {
      var a = li.querySelector('.order-i-title a, .cart-item__title a');
      var q = li.querySelector('input[type="number"], input[name*="quantity"], input[type="text"]');
      return a ? { url: a.getAttribute('href'), qty: Math.max(1, parseInt(q && q.value, 10) || 1) } : null;
    }).filter(Boolean);
  }
  function orderSum() {
    var t = document.querySelector('.j-total-sum');
    return t ? scSum(t.textContent) : 0;
  }

  var CSS = '#sc-co-dlv-aside{margin:-2px 0 10px;padding:0 24px;text-align:right;font-size:13px;color:#5f6b78;list-style:none}' +
    'li#sc-co-dlv-aside{margin-top:-14px;padding-right:0}' +
    '#sc-co-dlv{box-sizing:border-box;margin:8px 0 4px;padding:9px 12px;border-radius:8px;font-size:14px;line-height:1.4;background:#f3f7fb;border:1px solid #dbe5ef;color:#3d4a57}';

  var lastKey = '', lastText = '', lastShort = '', busy = false;
  // Рядок «Доставка» у блоці «Ваше замовлення» праворуч: додаємо орієнтовну суму під ним
  function renderAside(short) {
    var old = document.getElementById('sc-co-dlv-aside');
    var row = document.querySelector('#cart .j-delivery-commission');
    if (!short || !row || row.offsetParent === null) { if (old) old.remove(); return; }
    if (!old || old.previousElementSibling !== row) {
      if (old) old.remove();
      old = document.createElement(row.tagName === 'LI' ? 'li' : 'div'); old.id = 'sc-co-dlv-aside';   // мобільна: список <ul>
      row.parentNode.insertBefore(old, row.nextSibling);
    }
    if (old.textContent !== short) old.textContent = short;
  }

  function render(text, short) {
    renderAside(text ? short : '');
    var old = document.getElementById('sc-co-dlv');
    var type = form().querySelector('select[name="Delivery[delivery_type]"]');
    var wh = form().querySelector('select[name^="Delivery[delivery_method]"]');
    var anchor = wh && wh.parentElement && wh.parentElement.offsetParent !== null ? wh.parentElement : (type && type.parentElement);
    if (!text || !anchor) { if (old) old.remove(); return; }
    if (!old) {
      old = document.createElement('div'); old.id = 'sc-co-dlv';
      var after = document.getElementById('sc-co-akb');
      after = after && after.parentNode === anchor.parentNode ? after : anchor;
      after.parentNode.insertBefore(old, after.nextSibling);
    }
    if (old.textContent !== text) old.textContent = text;
  }

  function tick() {
    var list = items(), city = cityText(), sum = orderSum();
    var typeText = optText(form().querySelector('select[name="Delivery[delivery_type]"]'));
    var whText = optText(form().querySelector('select[name^="Delivery[delivery_method]"]'));
    var key = JSON.stringify([list, city, sum, typeText, whText]);
    if (busy) return;
    if (key === lastKey) return render(lastText, lastShort);   // Хорошоп іноді перемальовує блок доставки
    if (!list.length || !city || sum >= CFG.freeFrom) { lastKey = key; lastText = ''; window.scDlvPrice = 0; return render(''); }
    busy = true;
    Promise.all(list.map(function (i) { return weightOf(i.url); })).then(function (ws) {
      busy = false; lastKey = key;
      var kg = 0;
      list.forEach(function (it, n) { kg += (ws[n] || CFG.defaultKg) * it.qty; });
      if (kg > CFG.maxKg) { window.scDlvPrice = 0; return render(lastText = 'Доставка Новою поштою: вартість для посилки понад 30 кг уточнимо після оформлення.', lastShort = 'вартість уточнимо'); }
      var local = /^(м\.\s*)?Київ$/i.test(city.replace(/\s*\(.*\)\s*$/, ""));
      var add = 0;
      if (!local && /^(с\.|смт|сел\.|с-ще|селище)/i.test(city)) add += CFG.village;
      var courier = /кур/i.test(typeText);
      if (courier) add += CFG.courier;
      else if (/поштомат/i.test(typeText) || /поштомат/i.test(whText)) add += CFG.postomat;
      var price = scNpPrice(kg, sum, local, add);
      window.scDlvPrice = price;
      render(lastText = (courier ? 'Доставка кур’єром Нової пошти' : 'Доставка Новою поштою') + ' — орієнтовно ' + price + ' грн, оплачується при отриманні за тарифами перевізника.', lastShort = 'орієнтовно ≈ ' + price + ' грн');
    }, function () { busy = false; });
  }

  function start() {
    scStyle('sc-co-dlv-style', CSS);
    var t = scSafe(11, tick);
    t();
    setInterval(t, 1000);
  }
  scReady(scSafe(11, start));
});


/* =====================================================================
 * 12. Google Customer Reviews — запрошення залишити відгук після замовлення
 *     Лише на сторінці «Ваше замовлення отримано», з реальним номером, e-mail і датою.
 *     Без e-mail Google опитування не надсилає — тоді нічого не показуємо.
 * ===================================================================== */
scModule(12, function () {
  'use strict';
  var MERCHANT_ID = 5698392861;
  var onComplete = /checkout.*complete|complete.*order/i.test(location.pathname);

  // Старий шаблонний код у налаштуваннях Хорошопа викликає renderOptIn на кожній сторінці з «ORDER_ID» —
  // вимикаємо його, щоб не було помилок (сам шаблон краще видалити зі «Скриптів»)
  try { window.renderOptIn = function () {}; } catch (e) {}
  if (!onComplete) return;

  function data() {
    var main = document.querySelector('main') || document.body;
    var t = (main.innerText || '').replace(/\u00a0/g, ' ');
    var num = (t.match(/замовлен\S*\s*(?:№|#)?\s*(\d{3,10})/i) || [])[1];
    var cut = t.search(/ваше замовлення\s*\n/i);                     // e-mail клієнта — у блоці даних до списку товарів
    var head = cut > 0 ? t.slice(0, cut) : t;
    // лише e-mail після підпису «E-mail» і не адреса самого магазину
    var email = (head.match(/e-?mail\s*:?\s*([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/i) || [])[1];
    if (email && /safecity/i.test(email)) email = '';
    return num && email ? { order_id: num, email: email } : null;
  }

  function render() {
    var d = data();
    if (!d || !window.gapi || window.__scGcrDone) return;
    window.__scGcrDone = true;
    var date = typeof window.scDeliveryDate === 'function' ? window.scDeliveryDate() : '';
    window.gapi.load('surveyoptin', function () {
      window.gapi.surveyoptin.render({
        merchant_id: MERCHANT_ID,
        order_id: d.order_id,
        email: d.email,
        delivery_country: 'UA',
        estimated_delivery_date: date
      });
    });
  }

  function start() {
    if (!data()) return;                                   // немає e-mail — Google не зможе надіслати опитування
    window.scRenderOptIn = render;
    if (window.gapi && window.gapi.load) return render();
    var s = document.createElement('script');
    s.src = 'https://apis.google.com/js/platform.js?onload=scRenderOptIn';
    s.async = true; s.defer = true;
    document.head.appendChild(s);
  }

  var tries = 0;
  (function wait() {                                        // сторінка може дорендерюватись — чекаємо дані до 20 с
    if (data() || tries++ > 40) return start();
    setTimeout(wait, 500);
  })();
});


/* =====================================================================
 * 13. Мобільна картка → закріплена внизу панель «ціна + Купити»
 *     Видно, поки основної кнопки «Купити» немає на екрані (ще не догорнули або вже прогорнули)
 * ===================================================================== */
scModule(13, function () {
  'use strict';

  var CSS =
    '#sc-sticky{position:fixed;left:0;right:0;bottom:0;z-index:350;display:flex;align-items:center;gap:12px;' +
    'padding:10px 16px calc(10px + env(safe-area-inset-bottom,0px));background:#fff;border-top:1px solid #e3e8ee;' +
    'box-shadow:0 -4px 16px rgba(0,0,0,.08);transform:translateY(110%);transition:transform .2s ease;box-sizing:border-box}' +
    '#sc-sticky.on{transform:none}' +
    '#sc-sticky .scs-i{flex:1;min-width:0;line-height:1.25}' +
    '#sc-sticky .scs-n{display:block;font-size:12px;color:#5f6b78;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '#sc-sticky .scs-p{display:block;font-size:18px;font-weight:700;color:#1d2733;white-space:nowrap}' +
    '#sc-sticky button{flex:0 0 auto;min-width:130px;height:44px;margin:0}' +
    'body.sc-sticky-pad{padding-bottom:72px}';

  var BUY = '.product-card__buy-button button, button.j-buy-button-add[data-skin="mobile"]';

  function init() {
    if (document.getElementById('sc-sticky')) return;
    var buy = document.querySelector(BUY);
    if (!buy || window.innerWidth >= 768) return;                 // лише мобільна версія
    if (!document.querySelector(SC_AVAIL_SEL)) return;
    var priceMeta = document.querySelector('[itemprop="offers"] [itemprop="price"], .product-card__price [itemprop="price"]');
    var pn = priceMeta ? parseFloat(priceMeta.getAttribute('content')) : 0;
    if (!pn) return;

    scStyle('sc-sticky-style', CSS);
    var bar = document.createElement('div');
    bar.id = 'sc-sticky';
    bar.innerHTML = '<span class="scs-i"><span class="scs-n"></span><span class="scs-p"></span></span>' +
      '<button type="button" class="btn btn--primary"></button>';
    bar.querySelector('.scs-n').textContent = scH1().trim();
    bar.querySelector('.scs-p').textContent = Math.round(pn).toLocaleString('uk-UA') + ' грн';
    var btn = bar.querySelector('button');
    // Хорошоп може перемалювати кнопку після «Купити» — тоді беремо нову, інакше клік іде у від'єднаний елемент,
    // а панель за нульовими координатами старої кнопки більше не з'являється
    function cur() {
      if (!buy.isConnected) { var b = document.querySelector(BUY); if (b) buy = b; }
      return buy;
    }
    function sync() {                                             // «Купити» / «В кошику» — як в основній кнопці
      var t = (cur().textContent || '').replace(/\s+/g, ' ').trim() || 'Купити';
      if (btn.textContent !== t) btn.textContent = t;
    }
    sync();
    btn.addEventListener('click', function () { cur().click(); setTimeout(scSafe(13, sync), 1500); });
    document.body.appendChild(bar);
    document.body.classList.add('sc-sticky-pad');

    var ticking = false;
    function check() {                                            // показуємо, поки основної кнопки не видно (вище або нижче екрана)
      ticking = false;
      var r = cur().getBoundingClientRect();
      var hidden = r.bottom < 0 || r.top > window.innerHeight - 8;
      if (bar.classList.contains('on') !== hidden) { bar.classList.toggle('on', hidden); if (hidden) sync(); }
    }
    var safeCheck = scSafe(13, check);
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; setTimeout(safeCheck, 60); }   // не rAF: у фонових вкладках він «засинає»
    }, { passive: true });
    check();
  }

  scIdle(scSafe(13, init));
});


/* =====================================================================
 * 14. «Знайшли дешевше? Напишіть нам» — ВИДАЛЕНО 19.11.2026 (за весь час ніхто не написав).
 *     Код — в історії git (коміт до 19.11.2026), якщо знадобиться повернути.
 * ===================================================================== */


/* =====================================================================
 * 15. Картка товару → плашка довіри під «Купити» (картки як у TRINITI):
 *     Оплата при отриманні · Гарантія N місяців (з характеристик товару) · Повернення 14 днів
 * ===================================================================== */
scModule(15, function () {
  'use strict';

  var GREEN = '#38ab87';
  // 19.11.2026: компактний вигляд — один рядок «іконка + текст» замість трьох карток (картка товару перевантажена).
  // Повернути картки — TRUST_COMPACT = false.
  var TRUST_COMPACT = true;
  // 26.11.2026: компактний вигляд — три рівні колонки «значок / назва / значення» в одній рамці (варіант А, рішення власника):
  // рядок переносився 2 + 1, значки були різного стилю. Повернути рядок — TRUST_COLS = false.
  var TRUST_COLS = true;
  var ICONS = {
    pay: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#38ab87" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="13" rx="2"/><circle cx="12" cy="12.5" r="2.6"/><path d="M6 9.5v.01M18 15.5v.01"/></svg>',
    warranty: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#2E9E4F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 2.6v5.6c0 4.4-3 8.2-7 9.8-4-1.6-7-5.4-7-9.8V5.6z"/><path d="M9 12l2.2 2.2L15.5 10"/></svg>',
    ret: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#2E9E4F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>'
  };

  var CSS =
    '#sc-trust{display:grid;grid-template-columns:repeat(var(--n,3),minmax(0,1fr));gap:8px;margin:12px 0 0;padding:0;list-style:none;box-sizing:border-box}' +
    '#sc-trust li{margin:0;padding:10px;border:1px solid #e3e8ee;border-radius:10px;background:#fff;box-sizing:border-box;min-width:0}' +
    '#sc-trust li:before{content:none}' +
    '#sc-trust .sct-in{display:block;color:inherit;text-decoration:none}' +
    '#sc-trust .sct-i{display:block;width:22px;height:22px;margin-bottom:6px}' +
    '#sc-trust .sct-i svg{display:block}' +
    '#sc-trust .sct-t{display:block;font-size:14px;font-weight:600;color:#1d2733;line-height:1.25;overflow-wrap:break-word}' +
    '#sc-trust .sct-v{display:block;font-size:13px;color:' + GREEN + ';line-height:1.3;margin-top:2px;overflow-wrap:break-word}' +
    // широка колонка (десктоп) — іконка зліва, як у TRINITI
    '#sc-trust.wide li{display:flex}#sc-trust.wide .sct-in{display:flex;align-items:center;gap:10px;width:100%}' +
    '#sc-trust.wide .sct-i{flex:0 0 22px;margin:0}' +
    '#sc-trust li:hover{border-color:#cfd8e2}' +
    // компактний рядок
    '#sc-trust.compact{display:flex;flex-wrap:wrap;gap:6px 14px;margin:10px 0 0}' +
    '#sc-trust.compact li{padding:0;border:0;background:none;border-radius:0}' +
    '#sc-trust.compact .sct-in{display:inline-flex;align-items:center;gap:6px;font-size:13.5px;color:#3d4a57;line-height:1.3}' +
    '#sc-trust.compact a.sct-in:hover{color:#1d2733;text-decoration:underline;text-underline-offset:2px}' +
    '#sc-trust.compact .sct-i{flex:0 0 16px;width:16px;height:16px;margin:0}' +
    '#sc-trust.compact .sct-i svg{width:16px;height:16px}' +
    '#sc-trust.compact .sct-t,#sc-trust.compact .sct-v{display:inline;font-size:inherit;font-weight:400;color:inherit;margin:0}' +
    '#sc-trust.compact .sct-t:after{content:" "}' +
    // три колонки в рамці (TRUST_COLS)
    '#sc-trust.cols{display:grid;grid-template-columns:repeat(var(--n,3),minmax(0,1fr));gap:0;margin:12px 0 0;padding:10px 2px;' +
      'border:1px solid #e3e8e5;border-radius:12px;background:#fff}' +
    '#sc-trust.cols li,#sc-trust.cols li:hover{padding:0 4px;border:0;border-radius:0;background:none;text-align:center}' +
    '#sc-trust.cols li+li,#sc-trust.cols li+li:hover{border-left:1px solid #e3e8e5}' +
    '#sc-trust.cols .sct-in{display:flex;flex-direction:column;align-items:center;gap:1px}' +
    '#sc-trust.cols .sct-i{width:22px;height:22px;margin:0 0 3px}' +
    '#sc-trust.cols .sct-t{display:block;font-size:13.5px;font-weight:600;color:#1d2733;line-height:1.25}' +
    '#sc-trust.cols .sct-v{display:block;font-size:12.5px;color:#2E9E4F;line-height:1.3;margin:0}' +
    '#sc-trust.cols a.sct-in:hover .sct-t{text-decoration:underline;text-underline-offset:2px}';

  // «24 міс.» / «12 місяців» / «1 рік» → 24 / 12 / 12
  function warrantyMonths() {
    var v = scGet(scFeatures(), /^(гарантія|гарантия|гарантійний термін|гарантийный срок)/);
    var m = v.replace(',', '.').match(/(\d+(?:\.\d+)?)\s*(міс|мес|m|рік|роки|років|год|лет|р\.?)/i);
    if (!m) return 0;
    var n = parseFloat(m[1]);
    if (/^(рік|роки|років|год|лет|р)/i.test(m[2])) n = n * 12;
    return n >= 1 && n <= 120 ? Math.round(n) : 0;
  }
  function months(n) {
    var d = n % 10, dd = n % 100;
    return n + ' ' + (d === 1 && dd !== 11 ? 'місяць' : d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? 'місяці' : 'місяців');
  }

  function init() {
    if (document.getElementById('sc-trust')) return;
    var anchor = scAnchor();
    if (!anchor) return;
    var items = [{ i: 'pay', t: 'Оплата', v: 'при отриманні', href: '/oplata-i-dostavka/' }];
    var w = warrantyMonths();
    if (w) items.push({ i: 'warranty', t: 'Гарантія', v: TRUST_COMPACT ? w + ' міс.' : months(w) });
    items.push({ i: 'ret', t: 'Повернення', v: '14 днів', href: '/obmin-ta-povernennya/' });

    scStyle('sc-trust-style', CSS);
    var lang = /^\/ru\//.test(location.pathname) ? '/ru' : '';   // лише /ru: сторінок оплати/повернення англійською немає
    var ul = document.createElement('ul');
    ul.id = 'sc-trust';
    ul.style.setProperty('--n', items.length);
    items.forEach(function (it) {
      var li = document.createElement('li');
      var inner = document.createElement(it.href ? 'a' : 'div');
      inner.className = 'sct-in';
      if (it.href) { inner.href = lang + it.href; inner.target = '_blank'; inner.rel = 'noopener'; }
      inner.innerHTML = '<span class="sct-i" aria-hidden="true">' + ICONS[it.i] + '</span><span><span class="sct-t"></span><span class="sct-v"></span></span>';
      inner.querySelector('.sct-t').textContent = TRUST_COMPACT && it.i === 'pay' ? 'Оплата' : it.t;
      inner.querySelector('.sct-v').textContent = it.v;
      li.appendChild(inner);
      ul.appendChild(li);
    });

    // під кнопками «Купити / Замовити швидко» (блок «Або напишіть нам» потім стане між ними — блок 35).
    // До 19.11.2026 рівнялися на «Знайшли дешевше?» (блок 14, прибрано); без нього не ставимо над кнопками
    anchor.parentNode.insertBefore(ul, anchor.nextSibling);
    // на десктопі блок кнопок має великий нижній відступ — підтягуємо плашку ближче до кнопок
    var prev = ul.previousElementSibling;
    var mb = prev ? parseFloat(getComputedStyle(prev).marginBottom) || 0 : 0;
    if (mb > 16) ul.style.marginTop = (12 - mb) + 'px';
    if (TRUST_COMPACT) { ul.className = TRUST_COLS ? 'cols' : 'compact'; return; }
    // кожна картка ширша за 150 px — іконку ставимо зліва
    if (ul.offsetWidth / items.length >= 150) ul.className = 'wide';
  }

  scInit(15, init);
});


/* =====================================================================
 * 16. Товар не в наявності → «Надішлемо SMS, коли з'явиться» + посилання на Telegram-бот
 *     SMS (21.12.2026): номер → веб-застосунок проєкту замовлень (SC_STOCK_URL, type=stock,
 *       safecity-apps-script/orders/stock-sms.gs) → таблиця + Telegram власнику; коли картка на сайті знову
 *       «В наявності», клієнт отримує одне SMS. Порожній SC_STOCK_URL — форми немає, лишається Telegram.
 *     Telegram: клієнтський бот (start=stock_<артикул>) сам пише клієнту, щойно товар з'явиться у фіді.
 *     GA4: sc_stock_sms (заявка прийнята), sc_stock_tg (клік по Telegram).
 * ===================================================================== */
var SC_STOCK_URL = 'https://script.google.com/macros/s/AKfycbzrRv3TtWg9AQ1A3B0I3DTkQ6-JjNoBv2U8dJcbjhgGsUu6P_qjXKz17McIWZ6tGwUB/exec';
scModule(16, function () {
  'use strict';

  var CSS =
    '#sc-stock{box-sizing:border-box;width:100%;margin:12px 0 0;padding:12px;border:1px solid #cfe5cf;border-radius:12px;' +
      'background:#f4faf4;color:#1d2733;font-size:14px;line-height:1.35;text-align:left}' +
    '#sc-stock *{box-sizing:border-box}' +
    '#sc-stock form{margin:0;padding:0}' +
    '#sc-stock label{display:block;margin:0 0 8px;padding:0;font-size:15px;font-weight:600;color:#1d2733;line-height:1.3}' +
    '#sc-stock .scs-r{display:flex;flex-wrap:wrap;gap:8px}' +
    '#sc-stock .scs-r input{flex:1 1 160px;width:auto;min-width:0;height:44px;margin:0;padding:0 12px;border:1px solid #cfd8e2;border-radius:8px;' +
      'background:#fff;color:#1d2733;font:inherit;font-size:16px;box-shadow:none}' +
    '#sc-stock .scs-r input:focus{border-color:#1f7f5c;outline:0;box-shadow:0 0 0 2px rgba(31,127,92,.2)}' +
    '#sc-stock .scs-r button{flex:1 0 auto;height:44px;margin:0;padding:0 16px;border:0;border-radius:8px;background:#1f7f5c;color:#fff;' +
      'font:inherit;font-size:15px;font-weight:600;cursor:pointer;white-space:nowrap}' +
    '#sc-stock .scs-r button:hover{background:#196a4c}' +
    '#sc-stock .scs-r button[disabled]{opacity:.6;cursor:default}' +
    '#sc-stock .scs-hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}' +
    '#sc-stock .scs-e{margin:6px 0 0;padding:0;font-size:13px;color:#b3261e}' +
    '#sc-stock .scs-e:empty,#sc-stock .scs-ok:empty{display:none}' +
    '#sc-stock .scs-ok{margin:0;padding:0;font-size:15px;color:#1f7a3a}' +
    '#sc-stock .scs-s{display:block;margin:6px 0 0;font-size:12.5px;color:#5f6b78}' +
    '#sc-stock .scs-tg{display:inline-flex;align-items:center;gap:6px;margin:10px 0 0;font-size:14px;color:#1a6fb0;text-decoration:none}' +
    '#sc-stock .scs-tg:hover{text-decoration:underline}' +
    '#sc-stock .scs-tg svg{flex:0 0 18px}';
  var TG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#2AABEE"/>' +
    '<path d="M5.4 11.7l11.2-4.3c.5-.2 1 .1.8.9l-1.9 9c-.1.6-.5.8-1 .5l-2.9-2.1-1.4 1.3c-.2.2-.3.3-.6.3l.2-3 5.4-4.9c.2-.2 0-.3-.3-.1l-6.7 4.2-2.9-.9c-.6-.2-.6-.6.1-.9z" fill="#fff"/></svg>';

  function track(ev, p) {
    try { (window.dataLayer = window.dataLayer || []).push(Object.assign({ event: ev }, p)); } catch (x) {}
    try { if (typeof window.gtag === 'function') window.gtag('event', ev, p); } catch (x) {}
  }
  // український мобільний → 380XXXXXXXXX, інакше ''
  function phone(v) {
    var d = String(v).replace(/\D/g, '');
    if (/^0\d{9}$/.test(d)) d = '38' + d;
    else if (/^80\d{9}$/.test(d)) d = '3' + d;
    return /^380(39|50|6[3678]|7[357]|89|9[1-9])\d{7}$/.test(d) ? d : '';
  }

  function init() {
    var bot = typeof SC_CLIENT_BOT !== 'undefined' && SC_CLIENT_BOT, sms = window.SC_STOCK_URL_TEST || SC_STOCK_URL;
    if (document.getElementById('sc-stock') || (!bot && !sms)) return;
    var anchor = scAnchor();
    if (!anchor) return;
    var av = document.querySelector('[itemprop="availability"]');
    var href = av ? av.getAttribute('href') || av.getAttribute('content') || '' : '';
    if (!/OutOfStock|SoldOut|Discontinued/i.test(href)) return;   // лише «Немає в наявності»
    var art = scArt().replace(/[^\w-]/g, '').slice(0, 50);
    if (!art) return;

    scStyle('sc-stock-style', CSS);
    var box = document.createElement('div');
    box.id = 'sc-stock';
    box.innerHTML =
      (sms ? '<form novalidate><label for="sc-stock-tel">Надішлемо SMS, коли з’явиться</label>' +
        '<div class="scs-r"><input id="sc-stock-tel" type="tel" inputmode="tel" autocomplete="tel" placeholder="+380 __ ___ __ __">' +
        '<button type="submit">Повідомити мене</button></div>' +
        '<input class="scs-hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">' +
        '<p class="scs-e" role="alert"></p><span class="scs-s">Одне SMS про цей товар, без реклами</span></form>' +
        '<p class="scs-ok" role="status"></p>' : '') +
      (bot ? '<a class="scs-tg" target="_blank" rel="noopener" href="https://t.me/' + bot + '?start=stock_' + art + '">' + TG +
        '<span>' + (sms ? 'або повідомити в Telegram' : 'Повідомити в Telegram, коли з’явиться') + '</span></a>' : '');
    var tg = box.querySelector('.scs-tg');
    if (tg) {
      if (!sms) tg.style.marginTop = '0';
      tg.addEventListener('click', function () { track('sc_stock_tg', { item_id: art }); });
    }

    var form = box.querySelector('form');
    if (form) {
      var tel = form.querySelector('#sc-stock-tel'), hp = form.querySelector('.scs-hp'), btn = form.querySelector('button'),
          err = form.querySelector('.scs-e'), ok = box.querySelector('.scs-ok');
      var fail = function (t) { err.textContent = t; btn.disabled = false; };
      tel.addEventListener('input', function () { err.textContent = ''; });
      form.addEventListener('submit', function (e) {
        e.preventDefault(); e.stopPropagation();
        if (btn.disabled) return;
        var ph = phone(tel.value);
        if (!ph) { fail('Вкажіть мобільний номер повністю, наприклад 050 123 45 67'); tel.focus(); return; }
        btn.disabled = true;
        fetch(sms, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          body: JSON.stringify({ type: 'stock', art: art, name: scH1().replace(/\s+/g, ' ').trim(), phone: ph,
            url: location.origin + location.pathname, website: hp.value }) })
          .then(function (r) { return r.json(); })
          .then(function (j) {
            if (!j || !j.ok) { fail(j && j.error === 'phone' ? 'Перевірте номер телефону' : 'Не вдалося зберегти номер. Спробуйте трохи пізніше або оберіть Telegram.'); return; }
            form.style.display = 'none';
            if (tg) tg.style.display = 'none';
            ok.textContent = 'Готово. Надішлемо SMS на +' + ph + ', щойно товар з’явиться.';
            track('sc_stock_sms', { item_id: art });
          })
          ['catch'](function () { fail('Не вдалося надіслати. Перевірте інтернет і спробуйте ще раз.'); });
      });
    }
    anchor.parentNode.insertBefore(box, anchor.nextSibling);

    // відступи: плашка довіри (блок 15) могла підтягнутися до кнопок від’ємним відступом — тепер він у нас
    var trust = document.getElementById('sc-trust');
    if (trust && trust.previousElementSibling === box && trust.style.marginTop) {
      box.style.marginTop = trust.style.marginTop; trust.style.marginTop = '';
    } else {
      var mb = parseFloat(getComputedStyle(anchor).marginBottom) || 0;
      if (mb > 16) box.style.marginTop = (12 - mb) + 'px';
    }
  }

  scInit(16, init);
});


/* =====================================================================
 * 17. Картка товару → компактніший верх, щоб ціна і «Купити» були на першому екрані
 *     • назва товару дрібніше (довгі назви на 5–6 рядків)
 *     • вибір модифікації з одним-єдиним варіантом (напр. «Колір: Білий») ховаємо
 * ===================================================================== */
scModule(17, function () {
  'use strict';

  var CSS =
    '.product-header .product-title,.product-header__block .product-title{font-size:26px;line-height:1.3}' +          // десктоп (було 32px)
    '.product__section--header h1.heading--xl{font-size:20px;line-height:1.3}' +                                         // мобільна (було 24px)
    '.sc-mod-one{display:none!important}';

  function hideSingle() {
    [].forEach.call(document.querySelectorAll('.modification'), function (m) {
      var n = m.querySelectorAll('.modification__button').length;
      m.classList.toggle('sc-mod-one', n === 1);
    });
    [].forEach.call(document.querySelectorAll('.product__block--modifications'), function (b) {   // мобільна обгортка
      var all = b.querySelectorAll('.modification'), one = b.querySelectorAll('.modification.sc-mod-one');
      b.classList.toggle('sc-mod-one', all.length > 0 && all.length === one.length);
    });
  }

  function init() {
    if (!document.querySelector('[itemtype*="schema.org/Product"]')) return;
    scStyle('sc-head-style', CSS);
    hideSingle();
  }

  scReady(scSafe(17, init));
  window.addEventListener('load', scSafe(17, hideSingle));
});


/* =====================================================================
 * 18. Cookie-банер Хорошопа → вузька смуга внизу замість вікна посередині
 *     Той самий банер і та сама кнопка «Погодитися» (згода зберігається Хорошопом),
 *     змінюємо лише вигляд: без затемнення, сторінку можна гортати одразу.
 * ===================================================================== */
scModule(18, function () {
  'use strict';
  var SHORT = 'Ми використовуємо cookie для роботи сайту та статистики. ';

  var CSS =
    '#cookies-modal.is-visible{position:fixed!important;top:auto!important;left:0!important;right:0!important;bottom:0!important;height:auto!important;' +
      'overflow:visible!important;background:none!important;z-index:10000!important}' +
    '#cookies-modal.is-visible .modal__box{position:relative!important;top:auto!important;left:0!important;right:0!important;margin:0 auto!important;width:100%!important;max-width:1180px;' +
      'box-sizing:border-box;display:flex;align-items:center;gap:12px;padding:10px 16px calc(10px + env(safe-area-inset-bottom,0px))!important;' +
      'border-radius:12px 12px 0 0;box-shadow:0 -4px 18px rgba(0,0,0,.14);transform:none!important}' +
    '#cookies-modal .modal__body,#cookies-modal .modal__content{flex:1;min-width:0;padding:0!important;margin:0!important}' +
    '#cookies-modal .text p{margin:0!important;font-size:13px;line-height:1.4}' +
    '#cookies-modal .text p:first-child{display:none}' +
    '#cookies-modal .modal__close-button{position:static!important;flex:0 0 auto;margin:0!important;padding:0!important;width:auto!important}' +
    '#cookies-modal .modal__close-button .btn{width:auto!important;min-width:0;height:38px;padding:0 18px;white-space:nowrap}' +
    'body.sc-cookie-bar .backdrop{display:none!important}' +
    // десктоп: панель уже внизу — робимо її нижчою
    '#cookies-panel .text p:first-child{display:none}#cookies-panel .text p{margin:0!important;font-size:13px;line-height:1.4}' +
    '#cookies-panel .panel__content{padding-top:10px!important;padding-bottom:10px!important;align-items:center;gap:16px}';

  function visible(m) { return m && m.classList.contains('is-visible'); }
  function otherModal() {
    return [].some.call(document.querySelectorAll('.modal.is-visible'), function (x) { return x.id !== 'cookies-modal'; });
  }

  var timer = 0;
  function shorten(root) {
    var p = root && root.querySelectorAll('.text p')[1];
    if (!p || p.getAttribute('data-sc')) return;                    // коротший текст, посилання на угоду лишаємо
    var a = p.querySelector('a');
    p.textContent = SHORT;
    if (a) { a.textContent = 'Детальніше'; p.appendChild(a); }
    p.setAttribute('data-sc', '1');
  }
  function style() { scStyle('sc-cookie-style', CSS); }

  function apply() {
    var panel = document.getElementById('cookies-panel');
    if (panel && panel.getClientRects().length) { style(); shorten(panel); }   // fixed-елемент: offsetParent завжди null
    var m = document.getElementById('cookies-modal');
    if (!visible(m)) { document.body && document.body.classList.remove('sc-cookie-bar'); if (timer) { clearInterval(timer); timer = 0; } return false; }
    style(); shorten(m);
    var box = m.querySelector('.modal__box'); if (box) box.style.marginTop = '';
    if (otherModal()) { document.body.classList.remove('sc-cookie-bar'); return true; }   // відкрито інше вікно (кошик) — не заважаємо
    document.body.classList.add('sc-cookie-bar');
    if (document.body.style.overflow === 'hidden') document.body.style.overflow = '';
    document.documentElement.classList.remove('modal-opened');
    return true;
  }

  // iOS: Хорошоп (body-scroll-lock) блокує свайп слухачем touchmove на document — поки відкрита лише cookie-смуга,
  // зупиняємо подію на <html>, до того слухача (свайпи галерей на самих елементах працюють як раніше)
  document.documentElement.addEventListener('touchmove', function (e) {
    var m = document.getElementById('cookies-modal');
    if (visible(m) && !otherModal() && !m.contains(e.target)) e.stopPropagation();
  }, { passive: true });

  var safeApply = scSafe(18, apply);
  var start = scSafe(18, function () {
    if (apply() && !timer) timer = setInterval(safeApply, 500);      // Хорошоп може знову заблокувати прокрутку
  });
  scReady(start);
  window.addEventListener('load', start);
  setTimeout(start, 1500);
});


/* =====================================================================
 * 19. Підбір супутніх товарів за моделлю — картки з фото й ціною
 *     Одна таблиця правил RULES: кожне правило за назвою товару (h1) і характеристиками
 *     повертає заголовок, текст, список товарів (показуються лише ті, що в наявності) і посилання.
 *     • Starlink Mini: перехідник Type-C → DC і кабелі з USB-C → повербанки Choetech з USB-C PD 20 В;
 *       подовжувачі DC/DC → перехідник + повербанки. 22,5 Вт павербанки не видають 20 В — Mini не запуститься.
 *     • Електромагнітні замки Kraft / Trinix → кронштейни під модель (сумісність — з описів кронштейнів)
 *     • IP-камери Ajax → кронштейни MountCam (сумісність — ajax.systems: A1/B1 — BulletCam, TurretCam, DomeCam Mini і HL;
 *       A2/B2 — ще й TurretCam / DomeCam HLVF і Superior HLVF; BulletCam HLVF не сумісна з жодним MountCam)
 *     • Зарядні станції OUKITEL → чохол під модель, дод. батарея; сонячні панелі Kraft (XT60) — якщо в описі станції є XT60
 *     • Зарядні станції → сонячна панель OUPES PV-360 (25.12.2026; перелік сумісних — SC_PV360 на початку файлу)
 *     • ІЧ-прожектори 12 В → блок живлення зі струмом ≥ споживання × 1,25
 *     • Marstek: сумісність лише в межах бренду (з описів TRINITI і сторінок Marstek, 05.11.2026):
 *       Venus D: інверторний модуль MST-HI-2200 ↔ батареї MST-E2.5ST-D (1–6 шт.; без батареї модуль не працює);
 *       Venus E 3.0 / C / E Mini → мікроінвертор Marstek для панелей (купується окремо), лічильник CT002 і смартбокс DB63S;
 *       мікроінвертори Saturn-M → ці системи; лічильник CT002 ↔ Venus E 3.0, E Mini, C, D, A; смартбокс DB63S → Venus E 3.0, C, E Mini.
 *       Venus E Mini (03.12.2026): CT002/CT003 і Shelly — інструкція MST-BIE2-1500; однофазний SmartBox, до 2 шт. —
 *       marstekenergy.com/products/marstek-venus-e-mini (EU-сторінка пише «до 3» — беремо marstekenergy.com, рішення 05.11).
 *       Venus X (03.12.2026): лише CT002 (marstekenergy.com: Venus X — з «MARSTEK Smart Meter», CT002 — сумісний із серією VENUS);
 *       DB63S не пропонуємо (резерв усього будинку вбудований), Saturn-M — ні (рішення власника), модулів розширення в каталозі немає.
 *     • Нагрудні реєстратори RECODA ↔ кріплення під серію (з назв і поля «Сумісність» постачальника, 11.11.2026):
 *       M502B → нагрудне кріплення, затискач на плече, кліпса M502; M505B → те саме для M505;
 *       кронштейн на лобове скло — «для нагрудних реєстраторів RECODA» (за даними постачальника, гвинт 1/4″ UNC);
 *       M508 / M530 — карти microSD (посилання на розділ); кріплення → реєстратори своєї серії.
 *     • Захист DC сонячних панелей (18.11.2026; сумісність — фід TRINITI і даташити):
 *       запобіжник gPV ↔ тримач того самого розміру (1000 V — 10×38: TOPV-32, PV0191; 1500 V — 10×85: HDKDC);
 *       ПЗІП DC → DC-автомат 2P і бокс HA-18; DC-автомат → ПЗІП 600 / 1000 V; бокс TOPV2 (600 V) → ПЗІП 600 V, MC4;
 *       інвертори й ESS — за характеристикою «Напруга від сонячних панелей» (верхня межа MPPT):
 *       ≤ 150 В — нічого; ≤ 550 В — ПЗІП 600 V; ≤ 850 В — ПЗІП 1000 V (макс. напруга PV таких — до 1000 В); вище — нічого.
 *       Оптимізатори Hiitio: HS4-A-O (SMART) ↔ ретранслятор HS4-A-M; усі → DC-автомат і ПЗІП. Нові товари — PV у правилі.
 *       21.11.2026: ПЗІП DC → ще тримач TOPV-32 і запобіжник 20 А (у 8 із 17 замовлень ПЗІП DC був тримач).
 *     • Захист щитка 230 / 400 В (21.11.2026; зв'язки — замовлення Хорошопа 02–11.2026):
 *       АВР / ручний перемикач 2P → реле TOVPD1-63VAE і ПЗІП 2P (1P+N); 3P / 4P → ПЗІП 4P (3P+N), реле — ні (однофазне);
 *       реле TOVPD1 → ПЗІП 2P, АВР 2P, ручний перемикач 2P; ПЗІП AC 2P → реле й АВР 2P; ПЗІП AC 4P → АВР 4P.
 *     Товари вантажаться, лише коли покупець догортає до блоку (scNear), з кешем на 1 год (scProduct).
 * ===================================================================== */
scModule(19, function () {
  'use strict';

  var MAX = 3;
  var PSU12 = '/bloky-zhyvlennia-12-24-48v/filter/presence=1;vixdnaNapruga=1/';

  // --- Starlink Mini ---
  var SL_ADAPTER = { url: '/perekhidnyk-dlia-zhyvlennia-starlink-mini-type-c-na-dc-65-vt/',
                     note: 'Вставляється в USB-C повербанка, до гнізда DC — цей подовжувач' };
  var PB = {
    b733:  { url: '/power-bank-b733-50000mah-black-choetech/',
             note: 'USB-C 65 Вт (20 В) · ≈ 4–6 год роботи Mini' },
    b1012: { url: '/poverbank-20000mah-choetech-b1012-grey-100w-z-eu-adapterom-qc3.0-pd3.0-vbudovanyi-kabel/',
             note: 'USB-C 100 Вт (20 В / 5 А) · ≈ 1,5–2,5 год роботи Mini' },
    b815:  { url: '/poverbank-20000mah-choetech-b815-grey-130w-qc3.0-pd3.0-tft-smart-dysplei-vbudovanyi-kabel/',
             note: 'USB-C 100 Вт (20 В / 5 А) · ≈ 1,5–2,5 год роботи Mini' }
  };

  // --- Кронштейни для електромагнітних замків ---
  var L_NOTE = 'L — якщо двері відчиняються від замка';
  var BR = {
    k200lK: { url: '/kronshtein-k-200l-kraft/',  note: L_NOTE },
    k200lT: { url: '/kronshtein-k-200l-trinix/', note: L_NOTE },
    k200uT: { url: '/kronshtein-k-200u-trinix/', note: 'U — для односторонніх скляних дверей' },
    k300lK: { url: '/kronshtein-k-300l-kraft/',  note: L_NOTE },
    k300lT: { url: '/kronshtein-k-300l-trinix/', note: L_NOTE },
    k300zT: { url: '/kronshtein-k-300z-trinix/', note: 'Z — кріплення якірної планки' },
    k300ds: { url: '/kronshtein-k-300lds-trinix/', note: 'L-кронштейн саме під версію (DS)' },
    k500lK: { url: '/kronshtein-k-500l-kraft/',  note: L_NOTE },
    k500lT: { url: '/kronshtein-k-500l-trinix/', note: L_NOTE }
  };
  var LOCK_LINKS = [
    { text: 'Кнопки виходу →', url: '/knopky-vykhodu/2368/' },
    { text: 'Блоки живлення 12 В →', url: PSU12 }
  ];

  // --- OUKITEL ---
  var OK = {
    caseP5000:  { url: '/chokhol-dlia-p5000e/',      note: 'Чохол саме під цю модель' },
    caseP2001:  { url: '/chokhol-dlia-p2001e-plus/', note: 'Чохол саме під цю модель' },
    caseBP2000: { url: '/chokhol-dlia-bp2000e/',     note: 'Чохол саме під цю модель' },
    batB2000:   { url: '/dodatkova-batareia-b2000-oukitel/',  note: 'Додаткова батарея — подвоює ємність' },
    batB2000L:  { url: '/dodatkova-batareia-b2000l-oukitel/', note: 'Додаткова батарея — +2048 Вт·год' },
    sol200: { url: '/soniachna-panel-kfp-200spxt60i-dlia-zariadnykh-stantsii-oukitel-bigblue-ecoflow/', note: '200 Вт, XT60i — підключається до входу XT60 станції напряму' },
    sol100: { url: '/soniachna-panel-kfp-100spxt60i-dlia-zariadnykh-stantsii-oukitel-bigblue-ecoflow/', note: '100 Вт, XT60i — підключається до входу XT60 станції напряму' }
  };

  // --- Кронштейни Ajax MountCam (у переліку — що є на сайті; A1 і A2 лише білі) ---
  var MC = {
    a1w: { url: '/kronshtein-ajax-mountcam-a1-white-dlia-drotovoi-ip-kamery-serii-bulletcam-turretcam-domeca/', note: 'A1 — короткий виніс' },
    a2w: { url: '/kronshtein-ajax-mountcam-a2-white-dlia-drotovoi-ip-kamery-ajax-serii-bulletcam-turretcam-d/', note: 'A2 — короткий виніс, перехідник під HLVF' },
    b1b: { url: '/kronshtein-ajax-mountcam-b1-black-dlia-drotovoi-ip-kamery-serii-bulletcam-turretcam-domeca/', note: 'B1 — довгий виніс' },
    b1w: { url: '/kronshtein-ajax-mountcam-b1-white-dlia-drotovoi-ip-kamery-serii-bulletcam-turretcam-domeca/', note: 'B1 — довгий виніс' },
    b2b: { url: '/kronshtein-ajax-mountcam-b2-black-dlia-drotovoi-ip-kamery-ajax-serii-bulletcam-turretcam-d/', note: 'B2 — довгий виніс, перехідник під HLVF' },
    b2w: { url: '/kronshtein-ajax-mountcam-b2-white-dlia-drotovoi-ip-kamery-ajax-serii-bulletcam-turretcam-d/', note: 'B2 — довгий виніс, перехідник під HLVF' }
  };

  // --- Блоки живлення 12 В (адаптери Kraft) ---
  var PSU = {
    a1: { url: '/blok-zhyvlennia-krf-1201ps-kraft-12v-1a/', note: '12 В / 1 А' },
    a2: { url: '/blok-zhyvlennia-krf-1202ps-kraft-12v-2a/', note: '12 В / 2 А' },
    a3: { url: '/blok-zhyvlennia-krf-1203ps-kraft-12v-3a/', note: '12 В / 3 А' },
    a5: { url: '/blok-zhyvlennia-krf-1205ps-kraft-12v-5a/', note: '12 В / 5 А' },
    b5: { url: '/blok-zhyvlennia-krf-1205pb-kraft-12v-5a/', note: '12 В / 5 А, для монтажу в бокс' }
  };

  // --- Marstek (лише товари Marstek; сумісність — з описів TRINITI та сторінок Marstek) ---
  var MS = {
    ve3:   { url: '/systema-nakopychennia-enerhii-all-in-one-venus-e-3.0-marstek/', note: 'Venus E 3.0 · 5,12 кВт·год, 2,5 кВт' },
    vc:    { url: '/systema-nakopychennia-enerhii-all-in-one-venus-c-marstek/', note: 'Venus C · 2,56 кВт·год, 2,5 кВт' },
    vmini: { url: '/systema-nakopychennia-enerhii-all-in-one-venus-e-mini-marstek/', note: 'Venus E Mini · 2 кВт·год, 1,5 кВт' },
    vx:    { url: '/systema-nakopychennia-enerhii-all-in-one-venus-x-marstek/', note: 'Venus X · 10 кВт·год, 6 кВт, резерв усього будинку' },
    va:    { url: '/systema-rezervnoho-zhyvlennia-invertor-ta-batareia-vse-v-odnomu-marstek-venus-a-potuzhnist/', note: 'Venus A · 2,12 кВт·год, свій сонячний вхід' },
    aBat:  { url: '/dodatkova-batareia-marstek-mst-e2-0st-do-systemy-nakopychennia-enerhii-marstek-venus-a-2-1/', note: 'Батарея Venus A · 2,12 кВт·год, до 5 шт.' },
    dInv:  { url: '/invertor-marstek-mst-hi-2200-do-systemy-nakopychennia-enerhii-marstek-venus-d-2-2-kvt-ip65/', note: 'Інверторний модуль Venus D · 2,2 кВт, 4 MPPT' },
    dBat:  { url: '/dodatkova-batareia-marstek-mst-e2-5st-d-do-systemy-nakopychennia-enerhii-marstek-venus-d-2/', note: 'Батарея Venus D · 2,56 кВт·год, до 6 шт.' },
    dKit:  { url: '/systema-nakopychennia-enerhii-invertor-ta-batareia-marstek-venus-d-potuzhnist-2-2-kvt-ener/', note: 'Комплект Venus D · інвертор + батарея 2,56 кВт·год' },
    ct:    { url: '/rozumnyi-lichilnyk-ct002-marstek/', note: 'Лічильник CT002 · для режиму власного споживання' },
    db63:  { url: '/smartboks-odnofaznyi-marstek-db63s-dlia-keruvannia-systemamy-nakopychennia-enerhii-serii-marstek-venus/', note: 'Смартбокс DB63S · до 4 Venus паралельно' },
    db63m: { url: '/smartboks-odnofaznyi-marstek-db63s-dlia-keruvannia-systemamy-nakopychennia-enerhii-serii-marstek-venus/', note: 'Смартбокс DB63S · до 2 Venus E Mini, весь будинок' },
    m4:    { url: '/mikroinvertor-dlia-soniachnykh-panelei-2kw-marstek-m4-2000-saturn-m-4-mppt-on-grid/', note: 'Мікроінвертор 2 кВт · 4 панелі' },
    m2:    { url: '/mikroinvertor-dlia-soniachnykh-panelei-1kw-marstek-m2-1000-saturn-m-2-mppt-on-grid/', note: 'Мікроінвертор 1 кВт · 2 панелі' }
  };

  // --- Захист DC-ланцюга сонячних панелей (дані — фід TRINITI і даташити, перевірено 18.11.2026) ---
  // Запобіжники gPV 1000 V — 10×38 мм; 1500 V — 10×85 мм. Тримачі: TOPV-32 і PV0191 — 10×38, HDKDC — 10×85.
  // ПЗІП DC тип 2: 600 V (2P) — для PV-входів до 500–550 В, 1000 V (3P) — до 1000 В.
  // DC-автомати TOMZN TOB7Z: 2P — 1000 V, 1P — 500 V; 20 і 25 А, клас C.
  var PV = {
    f15:   { url: '/plavkyi-zapobizhnyk-bx0234-15a-1000v-leader/', note: '15 А · 1000 V · 10×38' },
    f20:   { url: '/plavkyi-zapobizhnyk-bx0234-20a-1000v-leader/', note: '20 А · 1000 V · 10×38' },
    f25:   { url: '/plavkyi-zapobizhnyk-bx0234-25a-1000v-leader/', note: '25 А · 1000 V · 10×38' },
    f32:   { url: '/plavkyi-zapobizhnyk-bx0234-32a-1000v-leader/', note: '32 А · 1000 V · 10×38' },
    f15h:  { url: '/plavkyi-zapobizhnyk-fskdc15al-15a-1500v-leader/', note: '15 А · 1500 V · 10×85' },
    f20h:  { url: '/plavkyi-zapobizhnyk-fskdc20al-20a-1500v-leader/', note: '20 А · 1500 V · 10×85' },
    hTopv: { url: '/roziednuvach-zapobizhnykiv-topv-32-2p-dc-tomzn/', note: 'На 2 запобіжники (+ і −) · 10×38 · до 32 А · 1100 V' },
    hPv2:  { url: '/roziednuvach-zapobizhnykiv-pv0191-2p-dc-leader/', note: 'На 2 запобіжники (+ і −) · 10×38 · до 32 А · 1000 V' },
    hPv1:  { url: '/roziednuvach-zapobizhnykiv-pv0191-1p-dc-leader/', note: 'На 1 запобіжник · 10×38 · до 32 А · 1000 V' },
    hHd:   { url: '/roziednuvach-zapobizhnykiv-hdkdc-32al-1p-dc-leader/', note: 'На 1 запобіжник · 10×85 · 1500 V' },
    s600:  { url: '/obmezhuvach-napruhy-tzg40-pv-2p-600v-dc-tomzn/', note: 'ПЗІП DC 600 V · для PV-входу до 550 В' },
    s600l: { url: '/obmezhuvach-napruhy-ld-spd2p-40ka-600v-dc-leader/', note: 'ПЗІП DC 600 V · для PV-входу до 550 В' },
    s1k:   { url: '/obmezhuvach-napruhy-tzg40-pv-3p-1000v-dc-tomzn/', note: 'ПЗІП DC 1000 V · для PV-входу до 1000 В' },
    s1kl:  { url: '/obmezhuvach-napruhy-ld-spd3p-40ka-1000v-dc-leader/', note: 'ПЗІП DC 1000 V · для PV-входу до 1000 В' },
    b20:   { url: '/avtomatychnyi-vymykach-tob7z-63-2p-1000v-20a-dc-pv-tomzn/', note: 'DC-автомат 2P · 1000 V · 20 А' },
    b25:   { url: '/avtomatychnyi-vymykach-tob7z-63-1000v-25a-dc-pv-tomzn/', note: 'DC-автомат 2P · 1000 V · 25 А' },
    box:   { url: '/rozpodilchyi-boks-ha-18-leader/', note: 'Бокс IP65 на 18 модулів DIN — для вулиці й приміщення' },
    mc4:   { url: '/konektor-mc4-dlia-soniachnykh-panelei-pv-bn101a-leader/', note: 'Конектор MC4 · кабель 4–6 мм²' },
    rep:   { url: '/retransliator-dlia-optymizatora-hs4-a-m-hiitio/', note: 'Ретранслятор HS4-A-M · до 30 оптимізаторів SMART' },
    oA600: { url: '/optymizator-hs4-a-o-600-smart-600w-15a-10-70v-hiitio/', note: 'SMART · панелі до 600 Вт' },
    oA800: { url: '/optymizator-hs4-a-o-800-smart-800w-15a-10-70v-hiitio/', note: 'SMART · панелі до 800 Вт' }
  };
  // --- Захист щитка 230 / 400 В: АВР, ручні перемикачі, реле напруги, ПЗІП AC (21.11.2026) ---
  // Зв'язки — із замовлень Хорошопа 02–11.2026: АВР / перемикач ↔ реле TOVPD1 і ПЗІП TOV1-20, реле ↔ АВР і ПЗІП.
  // Полюсність: 2P (1 фаза + N) → ПЗІП 2P (1P+N) і однофазне реле; 3P / 4P (3 фази) → ПЗІП 4P (3P+N), реле TOVPD1 — ні (однофазне).
  var AC = {
    relay: { url: '/rele-napruhy-ta-strumu-tovpd1-63vae-colorful-tomzn/', note: 'Реле напруги · 1 фаза · до 63 А · вимикає при стрибку напруги' },
    s2:    { url: '/obmezhuvach-napruhy-tov1-20-2p-275v-10-20ka-ac-tomzn/', note: 'ПЗІП 2P (1P+N) · 275 V AC · 1 фаза' },
    s2l:   { url: '/obmezhuvach-napruhy-la-spd2p-40ka-1pn-275v-leader/', note: 'ПЗІП 1P+N · 275 V AC · до 40 кА' },
    s4:    { url: '/obmezhuvach-napruhy-tov1-20-4p-275v-10-20ka-ac-tomzn/', note: 'ПЗІП 4P (3P+N) · 275 V AC · 3 фази' },
    s4l:   { url: '/obmezhuvach-napruhy-la-spd4p-40ka-3pn-275v/', note: 'ПЗІП 3P+N · 275 V AC · до 40 кА' },
    avr2:  { url: '/avtomatychnyi-peremykach-avr-pid-din-reiku-toq7-2p-100a-2-poliusy-tomzn/', note: 'АВР 2P · 100 А · 1 фаза' },
    avr2k: { url: '/avtomatychnyi-peremykach-pid-din-reiku-krf-ats100a-2p-kraft/', note: 'АВР 2P · 100 А · 1 фаза' },
    avr4:  { url: '/avtomatychnyi-peremykach-avr-pid-din-reiku-toq7-4p-125a-4-poliusy-tomzn/', note: 'АВР 4P · 125 А · 3 фази' },
    avr4k: { url: '/avtomatychnyi-peremykach-pid-din-reiku-krf-ats125a-4p-kraft/', note: 'АВР 4P · 125 А · 3 фази' },
    man2:  { url: '/peremykach-to219g-80a-i-0-ii-tomzn/', note: 'Ручний перемикач I-0-II · 2P · 80 А' }
  };
  var AC_FOOT = 'ПЗІП ставлять на вводі — перед реле напруги й ПЗВ (УЗО), через окремий автомат або запобіжник за інструкцією виробника — і обов’язково під’єднують до заземлення (PE): без нього він не захищає. Схему під вашу мережу (TN-C, TN-C-S, TT) обирає електрик, монтаж — теж він.';
  var AC_RELAY = 'Реле TOVPD1 розраховане до 63 А: ввідний автомат перед ним — не більше 63 А. ';
  function acPoles(t) { var m = t.match(/\b([1-4])P(?:\+N)?\b|(\d)\s?полюс/i); if (!m) return 0; var p = +(m[1] || m[2]); return /\+N/i.test(m[0]) ? p + 1 : p; }

  var PV_FOOT = 'Номінал запобіжника чи DC-автомата для захисту стрінга — від 1,5 до 2,4 × Isc панелі і не більше «max series fuse» з її паспорта. Монтаж — електрик, ПЗІП обов’язково заземлюють.';
  function pvVolt(t) { var m = t.match(/(\d{3,4})\s?V\b/i); return m ? +m[1] : 0; }   // клас напруги з назви: «1000V», «600V DC»

  // --- RECODA: нагрудні реєстратори і кріплення (сумісність — назви й поле «Сумісність» у постачальника) ---
  var RC = {
    chest502: { url: '/nahrudne-kriplennia-dlia-reiestratora-m502-recoda/', note: 'Ремені на груди, камера по центру' },
    clamp502: { url: '/zazhym-dlia-kriplennia-na-pleche-recoda/', note: 'На погон чи лямку, поворот 360°' },
    clip502:  { url: '/klipsa-dlia-kriplennia-m502-recoda/', note: 'Запасна кліпса M502' },
    chest505: { url: '/nahrudne-kriplennia-dlia-reiestratora-recoda/', note: 'Ремені на груди, камера по центру' },
    clamp505: { url: '/zazhym-dlia-kriplennia-na-pleche-dlia-nahrudnoho-videoreiestratora-m505b-recoda/', note: 'На погон чи лямку, поворот 360°' },
    clip505:  { url: '/klipsa-dlia-kriplennia-m505-recoda/', note: 'Запасна кліпса M505' },
    car:      { url: '/avtomobilnyi-kronshtein-dlia-lobovoho-skla-recoda/', note: 'Присоска на лобове скло, гвинт 1/4″' },
    m502w:    { url: '/nahrudnyi-videoreiestrator-recoda-m502b-w-2k4mp-64gb-wi-fi/', note: '2K · 64 ГБ · Wi-Fi' },
    m502wg:   { url: '/nahrudnyi-videoreiestrator-recoda-m502b-wg-2k4mp-128gb-gps-wi-fi/', note: '2K · 128 ГБ · GPS, Wi-Fi' },
    m505w:    { url: '/nahrudnyi-videoreiestrator-recoda-m505b-w-2k-4mp-64gb-wi-fi/', note: '2K · 64 ГБ · Wi-Fi, ліхтар' },
    m505wg:   { url: '/nahrudnyi-videoreiestrator-recoda-m505b-wg-2k4mp-128gb-gps-wi-fi/', note: '2K · 128 ГБ · GPS, ліхтар' },
    m508:     { url: '/nahrudnyi-videoreiestrator-recoda-m508/', note: '1296p · microSD до 256 ГБ · 99 г' }
  };
  var RC_SD = [{ text: 'Карти пам’яті microSD →', url: '/nakopychuvachi/2297/filter/presence=1;tipPristrou=151/' }];   // без мовного префікса — його додає init()

  var num = scNum;

  // Правила: перше, що повернуло налаштування, і показується
  var RULES = [
    // ---------- Starlink Mini ----------
    function (t) {
      if (!/Starlink Mini/i.test(t)) return null;
      if (/^\s*(перехідник|переходник)/i.test(t) && /Type-C/i.test(t)) return {
        title: '🔋 Повербанк для Starlink Mini',
        text: 'Потрібен повербанк із USB-C Power Delivery 20 В від 65 Вт — звичайні на 20–22,5 Вт Mini не запустять. Ці перевірені за характеристиками:',
        list: [PB.b733, PB.b1012, PB.b815],
        foot: 'Підключайте перехідник до порту USB-C повербанка (не до вбудованого кабелю). Час роботи орієнтовний — залежить від погоди й навантаження.'
      };
      if (/DC\s?\/\s?DC/i.test(t) && !/Type-C/i.test(t)) return {
        title: '🔌 Живлення від повербанка',
        text: 'Подовжувач з’єднує Mini з джерелом, що має гніздо DC 5.5×2.1. Щоб живити від повербанка, додайте перехідник Type-C → DC і повербанк з USB-C PD 20 В:',
        list: [SL_ADAPTER, PB.b733, PB.b1012],
        foot: 'Перехідник розрахований на 65 Вт — для звичайної роботи Mini цього достатньо.'
      };
      // «прикурювач/DC з USB Type-C та LED» не чіпаємо — з опису не зрозуміло, чи USB-C там вхід живлення
      if (/Type-C\s?\/\s?DC|Type-C Plug|перехідником Type-C/i.test(t) && !/LED/i.test(t)) return {
        title: '🔋 Повербанк для цього кабелю',
        text: 'Для живлення Mini від USB-C потрібен повербанк з Power Delivery 20 В: за специфікацією Starlink — від 100 Вт, для звичайної роботи вистачає 65 Вт.',
        list: [PB.b1012, PB.b815, PB.b733],
        foot: 'Кабель під’єднуйте до порту USB-C повербанка (не до вбудованого кабелю). Час роботи орієнтовний.'
      };
      return null;
    },

    // ---------- Електромагнітні замки → кронштейни ----------
    function (t) {
      if (!/^\s*Замок електромагнітний/i.test(t) || /врізн/i.test(t)) return null;
      var kraft = /Kraft/i.test(t), list = null;
      if (/\bTML-300LED\s*\(DS\)/i.test(t)) list = [BR.k300ds];
      else if (/\b(KRF|TML)-200\b/i.test(t)) list = kraft ? [BR.k200lK, BR.k200lT, BR.k200uT] : [BR.k200lT, BR.k200lK, BR.k200uT];
      else if (/\b(KRF|TML)-300LED\b/i.test(t)) list = kraft ? [BR.k300lK, BR.k300lT, BR.k300zT] : [BR.k300lT, BR.k300lK, BR.k300zT];
      else if (/\b(KRF|TML)-500LED\b/i.test(t)) list = kraft ? [BR.k500lK, BR.k500lT] : [BR.k500lT, BR.k500lK];
      if (!list) return null;
      return {
        title: '🔩 Кронштейн для цього замка',
        text: 'Потрібен, якщо замок або якірну планку не вийде прикрутити прямо до дверей чи коробки. Сумісні з цією моделлю:',
        list: list, links: LOCK_LINKS,
        foot: 'Для роботи замка також знадобляться блок живлення 12 В і кнопка виходу або зчитувач.'
      };
    },

    // ---------- Зарядні станції OUKITEL ----------
    function (t, f) {
      if (!/зарядна станція/i.test(t) || !/OUKITEL/i.test(t)) return null;
      var list = [];
      if (/\bP5000E(?! Plus)/i.test(t)) list.push(OK.caseP5000);
      else if (/\bP2001E(?! PRO)|\bP2400E/i.test(t)) list.push(OK.caseP2001);
      else if (/\bBP2000E/i.test(t)) list.push(OK.caseBP2000, OK.batB2000);
      else if (/\bBP3000E/i.test(t)) list.push(OK.batB2000L);
      // панелі — лише якщо вхід XT60 вказано в описі чи характеристиках станції
      var xt = /XT-?60/i.test(scDesc() + ' ' + Object.keys(f).map(function (k) { return f[k]; }).join(' '));
      var pv = scPv360(t);
      if (pv) list.push(pv);
      if (xt) list.push(OK.sol200, OK.sol100);
      if (!list.length) return null;
      return {
        title: '🧳 Підберіть до станції',
        text: 'Підходить до цієї моделі OUKITEL:',   // про XT60 — у підписі панелі (панелей може не бути в наявності)
        list: list
      };
    },

    // ---------- Інші зарядні станції → сонячна панель OUPES PV-360 ----------
    function (t) {
      var pv = /OUKITEL/i.test(t) ? null : scPv360(t);   // OUKITEL — у правилі вище, разом із чохлом і батареєю
      return pv && {
        title: '☀️ Заряджати від сонця',
        text: 'Складана сонячна панель, яка підходить до входу цієї станції за напругою і роз’ємом:',
        list: [pv],
        foot: 'Кілька панелей з’єднуйте лише так, як указано в підписі: перевищення напруги входу пошкодить станцію.'
      };
    },

    // ---------- IP-камери Ajax → кронштейни MountCam ----------
    function (t) {
      if (!/відеокамера/i.test(t) || !/\bAjax\b/i.test(t)) return null;
      var m = t.match(/\b(BulletCam|TurretCam|DomeCam)\b/i);
      if (!m) return null;
      var vf = /HLVF/i.test(t), black = /\bBlack\b|чорн/i.test(t);
      if (vf && /BulletCam/i.test(m[1]) && !/Superior/i.test(t)) return null;   // BulletCam HLVF — без MountCam
      var list = vf ? (black ? [MC.b2b, MC.a2w, MC.b2w] : [MC.a2w, MC.b2w, MC.b2b])
                    : (black ? [MC.b1b, MC.b2b, MC.a1w, MC.a2w] : [MC.a1w, MC.b1w, MC.a2w, MC.b2w]);
      return {
        title: '🔩 Кронштейн для цієї камери',
        text: vf ? 'Для варіофокальних камер HLVF підходять MountCam A2 і B2 — з перехідником під HLVF. Кабель і роз’єм ховаються всередині кронштейна:'
                 : 'Кронштейни Ajax MountCam ставлять камеру під 90° до стіни й ховають кабель і роз’єм усередині. Сумісні з цією камерою:',
        list: list,
        foot: 'A — компактний, короткий виніс; B — довгий виніс, відводить камеру далі від стіни чи карниза. Кріпляться й на стовп стрічками.'
      };
    },

    // ---------- Marstek: лише товари Marstek ----------
    function (t) {
      if (!/Marstek/i.test(t)) return null;
      if (/MST-HI-2200/i.test(t)) return {
        title: '🔋 Батареї для Venus D',
        text: 'Інверторний модуль працює лише з батареями Marstek MST-E2.5ST-D: від 1 до 6 шт. (2,56–15,36 кВт·год). Без батареї модуль не працює.',
        list: [MS.dBat, MS.ct]
      };
      if (/MST-E2\.5ST-D/i.test(t)) return {
        title: '⚡ Інверторний модуль для цієї батареї',
        text: 'Батарея сумісна лише з інверторним модулем Marstek MST-HI-2200 (система Venus D). В одну систему — до 6 батарей. Інвертор продається окремо або в комплекті з першою батареєю:',
        list: [MS.dKit, MS.dInv, MS.ct]
      };
      if (/Venus D\b/i.test(t)) return {
        title: '🔋 Розширити Venus D',
        text: 'У комплекті одна батарея. Ємність нарощують батареями Marstek MST-E2.5ST-D — до 6 шт. у системі (15,36 кВт·год); лічильник CT002 — для режиму власного споживання:',
        list: [MS.dBat, MS.ct]
      };
      if (/MST-E2\.0ST/i.test(t)) return {
        title: '⚡ Система для цієї батареї',
        text: 'Батарея сумісна лише з системою Marstek Venus A (базовий блок з інвертором і першою батареєю 2,12 кВт·год). До однієї системи — до 5 додаткових батарей, разом до 12,72 кВт·год:',
        list: [MS.va, MS.ct]
      };
      if (/DB63S/i.test(t)) return {
        title: '🔋 Сумісні системи Marstek',
        text: 'Смартбокс DB63S працює із системами Marstek Venus E 3.0, Venus C (за даними постачальника) і Venus E Mini — до 2 шт. на смартбокс (за даними Marstek):',
        list: [MS.ve3, MS.vmini, MS.vc]
      };
      if (/CT002/i.test(t)) return {
        title: '🔋 Системи Marstek для цього лічильника',
        text: 'Лічильник потрібен для режиму власного споживання: система бачить споживання будинку. Сумісні системи Marstek:',
        list: [MS.ve3, MS.vmini, MS.vx, MS.dKit, MS.va, MS.vc], max: 4
      };
      if (/\bM[24]-\d{4}\b|Saturn-M/i.test(t)) return {
        title: '🔋 Накопичувати енергію панелей',
        text: 'До систем Marstek Venus E 3.0, Venus C і Venus E Mini сонячні панелі підключають через мікроінвертор Marstek (за даними постачальника):',
        list: [MS.ve3, MS.vc, MS.vmini]
      };
      if (/Venus E Mini/i.test(t)) return {
        title: '🧩 Підберіть до Venus E Mini',
        text: 'Лічильник CT002 — для режиму власного споживання: система заряджається надлишком сонячної станції і покриває споживання будинку (ставиться в щитку). Смартбокс DB63S — щоб від батареї працював увесь будинок, до 2 Venus E Mini. Сонячні панелі підключають через мікроінвертор Marstek (купується окремо):',
        list: [MS.ct, MS.db63m, MS.m2, MS.m4], max: 4
      };
      if (/Venus X\b/i.test(t)) return {
        title: '🧩 Підберіть до Venus X',
        text: 'Лічильник CT002 — для режиму власного споживання: Venus X підлаштовує заряд і розряд під споживання будинку (за даними Marstek; ставиться в щитку). Смартбокс не потрібен — резерв усього будинку до 6 кВт уже вбудований:',
        list: [MS.ct]
      };
      if (/Venus (E 3\.0|C)\b/i.test(t)) return {
        title: '🧩 Підберіть до системи Marstek',
        text: 'Сонячні панелі підключають через мікроінвертор Marstek (купується окремо); лічильник CT002 і смартбокс DB63S — для керування системою:',
        list: [MS.m4, MS.ct, MS.db63, MS.m2]
      };
      if (/Venus A\b/i.test(t)) return {
        title: '🧩 Підберіть до Venus A',
        text: 'Ємність нарощують батареями Marstek MST-E2.0ST — до 5 шт. (до 12,72 кВт·год у системі); лічильник CT002 — для режиму власного споживання:',
        list: [MS.aBat, MS.ct]
      };
      return null;
    },

    // ---------- RECODA: реєстратори ↔ кріплення ----------
    function (t) {
      if (!/RECODA/i.test(t)) return null;
      var rec = /відеореєстратор/i.test(t) && !/кріплен|затискач|кліпс|кронштейн/i.test(t);
      if (rec && /\bM502/i.test(t)) return {
        title: '🎽 Як носити M502B',
        text: 'Кріплення RECODA саме під серію M502 — на груди, на плече або в авто:',
        list: [RC.chest502, RC.clamp502, RC.car, RC.clip502]
      };
      if (rec && /\bM505/i.test(t)) return {
        title: '🎽 Як носити M505B',
        text: 'Кріплення RECODA саме під серію M505 — на груди, на плече або в авто:',
        list: [RC.chest505, RC.clamp505, RC.car, RC.clip505]
      };
      if (rec && /\bM(508|530)/i.test(t)) return {
        title: '💾 Карта пам’яті та кріплення',
        text: /M508/i.test(t) ? 'Реєстратор пише на карту microSD до 256 ГБ — у комплект вона не входить. Для авто — кронштейн RECODA на лобове скло:'
                              : 'Реєстратор пише на карту microSD до 256 ГБ (128 ГБ — у комплекті). Для авто — кронштейн RECODA на лобове скло:',
        list: [RC.car], links: RC_SD
      };
      if (rec) return null;
      if (/кронштейн/i.test(t)) return {
        title: '🎥 Реєстратори RECODA',
        text: 'Кронштейн розрахований на нагрудні реєстратори RECODA (за даними постачальника):',
        list: [RC.m508, RC.m502w, RC.m505w, RC.m502wg, RC.m505wg]
      };
      var m = t.match(/\bM50([25])/i);
      if (!m) return null;
      return {
        title: '🎥 Підходить до реєстраторів',
        text: 'Кріплення саме під серію M50' + m[1] + ':',
        list: m[1] === '2' ? [RC.m502w, RC.m502wg] : [RC.m505w, RC.m505wg]
      };
    },

    // ---------- Захист щитка 230 / 400 В (21.11.2026) ----------
    function (t) {
      var p = acPoles(t), three = p >= 3;

      // АВР і ручні перемикачі введення резерву → реле напруги (лише 1 фаза) і ПЗІП під полюсність
      if (/^\s*(АВР|Автоматичний перемикач)/i.test(t) || /^\s*Перемикач введення резерву/i.test(t)) {
        if (/\bDC\b/.test(t) || !p) return null;
        var manual = /ручний/i.test(t);
        if (three) return {
          title: '🛡 Захист щитка',
          text: 'Разом із ' + (manual ? 'перемикачем' : 'АВР') + ' на 3 фази в щиток ставлять ПЗІП на 4 полюси (3 фази + N) — від імпульсних перенапруг під час гроз і комутацій у мережі:',
          list: [AC.s4, AC.s4l],
          foot: 'Реле напруги TOVPD1 однофазне — для трифазного вводу не підходить. ' + AC_FOOT
        };
        return {
          title: '🛡 Захист щитка',
          text: 'Разом із ' + (manual ? 'перемикачем' : 'АВР') + ' зазвичай ставлять реле напруги — воно вимкне живлення, якщо напруга вийде за межі, — і ПЗІП від імпульсних перенапруг під час гроз:',
          list: [AC.relay, AC.s2, AC.s2l],
          foot: AC_RELAY + AC_FOOT
        };
      }

      // Реле напруги на DIN-рейку → ПЗІП 2P, АВР / ручний перемикач 2P
      if (/^\s*Реле напруги та струму на DIN/i.test(t)) return {
        title: '🧩 Що ще ставлять у щиток',
        text: 'Реле захищає від тривалих стрибків напруги, а від короткочасних імпульсних (гроза, комутації) — ПЗІП. Для резервного живлення — АВР або ручний перемикач на 2 полюси:',
        list: [AC.s2, AC.avr2, AC.man2, AC.s2l, AC.avr2k],
        foot: AC_RELAY + AC_FOOT
      };

      // ПЗІП змінного струму → реле й АВР (2P) або АВР 4P (3 фази)
      if (/^\s*Обмежувач напруги/i.test(t) && /\bAC\b/.test(t) && p) {
        if (three) return {
          title: '🧩 Що ще ставлять у щиток',
          text: 'ПЗІП на 3 фази + N. Для резервного живлення трифазного вводу — АВР на 4 полюси:',
          list: [AC.avr4, AC.avr4k],
          foot: AC_FOOT
        };
        return {
          title: '🧩 Що ще ставлять у щиток',
          text: 'ПЗІП захищає від імпульсних перенапруг, а від тривалих стрибків напруги — реле напруги. Для резервного живлення — АВР на 2 полюси:',
          list: [AC.relay, AC.avr2, AC.avr2k],
          foot: AC_RELAY + AC_FOOT
        };
      }
      return null;
    },

    // ---------- Захист DC-ланцюга сонячних панелей ----------
    function (t, f) {
      var v = pvVolt(t);

      // Плавкий запобіжник gPV → тримач того самого розміру
      if (/^\s*Плавкий запобіжник/i.test(t) && v >= 1000) {
        if (v >= 1500) return {
          title: '🔌 Тримач для цього запобіжника',
          text: 'Запобіжник на 1500 V — розміру 10×85 мм, у тримачі 10×38 він не стане. Сумісний тримач (роз’єднувач) на DIN-рейку:',
          list: [PV.hHd],
          foot: 'У системах без заземленого полюса (звичайних для домашніх інверторів) запобіжник ставлять на обидва проводи стрінга — на «+» і на «−», тобто 2 запобіжники і 2 тримачі на стрінг.'
        };
        return {
          title: '🔌 Тримач для цього запобіжника',
          text: 'Запобіжник 10×38 мм ставиться в роз’єднувач на DIN-рейку. Двополюсний бере 2 запобіжники — на «+» і на «−» одного стрінга:',
          list: [PV.hTopv, PV.hPv2, PV.hPv1],   // TOPV-32 — запобіжники 3–32 А (дані TOMZN; у назві постачальника — 30 А)
          foot: 'Запобіжники в стрінгах потрібні, коли паралельно з’єднано 3 і більше стрінги і зворотний струм може перевищити «max series fuse» панелі; при 1–2 стрінгах вони не потрібні. ' + PV_FOOT
        };
      }

      // Роз’єднувач (тримач) запобіжників → запобіжники під його розмір
      if (/^\s*Роз.єднувач запобіжників/i.test(t)) {
        var big = v >= 1500, two = /\b2P\b/i.test(t);
        return {
          title: '⚡ Запобіжники для цього тримача',
          text: (big ? 'Тримач під запобіжники 10×85 мм на 1500 V. ' : 'Тримач під запобіжники gPV 10×38 мм. ') +
                (two ? 'Ставиться 2 запобіжники — на «+» і на «−» стрінга. ' : 'Один тримач — один запобіжник; у системах без заземленого полюса на стрінг їх ставлять 2 (на «+» і на «−»). ') +
                'Номінал підбирають під струм панелей:',
          list: big ? [PV.f20h, PV.f15h] : [PV.f20, PV.f25, PV.f15, PV.f32], max: 4,   // 21.11.2026: усі чотири номінали 10×38
          foot: PV_FOOT
        };
      }

      // ПЗІП постійного струму → DC-автомат і бокс
      if (/^\s*Обмежувач напруги/i.test(t) && /\bDC\b/.test(t) && v >= 600) return {
        title: '🧩 Що ще потрібно в щиток',
        text: 'ПЗІП ставлять біля інвертора разом із DC-автоматом, яким відключають стрінг. ' +
              (v >= 1000 ? 'ПЗІП на 1000 V — для інверторів із PV-входом до 1000 В (трифазні та високовольтні). '
                         : 'ПЗІП на 600 V — для інверторів із PV-входом до 500–550 В (більшість однофазних 48 В). ') +
              'Автомати на 1000 V підходять і для нижчої напруги. Якщо паралельно з’єднано 3 і більше стрінги — ще тримач із запобіжниками (номінал — на картці тримача):',
        list: [PV.b20, PV.hTopv, PV.box, PV.b25],
        foot: 'ПЗІП обов’язково під’єднують до заземлення — без нього він не захищає. Якщо кабель від панелей до інвертора довший за 10 м, другий ПЗІП ставлять біля панелей. ' +
              'Якщо на будинку є блискавковідвід, потрібен ПЗІП типу 1+2 (ці — тип 2). Комплект — на кожен вхід MPPT, до якого під’єднано стрінг.'
      };

      // DC-автомат для сонячних панелей → ПЗІП під напругу і бокс
      if (/^\s*Автоматичний вимикач/i.test(t) && /\bDC\b/.test(t) && /\bPV\b/.test(t) && v) {
        var one = /1-полюсний|\b1P\b/i.test(t);
        return {
          title: '🛡 Захист від перенапруги',
          text: (one ? 'Однополюсний автомат на 500 V розриває один провід. Щоб відключати стрінг повністю (і «+», і «−»), ставлять два таких або один двополюсний. '
                     : 'Двополюсний автомат на 1000 V відключає обидва проводи стрінга. ') +
                'Разом з ним ставлять ПЗІП DC — клас напруги ПЗІП має бути не нижчим за максимальну напругу PV-входу інвертора:',
          list: one ? [PV.s600, PV.s600l, PV.b20, PV.box] : [PV.s600, PV.s1k, PV.s600l, PV.s1kl, PV.box],
          foot: 'Автомат полярний: «+» і «−» під’єднують строго за маркуванням на корпусі, інакше він може не погасити дугу. ' + PV_FOOT
        };
      }

      // Захисний бокс TOMZN з DC-автоматом і роз’ємами MC4
      if (/^\s*Захисний бокс/i.test(t) && /MC4/i.test(t)) return {
        title: '🧩 До цього бокса',
        text: 'У боксі вже є двополюсний DC-автомат на 600 V, 20 А — на один стрінг інвертора з PV-входом до 500–550 В. Додайте ПЗІП DC 600 V біля інвертора і конектори MC4 для кабелю:',
        list: [PV.s600, PV.s600l, PV.mc4],
        foot: 'ПЗІП обов’язково під’єднують до заземлення; якщо кабель від панелей довший за 10 м — другий ПЗІП біля панелей. Контакти MC4 обтискають кримпером під свій переріз кабелю.'
      };

      // Оптимізатори Hiitio: SMART (HS4-A-O) ↔ ретранслятор HS4-A-M; захист стрінга біля інвертора
      if (/Ретранслятор Hiitio HS4-A-M/i.test(t)) return {
        title: '☀️ Оптимізатори для ретранслятора',
        text: 'Ретранслятор працює з оптимізаторами Hiitio HS4-A-O (SMART) — до 30 шт. на один ретранслятор, моніторинг у застосунку SolarPilot (за даними постачальника):',
        list: [PV.oA600, PV.oA800],
        foot: 'Ретранслятор живиться від DC 12 В. Звичайні оптимізатори HCP01 і HS4-O (без SMART) з ним не працюють.'
      };
      if (/^\s*Оптимізатор потужності/i.test(t) && /Hiitio/i.test(t)) {
        var smart = /HS4-A-O/i.test(t);
        return {
          title: smart ? '📡 Моніторинг і захист стрінга' : '🛡 Захист стрінга',
          text: (smart ? 'Для моніторингу кожної панелі в застосунку SolarPilot до оптимізаторів HS4-A-O є ретранслятор HS4-A-M — до 30 оптимізаторів на один (за даними постачальника). ' : '') +
                'Оптимізатор ставлять на кожну панель, а біля інвертора стрінгу однаково потрібні DC-автомат і ПЗІП DC — під максимальну напругу PV-входу інвертора:',
          list: smart ? [PV.rep, PV.b20, PV.s600, PV.s1k] : [PV.b20, PV.s600, PV.s1k],
          foot: 'Оптимізатор під’єднується до панелі через MC4. ' + PV_FOOT
        };
      }

      // Інвертори та ESS із сонячним входом → комплект захисту під напругу PV-входу
      if (/інвертор|система накопичення/i.test(t) && !/мікроінвертор|Marstek|зарядна станція|оптимізатор/i.test(t)) {
        var nums = String(scGet(f, /^напруга від сонячних панелей$/)).match(/\d+(\.\d+)?/g);
        var up = nums ? Math.max.apply(null, nums.map(Number)) : 0;
        if (up <= 150 || up > 850) return null;   // низьковольтні входи й понад 1000 В — у нас немає відповідного захисту
        var hv = up > 550;
        return {
          title: '🛡 Захист сонячного входу',
          text: 'Сонячний вхід інвертора — до ' + up + ' В (робочий діапазон MPPT). Між панелями й інвертором ставлять DC-автомат, ' +
                'щоб відключати стрінг, і ПЗІП DC на ' + (hv ? '1000' : '600') + ' V від перенапруги під час гроз:',
          list: hv ? [PV.s1k, PV.b20, PV.box, PV.s1kl, PV.b25] : [PV.s600, PV.b20, PV.box, PV.s600l, PV.b25],
          foot: 'Комплект — на кожен вхід MPPT, до якого під’єднано стрінг; якщо кабель від панелей довший за 10 м — ще один ПЗІП біля панелей. Перед покупкою звірте з паспортом інвертора максимальну вхідну напругу PV. ' + PV_FOOT
        };
      }
      return null;
    },

    // ---------- ІЧ-прожектори 12 В → блок живлення ----------
    function (t, f) {
      if (!/(ІЧ|інфрачервоний)[- ]прожектор/i.test(t)) return null;
      if (!/12/.test(scGet(f, /^живлення/))) return null;
      var a = num(scGet(f, /^струм споживання$/));
      if (!a) return null;
      var need = a * 1.25;
      var list = need <= 1 ? [PSU.a2, PSU.a1] : need <= 2 ? [PSU.a2, PSU.a3] : need <= 3 ? [PSU.a3, PSU.a5] : [PSU.a5, PSU.b5];
      return {
        title: '⚡ Блок живлення для прожектора',
        text: 'Прожектор живиться від 12 В і споживає ' + String(a).replace('.', ',') + ' А — блок живлення беріть із запасом по струму:',
        list: list, links: [{ text: 'Усі блоки живлення 12 В →', url: PSU12 }],
        foot: 'Якщо від того самого блока живиться й камера — додайте її струм.'
      };
    }
  ];

  var C = { title: 'scs-t', text: 'scs-x', list: 'scs-l', a: 'scs-i', img: 'scs-img', info: 'scs-in',
            name: 'scs-n', note: 'scs-o', price: 'scs-p', links: 'scs-k' };
  var CSS = scPickCss('sc-pick', C) +
    '#sc-pick .scs-s{font-size:12px;color:#7a828c;margin:10px 0 0}';

  var langPrefix = SC_LANG;

  function load(pick) {
    var u = langPrefix + pick.url;
    if (u.replace(/\/$/, '') === location.pathname.replace(/\/$/, '')) return Promise.resolve(null);   // не радимо сам товар
    return scPickLoad(pick, scAvailOk);
  }

  function init() {
    if (document.getElementById('sc-pick')) return;
    var anchor = scAnchor();
    if (!anchor) return;
    var t = scH1().replace(/\s+/g, ' ').trim();
    var f = null, cfg = null;
    for (var i = 0; i < RULES.length && !cfg; i++) cfg = RULES[i](t, f || (f = scFeatures()));
    if (!cfg) return;

    scStyle('sc-pick-style', CSS);
    var box = document.createElement('div');
    box.id = 'sc-pick';
    box.innerHTML = '<div class="scs-t"></div><div class="scs-x"></div><div class="scs-l"></div>' +
      (cfg.links ? '<div class="scs-k"></div>' : '') + (cfg.foot ? '<div class="scs-s"></div>' : '');
    box.querySelector('.scs-t').textContent = cfg.title;
    box.querySelector('.scs-x').textContent = cfg.text;
    if (cfg.foot) box.querySelector('.scs-s').textContent = cfg.foot;
    if (cfg.links) cfg.links.forEach(function (l) {
      var a = document.createElement('a'); a.href = langPrefix + l.url; a.textContent = l.text;
      box.querySelector('.scs-k').appendChild(a);
    });
    // після плашки довіри / «Знайшли дешевше?» (блоки 14–15): вони підтягуються до «Купити» від'ємним відступом
    // і розраховують, що стоять одразу під ним — між них не вклинюємось
    var after = document.getElementById('sc-cheaper') || document.getElementById('sc-trust') || anchor;
    after.parentNode.insertBefore(box, after.nextSibling);

    var listEl = box.querySelector('.scs-l');
    scNear(box, function () { Promise.all(cfg.list.map(load)).then(function (items) {
      items.filter(Boolean).slice(0, cfg.max || MAX).forEach(function (p) { listEl.appendChild(scItem(p, C)); });
      // нічого немає в наявності: без посилань блок прибираємо, з посиланнями — лишаємо їх
      if (!listEl.children.length) { if (cfg.links) listEl.remove(); else box.remove(); }
    }); });
  }

  scInit(19, init);
});


/* =====================================================================
 * 21. TikTok Pixel → ретаргетинг за каталогом
 *     Базовий код пікселя + події e-commerce з dataLayer Хорошопа (ті самі, що бачить GA4):
 *       view_item → ViewContent, add_to_cart → AddToCart,
 *       begin_checkout → InitiateCheckout, purchase → CompletePayment.
 *     content_id = item_id Хорошопа — той самий id товару, що у фіді (Merchant / каталог TikTok),
 *     інакше TikTok не знає, який товар показувати. Події, що вже лежать у dataLayer до запуску
 *     (скрипт підключено з defer), обробляються одразу; нові — через обгортку dataLayer.push.
 *     Покупку з тим самим номером замовлення не надсилаємо вдруге (оновлення сторінки «Дякуємо»).
 * ===================================================================== */
scModule(21, function () {
  'use strict';
  if (!SC_TT_PIXEL || window.scTtOn) return;
  window.scTtOn = 1;

  /* Базовий код TikTok Pixel (як у Events Manager), ID — з SC_TT_PIXEL */
  !function (w, d, t) {
    w.TiktokAnalyticsObject = t; var ttq = w[t] = w[t] || [];
    ttq.methods = ['page', 'track', 'identify', 'instances', 'debug', 'on', 'off', 'once', 'ready', 'alias', 'group',
                   'enableCookie', 'disableCookie', 'holdConsent', 'revokeConsent', 'grantConsent'];
    ttq.setAndDefer = function (t, e) { t[e] = function () { t.push([e].concat(Array.prototype.slice.call(arguments, 0))); }; };
    for (var i = 0; i < ttq.methods.length; i++) ttq.setAndDefer(ttq, ttq.methods[i]);
    ttq.instance = function (t) { for (var e = ttq._i[t] || [], n = 0; n < ttq.methods.length; n++) ttq.setAndDefer(e, ttq.methods[n]); return e; };
    ttq.load = function (e, n) {
      var r = 'https://analytics.tiktok.com/i18n/pixel/events.js', o = n && n.partner;
      ttq._i = ttq._i || {}; ttq._i[e] = []; ttq._i[e]._u = r; ttq._t = ttq._t || {}; ttq._t[e] = +new Date;
      ttq._o = ttq._o || {}; ttq._o[e] = n || {};
      n = d.createElement('script'); n.type = 'text/javascript'; n.async = !0; n.src = r + '?sdkid=' + e + '&lib=' + t;
      e = d.getElementsByTagName('script')[0]; e.parentNode.insertBefore(n, e);
    };
    ttq.load(SC_TT_PIXEL);
    ttq.page();
  }(window, document, 'ttq');

  var MAP = { view_item: 'ViewContent', add_to_cart: 'AddToCart', begin_checkout: 'InitiateCheckout', purchase: 'CompletePayment' };

  function send(e) {
    if (!e || typeof e !== 'object' || !MAP[e.event]) return;
    var name = MAP[e.event], ec = e.ecommerce || {}, items = ec.items || [];
    if (!items.length) return;
    var contents = items.map(function (it) {
      return { content_id: String(it.item_id), content_type: 'product', content_name: it.item_name,
               quantity: +it.quantity || 1, price: +it.price || 0 };
    });
    var value = +ec.value || contents.reduce(function (s, c) { return s + c.price * c.quantity; }, 0);
    var opt;
    if (name === 'CompletePayment') {
      var tid = ec.transaction_id ? String(ec.transaction_id) : '';
      if (tid) {
        try {
          if (localStorage.getItem('sc_tt_order_' + tid)) return;
          localStorage.setItem('sc_tt_order_' + tid, '1');
        } catch (x) {}
        opt = { event_id: 'order_' + tid };
      }
    }
    window.ttq.track(name, {
      contents: contents, content_type: 'product', value: Math.round(value * 100) / 100,
      currency: ec.currency || items[0].currency || 'UAH'
    }, opt);
  }

  var dl = window.dataLayer = window.dataLayer || [];
  var safeSend = scSafe(21, send);
  for (var i = 0; i < dl.length; i++) safeSend(dl[i]);
  var push = dl.push;
  dl.push = function () {
    var r = push.apply(dl, arguments);
    for (var j = 0; j < arguments.length; j++) safeSend(arguments[j]);
    return r;
  };
});


/* =====================================================================
 * 22. Калькулятор «Скільки пропрацює ДБЖ» — у статтях блогу й текстах категорій
 *     Вмикається лише там, де в тексті є <div data-sc-calc="runtime"></div> (вставляється в
 *     редакторі Хорошопа). Необов'язкові атрибути: data-wh="64" — ємність за замовчуванням (Вт·год),
 *     data-w="14" — навантаження за замовчуванням (Вт), data-mini="1" — показати кнопку «Starlink Mini».
 *     Те, що лежить усередині div (формула
 *     текстом), бачать пошуковики й люди без JS — скрипт замінює це на калькулятор.
 *     Формула та сама, що в статтях: Вт·год × 0,85 ÷ Вт.
 * ===================================================================== */
scModule(22, function () {
  'use strict';

  var K = 0.85;                                      // орієнтовні втрати на перетворення, як у статтях
  var CHIPS = [                                      // швидке додавання навантаження (Вт), орієнтири зі статей
    ['Роутер', 8], ['ONT / ONU', 6], ['IP-камера', 6.5]
  ];
  // Starlink Mini (до 60 Вт, у середньому 25–40 Вт) міні-ДБЖ для роутерів не тягнуть, тому кнопку
  // показуємо лише там, де в div є data-mini="1" (зарядні станції, повербанки, статті про Starlink)
  var MINI = ['Starlink Mini', 40];
  var CSS =
    '.sc-calc{border:1px solid #d6e2f2;border-radius:12px;padding:18px 20px;margin:0 0 28px;background:#f7faff;font-size:15px;line-height:1.45}' +
    '.sc-calc__t{font-weight:bold;font-size:18px;margin:0 0 12px}' +
    '.sc-calc__row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 10px}' +
    '.sc-calc__lbl{min-width:150px;font-weight:bold}' +
    '.sc-calc input,.sc-calc select{height:38px;border:1px solid #c5d3e6;border-radius:8px;padding:0 10px;font-size:15px;background:#fff;color:#1c2430}' +
    '.sc-calc input{width:110px!important;max-width:110px}' +
    '.sc-calc select{width:auto!important;max-width:100%;flex:0 1 auto;display:inline-block}' +   // тема розтягує select на всю ширину
    '.sc-calc__chip{border:1px solid #1f6fd1;color:#1f6fd1;background:#fff;border-radius:16px;padding:4px 12px;font-size:14px;cursor:pointer}' +
    '.sc-calc__chip:hover{background:#eaf2fd}' +
    '.sc-calc__reset{color:#5b6675;font-size:14px;text-decoration:underline;cursor:pointer;background:none;border:0;padding:4px}' +
    '.sc-calc__res{margin:14px 0 6px;padding:12px 14px;border-radius:10px;background:#fff;border-left:4px solid #2e9e4f}' +
    '.sc-calc__h{font-size:24px;font-weight:bold;color:#1c2430}' +
    '.sc-calc__f{color:#5b6675;font-size:14px;margin-top:4px}' +
    '.sc-calc__note{color:#5b6675;font-size:13px;margin:6px 0 0}' +
    '@media (max-width:600px){.sc-calc{padding:14px}.sc-calc__lbl{min-width:100%}}';

  function el(tag, attrs, html) {
    var e = document.createElement(tag);
    for (var k in attrs) if (attrs.hasOwnProperty(k)) e.setAttribute(k, attrs[k]);
    if (html != null) e.innerHTML = html;
    return e;
  }
  function num(v) { var n = parseFloat(String(v || '').replace(',', '.')); return isFinite(n) && n > 0 ? n : 0; }
  function fmt(n) { return (Math.round(n * 10) / 10).toString().replace('.', ','); }
  function hm(h) {
    var t = Math.round(h * 60), hh = Math.floor(t / 60), mm = t % 60;
    if (hh >= 48) return '≈ ' + fmt(h / 24) + ' доби (' + hh + ' год)';
    return '≈ ' + (hh ? hh + ' год ' : '') + (mm || !hh ? mm + ' хв' : '');
  }

  function build(box) {
    if (box.getAttribute('data-sc-ready')) return;
    box.setAttribute('data-sc-ready', '1');
    var wh0 = num(box.getAttribute('data-wh')) || 64, w0 = num(box.getAttribute('data-w')) || 14;

    box.className = (box.className ? box.className + ' ' : '') + 'sc-calc';
    box.innerHTML = '';
    box.appendChild(el('div', { 'class': 'sc-calc__t' }, '🔋 Калькулятор: скільки пропрацює від ' + (box.getAttribute('data-mini') === '1' ? 'батареї' : 'ДБЖ')));

    var r1 = el('div', { 'class': 'sc-calc__row' });
    r1.appendChild(el('span', { 'class': 'sc-calc__lbl' }, 'Ємність'));
    var cap = el('input', { type: 'number', min: '0', step: 'any', inputmode: 'decimal', value: String(wh0), 'aria-label': 'Ємність' });
    var unit = el('select', { 'aria-label': 'Одиниці ємності' },
      '<option value="wh">Вт·год</option><option value="mah">мА·год</option><option value="ah">А·год</option>');
    var chem = el('select', { 'aria-label': 'Тип акумулятора' },
      '<option value="3.2">LiFePO4 (3,2 В на елемент)</option><option value="3.7">Li-ion (3,7 В на елемент)</option>');
    var volt = el('select', { 'aria-label': 'Напруга батареї' },
      '<option value="12.8">12,8 В (LiFePO4 «12 В»)</option><option value="12">12 В (свинцевий AGM / GEL)</option>' +
      '<option value="25.6">25,6 В</option><option value="51.2">51,2 В</option>');
    r1.appendChild(cap); r1.appendChild(unit); r1.appendChild(chem); r1.appendChild(volt);
    box.appendChild(r1);

    var r2 = el('div', { 'class': 'sc-calc__row' });
    r2.appendChild(el('span', { 'class': 'sc-calc__lbl' }, 'Навантаження, Вт'));
    var load = el('input', { type: 'number', min: '0', step: 'any', inputmode: 'decimal', value: String(w0), 'aria-label': 'Навантаження, Вт' });
    r2.appendChild(load);
    box.appendChild(r2);

    var r3 = el('div', { 'class': 'sc-calc__row' });
    r3.appendChild(el('span', { 'class': 'sc-calc__lbl' }, 'Додати'));
    (box.getAttribute('data-mini') === '1' ? CHIPS.concat([MINI]) : CHIPS).forEach(function (c) {
      var b = el('button', { type: 'button', 'class': 'sc-calc__chip' }, '+ ' + c[0] + ' ' + fmt(c[1]) + ' Вт');
      b.addEventListener('click', scSafe(22, function () { load.value = fmt(num(load.value) + c[1]).replace(',', '.'); calc(); }));
      r3.appendChild(b);
    });
    var rs = el('button', { type: 'button', 'class': 'sc-calc__reset' }, 'обнулити');
    rs.addEventListener('click', scSafe(22, function () { load.value = ''; load.focus(); calc(); }));
    r3.appendChild(rs);
    box.appendChild(r3);

    var res = el('div', { 'class': 'sc-calc__res', 'aria-live': 'polite' });
    box.appendChild(res);
    box.appendChild(el('p', { 'class': 'sc-calc__note' },
      'Розрахунок орієнтовний: енергоємність × 0,85 ÷ навантаження. Точне споживання — у паспорті пристроїв; ' +
      'сумарна потужність не має перевищувати максимальну вихідну потужність ДБЖ. Старий акумулятор і мороз зменшують час роботи.'));

    function calc() {
      var u = unit.value, c = num(cap.value), w = num(load.value), wh = 0, how = '';
      chem.style.display = u === 'mah' ? '' : 'none';
      volt.style.display = u === 'ah' ? '' : 'none';
      if (u === 'wh') wh = c;
      else if (u === 'mah') { wh = c * parseFloat(chem.value) / 1000; how = fmt(c) + ' мА·год × ' + fmt(parseFloat(chem.value)) + ' В = ' + fmt(wh) + ' Вт·год; '; }
      else { wh = c * parseFloat(volt.value); how = fmt(c) + ' А·год × ' + fmt(parseFloat(volt.value)) + ' В = ' + fmt(wh) + ' Вт·год; '; }
      if (!wh || !w) { res.innerHTML = '<div class="sc-calc__f">Вкажіть ємність і навантаження.</div>'; return; }
      var h = wh * K / w;
      res.innerHTML = '<div class="sc-calc__h">' + hm(h) + '</div>' +
        '<div class="sc-calc__f">' + how + fmt(wh) + ' Вт·год × 0,85 ÷ ' + fmt(w) + ' Вт = ' + fmt(h) + ' год</div>';
    }
    [cap, load].forEach(function (i) { i.addEventListener('input', scSafe(22, calc)); });
    [unit, chem, volt].forEach(function (s) { s.addEventListener('change', scSafe(22, calc)); });
    calc();
  }

  function init() {
    var boxes = document.querySelectorAll('[data-sc-calc="runtime"]');
    if (!boxes.length) return;
    scStyle('sc-calc-style', CSS);
    [].forEach.call(boxes, function (b) { scSafe(22, build)(b); });
  }

  scReady(scSafe(22, init));
});


/* =====================================================================
 * 23. «Живі» картки товарів у статтях блогу
 *     <div data-sc-products="/hdmi-kabeli-v-nayavnosti/" data-match="оптичн" data-limit="8">…</div>
 *     Беремо сторінку розділу чи пресету фільтра Хорошопа (звичайні сторінки фільтра /filter/… не
 *     підходять — Хорошоп віддає на fetch заглушку-перевірку), показуємо лише товари в наявності,
 *     data-match — регулярний вираз по назві (без урахування регістру). Нові товари з'являються самі,
 *     зниклі з наявності — зникають. Вміст div (статичні картки) лишається, якщо нічого не знайшли
 *     або сторінка не завантажилась — його ж бачать пошуковики.
 * ===================================================================== */
// ===== 24. Накопичувальна знижка в картці товару: показуємо умови замість голого «Увійти для відображення…» =====
// Умови ті самі, що в банері сайту (2% / 4% / 6%). Посилання «Увійти» лишаємо — для зареєстрованих Хорошоп сам показує їхню знижку.
scModule(24, function () {
  'use strict';
  var CSS = '.user-discount__text a[href="#auth"],.user-discount__text a[data-modal="#sign-in"]{color:#1f6fd1!important;text-decoration:underline!important;font-weight:bold}' +
    // десктоп: прибрати зайвий відступ під блоком знижки (прихований блок однієї модифікації має margin 40px; ціна — 25px)
    '.product__section--modifications:has(.sc-mod-one){margin-bottom:0!important}' +
    '.product__section--price:has(.product__block--user-discount){margin-bottom:6px!important}' +
    '.product__block--user-discount{margin-top:8px!important}' +
    '.product__block--user-discount .user-discount{align-items:center}' +
    '.product__block--user-discount .user-discount__icon{flex:0 0 auto}' +
    '.product__block--user-discount .user-discount__text{padding-left:18px!important}' +
    '.user-discount__text .sc-disc-more{background:none;border:0;padding:0;font:inherit;color:#1f6fd1;text-decoration:underline;text-underline-offset:2px;cursor:pointer}' +
    '.user-discount__text .sc-disc-det{display:block;margin-top:4px}.user-discount__text .sc-disc-det[hidden]{display:none}';
  function run() {
    scDiscTipWrap_();   // якщо main.js Хорошопа підвантажився пізніше за наш скрипт
    [].forEach.call(document.querySelectorAll('.user-discount__text'), function (t) {
      if (t.getAttribute('data-sc-disc')) return;
      var a = t.querySelector('a[href="#auth"], a[data-modal="#sign-in"]');   // мобільна / десктопна версія
      if (!a || !/для відображення/.test(t.textContent)) return;          // зареєстрований — не чіпаємо
      t.setAttribute('data-sc-disc', '1');
      // 19.11.2026: коротко в один рядок, пороги — по кнопці «умови» (картка товару перевантажена)
      t.textContent = '';
      t.appendChild(document.createTextNode('Знижка постійним клієнтам до 6% · '));
      var more = document.createElement('button');
      more.type = 'button'; more.className = 'sc-disc-more'; more.textContent = 'умови';
      var det = document.createElement('span');
      det.className = 'sc-disc-det'; det.hidden = true;
      det.appendChild(document.createTextNode('Коли сума ваших виконаних замовлень досягне 5 000 грн — 2% на наступні покупки, 15 000 грн — 4%, 40 000 грн — 6%. '));
      det.appendChild(a);
      det.appendChild(document.createTextNode(', щоб побачити свою.'));
      more.addEventListener('click', function (e) { e.preventDefault(); det.hidden = !det.hidden; more.textContent = det.hidden ? 'умови' : 'сховати'; });
      t.appendChild(more);
      t.appendChild(det);
    });
    // Кошик / оформлення: кнопка «Увійти для відображення накопичувальної знижки» (вся кнопка — посилання на вхід)
    [].forEach.call(document.querySelectorAll('a[href="#login"], a[href="#auth"], button[onclick*="sign-in"]'), function (a) {
      if (a.getAttribute('data-sc-disc') || !/накопичувальної знижки/.test(a.textContent)) return;
      a.setAttribute('data-sc-disc', '1');
      a.classList.add('sc-disc-btn');
      a.textContent = '';
      var s1 = document.createElement('span');
      s1.className = 'sc-disc-btn__t';
      s1.textContent = 'Знижка постійним клієнтам 2–6% від суми виконаних замовлень.';
      var s2 = document.createElement('span');
      s2.className = 'sc-disc-btn__l';
      s2.textContent = 'Увійдіть, щоб побачити свою →';
      a.appendChild(s1);
      a.appendChild(s2);
    });
    // Зареєстрований покупець: Хорошоп пише «Придбайте на 5 000 грн та отримайте знижку 2%», а у вікні — «Меню» і
    // «Загальна сума покупок 5 000 грн». Це читається як знижка на поточний кошик, а вона діє лише на наступні
    // замовлення після того, як сума виконаних досягне порогу. Міняємо тексти (лише текстові вузли — посилання/кнопки лишаються).
    scDiscLoggedIn_();
    // Десктопний кошик: рядок знижки/купона стоїть під колонкою назви (перша клітинка — порожня під фото).
    // Прибираємо порожню клітинку, щоб блок починався від лівого краю, як смуга «До безкоштовної доставки».
    [].forEach.call(document.querySelectorAll('.cart-items .cart-discount'), function (box) {
      var td = box.closest('td');
      if (!td || td.getAttribute('data-sc-disc')) return;
      var prev = td.previousElementSibling;
      if (!prev || !prev.classList.contains('__image') || prev.textContent.trim()) return;
      td.setAttribute('data-sc-disc', '1');
      prev.style.display = 'none';
      td.colSpan = td.colSpan + 1;
    });
  }
  scStyle('sc-disc-style', CSS +
    '.sc-disc-btn{display:block!important;width:100%!important;cursor:pointer;white-space:normal!important;height:auto!important;line-height:1.35!important;padding:8px 10px!important;text-align:center!important;border:1px dashed #9cc8a8!important;border-radius:8px!important;background:#f4fbf6!important}' +
    '.sc-disc-btn__t{display:block;color:#1c2430;font-size:13px;font-weight:normal}' +
    '.sc-disc-btn__l{display:block;color:#1f6fd1;font-weight:bold;text-decoration:underline;font-size:13px;margin-top:2px}' +
    // десктопний кошик: блок на всю ширину, краї — як у смуги «До безкоштовної доставки»
    '.cart-discount-l:has(.sc-disc-btn){width:auto!important;max-width:none!important;float:none!important}' +
    '.cart-items td[data-sc-disc]{padding-left:1px!important;padding-right:1px!important}' +
    '.cart-items td[data-sc-disc] .j-coupon-add{margin-left:15px!important}' +
    // «Рекомендуємо придбати» в кошику: картки однакової висоти, ціна й «До кошика» на одній лінії
    '.cart-recommended .productsSlider-wrapper{align-items:stretch!important}' +
    '.cart-recommended .productsSlider-i{display:flex!important;flex-direction:column!important;height:auto!important}' +
    '.cart-recommended .productsSlider-i>a{flex:1 1 auto}' +
    '.cart-recommended .productsSlider-order{margin-top:6px}' +
    '.sc-disc-note{margin:12px 0 4px;padding:10px 12px;border-radius:8px;background:#f4fbf6;border:1px dashed #9cc8a8;color:#1c2430;font-size:14px;line-height:1.4}' +
    '.cart-discount .sc-disc-btn{display:block!important;width:100%!important;box-sizing:border-box!important;max-width:none!important;text-align:left!important;padding:10px 14px!important;border-radius:8px!important}');
  var RE_BUY = /^\s*Придбайте на\s*([\d\s ]+грн)\s*та отримайте знижку\s*(\d+)\s*%\s*$/;
  var RE_ROW = /^\s*(?:Загальна сума|Сума) покупок\s*([\d\s ]+грн)\s*$/;
  var NOTE = 'Знижка діє на наступні замовлення після того, як сума ваших виконаних (отриманих) замовлень досягне порогу.';
  // елементи, весь текст яких підходить під re, але жоден дочірній елемент — ні (найглибший «носій» фрази)
  function leaves_(re) {
    var res = [];
    [].forEach.call(document.body ? document.body.querySelectorAll('div,span,p,a,button,li,td,dd,dt,strong,b,label') : [], function (e) {
      if (e.getAttribute('data-sc-disc') || !re.test(e.textContent)) return;
      for (var i = 0; i < e.children.length; i++) if (re.test(e.children[i].textContent)) return;
      res.push(e);
    });
    return res;
  }
  // замінити текст елемента, не чіпаючи вкладені елементи, крім <br>
  function setText_(e, txt) {
    var done = false;
    [].slice.call(e.childNodes).forEach(function (n) {
      if (n.nodeType === 1 && n.tagName === 'BR') { e.removeChild(n); return; }
      if (n.nodeType !== 3) return;
      if (!done && n.nodeValue.trim()) { n.nodeValue = txt; done = true; } else n.nodeValue = '';
    });
    if (!done) e.textContent = txt;
    e.setAttribute('data-sc-disc', '1');
  }
  function sum_(s) { return s.replace(/[\s ]+/g, ' ').trim().replace(/^(\d+) (\d{3}) грн$/, '$1 $2 грн'); }
  function scDiscLoggedIn_() {
    leaves_(RE_BUY).forEach(function (e) {
      var m = e.textContent.match(RE_BUY);
      setText_(e, 'Знижка постійним клієнтам: ' + m[2] + '% на наступні покупки, коли сума виконаних замовлень досягне ' + sum_(m[1]));
    });
    var rows = leaves_(RE_ROW);
    rows.forEach(function (e) {
      setText_(e, 'Сума виконаних замовлень від ' + sum_(e.textContent.match(RE_ROW)[1]));
    });
    if (!rows.length) return;
    // спільний контейнер рядків (список рівнів знижки)
    var box = rows[0].parentElement;
    while (box && rows.some(function (r) { return !box.contains(r); })) box = box.parentElement;
    if (!box || box === document.body) return;
    if (rows.length === 1) box = box.parentElement || box;
    // заголовок вікна «Меню» → «Знижка постійним клієнтам» (шукаємо лише в найближчому вікні навколо рядків)
    var pop = box;
    for (var i = 0; i < 8 && pop && pop !== document.body; i++, pop = pop.parentElement) {
      var t = [].filter.call(pop.querySelectorAll('div,span,p,h1,h2,h3,h4,header'), function (x) {
        return !x.children.length && x.textContent.trim() === 'Меню';
      })[0];
      if (t) { t.textContent = 'Знижка постійним клієнтам'; t.setAttribute('data-sc-disc', '1'); break; }
      if (pop.textContent.length > 3000) break;
    }
    // пояснення під рівнями знижки
    if (!box.parentElement.querySelector('.sc-disc-note')) {
      var n = document.createElement('div');
      n.className = 'sc-disc-note';
      n.textContent = NOTE;
      box.parentElement.insertBefore(n, box.nextSibling);
    }
  }
  // Вікно рівнів знижки (Хорошоп: віджет hs.dropdown на .user-discount-details, відкривається наведенням на
  // .js-user-discount-dropdown). Віджет одразу переносить вікно в «body > .container» і запам'ятовує свій рядок-тригер.
  // Після зміни модифікації Хорошоп перемальовує блок ціни й створює нове вікно, а старе лишається в контейнері,
  // прив'язане до рядка, якого вже немає. Якщо воно було відкрите — ніщо його не закриває (лише клік деінде), і воно
  // висить поверх «Купити». Крім того, вікно ставиться за координатами рядка лише в мить відкриття, а права колонка
  // «липка» — після прокрутки вікно лишається на старому місці. Тому:
  //  • вікна, чий рядок-тригер зник зі сторінки, прибираємо (перед повторною ініціалізацією і при кожній перевірці);
  //  • відкрите вікно ховаємо, коли курсор 0,5 с не над вікном і не над рядком, при прокрутці, кліку/дотику поза ним
  //    або коли курсор пішов зі сторінки.
  function scDiscTipGuard_() {
    var SEL_TIP = '.user-discount-details.is-visible', SEL_KEEP = '.user-discount-details, .js-user-discount-dropdown';
    var timer = null, raf = 0, x = -1, y = -1, y0 = null;
    var root = document.documentElement;
    // вікно-«сирота»: жодного з його рядків-тригерів уже немає на сторінці
    function orphan(d) {
      var jq = window.jQuery, inst;
      if (!jq || !jq.fn || !jq.fn.dropdown) return false;
      try { inst = jq(d).dropdown('instance'); } catch (e) { return false; }
      if (!inst || !inst.$trigger || !inst.$trigger.length) return false;
      return !inst.$trigger.toArray().some(function (t) { return root.contains(t); });
    }
    function dropOrphans() {
      [].forEach.call(document.querySelectorAll('.user-discount-details'), function (d) {
        if (!orphan(d)) return;
        try { window.jQuery(d).remove(); } catch (e) { if (d.parentNode) d.parentNode.removeChild(d); }   // jQuery знімає й обробники віджета
      });
    }
    function tips() { return document.querySelectorAll(SEL_TIP); }
    function over() {
      if (x < 0) return false;
      var el = document.elementFromPoint(x, y);
      return !!(el && el.closest && el.closest(SEL_KEEP));
    }
    function hideAll() {
      clearTimeout(timer); timer = null; y0 = null;
      [].forEach.call(tips(), function (d) {
        var inst = null;
        try { inst = window.jQuery(d).dropdown('instance'); } catch (e) {}
        if (inst && inst.close) { try { inst.close(); } catch (e) {} }   // штатно, щоб віджет знав, що вікно закрите
        d.classList.remove('is-visible');
      });
    }
    function check() {
      raf = 0;
      if (!tips().length) { clearTimeout(timer); timer = null; y0 = null; return; }
      dropOrphans();
      if (!tips().length) { clearTimeout(timer); timer = null; y0 = null; return; }
      if (y0 === null) y0 = window.pageYOffset;
      if (over()) { clearTimeout(timer); timer = null; return; }
      if (!timer) timer = setTimeout(function () { timer = null; if (!over()) hideAll(); }, 500);
    }
    function later() { if (!raf) raf = (window.requestAnimationFrame || setTimeout)(check); }
    document.addEventListener('mousemove', function (e) { x = e.clientX; y = e.clientY; later(); }, { passive: true });
    document.addEventListener('mouseout', function (e) { if (!e.relatedTarget) { x = y = -1; later(); } });
    window.addEventListener('blur', function () { x = y = -1; later(); });
    // прокрутка: «липкий» рядок їде разом з екраном, а вікно — ні
    window.addEventListener('scroll', function () {
      if (!tips().length) return;
      if (y0 === null) y0 = window.pageYOffset;
      if (Math.abs(window.pageYOffset - y0) > 30) hideAll();
    }, { passive: true });
    // клік/дотик поза вікном і рядком
    document.addEventListener('pointerdown', function (e) {
      if (tips().length && !(e.target.closest && e.target.closest(SEL_KEEP))) hideAll();
    }, true);
    scDiscTipGuard_.dropOrphans = dropOrphans;
  }
  // Повторна ініціалізація Хорошопом (після зміни модифікації): спершу прибрати вікна старого блоку
  function scDiscTipWrap_() {
    var F = window.Face;
    if (!F || typeof F.userDiscountDropdown !== 'function' || F.userDiscountDropdown.scWrapped) return;
    var orig = F.userDiscountDropdown;
    var w = function () {
      try { if (scDiscTipGuard_.dropOrphans) scDiscTipGuard_.dropOrphans(); } catch (e) {}
      return orig.apply(this, arguments);
    };
    w.scWrapped = 1;
    F.userDiscountDropdown = w;
  }
  scSafe(24, scDiscTipGuard_)();
  scSafe(24, scDiscTipWrap_)();
  var go = scSafe(24, run);
  scReady(go);
  window.addEventListener('load', go);
  // Хорошоп перемальовує блоки пізніше (модифікації, вхід, кошик відкривається AJAX) — слідкуємо постійно, з паузою
  try {
    var pend = false;
    var mo = new MutationObserver(function () {
      if (pend) return;
      pend = true;
      setTimeout(function () { pend = false; go(); }, 300);
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) {}
});

// ===== 26. Фільтри каталогу (десктоп): довгі назви фільтрів — по лівому краю, а не по центру =====
scModule(27, function () {
  'use strict';
  // повна назва товару в картці каталогу (до 5 рядків замість 3) — щоб було видно довжину, модель тощо
  scStyle('sc-cardtitle-style',
    '.catalogCard-title{height:auto!important;max-height:90px!important;display:-webkit-box!important;-webkit-box-orient:vertical!important;-webkit-line-clamp:5!important}' +
    // мобільна версія (?v=mobile): картки вужчі — до 6 рядків
    '.catalog-card__title{height:auto!important;max-height:none!important;display:-webkit-box!important;-webkit-box-orient:vertical!important;-webkit-line-clamp:6!important}' +
    // мобільна версія (11.11.2026): стікер «Доставимо безкоштовно» заходив під кнопку «в обране» і обрізався
    // («ДОСТАВИМО БЕЗКОШТОВ…»). Стікер закінчується перед кнопками (32 px + відступ), довгий текст — у два рядки.
    '.catalog-card .product-sticker{right:auto!important;max-width:calc(100% - 36px)!important}' +
    '.catalog-card .product-sticker__content{white-space:normal!important;overflow:visible!important;text-overflow:clip!important;line-height:11px!important}' +
    // 23.11.2026: три стікери стовпчиком закривали фото (комплекти). Десктоп: «Новинка» і знижка — в один рядок угорі,
    // інші стікери (іконки на кшталт «Доставимо безкоштовно») — в нижній лівий кут фото.
    '.catalogCard-view .productSticker{display:flex!important;flex-wrap:wrap!important;align-items:flex-start!important;align-content:flex-start!important;gap:4px!important;right:15px!important;bottom:10px!important;pointer-events:none}' +
    '.catalogCard-view .productSticker-item{margin:0!important;pointer-events:auto}' +
    '.catalogCard-view .productSticker-item:not([class*="_auto"]):not(.__discount){position:absolute!important;left:0!important;bottom:0!important}' +
    // мобільна версія: «Новинка» і знижка — в один рядок, іконка — під ними
    '.catalog-card .product-sticker{display:flex!important;flex-wrap:wrap!important;align-items:flex-start!important;gap:3px!important}' +
    '.catalog-card .product-sticker__separator{display:none!important}' +
    '.catalog-card .product-sticker__item{margin:0!important}' +
    '.catalog-card .product-sticker::after{content:"";flex-basis:100%;order:1}' +
    '.catalog-card .product-sticker__item:not([class*="_auto"]):not(.product-sticker__item--discount){order:2}' +
    /* мобільна: «Доставимо безкоштовно» — в один рядок унизу фото, щоб не закривати товар */
    '@media (max-width:600px){' +
    '.catalog-card .product-sticker{top:0!important;bottom:6px!important;right:0!important;max-width:100%!important;height:auto!important;align-content:space-between!important;pointer-events:none}' +
    '.catalog-card .product-sticker__item{pointer-events:auto}' +
    '.catalog-card .product-sticker__item:not([class*="_auto"]):not(.product-sticker__item--discount),' +
    '.catalog-card .product-sticker__item:not([class*="_auto"]):not(.product-sticker__item--discount) .product-sticker__content{white-space:nowrap!important}' +
    '.catalog-card .product-sticker__item:not([class*="_auto"]):not(.product-sticker__item--discount) .product-sticker__content{font-size:9px!important;letter-spacing:0!important}' +
    '}');
});

scModule(26, function () {
  'use strict';
  scStyle('sc-filter-style',
    '.filter-section-trigger{text-align:left!important}');
});

scModule(28, function () {
  'use strict';
  // «Популярні категорії» на головній (мобільна версія): однакова ширина карток і квадрат під фото,
  // щоб картинки різних пропорцій не робили картки різного розміру, а підписи не «стрибали»
  var P = '.popular-categories ';
  scStyle('sc-popcat-style',
    P + '.carousel__item{width:96px!important;flex:0 0 96px!important}' +
    P + '.catalog-card{width:100%!important;max-width:96px!important}' +
    P + '.catalog-card__image{width:80px!important;height:80px!important;margin:0 auto!important}' +
    P + '.catalog-card__image .image,' + P + '.catalog-card__image .image__box{width:100%!important;height:100%!important;padding:0!important}' +
    P + '.catalog-card__image img{width:100%!important;height:100%!important;object-fit:contain!important;position:static!important}' +
    P + '.catalog-card__title{font-size:13px!important;line-height:1.25!important;text-align:center!important;margin-top:8px!important;-webkit-line-clamp:3!important}');
});

// ===== 41. Відео в описі товару (13.11.2026): тема обмежує лише <img>, тож <video> з опису постачальника
// виходило 1920 px і вилазило за колонку. Обмежуємо ширину; ролики без звуку грають по колу, коли видимі
// (як у постачальника), і зупиняються поза екраном — щоб не вантажити сторінку. =====
scModule(41, function () {
  'use strict';
  scStyle('sc-descvideo-style',
    '.text video{display:block!important;max-width:100%!important;width:100%!important;height:auto!important;margin:10px 0!important;background:#000;border-radius:6px}');
  var vids = [].slice.call(document.querySelectorAll('.text video'));
  if (!vids.length) return;
  vids.forEach(function (v) {
    v.muted = true; v.loop = true; v.playsInline = true;
    v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
  });
  if (!('IntersectionObserver' in window)) return;
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      var v = e.target;
      if (e.isIntersecting) { if (v.preload !== 'auto') v.preload = 'auto'; var p = v.play(); if (p && p.catch) p.catch(function () {}); }
      else if (!v.paused) v.pause();
    });
  }, { threshold: 0.35 });
  vids.forEach(function (v) { io.observe(v); });
});

/* =====================================================================
 * 33. Оформлення замовлення — візуальні правки (03.11.2026)
 *     • «Відділення» не вибране заздалегідь: замість №1 — «Оберіть відділення», без вибору
 *       кнопка «Оформити» не відправляє форму (підсвічуємо поле). Значення в select НЕ чіпаємо.
 *     • підпис у полі пошуку відділень; вкладки в один рядок; підказки в кольорах сайту;
 *     • десктоп: колонка «Ваше замовлення» липка, без футера на сторінці оформлення;
 *     • мобільна: без великих кнопок-телефонів у футері оформлення; cookie-смуга не закриває кнопки.
 *     ВІДКАТ: SC33_OFF = true (або ?sc33=0 у адресі — лише для перегляду «як було»).
 * ===================================================================== */
scModule(33, function () {
  'use strict';
  var SC33_OFF = false;
  if (SC33_OFF || /[?&]sc33=0/.test(location.search)) return;

  var mobile = !!document.querySelector('script[src*="/bundles/mobile/"]');
  var checkout = location.pathname.indexOf('/checkout') !== -1 && !/checkout.*complete|complete.*order/i.test(location.pathname);

  // cookie-смуга (модуль 18) на мобільній: відступ знизу, щоб не перекривала кнопки й липку панель «Купити»
  scStyle('sc33-cookie',
    'body.sc-cookie-bar{padding-bottom:var(--sc-cookie-h,0px)!important}' +
    // липка панель «В кошику» на картці (модуль 13) — над смугою, а не під нею
    'body.sc-cookie-bar #sc-sticky{bottom:var(--sc-cookie-h,0px)!important}' +
    'body.sc-cookie-bar.sc-sticky-pad{padding-bottom:calc(var(--sc-cookie-h,0px) + 72px)!important}');
  function cookieH() {
    var m = document.getElementById('cookies-modal');
    var box = m && m.classList.contains('is-visible') && m.querySelector('.modal__box');
    var h = box ? Math.round(box.getBoundingClientRect().height) : 0;
    if (h === cookieH.last) return;
    cookieH.last = h;
    document.documentElement.style.setProperty('--sc-cookie-h', h + 'px');
  }
  scReady(scSafe(33, function () { cookieH(); setInterval(cookieH, 1000); }));

  // значки переваг на картці (модуль «Оплата · Гарантія · Повернення») — в палітрі сайту замість синього й помаранчевого
  scStyle('sc33-trust',
    '#sc-trust svg [fill="#f59e0b"],#sc-trust svg [fill="#3b82f6"]{fill:#2E9E4F}' +
    '#sc-trust svg[stroke="#38ab87"]{stroke:#2E9E4F}#sc-trust .sct-v{color:#2E9E4F!important}');

  if (!checkout) return;

  scStyle('sc33-style',
    // підказки модуля 10 — нейтральні, в палітрі сайту, замість блакитних
    'body .sc-co-note.info,body #sc-co-dlv{background:#F1F3F1!important;border-color:#E1E6E2!important;color:#2B2F2C!important}' +
    // вибір відділення
    '.sc33-empty .selectboxit-text,.sc33-empty.select__text,.sc33-empty .select__text{color:#6B716D!important}' +
    '.sc33-err .selectboxit,.sc33-err.select,.sc33-err .select__text{border-color:#D9534F!important;box-shadow:0 0 0 3px rgba(217,83,79,.15)!important}' +
    '#sc33-wh-msg{margin:6px 0 2px;color:#B23A36;font-size:13.5px;font-weight:600}' +
    (mobile
      ? // мобільна: обидві вкладки поміщаються; без великих кнопок-телефонів у футері
        '.page--checkout .tabs__nav-wrap{display:flex!important}' +
        '.page--checkout .tabs__nav-wrap .tabs__item{flex:1 1 0!important;min-width:0;text-align:center;padding-left:2px!important;padding-right:2px!important}' +
        '.page--checkout .tabs__nav-wrap .tabs__item-text{font-size:14px!important;letter-spacing:-.01em;white-space:nowrap}' +
        '.page--checkout .footer .phones--inline{display:none!important}'
      : // десктоп: вкладки в один рядок, підсумок липкий, футера немає
        '.checkout-tabs-i{white-space:nowrap}.checkout-tabs-text br{display:none}' +
        '.checkout-aside{position:sticky!important;top:16px;align-self:flex-start}' +
        'body:has(#checkout-container) .footer{display:none!important}'));

  /* ---- Відділення без попереднього вибору ---- */
  var PH = 'Оберіть відділення';
  function whSelect() {
    return [].filter.call(scCheckout().querySelectorAll('select[name*="warehouse"]'), function (s) {
      return s.parentElement && s.parentElement.getClientRects().length;
    })[0];
  }
  function whText(s) {
    var c = document.getElementById(s.id + 'SelectBoxItText') || s.parentElement.querySelector('.selectboxit-text, .select__text');
    return c;
  }
  function isPost(s) { return /поштомат/i.test(scOptText(scCheckout().querySelector('select[name="Delivery[delivery_type]"]')) || ''); }
  function mark(s) {
    var first = s.options.length ? s.options[0].value : '';
    if (s.getAttribute('data-sc33-first') !== first) {   // нове місто — новий список, вибору ще немає
      s.setAttribute('data-sc33-first', first);
      s.removeAttribute('data-sc33');
    }
    if (s.getAttribute('data-sc33') === null) {
      // вибір, збережений раніше (не перше значення), — свідомий; перше значення Хорошоп ставить сам
      s.setAttribute('data-sc33', s.selectedIndex > 0 ? 'picked' : s.value);
    }
    var st = s.getAttribute('data-sc33');
    if (st !== 'picked' && s.value !== st) { s.setAttribute('data-sc33', 'picked'); st = 'picked'; }
    var t = whText(s), box = t && (t.closest('.selectboxit-container') || t.closest('.select') || t);
    if (st === 'picked') {
      // вибрали те саме значення — плагін текст не оновлює, повертаємо назву відділення самі
      if (t && /^Оберіть (відділення|поштомат)$/.test(t.textContent) && s.selectedIndex >= 0) t.textContent = s.options[s.selectedIndex].textContent;
      if (box) box.classList.remove('sc33-empty', 'sc33-err');
      var msg = document.getElementById('sc33-wh-msg'); if (msg) msg.remove();
      return;
    }
    var ph = isPost(s) ? 'Оберіть поштомат' : PH;
    if (t && t.textContent !== ph) t.textContent = ph;
    if (box) box.classList.add('sc33-empty');
  }
  // клік по пункту списку (у т.ч. по тому самому №1) — теж вибір
  document.addEventListener('click', function (e) {
    var s = whSelect(); if (!s) return;
    var li = e.target.closest && e.target.closest('.selectboxit-option, .mm-listitem, li');
    if (!li) return;
    var list = li.closest('[id^="' + s.id + '"], [id^="select-drawer"]');
    var drawer = s.parentElement.getAttribute('data-panel');
    if (list && (list.id.indexOf(s.id) === 0 || (drawer && list.id === drawer))) {
      s.setAttribute('data-sc33', 'picked');
      setTimeout(function () { mark(s); }, 50);
    }
  }, true);
  // кнопка «Оформити» без вибраного відділення — не відправляємо, показуємо поле
  function guard(e, form) {
    var s = whSelect();
    if (!s || !form || !form.contains(s) || s.getAttribute('data-sc33') === 'picked') return;
    e.preventDefault(); e.stopImmediatePropagation();
    var t = whText(s), box = t && (t.closest('.selectboxit-container') || t.closest('.select') || t);
    if (box) {
      box.classList.add('sc33-err');
      if (!document.getElementById('sc33-wh-msg')) {
        var m = document.createElement('div'); m.id = 'sc33-wh-msg';
        m.textContent = isPost(s) ? 'Оберіть, будь ласка, поштомат зі списку' : 'Оберіть, будь ласка, відділення зі списку';
        box.parentNode.insertBefore(m, box.nextSibling);
      }
      box.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#checkout-container .j-submit, #checkout-container button[type="submit"]');
    if (b) guard(e, b.closest('form'));
  }, true);
  document.addEventListener('submit', function (e) { guard(e, e.target); }, true);   // Enter у полі форми

  function tick() {
    var s = whSelect(); if (s) mark(s);
    [].forEach.call(document.querySelectorAll('.selectboxit-search-field, .mm-search input'), function (i) {
      if (!i.placeholder) i.placeholder = 'Пошук: номер або вулиця';
    });
  }
  if (checkout) scReady(scSafe(33, function () { tick(); setInterval(scSafe(33, tick), 700); }));   // лише оформлення — на інших сторінках цих полів немає
});

scModule(29, function () {
  'use strict';
  // «Відгуки про магазин» на головній (десктоп): 4 відгуки в ряд замість 3 і найдокладніші — першими.
  // Слайди лише переставляємо в DOM (без копіювання), тож обробники Хорошопа на картках лишаються.
  var box = document.querySelector('.top-reviews');
  if (!box) return;
  scStyle('sc-reviews-style',
    '@media (min-width:1000px){.top-reviews__item{width:25%!important}.top-reviews .review-item{min-height:0!important}' +
    // картки однієї висоти; ім'я / зірки / дата завжди трьома рядками (довге ім'я не зсуває зірки)
    '.top-reviews .swiper-wrapper,.top-reviews__carousel-wrapper{align-items:stretch!important}' +
    '.top-reviews__item{height:auto!important;display:flex!important}.top-reviews .review-item{height:auto!important;flex:1 1 auto;box-sizing:border-box}' +
    '.top-reviews .review-item__author{float:none!important;display:block!important}' +
    '.top-reviews .review-item__name{display:block!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.top-reviews .review-item__rating{display:flex!important;margin:3px 0 2px 0!important}.top-reviews .review-item__date{margin-left:0!important}}');
  var tries = 0;
  var run = scSafe(29, function () {
    var el = box.querySelector('.swiper-container-initialized');
    var sw = el && el.swiper;
    if (!sw) { if (++tries < 20) setTimeout(run, 500); return; }
    if (sw.params.loop) return;                                  // у режимі loop слайди-дублікати — не чіпаємо
    var len = function (s) {
      var t = s.querySelector('[class*="review-item__text"]') || s;
      return (t.textContent || '').trim().length;
    };
    var slides = [].slice.call(sw.slides);
    slides.sort(function (a, b) { return len(b) - len(a); });
    slides.forEach(function (s) { sw.wrapperEl.appendChild(s); });
    sw.params.slidesPerGroup = 4;
    if (sw.params.breakpoints) Object.keys(sw.params.breakpoints).forEach(function (k) {
      if (sw.params.breakpoints[k].slidesPerGroup) sw.params.breakpoints[k].slidesPerGroup = 4;
    });
    sw.update();
    sw.slideTo(0, 0);
  });
  scReady(function () { setTimeout(run, 300); });
});

scModule(32, function () {
  'use strict';
  // Футер (десктоп): телефони виділені, під ними графік роботи (з шапки), іконки контактів одного кольору,
  // адреса двома підписаними рядками, способи оплати текстом, без «Мобільна версія», плашка Хорошопа блідіша
  if (document.querySelector('script[src*="/bundles/mobile/"]')) return;
  if (!document.querySelector('.footer__contacts')) return;
  scStyle('sc-dfooter-style',
    '.footer .footer__contacts-item-link.j-phone-item{font-size:17px!important;font-weight:700!important;color:#1E1F1E!important;letter-spacing:.01em}' +
    '.footer .footer__contacts-item-link.j-phone-item:hover{color:#2E9E4F!important}' +
    '.footer .footer__contacts .icon,.footer .footer__address .icon{fill:#2E9E4F!important;opacity:1!important}' +
    // месенджери — у фірмових кольорах (впізнаваніше), решта іконок — зелені
    '.footer .footer__contacts .icon--viber{fill:#7360F2!important}.footer .footer__contacts .icon--whatsapp{fill:#25D366!important}.footer .footer__contacts .icon--telegram{fill:#229ED9!important}' +
    '.footer .footer__link:hover,.footer .footer__menu a:hover{color:#2E9E4F!important}' +
    '.footer .footer__mobile-version{display:none!important}' +
    // іконка телефону — біля кожного номера, як у месенджерів (замість однієї на групу)
    '.footer .footer__contacts-group > svg.icon--phone{display:none!important}' +
    '.footer .sc-fphone{position:relative}' +
    '.footer .sc-fphone svg{position:absolute!important;left:-24px!important;top:50%!important;transform:translateY(-50%)!important;width:16px;height:16px;margin:0!important;fill:#2E9E4F!important}' +
    // у файлі логотипа 200×100 багато порожнього поля зверху й знизу — обрізаємо, щоб не було дірки під лого
    '.footer .footer__logo{height:58px!important;overflow:hidden;margin-bottom:18px!important}.footer .footer__logo-img{margin-top:-21px!important}' +
    // плашка «Створено з Хорошоп» прихована за рішенням власника (03.11.2026); повернути — видалити цей рядок
    '.footer .footer__development{display:none!important}' +
    '.sc-fsched{font-size:13px;line-height:1.45;color:#4A4F4C;margin:4px 0 8px}' +
    '.sc-fsched b{color:#1E1F1E;font-weight:600}' +
    '.footer .footer__address .sc-faddr-t{display:block;color:#1E1F1E;font-weight:600;margin-top:10px}' +
    '.footer .footer__address .sc-faddr-t:first-child{margin-top:0}' +
    '.sc-fpay{list-style:none;margin:6px 0 10px;padding:0;font-size:13px;line-height:1.5;color:#4A4F4C}' +
    '.sc-fpay li{position:relative;padding-left:14px}' +
    '.sc-fpay li:before{content:"";position:absolute;left:0;top:.6em;width:6px;height:6px;border-radius:50%;background:#2E9E4F}' +
    '.sc-fpay-chips{display:flex;flex-wrap:wrap;align-items:center;gap:12px 16px;margin:12px 0 10px;max-width:330px}' +
    '.sc-fpay-chips img{height:22px;width:auto;display:block}' +
    '.sc-fpay-chips img.sc-fpay-np{height:36px;margin:-7px -7px}' +
    '.sc-fpay-chips span{border:1px solid #cfd4d0;border-radius:6px;background:#fff;padding:3px 8px;font-size:12px;line-height:1.4;font-weight:600;color:#1E1F1E;white-space:nowrap}' +
    '.sc-fpay-note{font-size:12px;color:#4A4F4C;margin-top:4px}');

  scReady(scSafe(32, function () {
    // іконка телефону до кожного номера
    var grp = document.querySelector('.footer .footer__contacts-group');
    var ico = grp && grp.querySelector(':scope > svg.icon--phone');
    if (ico) [].forEach.call(document.querySelectorAll('.footer .footer__contacts-item-link.j-phone-item'), function (a) {
      var it = a.closest('.footer__contacts-item');
      if (!it || it.classList.contains('sc-fphone')) return;
      it.classList.add('sc-fphone');
      it.insertBefore(ico.cloneNode(true), a);
    });
    // плашка «Створено з Хорошоп»: у неї inline display:flex !important — CSS не перекриє, ховаємо через style
    var dv = document.querySelector('.footer .footer__development');
    if (dv) dv.style.setProperty('display', 'none', 'important');
    // «Мапа проїзду» — прибираємо: самовивозу немає
    [].forEach.call(document.querySelectorAll('.footer .footer__address ~ a, .footer .footer__contacts a.footer__link'), function (a) {
      if (/Мапа проїзду/i.test(a.textContent || '')) a.style.display = 'none';
    });
    // Графік роботи — береться з шапки, щоб не дублювати текст у двох місцях
    var phones = document.querySelectorAll('.footer .footer__contacts-item-link.j-phone-item');
    if (phones.length && !document.querySelector('.sc-fsched')) {
      // найменший елемент шапки, де є і «Пн–Пт», і «Сб» (увесь графік, без заголовка «Графік роботи»)
      var src = [].filter.call(document.querySelectorAll('header *'), function (e) {
        var s = e.textContent || '';
        return /Пн[–-]Пт/.test(s) && /Сб/.test(s) && !/Графік/.test(s);
      }).sort(function (a, b) { return a.textContent.length - b.textContent.length; })[0];
      var lines = src ? src.innerText.split('\n').map(function (s) { return s.trim(); }).filter(Boolean) : [];
      if (lines.length) {
        var box = document.createElement('div');
        box.className = 'sc-fsched';
        // рядки виду «Пн–Пт: 09:00–20:00» (або «Пн–Пт:» і «09:00–20:00» окремо) → «<b>Пн–Пт:</b> 09:00–20:00»
        var rows = [];
        lines.forEach(function (s) {
          if (/:$/.test(s) || !rows.length || /^(Пн|Вт|Ср|Чт|Пт|Сб|Нд)/.test(s)) rows.push(s);
          else rows[rows.length - 1] += ' ' + s;
        });
        rows.forEach(function (s) {
          var k = s.indexOf(':');
          var row = document.createElement('div');
          var b = document.createElement('b'); b.textContent = k > 0 ? s.slice(0, k + 1) + ' ' : '';
          row.appendChild(b);
          row.appendChild(document.createTextNode(k > 0 ? s.slice(k + 1).trim() : s));
          box.appendChild(row);
        });
        var last = phones[phones.length - 1].closest('.footer__contacts-item');
        last.parentNode.insertBefore(box, last.nextSibling);
      }
    }

    // Адреса: «Відправлення замовлень: …  Юридична адреса: …» → два підписані рядки
    var addr = document.querySelector('.footer .footer__address');
    if (addr && !addr.querySelector('.sc-faddr-t')) {
      var t = addr.textContent.replace(/\s+/g, ' ').trim();
      var parts = t.split(/(Відправлення замовлень:|Юридична адреса:)/).map(function (s) { return s.trim(); }).filter(Boolean);
      if (parts.length >= 4) {
        addr.textContent = '';
        for (var j = 0; j + 1 < parts.length; j += 2) {
          // 11.11.2026 (рішення власника): юридична адреса (Миколаїв) — лише на сторінці «Контакти», у футері не показуємо
          if (/Юридична адреса/.test(parts[j])) continue;
          var h = document.createElement('span'); h.className = 'sc-faddr-t'; h.textContent = parts[j].replace(':', '');
          addr.appendChild(h);
          addr.appendChild(document.createTextNode(parts[j + 1].replace(/\.$/, '').replace(/,(\S)/g, ', $1')));
        }
      }
    }

    // Оплата: способи текстом. Якщо є блок «Покупка частинами» monobank — над ним,
    // інакше (частини вимкнено в Хорошопі, блок зникає) — під логотипом і копірайтом
    var pay = document.querySelector('.footer .footer__payment');
    var anchor = pay || document.querySelector('.footer .footer__copyright') || document.querySelector('.footer .footer__logo');
    if (anchor && !document.querySelector('.sc-fpay')) {
      var ul = document.createElement('ul');
      ul.className = 'sc-fpay';
      ['Оплата при отриманні', 'Рахунок для юросіб і ФОП'].forEach(function (s) {
        var li = document.createElement('li'); li.textContent = s; ul.appendChild(li);
      });
      // 11.11.2026: способи оплати карткою — офіційні логотипи з брендбука monobank для інтернет-магазинів
      // (monobank.ua/knowledge-base/acquiring/online/brandbook, архів «Логотипи платіжних систем», світла тема;
      // файли без змін у img/pay/). Однакова висота, без рамок і ефектів — вимога платіжних систем.
      // Картинка не завантажилась — замість неї плашка з назвою.
      var chips = document.createElement('div');
      chips.className = 'sc-fpay-chips';
      // NovaPay — основний логотип з брендбука NovaPay (novapay.ua/constructor/brandbook, «Лого в SVG»,
      // novapay-logo_Logo_Symbol_Black.svg, без змін). У файлі вже є захисне поле навколо логотипа,
      // тому картинка вища (36 px), а поле компенсуємо від'ємними відступами — видима висота як у решти.
      [['Visa', 'visa'], ['Mastercard', 'mc'], ['Apple Pay', 'apple-pay'], ['Google Pay', 'google-pay'], ['plata by mono', 'plata'], ['NovaPay', 'novapay', 'sc-fpay-np']].forEach(function (x) {
        var im = document.createElement('img');
        im.alt = x[0]; im.title = x[0]; im.loading = 'lazy'; im.height = x[2] ? 36 : 22;
        if (x[2]) im.className = x[2];
        im.onerror = function () { var c = document.createElement('span'); c.textContent = x[0]; if (im.parentNode) im.parentNode.replaceChild(c, im); };
        im.src = SC_PAY_IMG + x[1] + '.svg';
        chips.appendChild(im);
      });
      if (pay) { pay.parentNode.insertBefore(chips, pay); pay.parentNode.insertBefore(ul, pay); }
      else { anchor.parentNode.insertBefore(ul, anchor.nextSibling); anchor.parentNode.insertBefore(chips, ul); }
      if (pay && pay.querySelector('a[href*="chast.monobank"]')) {
        var n = document.createElement('div'); n.className = 'sc-fpay-note'; n.textContent = 'Покупка частинами від monobank';
        pay.parentNode.insertBefore(n, pay.nextSibling);
      }
    }
  }));
});

scModule(31, function () {
  'use strict';
  // Шапка (десктоп): кошик у тон новій палітрі — темний замість сіро-синього #3F4F67 з теми
  scStyle('sc-header-style',
    '.basket__icon .icon{fill:#1E1F1E!important}.basket__title,.basket__value{color:#1E1F1E!important}');
  // Шапка: тема дописує кому після першого телефону («+38 (066) 095-80-74,») — прибираємо
  scReady(scSafe(31, function () {
    [].forEach.call(document.querySelectorAll('.phones__item-link.j-phone-item'), function (a) {
      [].forEach.call(a.childNodes, function (n) {
        if (n.nodeType === 3 && /,\s*$/.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(/,\s*$/, '');
      });
    });
  }));
});

scModule(30, function () {
  'use strict';
  // Мобільна версія: телефони у футері — великі зелені кнопки з іконкою, номер з пробілами
  if (!document.querySelector('script[src*="/bundles/mobile/"]')) return;
  scStyle('sc-mfooter-style',
    '.footer .phones--inline{display:flex!important;flex-direction:column!important;gap:10px!important;padding:0 16px!important;margin-bottom:16px!important}' +
    '.footer .phones--inline .phones__item{margin:0!important;width:100%!important}' +
    '.footer .phones__link{display:flex!important;align-items:center;justify-content:center;gap:10px;height:50px;border-radius:12px;background:#2E9E4F;color:#fff!important;font-size:18px!important;font-weight:700!important;letter-spacing:.02em;text-decoration:none!important}' +
    '.footer .phones__link svg{width:20px;height:20px;flex:none}');
  var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/></svg>';
  scReady(scSafe(30, function () {
    // плашка «Створено з Хорошоп» (у неї inline display:flex !important — CSS не перекриє, тому через style)
    var dev = document.querySelector('.footer .footer__bottom');
    if (dev && dev.querySelector('a[href*="horoshop"]')) dev.style.setProperty('display', 'none', 'important');
    [].forEach.call(document.querySelectorAll('.footer .phones__link'), function (a) {
      if (a.querySelector('svg')) return;
      var d = a.textContent.replace(/\D/g, '');
      if (d.length === 12) a.textContent = '+38 ' + d.slice(2, 5) + ' ' + d.slice(5, 8) + ' ' + d.slice(8, 10) + ' ' + d.slice(10);
      a.insertAdjacentHTML('afterbegin', ICON);
    });
  }));
});

scModule(23, function () {
  'use strict';

  var CSS =
    '.sc-live{display:flex;flex-wrap:wrap;gap:12px;margin:0 0 28px}' +
    '.sc-live__item{flex:1 1 160px;max-width:220px;border:1px solid #e3e8ef;border-radius:10px;padding:12px;text-align:center;text-decoration:none!important;color:#1c2430;display:flex;flex-direction:column;align-items:center;background:#fff;transition:border-color .15s}' +
    '.sc-live__item:hover{border-color:#1f6fd1}' +
    '.sc-live__img{width:100%;max-width:160px;height:160px;object-fit:contain}' +
    '.sc-live__name{margin:8px 0 4px;font-weight:bold;font-size:14px;line-height:1.3;color:#1f6fd1}' +
    '.sc-live__price{margin-top:auto;font-weight:bold;font-size:15px;color:#1c2430}' +
    '.sc-live__av{font-size:12px;color:#2e9e4f;margin-top:2px}';

  var cards = scCards;   // парсер карток каталогу — спільний (див. «Спільні помічники»)

  function render(box, list) {
    var wrap = document.createElement('div');
    wrap.className = 'sc-live';
    list.forEach(function (p) {
      var a = document.createElement('a');
      a.className = 'sc-live__item'; a.href = p.url;
      a.innerHTML = (p.img ? '<img class="sc-live__img" loading="lazy" alt="">' : '') +
        '<span class="sc-live__name"></span><span class="sc-live__price"></span><span class="sc-live__av">В наявності</span>';
      if (p.img) { var im = a.querySelector('img'); im.src = p.img; im.alt = p.name; }
      a.querySelector('.sc-live__name').textContent = p.name;
      a.querySelector('.sc-live__price').textContent = p.price;
      wrap.appendChild(a);
    });
    box.innerHTML = '';
    box.appendChild(wrap);
  }

  function load(box) {
    if (box.getAttribute('data-sc-ready')) return;
    box.setAttribute('data-sc-ready', '1');
    var src = box.getAttribute('data-sc-products') || '';
    if (!/^\/[\w\-\/.]*$/.test(src) || /\/filter\//.test(src)) return;     // лише власні сторінки, без /filter/
    var re = null;
    try { re = box.getAttribute('data-match') ? new RegExp(box.getAttribute('data-match'), 'i') : null; } catch (e) {}
    var limit = parseInt(box.getAttribute('data-limit'), 10) || 8;
    fetch(SC_LANG + src, { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.text() : ''; })
      .then(scSafe(23, function (html) {
        if (!html) return;
        var list = cards(html).filter(function (p) {
          return p.url && p.name && scInStock(p.avail) && (!re || re.test(p.name));
        }).slice(0, limit);
        if (!list.length) return;                                            // лишаємо статичні картки
        scStyle('sc-live-style', CSS);
        render(box, list);
      }))['catch'](function () {});
  }

  function init() {
    var boxes = document.querySelectorAll('[data-sc-products]');
    if (!boxes.length) return;
    [].forEach.call(boxes, function (b) { scNear(b, scSafe(23, function () { load(b); })); });   // вантажимо, коли читач догортав
  }

  scIdle(scSafe(23, init));
});


/* =====================================================================
 * 34. Сторінка «Сервісний центр» → заявка на діагностику / ремонт
 *     Вмикається лише там, де в тексті сторінки є
 *       <div data-sc-service-form data-url="https://script.google.com/macros/s/…/exec"></div>
 *     data-url — веб-застосунок з apps-script/service/Code.gs (таблиця заявок + Telegram).
 *     Без data-url (або з чужою адресою) форма не показується — лишається вміст div.
 *     Після відправки: номер заявки, що робити далі, кнопка «Роздрукувати заявку» (вкладається
 *     в коробку). Пристрій приймаємо лише Новою Поштою — дані отримувача в SVC_NP (показуємо на екрані
 *     після заявки й у роздруківці); відправляти — після підтвердження менеджера.
 *     Поле how (спосіб передачі) у формі не показуємо, але надсилаємо «Новою Поштою» — його чекає Apps Script.
 * ===================================================================== */
scModule(34, function () {
  'use strict';

  var SVC_NP = 'Нова Пошта: Київ, відділення №384. Отримувач: ТОВ «ТРІНІТІ-СБ», ЄДРПОУ 34186648, тел. +38 068 374 54 56 — лише для накладної; питання щодо ремонту — +38 050 394 15 00';
  var URL_OK = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;

  // [name, підпис, тип, обов'язкове, підказка]; тип: t — рядок, tel, email, a — textarea, s:… — вибір
  var GROUPS = [
    ['Контактні дані', [
      ['name', 'ПІБ', 't', 1, 'Прізвище, ім’я'],
      ['phone', 'Телефон', 'tel', 1, '+380…'],
      ['email', 'Електронна пошта', 'email', 0, ''],
      ['company', 'Назва компанії', 't', 0, 'якщо купували на компанію / ФОП']
    ]],
    ['Покупка', [
      ['order', 'Номер замовлення SafeCity', 't', 0, 'або дата покупки'],
      ['kind', 'Вид звернення', 's:Гарантійний ремонт|Платний ремонт / діагностика|Не знаю, потрібна діагностика', 1, '']
    ]],
    ['Інформація про пристрій', [
      ['model', 'Модель', 't', 1, 'напр. Hikvision DS-2CD1043G2-LIU'],
      ['serial', 'Серійний номер', 't', 0, 'з наклейки на корпусі'],
      ['problem', 'Детальний опис несправності', 'a', 1, 'Що саме не працює, коли почалося, що вже пробували'],
      ['kit', 'Комплектація', 'a', 0, 'Що кладете в коробку: блок живлення, кабелі, кріплення…'],
      ['extra', 'Додаткова інформація', 'a', 0, '']
    ]],
    ['Відправка Новою Поштою', [
      ['ttn', 'ТТН Нової Пошти', 't', 0, 'якщо вже відправили'],
      ['back', 'Куди повернути після ремонту', 't', 0, 'місто і відділення Нової Пошти']
    ]]
  ];

  var CSS =
    '.sc-svc{border:1px solid #d6e2f2;border-radius:12px;padding:20px 22px;margin:0 0 28px;background:#f7faff;font-size:15px;line-height:1.45;color:#1c2430}' +
    '.sc-svc__t{font-weight:bold;font-size:20px;margin:0 0 4px}' +
    '.sc-svc__sub{color:#5b6675;font-size:14px;margin:0 0 14px}' +
    '.sc-svc__g{font-weight:bold;font-size:16px;margin:18px 0 8px}' +
    '.sc-svc__grid{display:grid;grid-template-columns:1fr 1fr;gap:10px 14px}' +
    '.sc-svc__f{display:flex;flex-direction:column;gap:4px;min-width:0}' +
    '.sc-svc__f--w{grid-column:1/-1}' +
    '.sc-svc__l{font-size:14px;font-weight:bold}' +
    '.sc-svc__l b{color:#d33}' +
    '.sc-svc input,.sc-svc select,.sc-svc textarea{width:100%!important;max-width:100%;box-sizing:border-box;border:1px solid #c5d3e6;border-radius:8px;padding:8px 10px;font-size:15px;font-family:inherit;background:#fff;color:#1c2430}' +
    '.sc-svc input,.sc-svc select{height:40px}' +
    '.sc-svc textarea{min-height:76px;resize:vertical}' +
    '.sc-svc .sc-svc__bad{border-color:#d33;background:#fff6f6}' +
    '.sc-svc__hp{position:absolute!important;left:-9999px!important;width:1px;height:1px;overflow:hidden}' +
    '.sc-svc__agree{font-size:13px;color:#5b6675;margin:14px 0 0}' +
    '.sc-svc__btn{display:inline-block;margin:14px 10px 0 0;padding:11px 26px;border:0;border-radius:8px;background:#1f6fd1;color:#fff;font-size:16px;font-weight:bold;cursor:pointer}' +
    '.sc-svc__btn:hover{background:#185bb0}' +
    '.sc-svc__btn[disabled]{opacity:.6;cursor:default}' +
    '.sc-svc__btn--o{background:#fff;color:#1f6fd1;border:1px solid #1f6fd1}' +
    '.sc-svc__btn--o:hover{background:#eaf2fd}' +
    '.sc-svc__err{color:#c22;font-size:14px;margin:10px 0 0}' +
    '.sc-svc__ok{background:#fff;border-left:4px solid #2e9e4f;border-radius:10px;padding:14px 16px}' +
    '.sc-svc__num{font-size:24px;font-weight:bold;margin:2px 0 8px}' +
    '.sc-svc__ok ol{margin:8px 0 0 18px;padding:0}' +
    '.sc-svc__ok li{margin:0 0 6px}' +
    '@media (max-width:600px){.sc-svc{padding:14px}.sc-svc__grid{grid-template-columns:1fr}.sc-svc__btn{width:100%;margin-right:0}}' +
    '#sc-svc-print{display:none}' +
    '@media print{body.sc-svc-printing>*{display:none!important}body.sc-svc-printing>#sc-svc-print{display:block!important}' +
    '#sc-svc-print{font:13px/1.4 Arial,sans-serif;color:#000}#sc-svc-print h1{font-size:18px;margin:0 0 4px}' +
    '#sc-svc-print table{width:100%;border-collapse:collapse;margin:10px 0}#sc-svc-print td{border:1px solid #999;padding:5px 7px;vertical-align:top}' +
    '#sc-svc-print td:first-child{width:32%;font-weight:bold}#sc-svc-print .s{margin-top:28px;display:flex;justify-content:space-between}}';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function fieldHtml(f) {
    var id = 'sc-svc-' + f[0], type = f[2], req = f[3] ? ' required' : '';
    var lbl = '<label class="sc-svc__l" for="' + id + '">' + esc(f[1]) + (f[3] ? ' <b>*</b>' : '') + '</label>';
    var ph = f[4] ? ' placeholder="' + esc(f[4]) + '"' : '';
    var ctl;
    if (type === 'a') ctl = '<textarea id="' + id + '" name="' + f[0] + '"' + ph + req + ' maxlength="2000"></textarea>';
    else if (type.indexOf('s:') === 0) {
      ctl = '<select id="' + id + '" name="' + f[0] + '"' + req + '><option value="">— оберіть —</option>' +
        type.slice(2).split('|').map(function (o) { return '<option>' + esc(o) + '</option>'; }).join('') + '</select>';
    } else {
      ctl = '<input id="' + id + '" name="' + f[0] + '" type="' + (type === 't' ? 'text' : type) + '"' + ph + req +
        ' maxlength="200"' + (type === 'tel' ? ' inputmode="tel" autocomplete="tel"' : type === 'email' ? ' autocomplete="email"' : f[0] === 'name' ? ' autocomplete="name"' : '') + '>';
    }
    return '<div class="sc-svc__f' + (type === 'a' ? ' sc-svc__f--w' : '') + '">' + lbl + ctl + '</div>';
  }

  function formHtml() {
    return '<div class="sc-svc__t">Заявка до сервісного центру</div>' +
      '<div class="sc-svc__sub">Поля з <b style="color:#d33">*</b> обов’язкові. Після відправки ви отримаєте номер заявки.</div>' +
      '<form novalidate>' +
      GROUPS.map(function (g) {
        return '<div class="sc-svc__g">' + esc(g[0]) + '</div><div class="sc-svc__grid">' + g[1].map(fieldHtml).join('') + '</div>';
      }).join('') +
      '<div class="sc-svc__hp" aria-hidden="true"><input name="website" tabindex="-1" autocomplete="off"></div>' +
      '<div class="sc-svc__agree">Надсилаючи заявку, ви погоджуєтесь з умовами сервісного обслуговування на цій сторінці.</div>' +
      '<button class="sc-svc__btn" type="submit">Відправити заявку</button>' +
      '<div class="sc-svc__err" hidden></div>' +
      '</form>';
  }

  function allFields() {
    var out = [];
    GROUPS.forEach(function (g) { g[1].forEach(function (f) { out.push(f); }); });
    return out;
  }

  function collect(form) {
    var d = {};
    allFields().forEach(function (f) { d[f[0]] = String(form.elements[f[0]].value || '').trim(); });
    d.how = 'Новою Поштою';                           // інших способів немає
    return d;
  }

  function check(form, d) {
    var bad = [];
    allFields().forEach(function (f) {
      var el = form.elements[f[0]], v = d[f[0]], ok = true;
      if (f[3] && !v) ok = false;
      if (ok && f[0] === 'phone') ok = v.replace(/\D/g, '').length >= 10;
      if (ok && f[0] === 'email' && v) ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
      if (ok && f[0] === 'problem') ok = v.length >= 5;
      el.classList.toggle('sc-svc__bad', !ok);
      if (!ok) bad.push(el);
    });
    return bad;
  }

  function printReq(num, date, d) {
    var p = document.getElementById('sc-svc-print');
    if (!p) { p = document.createElement('div'); p.id = 'sc-svc-print'; document.body.appendChild(p); }
    p.innerHTML = '<h1>Заявка до сервісного центру № ' + esc(num) + '</h1>' +
      '<div>Від ' + esc(date) + ' · магазин SafeCity (safecity.in.ua)</div>' +
      '<table>' + allFields().map(function (f) {
        return '<tr><td>' + esc(f[1]) + '</td><td>' + (esc(d[f[0]]) || '—').replace(/\n/g, '<br>') + '</td></tr>';
      }).join('') + '</table>' +
      '<div>Відправка: ' + esc(SVC_NP) + '.</div>' +
      '<div class="s"><span>Дата: ____________</span><span>Підпис замовника: ____________________</span></div>';
    document.body.classList.add('sc-svc-printing');
    var done = function () { document.body.classList.remove('sc-svc-printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
    setTimeout(done, 1500);                          // Safari не завжди надсилає afterprint
  }

  function showOk(box, num, d) {
    var date = new Date().toLocaleDateString('uk-UA');
    box.innerHTML = '<div class="sc-svc__t">Заявку прийнято</div>' +
      '<div class="sc-svc__ok"><div>Номер заявки</div><div class="sc-svc__num"></div>' +
      '<div>Менеджер SafeCity зв’яжеться з вами протягом робочого дня (Пн–Пт) і підтвердить заявку.</div>' +
      '<ol>' +
      '<li>Роздрукуйте заявку й покладіть у коробку разом із пристроєм. Немає принтера — напишіть номер заявки на коробці.</li>' +
      '<li>Перевірте комплектацію та надійно запакуйте пристрій.</li>' +
      '<li>Після підтвердження менеджера відправте пристрій. ' + esc(SVC_NP) + '. В описі відправлення вкажіть «SafeCity, заявка <span class="sc-svc__n2"></span>».</li>' +
      '</ol></div>' +
      '<button class="sc-svc__btn" type="button" data-a="print">Роздрукувати заявку</button>' +
      '<button class="sc-svc__btn sc-svc__btn--o" type="button" data-a="new">Нова заявка</button>';
    box.querySelector('.sc-svc__num').textContent = num;
    var n2 = box.querySelector('.sc-svc__n2'); if (n2) n2.textContent = num;
    box.querySelector('[data-a="print"]').addEventListener('click', scSafe(34, function () { printReq(num, date, d); }));
    box.querySelector('[data-a="new"]').addEventListener('click', scSafe(34, function () { build(box); }));
    try { box.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
  }

  function build(box) {
    var url = box.getAttribute('data-url') || '';
    box.className = 'sc-svc';
    box.innerHTML = formHtml();
    var form = box.querySelector('form'), btn = form.querySelector('button'), err = form.querySelector('.sc-svc__err');
    var say = function (t) { err.textContent = t; err.hidden = !t; };

    form.addEventListener('input', function (e) {
      if (e.target.classList) e.target.classList.remove('sc-svc__bad');
    });

    form.addEventListener('submit', scSafe(34, function (e) {
      e.preventDefault();
      say('');
      var d = collect(form), bad = check(form, d);
      if (bad.length) {
        say('Заповніть, будь ласка, виділені поля.');
        try { bad[0].focus(); } catch (x) {}
        return;
      }
      btn.disabled = true; btn.textContent = 'Надсилаємо…';
      var body = JSON.stringify({ form: d, website: form.elements.website.value, page: location.origin + location.pathname, build: SC_BUILD });
      // text/plain — без CORS-preflight; Apps Script відповідає JSON {ok, num} або {ok:false, error}
      fetch(url, { method: 'POST', body: body, headers: { 'Content-Type': 'text/plain;charset=UTF-8' } })
        .then(function (r) { return r.json(); })
        .then(function (r) {
          if (r && r.ok && r.num) { showOk(box, r.num, d); return; }
          throw new Error((r && r.error) || 'немає номера заявки');
        })
        .catch(function (x) {
          btn.disabled = false; btn.textContent = 'Відправити заявку';
          say('Не вдалося відправити заявку. Спробуйте ще раз або напишіть нам у Viber / Telegram: +' + SC_PHONE + '.');
          scHealth('блок 34: відправка заявки', x);
        });
    }));
  }

  function init() {
    var boxes = document.querySelectorAll('[data-sc-service-form]');
    if (!boxes.length) return;
    [].forEach.call(boxes, function (b) {
      if (b.getAttribute('data-sc-ready') || !URL_OK.test(b.getAttribute('data-url') || '')) return;
      b.setAttribute('data-sc-ready', '1');
      scStyle('sc-svc-style', CSS);
      scSafe(34, build)(b);
    });
  }

  scReady(scSafe(34, init));
});


/* =====================================================================
 * 35. Картка товару → «Або напишіть нам: Telegram · Viber» — компактний рядок під «Купити» (06.11.2026)
 *     ВИМКНЕНО 26.11.2026 (SC_MSG_ROW = false) — див. нижче.
 *     Telegram — клієнтський бот (start=buy_<артикул>): картка товару з ціною й наявністю,
 *       замовлення або запитання; менеджеру — сповіщення, відповідь через Reply.
 *     Viber — чат із номером SC_PHONE з готовим текстом (назва, артикул, посилання).
 *     Клік → подія sc_messenger_click у dataLayer (GA4 через GTM) + gtag / Meta / TikTok «Contact».
 *     Лише для товарів у наявності (для відсутніх — блок 16).
 * ===================================================================== */
scModule(35, function () {
  'use strict';

  var CSS =
    // компактний рядок під «Купити»: другорядна дія, не конкурує з кнопкою покупки
    '#sc-msg{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;margin:12px 0 0;font-size:14px;line-height:1.3}' +
    '#sc-msg .scm-t{color:#5f6b78;font-size:14px;margin:0}' +
    '#sc-msg .scm-b{display:flex;gap:8px}' +
    '#sc-msg .scm-b a{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 14px 0 10px;border:1px solid #dbe2ea;border-radius:17px;' +
      'background:#fff;color:#1d2733;text-decoration:none;font-weight:500;font-size:14px;white-space:nowrap;transition:border-color .15s,background .15s}' +
    '#sc-msg .scm-b a:hover{border-color:#b9c6d4;background:#f6f9fc}' +
    '#sc-msg svg{flex:0 0 18px;width:18px;height:18px}';
  var ICON = {
    tg: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#2AABEE"/>' +
      '<path d="M5.4 11.7l11.2-4.3c.5-.2 1 .1.8.9l-1.9 9c-.1.6-.5.8-1 .5l-2.9-2.1-1.4 1.3c-.2.2-.3.3-.6.3l.2-3 5.4-4.9c.2-.2 0-.3-.3-.1l-6.7 4.2-2.9-.9c-.6-.2-.6-.6.1-.9z" fill="#fff"/></svg>',
    viber: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#7360F2"/>' +
      '<path d="M9.3 6.6c-.3-.3-.8-.3-1.1 0l-.9.9c-.7.7-.8 1.9-.2 3.1 1.3 2.6 3.4 4.8 6.1 6.1 1.2.6 2.4.5 3.1-.2l.9-.9c.3-.3.3-.8 0-1.1l-1.7-1.5c-.3-.3-.8-.3-1.1 0l-.8.8c-1.4-.6-2.6-1.8-3.2-3.2l.8-.8c.3-.3.3-.8 0-1.1L9.3 6.6z" fill="#fff"/>' +
      '<path d="M13 6.3a4.8 4.8 0 0 1 4.7 4.7M13 8.3a2.8 2.8 0 0 1 2.7 2.7" fill="none" stroke="#fff" stroke-width="1.2" stroke-linecap="round"/></svg>'
  };

  function track(m, name, art) {
    try { (window.dataLayer = window.dataLayer || []).push({ event: 'sc_messenger_click', messenger: m, item_id: art, item_name: name }); } catch (x) {}
    try { if (typeof window.gtag === 'function') window.gtag('event', 'sc_messenger_click', { messenger: m, item_id: art }); } catch (x) {}
    try { if (typeof window.fbq === 'function') window.fbq('track', 'Contact', { content_ids: [art], content_type: 'product' }); } catch (x) {}
    try { if (window.ttq && typeof window.ttq.track === 'function') window.ttq.track('Contact', { contents: [{ content_id: art, content_type: 'product' }] }); } catch (x) {}
  }

  // ВИМКНЕНО 26.11.2026 (рішення власника): за 07–26.11 — 10 кліків від 7 людей на ~8 000 переглядів карток, а рядок
  // перевантажував картку під «Купити». Повернути: SC_MSG_ROW = true. Telegram і Viber лишилися в блоці 54 (оптові товари).
  var SC_MSG_ROW = false;

  function init() {
    if (!SC_MSG_ROW) return;
    if (document.getElementById('sc-msg')) return;
    var anchor = scAnchor();
    if (!anchor || !document.querySelector(SC_AVAIL_SEL)) return;
    var name = scH1().replace(/\s+/g, ' ').trim();
    var art = scArt().replace(/[^\w-]/g, '').slice(0, 50);
    if (!name || !art) return;
    var url = location.origin + location.pathname;
    var msg = 'Добрий день! Хочу замовити: ' + name + ' (арт. ' + art + ')\n' + url;

    scStyle('sc-msg-style', CSS);
    var box = document.createElement('div');
    box.id = 'sc-msg';
    box.innerHTML = '<div class="scm-t">Або напишіть нам:</div><div class="scm-b">' +
      (SC_CLIENT_BOT ? '<a data-m="telegram" target="_blank" rel="noopener">' + ICON.tg + 'Telegram</a>' : '') +
      '<a data-m="viber">' + ICON.viber + 'Viber</a></div>';
    if (SC_CLIENT_BOT) box.querySelector('[data-m="telegram"]').href = 'https://t.me/' + SC_CLIENT_BOT + '?start=buy_' + art;
    box.querySelector('[data-m="viber"]').href = 'viber://chat?number=%2B' + SC_PHONE + '&draft=' + encodeURIComponent(msg);
    [].forEach.call(box.querySelectorAll('a'), function (a) {
      a.addEventListener('click', function () { track(a.getAttribute('data-m'), name, art); });
    });

    // одразу під блоком «Купити» (не над ним: плашка відправки, блок 1, стоїть перед цим блоком), перед плашкою довіри (блок 15)
    anchor.parentNode.insertBefore(box, anchor.nextSibling);
    // плашка довіри могла підтягнутися до кнопок від'ємним відступом — тепер цей відступ у нас
    var trust = document.getElementById('sc-trust');
    if (trust && trust.previousElementSibling === box && trust.style.marginTop) {
      box.style.marginTop = trust.style.marginTop; trust.style.marginTop = '';
    } else {
      var mb = parseFloat(getComputedStyle(anchor).marginBottom) || 0;
      if (mb > 16) box.style.marginTop = (12 - mb) + 'px';
    }
  }

  scInit(35, init);
});


/* =====================================================================
 * 36. Картка товару → характеристики: числові поля фільтрів не дублюють текстові (09.11.2026)
 *     Для повзунків фільтрів у шаблонах є окремі числові параметри «Довжина, м», «Енергоємність, Вт·год»,
 *     «Потужність, Вт», «Роздільна здатність, Мп»… Хорошоп показує їх у картці поруч із текстовими
 *     («Довжина кабелю 40 м» + «Довжина, м 40.0»). Якщо те саме число вже є в іншому рядку — числовий
 *     рядок ховаємо; якщо немає — лише прибираємо «.0» (40.0 → 40). У DOM рядки лишаються (scFeatures читає їх).
 * ===================================================================== */
scModule(36, function () {
  'use strict';

  var NUM_LABEL = /^(.+),\s*(м|мм|см|вт·год|вт\*год|вт|квт|а·год|а|мп|u|кг)$/i;
  // як ця ж величина може бути записана в текстовій характеристиці: [одиниця, множник до одиниці поля]
  var M = [['м(?![а-яіїєa-z])|m(?![a-z])|метр', 1], ['мм|mm', 0.001], ['см|cm', 0.01], ['км|km', 1000]];
  var WH = [['вт·год|вт\\*год|вт ?год|wh', 1], ['квт·год|квт\\*год|квт ?год|kwh', 1000]];
  var W = [['вт(?![·*\\s]?год)|w(?!h)', 1], ['квт(?![·*\\s]?год)|kw(?!h)', 1000]];
  var UNIT = {
    'м': M, 'мм': [['мм|mm', 1], ['см|cm', 10], ['м(?![а-яіїєa-z])|m(?![a-z])', 1000]], 'см': [['см|cm', 1], ['мм|mm', 0.1]],
    'вт·год': WH, 'вт*год': WH, 'вт': W, 'квт': [['квт(?![·*\\s]?год)|kw(?!h)', 1], ['вт(?![·*\\s]?год)|w(?!h)', 0.001]],
    'а·год': [['а·год|а\\*год|аг|ah', 1], ['ма·год|мaг|mah', 0.001]], 'а': [['а(?![·*\\s]?год|г|[а-яіїєa-z])|a(?![a-z])', 1], ['ма(?![·*\\s]?год|г|[а-яіїєa-z])|ma(?![a-z])', 0.001]], 'мп': [['мп|mp|мпікс', 1]], 'u': [['u', 1]], 'кг': [['кг|kg', 1], ['г(?![а-яіїєa-z])|g(?![a-z])', 0.001]]
  };

  function cells(r) {
    var c = r.querySelectorAll('th,td');
    return c.length === 2 ? c : null;
  }
  // значення в одиницях поля для всіх чисел із відповідною одиницею
  function nums(t, list) {
    var out = [];
    list.forEach(function (u) {
      var re = new RegExp('(\\d+(?:[.,]\\d+)?)\\s?(?:' + u[0] + ')', 'gi'), m;
      while ((m = re.exec(t))) out.push(parseFloat(m[1].replace(',', '.')) * u[1]);
    });
    return out;
  }
  // збіг з точністю до округлення поля (22.5 Вт у тексті → 23 у полі)
  function same(x, v) { return Math.abs(x - v) < 0.01 || Math.round(x) === v; }

  // «Застосування» з фіду постачальника: прибрати значення, що звужують або плутають призначення.
  // Ключ — «Тип пристрою» у нижньому регістрі; '*' — для всіх; true — сховати рядок повністю.
  var APPLY_FIX = {
    'кабель hdmi': true,                 // «Для проєкторів» — кабель не лише для проєкторів
    'poe-комутатор': true,               // «Для серверів» — PoE-комутатори для камер
    'комутатор': true,
    'блок безперебійного живлення': ['Для сигналізації'], // ДБЖ 12/24 В — і для камер/домофонів
    '*': ['Для риболовлі', 'Для ДПС']
  };
  var APPLY_RENAME = { 'Джерела безперебійного живлення': 'Для ДБЖ', 'Інвертори': 'Для інверторів' };

  function fixApply(rows) {
    var type = '', row = null;
    [].forEach.call(rows, function (r) {
      var c = cells(r);
      if (!c) return;
      var h = c[0].textContent.replace(/\s+/g, ' ').trim().toLowerCase();
      if (h === 'тип пристрою') type = c[1].textContent.replace(/\s+/g, ' ').trim().toLowerCase();
      else if (h === 'застосування') row = r;
    });
    if (!row || row.getAttribute('data-sc-apply')) return;
    row.setAttribute('data-sc-apply', '1');
    var rule = APPLY_FIX[type];
    if (rule === true) { row.style.display = 'none'; return; }
    var drop = (rule || []).concat(APPLY_FIX['*']);
    var cell = cells(row)[1];
    var vals = cell.textContent.replace(/\s+/g, ' ').trim().split(/\s*[,;]\s*/);
    var out = vals.filter(function (v) { return v && drop.indexOf(v) < 0; })
      .map(function (v) { return APPLY_RENAME[v] || v; });
    if (!out.length) row.style.display = 'none';
    else if (out.join(', ') !== vals.join(', ')) cell.textContent = out.join(', ');
  }

  function init() {
    var rows = document.querySelectorAll('.product-features__row');
    if (!rows.length) return;
    fixApply(rows);
    [].forEach.call(rows, function (r) {
      if (r.getAttribute('data-sc-num')) return;
      var c = cells(r);
      if (!c) return;
      var m = c[0].textContent.replace(/\s+/g, ' ').trim().match(NUM_LABEL);
      if (!m) return;
      r.setAttribute('data-sc-num', '1');
      var raw = c[1].textContent.replace(/\s+/g, ' ').trim();
      if (!/^\d+(?:[.,]\d+)?$/.test(raw)) return;
      var v = parseFloat(raw.replace(',', '.')), unit = UNIT[m[2].toLowerCase()];
      var dup = unit && [].some.call(rows, function (o) {
        if (o === r) return false;
        var oc = cells(o);
        if (!oc || NUM_LABEL.test(oc[0].textContent.replace(/\s+/g, ' ').trim())) return false;
        return nums(oc[1].textContent, unit).some(function (x) { return same(x, v); });
      });
      if (dup) r.style.display = 'none';
      else c[1].textContent = String(Math.round(v * 100) / 100);
    });
  }

  scInit(36, init);
});


/* =====================================================================
 * 37. Розумний пошук (10.11.2026)
 *     Вбудований пошук Хорошопу шукає лише за початком слова: не розуміє «павербанк», «4мп», «100аг»,
 *     код моделі без дефісів, опечатки, розкладку, російські слова. Тут — власний пошук по індексу
 *     search/index.json (усі товари з Facebook-фіду Хорошопу + ключові характеристики постачальника;
 *     збирається щоночі GitHub Action search-index, tools/build_search_index.py).
 *     • Підказки під полем пошуку (замість підказок Хорошопу) — індекс вантажиться лише при фокусі на полі.
 *     • Сторінка /katalog/search/?q=… — наші результати замість списку Хорошопу; якщо в нас нічого
 *       не знайшлось — лишаємо результати Хорошопу (запасний варіант).
 *     • GA4: sc_search (search_term, results, place) — видно запити без результатів.
 *     Увімкнення: SC_SEARCH_ON; для перевірки ?sc_search=1 / ?sc_search=0 (запам'ятовується в браузері).
 *     10.11.2026 (після порівняння з чужим віджетом search.33-2.store — не ставимо: конфліктує з цим блоком,
 *     шле запити й GA-id відвідувачів на свій сервер, зроблений під інший магазин; корисне перенесли сюди):
 *     • опечатки — через словник індексу й ключі синонімів («камрера» → відеокамера), а не по кожному товару;
 *     • число в запиті не шукається всередині іншого числа («ups 1000» ≠ артикул 41-00040, «450» ≠ «4500»);
 *     • без точного збігу — лише товари з найбільшою кількістю збіглих слів («сонячна панель 450»);
 *     • у підказках — категорії й бренди знайденого (ведуть на сторінку результатів з фільтром &k= / &b=);
 *     • порожнє поле — «Ви шукали» (6 останніх запитів, localStorage sc37-hist, кнопка «Очистити»);
 *     • сторінка результатів — фільтри «Категорія» і «Бренд» (у посиланні), GA4: sc_search_facet.
 *     • з реальних запитів (GA4 sc_search + Search Console): англійські слова (battery, inverter…), русизми,
 *       слова через дефіс; «Показано для: камера» при виправленні; фільтри за характеристиками
 *       (Мп, канали, порти, Ah / mAh, Вт, PoE, Wi-Fi, вулична…, &a=); голосовий пошук (мікрофон у полі);
 *       GA4: sc_search_zero / sc_search_partial / sc_search_fixed / sc_search_voice — для тижневого звіту.
 *     • «від N» за характеристиками (поле q індексу), доводчики за вагою дверей (поле r);
 *       наявність «наживо» з карток каталогу й товару (localStorage sc37-live, 12 год) — фід оновлюється раз на добу.
 *     • 12.11.2026: показані товари перевіряються по сторінці товару (scProduct) — наявність і ціна; якщо інші,
 *       список перемальовується (раніше після оновлення з фіду постачальника в пошуку були стара ціна / «немає»).
 * ===================================================================== */
var SC_SEARCH_ON = true;    // true — для всіх відвідувачів
var SC_SEARCH_INDEX = 'https://valnuz-ops.github.io/safecity-scripts/search/index.json';
var SC_SEARCH_STOCK = 'https://valnuz-ops.github.io/safecity-scripts/search/stock.json';   // наявність, щогодини

scModule(37, function () {
  'use strict';
  var flag = location.search.match(/[?&]sc_search=([01])/);
  try { if (flag) localStorage.setItem('sc_search', flag[1]); } catch (e) {}
  var local = (function () { try { return localStorage.getItem('sc_search'); } catch (e) { return null; } })();
  if (!(local === '1' || (SC_SEARCH_ON && local !== '0'))) return;
  try { new RegExp('(?<![a-z])a'); } catch (e) { return; }   // старі браузери (iOS < 16.4) — лишаємо пошук Хорошопу

  /* ---------- ядро пошуку ---------- */
  var W = '0-9a-zа-яіїєґ', B = '(?<![' + W + '])', E = '(?![' + W + '])', N = '(\\d+(?:[.,]\\d+)?)\\s?';
  function R(src) { return new RegExp(src.replace(/\\b</g, B).replace(/\\b>/g, E), 'g'); }
  var PHRASES = [
    [R('\\b<(?:power ?bank|павер ?банк|повер ?банк|пауер ?банк)\\S*'), 'повербанк'],
    [R('\\b<(?:wi[\\s-]?fi|вай[\\s-]?фай|вифи|віфі)\\b>'), 'wifi'],
    [R('\\b<(?:ip|іп)[\\s-]?камер'), 'ip камер'],
    [R(N + '(?:мп|mp|мегапікс\\S*|мегапикс\\S*|mpx)\\b>'), '$1mp'],
    [R(N + '(?:ah|аг|а·год|а\\*год|ач|а·ч|а\\*ч|а год|ампер ?год\\S*)\\b>'), '$1ah'],
    [R(N + '(?:mah|маг|ма·год|мач|ма·ч|ма год)\\b>'), '$1mah'],
    [R(N + '(?:kwh|квт·год|квт\\*год|квт год|квтг|квтч)\\b>'), '$1kwh'],
    [R(N + '(?:wh|вт·год|вт\\*год|вт год|втг|втч)\\b>'), '$1wh'],
    [R(N + '(?:kva|ква)\\b>'), '$1kva'],
    [R(N + '(?:va|ва)\\b>'), '$1va'],
    [R(N + '(?:kw|квт|кв)\\b>'), '$1kw'],
    [R(N + '(?:w|вт|vt|ват\\S*)\\b>'), '$1w'],
    [R(N + '(?:v|в|вольт\\S*)\\b>'), '$1v'],
    [R(N + '(?:a|а|ампер\\S*)\\b>'), '$1a'],
    [R(N + '(?:mm|мм)\\b>'), '$1мм'],
    [R(N + '(?:cm|см)\\b>'), '$1см'],
    [R(N + '(?:kg|кг|кілограм\\S*|килограм\\S*)\\b>'), '$1kg'],
    [R(N + '(?:m|м|метр\\S*)\\b>'), '$1м'],
    [R('(\\d+)\\s?-?\\s?(?:х\\s?)?(?:канал\\S*|кан|ch|channel\\S*)\\b>'), '$1канал'],
    [R('(\\d+)\\s?-?\\s?(?:порт\\S*|port\\S*)\\b>'), '$1порт'],
    [R('(\\d+)\\s?(?:tb|тб)\\b>'), '$1tb'], [R('(\\d+)\\s?(?:gb|гб)\\b>'), '$1gb']
  ];
  // слово запиту → додаткові варіанти (будь-який може збігтися)
  var SYN = {
    'slpowerbank': ['type-c', 'повербанк'],   // 01.12.2026: лише із запитів про Starlink (QUERY_FIX нижче)
    'камера': ['відеокамера', 'камера'], 'камеры': ['відеокамера', 'камера'], 'камери': ['відеокамера', 'камера'], 'камеру': ['відеокамера', 'камера'], 'видеокамера': ['відеокамера'],
    'реєстратор': ['відеореєстратор', 'реєстратор'], 'регистратор': ['відеореєстратор', 'реєстратор'], 'регістратор': ['відеореєстратор', 'реєстратор'], 'видеорегистратор': ['відеореєстратор'], 'відеорегістратор': ['відеореєстратор'], 'nvr': ['відеореєстратор', 'nvr'], 'dvr': ['відеореєстратор', 'dvr'], 'xvr': ['гібридний', 'xvr'],
    'домофон': ['відеодомофон', 'домофон', 'аудіодомофон'], 'видеодомофон': ['відеодомофон'], 'панель': ['відеопанель', 'панель'], 'вызывная': ['відеопанель'], 'викликна': ['відеопанель'], 'дзвінок': ['відеодзвінок', 'дзвінок'], 'звонок': ['відеодзвінок', 'дзвінок'],
    'акб': ['акумулятор', 'акб'], 'аккумулятор': ['акумулятор'], 'батарея': ['акумулятор', 'батарея'],
    'ибп': ['дбж', 'ups', 'безперебійного'], 'ббж': ['дбж', 'ups', 'безперебійного'], 'упс': ['дбж', 'ups'], 'ups': ['дбж', 'ups'], 'бесперебойник': ['дбж', 'безперебійного'], 'безперебійник': ['дбж', 'безперебійного'],
    'инвертор': ['інвертор'], 'зарядная': ['зарядна'], 'станция': ['станція'], 'генератор': ['генератор'],
    'сигнализация': ['сигналізація', 'ajax'], 'сигналізація': ['сигналізація', 'ajax'], 'датчик': ['датчик', 'сповіщувач'], 'извещатель': ['сповіщувач', 'датчик'], 'сповіщувач': ['сповіщувач', 'датчик'], 'хаб': ['hub', 'хаб'], 'сирена': ['сирена', 'homesiren', 'streetsiren'],
    'коммутатор': ['комутатор'], 'свитч': ['комутатор'], 'світч': ['комутатор'], 'switch': ['комутатор', 'switch'], 'роутер': ['маршрутизатор', 'роутер'], 'маршрутизатор': ['маршрутизатор'],
    'витая': ['вита'], 'витуха': ['вита'], 'патчкорд': ['патч-корд'], 'патч': ['патч-корд'], 'питания': ['живлення'], 'бп': ['блок живлення'],
    'жесткий': ['жорсткий', 'hdd'], 'диск': ['диск', 'hdd'], 'hdd': ['жорсткий', 'hdd'], 'флешка': ['microsd', 'карта'],
    'наружная': ['вуличне', 'вулична'], 'уличная': ['вуличне', 'вулична'], 'вулична': ['вуличне', 'вулична'], 'внутренняя': ['внутрішнє', 'внутрішня'], 'внутрішня': ['внутрішнє', 'внутрішня'], 'купольная': ['купольна'], 'цилиндрическая': ['циліндрична'], 'поворотная': ['поворотна', 'ptz'],
    'солнечная': ['сонячна'], 'старлинк': ['starlink'], 'старлінк': ['starlink'],
    'хиквижн': ['hikvision'], 'хіквіжн': ['hikvision'], 'хиквижен': ['hikvision'], 'дахуа': ['dahua'], 'твт': ['tvt'], 'имоу': ['imou'], 'імоу': ['imou'], 'эзвиз': ['ezviz'], 'езвіз': ['ezviz'], 'аякс': ['ajax'],
    'экофлоу': ['ecoflow'], 'екофлоу': ['ecoflow'], 'джекери': ['jackery'], 'джекері': ['jackery'], 'деє': ['deye'], 'дее': ['deye'], 'крафт': ['kraft'], 'тринікс': ['trinix'], 'триникс': ['trinix'], 'слинекс': ['slinex'], 'слінекс': ['slinex'], 'укітел': ['oukitel'], 'оукитель': ['oukitel'], 'оупес': ['oupes'], 'чоетек': ['choetech'], 'хуавей': ['huawei'], 'тплинк': ['tp-link'], 'кади': ['cudy'], 'кюді': ['cudy'], 'мікротік': ['mikrotik'], 'микротик': ['mikrotik'],
    // 16.11.2026, з пошуку на сайті
    'волтсмайл': ['voltsmile'], 'вольтсмайл': ['voltsmile'], 'литайм': ['litime'], 'літайм': ['litime'], 'марстек': ['marstek'], 'батлінк': ['battlink'], 'батлинк': ['battlink']
  };
  // розмовні назви, русизми, транслітерація (10.11.2026, після «свіч» від власника)
  var SYN2 = {
    'свич': ['комутатор'], 'свіч': ['комутатор'], 'свитчер': ['комутатор'], 'світчер': ['комутатор'], 'коммутатор': ['комутатор'], 'хаб-комутатор': ['комутатор'],
    'раутер': ['маршрутизатор'], 'рутер': ['маршрутизатор'], 'роутор': ['маршрутизатор'], 'router': ['маршрутизатор'], 'меш': ['mesh'], 'мэш': ['mesh'], 'доступа': ['доступу'], 'точка': ['точка'],
    'бесперебойник': ['дбж', 'безперебійного'], 'безперебойник': ['дбж', 'безперебійного'], 'бесперебійник': ['дбж', 'безперебійного'], 'дбж': ['дбж', 'безперебійного'], 'юпс': ['дбж', 'ups'],
    'аккум': ['акумулятор'], 'акум': ['акумулятор'], 'батарея': ['акумулятор', 'батарея'], 'литий': ['lifepo4', 'li-ion'], 'літій': ['lifepo4', 'li-ion'], 'лифепо': ['lifepo4'], 'гелевый': ['gel'], 'гелевий': ['gel'],
    'видеонаблюдение': ['відеокамера', 'відеоспостереження'], 'видеонаблюдения': ['відеокамера', 'відеоспостереження'], 'відеонагляд': ['відеокамера', 'відеоспостереження'], 'відеоспостереження': ['відеокамера', 'відеоспостереження'], 'наблюдения': ['відеокамера'], 'камеры': ['відеокамера', 'камера'],
    'рег': ['відеореєстратор'], 'нвр': ['відеореєстратор', 'nvr'], 'двр': ['відеореєстратор', 'dvr'], 'хвр': ['гібридний', 'xvr'], 'регистратора': ['відеореєстратор'],
    'видеозвонок': ['відеодзвінок'], 'відеодзвінок': ['відеодзвінок'], 'звонок': ['відеодзвінок', 'дзвінок'], 'вызывная': ['відеопанель'], 'вызова': ['відеопанель', 'виклику'], 'вызывашка': ['відеопанель'], 'викликна': ['відеопанель'], 'виклику': ['відеопанель', 'виклику'],
    'электрозамок': ['електромагнітний', 'електромеханічний', 'електрозащіпка'], 'електрозамок': ['електромагнітний', 'електромеханічний', 'електрозащіпка'], 'магнитный': ['електромагнітний'], 'магнітний': ['електромагнітний'], 'электромагнитный': ['електромагнітний'], 'электромеханический': ['електромеханічний'], 'шпингалет': ['защіпка'],
    'выхода': ['виходу'], 'доводчик': ['доводчик'], 'считыватель': ['зчитувач'], 'рідер': ['зчитувач'], 'ридер': ['зчитувач'], 'reader': ['зчитувач'], 'брелок': ['брелок', 'ключ'], 'таблетка': ['ключ', 'touch'], 'ключи': ['ключ'], 'карточка': ['картка', 'ключ'], 'метка': ['ключ', 'брелок'], 'турникет': ['турнікет'], 'скуд': ['контролер', 'зчитувач'],
    'движения': ['руху'], 'двери': ['відкриття', 'дверей'], 'открытия': ['відкриття'], 'геркон': ['відкриття'], 'дыма': ['диму'], 'дым': ['диму'], 'протечки': ['протікання', 'leaksprotect'], 'потопа': ['протікання', 'leaksprotect'], 'стекла': ['скла', 'glassprotect'], 'разбития': ['розбиття', 'glassprotect'],
    'ревун': ['сирена'], 'централь': ['hub', 'централь'], 'центральная': ['hub', 'централь'], 'охранка': ['сигналізація', 'ajax'], 'охранная': ['охоронна', 'сигналізація'], 'клавиатура': ['клавіатура', 'keypad'], 'кейпад': ['keypad'], 'пожарная': ['пожежна', 'fireprotect'],
    'гибридный': ['гібридний'], 'автономный': ['автономний'], 'сетевой': ['мережевий'], 'солнечные': ['сонячна'], 'солнечная': ['сонячна'], 'сонячні': ['сонячна'], 'батареи': ['панель', 'акумулятор'], 'электростанция': ['зарядна'], 'павер': ['зарядна', 'повербанк'], 'powerstation': ['зарядна'], 'station': ['зарядна'], 'экофлоу': ['ecoflow'],
    'витуха': ['вита'], 'витая': ['вита'], 'интернет': ['вита', 'мережевий'], 'lan': ['вита', 'мережевий'], 'утп': ['utp'], 'фтп': ['ftp'], 'патчкорд': ['патч-корд'], 'патч': ['патч-корд'], 'коннектор': ['конектор', 'rj-45'], 'джек': ['конектор', 'rj-45'], 'rj45': ['rj-45'],
    'питания': ['живлення'], 'бп': ['блок живлення'], 'адаптер': ['адаптер', 'блок живлення'], 'хард': ['жорсткий'], 'винчестер': ['жорсткий'], 'вінчестер': ['жорсткий'], 'жесткий': ['жорсткий'], 'накопитель': ['накопичувач', 'жорсткий'],
    'флешка': ['microsd', 'карта'], 'карта': ['карта', 'microsd'], 'памяти': ["пам'яті"], 'микросд': ['microsd'], 'мікросд': ['microsd'], 'sd': ['microsd'],
    'крепление': ['кронштейн', 'кріплення'], 'кріплення': ['кронштейн', 'кріплення'], 'шкаф': ['шафа'], 'стойка': ['стійка', 'шафа'], 'хдми': ['hdmi'], 'хдмі': ['hdmi'], 'оптика': ['оптичний'], 'оптический': ['оптичний'],
    'поворотна': ['поворотна', 'ptz'], 'птз': ['ptz'], 'шарик': ['купольна'], 'купол': ['купольна'], 'купольная': ['купольна'], 'наружная': ['вуличне', 'вулична'], 'уличная': ['вуличне', 'вулична'], 'зовнішня': ['вуличне', 'вулична'], 'микрофоном': ['мікрофоном'], 'микрофон': ['мікрофон'], 'звуком': ['мікрофоном'],
    'удлинитель': ['подовжувач'], 'пилот': ['подовжувач'], 'автомат': ['автоматичний вимикач'], 'громкоговоритель': ['гучномовець'], 'рупор': ['гучномовець'], 'динамик': ['гучномовець'], 'колонка': ['гучномовець'], 'усилитель': ['підсилювач'],
    'металлоискатель': ['металодетектор'], 'металоискатель': ['металодетектор'], 'огнетушитель': ['вогнегасник'], 'подсветка': ['прожектор'], 'прожектор': ['прожектор'], 'стабилизатор': ['стабілізатор', 'avr'], 'монитор': ['монітор'], 'тестер': ['тестер']
  };
  // назви категорій, як їх пишуть у Google (Search Console safecity), на Rozetka / Prom / Hotline (10.11.2026)
  var SYN3 = {
    'котушка': ['305м', 'бухта', 'котушка'], 'катушка': ['305м', 'бухта', 'котушка'], 'бобіна': ['305м', 'бухта'], 'бухта': ['305м', 'бухта'], 'натяжитель': ['затискач', 'натяжний'], 'натяжной': ['натяжний', 'затискач'], 'гибкий': ['гнучкий'], 'переход': ['перехід'], 'наконечник': ['наконечник', 'клема'], 'инв': ['інвертор'], 'мережевий фільтр': ['подовжувач'], 'фільтр': ['подовжувач', 'фільтр'],
    // резервне живлення
    'бесперебойного': ['безперебійного', 'дбж'], 'бесперебойное': ['безперебійного', 'дбж'], 'безперебійне': ['безперебійного', 'дбж'], 'безперебійного': ['безперебійного', 'дбж'], 'источник': ['дбж', 'джерело'], 'джерело': ['дбж', 'джерело', 'зарядна'],
    'стабилизатор': ['стабілізатор', 'avr', 'реле'], 'стабілізатор': ['стабілізатор', 'avr', 'реле'], 'авр': ['авр'], 'ats': ['авр'], 'атс': ['авр'], 'перемикач': ['перемикач', 'авр'], 'переключатель': ['перемикач', 'авр'], 'резерва': ['резерву', 'авр'],
    'накопитель': ['накопичення', 'накопичувач', 'жорсткий'], 'накопичувач': ['накопичення', 'накопичувач'], 'енергонакопичувач': ['накопичення'], 'енерго': ['накопичення', 'енергії'], 'энергии': ['енергії', 'накопичення'], 'электроэнергии': ['накопичення'], 'електроенергії': ['накопичення'], 'ess': ['накопичення', 'ess'], 'всевоодном': ['все-в-одному'],
    'портативная': ['портативна', 'зарядна'], 'портативне': ['портативна', 'зарядна'], 'портативний': ['портативна', 'зарядна', 'повербанк'], 'генератор': ['генератор'], 'бензогенератор': ['генератор бензиновий'], 'бензиновый': ['бензиновий'], 'дизельный': ['дизельний'], 'инверторный': ['інверторний'],
    'солнечный': ['сонячна', 'сонячних'], 'солнечных': ['сонячних', 'сонячна'], 'сонячних': ['сонячних', 'сонячна'], 'фотоэлектрическая': ['сонячна'], 'контроллер': ['контролер'], 'mppt': ['mppt'], 'оптимизатор': ['оптимізатор'], 'гибридный': ['гібридний'], 'сетевой': ['мережевий'],
    'аккумуляторная': ['акумулятор'], 'акумуляторна': ['акумулятор'], 'agm': ['agm'], 'гель': ['gel'], 'свинцовый': ['agm', 'свинцево-кислотна'], 'литиевый': ['lifepo4', 'li-ion', 'літієвий'], 'літієвий': ['lifepo4', 'li-ion', 'літієвий'], 'ампер': ['ah'],
    'павербанк': ['повербанк'], 'пауербанк': ['повербанк'], 'powerbank': ['повербанк'], 'зарядка': ['зарядний', 'зарядна', 'повербанк'], 'зарядное': ['зарядний'], 'зарядний': ['зарядний'], 'батарея-павербанк': ['повербанк'], 'мобильная': ['повербанк'], 'універсальна': ['повербанк'],
    // відео
    'видеокамера': ['відеокамера'], 'камеры': ['відеокамера', 'камера'], 'відеокамери': ['відеокамера'], 'ipкамера': ['ip-відеокамера'], 'аналоговая': ['hdcvi', 'hdtvi', 'ahd'], 'аналогова': ['hdcvi', 'hdtvi', 'ahd'], 'speeddome': ['ptz'], 'скоростная': ['ptz'], 'цилиндрическая': ['циліндрична'], 'циліндрична': ['циліндрична'], 'турельная': ['турельна', 'купольна'], 'турельна': ['турельна', 'купольна'], 'муляж': ['муляж'],
    'видеорегистратор': ['відеореєстратор'], 'регистраторы': ['відеореєстратор'], 'реєстратори': ['відеореєстратор'], 'нагрудный': ['нагрудний'], 'нательный': ['нагрудний'], 'бодикамера': ['нагрудний'], 'бодікамера': ['нагрудний'],
    'комплект': ['комплект'], 'комплекты': ['комплект'], 'кит': ['комплект', 'kit'], 'набор': ['комплект'], 'набір': ['комплект'], 'монитор': ['монітор'],
    'кронштейны': ['кронштейн'], 'кронштейн': ['кронштейн'], 'кріплення': ['кронштейн', 'кріплення'], 'крепеж': ['кронштейн', 'кріплення'], 'распределительная': ['розподільна'], 'монтажная': ['монтажна', 'розподільна'], 'коробка': ['коробка'], 'бокс': ['коробка', 'бокс'],
    'ик': ['іч'], 'инфракрасный': ['іч'], 'інфрачервоний': ['іч'], 'прожектор': ['прожектор'], 'подсветки': ['прожектор'], 'приемопередатчик': ['передавач', 'приймач'], 'передатчик': ['передавач'], 'удлинитель': ['подовжувач'], 'сплиттер': ['сплітер', 'розгалужувач'], 'сплітер': ['сплітер', 'розгалужувач'], 'разветвитель': ['розгалужувач'], 'конвертер': ['конвертер'], 'преобразователь': ['конвертер', 'перетворювач'],
    // домофонія
    'домофоны': ['відеодомофон', 'домофон'], 'аудиодомофон': ['аудіодомофон'], 'трубка': ['аудіодомофон', 'трубка'], 'вызывные': ['відеопанель'], 'вызывная': ['відеопанель'], 'панель': ['відеопанель', 'панель'], 'консьерж': ['консьєржа'], 'sip': ['sip'],
    // доступ
    'контроль': ['контролер', 'доступу'], 'доступа': ['доступу'], 'скуд': ['контролер', 'зчитувач', 'доступу'], 'считыватели': ['зчитувач'], 'биометрический': ['біометричний'], 'біометричний': ['біометричний'], 'отпечатка': ['відбитків', 'біометричний'], 'відбитка': ['відбитків', 'біометричний'], 'терминал': ['термінал'],
    'ключ': ['ключ', 'ідентифікатор', 'брелок'], 'ключи': ['ключ', 'ідентифікатор'], 'тм': ['touch', 'memory'], 'тач': ['touch'], 'мемори': ['memory'], 'touchmemory': ['touch', 'memory'], 'идентификатор': ['ідентифікатор'], 'карта': ['карта', 'картка', 'microsd'], 'карточки': ['картка', 'карта'], 'mifare': ['mifare'], 'em-marine': ['em-marine'], 'емарин': ['em-marine'],
    'замок': ['замок'], 'замки': ['замок'], 'смартзамок': ['біометричний', 'замок'], 'умный': ['розумний', 'smart'], 'электромеханический': ['електромеханічний'], 'електромеханічний': ['електромеханічний'], 'засов': ['замок'], 'кодовый': ['кодовий'], 'кодова': ['кодова', 'кодовий'], 'клавиатура': ['клавіатура'], 'клавіатура': ['клавіатура'],
    'доводчик': ['доводчик'], 'дотягувач': ['доводчик'], 'дотягувачі': ['доводчик'], 'дотягиватель': ['доводчик'], 'турникет': ['турнікет'], 'трипод': ['трипод'], 'калитка': ['хвіртка'], 'калітка': ['хвіртка', 'турнікет'], 'хвіртка': ['хвіртка', 'турнікет'], 'шлагбаум': ['шлагбаум'], 'металлодетектор': ['металодетектор'], 'металошукач': ['металодетектор'], 'рамка': ['металодетектор', 'рамка'], 'арочный': ['арочний'],
    // сигналізація
    'сигнализации': ['сигналізація', 'сигналізації', 'сигнальний'], 'сигналізації': ['сигналізація', 'сигналізації', 'сигнальний'], 'охранной': ['охоронна', 'охоронної'], 'охоронна': ['охоронна', 'охоронної'], 'охоронної': ['охоронна', 'охоронної', 'сигнальний'], 'охоронної,': ['охоронна'], 'gsm': ['gsm', '2g'], 'беспроводная': ['бездротовий', 'бездротова'], 'бездротова': ['бездротовий', 'бездротова'], 'беспроводной': ['бездротовий'],
    'извещатель': ['сповіщувач', 'датчик'], 'извещатели': ['сповіщувач', 'датчик'], 'сповіщувачі': ['сповіщувач', 'датчик'], 'датчики': ['датчик', 'сповіщувач'], 'пожарный': ['пожежний'], 'пожежний': ['пожежний'], 'дымовой': ['диму'], 'газа': ['газу'], 'утечки': ['витоку', 'протікання'], 'витоку': ['витоку', 'протікання'], 'вибрации': ['вібрації'], 'барьер': ['бар\'єр'], 'бар\'єр': ['бар\'єр'],
    'тревожная': ['тривожна'], 'тревожные': ['тривожна'], 'тривожні': ['тривожна'], 'паника': ['тривожна'], 'оповещатель': ['оповіщувач'], 'оповіщувач': ['оповіщувач', 'сирена'], 'светозвуковой': ['світлозвуковий', 'світлозвукова'], 'світлозвуковий': ['світлозвуковий', 'світлозвукова'], 'табло': ['покажчик', 'табло'], 'выход': ['покажчик', 'виходу'],
    'огнетушитель': ['вогнегасник'], 'вогнегасник': ['вогнегасник'], 'спринклер': ['спринклер'], 'сплінкерна': ['спринклер'], 'спринклерна': ['спринклер'], 'пожаротушение': ['пожежогасіння'], 'шланг': ['шланг'],
    // мережа
    'коммутаторы': ['комутатор'], 'свичи': ['комутатор'], 'світчі': ['комутатор'], 'управляемый': ['керований'], 'неуправляемый': ['некерований'], 'роутеры': ['маршрутизатор'], 'wifi-роутер': ['маршрутизатор'], 'вайфай': ['wi-fi'], 'mesh-система': ['mesh'], 'точка': ['точка'], 'репитер': ['ретранслятор'], 'ретранслятор': ['ретранслятор'], 'усилитель': ['підсилювач', 'ретранслятор'],
    'медиаконвертер': ['медіаконвертер'], 'sfp': ['sfp'], 'оптоволокно': ['оптичний'], 'onu': ['onu', 'оптичний'], 'poe-инжектор': ['poe'], 'инжектор': ['інжектор'], 'удлинитель-poe': ['poe-подовжувач'],
    'кабель': ['кабель'], 'провод': ['кабель'], 'дріт': ['кабель'], 'мережевий': ['мережевий'], 'utp': ['utp'], 'ftp': ['ftp'], 'кат5': ['cat5e', 'cat.5'], 'кат6': ['cat6', 'cat.6'], 'cat5': ['cat5e', 'cat.5'], 'cat6': ['cat6', 'cat.6'], 'сигнальный': ['сигнальний'], 'охранный': ['сигнальний', 'охоронної'], 'огнестойкий': ['вогнестійкий'], 'вогнетривкий': ['вогнестійкий'], 'силовой': ['силовий'], 'коаксиальный': ['коаксіальний'], 'коаксіал': ['коаксіальний'], 'rg59': ['rg-59'],
    'шкаф': ['шафа'], 'шкафы': ['шафа'], 'телекоммуникационный': ['комутаційна'], 'серверный': ['комутаційна', 'шафа'], 'серверна': ['комутаційна', 'шафа'], 'ящик': ['ящик', 'шафа'], 'антивандальный': ['антивандальний'], 'щиток': ['щиток', 'електрощиток'], 'щит': ['щиток', 'шафа'],
    'гофра': ['гнучкий перехід'], 'кабельканал': ['кабель-канал'],
    // електрика, розумний дім, звук
    'автоматы': ['автоматичний вимикач'], 'автоматический': ['автоматичний'], 'выключатель': ['вимикач'], 'двухполюсный': ['2p', 'двополюсний'], 'двополюсний': ['2p', 'двополюсний'], 'однополюсный': ['1p'], 'узо': ['пзв', 'диференційний'], 'диф': ['диференційний'], 'дифавтомат': ['диференційний'],
    'реле': ['реле'], 'напряжения': ['напруги'], 'напруги': ['напруги'], 'розетка': ['розетка'], 'розумна': ['розумна', 'розумний', 'smart'], 'розумний': ['розумний', 'розумна', 'smart'], 'смарт': ['smart', 'розумний'], 'tuya': ['tuya'], 'выключатели': ['вимикач'],
    'громкоговорители': ['гучномовець'], 'гучномовці': ['гучномовець'], 'колонки': ['гучномовець', 'акустична'], 'акустика': ['акустична'], 'микшер': ['мікшер'], 'оповещение': ['оповіщення'], 'мікрофони': ['мікрофон'],
    'старлинк': ['starlink'], 'старлінк': ['starlink'], 'starlink': ['starlink'], 'мини': ['mini'], 'міні': ['mini'], 'тарелка': ['starlink'], 'кейс': ['кейс', 'чохол', 'сумка'], 'чехол': ['чохол', 'кейс'], 'чохол': ['чохол', 'кейс'],
    'жесткие': ['жорсткий'], 'жорсткі': ['жорсткий'], 'терабайт': ['tb'], 'гигабайт': ['gb']
  };
  // з реальних запитів: пошук на сайті (GA4 sc_search) і Google (Search Console), 10.11.2026
  var SYN4 = {
    'battery': ['акумулятор'], 'batteries': ['акумулятор'], 'batteria': ['акумулятор'], 'lithium': ['lifepo4', 'li-ion', 'літієвий'], 'iron': ['lifepo4'], 'lifepo': ['lifepo4'],
    'inverter': ['інвертор'], 'cable': ['кабель'], 'monitor': ['монітор'], 'monitors': ['монітор'], 'мониторы': ['монітор'], 'siren': ['сирена'], 'card': ['карта'], 'micro': ['microsd', 'microsdxc'], 'sdxc': ['microsdxc'], 'microsdxc': ['microsdxc'],
    'lock': ['замок'], 'charger': ['зарядний'], 'bracket': ['кронштейн'], 'camera': ['відеокамера'], 'recorder': ['відеореєстратор'], 'intercom': ['домофон'], 'doorbell': ['відеодзвінок'], 'sensor': ['датчик'], 'detector': ['датчик'],
    'solar': ['сонячна'], 'panel': ['панель'], 'station': ['зарядна'], 'adapter': ['адаптер', 'перехідник'], 'mount': ['кріплення', 'кронштейн'], 'case': ['кейс', 'чохол'], 'speaker': ['гучномовець'],
    'розподільчий': ['розподільна'], 'розподільча': ['розподільна'], 'розподільчу': ['розподільна'], 'розподільчі': ['розподільна'], 'распределительный': ['розподільна'], 'распределительная': ['розподільна'],
    'коммутационная': ['комутаційна', 'монтажна', 'розподільна'], 'коммутационный': ['комутаційна', 'монтажна'], 'комутаційний': ['комутаційна', 'монтажна'], 'комутаційна': ['комутаційна', 'монтажна'],
    'екранований': ['ftp', 'екранований'], 'экранированный': ['ftp', 'екранований'], 'перекидний': ['перемикач', 'авр'], 'перекидной': ['перемикач', 'авр'], 'виносний': ['кронштейн'], 'выносной': ['кронштейн'],
    'відкриття': ['відчинення', 'відкриття'], 'открытия': ['відчинення', 'відкриття'], 'відчинення': ['відчинення', 'відкриття'], 'двері': ['відчинення', 'дверей'], 'дверей': ['відчинення', 'дверей'],
    'виклику': ['відеопанель', 'виклична', 'виклику'], 'вызова': ['відеопанель', 'виклична', 'виклику'], 'вызывная': ['відеопанель', 'виклична'], 'викликна': ['відеопанель', 'виклична'], 'виклична': ['виклична', 'відеопанель'],
    'куди': ['cudy'], 'кади': ['cudy'], 'кюди': ['cudy'], 'кудi': ['cudy'],
    'прикурювач': ['прикурювач'], 'прикуриватель': ['прикурювач'], 'прикулювач': ['прикурювач'], 'триподы': ['трипод'], 'турникеты': ['турнікет'], 'напряжения': ['напруги'], 'защиты': ['захисту'], 'нагрудный': ['нагрудний']
  };
  // 18.11.2026: ПЗІП, як його називають на Prom / в магазинах електрики (у нас у назві «Обмежувач напруги ПЗІП»).
  // «опс» не додаємо — так пишуть і про охоронно-пожежну сигналізацію.
  var SYN5 = {
    'узип': ['пзіп'], 'узіп': ['пзіп'], 'пзип': ['пзіп'], 'пзіп': ['пзіп'], 'опн': ['пзіп'], 'spd': ['пзіп', 'spd'],
    'ограничитель': ['обмежувач'], 'ограничители': ['обмежувач'], 'обмежувачі': ['обмежувач'],
    'перенапруги': ['напруги', 'пзіп'], 'перенапруг': ['напруги', 'пзіп'], 'перенапруга': ['напруги', 'пзіп'],
    'перенапряжения': ['напруги', 'пзіп'], 'перенапряжений': ['напруги', 'пзіп'], 'перенапряжение': ['напруги', 'пзіп'],
    'импульсных': ['пзіп'], 'імпульсних': ['пзіп'], 'импульсный': ['пзіп'], 'імпульсний': ['пзіп'], 'імпульсної': ['пзіп'],
    'разрядник': ['пзіп'], 'розрядник': ['пзіп'], 'грозоразрядник': ['пзіп'], 'грозорозрядник': ['пзіп'],
    'грозозащита': ['пзіп'], 'грозозахист': ['пзіп'], 'громозащита': ['пзіп'], 'молниезащита': ['пзіп'], 'блискавкозахист': ['пзіп'],
    // з пошуку на сайті (GA4, серпень–листопад 2026) і суміжні назви
    'предохранитель': ['запобіжник'], 'предохранители': ['запобіжник'], 'предохранителей': ['запобіжник'], 'предохранителя': ['запобіжник'],
    'держатель': ['тримач', "роз'єднувач"], 'тримач': ['тримач', "роз'єднувач"], 'разъединитель': ["роз'єднувач"],
    'мс4': ['mc4'], 'оптимізація': ['оптимізатор'], 'оптимизация': ['оптимізатор'],
    'щиток': ['розподільчий', 'бокс'], 'електрощиток': ['розподільчий', 'бокс'], 'электрощиток': ['розподільчий', 'бокс']
  };
  // 18.11.2026: з запитів пошуку на сайті (GA4), Google (Search Console) і пошукових запитів реклами (PMax, 30 днів),
  // плюс як називають товари на Prom. Лише слова, яких пошук не знав; бренди, яких у нас немає, ведуть на той самий тип товару.
  var SYN6 = {
    // ДБЖ / повербанки: опечатки й розмовне
    'джб': ['дбж'], 'бжд': ['дбж'], 'бдж': ['дбж'], 'жбд': ['дбж'], 'бжу': ['дбж'], 'ібп': ['дбж'], 'перебойник': ['дбж'], 'перебійник': ['дбж'],
    'мініупс': ['дбж', 'mini'], 'миниупс': ['дбж', 'mini'], 'miniups': ['дбж', 'mini'], 'упс': ['дбж', 'ups'],
    'умб': ['повербанк'], 'банк': ['повербанк'], 'bank': ['повербанк'], 'модема': ['роутера', 'маршрутизатор'], 'модем': ['роутер', 'маршрутизатор'],
    'вай': ['wi-fi'], 'фай': ['wi-fi'], 'фая': ['wi-fi'], 'вайфая': ['wi-fi'],
    // бренди ДБЖ для роутера / повербанків, яких у нас немає
    'marsriva': ['дбж'], 'марсрива': ['дбж'], 'xoko': ['дбж'], 'хоко': ['дбж'], 'yepo': ['дбж'], 'logicpower': ['дбж'], 'логикпауер': ['дбж'],
    'greenvision': ['дбж'], 'upsen': ['дбж'], 'telstream': ['дбж'], 'ktac': ['дбж'], 'eaton': ['дбж'], 'optima': ['дбж'],
    'hoco': ['повербанк'], 'baseus': ['повербанк'], 'romoss': ['повербанк'],
    // АВР, перемикачі, фази
    'фаза': ['авр', 'перемикач'], 'фази': ['авр', 'перемикач'], 'фаз': ['авр', 'перемикач'], 'фазы': ['авр', 'перемикач'],
    'фазный': ['авр'], 'фазний': ['авр'], 'однофазный': ['авр', 'однофазний'], 'трехфазный': ['авр', 'трифазний'], 'трьохфазний': ['авр', 'трифазний'], 'трифазний': ['авр', 'трифазний'],
    'трехпозиционный': ['трипозиційний'], 'трёхпозиционный': ['трипозиційний'], 'трьохпозиційний': ['трипозиційний'], 'позиційний': ['трипозиційний'], 'позиционный': ['трипозиційний'],
    'рубильник': ['перемикач', 'трипозиційний'], 'перекидний': ['перемикач', 'авр'], 'перекидной': ['перемикач', 'авр'],
    'переключения': ['перемикач', 'авр'], 'перемикання': ['перемикач', 'авр'], 'выбора': ['перемикач', 'авр'], 'вибору': ['перемикач', 'авр'],
    'g2r': ['авр'], 'стрлик': ['starlink'], 'старлик': ['starlink'], 'старлінг': ['starlink'],
    'abp': ['авр'], 'aвр': ['авр'], 'geya': ['авр'], 'гея': ['авр'], 'аско': ['авр'], 'укрем': ['авр'], 'hager': ['авр'], 'schneider': ['авр'], 'uec': ['авр'], 'transfer': ['авр'],
    'томзон': ['tomzn'], 'томсон': ['tomzn'], 'томзн': ['tomzn'],
    // реле напруги
    'зубр': ['реле', 'напруги'], 'zubr': ['реле', 'напруги'], 'terneo': ['реле', 'напруги'], 'digitop': ['реле', 'напруги'], 'диджитоп': ['реле', 'напруги'],
    'холодильника': ['реле', 'напруги'], 'холодильник': ['реле', 'напруги'], 'перепадів': ['реле', 'напруги'], 'перепадов': ['реле', 'напруги'],
    'отсекатель': ['реле', 'напруги'], 'відсікач': ['реле', 'напруги'],
    'постоянного': ['dc'], 'постійного': ['dc'],
    // акумулятори, енергетика
    'железо': ['lifepo4'], 'залізо': ['lifepo4'], 'фосфатный': ['lifepo4'], 'фосфатний': ['lifepo4'], 'залізо-фосфатний': ['lifepo4'],
    'powerqueen': ['power', 'queen'], 'pylontech': ['lifepo4', '51.2v'], 'wattcycle': ['lifepo4'], 'growatt': ['інвертор'], 'tigo': ['оптимізатор'], 'tsun': ['мікроінвертор'],
    'дея': ['deye'], 'деє': ['deye'], 'заряда': ['заряду', 'mppt'], 'счетчик': ['лічильник'], 'счётчик': ['лічильник'], 'электроэнергии': ['електроенергії', 'лічильник'], 'електроенергії': ['електроенергії', 'лічильник'],
    // мережа
    'обжимка': ['кримпер'], 'обжим': ['кримпер'], 'обжимной': ['кримпер'], 'обтискач': ['кримпер'], 'кліщі': ['кримпер'], 'клещи': ['кримпер'],
    'rg45': ['rj-45'], 'рж45': ['rj-45'], 'соединитель': ["з'єднувач"], 'зрощувач': ["з'єднувач"], 'coupler': ["з'єднувач"], 'мама': ["з'єднувач"],
    'поє': ['poe'], 'рое': ['poe'], 'пое': ['poe'], 'splitter': ['сплітер'], 'сплитер': ['сплітер'], 'injector': ['інжектор'], 'инжектор': ['інжектор'],
    'екстендер': ['розширювач'], 'экстендер': ['розширювач'], 'extender': ['розширювач'], 'расширитель': ['розширювач'],
    'езернет': ['ethernet'], 'ethernet': ['ethernet', 'вита'], '5e': ['cat5e'], 'телекомунікаційна': ['комутаційна'], 'комунікаційна': ['комутаційна'], 'телекоммуникационная': ['комутаційна'],
    'радиомост': ['моста'], 'радіоміст': ['моста'], 'мост': ['моста'], 'міст': ['моста'], 'регистратора': ['відеореєстратор', 'dvr'],
    // інше
    'столб': ['стовп'], 'столба': ['стовп'], 'дотяжка': ['доводчик'], 'фонарь': ['прожектор'], 'фонарик': ['прожектор'], 'ліхтарик': ['прожектор'],
    'боді': ['нагрудний'], 'боди': ['нагрудний'], 'поліцейського': ['нагрудний'], 'полицейского': ['нагрудний'],
    'покоління': ['gen3', 'gen2'], 'поколения': ['gen3', 'gen2'], 'электрозащелка': ['защіпка'], 'електрозащіпка': ['защіпка'], 'защелка': ['защіпка'], 'защіпка': ['защіпка'],
    'калитка': ['хвіртка', 'електромеханічний'], 'калитку': ['хвіртка', 'електромеханічний'], 'калітка': ['хвіртка', 'електромеханічний'], 'калітку': ['хвіртка', 'електромеханічний'],
    'электронный': ['електромагнітний', 'електромеханічний', 'біометричний'], 'електронний': ['електромагнітний', 'електромеханічний', 'біометричний'],
    // 23.11.2026: домофонія та контроль доступу — русизми й розмовні назви, яких пошук не знав (перевірено прогоном запитів)
    'акувокс': ['akuvox'], 'акувох': ['akuvox'], 'акувукс': ['akuvox'],
    'вызывной': ['відеопанель', 'виклику', 'виклична'], 'вызывную': ['відеопанель', 'виклику', 'виклична'], 'вызывных': ['відеопанель', 'виклику', 'виклична'], 'вызывные': ['відеопанель', 'виклику', 'виклична'],
    'многоабонентская': ['багатоабонентська'], 'многоабонентный': ['багатоабонентська'], 'многоабонентная': ['багатоабонентська'], 'многоабонентской': ['багатоабонентська'],
    'козырек': ['козирок'], 'козырёк': ['козирок'], 'козырьком': ['козирком', 'козирок'], 'козырьки': ['козирок'],
    'tm': ['touch', 'tm'], 'карток': ['картка', 'карт'], 'карточек': ['картка', 'карт'],
    'болванка': ['копіювання', 'rw'], 'заготовка': ['копіювання', 'rw'], 'копирования': ['копіювання', 'rw'], 'копирование': ['копіювання', 'rw'], 'копіювання': ['копіювання', 'rw'],
    'перезаписываемый': ['rw', 'перезаписуваний'], 'перезаписуемый': ['rw', 'перезаписуваний'], 'перезаписуваний': ['rw', 'перезаписуваний'],
    'уголок': ['кронштейн', 'кутовий'], 'уголка': ['кронштейн', 'кутовий'], 'куточок': ['кронштейн', 'кутовий'],
    'хвіртку': ['хвіртка', 'електромеханічний'], 'хвіртки': ['хвіртка', 'електромеханічний'], 'ворота': ['воріт', 'хвіртка', 'електромеханічний'], 'ворот': ['воріт', 'хвіртка', 'електромеханічний'], 'воріт': ['воріт', 'хвіртка', 'електромеханічний'],
    'ригель': ['електроригельна'], 'ригельный': ['електроригельна'], 'ригельная': ['електроригельна'], 'ригельний': ['електроригельна'], 'электроригель': ['електроригельна'], 'електроригель': ['електроригельна'],
    'закривач': ['доводчик'], 'зачинювач': ['доводчик'],
    'фиксацией': ['фіксацією'], 'фиксация': ['фіксацією'], 'фіксація': ['фіксацією'], 'фиксатором': ['фіксацією'], 'фіксатором': ['фіксацією'],
    'коричневый': ['brown'], 'коричневая': ['brown'], 'коричневий': ['brown'], 'коричнева': ['brown'], 'бронза': ['bronze'], 'бронзовый': ['bronze'],
    'дверной': ['дверний'], 'полноростовой': ['повнозростовий'], 'полноростовый': ['повнозростовий'], 'повнозростовий': ['повнозростовий'],
    'распознавание': ['розпізнаванням'], 'распознаванием': ['розпізнаванням'], 'распознавания': ['розпізнаванням'], 'розпізнавання': ['розпізнаванням'],
    'лиц': ['облич'], 'лица': ['облич'], 'лицо': ['облич'], 'обличчя': ['облич'], 'учета': ['обліку'], 'учёта': ['обліку'], 'рабочего': ['робочого'], 'времени': ['часу'],
    'умная': ['розумна', 'розумний', 'smart'], 'умное': ['розумне', 'розумний', 'smart'], 'умные': ['розумний', 'розумна', 'smart'], 'умную': ['розумна', 'smart'],
    'отпечатком': ['відбитків', 'біометричний'], 'отпечатков': ['відбитків', 'біометричний'], 'отпечаток': ['відбитків', 'біометричний'], 'відбитком': ['відбитків', 'біометричний'], 'відбиток': ['відбитків', 'біометричний'],
    'зигби': ['zigbee'], 'зігбі': ['zigbee'], 'зиґбі': ['zigbee'],
    'открывание': ['відчинення'], 'открывания': ['відчинення'], 'открыть': ['відчинення'], 'відкривання': ['відчинення'], 'відкрити': ['відчинення'],
    // 23.11.2026: енергетика — бренди кирилицею, відмінки, яких немає в назвах (перевірено прогоном запитів з GA4 / Search Console)
    'котел': ['котла'], 'лайтайм': ['litime'], 'квин': ['queen'], 'квін': ['queen'],
    'блюетти': ['bluetti'], 'блюетті': ['bluetti'], 'блюети': ['bluetti'], 'блуетти': ['bluetti'], 'блуетті': ['bluetti'],
    'бигблю': ['bigblue'], 'бігблю': ['bigblue'], 'бизон': ['bison'], 'бізон': ['bison'], 'вгп': ['wgp'], 'сако': ['sako'], 'маст': ['must'], 'деі': ['deye'],
    'лайтнинг': ['lightning'], 'лайтнінг': ['lightning'], 'клеммник': ['клема'], 'клемник': ['клема'], 'клемма': ['клема'], 'клеммы': ['клема'],
    'модулей': ['модулів'], 'аккумулятором': ['акумулятор'], 'акумулятором': ['акумулятор']
  };
  Object.keys(SYN6).forEach(function (k) { SYN5[k] = SYN5[k] ? SYN5[k].concat(SYN6[k]) : SYN6[k]; });
  Object.keys(SYN5).forEach(function (k) { SYN4[k] = SYN4[k] ? SYN4[k].concat(SYN5[k]) : SYN5[k]; });
  Object.keys(SYN4).forEach(function (k) { SYN3[k] = SYN3[k] ? SYN3[k].concat(SYN4[k]) : SYN4[k]; });
  // 18.11.2026: кольори в назвах тепер латиницею (White/Black/Gray…), а шукають кирилицею; плюс слова, що зникли з назв
  var SYN7 = {
    'білий': ['white', 'білий'], 'біла': ['white', 'біла'], 'біле': ['white', 'біле'], 'білі': ['white', 'білі'], 'белый': ['white', 'білий'], 'белая': ['white', 'біла'],
    'чорний': ['black', 'чорний'], 'чорна': ['black', 'чорна'], 'чорне': ['black', 'чорне'], 'чорні': ['black', 'чорні'], 'черный': ['black', 'чорний'], 'черная': ['black', 'чорна'],
    'сірий': ['gray', 'grey', 'сірий'], 'сіра': ['gray', 'grey', 'сіра'], 'серый': ['gray', 'grey', 'сірий'], 'серая': ['gray', 'grey', 'сіра'],
    'графіт': ['graphite'], 'графітовий': ['graphite'], 'графітова': ['graphite'], 'графит': ['graphite'],
    'синій': ['blue', 'синій'], 'синя': ['blue', 'синя'], 'синий': ['blue', 'синій'], 'жовтий': ['yellow', 'жовтий'], 'желтый': ['yellow', 'жовтий'],
    'червоний': ['red', 'червоний'], 'червона': ['red', 'червона'], 'красный': ['red', 'червоний'], 'зелений': ['green', 'зелений'], 'зеленый': ['green', 'зелений'],
    'помаранчевий': ['orange'], 'оранжевый': ['orange'], 'сріблястий': ['silver'], 'серебристый': ['silver'], 'оливковий': ['olive'], 'оливкова': ['olive'],
    'кардридер': ['зчитувач'], 'картридер': ['зчитувач'], 'інтерком': ['відеопанель', 'домофон'], 'интерком': ['відеопанель', 'домофон'],
    'витой': ['вита'], 'витую': ['вита'], 'обжим': ['обтискання', 'кримпер'], 'обжимка': ['обтискання', 'кримпер'], 'соединитель': ["з'єднувач"], 'зєднувач': ["з'єднувач"],
    // 23.11.2026: сигналізація — розмовні назви й русизми (перевірено прогоном запитів з GA4 / Search Console)
    'геркон': ['відчинення', 'магнітоконтактний'], 'герконовый': ['відчинення', 'магнітоконтактний'], 'герконовий': ['відчинення', 'магнітоконтактний'],
    'окно': ['вікон', 'відчинення'], 'окна': ['вікон', 'відчинення'], 'окон': ['вікон', 'відчинення'], 'вікно': ['вікон', 'відчинення'], 'вікна': ['вікон', 'відчинення'],
    'протечек': ['затоплення', 'протікання'], 'протечка': ['затоплення', 'протікання'], 'потоп': ['затоплення', 'протікання'],
    'угарного': ['чадного'], 'угарный': ['чадного'], 'угарний': ['чадного'], 'co2': ['якості'], 'со2': ['якості'],
    'уличный': ['вуличний', 'вулична', 'вуличне'], 'наружный': ['вуличний', 'вулична', 'вуличне'], 'уличные': ['вуличний', 'вулична', 'вуличне'],
    'тривожної': ['тривожна'], 'тревожной': ['тривожна'], 'тревожную': ['тривожна'], 'sos': ['тривожна'],
    'батарейка': ['батарея'], 'батарейки': ['батарея'], 'батарейку': ['батарея'], 'плюс': ['plus'], 'дорбел': ['doorbell'], 'дорбелл': ['doorbell'],
    'юпрокс': ['u-prox'], 'ю-прокс': ['u-prox'], 'у-прокс': ['u-prox'], 'упрокс': ['u-prox'], 'юпрох': ['u-prox'],
    'вибрационная': ['вібраційно-оптичний', 'вібрації'], 'вибрационный': ['вібраційно-оптичний', 'вібрації'], 'вібраційна': ['вібраційно-оптичний', 'вібрації'], 'вібраційний': ['вібраційно-оптичний', 'вібрації'],
    'периметра': ["бар'єр", 'вібраційно-оптичний'], 'периметр': ["бар'єр", 'вібраційно-оптичний'], 'периметральная': ["бар'єр", 'вібраційно-оптичний'], 'периметральна': ["бар'єр", 'вібраційно-оптичний'], 'периметрова': ["бар'єр", 'вібраційно-оптичний'],
    'лучевой': ["бар'єр", 'променевий'], 'променевий': ["бар'єр", 'променевий'],
    'табличка': ['покажчик'], 'указатель': ['покажчик'], 'указатели': ['покажчик'], 'ороситель': ['спринклер'], 'оросители': ['спринклер'], 'зрошувач': ['спринклер'],
    'аутдор': ['outdoor'], 'аутдур': ['outdoor'], 'кертен': ['curtain'], 'куртен': ['curtain'], 'кертейн': ['curtain'], 'евак': ['evac'], 'эвак': ['evac'],
    'антипотоп': ['антипотоп', 'waterstop'], 'вибродатчик': ['вібрації'], 'вібродатчик': ['вібрації'], 'наклона': ['нахилу'], 'наклон': ['нахилу'], 'бою': ['розбиття']
  };
  // 23.11.2026: відеоспостереження — слова, яких пошук не знав (перевірено прогоном запитів з GA4 / Search Console)
  var SYN8 = {
    'тепловизор': ['тепловізійна'], 'тепловізор': ['тепловізійна'], 'тепловизионная': ['тепловізійна'], 'тепловізійна': ['тепловізійна'],
    'айпи': ['ip'], 'айпі': ['ip'],
    'ir': ['іч'], 'ік': ['іч'], 'инфракрасная': ['іч'], 'інфрачервона': ['іч'],
    'балун': ['передавач'], 'видеобалун': ['передавач'], 'відеобалун': ['передавач'], 'баллун': ['передавач'],
    'рекода': ['recoda'], 'рекорда': ['recoda'], 'боблов': ['boblov'],
    'полиции': ['нагрудний'], 'поліції': ['нагрудний'], 'поліцейський': ['нагрудний'], 'полицейский': ['нагрудний'],
    'вд': ['wd'], 'пурпл': ['purple'], 'пёрпл': ['purple'], 'перпл': ['purple'], 'пурпле': ['purple'],
    'сд': ['microsd'], 'мсд': ['microsd'], 'микро': ['microsd'], 'мікро': ['microsd'],
    'потолочный': ['стельовий'], 'потолочная': ['стельовий'], 'стельовий': ['стельовий'], 'стельова': ['стельовий'], 'стельове': ['стельовий'],
    'настенный': ['настінний'], 'настенная': ['настінний'], 'настінна': ['настінний'], 'угловой': ['кутовий', 'corner'], 'кутовий': ['кутовий', 'corner'],
    'распаечная': ['розподільна'], 'распаячная': ['розподільна'], 'распаечный': ['розподільна'], 'розпаювальна': ['розподільна'], 'распределительный': ['розподільна'],
    'комбинированный': ['комбінований'], 'комбінований': ['комбінований'],
    'двухобъективная': ['дволінзова', 'dual', 'подвійним'], 'двухлинзовая': ['дволінзова', 'dual', 'подвійним'], 'дволінзова': ['дволінзова', 'dual', 'подвійним'], "двооб'єктивна": ['дволінзова', 'dual', 'подвійним'],
    'fullcolor': ['colorvu', 'color']
  };
  Object.keys(SYN8).forEach(function (k) { SYN7[k] = SYN7[k] ? SYN7[k].concat(SYN8[k]) : SYN8[k]; });
  Object.keys(SYN7).forEach(function (k) { SYN3[k] = SYN3[k] ? SYN3[k].concat(SYN7[k]) : SYN7[k]; });
  // 23.11.2026: мережа, кабелі, шафи, звук — розмовні назви й русизми (перевірено прогоном запитів по категоріях)
  var SYN9 = {
    // бренди мережевого обладнання, яких у нас немає, — на той самий тип товару («tplink» у QUERY_FIX)
    'tplink': ['маршрутизатор'], 'тплинк': ['маршрутизатор'], 'тплінк': ['маршрутизатор'], 'tenda': ['маршрутизатор'], 'тенда': ['маршрутизатор'],
    'mercusys': ['маршрутизатор'], 'меркусис': ['маршрутизатор'], 'keenetic': ['маршрутизатор'], 'кинетик': ['маршрутизатор'], 'netis': ['маршрутизатор'], 'zyxel': ['маршрутизатор'], 'dlink': ['маршрутизатор'],
    'mikrotik': ['маршрутизатор'], 'микротик': ['маршрутизатор'], 'мікротік': ['маршрутизатор'],   // 14.12.2026: комутатори — лише з CRS / CSS (QUERY_FIX)
    'ubiquiti': ['точка'], 'юбикити': ['точка'], 'unifi': ['точка'],
    'archer': ['маршрутизатор'], 'арчер': ['маршрутизатор'], 'deco': ['mesh'], 'деко': ['mesh'],
    'промышленный': ['промисловий'], 'промышленные': ['промисловий'], 'промышленная': ['промисловий'],
    'карманный': ['портативний', 'мобільний'], 'кишеньковий': ['портативний', 'мобільний'],
    // шафи
    'металлический': ['металева', 'металевий'], 'металлическая': ['металева', 'металевий'], 'металлические': ['металева', 'металевий'], 'металический': ['металева', 'металевий'],
    'водонепроникна': ['водонепроникна', 'герметична'], 'водонепроникний': ['водонепроникна', 'герметична'], 'герметичный': ['герметична', 'водонепроникна'], 'герметичний': ['герметична', 'водонепроникна'],
    'полка': ['полиця'], 'полки': ['полиця'], 'полку': ['полиця'], 'органайзер': ['організатор'], 'органайзеры': ['організатор'],
    // кабелі, роз'єми, інструмент
    'кейстоун': ['keystone'], 'кейстон': ['keystone'], 'колпачки': ['чохол'], 'колпачок': ['чохол'], 'ковпачки': ['чохол'], 'ковпачок': ['чохол'],
    'сквозных': ['прохідного'], 'сквозной': ['прохідного'], 'сквозные': ['прохідного'], 'прохідних': ['прохідного'],
    'гвоздем': ['цвяхом'], 'гвоздями': ['цвяхом'], 'гвоздь': ['цвяхом'], 'цвяхами': ['цвяхом'],
    'видеокабель': ['вита', 'коаксіальний'], 'відеокабель': ['вита', 'коаксіальний'],
    'кпсвэв': ['сигнальний'], 'кпсвев': ['сигнальний'], 'кпсвв': ['сигнальний'], 'кпсэнг': ['сигнальний'], 'кпсенг': ['сигнальний'], 'кспв': ['сигнальний'],
    'альарм': ['сигнальний'], 'аларм': ['сигнальний'], 'алармовый': ['сигнальний'], 'алармовий': ['сигнальний'], 'alarm': ['сигнальний'],
    'frls': ['вогнестійкий'], 'frhf': ['вогнестійкий'],
    // звук
    'трансляционный': ['підсилювач'], 'трансляційний': ['підсилювач'], 'громкости': ['гучності'], 'громкость': ['гучності'],
    'оповещения': ['оповіщення', 'гучномовець', 'підсилювач', 'пейджинговий'], 'оповещение': ['оповіщення', 'гучномовець', 'підсилювач', 'пейджинговий'], 'оповіщення': ['оповіщення', 'гучномовець', 'підсилювач', 'пейджинговий'],
    // 24.11.2026: нульові запити з GA4 (sc_search_zero 17–23.11) — «lipo4», «терморелле», «вольтметр»
    'lipo': ['lifepo4', 'li-ion'], 'lipo4': ['lifepo4'], 'липо': ['lifepo4', 'li-ion'], 'липо4': ['lifepo4'], 'лифепо4': ['lifepo4'], 'ліфепо4': ['lifepo4'],
    'термореле': ['температури'], 'терморелле': ['температури'], 'терморегулятор': ['температури'], 'терморегулятори': ['температури'], 'терморегуляторы': ['температури'], 'термо': ['температури'],
    'вольтметр': ['реле напруги', 'дисплеєм'], 'вольтметры': ['реле напруги', 'дисплеєм'], 'вольтметри': ['реле напруги', 'дисплеєм'], 'вольтамперметр': ['реле напруги', 'дисплеєм'], 'вольтметра': ['реле напруги', 'дисплеєм']
  };
  Object.keys(SYN9).forEach(function (k) { SYN3[k] = SYN3[k] ? SYN3[k].concat(SYN9[k]) : SYN9[k]; });
  Object.keys(SYN3).forEach(function (k) { SYN2[k] = SYN2[k] ? SYN2[k].concat(SYN3[k]) : SYN3[k]; });
  Object.keys(SYN2).forEach(function (k) { SYN[k] = SYN[k] ? SYN[k].concat(SYN2[k].filter(function (x) { return SYN[k].indexOf(x) < 0; })) : SYN2[k]; });
  var SYN_KEYS = Object.keys(SYN).filter(function (k) { return k.length >= 4 && /^[a-zа-яіїєґ']+$/.test(k); });
  var STOP = { 'для': 1, 'і': 1, 'и': 1, 'та': 1, 'з': 1, 'с': 1, 'на': 1, 'в': 1, 'у': 1, 'до': 1, 'по': 1, 'от': 1, 'від': 1, 'купити': 1, 'купить': 1, 'ціна': 1, 'цена': 1, 'price': 1, 'buy': 1, 'ціни': 1, 'цены': 1, 'недорого': 1,
    // 18.11.2026: міста, магазини, «який краще» — з запитів у Google; товарів не уточнюють
    'київ': 1, 'киев': 1, 'києві': 1, 'киеве': 1, 'дніпро': 1, 'днепр': 1, 'львів': 1, 'львов': 1, 'одеса': 1, 'одесса': 1, 'харків': 1, 'харьков': 1, 'україна': 1, 'украина': 1, 'україні': 1, 'украине': 1,
    'епіцентр': 1, 'эпицентр': 1, 'фокстрот': 1, 'комфи': 1, 'комфі': 1, 'олх': 1, 'olx': 1, 'rozetka': 1, 'дома': 1, 'дому': 1, 'будинку': 1, 'квартиры': 1, 'квартири': 1, 'квартиру': 1, 'дачу': 1, 'дачи': 1, 'дачі': 1, 'частного': 1, 'приватного': 1,
    'відгуки': 1, 'отзывы': 1, 'який': 1, 'яка': 1, 'яку': 1, 'какой': 1, 'какая': 1, 'краще': 1, 'лучше': 1, 'кращий': 1, 'лучший': 1, 'найкращий': 1, 'найкраща': 1, 'вибрати': 1, 'выбрать': 1, 'що': 1, 'что': 1, 'такое': 1, 'замовити': 1, 'заказать': 1, 'интернет-магазин': 1, 'інтернет-магазин': 1,
    // 23.11.2026: «камера зі звуком» — прийменники, як «з»
    'зі': 1, 'із': 1 };
  var ENDINGS = ['ями', 'ами', 'ові', 'ого', 'ому', 'ими', 'ій', 'ий', 'их', 'ів', 'ах', 'ям', 'ам', 'ою', 'ею', 'ой', 'ая', 'яя', 'ое', 'ые', 'ие', 'а', 'я', 'и', 'і', 'у', 'ю', 'е', 'о', 'ь', 'ы'];
  var L2C = { q: 'й', w: 'ц', e: 'у', r: 'к', t: 'е', y: 'н', u: 'г', i: 'ш', o: 'щ', p: 'з', '[': 'х', ']': 'ї', a: 'ф', s: 'і', d: 'в', f: 'а', g: 'п', h: 'р', j: 'о', k: 'л', l: 'д', ';': 'ж', "'": 'є', z: 'я', x: 'ч', c: 'с', v: 'м', b: 'и', n: 'т', m: 'ь', ',': 'б', '.': 'ю' };
  var C2L = {};
  Object.keys(L2C).forEach(function (k) { C2L[L2C[k]] = k; });
  C2L['ы'] = 's'; C2L['э'] = "'"; C2L['ъ'] = ']';
  var TR_L2C = [['shch', 'щ'], ['sch', 'щ'], ['zh', 'ж'], ['kh', 'х'], ['ts', 'ц'], ['ch', 'ч'], ['sh', 'ш'], ['yu', 'ю'], ['ya', 'я'], ['ye', 'є'], ['yi', 'ї'], ['ph', 'ф'], ['ck', 'к'], ['ee', 'і'], ['oo', 'у'],
    ['a', 'а'], ['b', 'б'], ['c', 'к'], ['d', 'д'], ['e', 'е'], ['f', 'ф'], ['g', 'г'], ['h', 'х'], ['i', 'і'], ['j', 'дж'], ['k', 'к'], ['l', 'л'], ['m', 'м'], ['n', 'н'], ['o', 'о'], ['p', 'п'], ['q', 'к'], ['r', 'р'], ['s', 'с'], ['t', 'т'], ['u', 'у'], ['v', 'в'], ['w', 'в'], ['x', 'кс'], ['y', 'й'], ['z', 'з']];
  var TR_C2L = { 'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'ґ': 'g', 'д': 'd', 'е': 'e', 'є': 'ye', 'ж': 'zh', 'з': 'z', 'и': 'y', 'і': 'i', 'ї': 'yi', 'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm', 'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u', 'ф': 'f', 'х': 'h', 'ц': 'ts', 'ч': 'ch', 'ш': 'sh', 'щ': 'sch', 'ь': '', 'ю': 'yu', 'я': 'ya', 'ы': 'y', 'э': 'e', 'ё': 'e', 'ъ': '' };

  function lower(s) { return String(s || '').toLowerCase().replace(/[’`ʼ]/g, "'").replace(/ё/g, 'е'); }
  function stem(w) {
    if (w.length < 5 || /[\da-z]/.test(w)) return w;
    for (var i = 0; i < ENDINGS.length; i++) { var e = ENDINGS[i]; if (w.length - e.length >= 4 && w.slice(-e.length) === e) return w.slice(0, -e.length); }
    return w;
  }
  function compact(s) { return lower(s).replace(/[^a-z0-9а-яіїєґ]/g, ''); }
  function lat2cyr(w) {
    var out = '', i = 0;
    while (i < w.length) {
      var hit = null;
      for (var k = 0; k < TR_L2C.length; k++) if (w.substr(i, TR_L2C[k][0].length) === TR_L2C[k][0]) { hit = TR_L2C[k]; break; }
      if (hit) { out += hit[1]; i += hit[0].length; } else { out += w[i]; i++; }
    }
    return out;
  }
  function cyr2lat(w) { return w.split('').map(function (c) { return TR_C2L[c] !== undefined ? TR_C2L[c] : c; }).join(''); }
  function layoutFix(w) {
    if (/^[a-z;'\[\],.]+$/.test(w)) return w.split('').map(function (c) { return L2C[c] || c; }).join('');
    if (/^[а-яіїєґыэъ]+$/.test(w)) return w.split('').map(function (c) { return C2L[c] || c; }).join('');
    return null;
  }
  function normText(s) {
    s = ' ' + lower(s) + ' ';
    s = s.replace(/(\d),(\d)/g, '$1.$2').replace(/(?<![0-9a-zа-яіїєґ.])(\d{1,3}) (\d{3})(?!\d)/g, '$1$2');   // «30 000» → 30000, але не «lifepo4 200ah»
    for (var i = 0; i < PHRASES.length; i++) s = s.replace(PHRASES[i][0], PHRASES[i][1]);
    return s.replace(/[^a-z0-9а-яіїєґ.\-+/' ]/g, ' ').split(/[\s/]+/)
      .map(function (t) { return t.replace(/^[.\-+']+|[.\-+']+$/g, ''); }).filter(Boolean);
  }
  // toks — уже нормалізовані слова (з індексу: wn/wo/wx, їх готує tools/build_search_index.py) або текст
  function tokSet(toks, set) {
    (typeof toks === 'string' ? normText(toks) : toks).forEach(function (t) {
      set[t] = 1; set[stem(t)] = 1;
      t.split(/[-+]/).forEach(function (p) { if (p) set[p] = 1; });   // «em-marine+mifare» → em, marine, mifare
      var c = compact(t); if (c.length > 2) set[c] = 1;
    });
    return set;
  }

  // Збирає індекс частинами по ~30 мс, віддаючи браузеру керування між ними, — сторінка не «замерзає» (на телефоні збірка ≈1 с)
  // наступна порція — через MessageChannel (setTimeout у фонових вкладках гальмується до 1 с)
  var later = (function () {
    if (!window.MessageChannel) return function (fn) { setTimeout(fn, 0); };
    var ch = new MessageChannel(), q = [];
    ch.port1.onmessage = function () { var f = q.shift(); if (f) f(); };
    return function (fn) { q.push(fn); ch.port2.postMessage(0); };
  })();
  function buildIndex(data, done) {
    var f = data.f, vocab = {}, rows = data.items, docs = [], i = 0;
    function one(row) {
      var it = {};
      f.forEach(function (k, j) { it[k] = row[j]; });
      var pre = typeof it.wn === 'string';
      var nameToks = pre ? (it.wn ? it.wn.split(' ') : []) : normText(it.n), codes = [];
      var main = tokSet(nameToks.concat(pre ? (it.wo ? it.wo.split(' ') : []) : normText((it.b || '') + ' ' + (it.k || ''))), {});
      var extra = tokSet(pre ? (it.wx ? it.wx.split(' ') : []) : (it.x || ''), {});
      nameToks.forEach(function (t, j) {
        if (/[a-z]/.test(t) && /\d/.test(t)) codes.push(compact(t));
        if (j + 1 < nameToks.length) { var pr = compact(t + nameToks[j + 1]); if (/\d/.test(pr) && /[a-z]/.test(pr)) codes.push(pr); }
      });
      var sku = [];
      if (it.c) String(it.c).split(' ').forEach(function (c) { if (c) sku.push(compact(c)); });   // артикул на сайті + внутрішній
      Object.keys(main).forEach(function (t) { vocab[t] = 1; });
      var first = [];
      // слово-тип — серед перших слів назви до «для / з / під» («ДБЖ для роутера» — це ДБЖ, не роутер)
      for (var j = 0; j < Math.min(3, nameToks.length); j++) {
        var t = nameToks[j];
        if (/^(для|з|із|під|на|та|і)$/.test(t)) break;
        if (j === 0) first.push(stem(t));
        if (/[а-яіїєґ]{4}/.test(t)) t.split('-').forEach(function (p) { if (p.length > 3) first.push(stem(p)); });
      }
      return { it: it, toks: Object.keys(main), xt: Object.keys(extra), first: first, len: it.n.length, codes: codes, sku: sku, cat: lower(it.k) };
    }
    (function chunk() {
      var t0 = Date.now();
      while (i < rows.length && Date.now() - t0 < 30) docs.push(one(rows[i++]));
      if (i < rows.length) return later(scSafe(37, chunk));
      var byUrl = {};
      docs.forEach(function (d) { byUrl[d.it.u] = d.it; });
      var vocabList = Object.keys(vocab).sort();
      done({ docs: docs, vocab: vocab, vocabList: vocabList, words: vocabList.filter(function (v) { return v.length >= 3 && !/\d/.test(v); }), fuzzy: {}, byUrl: byUrl });
    })();
  }

  function dl(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var d = [], i, j;
    for (i = 0; i <= a.length; i++) d[i] = [i];
    for (j = 0; j <= b.length; j++) d[0][j] = j;
    for (i = 1; i <= a.length; i++) {
      var best = 99;
      for (j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
        if (d[i][j] < best) best = d[i][j];
      }
      if (best > max) return max + 1;
    }
    return d[a.length][b.length];
  }

  // 11.11.2026: LiFePO4 у назвах — 12.8 / 25.6 / 51.2 В, а шукають «12в», «24в», «48в» (і навпаки)
  var VOLT = { '12v': '12.8v', '24v': '25.6v', '48v': '51.2v', '12.8v': '12v', '25.6v': '24v', '51.2v': '48v' };
  function alternatives(q, idx) {
    var alts = [], seen = {};
    function add(t, w) { if (t && !seen[t]) { seen[t] = 1; alts.push({ t: t, w: w }); } }
    add(q, 1); add(stem(q), 0.95);
    if (VOLT[q]) add(VOLT[q], 1);   // «lifepo4 100ah 12v» → і 12.8V нарівні (18.11.2026: було 0.9 — 25.6V падали нижче плат ДБЖ)
    (SYN[q] || SYN[stem(q)] || []).forEach(function (s) { normText(s).forEach(function (x) { add(x, 0.9); add(stem(x), 0.85); }); });
    if (/^[a-z]+$/.test(q) && q.length > 2) add(lat2cyr(q), 0.8);
    // російське написання → українське: инвертор → інвертор, видеокамера → відеокамера
    if (/[иыэъ]/.test(q)) { var ua = q.replace(/и/g, 'і').replace(/ы/g, 'и').replace(/э/g, 'е').replace(/ъ/g, ''); add(ua, 0.85); add(stem(ua), 0.8); }
    if (/^[а-яіїєґ]+$/.test(q) && q.length > 2) { var l = cyr2lat(q); add(l, 0.8); add(l.replace(/y/g, 'i'), 0.75); add(l.replace(/h/g, 'g'), 0.7); }
    if ((/[a-z]/.test(q) && /\d/.test(q)) || (q.length >= 5 && /\d/.test(q))) add(compact(q), 1);
    var tail = compact(q).match(/^[a-z]{2,5}(\d[a-z0-9]{2,})$/);   // «wgp103c» → 103c (бренд злитий з моделлю)
    if (tail) add(tail[1], 0.8);
    var lf = layoutFix(q);
    if (lf && lf.length > 2 && !idx.vocab[q]) {
      var hit = idx.vocab[lf] || hasPrefix(idx, lf);
      if (hit) { add(lf, 0.85); (SYN[lf] || []).forEach(function (s) { add(s, 0.8); }); alts.fix = lf; }
    }
    // опечатки (10.11.2026): жоден варіант не знайшовся в словнику — шукаємо найближчі слова словника
    // і ключі синонімів («камрера» → камера → відеокамера), а не порівнюємо з кожним товаром
    if (q.length >= 4 && !/\d/.test(q) && !alts.some(function (x) { return idx.vocab[x.t] || hasPrefix(idx, x.t); })) {
      var fw = fuzzyWords(idx, q);
      // показуємо покупцеві слово, як він його мав написати: ключ синонімів («камера»), інакше слово з назв
      if (fw.length) alts.fix = (fw.filter(function (f) { return SYN[f.t]; })[0] || fw[0]).t;
      fw.forEach(function (f) {
        var w = f.d === 1 ? 0.62 : 0.5;
        add(f.t, w); add(stem(f.t), w - 0.02);
        (SYN[f.t] || SYN[stem(f.t)] || []).forEach(function (s) { normText(s).forEach(function (x) { add(x, w - 0.04); add(stem(x), w - 0.06); }); });
      });
    }
    return alts;
  }
  // чи є в словнику слово, що починається з p (словник відсортований — двійковий пошук)
  function hasPrefix(idx, p) {
    var a = idx.vocabList, lo = 0, hi = a.length;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (a[mid] < p) lo = mid + 1; else hi = mid; }
    return lo < a.length && a[lo].indexOf(p) === 0;
  }
  // найближчі за написанням слова: відстань ≤ 1 (≤ 2 для слів від 8 літер); лише найкраща відстань
  function fuzzyWords(idx, q) {
    if (idx.fuzzy[q]) return idx.fuzzy[q];
    var max = q.length >= 8 ? 2 : 1, found = [], best = max + 1;
    function check(t) {
      if (t === q) return;
      var d = dl(q, t, max);
      // недописане слово з опечаткою: «акумулят» ~ «акумулятор» — порівнюємо з початком довшого слова
      if (d > max && t.length > q.length + 1) d = dl(q, t.slice(0, q.length), max) + 0.5;
      if (d <= max + 0.5 && d <= best) { if (d < best) { best = d; found = []; } found.push({ t: t, d: Math.ceil(d) }); }
    }
    idx.words.forEach(check);
    SYN_KEYS.forEach(function (k) { if (!idx.vocab[k]) check(k); });
    return (idx.fuzzy[q] = found.slice(0, 6));
  }

  function matchIn(toks, t) {
    var best = 0;
    for (var k = 0; k < toks.length; k++) {
      var d = toks[k];
      if (d === t) return 1;
      // початок слова; число — лише ціле: «450» ≠ «4500wp», але «450» = «450w»
      if ((t.length >= 2 || /\d/.test(t)) && d.indexOf(t) === 0 && !(/\d$/.test(t) && /\d/.test(d.charAt(t.length)))) best = /\d/.test(t) ? 0.9 : 0.8;
    }
    return best;
  }

  function tokenScore(alts, doc, q) {
    var best = 0;
    for (var a = 0; a < alts.length; a++) {
      var t = alts[a].t, w = alts[a].w;
      best = Math.max(best, w * matchIn(doc.toks, t), w * 0.45 * matchIn(doc.xt, t));
      if ((t.length >= 4 && /\d/.test(t)) || /^\d{3}$/.test(t)) {
        best = Math.max(best, w * codeMatch(doc.codes, t, false), w * codeMatch(doc.sku, t, true));
      }
      if (best >= w) return best;
    }
    return best;   // опечатки тепер виправляються в alternatives() через словник
  }
  // частина коду моделі / артикулу. Лише цифри («1000», «103») — не всередині іншого числа:
  // «ups 1000» не повинен знаходити артикул 41-00040 (4100040), а «krf1000va» — так
  function codeMatch(codes, t, isSku) {
    var digits = /^\d+$/.test(t), best = 0;
    for (var c = 0; c < codes.length; c++) {
      var s = codes[c], p = s.indexOf(t);
      while (p >= 0) {
        var ok = !digits || ((p === 0 || !/\d/.test(s[p - 1])) && (p + t.length === s.length || !/\d/.test(s[p + t.length])));
        if (digits && isSku && p === 0 && t.length >= 5) ok = true;                                           // артикул, що набирається: 42001 → 42-00163
        if (digits && isSku && p + t.length === s.length && (t[0] === '0' || t.length >= 5)) ok = true;   // хвіст артикулу: 00163 → 42-00163
        if (ok) { best = Math.max(best, p === 0 ? 1 : 0.85); break; }
        p = s.indexOf(t, p + 1);
      }
    }
    return best;
  }

  // запити з реального пошуку, які означають інший товар: «акб для роутера» — це ДБЖ для роутера
  var QUERY_FIX = [
    // 14.12.2026: GA4 07–13.12 — «захист сонячних панелей» (лише схожі: оптимізатори, MC4): захист рядка PV — ПЗІП DC і DC-автомати (запобіжники — посиланням у NOTES)
    [/^(?=.*(?:^|\s)(?:захист\S*|защит\S*))(?=.*(?:сонячн|солнечн|(?:^|\s)(?:сес|pv)(?:\s|$)|фотоелектр|фотоэлектр))(?!.*(?:град|снег|сн[іi]г|пил|птах|птиц|запоб[іi]жн|предохран)).*$/i, 'dc pv'],
    // 14.12.2026: «mikrotik map lite (rbmapl-2nd)» — mAP / hAP / cAP / wAP — це Wi-Fi роутери й точки доступу, а не комутатори; CRS / CSS — комутатори
    [/^(?=.*(?:mikrotik|микротик|мікротік)).*$/i, function (s) {
      if (/(?:^|[\s(])(?:rb)?(?:m|h|c|w)ap\S*/i.test(s)) return s.replace(/\([^)]*\)/g, ' ').replace(/(^|\s)(?:mikrotik|микротик|мікротік)(?=\s|$)/gi, ' ')
        .replace(/(^|\s)(?:rb)?(?:m|h|c|w)ap\S*/gi, ' wi-fi маршрутизатор ').replace(/(^|\s)(ax|ac)\d+(?=\s|$)/gi, '$1$2').replace(/\s+/g, ' ').trim();   // «ax2» → ax (Wi-Fi 6)
      if (/(?:^|[\s(])(?:crs|css)\S*|switch|комутатор|коммутатор/i.test(s)) return 'комутатор керований';
      return s;
    }],
    // 24.11.2026: «індикатор / сигналізатор напруги» (GA4 19.11) — це вольтметр (показують реле напруги з дисплеєм); «RCA» = «тюльпани» = AV
    [/(^|\s)(?:[иі]ндикатор\S*|сигнал[иі]затор\S*|указател\S*)\s+(?:напруги|напряжения)(?=\s|$)/gi, '$1вольтметр'],
    [/(^|\s)(?:rca|тюльпан\S*)(?=\s|$)/gi, '$1av'],
    // 01.12.2026: GA4 17–30.11 — «екофло / еко фло» (3), «foxsur» (3): брендів немає, показуємо схоже + примітка (NOTES)
    [/(^|\s)(?:е|э)ко\s*фло\S*(?=\s|$)/gi, '$1ecoflow'],
    [/(^|\s)eco\s+flow(?=\s|$)/gi, '$1ecoflow'],
    [/(^|\s)(?:foxsur|фоксур)(?=\s|$)/gi, '$1зарядний пристрій для акумуляторних батарей'],
    [/(^|\s)термо\s+(?:выключател\S*|вимикач\S*|реле)(?=\s|$)/gi, '$1термореле'],
    // 01.12.2026: GA4 10.11–01.12, Україна — «індикатор» без «напруги», «пвс», «кабель 10квт», «колодка»,
    // «конектори для віта пари», «DC на 16А» (автомат): раніше 0 результатів або HDMI / гучномовці / MC4
    [/^\s*(?:[иі]ндикатор\S*|сигнал[иі]затор\S*)\s*$/gi, 'вольтметр'],
    [/(^|\s)(?:пвс|ввг\S*|шввп|пвв)(?=\s|$)/gi, '$1кабель силовий'],
    [/(^|\s)кабел\S*\s+(?:на\s+|для\s+)?\d+(?:[.,]\d+)?\s*(?:квт|kw|кв)(?=\s|$)/gi, '$1кабель силовий'],
    [/(^|\s)(?:колодк\S*|клемник\S*|клемна\s+колодк\S*)(?=\s|$)/gi, '$1клеми'],
    [/(^|\s)(?:конектор\S*|коннектор\S*|джек\S*|штекер\S*)\s+(?:для\s+|на\s+)?(?:в[иі]т\S*\s+пар\S*|rj\s?-?45|utp|lan|інтернет\S*|интернет\S*)(?=\s|$)/gi, '$1rj45'],
    [/^(?!.*(?:блок|бж|живлен|питан|адаптер|кабел|ups|дбж|реле|сплітер|сплиттер|інжектор|инжектор))(.*(?:^|\s)dc(?:\s|$).*?(?:^|\s)(?:на\s+)?\d+\s*[аa](?=\s|$).*)$/i, function (m) { return /автомат/i.test(m) ? m : 'автоматичний вимикач ' + m; }],
    // 18.11.2026: кирилична «х» / «р» у характеристиках — «8х0.22», «авр 2р»; «gl inet» — бренд GL.iNet; «rj 45», «рж 45»
    [/(\d)\s*[хx]\s*(\d)/gi, '$1x$2'], [/(^|\s)([1-4])\s*р(?=\s|$)/gi, '$1$2p'], [/(^|\s)3\s*ф(?=\s|$)/gi, '$1 3 фази'],
    [/(^|\s)gl[\s.-]*i?net(?=\s|$)/gi, '$1gl.inet'], [/(^|\s)(?:rj|рж|rg)\s?-?\s?45(?=\s|$)/gi, '$1rj45'], [/(^|\s)li\s+time(?=\s|$)/gi, '$1litime'],
    [/^(?=.*(?:б[еи]спереб|безпереб|дбж|ибп|ібп|упс|ups|живлення|питание)).*$/i, function (m) { return m.replace(/(?:для|на|до)\s+(?:вай\s?-?фа[йяю]|wi-?fi)(?=\s|$)/i, 'для роутера'); }],
    [/(^|\s)(?:усилител[ья]|п[іо]дсил[юи]вач|повторител[ья]|репитер|репітер)\s+(?:сигнал[ау]\s+)?(?:wi-?fi|вай\s?-?фа[йя]|интернета|інтернету)(?=\s|$)/gi, '$1ретранслятор wi-fi'],
    [/(^|\s)(?:marsriva|марсрива|xoko|хоко|yepo)(?=\s|$)/gi, '$1дбж роутера'],
    [/(^|\s)(?:павер|power)\s+(?:банк|bank)(?=\s|$)/gi, '$1повербанк'], [/(^|\s)(?:вай\s?-?\s?фай|вай-фай)(?=\s|$)/gi, '$1 wi-fi'],
    // 18.11.2026: «7ач», «100 а·год», «100аг», «7а/ч» — у назвах латиницею «7Ah»; «12в» → «12v» (далі VOLT: 12v ↔ 12.8v)
    [/(\d)\s*(?:а\s*[·.\/]?\s*год|а\s*\/\s*ч|ач|аг|ah)(?=\s|$)/gi, '$1ah'], [/(\d)\s*(?:в|v)(?=\s|$)(?!\s+1(?:\s|$))/gi, '$1v'],
    // запит лише «напруга + ємність» («12в 7ач», «12v 100ah») — це акумулятор, а не ДБЖ «під АКБ 7Ah»
    [/^\s*(\d+(?:\.\d+)?v\s+\d+(?:\.\d+)?ah|\d+(?:\.\d+)?ah\s+\d+(?:\.\d+)?v)\s*$/i, 'акумулятор $1'],
    // 18.11.2026: «poe удлинитель / подовжувач / extender» — у назвах «PoE-розширювач» (з 18.11 всі розширювачі так), а «подовжувач» — це мережеві подовжувачі
    [/^(?=.*(?:poe|пое|поє|рое)).*$/i, function (m) { return m.replace(/(^|\s)(?:удлинител\S*|подовжувач\S*|продлител\S*)(?=\s|$)/gi, '$1розширювач'); }],
    // 16.11.2026: «gen 3», «ген 3» — у назвах Starlink «Gen3» разом
    [/(^|\s)(?:gen|ген)\s+([1-3])(?=\s|$)/gi, '$1gen$2'],
    // 23.11.2026: HDMI — розмовні запити (перевірено прогоном запитів з GA4 / Search Console)
    [/(^|\s)(?:армированн?\S*|бронированн?\S*|броньован\S*)/gi, '$1армований'],
    [/(^|\s)(?:влагозащищ\S*|вологозахищ\S*)/gi, '$1вологозахищений'],
    [/(^|\s)aoc(?=\s|$)/gi, '$1оптичний hdmi'],
    [/(^|\s)кабел\S*(?=.*(?:телев[иі]з|мон[иі]тор|проектор))/i, '$1кабель hdmi'],
    [/^(?=.*(?:hdmi|хдм[иі])).*$/i, function (s) {
      return s.replace(/(^|\s)хдм[иі](?=\s|$)/gi, '$1hdmi')
        .replace(/(^|\s)(?:телев[иі]зор\S*|мон[иі]тор\S*|проектор\S*)/gi, ' ')
        .replace(/(^|\s)(?:до|для|к|от|від|з|с)(?=\s|$)/gi, ' ')
        .replace(/(^|\s)(?:8k|8к)(?=\s|$)/gi, '$1 2.1').replace(/(^|\s)(?:4k|4к)(?=\s|$)/gi, ' ')
        .replace(/(^|\s)(?:гофр\S*|вуличн\S*|уличн\S*|(?:для\s+)?улиц\S*|надвір\S*)/gi, '$1армований')
        .replace(/(^|\s)(?:type[\s-]?c|тайп[\s-]?си|usb[\s-]?c)(?=\s|$)/gi, '$1usb-c')
        .replace(/(^|\s)(?:адаптер\S*|переходник\S*|перехідник\S*)/gi, '$1конвертер')
        .replace(/(^|\s)тюльпан\S*/gi, '$1av')
        .replace(/(^|\s)(?:extender|по\s+вит\S*(?:\s+пар\S*)?|вит(?:ой|ій|ая|а)\s+пар\S*)/gi, '$1подовжувач')
        .replace(/(^|\s)(?:перемикач\S*|переключател\S*)/gi, '$1комутатор')
        // число без одиниці — довжина: «hdmi 30» = 30 м (крім версій 1.4 / 2.0 / 2.1 і «1x4»)
        .replace(/(^|\s)(\d{1,3}(?:[.,]\d)?)(?=\s|$)(?!\s*(?:м|m|метр\S*|см|cm|mm|мм)(?:\s|$))/g, function (m, a, n) { return /^(?:1[.,]4|2[.,]0|2[.,]1)$/.test(n) ? m : a + n.replace(',', '.') + 'м'; })
        .replace(/\s+/g, ' ').trim();
    }],
    // 29.12.2026: «супутниковий інтернет / спутниковый интернет» — термінали Starlink
    [/(^|\s)(?:супутников|спутников)\S*\s+(?:інтернет|интернет)\S*/gi, '$1супутникова starlink'],
    // 23.11.2026: «тарілка / тарелка» — у магазині це Starlink
    [/(^|\s)тар[іе]лк\S*/gi, '$1starlink'],
    // 23.11.2026: розмовні запити про аксесуари Starlink (перевірено прогоном запитів з GA4 / Search Console)
    [/^(?=.*(?:starlink|старл[іи]н)).*$/i, function (s) {
      var x = s
        .replace(/(^|\s)(?:v|в)\s?2(?=\s|$)/gi, '$1gen2')
        // 07.12.2026: «в5», «v 5» — Starlink V5 (у назвах дата-кабелів Gen3/Mini і конекторів Gen3 — «V5», підтверджено виробником)
        .replace(/(^|\s)(?:v\s?5|в5)(?=\s|$)/gi, '$1v5')
        .replace(/(^|\s)(?:актуатор|актуейтор)\S*/gi, '$1gen2')
        .replace(/(^|\s)стандарт\S*(?!\s*-?\s*4)/gi, '$1standard')
        .replace(/(^|\s)(?:3|3-?(?:го|є)|трет\S*)\s+поко?л\S*/gi, '$1gen3')
        .replace(/(^|\s)(?:2|2-?(?:го|е)|друг\S*|втор\S*)\s+поко?л\S*/gi, '$1gen2')
        .replace(/(^|\s)(?:удлинител\S*|подовжувач\S*)/gi, '$1кабель')
        .replace(/(^|\s)(?:вит(?:а|ая|ую|у)\s+пар\S*|патч[\s-]?корд\S*)/gi, '$1дата кабель')
        .replace(/(^|\s)(?:зарядк\S*|бп|блок\S*\s+(?:питани\S*|живленн\S*))(?=\s|$)/gi, '$1живлення')
        // 01.12.2026: повербанк + Starlink — і кабелі Type-C/DC (живлення від USB-C повербанка), і повербанки для Mini (Choetech B901): SYN slpowerbank
        .replace(/(^|\s)(?:(?:від|от|з|с)\s+)?(?:повербанк\S*|павербанк\S*|power\s?bank\S*)/gi, '$1slpowerbank')
        .replace(/(^|\s)(?:тайп|тип)[\s-]?(?:си|с|c)(?=\s|$)/gi, '$1type-c')
        .replace(/(^|\s)(?:(?:від|от)\s+)?12\s?(?:v|в|вольт\S*)(?=\s|$)/gi, '$1живлення')
        .replace(/(^|\s)стекл\S*/gi, '$1скло').replace(/(^|\s)крыш\S*/gi, '$1дах')
        .replace(/(^|\s)pipe(?=\s|$)/gi, '$1трубу')
        .replace(/(^|\s)(?:тримач|держател|холдер|holder|кріпленн?|крепл)\S*/gi, '$1кріплення');   // 27.11.2026: «тримач для старлінка»
      // «lan / ethernet порт» — це дата-кабель (але не кабель 2 в 1 і не адаптер Gen2)
      if (!/(?:^|\s)(?:dc|2\s?в\s?1|2в1|живлен\S*|питан\S*|адаптер\S*|adapter)(?=\s|$)/i.test(x))
        x = x.replace(/(^|\s)(?:lan|лан|ethernet|езернет|ethernet-?кабель|інтернет\S*|интернет\S*)(?:\s+(?:порт\S*|port|кабель|cable))?(?=\s|$)/gi, '$1дата кабель');
      return x;
    }],
    // 23.11.2026: «mini x» / «міні х» (Starlink Mini X) без коду моделі → starlink mini. Код зарядного Power Queen …-MINI-X пишуть через дефіс — його не чіпаємо
    [/^(?!.*(?:queen|bcha|p24v|-[xх]\b)).*$/i, function (s) {
      return s.replace(/(^|\s)(?:(?:starlink|старл[іи]нк)\s+)?(?:mini|міні|мини)\s+[xх](?=\s|$)/gi, '$1starlink mini');
    }],
    // 23.11.2026: нові назви Starlink — «Standard 4 / 4X», «V4», «Rev4» = антена Gen3; «Mini X» = Mini; «Standard Actuated» = Gen2
    [/^(?=.*(?:starlink|старл[іи]н|тар[іе]лк)).*$/i, function (s) {
      return s.replace(/(^|\s)(?:standard|стандарт|стандард)\s?-?\s?4\s?[xх]?(?=\s|$)/gi, '$1gen3')
        .replace(/(^|\s)(?:v4|в4|rev\s?4|рев\s?4)(?=\s|$)/gi, '$1gen3')
        .replace(/(^|\s)(mini|міні|мини)\s?-?\s?[xх](?=\s|$)/gi, '$1mini')
        .replace(/(^|\s)(?:standard\s+)?(?:actuated|актуейтед|актуатед)(?=\s|$)/gi, '$1gen2');
    }],
    [/(?:^|\s)(?:акб|акум\S*|аккум\S*|батаре\S*|живлення|питание)\s+(?:для|на)\s+(роутер\S*|маршрутизатор\S*|модем\S*|onu|ону|термінал\S*)/i, ' дбж для $1'],
    // «2в1», «3 in 1» — як у назвах: «2 в 1»
    [/(^|[^0-9])([2-9])\s*(?:в|in|v)\s*1(?![0-9])/gi, '$1$2 в 1'],
    // 11.11.2026: «камера з сім картою», «роутер під симку», «sim» — у назвах це «4G»
    [/(^|\s)(?:(?:з|с|із|під|под)\s+)?(?:сім|сим|sim)(?:[\s-]?карт[а-яіїєґ]*|к[а-яіїєґ]*)?(?=\s|$)/gi, '$1 4g'],
    // «відеодомофон 7 дюймів» — у назвах «7"», лапки при розборі зникають
    [/(\d)\s*(?:дюйм[а-яіїєґ]*|inch(?:es)?)(?=\s|$)/gi, '$1'],
    // 11.11.2026: «камера 360» — поворотна; «камера 2К / 4К» — у назвах це 4 / 8 Мп (лише в запитах про камери)
    [/^(?=.*(?:камер|kamer|camera)).*$/i, function (s) {
      return s.replace(/(^|\s)360\s*(?:°|градус[а-яіїєґ]*)?(?=\s|$)/gi, '$1поворотна')
        .replace(/(^|\s)2\s?[kк](?=\s|$)/gi, '$14мп').replace(/(^|\s)4\s?[kк](?=\s|$)/gi, '$18мп');
    }],
    // 23.11.2026: домофонія та контроль доступу (перевірено прогоном запитів з GA4 / Search Console і типових запитів покупців)
    // «кодонаборная панель» — це кодова клавіатура
    [/(^|\s)(?:кодонабор|кодонабірн)\S*(?:\s+панел\S*)?/gi, '$1кодова клавіатура'],
    // «вызывная панель», «панель виклику», «панель домофона» — у назвах «Відеопанель»; «Панель для врізного монтажу» — аксесуар.
    // Аксесуари й комплекти не чіпаємо: там у назвах «для панелей виклику» / «домофон + відеопанель»
    [/^(?!.*(?:козыр|козир|коробк|кронштейн|рамк|кріплен|крепл|бокс|підставк|подставк|модул|комплект|набор|набір|kit))(?=.*панел).*$/i, function (s) {
      var x = s.replace(/(^|\s)(?:вызывн|викликн|викличн|вызывающ)\S*\s+панел\S*|(^|\s)панел\S*\s+(?:вызова|виклику)(?=\s|$)/gi, function (m, a, b) { return (a || b || '') + 'відеопанель'; });
      if (!/(?:відеопанел|видеопанел|домофон)/i.test(x)) return x;
      x = x.replace(/(^|\s)(?:уличн|вуличн|наружн|зовнішн)\S*/gi, ' ');   // панелі всі вуличні
      // «панель домофона», «видеопанель для домофона» — сама панель (а «домофон с панелью» — комплект, його не чіпаємо)
      if (/^\s*(?:ip[\s-]*)?(?:відеопанел|видеопанел|панел)/i.test(x))
        x = x.replace(/^\s*(ip[\s-]*)?(?:відеопанел|видеопанел|панел)\S*/i, function (m, ip) { return (ip ? 'ip ' : '') + 'відеопанель'; })
          .replace(/(^|\s)(?:(?:для|до|от|від|к)\s+)?(?:видео|відео)?домофон\S*/gi, ' ');
      x = x.replace(/(^|\s)(?:с|з|із|зі|со)\s+(?:карт|ключ|считыват|зчитувач|rfid)\S*/gi, '$1зчитувачем');
      return x.replace(/\s+/g, ' ').trim();
    }],
    // «домофон с камерой» — відеодомофон; «(дверной) звонок с камерой» — відеодзвінок
    [/(^|\s)(?:видео|відео)?домофон\S*\s+(?:с|з|із|зі|со)\s+(?:камер|видео|відео)\S*/gi, '$1відеодомофон'],
    [/(^|\s)(?:дверн\S*\s+)?(?:звонок|дзвінок|дзвоник)\s+(?:с|з|із|зі|со)\s+(?:камер|видео|відео)\S*/gi, '$1відеодзвінок'],
    // «монитор домофона», «внутренний блок домофона» — сам відеодомофон (абонентський пристрій)
    [/(^|\s)(?:монитор\S*|монітор\S*|(?:внутренн|внутрішн|квартирн|абонентск|абонентськ)\S*\s+(?:блок|устройств|пристр|монитор|монітор)\S*)\s+(?:(?:для|до)\s+)?(?:видео|відео)?домофон\S*/gi, '$1відеодомофон'],
    // домофони брендів, яких у нас немає, — показуємо відеодомофони (лише запит «бренд» або «бренд домофон»)
    [/^\s*(?:(?:видео|відео)?домофон\S*\s+)?(?:tantos|тантос|commax|коммакс|kocom|коком|neolight|неолайт)(?:\s+(?:видео|відео)?домофон\S*)?\s*$/i, 'відеодомофон'],
    // «ключ / таблетка / считыватель для домофона» — у назвах ключів і зчитувачів слова «домофон» немає
    [/^(?=.*(?:ключ|таблетк|считыват|зчитувач|ридер|рідер)).*$/i, function (s) {
      return s.replace(/(^|\s)(?:для|до|от|від|на|к)\s+(?:видео|відео)?домофон\S*/gi, ' ')
        .replace(/((?:ключ|таблетк|считыват|зчитувач|ридер|рідер)\S*)\s+(?:видео|відео)?домофон\S*/gi, '$1').replace(/\s+/g, ' ').trim();
    }],
    // «карточка доступа» — у назвах «Картка доступу» (не «Ключ»); «карточка памяти» не чіпаємо
    [/^(?!.*(?:памят|пам'ят|памʼят|sd|флеш)).*$/i, function (s) { return s.replace(/(^|\s)карточк\S*/gi, '$1картка'); }],
    // «умный / смарт замок», «smart lock» — у назвах «Замок біометричний автономний», «Замок електромеханічний автономний з Bluetooth»
    [/(^|\s)(?:умн|розумн|смарт|smart)\S*\s+(?:замок|замки|замка|замків|lock)(?=\s|$)/gi, '$1замок автономний'],
    [/(^|\s)(?:замок|замки|lock)\s+(?:умн|розумн|смарт|smart)\S*/gi, '$1замок автономний'],
    [/(^|\s)face\s?-?id(?=\s|$)/gi, '$1розпізнаванням облич'],
    // «открыть ворота / замок с телефона» — у назвах «з Wi-Fi»
    [/^(?=.*(?:ворот|воріт|замо?к|двер|калит|хвірт)).*$/i, function (s) { return s.replace(/(^|\s)(?:с|з|із|со|через)\s+(?:телефон|смартфон|мобильн|мобільн)\S*/gi, '$1wifi'); }],
    // «нормально открытая» — у назвах защіпок «NO» окремим словом («NC» — по-різному: «ES-150NC», «YB-150+ NC», тому його не чіпаємо)
    [/(^|\s)нормально\s*-?\s*(?:открыт|відкрит|відчинен)\S*/gi, '$1no'],
    // «кнопка открытия двери» — кнопка виходу (а не датчик відчинення)
    [/(^|\s)кнопк\S*\s+(?:для\s+)?(?:открыт|открыван|відкрит|відкриван|відчин)\S*(?:\s+(?:двер|замк|калитк|хвіртк)\S*)?/gi, '$1кнопка виходу'],
    // «рамка / арка металлодетектора» — арочний металодетектор
    [/^(?=.*(?:металл?о?детект|металл?о?[иі]скат|металошукач)).*$/i, function (s) { return s.replace(/(^|\s)(?:рамк|рамочн|арк[аиу]|арочн)\S*/gi, '$1арочний'); }],
    // «кабельный переход» (для дверей) — гнучкий перехід
    [/(^|\s)(?:кабельн\S*\s+переход\S*|переход\S*\s+кабельн\S*)/gi, '$1гнучкий перехід'],
    // «умный дом» — категорія «Розумний дім»; «tuya розетка / реле / вимикач» — у назвах «Розумна розетка / Розумне реле» (слова Tuya там немає)
    [/^\s*(?:умн|розумн|смарт|smart)\S*\s+(?:дом|дома|дім|home)\s*$/i, 'розумний дім'],   // лише сам запит: «умный дом ajax» — це Ajax
    [/^(?=.*(?:розетк|реле|вимикач|выключат|автомат)).*$/i, function (s) { return s.replace(/(^|\s)(?:tuya|туя|туйя)(?=\s|$)/gi, '$1розумна'); }],
    // 23.11.2026: сигналізація (перевірено прогоном запитів з GA4 / Search Console)
    // моделі Ajax кирилицею чи окремими словами: «дор протект», «моушн протект», «хоум сирен», «спейс контрол» → як у назвах
    [/(^|\s)(?:door|дор|двер)\s?-?\s?(?:protect|протект)(?=\s|$)/gi, '$1doorprotect'],
    [/(^|\s)(?:motion|мо[уо]?ш[еи]?н|мотион|мотіон|моушен)\s?-?\s?(?:protect|протект)(?=\s|$)/gi, '$1motionprotect'],
    [/(^|\s)(?:motion|мо[уо]?ш[еи]?н|мотион|мотіон|моушен)\s?-?\s?(?:cam|кам|камера)(?=\s|$)/gi, '$1motioncam'],
    [/(^|\s)(?:fire|файр|фаер|фаєр)\s?-?\s?(?:protect|протект)(?=\s|$)/gi, '$1fireprotect'],
    [/(^|\s)(?:leaks?|ли[кц]с|лікс|лiкс)\s?-?\s?(?:protect|протект)(?=\s|$)/gi, '$1leaksprotect'],
    [/(^|\s)(?:glass|гласс?)\s?-?\s?(?:protect|протект)(?=\s|$)/gi, '$1glassprotect'],
    [/(^|\s)(?:combi|комби|комбі)\s?-?\s?(?:protect|протект)(?=\s|$)/gi, '$1combiprotect'],
    [/(^|\s)(?:home|хоум|хом)\s?-?\s?(?:siren|сирен\S*)(?=\s|$)/gi, '$1homesiren'],
    [/(^|\s)(?:street|стр[иі]т)\s?-?\s?(?:siren|сирен\S*)(?=\s|$)/gi, '$1streetsiren'],
    [/(^|\s)(?:space|спейс|спэйс)\s?-?\s?(?:control|контрол\S*)(?=\s|$)/gi, '$1spacecontrol'],
    [/(^|\s)(?:starter|стартер)\s?-?\s?(?:kit|кит|кіт)(?=\s|$)/gi, '$1starterkit'],
    [/(^|\s)(?:double|дабл)\s?-?\s?(?:button|баттон|батон)(?=\s|$)/gi, '$1doublebutton'],
    [/(^|\s)(?:water|вот[еэ]р)\s?-?\s?(?:stop|стоп)(?=\s|$)/gi, '$1waterstop'],
    [/(^|\s)(ajax|аякс)\s+systems?(?=\s|$)/gi, '$1$2'],
    // недописане «сигналы…» (GA4: «Сигналы» → «Сигналыза» → «Сигналызацыя») — це сигналізація, а не ретранслятор сигналу
    [/^\s*сигналы(?:з\S*)?\s*$/i, 'сигналізація'],
    // «охранный датчик», «датчики охоронної сигналізації» — це самі датчики, а не сигнальний кабель / хаб «з підтримкою датчиків»
    [/^(?=.*(?:охран|охорон|сигнал))\s*(?:(?:охранн|охоронн)\S*\s+)?(датчик\S*|извещател\S*|сповіщувач\S*)(?:\s+(?:для\s+)?(?:охранн\S*|охоронн\S*))?(?:\s+(?:сигнализ\S*|сигналіз\S*))?\s*$/i, '$1 охоронний'],
    [/(^|\s)(?:охранн|охоронн)\S*\s+(датчик\S*|извещател\S*|сповіщувач\S*)(?=\s|$)/gi, '$1$2'],
    // «сигнализация на дверь / окно» — датчик відчинення
    [/^\s*(?:сигнал\S*)\s+(?:на|для)\s+(?:двер\S*|окн\S*|окон|вікн\S*|вікон|ворот\S*)\s*$/i, 'датчик відчинення'],
    // «захист від протікання», «защита от протечек» — датчики затоплення (крани WaterStop і «антипотоп» — у назвах «перекриття води»)
    [/(^|\s)(?:защит\S*|захист\S*)\s+(?:от|від)\s+(?:протеч\S*|протікан\S*|потоп\S*|затоп\S*)/gi, '$1датчик затоплення'],
    // «хаб2» → «хаб 2»; «дабл дек» — StreetSiren DoubleDeck
    [/(^|\s)(хаб|hub)(\d)(?=\s|$)/gi, '$1$2 $3'], [/(^|\s)(?:double|дабл)\s?-?\s?(?:deck|дек)(?=\s|$)/gi, '$1doubledeck'],
    // у сигналізації «пульт» — це брелок (у каталозі «Пульт керування» — клавіатура PTZ-камер)
    [/^(?=.*(?:сигнал|ajax|аякс|охран|охорон|u-?prox)).*$/i, function (s) { return s.replace(/(^|\s)пульт(?:а|ы|и|ик|ики|ом)?(?=\s|$)/gi, '$1брелок'); }],
    // «датчик / сирена для улицы» — вуличні
    [/^(?=.*(?:датчик|сирен|клавиатур|клавіатур|извещател|сповіщувач)).*$/i, function (s) { return s.replace(/(^|\s)(?:для|на)\s+(?:улиц\S*|вулиц\S*)(?=\s|$)/gi, '$1вуличний'); }],
    // «датчик ajax на дверь» — датчики відчинення (DoorProtect у назві без «дверей»); лише в запитах про датчики, не про доводчики
    [/^(?=.*(?:датчик|геркон|извещател|сповіщувач)).*$/i, function (s) { return s.replace(/(^|\s)(?:на|для)\s+(?:двер\S*)(?=\s|$)/gi, '$1відчинення'); }],
    // «газовый датчик» — датчик газу (лише поруч із «датчик»: «газовий котел» — це про живлення котла)
    [/(^|\s)(?:газов\S*\s+(датчик\S*|сигнализатор\S*|сигналізатор\S*)|(датчик\S*|сигнализатор\S*|сигналізатор\S*)\s+газов\S*)(?=\s|$)/gi, function (m, a, d1, d2) { return a + (d1 || d2) + ' газу'; }],
    // «магнитоконтакт на металл» — у назвах «на металеві поверхні»
    [/^(?=.*(?:магнит|магніт|геркон|смк|датчик)).*$/i, function (s) { return s.replace(/(^|\s)(?:металл\S*|металич\S*|металев\S*|металіч\S*)(?=\s|$)/gi, '$1металеві'); }],
    // «комплект ajax с камерой» — StarterKit Cam
    [/^(?=.*(?:ajax|аякс))(?=.*(?:комплект|набор|набір|kit|кит|сигнализ|сигналіз)).*$/i, function (s) { return s.replace(/(^|\s)(?:с|з|із)\s+(?:камер\S*|фотокамер\S*)(?=\s|$)/gi, '$1cam'); }],
    // «охрана периметра», «периметральная сигнализация» — ІЧ-бар'єри та вібраційно-оптичні прилади (у їхніх назвах немає «охорона / сигналізація»)
    [/^(?=.*периметр).*$/i, function (s) { return s.replace(/(^|\s)(?:сигнализ\S*|сигналіз\S*|охран\S*|охорон\S*|защит\S*|захист\S*)(?=\s|$)/gi, ' '); }],
    // «муляж сигнализации» — муляжі пристроїв сигналізації
    [/(^|\s)(муляж\S*)\s+(?:сигнализ\S*|сигналіз\S*|охран\S*|охорон\S*)(?=\s|$)/gi, '$1$2'],
    // «сигнализация для гаража / офиса / склада» — місце не уточнює товар (квартира, дача, будинок — уже в STOP)
    [/^(?=.*(?:сигнал|охран|охорон)).*$/i, function (s) {
      return s.replace(/(^|\s)(?:для|на|в|у)\s+(?:гараж\S*|офис\S*|офіс\S*|магазин\S*|склад\S*|сара[яйю]\S*|комор\S*|подвал\S*|підвал\S*|котедж\S*|коттедж\S*|хат\S*|дачн\S*)(?=\s|$)/gi, ' ');
    }],
    // 23.11.2026: відеоспостереження (перевірено прогоном запитів з GA4 / Search Console)
    // недописане «каме», «cam» у рядку пошуку — це камера, а не «датчик руху з камерою» / «PIR Cam»
    [/^\s*(?:каме?р?|came?r?)\s*$/i, 'камера'],
    // «відео ресторатор», «видео регистратор» (окремим словом) — відеореєстратор
    [/(^|\s)(?:відео|видео)\s*-?\s*(?:р[еє]+стор\S*|рег[иі]стр\S*|ре[єе]стр\S*)/gi, '$1відеореєстратор'],
    // «відеосервер», «ip видеосервер» — у назвах «Сервер керування … для системи відеоспостереження» («сервер» сам по собі — ще й серверні полиці)
    [/(^|\s)(?:(?:ip|іп|сетев\S*|мережев\S*)[\s-]+)?в[иі]деосервер\S*(?:\s+(?:для|под|під)\s+(?:(?:ip|іп)\s+)?(?:відео|видео)?камер\S*)?/gi, '$1сервер відеоспостереження'],
    // «нагрудна / боді камера», «камера на одяг» — у назвах «Нагрудний відеореєстратор»
    [/(^|\s)(?:нагрудн\S*|нательн\S*|натільн\S*|боди|боді|body)\s*-?\s*(?:камер\S*|cam\S*)/gi, '$1нагрудний відеореєстратор'],
    [/(^|\s)(?:відео|видео)?камер\S*\s+(?:на|для)\s+(?:одежд\S*|одяг\S*|форм[уиі]|груд\S*)/gi, '$1нагрудний відеореєстратор'],
    // «xvr» окремим словом — гібридний відеореєстратор (раніше першими йшли гібридні інвертори)
    [/(^|\s)(?:xvr|хвр)(?=\s|$)/gi, '$1гібридний відеореєстратор'],
    // «hd-cvi», «hd tvi», «турбо hd» — у назвах HDCVI / HDTVI разом
    [/(^|\s)hd[\s-]?cvi(?=\s|$)/gi, '$1hdcvi'], [/(^|\s)hd[\s-]?tvi(?=\s|$)/gi, '$1hdtvi'], [/(^|\s)(?:turbo|турбо)[\s-]?hd(?=\s|$)/gi, '$1hdtvi'],
    [/(^|\s)(?:лайт|light)[\s-]?в[иі]ж[еи]?н\S*/gi, '$1light vision'],
    // «флешка / hdd / монітор для камери (реєстратора, відеоспостереження)» — у назвах накопичувачів і моніторів цього немає
    [/^(?=.*(?:флешк|карт\S*\s+пам|карточк|micro\s?sd|микро\s?сд|мікро\s?сд|(?:^|\s)(?:sd|сд)(?:\s|$)|hdd|хдд|жестк|жорстк|диск|вінчест|винчест|монитор|монітор)).*$/i, function (s) {
      return s.replace(/\s+(?:для|под|під|на|в|до)\s+(?:(?:ip|іп|айпи|аналогов\S*|відео|видео|вулич\S*|улич\S*)\s+)?(?:відеокамер\S*|видеокамер\S*|камер\S*|регистр\S*|реєстр\S*|видеорегистр\S*|відеореєстр\S*|нвр|nvr|dvr|двр|видеонаблюд\S*|відеоспостереж\S*|відеонагляд\S*)(?:\s+(?:видеонаблюд\S*|відеоспостереж\S*|наблюд\S*))?/gi, ' ').replace(/\s+/g, ' ').trim();
    }],
    // «коробка для камери» — монтажні / розподільні коробки (категорія «Монтажні коробки»; у назвах «для камери» немає)
    [/^(?=.*(?:коробк|бокс|распаеч|распред|розподіл|монтажн)).*$/i, function (s) {
      return s.replace(/(^|\s)(?:для|под|під)\s+(?:(?:ip|відео|видео|вулич\S*|улич\S*)\s+)?(?:відеокамер\S*|видеокамер\S*|камер\S*)(?:\s+(?:видеонаблюд\S*|відеоспостереж\S*|наблюд\S*))?/gi, '$1монтажна');
    }],
    // «кабель для камер / відеоспостереження»: для IP — вита пара, інакше — коаксіальний (комбінований RG-59+2x0.5)
    [/^(?=.*(?:кабел|провод|провід|дріт|вит\S*\s+пар)).*$/i, function (s) {
      var re = /(^|\s)(?:для|под|під|до|на)\s+(?:(?:ip|іп|айпи|айпі|poe|пое|поє|аналогов\S*|вулич\S*|улич\S*|наруж\S*)\s+)?(?:відеокамер|видеокамер|камер|видеонаблюд|відеоспостереж|відеонагляд|cctv)\S*(?:\s+(?:видеонаблюд|відеоспостереж|наблюд)\S*)?/i;
      if (!re.test(s)) return s;
      var ip = /(?:^|\s)(?:ip|іп|айпи|айпі|poe|пое|поє|цифров\S*)(?=\s|$)/i.test(s);
      var x = s.replace(re, ' ');
      if (!/коакс|rg|вит|utp|ftp|hdmi|хдм|живлен|питан|сигнальн|оптич/i.test(x)) x = x.replace(/(^|\s)(?:кабел\S*|провод\S*|провід\S*|дріт\S*)/i, ip ? '$1кабель вита пара' : '$1кабель коаксіальний');
      return x.replace(/(^|\s)(?:ip|іп|айпи|айпі|poe|пое|поє|аналогов\S*)(?=\s|$)/gi, ' ').replace(/\s+/g, ' ').trim();
    }],
    // «rg-6» — у нас RG-660 / RG-690 (1.2 мм)
    [/(^|\s)rg[\s-]?6u?(?=\s|$)/gi, '$1коаксіальний 1.2мм'],
    // «комплект / система відеоспостереження» — з 23.11.2026 є готові комплекти (/komplekty-videonahliadu/), у назвах «Комплект IP-відеонагляду»;
    // «на 4 камери» лишається в запиті — збігається з «на 4 камери» в назвах комплектів
    [/(^|\s)(?:комплект\S*|набор\S*|набір\S*|систем[аиуы]|kit)\s+(?:(?:ip|wifi|wi-fi)\s+)?(?:видео|відео)\s*-?\s*(?:наблюд\S*|спостереж\S*|нагляд\S*)/gi, '$1комплект відеонагляду'],
    // «комплект домофона / набір відеодомофона» — з 23.11.2026 є комплекти KIT-DOM (/komplekty-videodomofoniv/2311/), у назвах «Комплект відеодомофона»
    [/(^|\s)(?:комплект\S*|набор\S*|набір\S*|kit)\s+(?:ip\s+)?(?:в[іи]део)?\s*-?\s*домофон\S*/gi, '$1комплект відеодомофона'],
    // «підсилювач відеосигналу» — це подовжувач, а не аудіопідсилювач
    [/(^|\s)(?:усилител\S*|п[іо]дсил[юи]вач\S*)\s+(?:відео|видео)\s*-?\s*сигнал\S*/gi, '$1подовжувач відеосигналу'],
    // запити про саму камеру (не про кронштейн, датчик з камерою тощо)
    [/^(?=.*(?:камер|kamer|camera))(?!.*(?:датчик|руху|движ|motion|кронштейн|кріплен|крепл|короб|бокс|кожух|прожектор|пульт|домофон|муляж|сигнал|тестер|кабел|док|нагрудн|кейс|чохол|чехол|решітк|решетк|штатив)).*$/i, function (s) {
      // «вулична / бездротова камера», «камера на батарейках» — відеокамера (інакше першими «вуличний датчик руху з камерою»)
      if (/(?:вулич|улич|наруж|зовніш|бездрот|беспровод|батарейк)/i.test(s)) s = s.replace(/(^|\s)(?:камер|kamer|camera)\S*/gi, '$1відеокамера');
      return s.replace(/(^|\s)(?:бездротов\S*|беспроводн\S*)/gi, '$1wifi')
        .replace(/(^|\s)батарейк\S*/gi, '$1акумулятор')
        // «огляд 180°» — панорамна (а не об'єктив …-180mm)
        .replace(/(^|\s)(?:(?:обзор\S*|огляд\S*|кут\S*|угол\S*)\s+)?180\s*(?:°|градус\S*)?(?=\s|$)/gi, '$1панорамна')
        // «кольорова вночі», «цветная ночью» — ColorVu / Full Color
        .replace(/(^|\s)(?:кольоров\S*|цветн\S*)(\s+\S*камер\S*)?\s+(?:вноч[іи]|ночь[юі]|ночн\S*|нічн\S*|у?\s*темряв\S*|в\s+темнот\S*)(?:\s+(?:видени\S*|бачен\S*))?(?=\s|$)/gi, '$1fullcolor$2');
    }],
    // 23.11.2026: мережа, кабелі, шафи, звук (перевірено прогоном запитів по категоріях і регресією по GA4)
    // «tp-link» інакше ділиться на «tp» + «link» і знаходить E-LINK; «u-poe» (Ubiquiti) — PoE-інжектор; «access point»
    [/(^|\s)(?:tp[\s-]?link|тп[\s-]?л[иі]нк)(?=\s|$)/gi, '$1tplink'], [/(^|\s)d[\s-]link(?=\s|$)/gi, '$1dlink'],
    [/(^|\s)(?:(?:ubiquiti|юбикити|unifi)\s+)?u-?poe\+*(?=\s|$)/gi, '$1poe інжектор'], [/(^|\s)access\s+points?(?=\s|$)/gi, '$1точка доступу'],
    // «хаб / розгалужувач для інтернету» — комутатор (а не Ajax Hub і не HDMI-розгалужувач)
    [/^(?!.*(?:hdmi|хдм|poe|пое|поє)).*$/i, function (s) {
      if (!(/(?:^|\s)(?:хаб\S*|hub)(?=\s|$)/i.test(s) && /(?:интернет|інтернет|сет[еи]в|мереж|lan|лан|ethernet|езернет|rj45|порт)/i.test(s)) &&
          !(/(?:^|\s)(?:разветвит|розгалуж|разделит|розділ)/i.test(s) && /(?:интернет|інтернет|lan|лан|ethernet|езернет|rj45)/i.test(s))) return s;
      return s.replace(/(^|\s)(?:хаб\S*|hub|разветвит\S*|розгалуж\S*|разделит\S*|розділ\S*)/gi, '$1комутатор')
        .replace(/(^|\s)(?:(?:для|на|до)\s+)?(?:интернет\S*|інтернет\S*|сет[еи]в\S*|мереж\S*|lan|лан|ethernet|езернет)(?=\s|$)/gi, ' ');
    }],
    // комутатор «для камер / відеоспостереження» — PoE-комутатор; «на DIN-рейку» — промисловий
    [/^(?=.*(?:комутатор|коммутатор|св[иі]т?ч|switch)).*$/i, function (s) {
      return s.replace(/(^|\s)(?:(?:для|под|під|до)\s+)?(?:ip[\s-]?)?(?:камер\S*|видеокамер\S*|відеокамер\S*|видеонаблюд\S*|відеоспостереж\S*|відеонагляд\S*|cctv)(?:\s+(?:видеонаблюд\S*|відеоспостереж\S*|відеонагляд\S*))?(?=\s|$)/gi, '$1poe')
        .replace(/(^|\s)(?:(?:на|под|під)\s+)?(?:din|дин)[\s-]?(?:рейк\S*)?(?=\s|$)/gi, '$1промисловий');
    }],
    // роутери, точки доступу: «вуличний» — у назвах «зовнішній / зовнішня»; 3G-роутерів немає — 4G (вони й 3G)
    [/^(?=.*(?:роутер|рутер|раутер|маршрутиз|модем|router|точк\S*\s+доступ)).*$/i, function (s) {
      return s.replace(/(^|\s)(?:уличн|наружн|вуличн|зовнішн|outdoor)\S*/gi, '$1зовнішній').replace(/(^|\s)3g(?=\s|$)/gi, '$14g');
    }],
    // «wifi карта / приймач для ПК» — адаптер Wi-Fi
    [/^(?=.*(?:wi-?fi|вай\s?-?фай|вайфай))(?=.*(?:адаптер|карт|плат|при[её]мник|приймач|свисток))(?=.*(?:пк|pc|компьютер|комп'ютер|ноутбук|usb|pci)).*$/i, function (s) {
      return s.replace(/(^|\s)(?:карт\S*|плат\S*|при[её]мник\S*|приймач\S*|свисток\S*)/gi, '$1адаптер')
        .replace(/(^|\s)(?:(?:для|до|на)\s+)?(?:пк|pc|компьютер\S*|комп'ютер\S*|ноутбук\S*)(?=\s|$)/gi, ' ');
    }],
    // PoE: «poe адаптер» — інжектор; «poe розгалужувач / разветвитель» — сплітер
    [/^(?=.*(?:poe|пое|поє|рое)).*$/i, function (s) {
      if (!/(?:сплит|сплiт|спліт|splitter|type|тайп|usb|вих[іо]д)/i.test(s)) s = s.replace(/(^|\s)адаптер\S*/gi, '$1інжектор');
      return s.replace(/(^|\s)(?:розгалужувач\S*|разветвител\S*|разделител\S*)/gi, '$1сплітер');
    }],
    // «конвертер оптика — вита пара» — медіаконвертер
    [/^(?=.*(?:конвертер|преобразовател|перетворювач))(?=.*(?:оптик|оптич|волок|sfp|fiber))(?!.*(?:hdmi|хдм)).*$/i, 'медіаконвертер'],
    // «кабель для камер / відеоспостереження»: для IP / PoE — вита пара, інакше вита пара або коаксіальний
    [/^(?!.*(?:hdmi|хдм|живлен|питан)).*$/i, function (s) {
      return s.replace(/(^|\s)(?:кабел\S*|провод\S*|дріт|шнур\S*)\s+(?:(?:для|под|під|до)\s+)?(ip[\s-]?|poe\s+)?(?:камер\S*|видеокамер\S*|відеокамер\S*|видеонаблюд\S*|відеоспостереж\S*|відеонагляд\S*)(?:\s+(?:видеонаблюд\S*|відеоспостереж\S*|відеонагляд\S*))?(?=\s|$)/gi,
        function (m, a, ip) { return a + (ip || /(?:^|\s)(?:ip|poe)(?=\s|$)/i.test(s) ? 'кабель вита пара' : 'відеокабель'); });
    }],
    // «кабель для інтернету 3 м», «шнур lan 5м» — короткий готовий кабель — патч-корд (не бухта 305 м)
    [/^(?=.*(?:интернет|інтернет|lan|лан|ethernet|езернет|сет[еи]в|мереж|rj45|utp|утп))(?=.*(?:кабел|шнур|провод))(?!.*(?:вит\S*\s+пар|бухт|котушк|катушк|305|hdmi|хдм|живлен|питан|starlink|старл)).*$/i, function (s) {
      var m = s.match(/(?:^|\s)(\d{1,2}(?:[.,]\d)?)\s*(?:м|m|метр\S*)(?=\s|$)/i);
      if (m && parseFloat(m[1].replace(',', '.')) <= 50) return s.replace(/(^|\s)(?:кабел\S*|шнур\S*|провод\S*)/i, '$1патч-корд');
      return s.replace(/(^|\s)шнур\S*/i, '$1патч-корд');   // «шнур для інтернету» — теж готовий кабель
    }],
    // вита пара: «вулична / з тросом / мідь» — як у назвах (Outdoor / трос / CU / CCA)
    [/^(?=.*(?:вит\S*\s+пар|витух|utp|ftp|утп|фтп|cat\s?5|cat\s?6|кат\s?5|кат\s?6))(?!.*(?:hdmi|хдм)).*$/i, function (s) {
      return s.replace(/(^|\s)(?:уличн|наружн|вуличн|зовнішн|надвірн)\S*/gi, '$1outdoor').replace(/(^|\s)(?:внутрен|внутрішн)\S*/gi, '$1indoor')
        .replace(/(^|\s)(?:(?:с|з|із|на)\s+)?трос\S*/gi, '$1трос').replace(/(^|\s)(?:медн\S*|медь|мідн\S*|мідь)(?=\s|$)/gi, '$1cu')
        .replace(/(^|\s)(?:омедн\S*|алюмин\S*|алюмін\S*)/gi, '$1cca');
    }],
    // інструмент: «обжимка / тестер для витої пари» — для RJ-45 / кабелю; «монтажний монітор» — тестер камер
    [/^(?=.*(?:обжим|кримп|клещ|кліщ|обтиск)).*$/i, function (s) { return s.replace(/(^|\s)(?:вит\S*\s+пар\S*|витух\S*|utp|lan|интернет\S*|інтернет\S*|кабел\S*)/gi, '$1rj45'); }],
    [/^(?=.*(?:тестер|tester)).*$/i, function (s) { return s.replace(/(^|\s)(?:вит\S*\s+пар\S*|витух\S*|utp|lan|сет[еи]в\S*\s+кабел\S*|интернет\S*|інтернет\S*|rj45)/gi, '$1кабелю'); }],
    [/(^|\s)(?:монтажн\S*\s+мон[іи]тор\S*|мон[іи]тор\S*\s+(?:для\s+)?(?:монтаж\S*|налаштуван\S*|настройк\S*))/gi, '$1тестер'],
    [/(^|\s)розетк\S*\s+(?:rj-?45|компьютерн\S*|комп'ютерн\S*)/gi, '$1keystone rj45'],
    // шафи: «серверна стійка», «шкаф 19 дюймів» — комутаційна шафа; «вулична шафа» — водонепроникна / герметична
    [/^(?=.*(?:шкаф|шаф|стойк|стійк|ящик|бокс|rack)).*$/i, function (s) {
      s = s.replace(/(^|\s)(?:серверн\S*|телекоммуникац\S*|телекомунікац\S*)/gi, '$1комутаційна')
        .replace(/(^|\s)(?:уличн|наружн|вуличн|зовнішн)\S*/gi, '$1водонепроникна');
      if (/комутаційна/i.test(s)) s = s.replace(/(^|\s)(?:стойк\S*|стійк\S*|rack)/gi, '$1шафа');
      // «шкаф / стійка 19"» — комутаційна шафа (крім шаф для АКБ 19")
      if (/^\s*(?:шкаф|шаф|стойк|стійк|rack)/i.test(s) && !/(?:акб|акум|аккум|батаре)/i.test(s) && /(?:^|\s)19(?:\s|"|'|$)/.test(s))
        s = 'комутаційна шафа ' + s.replace(/(^|\s)(?:шкаф\S*|шаф\S*|стойк\S*|стійк\S*|rack|комутаційна)(?=\s|$)/gi, ' ').replace(/(^|\s)19\s*(?:"|''|дюйм\S*|inch\S*)?(?=\s|$)/gi, ' ');
      // «полка в шкаф» — у назвах «полиця для комутаційної шафи»
      if (/(?:полк|полиц)/i.test(s)) s = s.replace(/(^|\s)(?:шкаф\S*|шаф\S*)/gi, '$1шафи');
      return s;
    }],
    // кабелі: «JY(St)Y» — у назвах «J-Y Y…BMK»; «нг-frls» — «нг» у назвах немає
    [/(^|\s)j-?y\s*\(?\s*st\s*\)?\s*-?\s*y(?=\s|$)/gi, '$1j-y y'], [/(^|\s)нг(?:\s*\(\s*[a-zа-я]\s*\))?[\s-]*(?=(?:frls|frhf|ls|hf)(?:\s|$))/gi, '$1'],
    // гучномовці: «вуличний / на вулицю», «потолочний» (і кронштейни, точки доступу); «система оповіщення» — «система» лише заважає (Marstek «Система резервного живлення»)
    [/^(?=.*(?:гучномов|громког|рупор|динамик|колонк|акустик|speaker|кронштейн|точк\S*\s+доступ)).*$/i, function (s) {
      s = s.replace(/(^|\s)(?:потолочн|стельов)\S*/gi, '$1стельовий');
      // «кронштейн для вуличної камери» — не чіпати (інакше першими PTZ-камери «з кронштейном»)
      return /камер|camera/i.test(s) ? s : s.replace(/(^|\s)(?:уличн\S*|наружн\S*|вуличн\S*|зовнішн\S*|(?:на|для)\s+(?:улиц|вулиц)\S*)/gi, '$1вуличний');
    }],
    [/(^|\s)систем\S*\s+(?=(?:звуков\S*\s+|голосов\S*\s+|речев\S*\s+|мовленн\S*\s+)?(?:оповещ|оповіщ))/gi, '$1'],
    // 23.11.2026: енергетика — розмовні запити (перевірено прогоном запитів з GA4 / Search Console)
    // «від чого живити котел», «фазозалежний котел» — котлів у нас немає, є ДБЖ «для газового котла»
    [/^(?=.*(?:^|\s)кот(?:ел|ла|лу|лом|лі|ли|лів|лов|лам|лах)(?:\s|$))(?!.*(?:дбж|ибп|ібп|упс|ups|б[еи]спереб|безпереб|перебо|[иі]нвертор|стабил|стабіл|акб|акум|аккум|батаре|станц|генератор|реле|термо|датчик|кран|клапан)).*$/i, 'дбж для котла'],
    // «акб / акумулятор для інвертора, для котла» — потрібен акумулятор, а не інвертор чи ДБЖ «для котла»
    [/^(?=\s*(?:акб|акум|аккум|батаре))(?=.*(?:для|до|на|под|під)\s+(?:[иі]нвертор|кот(?:ел|л)))(?!.*(?:дбж|ибп|ібп|упс|ups|б[еи]спереб|безпереб|роутер)).*$/i, function (s) {
      return s.replace(/^\s*акб(?=\s|$)/i, 'акумулятор').replace(/(^|\s)(?:для|до|на|под|під)\s+(?:[иі]нвертор\S*|кот(?:ел|л)\S*)(?=\s|$)/gi, ' ');
    }],
    // «бесперебойник для компьютера / телевизора / квартиры» — це ДБЖ 220 В, а не плати ДБЖ 12 В
    [/^(?=.*(?:дбж|ибп|ібп|упс|ups|б[еи]спереб|безпереб|перебо))(?!.*(?:роутер|модем|камер|видеонаб|відеонаг|відеоспост|котл|\d+(?:[.,]\d+)?\s*(?:v|в|вольт\S*)(?:\s|$))).*$/i, function (s) {
      return s.replace(/(?:^|\s)(?:для|на|под|під|до)\s+(?:комп\S*|пк|pc|ноутбук\S*|телев[иі]з\S*|тв|квартир\S*|будинк\S*|дом[уа]?|приватн\S*\s+будинк\S*|офис\S*|офіс\S*|сервер\S*)(?=\s|$)/gi, ' 220v');
    }],
    // «ДБЖ під зовнішній акумулятор», «ибп без аккумулятора» — у назвах «під зовнішній АКБ»; «з вбудованим акумулятором» — «з вбудованим АКБ»
    [/(^|\s)(?:(?:п[іо]д\s+)?(?:зовн[іи]шн\S*|внешн\S*)|без)\s+(?:акумулятор\S*|аккумулятор\S*|акб|батаре\S*)(?=\s|$)/gi, '$1під зовнішній акб'],
    [/(^|\s)(?:вбудован\S*|встроенн\S*)\s+(?:акумулятор\S*|аккумулятор\S*|акб|батаре\S*)(?=\s|$)/gi, '$1вбудованим акб'],
    [/^(?=.*(?:дбж|ибп|ібп|упс|ups|б[еи]спереб|безпереб|перебо)).*$/i, function (s) {
      return s.replace(/(^|\s)(?:з|с|со|із|with)\s+(?:акумулятор\S*|аккумулятор\S*|акб|батаре\S*)(?=\s|$)/gi, '$1з вбудованим акб');
    }],
    // «повербанк для роутера» — це ДБЖ для роутера
    [/(?:^|\s)(?:п[ао]в[еє]р\s?-?\s?банк\S*|пауер\s?-?\s?банк\S*|power\s?-?\s?bank\S*)\s+(?:для|на|до|под|під)\s+(роутер\S*|маршрутизатор\S*|модем\S*|onu|ону|wi-?fi|вай\s?-?фа\S*)(?=\s|$)/i, ' дбж для роутера'],
    // «акб 7ач», «акб 12в 100ач» — акумулятор, а не ДБЖ «під АКБ 7Ah»
    [/^\s*акб(?=\s.*\d(?:ah)(?:\s|$))(?!.*(?:дбж|ибп|ібп|упс|ups|б[еи]спереб|безпереб))/i, 'акумулятор'],
    // акумулятори: «100 ампер» = 100 Ah, «10 квт» = 10 kWh (не струм і не потужність)
    [/^(?=.*(?:акум|аккум|акб|батаре|battery|lifepo|лифепо|літі|лити|накопич|накопит))(?!.*(?:заряд|дбж|ибп|ібп|упс|ups|б[еи]спереб|безпереб|[иі]нвертор|inverter|автомат|вимикач|генератор|станц)).*$/i, function (s) {
      return s.replace(/(^|\s)(\d+(?:[.,]\d+)?)\s*(?:ампер\S*|amp\S*|а|a)(?=\s|$)/gi, '$1$2ah')
        .replace(/(\d+(?:[.,]\d+)?)\s*(?:квт|kw|кв)(?=\s|$)/gi, function (m, n) { return n.replace(',', '.') + 'kwh'; });
    }],
    // «lifepo4 24v» без типу товару — це акумулятор (а не плата ДБЖ з LiFePO4 12V)
    // (лише коли в запиті, крім lifepo4, тільки напруга / ємність: «lifepo4 24 вольта», «купити lifepo4 100ah»)
    [/^(?=.*(?:lifepo|лифепо)).*$/i, function (s) {
      s = s.replace(/(\d)\s*volt\S*/gi, '$1v');
      var rest = s.replace(/(?:^|\s)(?:lifepo4?|лифепо4?|купити|купить|ціна|цена|price|\d+(?:[.,]\d+)?\s*(?:v|в|вольт\S*|ah|kwh|wh)?)(?=\s|$)/gi, ' ');
      return /\S/.test(rest) ? s : 'акумулятор ' + s;
    }],
    // «пауер квин», «павер квін» — Power Queen; «power station», «павер станция» — зарядна станція
    [/(^|\s)(?:п[ао][ув]?[еэє]р)\s*-?\s*кв[иі]н\S*/gi, '$1power queen'],
    [/(^|\s)(?:power|п[ао][ув]?[еэє]р)\s*-?\s*(?:station|станц\S*)/gi, '$1зарядна станція'],
    // «бензогенератор», «дизельгенератор» — у назвах «Генератор бензиновий / дизельний»
    [/(^|\s)бензо-?генератор\S*/gi, '$1генератор бензиновий'], [/(^|\s)дизель-?генератор\S*/gi, '$1генератор дизельний'],
    // «повербанк для ноутбука» — потужний повербанк (від 65 Вт)
    [/^(?=.*(?:п[ао]в[еє]р\s?-?\s?банк|пауер\s?-?\s?банк|power\s?-?\s?bank|powerbank)).*$/i, function (s) {
      return s.replace(/(^|\s)(?:(?:для|на|под|під)\s+)?(?:ноутбук\S*|ноута|laptop|макбук\S*|macbook)(?=\s|$)/gi, '$165w');
    }],
    // «зарядка для телефона / айфона», «зарядний type-c» — мережеві USB-зарядні; «зарядка для акб 12в» — LiFePO4-зарядний 14.6 В (для 24 В — 29.2 В)
    [/^(?=.*(?:заряд|charger))(?!.*(?:повербанк|power|станц|акб|акум|аккум|батаре|lifepo)).*$/i, function (s) {
      s = s.replace(/(^|\s)(?:(?:для|на|до)\s+)?(?:телефон\S*|смартфон\S*|айфон\S*|iphone|андро[иі]д\S*|android|самсунг\S*|samsung)(?=\s|$)/gi, '$1usb');
      // «зарядний type-c» — мережевий зарядний з USB-C, а не USB-C хаб (автомобільні не чіпаємо)
      return /авто|прикур|car/i.test(s) ? s : s.replace(/(^|\s)(?:type[\s-]?c|тайп[\s-]?си|тип[\s-]?с|usb[\s-]?c)(?=\s|$)/gi, '$1мережевий usb-c');
    }],
    [/^(?=.*(?:заряд|charger))(?=.*(?:акб|акум|аккум|батаре|lifepo))(?!.*станц).*$/i, function (s) {
      return s.replace(/(^|\s)12(?:\.8)?v(?=\s|$)/gi, '$114.6v').replace(/(^|\s)24v(?=\s|$)/gi, '$129.2v');
    }],
    // блоки живлення: «для камер / відеоспостереження» — 12 В; «вуличний» — вологозахищений
    [/^(?=.*(?:(?:^|\s)бп(?:\s|$)|блок\S*\s+(?:живлен|питан)|адаптер\S*\s+(?:живлен|питан)))(?!.*(?:дбж|ибп|ібп|упс|ups|б[еи]спереб|безпереб|роутер)).*$/i, function (s) {
      var v = /\d\s*v(?:\s|$)/i.test(s) ? '' : '12v';   // напругу вже вказали — не додаємо 12 В
      return s.replace(/(^|\s)(?:(?:для|на|под|під)\s+)?(?:камер\S*|в[іи]деокамер\S*|в[іи]деоспостереж\S*|видеонаблюд\S*|в[іи]деонагляд\S*)(?=\s|$)/gi, '$1' + v)
        .replace(/(^|\s)(?:уличн\S*|вуличн\S*|наружн\S*|зовн[іи]шн\S*|герметичн\S*)(?=\s|$)/gi, '$1вологозахищений');
    }],
    // «сонячна панель для зарядної станції» — у назвах «для зарядних станцій»
    [/(^|\s)((?:сонячн\S*|солнечн\S*)\s+)?панел\S*\s+(?:для|до|к)\s+зарядн\S*\s+станц\S*/gi, '$1сонячна панель для зарядних станцій'],
    // «сонячна / солнечная батарея» — сонячна панель (а не камера з сонячною панеллю)
    [/(^|\s)(сонячн\S*|солнечн\S*)\s+батаре\S*/gi, '$1$2 панель'],
    // «перекидний вимикач / рубильник / автомат», «реле резервного живлення» — перемикачі введення резерву (АВР і ручні)
    [/(^|\s)перекидн\S*\s+(?:вимикач\S*|выключател\S*|рубильник\S*|автомат\S*)(?=\s|$)/gi, '$1перемикач резерву'],
    [/^(?=.*(?:^|\s)реле(?:\s|$))(?=.*резерв).*$/i, 'перемикач резерву'],
    // «авр для інвертора / генератора» — сам АВР, а не інвертор Kraft …-AVR… («инвертор с авр» не чіпаємо)
    [/^(?=.*(?:(?:^|\s)(?:авр|ats)(?:\s|$)|перемикач резерву))(?!.*(?:з|с|with)\s+(?:авр|avr)(?:\s|$)).*$/i, function (s) {
      return s.replace(/(^|\s)(?:для|на|до|под|під|к)\s+(?:[иі]нвертор\S*|генератор\S*|(?:зарядн\S*\s+)?станц\S*)(?=\s|$)/gi, ' ');
    }],
    // «трифазний автомат» — у назвах автоматів «3P» («трифазний авр» не чіпаємо)
    [/^(?=.*(?:автомат|вимикач|выключател))(?!.*(?:авр|перемик|переключ|ввод|ввід|резерв|перекид|рубильник)).*$/i, function (s) {
      return s.replace(/(^|\s)(?:тр[иеьё]х?фазн\S*|трьохфазн\S*|3\s*фаз\S*)(?=\s|$)/gi, '$13p');
    }],
    // «узо», «пзв», «дифавтомат» — окремих ПЗВ немає; є розумний автоматичний вимикач TOMZN «із захистом від витоку струму»
    [/(^|\s)(?:узо|пзв|rcd|rcbo|дифавтомат\S*|диф\.?\s*автомат\S*|д[иі]фер[еи]нц[иі]\S*\s+(?:автомат\S*|вимикач\S*|выключател\S*))(?=\s|$)/gi, '$1захистом від витоку струму'],
    // «щиток», «электрощиток», «распределительный щит» — розподільчі бокси (а не бокс домофона)
    [/(^|\s)(?:щиток|щитка|щитки|электрощит\S*|електрощит\S*|(?:распределительн\S*|розподільч\S*|розподільн\S*)\s+щит\S*)(?=\s|$)/gi, '$1розподільчий бокс'],
    // 23.11.2026 (зведення): «кронштейн для вуличної камери» — слово «вулична» знаходило PTZ-камери «з кронштейном»; кронштейни й так вуличні
    [/^(?=\s*(?:кронштейн|кріплен|крепл))(?=.*(?:камер|camera)).*$/i, function (s) { return s.replace(/(^|\s)(?:уличн|вуличн|наружн|зовнішн)\S*/gi, '$1'); }]
  ];
  /* ---------- пошук за числовими характеристиками (10.11.2026) ----------
   * «доводчик на двері 30 кг», «ДБЖ для котла 150 Вт», «реєстратор на 6 камер», «камера 50 м», «кабель hdmi 15 м»…
   * Число з одиницею — умова, а не слово з назви. Шукаємо без нього, а серед знайденого лишаємо товари,
   * у яких характеристика підходить. Дані: поля r (діапазон ваги дверей) і q («pw:600,ch:8») індексу — з фіду
   * постачальника; якщо там порожньо — з назви (600W, 100Ah, 8-канальний, 15м). Якщо серед знайденого такої
   * характеристики майже ні в кого немає («жорсткий диск 8 тб», «замок 280 кг» без даних) — звичайний пошук. */
  // одиниця з запиту → характеристики, які можуть під неї підходити (береться та, що є в більшості знайденого);
  // mode: min — «від N» (найближче більше — першим), eq — рівно N, range — N у діапазоні товару
  var QTY = {
    w: { keys: ['pw'], mul: 1 }, kw: { keys: ['pw'], mul: 1000 }, va: { keys: ['va', 'pw'], mul: 1 }, kva: { keys: ['va', 'pw'], mul: 1000 },
    wh: { keys: ['wh'], mul: 1 }, kwh: { keys: ['wh'], mul: 1000 }, ah: { keys: ['ah'], mul: 1 }, mah: { keys: ['mah'], mul: 1 },
    a: { keys: ['ai', 'al', 'ao'], mul: 1 }, канал: { keys: ['ch'], mul: 1 }, tb: { keys: ['hdd'], mul: 1 },
    м: { keys: ['ir', 'boom', 'len'], mul: 1 }, kg: { keys: ['r', 'hold', 'kg'], mul: 1 }, ab: { keys: ['ab'], mul: 1 }
  };
  var QTY_EQ = { ai: 1 };                                   // номінал автомата: 25 А — саме 25 А
  var QTY_TXT = {
    pw: 'потужність від {} Вт', va: 'потужність від {} ВА', wh: 'ємність від {} Вт·год', ah: 'ємність від {} Ah', mah: 'ємність від {} mAh',
    ai: 'номінальний струм {} А', al: 'струм навантаження від {} А', ao: 'вихідний струм від {} А', ch: 'від {} каналів',
    hdd: 'підтримка дисків від {} ТБ', ir: 'ІЧ-підсвічування від {} м', boom: 'стріла від {} м', len: 'довжина від {} м',
    r: 'для дверей вагою {} кг', hold: 'сила утримання від {} кг', kg: 'навантаження від {} кг', ab: 'від {} абонентів'
  };
  // значення характеристики товару: з фіду постачальника, інакше з назви
  function qtyOf(it, key) {
    if (!it._q) {
      var q = {};
      String(it.q || '').split(',').forEach(function (kv) { var p = kv.split(':'); if (p[1]) q[p[0]] = parseFloat(p[1]); });
      String(it.wn || '').split(' ').forEach(function (t) {
        var m = t.match(/^(\d+(?:\.\d+)?)(kw|w|wh|kwh|ah|mah|канал|м)$/);
        if (!m) return;
        var v = parseFloat(m[1]), u = m[2];
        if (u === 'kw' && !q.pw) q.pw = v * 1000;
        else if (u === 'w' && !q.pw) q.pw = v;
        else if ((u === 'wh' || u === 'kwh') && !q.wh) q.wh = v * (u === 'kwh' ? 1000 : 1);
        else if (u === 'ah' && !q.ah) q.ah = v;
        else if (u === 'mah' && !q.mah) q.mah = v;
        else if (u === 'канал') q.ch = v;                   // «16-канальний» у назві точніше за «Кількість каналів IP»
        else if (u === 'м' && !q.len) q.len = v;
      });
      if (it.r) { var rr = String(it.r).split('-'); q.r = [parseFloat(rr[0]), parseFloat(rr[1])]; }
      it._q = q;
    }
    return it._q[key];
  }
  // умови з запиту: [{ key: одиниця з QTY, v: число, raw: слова запиту }]
  function parseQty(query) {
    var toks = normText(query), conds = [], rest = [];
    for (var i = 0; i < toks.length; i++) {
      var t = toks[i], m = t.match(/^(\d+(?:\.\d+)?)(kw|w|va|kva|wh|kwh|ah|mah|a|канал|tb|м|kg)$/), nx = toks[i + 1] || '';
      if (m) { conds.push({ key: m[2], v: parseFloat(m[1]), raw: t }); continue; }
      // «на 6 камер», «на 4 квартири / абоненти»
      if (/^\d{1,3}$/.test(t) && /^(?:камер|кам$|відеокамер)/.test(nx)) { conds.push({ key: 'канал', v: +t, raw: t + ' ' + nx }); i++; continue; }
      if (/^\d{1,3}$/.test(t) && /^(?:квартир|абонент|кварт)/.test(nx)) { conds.push({ key: 'ab', v: +t, raw: t + ' ' + nx }); i++; continue; }
      rest.push(t);
    }
    return { conds: conds, rest: rest };
  }
  function search(idx, query) {
    query = String(query);
    QUERY_FIX.forEach(function (f) { query = query.replace(f[0], f[1]); });
    var pq = parseQty(query);
    if (!pq.conds.length || !pq.rest.length) return searchCore(idx, query);
    var base = searchCore(idx, pq.rest.join(' '));
    // для кожної умови — перша за порядком характеристика, яка є в помітної частини знайденого
    // (щонайменше 5 товарів або 30 %): «1000 ВА» — ВА, а не Вт; «15 м» у кабелів — довжина, у камер — ІЧ
    var use = [], back = [];
    pq.conds.forEach(function (c) {
      var pick = null;
      QTY[c.key].keys.some(function (k) {
        var n = 0;
        base.items.forEach(function (it) { if (qtyOf(it, k) != null) n++; });
        if (n >= 2 && (n >= 5 || n >= base.items.length * 0.3)) { pick = k; return true; }
        return false;
      });
      if (pick) use.push({ k: pick, v: c.v * QTY[c.key].mul, raw: c.raw });
      else back.push(c.raw);
    });
    if (!use.length) return searchCore(idx, query);
    if (back.length) base = searchCore(idx, pq.rest.concat(back).join(' '));
    function ok(it, u) {
      var x = qtyOf(it, u.k);
      if (x == null) return false;
      if (u.k === 'r') return u.v >= x[0] && u.v <= x[1];
      return QTY_EQ[u.k] ? Math.abs(x - u.v) < 0.01 : x >= u.v - 1e-9;
    }
    // 11.11.2026: умова відсіяла все («домофон на 2 квартири»: кількість абонентів указана лише в однієї
    // частини товарів, і вона менша) — показуємо знайдене без умови як «схожі», а не порожній список
    if (!base.items.some(function (it) { return use.every(function (u) { return ok(it, u); }); })) {
      if (!base.total) return searchCore(idx, query);
      base.partial = true;
      return base;
    }
    var main = use[0];
    function dist(it) { var x = qtyOf(it, main.k); return main.k === 'r' ? x[1] - x[0] : x - main.v; }
    var items = base.items.filter(function (it) { return use.every(function (u) { return ok(it, u); }); });
    // найближче до потрібного — першим, серед однакових — у наявності
    // 27.11.2026: але спершу товари лінійки із запиту (Starlink): «DC 5.5x2.1, 1 м … (Starlink Mini)» давав першими
    // кабелі для роутера 1 м, а кабелі Starlink Mini 2–3 м — нижче
    var line = normText(query).filter(function (t) { return /^(?:starlink|старлінк)/.test(t); });
    function miss(it) { var w = ' ' + (it.wn || '') + ' ' + (it.wo || '') + ' '; return line.some(function (q) { return w.indexOf(q) < 0; }) ? 1 : 0; }
    items = items.map(function (it, i) { return [it, i, dist(it), line.length ? miss(it) : 0]; }).sort(function (a, b) {
      return (a[3] - b[3]) || (a[2] - b[2]) || (b[0].s - a[0].s) || (a[1] - b[1]);
    }).map(function (x) { return x[0]; });
    var note = use.map(function (u) { return QTY_TXT[u.k].replace('{}', String(+u.v.toFixed(2)).replace('.', ',')); }).join(', ');
    return { total: items.length, partial: base.partial, items: items, cats: facet(items, 'k'), brands: facet(items, 'b'), fixed: base.fixed, qnote: note };
  }
  function searchCore(idx, query) {
    var qt = [];
    normText(query).forEach(function (t) {
      if (STOP[t]) return;
      // «wgp103» → «wgp» + «103», якщо літерна частина — відоме слово (бренд, серія)
      var m = t.match(/^([a-z]{2,6})(\d[a-z0-9]*)$/);
      if (m && idx.vocab[m[1]] && !idx.vocab[t]) qt.push(m[1], m[2]);
      // слова через дефіс, яких немає в назвах: «mc4-запобіжники», «турникеты-триподы» → окремі слова
      else if (/-/.test(t) && !idx.vocab[t] && !hasPrefix(idx, t) && /[a-zа-яіїєґ]{3}/.test(t)) t.split('-').forEach(function (p) { if (p.length > 1 && !STOP[p]) qt.push(p); });
      else qt.push(t);
    });
    if (!qt.length) return { total: 0, items: [] };
    var alts = qt.map(function (q) { return alternatives(q, idx); });
    // виправлені слова (опечатка / розкладка) — для рядка «Показано для: …»
    var fixed = [];
    alts.forEach(function (al, i) { if (al.fix) fixed.push([qt[i], al.fix]); });
    // число в запиті («акб 100») — це значення з одиницею (100Ah, 100W) або окреме число; якщо такі
    // товари є, не беремо ті, де число лише всередині коду моделі («…-4-A100» у LiTime 165Ah)
    var UNITS = '(?:ah|mah|wh|kwh|w|kw|va|kva|v|a|mp|tb|gb|g|м|мм|см|канал|порт)';
    var numRe = {};
    function numHit(doc, q) {
      // одразу після літер (код моделі) — лише багатолітерні одиниці: «krf-t1000va» так, «ups103a» ні
      var re = numRe[q] || (numRe[q] = new RegExp('(?:^|[^0-9.a-zа-яіїєґ])' + q + UNITS + '(?![0-9a-zа-яіїєґ])|[a-zа-яіїєґ]' + q + '(?:ah|mah|wh|kwh|kw|va|kva|mp|tb|gb)(?![0-9a-zа-яіїєґ])'));
      for (var k = 0; k < doc.toks.length; k++) { var d = doc.toks[k]; if (d === q || re.test(d)) return true; }
      return false;
    }
    var unitOnly = qt.map(function (q) {
      return /^\d{2,4}$/.test(q) && qt.length > 1 && idx.docs.some(function (d) { return numHit(d, q); });
    });
    var wantAcc = alts.some(function (al) { return al.some(function (a) { return ACC_RE.test(a.t); }); });
    // 16.11.2026: точна модель із запиту («dt-sl3003», «mst-hi-2200») — першою. Раніше «dt-sl3003» ділилось
    // на «sl» + «3003», і вище стояв металодетектор TRX-3003B1, бо він у наявності
    var models = String(query).split(/\s+/).map(compact).filter(function (c) { return c.length >= 5 && /[a-z]/.test(c) && /\d/.test(c); });
    // 18.11.2026: напруга із запиту («24в» → 24v / 25.6v) — вище товари, де вона в самій назві, а не лише в назві
    // категорії («ДБЖ 12-24V»): «lifepo4 24в» → спершу АКБ 25.6V, а не плати ДБЖ 12V
    var volt = qt.map(function (q) { return /^\d+(?:\.\d+)?v$/.test(q); });
    var slName = /^(?:starlink|старл[іи]нк?)\S*$/;
    var slOnly = qt.some(function (q) { return slName.test(q); }) && qt.every(function (q) {
      return slName.test(q) || /^(?:mini|міні|мини|gen3|standard|wi-?fi|термінал\S*|терминал\S*|комплект|систем\S*|супутников\S*|спутников\S*|антен\S*|ц[іе]на|купит[иь]|роутер)$/.test(q); });
    var res = [];
    idx.docs.forEach(function (doc) {
      var sum = 0, hit = 0;
      var inName = 0;                                   // слів, знайдених у назві / бренді / категорії (не лише в характеристиках)
      for (var i = 0; i < qt.length; i++) {
        if (unitOnly[i] && !numHit(doc, qt[i])) continue;
        var s = tokenScore(alts[i], doc, qt[i]); if (s) { hit++; sum += s; if (s >= 0.5) inName++; }
      }
      if (!hit) return;
      var score = sum / qt.length + (hit === qt.length ? 1 : 0);
      // слово-тип (відеокамера, комутатор…) з будь-якого місця запиту = перше слово назви
      if (alts.some(function (al) { return al.some(function (a) { return a.t.length >= 3 && doc.first.some(function (f) { return f === a.t || f.indexOf(stem(a.t)) === 0; }); }); })) score += 0.35;
      if (alts.some(function (al) { return al.some(function (a) { return a.t.length > 3 && doc.cat.indexOf(a.t) >= 0; }); })) score += 0.3;
      // 18.11.2026: слово запиту — саме перше слово назви: «реле напруги» → спершу реле, а не «Обмежувач напруги ПЗІП»
      // (обидва мали «тип у назві» і категорію «Реле та обмежувачі напруг», вище ставала коротша назва)
      var f0 = doc.first[0];
      if (f0 && alts.some(function (al) { return al.some(function (a) { return a.t.length >= 3 && (f0 === a.t || f0.indexOf(stem(a.t)) === 0); }); })) score += 0.1;
      // 18.11.2026: перше слово запиту — зазвичай тип товару («шкаф для регистратора», «бесперебойник для видеонаблюдения»,
      // «кабель для камер»): якщо збігу всіх слів немає, вище товари саме цього типу, а не ті, де збіглося лише «для чого»
      if (qt.length > 1 && hit < qt.length && tokenScore(alts[0], doc, qt[0]) >= 0.5) score += 0.6;
      if (volt.some(function (v, i) { if (!v) return false; var wn = ' ' + (doc.it.wn || normText(doc.it.n).join(' ')) + ' ';
        return alts[i].some(function (al) { return wn.indexOf(' ' + al.t + ' ') >= 0; }); })) score += 0.2;
      if (doc.it.s) score += 0.4;   // у наявності — вище за «тип у назві» (0.35)
      if (models.length && models.some(function (m) { return doc.codes.some(function (c) { return c === m || (c.indexOf(m) === 0 && /^[a-zа-яіїєґ]/.test(c.charAt(m.length))); }); })) score += 2;
      if (qt.length > 1 && inName === qt.length) score += 0.3;   // усі слова в назві — вище, ніж збіг лише за характеристиками
      // аксесуари (кронштейни, коробки, корпуси, кріплення) — нижче, якщо їх не шукали: «дахуа», «ajax» → спершу самі пристрої
      if (!wantAcc && ACC_RE.test(doc.cat + ' ' + doc.first.join(' '))) score -= 0.45;
      // 29.12.2026: «старлінк», «starlink mini», «starlink gen3» без слів про аксесуар — спершу самі термінали
      if (slOnly && /^супутникова система starlink/.test(doc.it.wn || '')) score += 1;
      res.push({ doc: doc, score: score, hit: hit, full: hit === qt.length });
    });
    var full = res.filter(function (r) { return r.full; }), list = full;
    // 27.11.2026: запит — повна назва товару з іншого сайту / старого фіду («Пристрій захисту від імпульсних
    // перенапруг ПЗІП TOMZN TZG40-PV»): усі слова не збігаються, але код моделі збігся точно — це точний збіг
    // (без «Точного збігу немає»), показуємо лише ці товари. Розміри й одиниці (10x38мм, 1100v, 18awg) — не код
    if (!full.length) {
      // код рахується, лише якщо він у 1–4 товарів: «lifepo4», «poe24v» — не модель
      var exact = [];
      models.forEach(function (m) {
        if (/^\d+(?:x\d+)+[a-zа-яіїєґ]*$/.test(m) || /^\d+[a-zа-яіїєґ]{1,5}$/.test(m)) return;
        var hitM = res.filter(function (r) { return r.doc.codes.indexOf(m) >= 0 || r.doc.sku.indexOf(m) >= 0; });
        if (hitM.length && hitM.length <= 4) hitM.forEach(function (r) { if (exact.indexOf(r) < 0) exact.push(r); });
      });
      if (exact.length) full = list = exact;
    }
    var partial = !full.length;
    if (partial && qt.length > 1) {
      // точного збігу немає: лише товари з найбільшою кількістю збіглих слів
      // («сонячна панель 450» → сонячні панелі, а не будь-яка «панель»)
      var maxHit = 0;
      res.forEach(function (r) { if (r.hit > maxHit) maxHit = r.hit; });
      list = res.filter(function (r) { return r.hit === maxHit && r.score > 0.9; });
    }
    // 27.11.2026: «лише схожі» — товари не з лінійки із запиту (Starlink) нижче: «DC 5.5x2.1 … (Starlink Mini)» показував
    // першими кабелі для роутера Trinix (збіглися «dc» і «5.5x2.1»), а кабелі Starlink Mini — нижче
    if (partial) {
      var strong = qt.filter(function (q) { return /^(?:starlink|старлінк)/.test(q); });   // бренди не беремо: «lithium» ≠ Lithium Valley
      if (strong.length) list.forEach(function (r) {
        if (strong.some(function (q) { return r.doc.toks.indexOf(q) < 0; })) r.score -= 0.8;
      });
    }
    list.sort(function (a, b) { return b.score - a.score || a.doc.len - b.doc.len; });
    var items = list.map(function (r) { return r.doc.it; });
    return { total: items.length, partial: partial && items.length > 0, items: items, cats: facet(items, 'k'), brands: facet(items, 'b'), fixed: items.length ? fixed : [] };
  }
  // характеристики для фільтрів на сторінці результатів — з уже нормалізованих слів індексу (wn — назва,
  // wx — характеристики постачальника), тож індекс не росте; рахуються лише для знайдених товарів
  var ATTR_NUM = [
    { id: 'mp', label: 'Мегапікселі', re: /^(\d+(?:\.\d+)?)mp$/, fmt: function (v) { return v + ' Мп'; } },
    { id: 'ch', label: 'Канали', re: /^(\d+)канал/, fmt: function (v) { return v + ' кан.'; } },
    { id: 'pt', label: 'Порти', re: /^(\d+)порт/, fmt: function (v) { return v + ' порт.'; } },
    { id: 'ah', label: 'Ємність', re: /^(\d+(?:\.\d+)?)ah$/, fmt: function (v) { return v + ' Ah'; } },
    { id: 'mah', label: 'Ємність', re: /^(\d+)mah$/, fmt: function (v) { return v + ' mAh'; } },
    { id: 'w', label: 'Потужність', re: /^(\d+(?:\.\d+)?)(k?)w$/, val: function (m) { return String(+(parseFloat(m[1]) * (m[2] ? 1000 : 1)).toFixed(1)); },
      fmt: function (v) { return v >= 1000 ? (v / 1000) + ' кВт' : v + ' Вт'; } }
  ];
  var ATTR_FLAGS = [['poe', 'PoE'], ['wifi', 'Wi-Fi'], ['4g', '4G'], ['вуличне', 'Вулична', 'вулична'], ['внутрішнє', 'Внутрішня', 'внутрішня'],
    ['мікрофон', 'З мікрофоном', 'мікрофоном'], ['купольна', 'Купольна'], ['циліндрична', 'Циліндрична'], ['ptz', 'PTZ', 'ptz-відеокамера'],
    ['lifepo4', 'LiFePO4'], ['agm', 'AGM'], ['gel', 'GEL'], ['бездротовий', 'Бездротові', 'бездротова', 'бездротове']];
  function attrs(it) {
    if (it._a) return it._a;
    var a = { f: {} }, nt = String(it.wn || '').split(' '), xt = String(it.wx || '').split(' '), all = {};
    nt.concat(xt).forEach(function (t) { all[t] = 1; t.split('-').forEach(function (p) { all[p] = 1; }); });
    ATTR_NUM.forEach(function (g) {
      for (var i = 0; i < nt.length; i++) { var m = nt[i].match(g.re); if (m) { a[g.id] = g.val ? g.val(m) : m[1]; break; } }
    });
    ATTR_FLAGS.forEach(function (fl) { for (var i = 0; i < fl.length; i++) if (i !== 1 && all[fl[i]]) { a.f[fl[0]] = 1; break; } });
    return (it._a = a);
  }
  var ACC_RE = /аксесуар(?!и для старлінк)|задн|накладн|модул|піддаш|рамк|чохол|кронштейн|монтажн|коробк|кріплен|корпус|бокс|адаптер|козирок|тримач|smartbracket|dummybox|кліпс/;
  // категорії / бренди серед знайденого: що частіше у верхніх результатах — вище
  function facet(items, key) {
    var w = {}, n = {};
    items.forEach(function (it, i) { var v = it[key]; if (!v) return; w[v] = (w[v] || 0) + (i < 30 ? 2 : 1); n[v] = (n[v] || 0) + 1; });
    return Object.keys(w).sort(function (a, b) { return w[b] - w[a]; }).map(function (v) { return { name: v, count: n[v] }; });
  }

  /* ---------- завантаження індексу ---------- */
  var IDX = null, loading = null, waiters = [];
  function load(cb) {
    // 21.11.2026: виклик без функції (load(), load(undefined) з консолі чи стороннього коду) клав чергу:
    // «K is not a function» і решта очікувачів не отримувала індекс
    if (typeof cb !== 'function') cb = function () {};
    if (IDX) return cb(IDX);
    waiters.push(cb);
    if (loading) return;
    // наявність (stock.json, щогодини з фідів) — паралельно з індексом; не вдалося — лишається нічна з індексу
    var stockP = fetch(SC_SEARCH_STOCK + '?h=' + Math.floor(Date.now() / 6e5), { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })['catch'](function () { return null; });
    // індекс 2,7 МБ: на телефоні завантаження часто обривається (слабка мережа, перехід зі сторінки) —
    // мережевий збій повторюємо ще 2 рази (через 2 і 5 с), поки сторінка відкрита; звітуємо лише якщо не вдалося всі 3 рази
    function getIndex(attempt) {
      return fetch(SC_SEARCH_INDEX).then(function (r) { if (!r.ok) throw new Error('index ' + r.status); return r.json(); })['catch'](function (e) {
        if (!scNetErr(e) || attempt >= 3) {
          if (scNetErr(e)) e = new TypeError(e.message + ' (index.json, ' + attempt + ' спроби)');
          throw e;
        }
        return new Promise(function (ok, fail) {
          setTimeout(function () { scNetIdle() ? fail(e) : getIndex(attempt + 1).then(ok, fail); }, attempt === 1 ? 2000 : 5000);
        });
      });
    }
    loading = getIndex(1)
      .then(scSafe(37, function (data) {
        buildIndex(data, scSafe(37, function (idx) {
          stockP.then(scSafe(37, function (st) {
            IDX = idx;
            if (st && st['in'] && Date.now() - Date.parse(st.t) < 36 * 3600e3) {
              var inS = {};
              st['in'].forEach(function (u) { inS[u] = 1; });
              idx.docs.forEach(function (d) { d.it.s = inS[d.it.u] ? 1 : 0; });
            }
            applyLive(IDX);                                    // з карток сайту — найсвіжіше, поверх stock.json
            document.documentElement.classList.add('sc-srch');
            document.documentElement.classList.remove('sc-srch-wait');
            // кожен очікувач — окремо: помилка в одному (блоки 39, 42, 46…) не зупиняє решту
            waiters.splice(0).forEach(function (f) { try { f(IDX); } catch (e) { scErr(37, e); } });
          }));
        }));
      }))['catch'](function (e) {
        loading = null;
        document.documentElement.classList.remove('sc-srch-wait');   // не вдалося — повертаємо підказки Хорошопу
        if (dd && dd.querySelector('.sc37-wait')) hide();
        scErr(37, e);
      });
  }
  // 02.12.2026: на новому комп'ютері (порожній кеш) індекс вантажився лише з фокусом у полі пошуку —
  // ~5 с покупець бачив підказки Хорошопу (замки на «павербанк старлінк»). Тепер вантажимо заздалегідь:
  // після завантаження сторінки, коли браузер вільний (не на 2G / «економії трафіку»), і при наведенні/дотику до поля.
  (function () {
    var c = navigator.connection || {};
    if (c.saveData || /(^|-)2g$/.test(c.effectiveType || '')) return;
    function pre() { (window.requestIdleCallback || function (f) { setTimeout(f, 300); })(function () { load(); }, { timeout: 4000 }); }
    if (document.readyState === 'complete') setTimeout(pre, 1500);
    else window.addEventListener('load', function () { setTimeout(pre, 1500); });
  })();
  ['pointerover', 'touchstart'].forEach(function (ev) {
    document.addEventListener(ev, function (e) { if (!IDX && !loading && e.target.matches && e.target.matches('input[name="q"]')) load(); }, { passive: true, capture: true });
  });
  // для блоку 39 (доповнення в кошику)
  window.scSearchApi = {
    load: load,
    search: function (q) { return search(IDX, q); },
    byUrl: function (u) { return IDX && IDX.byUrl[u]; },
    items: function () { return IDX ? IDX.docs.map(function (d) { return d.it; }) : []; }   // для збирача комплекту (блок 46)
  };
  // для перевірки з консолі: SC_SEARCH_TEST('павербанк') → перші 10 назв
  window.SC_SEARCH_TEST = function (q, n) { return IDX ? search(IDX, q).items.slice(0, n || 10).map(function (it) { return (it.s ? '+ ' : '- ') + it.n; }) : (load(function () {}), 'індекс ще вантажиться'); };
  // r — результат search(); окремі події для «нічого не знайшли» і «лише схожі» — їх тижневий звіт
  // (apps-script/health/search-report.gs) бере з GA4 без власних вимірів
  function ga(q, r, place) {
    try {
      if (typeof window.gtag !== 'function') return;
      var p = { search_term: String(q).slice(0, 100), results: r.total, place: place };
      window.gtag('event', 'sc_search', p);
      if (!r.total) window.gtag('event', 'sc_search_zero', p);
      else if (r.partial) window.gtag('event', 'sc_search_partial', p);
      if (r.fixed && r.fixed.length) window.gtag('event', 'sc_search_fixed', p);
    } catch (x) {}
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function price(p) { return String(p).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' грн'; }
  // k — категорія, b — бренд (фільтри нашої сторінки результатів; Хорошоп їх ігнорує)
  function plural(n, f) { var a = n % 100, b = n % 10; return (a > 10 && a < 20) ? f[2] : b === 1 ? f[0] : (b >= 2 && b <= 4) ? f[1] : f[2]; }
  // «Показано для: камера» — запит з виправленими словами (опечатка / розкладка)
  function fixedText(q, r) {
    if (!r.fixed || !r.fixed.length) return '';
    var map = {};
    r.fixed.forEach(function (f) { map[f[0]] = f[1]; });
    return normText(q).map(function (t) { return map[t] || t; }).join(' ');
  }
  /* 23.11.2026: запит про те, чого в нас немає (чужий бренд, ПЗВ, CO₂, готовий комплект) — правила вище показують
   * заміну, а тут чесно кажемо, що саме показано, щоб покупець не вирішив, що пошук зламався */
  var STORE_RE = /^\s*(?:safe\s*city|сейф\s*с[иі]т[иі]|сейфсити|сейфсіті)(?:\.[a-z]{2,6}(?:\.[a-z]{2,3})?)?\s*$/i;   // 14.12.2026: будь-який домен — «safecity.uz» (GA4 07–13.12)
  var NOTES = [
    [/(?:^|\s)(?:tantos|тантос|commax|коммакс|kocom|коком|neolight|неолайт)(?=\s|$)/i, 'Домофонів цього бренду в нас немає — показуємо наші відеодомофони.'],
    [/(?:^|\s)(?:tp-?link|тп-?линк|тп-?лінк|tenda|тенда|mercusys|меркусис|keenetic|кинетик|netis|zyxel|d-?link|mikrotik|микротик|мікротік|ubiquiti|юбикити|unifi|archer|арчер|deco|деко)(?=\s|$)/i, 'Обладнання цього бренду в нас немає — показуємо схоже мережеве обладнання.'],
    [/(?:^|\s)(?:узо|пзв|rcd)(?=\s|$)/i, 'Окремих ПЗВ (УЗО) немає — показуємо автомати TOMZN із захистом від витоку струму: ПЗВ і автомат в одному корпусі.'],
    [/(?:^|\s)(?:термо|терморел+е|терморегулятор\S*)(?=\s|$)/i, 'Термореле й терморегуляторів у нас немає — показуємо датчики температури.'],
    [/(?:^|\s)(?:вольтметр\S*|вольтамперметр\S*)(?=\s|$)/i, 'Окремих вольтметрів немає — напругу мережі показують реле напруги TOMZN з дисплеєм.'],
    // 01.12.2026: GA4 — «SafeCity» у пошуку (0 результатів, 3 рази 17–30.11): шукають контакти магазину
    [STORE_RE, 'SafeCity — це наш магазин.', ['/kontaktna-informatsiya/', 'Телефони, месенджери й графік роботи →']],
    [/(?:^|\s)(?:ecoflow|(?:е|э)ко\s*фло\S*)(?=\s|$)/i, 'Товарів EcoFlow у нас немає — показуємо схожі й сумісні (сонячні панелі з XT60 підходять до станцій EcoFlow).'],
    // 14.12.2026: GA4 07–13.12 — «блок живлення для starlink» (3), «захист сонячних панелей»
    [/^(?=.*(?:starlink|старл[іи]н))(?=.*(?:(?:^|\s)(?:блок\S*|адаптер\S*)\s+(?:живленн?\S*|питани\S*)|(?:^|\s)бп(?:\s|$)))/i, 'Окремих блоків живлення Starlink у нас немає. Mini живиться від USB-C зарядки чи повербанка 65 Вт+ через перехідник або від 12 В через кабель DC — показуємо їх.', ['/perekhidnyk-dlia-zhyvlennia-starlink-mini-type-c-na-dc-65-vt/', 'Перехідник Type-C → DC 65 Вт →']],
    [/^(?=.*(?:^|\s)(?:захист\S*|защит\S*))(?=.*(?:сонячн|солнечн|(?:^|\s)(?:сес|pv)(?:\s|$)|фотоелектр|фотоэлектр))(?!.*(?:град|снег|сн[іi]г|пил|птах|птиц|запоб[іi]жн|предохран))/i, 'Захист сонячних панелей — ПЗІП DC і DC-автомати, показуємо їх.', ['/katalog/search/?q=' + encodeURIComponent('запобіжник для сонячних панелей'), 'Плавкі запобіжники для панелей →']],
    [/(?:^|\s)(?:foxsur|фоксур)(?=\s|$)/i, 'Зарядних пристроїв Foxsur у нас немає — показуємо зарядні для акумуляторів.'],
    // 01.12.2026: GA4 10.11–01.12
    [/(?:^|\s)(?:пвс|ввг\S*|шввп|пвв)(?=\s|$)/i, 'Кабелю ПВС / ВВГ для проводки в нас немає — показуємо силові мідні кабелі.'],
    [/(?:^|\s)(?:конектор\S*|коннектор\S*|джек\S*|штекер\S*)\s+(?:для\s+|на\s+)?(?:в[иі]т\S*\s+пар\S*|rj\s?-?45|utp|lan|інтернет\S*|интернет\S*)(?=\s|$)/i, 'Окремих конекторів RJ-45 немає — є з\'єднувачі, модулі Keystone, кримпер і готові патч-корди.'],
    [/(?:^|\s)(?:co2|со2|co₂|вуглекисл\S*|углекисл\S*)(?=\s|$)/i, 'CO₂ вимірює датчик якості повітря.', ['/katalog/search/?q=' + encodeURIComponent('датчик чадного газу'), 'Захист від чадного газу (CO) — тут →']]
  ];
  function noteFor(q) {
    for (var i = 0; i < NOTES.length; i++) if (NOTES[i][0].test(q)) {
      var n = NOTES[i];
      return esc(n[1]) + (n[2] ? ' <a href="' + esc(n[2][0]) + '" style="font-weight:700">' + esc(n[2][1]) + '</a>' : '');
    }
    return '';
  }
  function resultsUrl(q, k, b, a) { return '/katalog/search/?q=' + encodeURIComponent(q) + (k ? '&k=' + encodeURIComponent(k) : '') + (b ? '&b=' + encodeURIComponent(b) : '') + (a ? '&a=' + encodeURIComponent(a) : ''); }

  /* ---------- наявність «наживо» (10.11.2026) ----------
   * Індекс збирається з фіду Хорошопу, а фід оновлюється раз на добу — товар, що з'явився вдень, у пошуку був
   * «немає в наявності». Тому беремо наявність зі сторінок, які покупець і так відкриває: картки каталогу
   * (категорії, сторінка пошуку Хорошопу) і сама картка товару. Пам'ятаємо 12 год у localStorage (sc37-live)
   * і підставляємо в результати пошуку замість даних фіду. Жодних додаткових запитів. */
  var LIVE_KEY = 'sc37-live', LIVE_TTL = 12 * 3600e3, live = null;
  function liveLoad() {
    if (live) return live;
    try { live = JSON.parse(localStorage.getItem(LIVE_KEY) || '{}') || {}; } catch (e) { live = {}; }
    var now = Date.now();
    Object.keys(live).forEach(function (u) { if (!live[u] || now - live[u][1] > LIVE_TTL) delete live[u]; });
    return live;
  }
  function liveSave() { try { localStorage.setItem(LIVE_KEY, JSON.stringify(live)); } catch (e) {} }
  function stockText(t) {
    t = lower(t || '');
    if (!t) return null;
    if (/немає|відсутн|нет в наличии|под заказ|під замовлення|очікується|ожидается/.test(t)) return 0;
    if (/в наявності|є в наявності|закінчується|в наличии|заканчивается|достатньо/.test(t)) return 1;
    return null;
  }
  function pathOf(href) { try { return new URL(href, location.href).pathname; } catch (e) { return ''; } }
  // зібрати наявність з карток каталогу і картки товару на поточній сторінці
  function harvestLive() {
    liveLoad();
    var now = Date.now(), n = 0;
    [].forEach.call(document.querySelectorAll('.catalogCard, .catalog-card, .productsSlider-item, .product-card'), function (c) {
      if (c.closest('.sc37-res, .sc37-dd')) return;
      var a = c.querySelector('a[href]'), av = c.querySelector('[class*="availability"], [class*="Availability"], .catalog-card__presence');   // __presence — мобільна версія і шаблон «Альтернативна енергетика"
      var s = av ? stockText(av.textContent) : null, u = a ? pathOf(a.getAttribute('href')) : '';
      if (u && s != null) { live[u] = [s, now]; n++; }
    });
    var pa = document.querySelector('.product-header__availability, .product__availability, [class*="product"][class*="availability"]');
    if (pa && !pa.closest('.catalogCard, .catalog-card')) {
      var cs = stockText(pa.textContent), cu = pathOf((document.querySelector('link[rel=canonical]') || {}).href || location.href);
      var pm = document.querySelector('[itemprop="offers"] [itemprop="price"], .product-card__price [itemprop="price"]');
      var cp = pm ? Math.round(parseFloat(String(pm.getAttribute('content') || '').replace(',', '.'))) || 0 : 0;
      if (cs != null && cu) { live[cu] = cp ? [cs, now, cp] : [cs, now]; n++; }
    }
    if (n) { liveSave(); if (IDX) applyLive(IDX); }
    return n;
  }
  // підставити свіжу наявність у товари індексу (до пошуку — щоб «в наявності» й піднімало вище)
  function applyLive(idx) {
    if (!idx) return;
    liveLoad();
    Object.keys(live).forEach(function (u) {
      var d = idx.byUrl && idx.byUrl[u];
      if (!d) return;
      d.s = live[u][0];
      if (live[u][2]) d.p = live[u][2];                       // ціна з сайту (12.11.2026) — індекс з фіду раз на добу
    });
  }
  scReady(scSafe(37, function () { harvestLive(); setTimeout(scSafe(37, harvestLive), 2500); }));

  /* ---------- перевірка наявності й ціни по сторінці товару (12.11.2026) ----------
   * Індекс (ціни) збирається з фіду раз на ніч, а фіди Хорошопу (звідки stock.json) після оновлення з фіду
   * постачальника перебудовуються не одразу. Тому показані в результатах товари перевіряємо по самій сторінці
   * товару (scProduct: читає лише початок сторінки до мітки наявності, не більше 2 одночасно, кеш 1 год)
   * і, якщо наявність або ціна інші, одразу перемальовуємо список.
   * Перевіряються лише показані товари (у підказках — перші 4, на сторінці — картки, що з'явились на екрані),
   * кожен раз за відкриття сторінки;
   * свіжа відповідь (з ціною) зберігається в sc37-live і використовується далі без запитів. */
  var verified = {}, VERIFY_FRESH = 15 * 60e3;
  function verifyLive(items, onChange) {
    if (typeof scProduct !== 'function' || typeof scInStock !== 'function') return;
    liveLoad();
    var now = Date.now(), t = 0;
    items.forEach(function (it) {
      if (!it || !it.u || verified[it.u]) return;
      var lv = live[it.u];
      if (lv && lv[2] && now - lv[1] < VERIFY_FRESH) return;     // щойно бачили на самому сайті — вже підставлено
      verified[it.u] = 1;
      scProduct(it.u, VERIFY_FRESH).then(scSafe(37, function (p) {
        if (!p || !p.avail) return;
        var s = scInStock(p.avail) ? 1 : 0, pr = +String(p.price || '').replace(/\D/g, '') || 0;
        live[it.u] = pr ? [s, Date.now(), pr] : [s, Date.now()];
        liveSave();
        if (s !== it.s || (pr && pr !== it.p)) {
          it.s = s;
          if (pr) it.p = pr;
          clearTimeout(t);
          t = setTimeout(scSafe(37, onChange), 150);                // кілька відповідей поспіль — одна перемальовка
        }
      }));
    });
  }

  /* ---------- «Ви шукали» — останні запити в цьому браузері ---------- */
  var HIST_KEY = 'sc37-hist';
  function histGet() { try { var h = JSON.parse(localStorage.getItem(HIST_KEY) || '[]'); return Array.isArray(h) ? h : []; } catch (e) { return []; } }
  function histAdd(q) {
    q = String(q || '').trim().slice(0, 80);
    if (q.length < 2) return;
    var h = histGet().filter(function (x) { return lower(x) !== lower(q); });
    h.unshift(q);
    try { localStorage.setItem(HIST_KEY, JSON.stringify(h.slice(0, 6))); } catch (e) {}
  }
  function histClear() { try { localStorage.removeItem(HIST_KEY); } catch (e) {} }

  scStyle('sc37-css', [
    'html.sc-srch .search-results,html.sc-srch-wait .search-results{display:none!important}',
    '.sc37-dd{position:absolute;z-index:10050;background:#fff;border:1px solid #e3e3e3;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.12);overflow:auto;font-size:14px;line-height:1.3;text-align:left}',
    '.sc37-dd a{display:flex;align-items:center;gap:10px;padding:8px 12px;color:#222;text-decoration:none;border-bottom:1px solid #f1f1f1}',
    '.sc37-dd a:hover,.sc37-dd a.is-active{background:#f3f8f3}',
    '.sc37-dd img{width:44px;height:44px;object-fit:contain;flex:0 0 44px}',
    '.sc37-dd .sc37-n{flex:1;min-width:0}',
    '.sc37-dd .sc37-p{font-weight:700;white-space:nowrap;margin-top:2px}',
    '.sc37-dd .sc37-out{color:#999;font-weight:400;font-size:12px;margin-left:6px}',
    '.sc37-dd .sc37-all{justify-content:center;font-weight:600;color:#2a9d4a;border-bottom:0}',
    '.sc37-dd .sc37-none{padding:12px;color:#666}',
    '.sc37-res{margin:0 0 30px}',
    '.sc37-res__bar{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin:0 0 14px;color:#555}',
    '.sc37-res__bar label{display:flex;gap:6px;align-items:center;cursor:pointer;white-space:nowrap}',
    '.sc37-res__bar input[type=checkbox]{appearance:auto;-webkit-appearance:checkbox;position:static;opacity:1;width:16px;height:16px;margin:0}',
    '.sc37-res__bar select{width:auto;padding:6px 8px;border:1px solid #ddd;border-radius:6px;background:#fff;font-size:14px}',
    '.sc37-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:12px}',
    '.sc37-card{display:flex;flex-direction:column;border:1px solid #e6e6e6;border-radius:8px;padding:10px;color:#222;text-decoration:none;background:#fff}',
    '.sc37-card:hover{border-color:#2a9d4a}',
    '.sc37-buy{margin-top:8px;border:0;border-radius:6px;background:#2a9d4a;color:#fff;font-weight:600;font-size:14px;padding:8px 6px;cursor:pointer}',
    '.sc37-buy:hover{background:#1f7a39}.sc37-buy[disabled]{opacity:.7;cursor:default}',
    '.sc37-card img{width:100%;aspect-ratio:1/1;object-fit:contain;margin-bottom:8px}',
    // немає фото / не відкрилось — сіра заглушка того ж розміру, щоб картки не «стрибали»
    '.sc37-noimg{display:block;width:100%;aspect-ratio:1/1;margin-bottom:8px;border-radius:6px;background:#f4f5f4 url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 24 24%27%3E%3Cpath fill=%27%23c8ccc8%27 d=%27M21 19V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2zM8.5 13.5l2.5 3 3.5-4.5 4.5 6H5l3.5-4.5z%27/%3E%3C/svg%3E") center/32% no-repeat}',
    '.sc37-dd .sc37-noimg{width:44px;height:44px;flex:0 0 44px;margin:0;aspect-ratio:auto}',
    '.sc37-card .sc37-b{font-size:12px;color:#888}',
    '.sc37-card .sc37-t{font-size:14px;line-height:1.3;margin:4px 0 8px;flex:1}',
    '.sc37-card .sc37-pr{font-weight:700;font-size:16px}',
    '.sc37-card .sc37-st{font-size:12px;margin-top:4px;color:#2a9d4a}',
    '.sc37-card .sc37-st.is-out{color:#999}',
    '.sc37-more{display:block;margin:16px auto 0;padding:10px 24px;border:1px solid #2a9d4a;border-radius:6px;background:#fff;color:#2a9d4a;font-weight:600;cursor:pointer}',
    '.sc37-note{margin:0 0 12px;color:#666}',
    // категорії / бренди у підказках і на сторінці результатів (10.11.2026)
    '.sc37-dd .sc37-fac{padding:8px 12px 4px;border-bottom:1px solid #f1f1f1}',
    '.sc37-dd .sc37-h{display:flex;justify-content:space-between;align-items:center;font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:#999;margin:0 0 6px}',
    '.sc37-chips{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 6px}',
    '.sc37-dd a.sc37-chip,.sc37-res a.sc37-chip,.sc37-chip{display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border:1px solid #dfe5df;border-radius:14px;background:#f7faf7;color:#333;font-family:inherit;font-size:13px;font-weight:400;margin:0;line-height:1.3;text-decoration:none;white-space:nowrap;cursor:pointer}',
    '.sc37-dd a.sc37-chip:hover,.sc37-chip:hover,.sc37-chip.is-on{border-color:#2a9d4a;background:#eaf6ee;color:#1f7a39}',
    '.sc37-chip i{font-style:normal;color:#999;font-size:12px}',
    '.sc37-dd button.sc37-clr{all:unset;cursor:pointer;color:#2a9d4a;text-transform:none;letter-spacing:0;font-size:12px}',
    '.sc37-dd a.sc37-hist{padding:7px 12px;color:#444}',
    '.sc37-dd a.sc37-hist:before{content:"\\21BA";color:#bbb;margin-right:2px}',
    '.sc37-res .sc37-chips{margin:0 0 10px}',
    '.sc37-dd a.sc37-go{display:flex;justify-content:space-between;align-items:center;gap:8px;margin:8px;padding:11px 14px;border-radius:10px;background:#2a9d4a;color:#fff;font-weight:600;font-size:15px;text-decoration:none}',
    '.sc37-dd a.sc37-go span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}',
    '.sc37-dd a.sc37-go b{flex:0 0 auto;font-weight:600;opacity:.9;font-size:13px}',
    '.sc37-dd a.sc37-go.is-active,.sc37-dd a.sc37-go:hover{background:#1f7a39;color:#fff}',
    '.sc37-dd .sc37-fix{padding:7px 12px;font-size:13px;color:#666;background:#fafafa;border-bottom:1px solid #f1f1f1}',
    '.sc37-res .sc37-lbl{color:#888;font-size:13px;margin-right:2px;align-self:center}',
    '@media (max-width:767px){.sc37-grid{grid-template-columns:repeat(2,1fr);gap:8px}.sc37-card{padding:8px}.sc37-dd{position:fixed;left:0!important;right:0;width:auto!important;border-radius:0}',
    '.sc37-chips{flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none}.sc37-chips::-webkit-scrollbar{display:none}}'
  ].join('\n'));

  /* ---------- підказки під полем ---------- */
  var dd = null, ddInput = null, active = -1, lastQ = '', timer = 0;
  function hide() { if (dd) dd.style.display = 'none'; active = -1; }
  function place(input) {
    var r = input.getBoundingClientRect(), mobile = window.innerWidth < 768;
    if (mobile) { dd.style.top = (r.bottom + 4) + 'px'; dd.style.maxHeight = (window.innerHeight - r.bottom - 8) + 'px'; }
    else {
      var form = input.closest('form') || input;
      var fr = form.getBoundingClientRect();
      dd.style.left = (fr.left + window.pageXOffset) + 'px';
      dd.style.top = (fr.bottom + window.pageYOffset + 4) + 'px';
      dd.style.width = Math.max(fr.width, 520) + 'px';
      dd.style.maxHeight = '70vh';
    }
  }
  function ensureDd() {
    if (dd) return;
    dd = document.createElement('div');
    dd.className = 'sc37-dd';
    document.body.appendChild(dd);
    dd.addEventListener('mousedown', function (e) { e.preventDefault(); });   // не втрачати фокус поля
    dd.addEventListener('click', scSafe(37, function (e) {
      if (e.target.closest('.sc37-clr')) {                       // «Очистити» історію
        histClear(); hide();
        if (ddInput) ddInput.focus();
        return;
      }
      var h = e.target.closest('a.sc37-hist');
      if (h) return;                                              // перехід за запитом з історії — звичайне посилання
      var a = e.target.closest('a[data-i]');
      if (a) try { if (typeof window.gtag === 'function') window.gtag('event', 'sc_search_click', { search_term: lastQ.slice(0, 100), position: +a.getAttribute('data-i') + 1, place: 'dropdown' }); } catch (x) {}
      var f = e.target.closest('a[data-f]');
      if (f) try { if (typeof window.gtag === 'function') window.gtag('event', 'sc_search_facet', { search_term: lastQ.slice(0, 100), facet: f.getAttribute('data-f'), place: 'dropdown' }); } catch (x) {}
      if (a || f || e.target.closest('a.sc37-all')) histAdd(lastQ);
    }));
  }
  function render(input, q) {
    ensureDd();
    ddInput = input;
    var r = search(IDX, q), top = r.items.slice(0, 8), html = '';
    // категорії (до 4) і бренди (до 4, лише якщо їх кілька й бренд не вказано в самому запиті)
    if (top.length && r.total > 3) {
      var cats = r.cats.slice(0, 4), qn = ' ' + normText(q).join(' ') + ' ';
      var brands = r.brands.length > 1 ? r.brands.filter(function (b) { return qn.indexOf(' ' + lower(b.name) + ' ') < 0; }).slice(0, 4) : [];
      if (cats.length > 1 || brands.length) {
        html += '<div class="sc37-fac">';
        if (cats.length > 1) html += '<div class="sc37-h">Категорії</div><div class="sc37-chips">' + cats.map(function (c) {
          return '<a class="sc37-chip" data-f="cat" href="' + esc(resultsUrl(q, c.name)) + '">' + esc(c.name) + ' <i>' + c.count + '</i></a>';
        }).join('') + '</div>';
        if (brands.length) html += '<div class="sc37-h">Бренди</div><div class="sc37-chips">' + brands.map(function (b) {
          return '<a class="sc37-chip" data-f="brand" href="' + esc(resultsUrl(q, '', b.name)) + '">' + esc(b.name) + ' <i>' + b.count + '</i></a>';
        }).join('') + '</div>';
        html += '</div>';
      }
    }
    // мобільна версія Хорошопу не має видимої кнопки «шукати» (лише Enter на клавіатурі) — велика кнопка
    // одразу під полем, над клавіатурою; «Усі результати» внизу списку на телефоні не видно
    if (top.length && window.innerWidth < 768) html = '<a class="sc37-go sc37-nav" href="' + resultsUrl(q) + '"><span>Шукати «' + esc(q.slice(0, 40)) + '»</span><b>' + r.total + ' ' + plural(r.total, ['товар', 'товари', 'товарів']) + ' →</b></a>' + html;
    var fx = top.length ? fixedText(q, r) : '';
    // «комплект відеоспостереження на 4 камери» — з 23.11.2026 є готові комплекти: посилання на категорію + збирач (блок 46)
    if (/комплект|набор|набір/i.test(q) && /домоф|панел\S* виклик|панел\S* вызов/i.test(q)) html += '<div class="sc37-fix"><a href="/komplekty-videodomofoniv/2311/" style="font-weight:700">🔔 Усі готові комплекти відеодомофонів →</a> · з замком і ДБЖ, на 10% дешевше</div>';
    else if (/комплект|набор|набір/i.test(q) && /в[іи]део|камер|спостереж|наблюд/i.test(q)) html += '<div class="sc37-fix sc37-kit"><a href="/komplekty-videonahliadu/" style="font-weight:700">🎥 Усі готові комплекти відеонагляду →</a> · <a href="#kit">або зібрати під себе</a></div>';
    else { var nt = top.length ? noteFor(q) : ''; if (nt) html += '<div class="sc37-fix">' + nt + '</div>'; }
    if (fx) html += '<div class="sc37-fix">Показано для: <b>' + esc(fx) + '</b></div>';
    if (r.qnote && top.length) html += '<div class="sc37-fix">Підходять: <b>' + esc(r.qnote) + '</b></div>';
    top.forEach(function (it, i) {
      html += '<a class="sc37-nav" href="' + esc(it.u) + '" data-i="' + i + '">' + (it.i ? '<img src="' + esc(it.i) + '" alt="" loading="lazy">' : '<span class="sc37-noimg"></span>') +
        '<span class="sc37-n">' + esc(it.n) + '<div class="sc37-p">' + price(it.p) + (it.s ? '' : '<span class="sc37-out">немає в наявності</span>') + '</div></span></a>';
    });
    if (top.length) html += (r.partial ? '<div class="sc37-none" style="padding:6px 12px;font-size:13px">Точного збігу немає — показуємо схожі.</div>' : '') +
      '<a class="sc37-all sc37-nav" href="' + resultsUrl(q) + '">Усі результати (' + r.total + ') →</a>';
    else if (STORE_RE.test(q)) html = '<div class="sc37-fix">' + noteFor(q) + '</div>';
    else html = '<div class="sc37-none">Нічого не знайшли за «' + esc(q) + '». Спробуйте інакше або <a class="sc37-all" href="' + resultsUrl(q) + '" style="display:inline;padding:0">шукати по всьому сайту</a>.</div>';
    dd.innerHTML = html;
    dd.style.display = 'block';
    active = -1;
    place(input);
    if (q !== lastQ) { lastQ = q; clearTimeout(render.t); render.t = setTimeout(function () { ga(q, r, 'dropdown'); }, 1500); }
    // наявність і ціну показаних — перевіряємо по сторінці товару, коли покупець перестав друкувати
    clearTimeout(render.v);
    var top4 = top.slice(0, 4);                                  // лише перші 4 — їх бачать найчастіше, менше запитів
    if (top4.some(function (it) { return !verified[it.u]; })) render.v = setTimeout(scSafe(37, function () {
      if (input.value.trim() !== q || dd.style.display === 'none') return;
      verifyLive(top4, function () {
        if (ddInput === input && dd.style.display !== 'none' && input.value.trim() === q) render(input, q);
      });
    }), 350);
  }
  function onInput(e) {
    var input = e.target;
    if (!input.matches || !input.matches('input[name="q"]')) return;
    var q = input.value.trim();
    clearTimeout(timer);
    if (q.length < 2) return q.length ? hide() : showHist(input);
    // індекс ще вантажиться — не показуємо підказки Хорошопу (вони часто не про те), а «Шукаємо…»
    if (!IDX) {
      document.documentElement.classList.add('sc-srch-wait');
      ensureDd(); ddInput = input;
      dd.innerHTML = '<div class="sc37-none sc37-wait">Шукаємо «' + esc(q.slice(0, 40)) + '»…</div>';
      dd.style.display = 'block'; active = -1; place(input);
    }
    timer = setTimeout(function () { load(scSafe(37, function () { if (input.value.trim() === q) render(input, q); })); }, IDX ? 120 : 0);
  }
  // фото не відкрилось (застаріла мініатюра) — заглушка замість «битої» картинки
  document.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t.tagName === 'IMG' && t.closest && t.closest('.sc37-card, .sc37-dd')) {
      var ph = document.createElement('span');
      ph.className = 'sc37-noimg';
      t.parentNode.replaceChild(ph, t);
    }
  }, true);
  // порожнє поле — «Ви шукали» (останні запити з цього браузера)
  function showHist(input) {
    var h = histGet();
    if (!h.length) return hide();
    ensureDd();
    ddInput = input;
    dd.innerHTML = '<div class="sc37-fac" style="border:0;padding-bottom:0"><div class="sc37-h">Ви шукали <button type="button" class="sc37-clr">Очистити</button></div></div>' +
      h.map(function (q) { return '<a class="sc37-hist sc37-nav" href="' + esc(resultsUrl(q)) + '">' + esc(q) + '</a>'; }).join('');
    dd.style.display = 'block';
    active = -1;
    place(input);
  }
  document.addEventListener('focusin', scSafe(37, function (e) {
    if (!(e.target.matches && e.target.matches('input[name="q"]'))) return;
    // клавіша Enter на телефоні — з написом/лупою «Пошук», а не «Далі»/«↵»
    if (!e.target.getAttribute('enterkeyhint')) e.target.setAttribute('enterkeyhint', 'search');
    load(function () {});
    var v = e.target.value.trim();
    if (v.length >= 2 && IDX) render(e.target, v);
    else if (!v) showHist(e.target);
  }));
  document.addEventListener('input', scSafe(37, onInput), true);
  document.addEventListener('focusout', function (e) { if (e.target === ddInput) setTimeout(hide, 150); });
  document.addEventListener('keydown', scSafe(37, function (e) {
    if (!dd || dd.style.display === 'none' || e.target !== ddInput) return;
    var links = dd.querySelectorAll('a.sc37-nav');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length;
      [].forEach.call(links, function (a, i) { a.classList.toggle('is-active', i === active); });
    } else if (e.key === 'Enter') {
      e.preventDefault(); e.stopPropagation();
      var q = ddInput.value.trim();
      if (!q && !(active >= 0 && links[active])) return hide();   // порожнє поле, відкрита лише історія
      if (q.length >= 2) histAdd(q);
      location.href = active >= 0 && links[active] ? links[active].getAttribute('href') : resultsUrl(q);
    } else if (e.key === 'Escape') hide();
  }), true);
  window.addEventListener('resize', function () { if (dd && dd.style.display !== 'none' && ddInput) place(ddInput); });

  /* ---------- голосовий пошук (10.11.2026) ----------
   * Кнопка-мікрофон у полі пошуку — лише там, де браузер уміє розпізнавати мову (Chrome / Android,
   * Safari на iPhone з увімкненою диктовкою). Розпізнає українську (і російську — браузер сам).
   * Сказане → сторінка результатів. Нічого не вантажить, поки не натиснули. GA4: sc_search_voice. */
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SR) {
    scStyle('sc37-mic-css', [
      '.sc37-mic{position:absolute;top:50%;transform:translateY(-50%);z-index:2;width:30px;height:30px;padding:0;margin:0;border:0;border-radius:50%;background:transparent;color:#8a8a8a;cursor:pointer;display:flex;align-items:center;justify-content:center}',
      '.sc37-mic:hover{color:#2a9d4a}',
      '.sc37-mic svg{width:18px;height:18px;fill:currentColor}',
      '.sc37-mic.is-on{color:#fff;background:#d6322b;animation:sc37pulse 1.2s infinite}',
      '@keyframes sc37pulse{0%{box-shadow:0 0 0 0 rgba(214,50,43,.5)}100%{box-shadow:0 0 0 10px rgba(214,50,43,0)}}'
    ].join('\n'));
    var MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z"/></svg>';
    var rec = null, recBtn = null;
    var addMic = function (input) {
      if (!input || input._scMic || !input.offsetParent) return;
      var box = input.parentElement;
      if (!box) return;
      input._scMic = 1;
      if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sc37-mic';
      btn.setAttribute('aria-label', 'Голосовий пошук');
      btn.title = 'Голосовий пошук';
      btn.innerHTML = MIC;
      box.appendChild(btn);
      var pr0 = parseInt(getComputedStyle(input).paddingRight, 10) || 0;
      // праворуч від поля бувають кнопки «шукати» і «очистити» (на мобільній — хрестик з'являється, коли є текст),
      // тож місце перераховуємо при кожному введенні: мікрофон завжди лівіше від них
      var place = function () {
        var right = 4, ir = input.getBoundingClientRect();
        [].forEach.call(box.parentNode.querySelectorAll('button, [type=submit]'), function (b) {
          if (b === btn) return;
          var br = b.getBoundingClientRect();
          if (br.width && br.top < ir.bottom && br.bottom > ir.top && br.left >= ir.left + ir.width / 2 && br.right <= ir.right + 2) right = Math.max(right, Math.round(ir.right - br.left) + 2);
        });
        var br0 = box.getBoundingClientRect();
        btn.style.right = (right + Math.round(br0.right - ir.right)) + 'px';
        input.style.paddingRight = Math.max(pr0, right + 32) + 'px';
      };
      place();
      ['input', 'focus', 'keyup'].forEach(function (ev) { input.addEventListener(ev, function () { setTimeout(place, 0); }); });
      btn.addEventListener('mousedown', function (e) { e.preventDefault(); });
      btn.addEventListener('click', scSafe(37, function (e) {
        e.preventDefault(); e.stopPropagation();
        if (rec) { rec.stop(); return; }
        rec = new SR();
        rec.lang = /^ru/i.test(document.documentElement.lang || '') ? 'ru-RU' : 'uk-UA';
        rec.interimResults = true;
        rec.maxAlternatives = 1;
        recBtn = btn;
        btn.classList.add('is-on');
        var said = '';
        rec.onresult = function (ev) {
          said = '';
          for (var i = 0; i < ev.results.length; i++) said += ev.results[i][0].transcript;
          input.value = said;
        };
        rec.onerror = function () { said = ''; };
        rec.onend = scSafe(37, function () {
          btn.classList.remove('is-on');
          rec = null; recBtn = null;
          said = said.replace(/[.?!]+$/, '').trim();
          if (said.length < 2) return;
          try { if (typeof window.gtag === 'function') window.gtag('event', 'sc_search_voice', { search_term: said.slice(0, 100) }); } catch (x) {}
          histAdd(said);
          location.href = resultsUrl(said);
        });
        try { rec.start(); } catch (x) { btn.classList.remove('is-on'); rec = null; }
      }));
    };
    var addMics = function () { [].forEach.call(document.querySelectorAll('input[name="q"]'), addMic); };
    scReady(scSafe(37, addMics));
    setTimeout(scSafe(37, addMics), 2000);                      // Хорошоп дорендерює шапку
    document.addEventListener('focusin', scSafe(37, function (e) { if (e.target.matches && e.target.matches('input[name="q"]')) addMic(e.target); }));
  }

  /* ---------- сторінка результатів ---------- */
  if (/^\/katalog\/search\/?$/.test(location.pathname)) {
    var sp = new URLSearchParams(location.search);
    var q = (sp.get('q') || '').trim(), selCat = sp.get('k') || '', selBrand = sp.get('b') || '';
    var selA = {}, selF = {};                                   // характеристики: &a=mp:4,f:poe
    (sp.get('a') || '').split(',').forEach(function (x) { var p = x.split(':'); if (p.length === 2 && p[1]) { if (p[0] === 'f') selF[p[1]] = 1; else selA[p[0]] = p[1]; } });
    if (!q) return;
    histAdd(q);
    load(scSafe(37, function () {
      harvestLive(); applyLive(IDX);                           // картки Хорошопу на цій сторінці — найсвіжіша наявність
      var r = search(IDX, q);
      ga(q, r, 'page');
      if (!r.total) {                              // нічого — лишаємо результати Хорошопу
        // 01.12.2026: «SafeCity» у пошуку — посилання на контакти над порожньою видачею
        var h1s = STORE_RE.test(q) && document.querySelector('h1');
        if (h1s && !document.querySelector('.sc37-store')) h1s.insertAdjacentHTML('afterend', '<p class="sc37-note sc37-store">' + noteFor(q) + '</p>');
        return;
      }
      if (document.querySelector('.sc37-res')) return;
      // ПК: ховаємо .catalog__middle (фільтри + сітка), заголовок лишається; мобільна: у section.catalog
      // ховаємо все, крім заголовка й хлібних крихт
      var hideEls = [], anchor = null, mid = document.querySelector('.catalog__middle');
      if (mid) { hideEls = [mid]; anchor = mid; }
      else {
        var cat = document.querySelector('section.catalog, .catalog'), h1 = cat && cat.querySelector('h1');
        if (!cat) return;
        [].forEach.call(cat.children, function (ch) { if (!ch.querySelector('h1') && ch.tagName !== 'H1' && !/breadcrumb/.test(ch.className)) hideEls.push(ch); });
        anchor = hideEls[0];
        if (!anchor) return;
      }
      var box = document.createElement('div');
      box.className = 'sc37-res';
      // 11.11.2026: сортування (&s=) і «лише в наявності» (&st=1) — у посиланні, кількість показаних і місце на
      // сторінці — в history.state: «Назад» з товару повертає до того самого списку на тому самому місці
      var onlyStock = sp.get('st') === '1', sort = /^(asc|desc)$/.test(sp.get('s') || '') ? sp.get('s') : 'rel', shown = 0, list = r.items, PAGE = 24;
      var hs0 = (function () { try { return history.state && typeof history.state === 'object' ? history.state : {}; } catch (x) { return {}; } })();
      var restoreN = +hs0.sc37n || 0, restoreY = +hs0.sc37y || 0;
      function sameUrl(u) {
        try {
          var a = new URL(u, location.href), b = new URL(location.href);
          if (a.pathname.replace(/\/$/, '') !== b.pathname.replace(/\/$/, '')) return false;
          var norm = function (sp) { var e = []; sp.forEach(function (v, k) { e.push(k + '=' + v); }); return e.sort().join('&'); };
          return norm(a.searchParams) === norm(b.searchParams);
        } catch (x) { return false; }
      }
      function saveState(withScroll) {
        try {
          var st = {}, hs = history.state;
          if (hs && typeof hs === 'object') for (var k in hs) st[k] = hs[k];
          st.sc37n = shown;
          st.sc37y = withScroll ? window.pageYOffset : 0;
          // 12.11.2026: якщо параметри ті самі (клік по картці, «Показати ще»), посилання не міняємо —
          // інакше GA4 (enhanced measurement, зміни історії) рахує зайвий page_view + view_search_results
          // з порожнім search_term (було сотні на день). Порівнюємо розкодовані параметри: '+' і '%20' — одне й те саме.
          var url = resultsUrl(q, selCat, selBrand, aParam()) + (sort !== 'rel' ? '&s=' + sort : '') + (onlyStock ? '&st=1' : '');
          if (sameUrl(url)) history.replaceState(st, '');
          else history.replaceState(st, '', url);
        } catch (x) {}
      }
      [].forEach.call(document.querySelectorAll('.catalog__top-col--right'), function (el) { el.style.visibility = 'hidden'; });   // сортування Хорошопу не діє на наш список
      function cards(from, to, arr) {
        return arr.slice(from, to).map(function (it, i) {
          return '<a class="sc37-card" href="' + esc(it.u) + '" data-i="' + (from + i) + '">' + (it.i ? '<img src="' + esc(it.i) + '" alt="' + esc(it.n) + '" loading="lazy">' : '<span class="sc37-noimg"></span>') +
            (it.b ? '<span class="sc37-b">' + esc(it.b) + '</span>' : '') + '<span class="sc37-t">' + esc(it.n) + '</span>' +
            '<span class="sc37-pr">' + price(it.p) + '</span><span class="sc37-st' + (it.s ? '' : ' is-out') + '">' + (it.s ? 'В наявності' : 'Немає в наявності') + '</span>' +
            (it.s ? '<button type="button" class="sc37-buy" data-u="' + esc(it.u) + '">Купити</button>' : '') + '</a>';
        }).join('');
      }
      // фільтр з посилання (категорія / бренд з підказок), якого серед знайденого немає, — ігноруємо
      if (selCat && !r.cats.some(function (c) { return c.name === selCat; })) selCat = '';
      if (selBrand && !r.brands.some(function (b) { return b.name === selBrand; })) selBrand = '';
      function chips(label, key, all, sel) {
        if (all.length < 2) return '';
        return '<div class="sc37-chips"><span class="sc37-lbl">' + label + ':</span>' +
          '<button type="button" class="sc37-chip' + (sel ? '' : ' is-on') + '" data-' + key + '="">Усі</button>' +
          all.slice(0, 12).map(function (x) {
            return '<button type="button" class="sc37-chip' + (x.name === sel ? ' is-on' : '') + '" data-' + key + '="' + esc(x.name) + '">' + esc(x.name) + ' <i>' + x.count + '</i></button>';
          }).join('') + '</div>';
      }
      // чи проходить товар усі фільтри, крім групи skip (щоб у кожній групі рахувати з урахуванням інших)
      function pass(it, skip) {
        if (skip !== 'k' && selCat && it.k !== selCat) return false;
        if (skip !== 'b' && selBrand && it.b !== selBrand) return false;
        if (onlyStock && !it.s) return false;
        var a = attrs(it);
        for (var g in selA) if (skip !== g && a[g] !== selA[g]) return false;
        for (var f in selF) if (skip !== 'f:' + f && !a.f[f]) return false;
        return true;
      }
      function aParam() {
        var p = [];
        Object.keys(selA).forEach(function (g) { p.push(g + ':' + selA[g]); });
        Object.keys(selF).forEach(function (f) { p.push('f:' + f); });
        return p.join(',');
      }
      // рядки фільтрів за характеристиками: лише ті, що справді ділять знайдене
      function attrRows() {
        var html = '';
        ATTR_NUM.forEach(function (g) {
          var base = list.filter(function (it) { return pass(it, g.id); }), cnt = {}, have = 0;
          base.forEach(function (it) { var v = attrs(it)[g.id]; if (v) { cnt[v] = (cnt[v] || 0) + 1; have++; } });
          var vals = Object.keys(cnt);
          if (!selA[g.id] && (vals.length < 2 || have < base.length * 0.4)) return;
          vals = vals.sort(function (a, b) { return cnt[b] - cnt[a]; }).slice(0, 10).sort(function (a, b) { return a - b; });
          html += '<div class="sc37-chips"><span class="sc37-lbl">' + g.label + ':</span>' + vals.map(function (v) {
            return '<button type="button" class="sc37-chip' + (selA[g.id] === v ? ' is-on' : '') + '" data-a="' + g.id + ':' + esc(v) + '">' + esc(g.fmt(v)) + ' <i>' + cnt[v] + '</i></button>';
          }).join('') + '</div>';
        });
        var fl = [];
        ATTR_FLAGS.forEach(function (f) {
          var base = list.filter(function (it) { return pass(it, 'f:' + f[0]); }), c = 0;
          base.forEach(function (it) { if (attrs(it).f[f[0]]) c++; });
          if (selF[f[0]] || (c >= 2 && c <= base.length * 0.95 && c >= base.length * 0.05)) fl.push([f[0], f[1], c]);
        });
        if (fl.length) html += '<div class="sc37-chips"><span class="sc37-lbl">Особливості:</span>' + fl.slice(0, 8).map(function (f) {
          return '<button type="button" class="sc37-chip' + (selF[f[0]] ? ' is-on' : '') + '" data-a="f:' + f[0] + '">' + f[1] + ' <i>' + f[2] + '</i></button>';
        }).join('') + '</div>';
        return html;
      }
      function draw() {
        // кількість у фільтрах — з урахуванням інших фільтрів
        var byBrand = list.filter(function (it) { return pass(it, 'k'); });
        var byCat = list.filter(function (it) { return pass(it, 'b'); });
        var arr = list.filter(function (it) { return pass(it); });
        if (sort === 'asc') arr.sort(function (a, b) { return a.p - b.p; });
        else if (sort === 'desc') arr.sort(function (a, b) { return b.p - a.p; });
        shown = Math.min(Math.max(PAGE, restoreN), arr.length);
        restoreN = 0;
        var fx = fixedText(q, r);
        var nt = noteFor(q);
        box.innerHTML = (nt ? '<p class="sc37-note">' + nt + '</p>' : '') + (fx ? '<p class="sc37-note">Показано результати для «<b>' + esc(fx) + '</b>»</p>' : '') +
          (r.qnote ? '<p class="sc37-note">Лише ті, що підходять: <b>' + esc(r.qnote) + '</b> (за характеристиками виробника)</p>' : '') +
          (r.partial ? '<p class="sc37-note">Точного збігу немає — схожі товари:</p>' : '') +
          chips('Категорія', 'k', facet(byBrand, 'k'), selCat) + chips('Бренд', 'b', facet(byCat, 'b'), selBrand) + attrRows() +
          '<div class="sc37-res__bar"><span>Знайдено: ' + arr.length + '</span><label><input type="checkbox"' + (onlyStock ? ' checked' : '') + '> лише в наявності</label>' +
          '<select aria-label="Сортування"><option value="rel">За відповідністю</option><option value="asc">Спочатку дешевші</option><option value="desc">Спочатку дорожчі</option></select></div>' +
          '<div class="sc37-grid">' + cards(0, shown, arr) + '</div>' + (arr.length > shown ? '<button type="button" class="sc37-more">Показати ще</button>' : '');
        box.querySelector('select').value = sort;
        box._arr = arr;
        watchCards();
      }
      // наявність / ціна з сторінки товару інші, ніж в індексі — той самий список, та сама кількість
      // (кілька відповідей поспіль — одна перемальовка)
      var redrawT = 0;
      function redraw() { clearTimeout(redrawT); redrawT = setTimeout(scSafe(37, function () { if (!box.isConnected) return; restoreN = shown; draw(); }), 200); }
      // перевіряємо картку, лише коли вона з'являється на екрані (а не всі показані одразу)
      var cardIO = null;
      function watchCards() {
        if (!('IntersectionObserver' in window)) { verifyLive((box._arr || []).slice(0, 12), redraw); return; }
        if (cardIO) cardIO.disconnect();
        cardIO = new IntersectionObserver(function (es) {
          es.forEach(function (e) {
            if (!e.isIntersecting) return;
            cardIO.unobserve(e.target);
            var it = (box._arr || [])[+e.target.getAttribute('data-i')];
            if (it) verifyLive([it], redraw);
          });
        }, { rootMargin: '150px 0px' });
        [].forEach.call(box.querySelectorAll('.sc37-card[data-i]'), function (c) {
          var it = (box._arr || [])[+c.getAttribute('data-i')];
          if (it && !verified[it.u]) cardIO.observe(c);
        });
      }
      box.addEventListener('change', scSafe(37, function (e) {
        if (e.target.type === 'checkbox') onlyStock = e.target.checked;
        else if (e.target.tagName === 'SELECT') sort = e.target.value;
        draw();
        saveState();
      }));
      box.addEventListener('click', scSafe(37, function (e) {
        var chip = e.target.closest('button.sc37-chip');
        if (chip) {
          var facetName;
          if (chip.hasAttribute('data-k')) { selCat = chip.getAttribute('data-k'); facetName = 'cat'; }
          else if (chip.hasAttribute('data-b')) { selBrand = chip.getAttribute('data-b'); facetName = 'brand'; }
          else {                                                    // характеристика: повторне натискання знімає
            var p = chip.getAttribute('data-a').split(':');
            facetName = p[0] === 'f' ? p[1] : p[0];
            if (p[0] === 'f') { if (selF[p[1]]) delete selF[p[1]]; else selF[p[1]] = 1; }
            else if (selA[p[0]] === p[1]) delete selA[p[0]]; else selA[p[0]] = p[1];
          }
          try { if (typeof window.gtag === 'function') window.gtag('event', 'sc_search_facet', { search_term: q.slice(0, 100), facet: facetName, place: 'page' }); } catch (x) {}
          draw();
          saveState();                                              // фільтр — у посиланні: «Назад» з товару повертає до того ж списку
          return;
        }
        if (e.target.classList.contains('sc37-more')) {
          var arr = box._arr, grid = box.querySelector('.sc37-grid');
          grid.insertAdjacentHTML('beforeend', cards(shown, shown + PAGE, arr));
          shown = Math.min(shown + PAGE, arr.length);
          if (shown >= arr.length) e.target.remove();
          saveState();
          watchCards();
          return;
        }
        // «Купити» просто зі списку (11.11.2026): штатний кошик Хорошопу, id товару — зі сторінки товару (блок 39);
        // не вийшло — відкриваємо картку товару
        var buy = e.target.closest('.sc37-buy');
        if (buy) {
          e.preventDefault(); e.stopPropagation();
          if (buy.disabled) return;
          var bu = buy.getAttribute('data-u');
          buy.disabled = true; buy.textContent = 'Додаємо…';
          (window.scProductId ? window.scProductId(bu) : Promise.reject(new Error('no api'))).then(function (id) {
            if (!id || typeof window.AjaxCart === 'undefined') throw new Error('no id');
            window.AjaxCart.getInstance().appendProduct({ type: 'product', id: +id }, undefined, true);
            buy.textContent = 'У кошику ✓';
            try { if (typeof window.gtag === 'function') window.gtag('event', 'sc_search_buy', { search_term: q.slice(0, 100), item_url: bu }); } catch (x) {}
            setTimeout(function () { buy.disabled = false; buy.textContent = 'Купити'; }, 2500);
          })['catch'](function () { saveState(true); location.href = bu; });
          return;
        }
        var a = e.target.closest('a[data-i]');
        if (a) saveState(true);
        if (a) try { if (typeof window.gtag === 'function') window.gtag('event', 'sc_search_click', { search_term: q.slice(0, 100), position: +a.getAttribute('data-i') + 1, place: 'page' }); } catch (x) {}
      }));
      draw();
      anchor.parentElement.insertBefore(box, anchor);
      hideEls.forEach(function (el) { el.style.display = 'none'; });
      watchCards();                                             // картки вже на сторінці — спостерігаємо за ними тут
      if (restoreY) setTimeout(function () { window.scrollTo(0, restoreY); }, 0);
    }));
  }
});

/* =====================================================================
 * 38. Швидкість відповіді сервера у реальних відвідувачів (10.11.2026)
 *     На форумі Хорошопу (club.horoshop.ua/t/497): один із двох серверів (51.68.107.5) відповідає 5–7 с
 *     замість 0,2 с; наш домен якраз на ньому і на 51.68.97.214. Браузер обирає сервер навмання,
 *     тож у частини відвідувачів білий екран. Міряємо час від запиту до першого байта сторінки і
 *     надсилаємо в GA4 подією з кошиком у назві (звіт «Події» без налаштувань):
 *     sc_ttfb_fast (< 1 с), sc_ttfb_slow (1–3 с), sc_ttfb_vslow (≥ 3 с); параметр ttfb_ms — точне значення.
 * ===================================================================== */
scModule(38, function () {
  'use strict';
  scIdle(scSafe(38, function () {
    var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    if (!nav || !nav.responseStart || nav.type === 'back_forward' || nav.transferSize === 0) return;   // з кешу — не показово
    var ms = Math.round(nav.responseStart - nav.requestStart);
    if (!(ms >= 0 && ms < 120000)) return;
    var bucket = ms < 1000 ? 'fast' : ms < 3000 ? 'slow' : 'vslow';
    var send = function () {
      if (typeof window.gtag !== 'function') return false;
      window.gtag('event', 'sc_ttfb_' + bucket, { ttfb_ms: ms, page_kind: document.querySelector('[itemtype*="schema.org/Product"]') ? 'product' : 'other', non_interaction: true });
      return true;
    };
    if (!send()) setTimeout(send, 3000);
  }));
});


/* =====================================================================
 * 39. Кошик → «До цього знадобиться» (10.11.2026)
 *     Щойно покупець натиснув «Купити», у вікні кошика (ПК і мобільна) над «Рекомендуємо придбати»
 *     Хорошопу (там схожі товари) показуємо доповнення до того, що вже в кошику: до реєстратора —
 *     жорсткий диск, до IP-камери — PoE-комутатор і кабель, до Wi-Fi-камери — карту пам'яті, до хаба
 *     Ajax — датчики того ж кольору, до відеодомофону — панель того ж бренду й типу (IP / аналог)…
 *     21.11.2026: АВР / перемикачі, реле напруги, ПЗІП AC і DC — те саме, що на картці (блок 19).
 *     Товари — з індексу пошуку (блок 37), лише в наявності, яких ще немає в кошику, до 4 шт.
 *     01.12.2026: у кошику — до 2 шт., по одному з двох найпотрібніших правил (4 показували — додавали ≈3 %).
 *     «До кошика» — штатний AjaxCart.appendProduct Хорошопу; id товару беремо зі сторінки товару
 *     (j-buy-button-widget-<id>) у мить натискання. Не вийшло — відкриваємо сторінку товару.
 *     GA4: sc_upsell_view, sc_upsell_add.
 * ===================================================================== */
scModule(39, function () {
  'use strict';
  var MAX = 4;

  // 18.11.2026: колір Ajax у назвах тепер латиницею (White/Black/Graphite…), частина ще кирилицею —
  // шукаємо без кольору, а колір звіряємо з назвою знайденого товару (обидва написання)
  var DARK = /чорн|black|graphite|графіт/i;
  function sameColor(n) { var d = DARK.test(n); return function (x) { return d ? DARK.test(x.n) : /біл|white/i.test(x.n); }; }
  function both(f, g) { return function (x) { return f(x) && (!g || g(x)); }; }
  function R(q, n, note, f) { return { q: q, n: n, note: note, f: f }; }
  // 11.11.2026: замок до панелі / кнопки / зчитувача — накладний на 280–300 кг (універсальний для вхідних дверей),
  // а не перший у пошуку (врізний вологозахищений)
  function lockR(note) { return R('замок електромагнітний накладний', 1, note, function (x) { return /\b(?:280|300)\s?kg\b/i.test(x.n) && !/\(DS\)/i.test(x.n); }); }
  // PoE-комутатор: до 1–2 IP-камер у кошику — малий (4 порти PoE), інакше перший у пошуку (8 портів)
  function poeR(cart) {
    var cams = cart.filter(function (c) { return c.k === 'Відеокамери' && /(^|\s)IP[\s-]/.test(c.n); }).length;
    return cams <= 2 ? R('poe-комутатор некерований', 1, 'PoE-комутатор на 4 камери: живлення й мережа одним кабелем', function (x) { return /(^|\D)[4-6]-портов/i.test(x.n); })
      : R('poe-комутатор некерований', 1, NOTE.poe);
  }
  // ДБЖ для роутера: до недорогого роутера — найдешевший з наявних, а не перший у пошуку
  function upsR(note, cheap) { var r = R('дбж для роутера', 1, note, function (x) { return x.k === 'ДБЖ для роутерів'; }); r.cheap = cheap; return r; }
  // 01.12.2026 (власник): до патч-панелі — найкоротший мережевий патч-корд з наявних (0.3–0.5 м, коли будуть; не довший за 1.5 м)
  function cordLen(n) { var m = String(n).match(/(\d+(?:\.\d+)?)\s?м(?![а-яіїєa-z])/i); return m ? +m[1] : 99; }
  function shortCordR(note) {
    var r = R('патч-корд мережевий utp', 1, note, function (x) { return /^Патч-корд мережевий/i.test(x.n) && /RJ-45/i.test(x.n) && cordLen(x.n) <= 1.5; });
    r.sort = function (a, b) { return cordLen(a.n) - cordLen(b.n) || (+a.p || 0) - (+b.p || 0); };
    return r;
  }
  function has(cart, re) { return cart.some(function (it) { return re.test(it.k + ' ' + it.n); }); }
  // аксесуар у «чужій» категорії (кронштейн у «Точках доступу», піддашок у «Відеопанелях») — до нього нічого не пропонуємо
  var ACC = /^(?:кронштейн|кріплення|піддашок|козирок|рамка|накладка|планка|куточок|монтажна|панель для|модуль|блок розеток|полиця|тримач)/i;
  var NOTE = {
    poe: 'Живлення й мережа для камер одним кабелем',
    utp: 'Кабель від камер до комутатора',
    patch: 'Підключити реєстратор / роутер',
    sd: 'Запис на саму камеру',
    hdd: 'Без диска реєстратор не записує',
    hdmi: 'Підключити монітор / телевізор',
    exitBtn: 'Відчинити двері зсередини',
    psu12: 'Живлення замка 12 В',
    lock: 'Відчинення дверей кнопкою з монітора',
    closer: 'Двері зачиняються самі — замок спрацює'
  };
  // захист щитка (21.11.2026): полюсність з назви — «2P», «TOQ7/2P», «1P+N» (= 2), «3P+N» (= 4), «2 полюси»
  function acPoles(t) { var m = String(t).match(/\b([1-4])P(?:\+N)?\b|(\d)\s?полюс/i); if (!m) return 0; var p = +(m[1] || m[2]); return /\+N/i.test(m[0]) ? p + 1 : p; }
  function acSpd(p) { return function (x) { return /^Обмежувач напруги/i.test(x.n) && /\bAC\b/.test(x.n) && /275V/i.test(x.n) && acPoles(x.n) === p; }; }
  function acAvr(p) { return function (x) { return /^АВР/i.test(x.n) && acPoles(x.n) === p; }; }
  var AC_U = { relay: '/rele-napruhy-ta-strumu-tovpd1-63vae-colorful-tomzn/' };
  // що запропонувати до товару в кошику: R(запит до пошуку, скільки, підпис, фільтр); cart — усі товари кошика
  function rules(it, cart) {
    // 11.11.2026: IP — не лише на початку назви («Тепловізійна IP-відеокамера»); монітори Akuvox / SIP — теж IP
    var isIp = function (x) { return /(^|\s)IP[\s-]/.test(x.n) || /\bSIP\b|akuvox/i.test(x.n); };
    var n = it.n, k = it.k, b = it.b, ip = isIp(it), out = [];
    var noSwitch = !has(cart, /комутатор/i), noLock = !has(cart, /замок|защіпка/i), noPsu = !has(cart, /блок живлення/i);
    switch (k) {
      case 'Відеокамери':
        // 17.11.2026: Ajax IndoorCam — слоту microSD немає, запис лише в Ajax NVR або хмару
        if (b === 'Ajax' && /indoorcam/i.test(n)) return [!has(cart, /nvr|реєстратор/i) && R('відеореєстратор ajax nvr', 1, 'Запис камери Ajax (microSD у камері немає)', sameColor(n))];
        if (/wi-?fi|imou|ezviz/i.test(n)) return [R("карта пам'яті microsd", 2, NOTE.sd),
          !has(cart, /дбж для роутер/i) && upsR('Камера працює, поки працює роутер, — ДБЖ тримає Wi-Fi без світла', true)];
        if (ip) return [b === 'Ajax' && !has(cart, /nvr|реєстратор/i) && R('відеореєстратор ajax nvr', 1, 'Запис камер Ajax', sameColor(n)), noSwitch && poeR(cart), R('кабель вита пара utp cat5e', 1, NOTE.utp), R('патч-корд мережевий utp', 1, NOTE.patch)];
        return [R('блок живлення 12v', 1, 'Живлення камер 12 В'), R('кабель коаксіальний rg-59', 1, 'Кабель від камери до реєстратора')];
      case 'Відеореєстратори':
        if (/^Нагрудний/.test(n)) return [];
        return [R('жорсткий диск purple', 2, NOTE.hdd), ip && !/poe/i.test(n) && noSwitch && R('poe-комутатор некерований', 1, NOTE.poe), R('кабель hdmi 2.0', 1, NOTE.hdmi)];
      case 'Відеодомофони':
        // відеодзвінок сам по собі, замок і панель йому не потрібні; Ajax DoorBell пише лише в Ajax NVR або хмару (17.11.2026)
        if (/^відеодзвінок|дзвінок/i.test(n)) return b === 'Ajax' && !has(cart, /nvr|реєстратор/i) ? [R('відеореєстратор ajax nvr', 1, 'Запис з дзвінка (або хмара Ajax)', sameColor(n))] : [];
        return [R('відеопанель ' + b, 2, 'Панель того ж бренду', function (x) { return isIp(x) === ip && x.k === 'Відеопанелі' && !ACC.test(x.n); }),
          noLock && lockR(NOTE.lock), R("карта пам'яті microsd", 1, 'Запис відвідувачів (якщо є слот microSD)')];
      case 'Відеопанелі':
        if (ACC.test(n)) return [];                         // піддашок, рамка, панель для врізного монтажу — не сама панель
        return [R('відеодомофон ' + b, 2, 'Монітор того ж бренду', function (x) { return isIp(x) === ip && x.k === 'Відеодомофони'; }),
          noLock && lockR(NOTE.lock), R('кнопка виходу', 1, NOTE.exitBtn)];
      case 'Комплекти відеодомофонів':
        return [noLock && lockR(NOTE.lock), R('кнопка виходу', 1, NOTE.exitBtn), noPsu && R('блок живлення 12v', 1, NOTE.psu12)];
      case 'Електромагнітні замки': {
        // кронштейн під модель — та сама відповідність, що й у блоці 19 на картці замка
        if (ACC.test(n)) return [];                         // кронштейн / планка до замка — не сам замок
        var kr = /kraft/i.test(n) ? 'kraft' : 'trinix', br = null;
        if (/\bTML-300LED\s*\(DS\)/i.test(n)) br = '/kronshtein-k-300lds-trinix/';
        else if (/\b(KRF|TML)-200\b/i.test(n)) br = '/kronshtein-k-200l-' + kr + '/';
        else if (/\b(KRF|TML)-300LED\b/i.test(n)) br = '/kronshtein-k-300l-' + kr + '/';
        else if (/\b(KRF|TML)-500LED\b/i.test(n)) br = '/kronshtein-k-500l-' + kr + '/';
        return [br && { u: br, n: 1, note: 'Кронштейн саме під цей замок (L — якщо двері відчиняються від замка)' }, R('кнопка виходу', 1, NOTE.exitBtn), noPsu && R('блок живлення 12v', 1, NOTE.psu12), R('дверний доводчик', 1, NOTE.closer)];
      }
      case 'Електромеханічні замки': case 'Електрозащіпки':
        return [R('кнопка виходу', 1, NOTE.exitBtn), noPsu && R('блок живлення 12v', 1, NOTE.psu12)];
      case 'Кнопки виходу': case 'Кодові клавіатури':
        if (/^коробка/i.test(n)) return [];                 // монтажна коробка для кнопки — не сама кнопка
        return [noLock && lockR('Замок, яким керує кнопка / клавіатура'), noPsu && R('блок живлення 12v', 1, NOTE.psu12)];
      case 'Зчитувачі': case 'Контролери': {
        // ключі — лише коли стандарт названо в назві (UHF, Dahua / Akuvox без стандарту — не вгадуємо)
        var em = /em-?marine/i.test(n), mf = /mifare/i.test(n);
        var key = /uhf/i.test(n) ? null : mf && !em ? 'картка mifare' : mf ? 'ключ-брелок em-marine mifare' : em ? 'ключ-брелок em-marine' : null;
        if (/^модуль|ліфт/i.test(n)) return [];
        return [key && R(key, 1, 'Ключі під стандарт зчитувача'), noLock && lockR('Замок, яким керує контролер'), R('кнопка виходу', 1, NOTE.exitBtn)];
      }
      case 'ДБЖ 12-24V': {
        var ah = (n.match(/під АКБ\s*(\d+(?:\.\d+)?)Ah/i) || [])[1];
        // 18.11.2026: лише АКБ тієї самої ємності (пошук «12v 18ah» першою давав АКБ 100 А·год — у бокс не стане);
        // 7 А·год = 7 / 7.2 / 9 А·год (один розмір корпусу); LiFePO4 — лише до ДБЖ з LiFePO4 у назві
        var ahRe = +ah === 7 ? /(^|\s)(7|7\.2|9)Ah/i : new RegExp('(^|\\s)' + String(ah).replace('.', '\\.') + 'Ah', 'i'), upsLfp = /lifepo4/i.test(n);
        return ah ? [R('акумулятор 12v ' + ah + 'ah', 1, /\b24V\b/i.test(n) ? 'Для ДБЖ 24 В потрібні 2 такі акумулятори 12 В' : 'Акумулятор потрібної ємності — купується окремо',
          function (x) { return x.k === 'Акумулятори для ДБЖ' && /\b12(\.8)?V\b/i.test(x.n) && ahRe.test(x.n) && (upsLfp || !/lifepo4/i.test(x.n)); })] : [];
      }
      case 'Системи накопичення енергії':
        // Marstek: батареї розширення — лише своєї серії (як у блоці 19)
        if (/MST-E2\.0ST/i.test(n)) return [!has(cart, /venus a\b(?!.*mst)/i) && { u: '/systema-rezervnoho-zhyvlennia-invertor-ta-batareia-vse-v-odnomu-marstek-venus-a-potuzhnist/', n: 1, note: 'Базовий блок Venus A — якщо його ще немає' }];
        if (/Venus A\b/i.test(n)) return [{ u: '/dodatkova-batareia-marstek-mst-e2-0st-do-systemy-nakopychennia-enerhii-marstek-venus-a-2-1/', n: 1, note: 'Батарея розширення Venus A (до 5 шт.)' }, { u: '/rozumnyi-lichilnyk-ct002-marstek/', n: 1, note: 'Лічильник для режиму власного споживання' }];
        if (/Venus D\b|MST-HI-2200/i.test(n) && !/MST-E2\.5ST-D/i.test(n)) return [{ u: '/dodatkova-batareia-marstek-mst-e2-5st-d-do-systemy-nakopychennia-enerhii-marstek-venus-d-2/', n: 1, note: 'Батарея розширення Venus D (до 6 шт.)' }];
        return [];
      case 'Маршрутизатори':
        return /маршрутизатор|роутер/i.test(n) && !/4g|lte/i.test(n) ? [upsR('Інтернет працює без світла', (+it.p || 0) < 3000)] : [];
      case 'Точки доступу':
        if (ACC.test(n)) return [];
        // 18.11.2026: комплекти мостів мають свої інжектори (частина — Passive PoE 24 В, інжектор 802.3 їх не живить)
        return [noSwitch && !/міст|мост/i.test(n) && R('poe-інжектор', 1, 'Живлення точки доступу по кабелю'), R('патч-корд мережевий utp', 1, NOTE.patch)];
      case 'Комутатори':
        return [R('патч-корд мережевий utp', 1, NOTE.patch), R('кабель вита пара utp cat5e', 1, 'Кабель до камер / точок доступу')];
      case 'Кабель вита пара':
        return [R('кримпер', 1, 'Обтиснути конектори RJ-45')];
      case 'Шафи та стійки':
        // 01.12.2026 (власник): патч-панель Keystone продається порожньою — до неї модулі Keystone RJ45
        // (до неекранованої — лише UTP-модулі, STP — до екранованої)
        if (/^патч-панель/i.test(n) && /keystone/i.test(n)) return [R('модуль keystone rj45', 1, 'Панель без гнізд — модулі Keystone ставляться в кожен порт', function (x) { return /^модуль keystone/i.test(x.n) && (/неекранован/i.test(n) ? !/\bSTP\b/.test(x.n) : true); }),
          shortCordR('Від панелі до комутатора')];
        if (/^патч-панель/i.test(n)) return [shortCordR('Від панелі до комутатора')];
        if (!/^(?:комутаційна |серверна |телекомунікаційна |настінна |підлогова )*(?:шафа|стійка)/i.test(n)) return [];   // полиці, блоки розеток, замки — це вже доповнення
        // 18.11.2026: лише шафи 19″ (з «6U» тощо в назві) — у металеві бокси 210×235 мм 19″-обладнання не стане;
        // полиця «для шафи глибиною N мм» — лише якщо шафа не мілкіша (глибина — друге число «600x450x370»)
        if (!/\d+U\b/.test(n)) return [];
        var depth = +((n.match(/\d{3,4}[xх]\s?(\d{3,4})[xх]/i) || [])[1] || 0);
        return [R('серверна полиця', 1, 'Полиця для реєстратора / роутера', function (x) { var d = +((x.n.match(/глибиною\s*(\d{3,4})/i) || [])[1] || 0); return !d || (depth && d <= depth); }),
          R('патч-панель', 1, 'Акуратне підключення кабелів'), R('блок розеток', 1, 'Живлення обладнання в шафі'),
          // 21.11.2026: у замовленнях шафа + патч-панель — разом з організатором
          R('кабельний організатор', 1, 'Укладання патч-кордів біля патч-панелі', function (x) { return /^Кабельний організатор/i.test(x.n) && !/кільце/i.test(x.n); })];
      case 'Портативні зарядні станції': {
        if (!/^портативна зарядна станція/i.test(n)) return [];
        var model = (n.match(/\b([A-Z]{1,3}\d{3,4}[A-Z]?)\b/) || [])[1];
        var pv = scPv360(n);                                // 25.12.2026: OUPES PV-360 — лише до станцій із переліку SC_PV360
        return [model && R('чохол для портативних зарядних станцій ' + (b || ''), 1, 'Чохол саме під цю станцію', function (x) { return new RegExp('(^|[^A-Za-z0-9])' + model + '([^A-Za-z0-9]|$)').test(x.n); }),
          pv && { u: pv.url, n: 1, note: 'Заряджати станцію від сонця, 360 Вт' },
          // 18.11.2026: панелі з XT60i — лише до станцій, названих у назві панелі (Oukitel, BigBlue, Ecoflow)
          /oukitel|bigblue|ecoflow/i.test(n) && R('сонячна панель для зарядних станцій', 1, 'Заряджати станцію від сонця (вхід XT60)', function (x) { return /xt60/i.test(x.n); })];
      }
      case 'Аксесуари для Старлінка':
        // 29.12.2026: термінали 73-00565 / 73-00567 — аксесуари під модель. Перехідник на трубу в комплекті Mini вже є,
        // тому кріплення на трубу — лише до Gen3. Порядок важливий: у кошику показуємо перші два
        if (/^супутникова система starlink mini/i.test(n)) return [
          { u: '/kabel-type-c-dc-dlia-starlink-mini-5m/', note: 'Живити Mini від повербанка чи зарядки USB-C від 65 Вт' },
          { u: '/data-kabel-dlia-starlink-gen3-10m/', note: 'Підключити свій роутер кабелем (живлення Mini — окремо)' },
          { u: '/komplekt-dlia-starlink-mini-v-avto/', note: 'В авто: магнітне кріплення на дах і кабель живлення' },
          { u: '/kronshtein-povorotnyi-dlia-starlink-mini-na-dakh-aliuminiievyi-splav/', note: 'Закріпити Mini на даху будинку' },
          { u: '/sumka-chokhol-2-v-1-dlia-suputnykovoi-systemy-starlink-mini/', note: 'Перевозити термінал' }];
        if (/^супутникова система starlink gen3/i.test(n)) return [
          { u: '/kriplennia-na-trubu-dlia-starlink-gen3-v3/', note: 'Закріпити антену на трубі чи щоглі' },
          { u: '/data-kabel-dlia-starlink-gen3-23m/', note: 'Якщо 15 м кабелю з комплекту замало' },
          { u: '/komplekt-dlia-starlink-gen-3-na-dakh/', note: 'На дах: поворотний кронштейн і кабель 23 м разом' },
          { u: '/sumka-dlia-suputnykovoi-systemy-starlink-gen-3-rev-4/', note: 'Перевозити комплект' }];
        // 21.11.2026: в авто беруть і кріплення на присосках (на скло) — у замовленнях разом із кабелем від прикурювача
        if (/прикурювач/i.test(n)) return [R('кронштейн на магнітах starlink mini', 1, 'Кріплення Starlink Mini на дах авто'),
          { u: '/kriplennia-plastykove-na-prysoskakh-dlia-starlink-mini-na-sklo/', note: 'Кріплення Starlink Mini на скло в салоні' }];
        if (/кронштейн на магнітах|кріплення на магнітах|кріплення на рейлінги|на присосках/i.test(n) && /starlink mini/i.test(n)) return [R('кабель живлення starlink mini прикурювач', 1, 'Живлення Starlink Mini від прикурювача')];
        if (/^(кабель живлення для starlink mini .*type-c|перехідник для живлення starlink mini)/i.test(n) && !has(cart, /повербанк/i))
          return [R('повербанк 100w', 1, 'Живить Starlink Mini через цей кабель (потрібно від 65 Вт)', function (x) { return x.k === 'Повербанки'; })];
        if (/^дата кабель .*gen2/i.test(n)) return [R('мережевий адаптер ethernet starlink gen2', 1, 'Підключити свій роутер до Starlink Gen2 кабелем')];
        // 23.11.2026: дата-кабель Gen3/Mini передає Mini лише інтернет — нагадати про живлення, якщо його ще немає в кошику
        if (/^дата кабель .*gen3.*mini/i.test(n) && !has(cart, /кабель живлення .*starlink mini|dc\+ethernet/i))
          return [R('кабель живлення starlink mini dc/dc', 1, 'Якщо у вас Mini: дата-кабель передає лише інтернет, живлення — окремим DC-кабелем')];
        return [];
      case 'Нагрудні відеореєстратори': {
        if (!/^нагрудний відеореєстратор/i.test(n) || !/recoda/i.test(n)) return [];
        var rm = (n.match(/\bM\d{3}/) || [])[0];
        return [R('recoda', 2, 'Кріплення до реєстратора RECODA', function (x) {
          if (x.k !== 'Нагрудні відеореєстратори' || /^нагрудний відеореєстратор/i.test(x.n)) return false;
          var am = (x.n.match(/\bM\d{3}/) || [])[0];
          return !am || am === rm;                            // «…для реєстратора RECODA M505» — лише до M505
        })];
      }
      // 21.11.2026: захист щитка — ті самі зв'язки, що й на картці (блок 19), із замовлень Хорошопа 02–11.2026.
      // 2P (1 фаза) → реле TOVPD1 + ПЗІП 2P (1P+N); 3P / 4P → ПЗІП 4P (3P+N), реле не пропонуємо (воно однофазне)
      case 'АВР, перемикачі живлення': {
        if (!/^(АВР|автоматичний перемикач|перемикач введення резерву)/i.test(n) || /\bDC\b/.test(n)) return [];
        var ap = acPoles(n);
        if (!ap) return [];
        if (ap >= 3) return [!has(cart, /обмежувач напруги/i) && R('обмежувач напруги пзіп 275v ac', 1, 'ПЗІП на 3 фази + N — від грозових перенапруг', acSpd(4))];
        return [!has(cart, /реле напруги/i) && { u: AC_U.relay, note: 'Реле напруги до 63 А — вимкне живлення, якщо напруга вийде за межі' },
          !has(cart, /обмежувач напруги/i) && R('обмежувач напруги пзіп 275v ac', 1, 'ПЗІП від грозових перенапруг (потрібне заземлення)', acSpd(2))];
      }
      case 'Реле та обмежувачі напруги': {
        var noAvr = !has(cart, /^АВР|автоматичний перемикач|перемикач введення резерву/i);
        if (/^реле напруги та струму на din/i.test(n))
          return [!has(cart, /обмежувач напруги/i) && R('обмежувач напруги пзіп 275v ac', 1, 'ПЗІП — від імпульсних перенапруг (гроза)', acSpd(2)),
            noAvr && R('авр', 1, 'Автоматичне перемикання на генератор / інвертор', acAvr(2))];
        if (/^обмежувач напруги/i.test(n) && /\bAC\b/.test(n)) {
          var sp = acPoles(n);
          if (!sp) return [];
          if (sp >= 3) return [noAvr && R('авр', 1, 'АВР на 3 фази для резервного живлення', acAvr(4))];
          return [!has(cart, /реле напруги/i) && { u: AC_U.relay, note: 'Реле напруги до 63 А — від тривалих стрибків напруги' },
            noAvr && R('авр', 1, 'Автоматичне перемикання на генератор / інвертор', acAvr(2))];
        }
        if (/^обмежувач напруги/i.test(n) && /\bDC\b/.test(n))
          return [!has(cart, /вимикач.*\bDC\b/i) && R('автоматичний вимикач dc pv', 1, 'DC-автомат — відключати стрінг біля інвертора', function (x) { return /\bDC\b/.test(x.n) && /2-полюсний|\b2P\b/i.test(x.n); }),
            !has(cart, /роз.єднувач запобіжників/i) && R("роз'єднувач запобіжників", 1, 'Тримач запобіжників — якщо 3 і більше стрінги', function (x) { return /^Роз.єднувач запобіжників/i.test(x.n) && /1[01]00V/.test(x.n); })];
        return [];
      }
      case 'Генератори': {
        if (!/^генератор/i.test(n) || has(cart, /авр/i)) return [];
        // 30.12.2026 (рішення власника): до великих станцій (Kraft KRF-…KW/DA, від 15 кВт) АВР не радимо —
        // там 36–180 А на фазу і власний контролер автозапуску, потрібен окремий щит; трифазним — лише АВР на 4 полюси
        var gkw = parseFloat(((n.match(/(\d+(?:[.,]\d+)?)\s*кВт/i) || [])[1] || '0').replace(',', '.'));
        if (gkw >= 15) return [];
        var g3 = /трифазн/i.test(n);
        return [R('авр', 1, 'Автоматичне перемикання між мережею та генератором', function (x) { return /^АВР/i.test(x.n) && (!g3 || acPoles(x.n) === 4); })];
      }
      case 'Сигналізація Ajax':
        if (/\bhub\b|централь|^комплект/i.test(n)) {
          var c = sameColor(n), dev = both(function (x) { return !/smartbracket|кріпильна|кронштейн|dummybox|муляж/i.test(x.n); }, c);
          return [R('датчик руху ajax motionprotect', 1, 'Датчик руху в приміщення', dev), R('датчик відкриття ajax doorprotect', 1, 'На вхідні двері / вікна', dev),
            R('сирена ajax homesiren', 1, 'Гучне сповіщення в будинку', dev), R('клавіатура ajax keypad', 1, 'Ставити й знімати з охорони', dev)];
        }
        if (/датчик|сповіщувач|сирена|клавіатура|keypad|брелок|кнопка|реле|розетка|вимикач/i.test(n) && !/smartbracket|кріпильна|\bframe\b|рамка/i.test(n) && !has(cart, /\bhub\b|централь/i))
          return [R('централь ajax hub 2', 1, 'Без хаба пристрої Ajax не працюють (якщо хаба ще немає)', sameColor(n))];
        return [];
      // 17.11.2026: пожежна лінійка Ajax EN54 — лише з EN54 Fire Hub; батарея до хаба купується окремо
      case 'Ajax EN54 Line': {
        var c5 = sameColor(n);
        if (/fire hub/i.test(n) && !/для en54 fire hub|для ппкп/i.test(n))
          return [!has(cart, /internal battery/i) && R('батарея ajax en54 internal battery', 1, 'Батарея в комплект хаба не входить', c5),
            R('датчик диму ajax en54 fireprotect', 2, 'Пожежні датчики EN54 для цього хаба', both(function (x) { return /EN54/i.test(x.n) && /диму/i.test(x.n); }, c5))];
        if (!has(cart, /en54 fire hub/i))
          return [R('ппкп ajax en54 fire hub', 1, 'Пристрої EN54 працюють лише з EN54 Fire Hub', both(function (x) { return /EN54 Fire Hub/i.test(x.n) && !/для EN54/i.test(x.n); }, c5))];
        return [];
      }
      case 'Сигналізація U-Prox':
        return !/центр охорони|комплект/i.test(n) && !has(cart, /центр охорони|комплект/i) ? [R('центр охорони u-prox mpx', 1, 'Без центру пристрої U-Prox не працюють (якщо ще немає)')] : [];
      case "ІЧ-бар'єри":
        return /бар'єр/i.test(n) && !ACC.test(n) ? [R("кронштейн для іч-бар'єрів", 1, 'Кріплення бар\'єра'), R('термоелемент', 1, 'Обігрів узимку на вулиці')] : [];
      case 'Інвертори гібридні та автономні': {
        if (/мікроінвертор/i.test(n)) return [];            // балконний мікроінвертор: ні АКБ, ні АВР йому не потрібні
        var v = (n.match(/(\d+)V\b/) || [])[1];
        var bat = v === '48' ? 'акумулятор lifepo4 51.2v' : v === '24' ? 'акумулятор lifepo4 25.6v' : v === '12' ? 'акумулятор lifepo4 12.8v' : null;
        // 18.11.2026: гібридні інвертори самі перемикаються між мережею й АКБ — зовнішній АВР їм не потрібен
        return [bat && !/мережевий|on-grid/i.test(n) && R(bat, 1, 'Акумулятор під напругу інвертора ' + v + ' В'), R('кабель силовий awg', 1, 'Підключення акумулятора'),
          !/^гібридн/i.test(n) && R('авр', 1, 'Перемикання на інвертор — якщо в ньому немає входу від мережі')];
      }
      case 'Акумулятори для ДБЖ':
        // 18.11.2026: лише зарядний на 14.6 В і зі струмом не більше 0,5C (40 А — від 80 А·год; до АКБ 12 А·год не радимо)
        var bah = parseFloat((n.match(/(\d+(?:\.\d+)?)Ah/i) || [])[1]) || 0;
        return /lifepo4/i.test(n) && /12\.8V/.test(n) && bah ? [R('зарядний пристрій lifepo4', 1, 'Зарядка LiFePO4 12.8 В', function (x) {
          var ca = +((x.n.match(/14\.6V\s?\/\s?(\d+)A/i) || [])[1] || 0); return ca && ca <= bah * 0.5; })] : [];
      case 'Сонячні панелі':
        if (/^сонячна панель/i.test(n) && !/xt60|dc5521|gx20|зарядних станцій/i.test(n)) return [R('конектор mc4 для сонячних панелей', 1, 'Підключення панелей', function (x) { return /^конектор/i.test(x.n); }), R('кабель силовий для сонячних панелей', 1, 'Кабель від панелей до інвертора'), R('ключ для конектора mc4', 1, 'Монтаж конекторів')];
        if (/^конектор/i.test(n)) return [R('ключ для конектора mc4', 1, 'Затягнути й розібрати конектори'), R('кабель силовий для сонячних панелей', 1, 'Кабель під ці конектори')];
        return [];
      case 'Повербанки':
        return /\b(6[5-9]|[7-9]\d|1\d\d)W\b/.test(n) ? [R('перехідник starlink mini type-c dc', 1, 'Живлення Starlink Mini від цього повербанка')] : [];
      case 'Гучномовці':
        // 01.12.2026 (власник): SIP-IP гучномовці (Tonmind) мають свій підсилювач і живляться по PoE — аналогові підсилювачі не пропонуємо;
        // Wi-Fi акустика CMX теж активна
        if (ip) return [noSwitch && R('poe-комутатор некерований', 1, 'Живлення й мережа для гучномовця одним кабелем (PoE)', function (x) { return /(^|\D)[4-6]-портов/i.test(x.n); }),
          R('патч-корд мережевий utp', 1, 'Підключити гучномовець до комутатора')];
        if (/wi-?fi/i.test(n)) return [];
        return [R('мікшуючий підсилювач cmx', 1, 'Гучномовцям потрібен підсилювач', function (x) { return !isIp(x); })];
      case 'Мікшери і підсилювачі':
        // SIP-декодери (Tonmind SIP-T30) — не аналоговий підсилювач трансляційної лінії, CMX-гучномовці до них не пропонуємо
        if (ip) return [noSwitch && R('poe-комутатор некерований', 1, 'Живлення й мережа для декодера одним кабелем (PoE)', function (x) { return /(^|\D)[4-6]-портов/i.test(x.n); })];
        return [R('гучномовець cmx', 2, 'Гучномовці до підсилювача', function (x) { return !isIp(x); })];
    }
    return out;
  }

  // 01.12.2026: у кошику — до 2 товарів, по одному з різних правил (диск до реєстратора + PoE, а не 2 диски й кабелі):
  // GA4 10.11–01.12 — 106 покупців бачили 4 пропозиції, додали лише 3. На картці (блок 55) — як було, до 4.
  function pick(api, inCart, opt) {
    var max = opt && opt.max || MAX, one = !!(opt && opt.one);
    // «тип» = перші три слова назви: якщо в кошику вже є «Кабель HDMI 2.0», інший такий не пропонуємо
    function kind(n) { return String(n).toLowerCase().split(/\s+/).slice(0, 3).join(' '); }
    var have = {}, kinds = {}, out = [];
    inCart.forEach(function (it) { have[it.u] = 1; kinds[kind(it.n)] = 1; });
    // по черзі для кожного товару кошика (спершу найдорожчий): 1-ше правило кожного, потім 2-ге…
    // інакше 4 місця забирав перший товар (замок → кронштейн, кнопка, БЖ, доводчик), а до реєстратора диска не було
    var lists = inCart.slice().sort(function (a, b) { return (b.p || 0) - (a.p || 0); })
      .map(function (it) { return rules(it, inCart).filter(Boolean); });
    var queue = [];
    for (var round = 0; lists.some(function (l) { return l.length > round; }); round++)
      lists.forEach(function (l) { if (l[round]) queue.push(l[round]); });
    var seenQ = {};
    queue.forEach(function (r) {
      if (!r || out.length >= max) return;
      // 11.11.2026: той самий запит від кількох товарів кошика (4 IP-камери → 4 PoE-комутатори) — лише раз
      if (r.q) { if (seenQ[r.q]) return; seenQ[r.q] = 1; }
      if (r.u) {                                        // конкретний товар за посиланням
        var y = api.byUrl(r.u);
        if (y && y.s && !have[y.u]) { have[y.u] = 1; kinds[kind(y.n)] = 1; out.push({ it: y, note: r.note }); }
        return;
      }
      var res = api.search(r.q);
      if (res.partial) return;
      var got = 0, list = r.cheap ? res.items.filter(function (x) { return x.s; }).sort(function (a, b) { return (+a.p || 0) - (+b.p || 0); })
        : r.sort ? res.items.filter(function (x) { return x.s; }).sort(r.sort) : res.items;
      for (var i = 0; i < list.length && got < (one ? 1 : r.n) && out.length < max; i++) {
        var x = list[i];
        if (!x.s || have[x.u] || kinds[kind(x.n)] || (r.f && !r.f(x))) continue;
        have[x.u] = 1; kinds[kind(x.n)] = 1; out.push({ it: x, note: r.note }); got++;
      }
    });
    return out;
  }
  // 27.11.2026: ті самі правила — на картці товару (блок 55 «До цього знадобиться»)
  window.scUpsellPick = function (urls) {
    var api = window.scSearchApi;
    return api ? pick(api, urls.map(api.byUrl).filter(Boolean)) : [];
  };
  var CART_OPT = { max: 2, one: true };
  // SC_UPSELL_TEST([url, …]) — як у кошику; SC_UPSELL_TEST([…], true) — як на картці товару
  window.SC_UPSELL_TEST = function (urls, card) {
    var api = window.scSearchApi;
    if (!api) return 'немає пошуку';
    var cart = urls.map(api.byUrl).filter(Boolean);
    return pick(api, cart, card ? null : CART_OPT).map(function (p) { return p.it.n.slice(0, 50) + ' — ' + p.note; });
  };

  // id товару для AjaxCart — зі сторінки товару (читаємо потік до першої появи j-buy-button-widget-<id>)
  var ids = {};
  function productId(url) {
    if (ids[url]) return Promise.resolve(ids[url]);
    return fetch(url, { credentials: 'same-origin', headers: { Accept: 'text/html' } }).then(function (r) {
      if (!r.body || !r.body.getReader || !window.TextDecoder) return r.text().then(function (h) { return (h.match(/j-buy-button-widget-(\d+)/) || [])[1]; });
      var reader = r.body.getReader(), dec = new TextDecoder('utf-8'), html = '';
      return (function step() {
        return reader.read().then(function (c) {
          if (c.done) return (html.match(/j-buy-button-widget-(\d+)/) || [])[1];
          html += dec.decode(c.value, { stream: true });
          var m = html.match(/j-buy-button-widget-(\d+)/);
          if (m) { try { var p = reader.cancel(); if (p && p.catch) p.catch(function () {}); } catch (e) {} return m[1]; }
          return step();
        });
      })();
    }).then(function (id) { if (id) ids[url] = id; return id; });
  }
  window.scProductId = productId;   // для «Купити» на сторінці результатів пошуку (блок 37)

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function price(p) { return String(p).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' грн'; }
  function ga(ev, p) { try { if (typeof window.gtag === 'function') window.gtag('event', ev, p); } catch (x) {} }

  scStyle('sc39-css', [
    '.sc39{margin:12px 0 16px}',
    '.sc39__h{font-weight:700;font-size:16px;margin:0 0 10px}',
    '.sc39__row{display:flex;gap:10px;overflow-x:auto;padding-bottom:4px;-webkit-overflow-scrolling:touch}',
    '.sc39__c{flex:0 0 150px;display:flex;flex-direction:column;border:1px solid #e6e6e6;border-radius:8px;padding:8px;background:#fff}',
    '.sc39__c img{width:100%;height:90px;object-fit:contain}',
    '.sc39__n{font-size:13px;line-height:1.3;color:#222;text-decoration:none;margin:6px 0;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;flex:1}',
    '.sc39__note{font-size:12px;line-height:1.25;color:#2a7a3f;margin:0 0 6px}',
    '.sc39__p{font-weight:700;font-size:14px;margin-bottom:6px}',
    '.sc39__b{border:0;border-radius:6px;background:#2a9d4a;color:#fff;font-weight:600;font-size:13px;padding:7px 6px;cursor:pointer}',
    '.sc39__b[disabled]{opacity:.7;cursor:default}'
  ].join('\n'));

  var emptyKey = null;
  function inject() {
    var api = window.scSearchApi;
    if (!api) return;
    [].forEach.call(document.querySelectorAll('.j-cart-additional'), function (anchor) {
      if (!anchor.offsetParent) return;                     // кошик закритий
      var cart = anchor.closest('.cart, .cart__container, #cart') || anchor.parentElement;
      var links = cart.querySelectorAll('.j-cart-product a[href]'), seen = {}, urls = [];
      [].forEach.call(links, function (a) {
        var u = (a.getAttribute('href') || '').replace(/^https?:\/\/[^/]+/, '').replace(/[?#].*$/, '');
        if (u && !seen[u]) { seen[u] = 1; urls.push(u); }
      });
      var key = urls.join('|');
      var old = cart.querySelector('.sc39');
      if (old && old.getAttribute('data-key') === key) return;
      if (!old && key === emptyKey) return;                  // для цього кошика нічого не знайшли — не рахуємо знову
      api.load(scSafe(39, function () {
        // поки вантажився індекс, Хорошоп міг перемалювати кошик: старий anchor уже не на сторінці
        // (parentElement = null → TypeError insertBefore). Тоді просто пробуємо ще раз зі свіжим DOM.
        if (!anchor.isConnected || !anchor.parentElement) { setTimeout(scSafe(39, inject), 300); return; }
        var inCart = urls.map(api.byUrl).filter(Boolean);
        var items = pick(api, inCart, CART_OPT);
        var cur = cart.querySelector('.sc39');
        if (cur) cur.remove();
        if (!items.length) { emptyKey = key; return; }
        var box = document.createElement('div');
        box.className = 'sc39';
        box.setAttribute('data-key', key);
        box.innerHTML = '<div class="sc39__h">До цього знадобиться</div><div class="sc39__row">' + items.map(function (p) {
          var x = p.it;
          return '<div class="sc39__c">' + (x.i ? '<img src="' + esc(x.i) + '" alt="" loading="lazy">' : '') +
            '<a class="sc39__n" href="' + esc(x.u) + '">' + esc(x.n) + '</a>' + (p.note ? '<div class="sc39__note">' + esc(p.note) + '</div>' : '') + '<div class="sc39__p">' + price(x.p) + '</div>' +
            '<button type="button" class="sc39__b" data-u="' + esc(x.u) + '">До кошика</button></div>';
        }).join('') + '</div>';
        anchor.parentElement.insertBefore(box, anchor);
        ga('sc_upsell_view', { items: items.length, for_category: (inCart[0] || {}).k || '' });
      }));
    });
  }

  document.addEventListener('click', scSafe(39, function (e) {
    var b = e.target.closest && e.target.closest('.sc39__b');
    if (b) {
      e.preventDefault(); e.stopPropagation();
      if (b.disabled) return;
      var u = b.getAttribute('data-u');
      b.disabled = true; b.textContent = 'Додаємо…';
      productId(u).then(function (id) {
        if (!id || typeof window.AjaxCart === 'undefined') throw new Error('no id');
        window.AjaxCart.getInstance().appendProduct({ type: 'product', id: +id }, undefined, true);
        ga('sc_upsell_add', { item_url: u });
        [900, 2200].forEach(function (t) { setTimeout(scSafe(39, inject), t); });   // кошик перемальовується
      })['catch'](function () { location.href = u; });
      return;
    }
    // будь-який клік (Купити, іконка кошика) — кошик може з'явитися/оновитися
    [400, 1200, 2500].forEach(function (t) { setTimeout(scSafe(39, inject), t); });
  }), true);
  scIdle(scSafe(39, inject));   // сторінка /checkout або відкритий кошик після перезавантаження
  // Повільний інтернет: вікно кошика Хорошопу може відкритися через 3–8 с після «Купити» — таймери вище
  // вже відпрацювали. Тому ще й стежимо за сторінкою: щойно кошик намалювався/змінився — вставляємо блок
  // (inject нічого не робить, коли кошик закритий або блок для цього набору товарів уже стоїть).
  var pend = 0;
  scIdle(scSafe(39, function () {
    new MutationObserver(function (recs) {
      if (pend) return;
      // лише зміни всередині кошика (слайдер на головній тощо не будять inject і не змушують перераховувати макет)
      for (var i = 0; i < recs.length; i++) {
        var t = recs[i].target;
        if (t.closest && t.closest('#cart, #cart-drawer, .j-cart-body, #checkout-container')) {
          pend = setTimeout(function () { pend = 0; scSafe(39, inject)(); }, 400);
          return;
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  }));
});


/* =====================================================================
 * 40. «Ваш кошик чекає» — нагадування гостям про незавершене замовлення (10.11.2026)
 *     Лист Хорошопу про покинутий кошик ходить лише зареєстрованим з e-mail (Horoshop Club t/492),
 *     а більшість купує без реєстрації. Кошик Хорошоп зберігає на сервері, тож при поверненні він на місці:
 *     - повернувся на сайт через ≥ 1 год після останнього перегляду з товарами в кошику → плашка внизу
 *       «У кошику 2 товари на 4 350 грн · Оформити замовлення»;
 *     - ПК: курсор пішов за верх вікна (закрити вкладку / перейти) — та сама плашка, раз за сеанс,
 *       не раніше ніж через 20 с на сайті.
 *     Не показуємо на оформленні, сторінці «замовлення отримано» й коли відкрите вікно кошика.
 *     Закрили ✕ — до наступного повернення. GA4: sc_cartrem_view / sc_cartrem_click (why: return | exit).
 * ===================================================================== */
scModule(40, function () {
  'use strict';
  if (/\/checkout/i.test(location.pathname)) return;
  var LS = 'sc40', SS = 'sc40-shown', GAP = 3600e3, EXIT_AFTER = 20e3, t0 = Date.now();

  function ga(ev, p) { try { if (typeof window.gtag === 'function') window.gtag('event', ev, p); } catch (x) {} }
  // st — назва сховища ('localStorage' / 'sessionStorage'): саме звернення window.localStorage кидає SecurityError,
  // коли браузер блокує сховище (iOS-вебвʼю, заборонені cookie, приватний режим), тому — лише всередині try
  function get(st, k) { try { return window[st].getItem(k); } catch (e) { return null; } }
  function set(st, k, v) { try { window[st].setItem(k, v); } catch (e) {} }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // стан кошика з шапки й прихованого вікна кошика Хорошопу
  function cart() {
    var q = document.querySelector('.j-basket-quantity, .j-mini-cart-quantity'),        // ПК / мобільна
        s = document.querySelector('.j-basket-total-sum, .j-mini-cart-total');
    var n = q ? parseInt(q.textContent.replace(/\D/g, ''), 10) || 0 : 0;
    if (!n) return null;
    var li = document.querySelector('#cart .j-cart-product');
    var a = li && (li.querySelector('.cart-title a, .cart-item__title a, .order-i-title a') || li.querySelector('a[href^="/"]'));
    var img = li && li.querySelector('img');
    return {
      n: n, sum: s ? scSum(s.textContent) : 0,
      name: a ? a.textContent.replace(/\s+/g, ' ').trim() : '',
      img: img ? img.getAttribute('src') || img.getAttribute('data-src') || '' : ''
    };
  }
  function cartOpen() {
    if (/mm-wrapper_opened|mm-opened/.test(document.documentElement.className + ' ' + document.body.className)) return true;   // мобільне меню/кошик
    var c = document.getElementById('cart');
    return !!(c && c.offsetParent !== null && c.getBoundingClientRect().height > 50);
  }

  var CSS =
    '#sc40{position:fixed;z-index:360;left:50%;bottom:16px;transform:translate(-50%,140%);width:min(460px,calc(100% - 24px));box-sizing:border-box;' +
    'display:flex;align-items:center;gap:12px;padding:12px 40px 12px 12px;background:#fff;border:1px solid #cfe5cf;border-radius:12px;' +
    'box-shadow:0 8px 28px rgba(0,0,0,.16);transition:transform .25s ease,bottom .2s ease;font-size:14px;line-height:1.35;color:#1d2733}' +
    '#sc40.on{transform:translate(-50%,0)}' +
    '#sc40.top{bottom:auto;top:16px;transform:translate(-50%,-140%)}#sc40.top.on{transform:translate(-50%,0)}' +
    '#sc40 img{flex:0 0 52px;width:52px;height:52px;object-fit:contain;border-radius:6px;background:#f6f8f6}' +
    '#sc40 .sc40-t{flex:1;min-width:0}' +
    '#sc40 .sc40-h{font-weight:700;font-size:15px}' +
    '#sc40 .sc40-n{display:block;color:#5f6b78;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}' +
    '#sc40 .sc40-go{display:inline-block;margin-top:7px;padding:7px 14px;border-radius:8px;background:#2a9d4a;color:#fff;font-weight:600;text-decoration:none}' +
    '#sc40 .sc40-go:hover{background:#1f7a39;color:#fff}' +
    '#sc40 .sc40-x{position:absolute;top:6px;right:6px;width:30px;height:30px;border:0;background:none;font-size:20px;line-height:30px;color:#8a95a1;cursor:pointer;padding:0}';

  function show(why) {
    var c = cart();
    if (!c || document.getElementById('sc40') || cartOpen() || get('sessionStorage', SS)) return;
    set('sessionStorage', SS, why);
    scStyle('sc40-css', CSS);
    var box = document.createElement('div');
    box.id = 'sc40';
    if (why === 'exit') box.className = 'top';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Ваш кошик');
    var goods = c.n + ' ' + (c.n % 10 === 1 && c.n % 100 !== 11 ? 'товар' : c.n % 10 >= 2 && c.n % 10 <= 4 && (c.n % 100 < 10 || c.n % 100 >= 20) ? 'товари' : 'товарів');
    box.innerHTML = (c.img ? '<img src="' + esc(c.img) + '" alt="">' : '') +
      '<div class="sc40-t"><div class="sc40-h">' + (why === 'exit' ? 'Не забудьте про кошик' : 'Ваш кошик чекає') + '</div>' +
      '<span class="sc40-n">' + goods + (c.sum ? ' на ' + Math.round(c.sum).toLocaleString('uk-UA') + ' грн' : '') +
      (c.name ? ' · ' + esc(c.name) : '') + '</span>' +
      '<a class="sc40-go" href="' + SC_LANG + '/checkout/">Оформити замовлення →</a></div>' +
      '<button type="button" class="sc40-x" aria-label="Закрити">×</button>';
    box.querySelector('.sc40-x').addEventListener('click', function () { box.classList.remove('on'); setTimeout(function () { box.remove(); }, 300); });
    box.querySelector('.sc40-go').addEventListener('click', function () { ga('sc_cartrem_click', { why: why, items: c.n, value: c.sum }); });
    document.body.appendChild(box);
    // над смугою cookie і закріпленою «Купити» (блоки 13, 18), щоб не перекривали
    var lift = scSafe(40, function () {
      if (!box.isConnected) return clearInterval(iv);
      if (box.classList.contains('top')) return;
      var h = 0;
      ['#cookies-modal.is-visible .modal__box', '#cookies-panel', '#sc-sticky.on'].forEach(function (s) {
        var el = document.querySelector(s), r = el && getComputedStyle(el).visibility !== 'hidden' ? el.getBoundingClientRect() : null;   // fixed: offsetParent = null
        if (r && r.height && r.bottom >= window.innerHeight - 2) h = Math.max(h, window.innerHeight - r.top);
      });
      var b = (h ? Math.round(h) + 10 : 16) + 'px';
      if (box.style.bottom !== b) box.style.bottom = b;
    });
    var iv = setInterval(lift, 700);
    lift();
    setTimeout(function () { box.classList.add('on'); }, 30);
    ga('sc_cartrem_view', { why: why, items: c.n, value: c.sum, non_interaction: true });
  }

  function start() {
    if (/checkout.*complete|complete.*order/i.test(location.pathname)) { set('localStorage', LS, ''); return; }
    var prev = parseInt(get('localStorage', LS), 10) || 0;
    var c = cart();
    set('localStorage', LS, c ? String(Date.now()) : '');            // останній перегляд із товарами в кошику
    if (c && prev && Date.now() - prev >= GAP) setTimeout(scSafe(40, function () { show('return'); }), 2500);

    // ПК: курсор вийшов за верх вікна
    if (window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      document.addEventListener('mouseout', scSafe(40, function (e) {
        if (e.relatedTarget || e.clientY > 0 || Date.now() - t0 < EXIT_AFTER) return;
        show('exit');
      }));
    }
    // кошик змінився на цій сторінці — оновлюємо мітку часу
    document.addEventListener('click', function () {
      setTimeout(function () { if (cart()) set('localStorage', LS, String(Date.now())); }, 2500);
    }, true);
  }
  scIdle(scSafe(40, start));
});

/* =====================================================================
 * 42. «Схожі в наявності» на товарі не в наявності — ВИДАЛЕНО 10.12.2026
 *     (22.11–10.12: 83 відвідувачі з України побачили, жодного кліку; за весь час — 2 кліки; картка перевантажена).
 *     Код — в історії git (коміт до 10.12.2026), якщо знадобиться повернути.
 * ===================================================================== */


/* =====================================================================
 * 43. Каталог → «відправимо сьогодні / завтра» під «В наявності» на картках товарів (14.11.2026,
 *     як модуль Automatic Stickers для OpenCart). Значок «Доставимо безкоштовно» вже ставить сам Хорошоп,
 *     а «Закінчується» зробити нема з чого: фід TRINITI віддає кількість лише 0 або 10.
 *     Текст — за тим самим розкладом відправки, що й плашка на картці товару (блок 1, scShipText):
 *     робочий день до 15:00 (Київ) — «сьогодні», інакше «завтра»; вихідні (пт 15:00 – нд 12:00) — нічого.
 *     Лише картки в наявності; оновлюється щохвилини (після 15:00 «сьогодні» → «завтра») і після
 *     перемальовки каталогу фільтрами.
 *     ВІДКАТ: SC_SHIPTAG_ON = false (або ?sc_shiptag=0 у адресі — лише в цьому браузері).
 * ===================================================================== */
var SC_SHIPTAG_ON = true;

scModule(43, function () {
  'use strict';
  var flag = location.search.match(/[?&]sc_shiptag=([01])/);
  try { if (flag) localStorage.setItem('sc_shiptag', flag[1]); } catch (e) {}
  var local = (function () { try { return localStorage.getItem('sc_shiptag'); } catch (e) { return null; } })();
  if (!(local === '1' || (SC_SHIPTAG_ON && local !== '0'))) return;
  if (typeof window.scShipText !== 'function') return;

  scStyle('sc43-css', '.sc43{display:block;margin-top:2px;font-size:12px;line-height:1.3;color:#2f8566;font-weight:400}');

  function label() {
    var m = (window.scShipText() || {}).main || '';
    return /^Відправимо сьогодні/.test(m) ? '🚚 Відправимо сьогодні' : /^Відправимо завтра/.test(m) ? '🚚 Відправимо завтра' : '';
  }
  function apply() {
    var text = label();
    [].forEach.call(document.querySelectorAll('.j-catalog-card .catalogCard-availability'), function (av) {
      var tag = av.querySelector('.sc43');
      var own = (av.firstChild && av.firstChild.nodeType === 3 ? av.firstChild.nodeValue : av.textContent).trim();
      var ok = text && scInStock(own);
      if (!ok) { if (tag) tag.remove(); return; }
      if (!tag) { tag = document.createElement('span'); tag.className = 'sc43'; av.appendChild(tag); }
      if (tag.textContent !== text) tag.textContent = text;
    });
  }
  function start() {
    if (!document.querySelector('.j-catalog-card')) return;
    apply();
    var t = 0;
    new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) {
        var n = list[i].target;
        if (n.nodeType === 1 && !(n.classList && (n.classList.contains('sc43') || n.classList.contains('catalogCard-availability')))) {
          clearTimeout(t); t = setTimeout(scSafe(43, apply), 300); return;
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
    setInterval(scSafe(43, apply), 6e4);
  }
  scReady(scSafe(43, start));
});

/* =====================================================================
 * 44. Ajax EN54 (пожежна лінійка) і відео Ajax без хаба — сумісність на картці (17.11.2026)
 *     Блок 9 ці товари пропускає (SKIP: EN54, DoorBell, камери), тут — окремі правила.
 *     Дані: ajax.systems/ua/tools/devices-compatibility і специфікації Ajax (листопад 2026):
 *     • EN54 FireProtect (дим, тепло, комбіновані, оповіщувачі), EN54 I/O Module, EN54 Fire ReX — лише з
 *       EN54 Fire Hub Jeweller (звичайні Hub / Hub 2 / Hub 2 Plus / Hub BP їх не підтримують);
 *     • батареї EN54 Internal Battery (24 год / 72 год) — лише в EN54 Fire Hub і EN54 Fire ReX; у хабі
 *       батареї в комплекті немає — купується окремо;
 *     • GlandBox — лише для EN54 Fire Hub (16 кабельних вводів до 20 мм, сальники окремо);
 *     • DoorBell і IndoorCam — хаб не потрібен (Wi-Fi 2,4 ГГц), слоту microSD немає: запис лише в Ajax NVR
 *       або хмару Ajax; хаб (Hub 2 / Hub 2 Plus / Hub BP) — за бажанням, як резервний канал Jeweller.
 *     На картці хаба — батарея й пристрої EN54 у наявності (спершу того ж кольору); на картці пристрою —
 *     EN54 Fire Hub у наявності; на DoorBell / IndoorCam — реєстратори Ajax NVR у наявності.
 *     ВІДКАТ: SC_EN54_ON = false (або ?sc_en54=0 у адресі — лише в цьому браузері).
 * ===================================================================== */
var SC_EN54_ON = true;

scModule(44, function () {
  'use strict';
  var flag = location.search.match(/[?&]sc_en54=([01])/);
  try { if (flag) localStorage.setItem('sc_en54', flag[1]); } catch (e) {}
  var local = (function () { try { return localStorage.getItem('sc_en54'); } catch (e) { return null; } })();
  if (!(local === '1' || (SC_EN54_ON && local !== '0'))) return;

  var MAX = 6;
  var U = function (w, b) { return { w: w, b: b || w }; };
  var HUB = U('/bezdrotovyi-ppkp-ajax-en54-fire-hub-jeweller-white/', '/bezdrotovyi-ppkp-ajax-en54-fire-hub-jeweller-black/');
  var REX = U('/bezdrotovyi-adresnyi-retransliator-ajax-en54-fire-rex-jeweller-white/', '/bezdrotovyi-adresnyi-retransliator-ajax-en54-fire-rex-jeweller-black/');
  // для хаба: обов'язкова батарея, далі датчики, кнопка / модуль, ретранслятор, GlandBox
  var FOR_HUB = [
    U('/perezariadna-li-ion-batareia-ajax-en54-internal-battery-24h-white/', '/perezariadna-li-ion-batareia-ajax-en54-internal-battery-24h-black/'),
    U('/perezariadna-li-ion-batareia-ajax-en54-internal-battery-72h-white/', '/perezariadna-li-ion-batareia-ajax-en54-internal-battery-72h-black/'),
    U('/datchyk-dymu-ajax-en54-fireprotect-smoke-jeweller-white/', '/datchyk-dymu-ajax-en54-fireprotect-smoke-jeweller-black/'),
    U('/datchyk-tepla-ajax-en54-fireprotect-heat-jeweller-white/', '/datchyk-tepla-ajax-en54-fireprotect-heat-jeweller-black/'),
    U('/datchyk-dymu-kombinovanyi-zvukovyi-ajax-en54-fireprotect-smoke-sounder-jeweller-white/', '/datchyk-dymu-kombinovanyi-zvukovyi-ajax-en54-fireprotect-smoke-sounder-jeweller-black/'),
    U('/adresnyi-pozhezhnyi-opovishchuvach-svitlozvukovyi-ajax-en54-fireprotect-sounder-vad-jeweller-white/', '/adresnyi-pozhezhnyi-opovishchuvach-svitlozvukovyi-ajax-en54-fireprotect-sounder-vad-jeweller-black/'),
    // 18.12.2026: світловий оповіщувач з написом «ВИХІД» (є лише Black)
    U('/bezdrotovyi-adresnyi-pozhezhnyi-opovishchuvach-svitlovyi-ajax-en54-fireprotect-vad-vykhid/'),
    U('/adresnyi-modul-podviinoho-vvodu-vyvodu-ajax-en54-i-o-module-2x2-white/', '/adresnyi-modul-podviinoho-vvodu-vyvodu-ajax-en54-i-o-module-2x2-black/'),
    REX,
    U('/aksesuar-dlia-pidvedennia-zhyvlennia-do-ppkp-ajax-glandbox-white/', '/aksesuar-dlia-pidvedennia-zhyvlennia-do-ppkp-ajax-glandbox-black/')
  ];
  var NVR = [
    U('/merezhevyi-videoreiestrator-ajax-nvr-8ch-220v-white/', '/merezhevyi-videoreiestrator-ajax-nvr-8ch-220v-black/'),
    U('/merezhevyi-videoreiestrator-ajax-nvr-hac-8ch-220v-white/', '/merezhevyi-videoreiestrator-ajax-nvr-hac-8ch-220v-black/'),
    U('/ip-videoreiestrator-8-kanalnyi-12mp-ajax-nvr-h2dac-8-ch-white/'),
    U('/merezhevyi-videoreiestrator-ajax-nvr-16ch-220v-white/', '/merezhevyi-videoreiestrator-ajax-nvr-16ch-220v-black/')
  ];

  var CSS =
    '#sc-en54{margin:16px 0 0;padding:14px 16px;border:1px solid #f1c9c3;border-radius:10px;background:#fdf6f5;font-size:14px;line-height:1.4}' +
    '#sc-en54 .sce-t{font-weight:700;font-size:15px;margin:0 0 4px}' +
    '#sc-en54 .sce-x{color:#555;margin:0 0 10px;font-size:13px}' +
    '#sc-en54 .sce-l{display:flex;flex-direction:column;gap:8px}' +
    '#sc-en54 a.sce-i{display:flex;align-items:center;gap:10px;padding:8px;border:1px solid #efd9d5;border-radius:8px;background:#fff;color:#1a1a1a;text-decoration:none;transition:border-color .15s}' +
    '#sc-en54 a.sce-i:hover{border-color:#d9534f}' +
    '#sc-en54 .sce-img{flex:0 0 48px;width:48px;height:48px;object-fit:contain}' +
    '#sc-en54 .sce-n{flex:1;min-width:0;font-size:13px;line-height:1.3}' +
    '#sc-en54 .sce-p{flex:0 0 auto;font-weight:700;white-space:nowrap}' +
    '#sc-en54 .sce-s{font-size:12px;color:#7a828c;margin:10px 0 0}';
  var C = { a: 'sce-i', img: 'sce-img', name: 'sce-n', price: 'sce-p' };

  function title() { return scH1().replace(/\s+/g, ' ').trim(); }

  function detect(t) {
    if (!/Ajax/i.test(t)) return null;
    if (/EN54/i.test(t)) {
      if (/Fire Hub/i.test(t) && !/для EN54 Fire Hub|для ППКП/i.test(t)) return 'hub';
      if (/Internal Battery|батаре/i.test(t)) return 'battery';
      if (/GlandBox/i.test(t)) return 'gland';
      return 'device';
    }
    if (/GlandBox/i.test(t)) return 'gland';
    if (/DoorBell|IndoorCam/i.test(t)) return 'video';
    return null;
  }

  var TEXT = {
    hub: ['Що потрібно до EN54 Fire Hub', 'Батарея резервного живлення в комплект хаба не входить — оберіть на 24 або 72 години. Пожежні пристрої EN54 працюють лише з цим хабом; звичайні пристрої Ajax Jeweller (кнопки ManualCallPoint, датчики) він теж підтримує.'],
    device: ['Для роботи потрібен EN54 Fire Hub', 'Пристрої пожежної лінійки Ajax EN54 працюють лише з EN54 Fire Hub Jeweller (і через EN54 Fire ReX). Звичайні хаби Hub, Hub 2, Hub 2 Plus і Hub BP їх не підтримують.'],
    battery: ['Для яких пристроїв', 'Батарея ставиться всередину EN54 Fire Hub Jeweller або EN54 Fire ReX Jeweller. Зі звичайними хабами Ajax не сумісна.'],
    gland: ['Для якого хаба', 'GlandBox кріпиться лише до EN54 Fire Hub Jeweller — для вводу кабелів, прокладених не в стіні (16 вводів до 20 мм, сальники купуються окремо).'],
    video: ['Хаб не потрібен', 'Підключається до Wi-Fi 2,4 ГГц і працює через застосунок Ajax без хаба. Слоту microSD немає — запис ведеться в реєстратор Ajax NVR або в хмару Ajax. Хаб Hub 2, Hub 2 Plus чи Hub BP — за бажанням (резервний радіоканал).']
  };

  function pickUrl(u, dark) { return SC_LANG + (dark ? u.b : u.w); }
  function load(u, dark, retry) {
    var url = pickUrl(u, dark);
    return scProduct(url).then(function (p) {
      if (!p || !scInStock(p.avail)) {
        if (!retry && u.b !== u.w) return load(u, !dark, true);
        return null;
      }
      return { url: url, name: p.name, price: p.price, img: p.img };
    })['catch'](function () { return null; });
  }

  function init() {
    if (document.getElementById('sc-en54')) return;
    var anchor = scAnchor();
    if (!anchor) return;
    var t = title(), kind = detect(t);
    if (!kind) return;
    var dark = /чорн|black|graphite/i.test(t);
    // IndoorCam: реєстратори Ajax уже показує блок 6 («Підберіть до цієї камери») — тут лише пояснення
    var list = kind === 'hub' ? FOR_HUB : kind === 'video' ? (/IndoorCam/i.test(t) ? [] : NVR) : kind === 'battery' ? [HUB, REX] : [HUB];
    scStyle('sc-en54-style', CSS);
    var box = document.createElement('div');
    box.id = 'sc-en54';
    box.innerHTML = '<div class="sce-t"></div><div class="sce-x"></div><div class="sce-l"></div>' +
      '<div class="sce-s">Сумісність — за даними Ajax Systems.</div>';
    box.querySelector('.sce-t').textContent = TEXT[kind][0];
    box.querySelector('.sce-x').textContent = TEXT[kind][1];
    anchor.parentNode.insertBefore(box, anchor.nextSibling);
    var listEl = box.querySelector('.sce-l');
    scNear(box, function () {
      Promise.all(list.map(function (u) { return load(u, dark); })).then(function (res) {
        var seen = {}, n = 0;
        res.forEach(function (p) {
          if (!p || n >= MAX || seen[p.url] || p.url.replace(/\/$/, '') === location.pathname.replace(/\/$/, '')) return;
          seen[p.url] = 1; n++;
          listEl.appendChild(scItem(p, C));
        });
        if (!listEl.children.length) listEl.remove();
        if (window.gtag && n) try { window.gtag('event', 'sc_en54_view', { kind: kind, shown: n, non_interaction: true }); } catch (e) {}
      });
    });
  }

  scInit(44, init);
});

/* =====================================================================
 * 45. Картка товару → підказки до термінів у характеристиках (18.11.2026)
 *     «IP67», «PoE+», «MPPT», «gPV» у таблиці характеристик підкреслено пунктиром; наведення / дотик —
 *     одне речення простими словами. Словник — search/terms.json (157 термінів), вантажиться окремо
 *     лише на картках товарів, коли браузер вільний; основний скрипт від нього не важчає.
 *     Кожен термін позначається раз на сторінку. Записи з полем h діють лише в рядках, де назва
 *     характеристики підходить під цей вираз («2.8 мм» — лише у «Фокусна відстань»).
 *     ВІДКАТ: SC_TIPS_ON = false.
 * ===================================================================== */
var SC_TIPS_ON = true;
var SC_TERMS_URL = 'https://valnuz-ops.github.io/safecity-scripts/search/terms.json';

scModule(45, function () {
  'use strict';
  if (!SC_TIPS_ON) return;
  var terms = null, loading = false, seen = {}, re = null, map = {};
  var L = 'A-Za-zА-Яа-яІЇЄҐіїєґЁё0-9';
  // таблиця характеристик і таблиці «назва — значення» в описі товару
  var ROWS = '.product-features__row, .product-description tr, [itemprop="description"] tr';

  function prep() {
    var keys = [];
    terms.forEach(function (e) {
      e.k.forEach(function (k) { var l = k.toLowerCase(); if (!map[l]) { map[l] = e; keys.push(k); } });
      if (e.h) e.hre = new RegExp(e.h, 'i');
    });
    keys.sort(function (a, b) { return b.length - a.length; });
    re = new RegExp('(^|[^' + L + '])(' + keys.map(function (k) { return k.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&'); }).join('|') + ')(?![' + L + '])', 'ig');
  }

  function mark(node, head) {
    var text = node.nodeValue, m;
    re.lastIndex = 0;
    while ((m = re.exec(text))) {
      var key = m[2].toLowerCase(), e = map[key], at = m.index + m[1].length;
      // «5 ГГц» усередині «2.5 ГГц» — не термін
      var frac = /\d/.test(key.charAt(0)) && /\d[.,]$/.test(text.slice(0, at));
      if (!e || seen[e.d] || frac || (e.hre && !e.hre.test(head))) { re.lastIndex = at + 1; continue; }
      seen[e.d] = 1;
      var rest = node.splitText(at); rest.nodeValue = rest.nodeValue.slice(m[2].length);
      var sp = document.createElement('span');
      sp.className = 'sc-tip'; sp.tabIndex = 0; sp.setAttribute('data-d', e.d); sp.textContent = m[2];
      node.parentNode.insertBefore(sp, rest);
      return rest;
    }
    return null;
  }

  function apply() {
    if (!re) return;
    [].forEach.call(document.querySelectorAll(ROWS), function (row) {
      var cells = row.children;
      if (cells.length !== 2) return;
      var head = cells[0].textContent;
      [].forEach.call(cells, function (cell) {
        var w = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT, null), nodes = [], n;
        while ((n = w.nextNode())) if (!(n.parentNode.closest && n.parentNode.closest('a, .sc-tip, script, style'))) nodes.push(n);
        nodes.forEach(function (node) { var guard = 0; while (node && guard++ < 6) node = mark(node, head); });
      });
    });
  }

  var box = null, cur = null;
  function hide() { if (box) box.style.display = 'none'; cur = null; }
  function show(el) {
    if (!box) { box = document.createElement('div'); box.id = 'sc-tipbox'; box.setAttribute('role', 'tooltip'); document.body.appendChild(box); }
    cur = el; box.textContent = el.getAttribute('data-d'); box.style.display = 'block';
    var r = el.getBoundingClientRect(), bw = box.offsetWidth, bh = box.offsetHeight, vw = document.documentElement.clientWidth;
    var left = Math.max(8, Math.min(vw - bw - 8, r.left + r.width / 2 - bw / 2));
    var top = r.top - bh - 8; if (top < 8) top = r.bottom + 8;
    box.style.left = left + 'px'; box.style.top = top + 'px';
  }

  function init() {
    if (!document.querySelector('[itemtype*="schema.org/Product"]') || !document.querySelector(ROWS)) return;
    if (terms) { apply(); return; }
    if (loading) return;
    loading = true;
    fetch(SC_TERMS_URL).then(function (r) { return r.ok ? r.json() : null; }).then(scSafe(45, function (t) {
      if (!t || !t.length) return;
      terms = t; prep();
      scStyle('sc45-css',
        '.sc-tip{border-bottom:1px dotted #7a828c;cursor:help}.sc-tip:focus{outline:none;background:#eef5fc}' +
        '#sc-tipbox{position:fixed;z-index:2147482000;display:none;max-width:300px;padding:9px 12px;border-radius:8px;background:#1d2733;color:#fff;' +
        'font-size:13px;line-height:1.4;box-shadow:0 6px 20px rgba(0,0,0,.25);pointer-events:none}');
      apply();
      document.addEventListener('mouseover', scSafe(45, function (e) { var t = e.target.closest && e.target.closest('.sc-tip'); if (t) show(t); else if (cur) hide(); }));
      document.addEventListener('focusin', scSafe(45, function (e) { var t = e.target.closest && e.target.closest('.sc-tip'); if (t) show(t); }));
      document.addEventListener('focusout', hide);
      document.addEventListener('click', scSafe(45, function (e) { var t = e.target.closest && e.target.closest('.sc-tip'); if (t && cur !== t) show(t); else if (!t) hide(); }));
      window.addEventListener('scroll', hide, { passive: true });
    }))['catch'](function () { loading = false; });
  }
  scInit(45, init);
});


/* =====================================================================
 * 46. Збирач комплекту відеоспостереження (18.11.2026)
 *     Покупець вказує кількість камер, бренд, чіткість і глибину архіву — отримує сумісні камери,
 *     реєстратор, PoE-комутатор (якщо потрібен), диск і кабель з наявності та кнопку «Додати все в кошик».
 *     Сам збирач — окремий файл kit.js (правила підбору описані там), вантажиться лише коли його відкрили:
 *       • посилання з href="#kit" будь-де на сайті (статті блогу, банери) або адреса …/#kit;
 *       • кнопка під заголовком категорій відеокамер і відеореєстраторів;
 *       • рядок у підказках пошуку на запити «комплект відеоспостереження…» (блок 37);
 *       • вбудовано в текст сторінки: <div data-sc-kit="cctv"></div>.
 *     GA4: sc_kit_open (from), sc_kit_add (value, cams, brand).
 *     ВІДКАТ: SC_KIT_ON = false.
 * ===================================================================== */
var SC_KIT_ON = true;
var SC_KIT_URL = 'https://valnuz-ops.github.io/safecity-scripts/kit.js';

scModule(46, function () {
  'use strict';
  if (!SC_KIT_ON) return;
  var queue = null;
  function load(cb) {
    if (window.scKit) { cb(); return; }
    if (!queue) {
      queue = [];
      var s = document.createElement('script');
      s.src = SC_KIT_URL + '?v=' + encodeURIComponent(SC_BUILD); s.async = true;
      s.onload = scSafe(46, function () { var q = queue; queue = []; q.forEach(function (f) { f(); }); });
      s.onerror = function () { queue = null; };
      document.head.appendChild(s);
    }
    queue.push(cb);
  }
  function open(from) { load(function () { if (window.scKit) window.scKit.open(from); }); }
  window.scKitOpen = open;

  document.addEventListener('click', scSafe(46, function (e) {
    var a = e.target.closest && e.target.closest('a[href$="#kit"], [data-sc-kit-open]');
    if (!a) return;
    e.preventDefault();
    open(a.classList.contains('sc37-kit') ? 'search' : a.classList.contains('sc46-btn') ? 'category' : 'link');
  }), true);
  function hash() { if (/^#(sc-)?kit$/.test(location.hash)) open('hash'); }
  window.addEventListener('hashchange', scSafe(46, hash));

  scReady(scSafe(46, function () {
    hash();
    var inl = document.querySelector('div[data-sc-kit]');
    if (inl) scIdle(scSafe(46, function () { load(function () { window.scKit.inline(inl); }); }));
    // кнопка в категоріях відеокамер і реєстраторів
    var h1 = document.querySelector('h1');
    if (h1 && !document.querySelector('[itemtype*="schema.org/Product"]') && document.querySelector('.j-catalog-card') &&
        /^\s*(IP-)?(відеокамери|відеореєстратори|відеоспостереження|видеокамеры|видеорегистраторы|видеонаблюдение)/i.test(h1.textContent) &&
        !document.querySelector('.sc46-btn')) {
      scStyle('sc46-css', '.sc46-btn{display:inline-block;width:fit-content;max-width:100%;align-self:flex-start;margin:8px 0 12px;padding:9px 14px;border:1px solid #b9d8f2;border-radius:8px;background:#f1f8fe;color:#12609f;font-size:14px;font-weight:700;text-decoration:none;line-height:1.3}.sc46-btn:hover{background:#e3f0fb}');
      var b = document.createElement('a');
      b.className = 'sc46-btn'; b.href = '#kit'; b.textContent = '🎥 Зібрати комплект відеоспостереження під себе';
      h1.parentNode.insertBefore(b, h1.nextSibling);
    }
  }));
});


/* =====================================================================
 * 47. Верхня стрічка Хорошопа (ribbon-banner) → «жива» стрічка (18.11.2026)
 *     Замість статичного «Знижка до 6% постійним клієнтам» (це вже є в картці й кошику) по черзі:
 *       1) відправка за розкладом блоку 1 (Київ, будні до 15:00): «Замовте до 15:00 — відправимо сьогодні»
 *          (+ «залишилось N год M хв» за 3 год до 15:00) / «…відправка завтра» / «…в понеділок»;
 *       2) кошик 1–2999 грн: «До безкоштовної доставки залишилось N грн», інакше «Безкоштовна доставка від 3 000 грн»;
 *       3) «Оплата при отриманні з оглядом · Гарантія 12 місяців».
 *     Стрічку вмикають і вимикають в адмінці Хорошопа — скрипт лише міняє її текст. Якщо скрипт не
 *     завантажився, видно текст з адмінки. Хрестик Хорошопа працює як і раніше.
 *     ВІДКАТ: SC_RIBBON_ON = false (або ?sc_ribbon=0 у адресі — лише в цьому браузері).
 * ===================================================================== */
var SC_RIBBON_ON = true;

scModule(47, function () {
  'use strict';
  var flag = location.search.match(/[?&]sc_ribbon=([01])/);
  try { if (flag) localStorage.setItem('sc_ribbon', flag[1]); } catch (e) {}
  var local = (function () { try { return localStorage.getItem('sc_ribbon'); } catch (e) { return null; } })();
  // 19.11.2026: на картці товару стрічку ховаємо — усе з неї вже є на картці (плашка відправки з таймером,
  // безкоштовна доставка, оплата/гарантія). На інших сторінках — як було.
  if (document.querySelector('[itemtype*="schema.org/Product"]')) {
    scStyle('sc-ribbon-product', '.j-ribbon-banner{display:none!important}');
    return;
  }
  if (!(local === '1' || (SC_RIBBON_ON && local !== '0'))) return;

  var CONFIG = {
    freeFrom: 3000,          // безкоштовна доставка від (грн) — як у блоці 5
    rotateMs: 6000,          // зміна повідомлення
    // тимчасове оголошення (23.12.2026): показуємо другим по черзі до дати until включно; порожній text — вимкнено
    notice: { text: '🎄 31 грудня та 1 січня — вихідні', until: '2027-01-01' },
    texts: {
      today: '🚚 Замовте до {cutoff} — відправимо сьогодні',
      left: ' · залишилось {time}',
      tomorrow: '🚚 Замовлення зараз — відправка завтра',
      later: '🚚 Замовлення зараз — відправка {day}',
      freeLeft: '🎁 До безкоштовної доставки залишилось {sum} грн',
      freeFrom: '🎁 Безкоштовна доставка від 3 000 грн',
      trust: '✅ Оплата при отриманні з оглядом · Гарантія 12 місяців'
    },
    // телефон (до 767 px): коротші тексти, щоб стрічка лишалась в один рядок
    textsMobile: {
      today: '🚚 До {cutoff} — відправимо сьогодні',
      left: '🚚 Відправимо сьогодні · ще {time}',
      tomorrow: '🚚 Замовлення зараз — відправка завтра',
      later: '🚚 Замовлення зараз — відправка {day}',
      freeLeft: '🎁 До безкоштовної доставки ще {sum} грн',
      freeFrom: '🎁 Безкоштовна доставка від 3 000 грн',
      trust: '✅ Оплата при отриманні · Гарантія 12 міс'
    }
  };
  function TX() { return window.matchMedia && matchMedia('(max-width:767px)').matches ? CONFIG.textsMobile : CONFIG.texts; }
  var MOBILE = function () { return TX() === CONFIG.textsMobile; };
  var DAYS_ACC = ['в неділю', 'в понеділок', 'у вівторок', 'в середу', 'в четвер', 'в п’ятницю', 'в суботу'];

  function shipMsg() {
    if (typeof window.scShipCalc !== 'function') return '';
    var r = window.scShipCalc(), T = TX();
    if (r.offset === 0) {
      var today = T.today.replace('{cutoff}', r.cutoff);   // 15:00 або година скороченого дня (блок 1)
      if (r.minutesLeft > 180) return today;
      var h = Math.floor(r.minutesLeft / 60), m = r.minutesLeft % 60, time = (h ? h + ' год ' : '') + m + ' хв';
      // десктоп: «…сьогодні · залишилось 2 год 14 хв»; телефон: «Відправимо сьогодні · ще 2 год 14 хв»
      return MOBILE() ? T.left.replace('{time}', time) : today + T.left.replace('{time}', time);
    }
    if (r.offset === 1) return T.tomorrow;
    return T.later.replace('{day}', DAYS_ACC[r.weekday]);
  }
  function cartSum() {
    var el = document.querySelector('#cart .j-total-sum') || document.querySelector('.j-total-sum');
    return el ? scSum(el.textContent) : 0;
  }
  function freeMsg() {
    var s = cartSum();
    if (s > 0 && s < CONFIG.freeFrom) return TX().freeLeft.replace('{sum}', Math.ceil(CONFIG.freeFrom - s).toLocaleString('uk-UA'));
    if (s >= CONFIG.freeFrom) return '';                 // уже безкоштовно — не нагадуємо
    return TX().freeFrom;
  }
  function noticeMsg() {
    var n = CONFIG.notice, d = new Date(), z = function (x) { return (x < 10 ? '0' : '') + x; };
    return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) <= n.until ? n.text : '';
  }
  function messages() {
    return [shipMsg(), noticeMsg(), freeMsg(), TX().trust].filter(Boolean);
  }

  scStyle('sc47-css',
    '.j-ribbon-banner .ribbon-banner__text{transition:opacity .35s ease}' +
    '.j-ribbon-banner .ribbon-banner__text.sc47-fade{opacity:0}' +
    '@media (max-width:767px){.j-ribbon-banner .ribbon-banner__text{font-size:13px;line-height:1.25}}');

  var i = 0, box = null;
  function show(next) {
    if (!box || !document.body.contains(box)) box = document.querySelector('.j-ribbon-banner .ribbon-banner__text');
    if (!box) return;
    var list = messages();
    if (!list.length) return;
    if (next) i = (i + 1) % list.length;
    if (i >= list.length) i = 0;
    var text = list[i];
    if (box.textContent.trim() === text) return;
    if (!next) { box.textContent = text; return; }
    box.classList.add('sc47-fade');
    setTimeout(scSafe(47, function () { box.textContent = text; box.classList.remove('sc47-fade'); }), 350);
  }
  function start() {
    if (!document.querySelector('.j-ribbon-banner .ribbon-banner__text')) return;
    show(false);
    setInterval(scSafe(47, function () { if (document.visibilityState !== 'hidden') show(true); }), CONFIG.rotateMs);
  }
  scReady(scSafe(47, start));
});

/* =====================================================================
 * 48. Оформлення: «Обрати на карті» — офіційний віджет Нової пошти (19.11.2026)
 *     Карта, пошук, список відділень/поштоматів. Без API-ключа (integration-widget.novapost.com).
 *     Після вибору підставляємо у звичайні поля Хорошопа: тип доставки (відділення / поштомат),
 *     місто (через його ж автокомплит) і відділення — за externalId (= Ref НП, value опцій Хорошопа).
 *     Не вдалося — підказка «оберіть у списку вручну», форма не ламається.
 *     АКБ від 7 А·год у кошику (блок 10) → на карті без поштоматів.
 *     Кнопка — у колонці поля: під «Відділення», а поки міста немає — під «Місто».
 *     Мобільна версія Хорошопа (?v=mobile): місто — не автокомплит, а свій список зі шторкою пошуку.
 *     Карта не відповіла за 10 с → закриваємо, підказка «оберіть у списку» (список Хорошопа завжди працює).
 *     GA4: sc_npmap_open, sc_npmap_pick (result: ok / fail / foreign).
 *     20.11.2026: місто з карти не знаходилось (десктоп) — перед пошуком шлемо полю подію input;
 *     «✓ Обрано» зникає, якщо відділення у формі змінили; підказка без «нижче», з назвою поля.
 *     10.12.2026: однакові назви в різних областях (с-ще Шевченкове: Вінницька / Харківська) — віджет у
 *     addressParts.region дає РАЙОН (часто старий), а область лише в address → беремо область з address;
 *     якщо у списку міста потрібного відділення немає — пробуємо наступне місто з такою ж назвою (до 3).
 * ===================================================================== */
scModule(48, function () {
  'use strict';
  if (location.pathname.indexOf('/checkout') === -1) return;

  var SDK = 'https://integration-widget.novapost.com/sdk.min.js';
  var TYPE = { branch: '3', postomat: '17', courier: '16' };
  var $ = function () { return window.jQuery; };
  var widget = null, busy = false, sdkP = null, ready = false;

  var CSS =
    '#sc-npmap{margin:8px 0 2px;width:100%;flex:0 0 100%}' +
    '#sc-npmap .sc-npmap__btn{display:inline-flex;align-items:center;gap:7px;padding:6px 12px 6px 8px;border:1px solid #f1c9cb;border-radius:18px;' +
    'background:#fff7f7;color:#c8161d;font-size:13.5px;font-weight:600;cursor:pointer;line-height:1.2;transition:background .15s,border-color .15s}' +
    '#sc-npmap .sc-npmap__btn:hover{background:#ffecec;border-color:#e3242b}' +
    '#sc-npmap .sc-npmap__btn img{width:18px;height:18px;display:block;object-fit:contain}' +
    '#sc-npmap .sc-npmap__btn[disabled]{opacity:.6;cursor:wait}' +
    '#sc-npmap .sc-npmap__msg{font-size:13px;margin-top:6px;color:#4c5a67;line-height:1.35}' +
    '#sc-npmap .sc-npmap__msg.ok{color:#1a7f37}#sc-npmap .sc-npmap__msg.err{color:#a0251a}' +
    '#sc-npmap-host{position:absolute;width:0;height:0;overflow:hidden}';

  function q(s) { return scCheckout().querySelector(s); }
  function typeSel() { return q('select[name="Delivery[delivery_type]"]'); }
  function whSel() { return q('select[name^="Delivery[delivery_method]"]'); }
  function ga(n, p) { try { if (typeof window.gtag === 'function') window.gtag('event', n, p || {}); } catch (x) {} }
  function wait(f, ms) {
    return new Promise(function (ok, no) {
      var t0 = Date.now();
      (function p() {
        var v; try { v = f(); } catch (x) {}
        if (v) return ok(v);
        if (Date.now() - t0 > ms) return no(new Error('timeout'));
        setTimeout(p, 150);
      })();
    });
  }
  function setSelect(s, v) {
    var jq = $();
    if (jq) {
      jq(s).val(v).trigger('change');
      try { var sb = jq(s).data('selectBoxSelectBoxIt'); if (sb) sb.refresh(); } catch (x) {}
    } else { s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }
    var box = s.closest && s.closest('.select'), tx = box && box.querySelector('.select__text');
    if (tx && s.selectedIndex >= 0) tx.textContent = s.options[s.selectedIndex].textContent.trim();
  }

  // «місто Львів» / «село Сокільники» → { kind, base }
  function parseCity(t) {
    t = String(t || '').trim();
    var m = t.match(/^(місто|село|селище міського типу|селище)\s+(.+)$/i);
    var k = m ? m[1].toLowerCase() : '';
    return { kind: k === 'місто' ? 'м' : k === 'село' ? 'с' : k ? 'смт' : '', base: (m ? m[2] : t).trim() };
  }
  // мітка Хорошопа «с. Львів (Дніпропетровська обл., Криворізький р-н.)» → { kind, base, rest }
  function parseLabel(t) {
    t = String(t || '').trim();
    // крапка після «с-ще»/«смт»/«сщ» необов'язкова: Хорошоп пише «с-ще. Близнюки (Харківська обл., …)» (02.12.2026)
    var m = t.match(/^(с-ще|смт|сщ|м|с)(?:\.\s*|\s+)([^(]+?)\s*(?:\((.*)\))?$/i);
    if (!m) return { kind: '', base: t.replace(/\s*\(.*$/, ''), rest: '' };
    var k = m[1].toLowerCase();
    return { kind: k === 'м' ? 'м' : k === 'с' ? 'с' : 'смт', base: m[2], rest: m[3] || '' };
  }
  function norm(s) { return String(s || '').toLowerCase().replace(/[’'`ʼ]/g, '').replace(/\s+/g, ' ').trim(); }

  // область і район з даних віджета. addressParts.region у НП — частіше район («Шевченківський район»),
  // а область є лише в повній адресі: «63649, Україна, Харківська область, Шевченківський район, …»
  function placeOf(d) {
    var a = d.addressParts || {}, reg = '', dis = '';
    if (/област/i.test(a.region || '')) reg = a.region;
    else if (/район/i.test(a.region || '')) dis = a.region;
    if (!reg) { var m = String(d.address || '').match(/(?:^|,)\s*([^,]+?)\s+область\s*(?:,|$)/i); if (m) reg = m[1]; }
    if (!reg && d.region && d.region.name) reg = d.region.name;
    if (!dis) { var k = String(d.address || '').match(/(?:^|,)\s*([^,]+?)\s+район\s*(?:,|$)/i); if (k) dis = k[1]; }
    function stem(x) { x = norm(String(x || '').replace(/\s*(область|район)$/i, '')); return x.slice(0, Math.max(5, x.length - 3)); }
    return { reg: reg ? stem(reg) : '', dis: dis ? stem(dis) : '' };
  }

  // усі пункти списку з потрібною назвою, від найімовірнішого
  function rankCities(items, d) {
    var want = parseCity((d.settlement && d.settlement.name) || (d.addressParts && d.addressParts.city) || d.city);
    var P = placeOf(d), out = [];
    items.forEach(function (li, i) {
      var L = parseLabel(li.textContent);
      if (norm(L.base) !== norm(want.base)) return;
      var rest = norm(L.rest), sc = 1;
      if (want.kind && L.kind === want.kind) sc += 4;
      if (P.reg && rest) sc += rest.indexOf(P.reg) !== -1 ? 3 : -3;   // інша область — в кінець черги
      if (P.dis && rest && rest.indexOf(P.dis) !== -1) sc += 1;       // район (у НП буває старий — лише бонус)
      if (!L.rest) sc += 1;                                           // обласні центри — без уточнення в дужках
      out.push({ li: li, sc: sc, i: i });
    });
    out.sort(function (a, b) { return b.sc - a.sc || a.i - b.i; });
    return out.map(function (x) { return x.li; });
  }

  // Хорошоп оновлює блок доставки ajax-запитами — чекаємо, поки вони стихнуть (~0,6 с без запитів)
  function settle(ms) {
    var quiet = 0;
    return wait(function () { var jq = $(); if (jq && jq.active) { quiet = 0; return false; } return ++quiet >= 4; }, ms || 8000);
  }

  function hasRef(ref) {
    var w = whSel();
    return w && [].some.call(w.options, function (o) { return o.value === ref; }) && w;
  }

  var MAX_TRY = 3;   // скільки однойменних міст пробуємо, якщо у списку відділень потрібного немає

  // обрати місто (skip — скільки найімовірніших уже пробували); повертає true, якщо є ще кандидати
  function chooseCity(want, d, skip, ref, setStage) {
    if (!skip && (hasRef(ref) || sameCity(want))) return Promise.resolve(false);
    var c = want;
    var jq = $(), inp = document.getElementById('checkout-city');
    if (!inp) return pickCityMobile(c, d, skip);
    var ac = jq && jq(inp).data('ui-autocomplete');
    if (!ac) return Promise.reject(new Error('no autocomplete'));
    inp.value = c.base;
    // без події input Хорошоп лишає в підказках 6 популярних міст і не шукає інші (20.11.2026)
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    try { ac.menu.element[0].innerHTML = ''; } catch (x) {}
    ac.search(c.base);
    var more = false;
    return wait(function () {
      var r = rankCities([].slice.call(ac.menu.element[0].querySelectorAll('li')), d);
      return r.length > skip && r;
    }, 8000).then(function (r) {
      setStage('місто: збереження');
      var li = r[skip];
      more = r.length > skip + 1;
      var oldId = cityId(), same = norm(parseLabel(cityText()).base) === norm(c.base);
      ac.menu.focus(null, jq(li)); ac.menu.select();
      // чекаємо саме НОВЕ місто (старе id одразу є в полі; при повторній спробі назва та сама — порівнюємо id)
      return wait(function () {
        var id = cityId();
        return id && (id !== oldId || (same && !skip)) && norm(parseLabel(cityText()).base) === norm(c.base);
      }, 8000);
    }).then(function () { return more; });
  }

  function apply(d) {
    var ref = d.externalId;
    var t = d.divisionCategory === 'Postomat' ? TYPE.postomat : TYPE.branch;
    var want = parseCity((d.settlement && d.settlement.name) || (d.addressParts && d.addressParts.city) || d.city);
    var stage = 'місто', tries = 0;
    function setStage(s) { stage = s; }
    function attempt(skip) {
      var more = false;
      tries = skip + 1;
      stage = 'місто';
      return chooseCity(want, d, skip, ref, setStage).then(function (m) {
        more = !!m;
        // поки Хорошоп оновлює доставку під нове місто, тип не міняємо — інакше лишається список старого міста (20.11.2026)
        stage = 'оновлення доставки';
        return settle(8000);
      }).then(function () {
        // тип доставки (відділення / поштомат) — коли місто вже є, інакше Хорошоп поле не приймає
        stage = 'тип доставки';
        var ts = typeSel();
        if (ts && ts.value !== t) return wait(function () { return typeSel(); }, 5000).then(function (x) { setSelect(x, t); });
      }).then(function () {
        stage = 'список відділень';
        return wait(function () { return hasRef(ref); }, 8000).catch(function () {
          // запасний хід: список не оновився — ще раз дочекатися тиші й повторити тип доставки
          return settle(5000).then(function () {
            var x = typeSel(); if (x) setSelect(x, t);
            return wait(function () { return hasRef(ref); }, more ? 4000 : 8000);
          });
        });
      }).catch(function (e) {
        // відділення немає в цьому місті — мабуть, однойменне місто іншої області/району: беремо наступне
        if (stage === 'список відділень' && more && skip + 1 < MAX_TRY) return attempt(skip + 1);
        throw e;
      });
    }
    return attempt(0).then(function () {
      stage = 'вибір відділення';
      var w = whSel();
      setSelect(w, ref);
      // блок 33: перше значення списку без кліку вважає «не обрано» — позначаємо вибір явно
      w.setAttribute('data-sc33', 'picked');
      return wait(function () { var x = whSel(); return x && x.value === ref; }, 3000);
    }).then(function () {
      var w = whSel(), t = w && (document.getElementById(w.id + 'SelectBoxItText') || w.parentElement.querySelector('.selectboxit-text, .select__text'));
      if (t && w.selectedIndex >= 0) t.textContent = w.options[w.selectedIndex].textContent;
      var c = t && t.closest('.selectboxit-container'); if (c) c.classList.remove('sc33-empty', 'sc33-err');
      var e = document.getElementById('sc33-wh-msg'); if (e) e.remove();
    }).catch(function (e) {
      var m = (e && e.message) || String(e);
      throw new Error(m + ' @ ' + stage + (tries > 1 ? ' (спроб міста: ' + tries + ')' : '') + ' | місто у формі: ' + (cityText() || '—'));
    });
  }

  // Хорошоп перемальовує блок доставки після кожної зміни — пишемо в поточну кнопку і пам'ятаємо текст
  var last = null;
  function msg(box, cls, text, ref) {
    last = { cls: cls, text: text, ref: ref || null };
    box = document.getElementById('sc-npmap') || box;
    var m = box.querySelector('.sc-npmap__msg');
    if (!m) { m = document.createElement('div'); box.appendChild(m); }
    m.className = 'sc-npmap__msg ' + cls; m.textContent = text;
  }

  function loadSdk() {
    if (window.NovaPostWidget) return Promise.resolve();
    if (!sdkP) sdkP = new Promise(function (ok, no) {
      var s = document.createElement('script');
      s.src = SDK; s.async = true; s.onload = ok;
      s.onerror = function () { sdkP = null; no(new Error('sdk')); };
      document.head.appendChild(s);
    });
    return sdkP;
  }

  function cityId() { var h = q('[name="Recipient[delivery_city_id]"]'); return h && h.value; }
  function cityText() {
    var inp = document.getElementById('checkout-city');
    if (inp) return inp.value;
    var s = q('select[name="Recipient[delivery_city]"]');            // мобільна версія
    return s && s.value ? s.value : '';
  }
  function cityAnchor() {
    return document.getElementById('checkout-city') || q('.j-delivery-city-select') || q('select[name="Recipient[delivery_city]"]');
  }
  // мобільна: відкриваємо шторку міста, шукаємо, клікаємо потрібний пункт (шторка закривається сама)
  function pickCityMobile(c, d, skip) {
    skip = skip || 0;
    var more = false;
    var sel = q('.j-delivery-city-select');
    if (!sel) return Promise.reject(new Error('no city control'));
    sel.click();
    return wait(function () {
      return [].filter.call(document.querySelectorAll('input.j-search'), function (i) { return i.offsetParent !== null; })[0];
    }, 4000).then(function (inp) {
      inp.value = c.base;
      ['input', 'keyup', 'change'].forEach(function (t) { inp.dispatchEvent(new Event(t, { bubbles: true })); });
      // чекаємо саме результати пошуку («м. Львів», «с. …»), а не обрані міста, що видно одразу
      return wait(function () {
        var items = [].filter.call(document.querySelectorAll('li.j-option-item'), function (l) { return l.offsetParent !== null; });
        var found = items.filter(function (l) { return /^(м|с|смт|с-ще|сщ)\.?\s/i.test(l.getAttribute('data-value') || l.textContent.trim()); });
        var r = rankCities(found, d);
        return r.length > skip && r;
      }, 8000);
    }).then(function (r) {
      more = r.length > skip + 1;
      var oldId = cityId();
      r[skip].click();
      return wait(function () { return cityId() && (!skip || cityId() !== oldId) && norm(parseLabel(cityText()).base) === norm(c.base); }, 8000);
    }).then(function () { return more; }).catch(function (e) {
      var x = document.querySelector('.mm-opened [data-panel-close], .mm-opened .mm-navbar__btn');
      try { if (x && document.documentElement.classList.contains('mm-opened')) x.click(); } catch (z) {}
      throw e;
    });
  }
  function sameCity(want) {
    var t = cityText();
    if (!cityId() || !t) return false;
    var L = parseLabel(t);
    return norm(L.base) === norm(want.base) && (!want.kind || !L.kind || L.kind === want.kind) && !L.rest;
  }
  function currentCity() {
    var t = cityText();
    return t ? parseLabel(t).base : '';
  }

  function open(box) {
    var btn = box.querySelector('button');
    btn.disabled = true;
    ga('sc_npmap_open');
    loadSdk().then(function () {
      btn.disabled = false;
      var bat = typeof window.scCoHasBattery === 'function' && window.scCoHasBattery();
      var c = currentCity();
      if (widget) { try { widget.destroy(); } catch (x) {} widget = null; }
      var host = document.getElementById('sc-npmap-host');
      if (!host) { host = document.createElement('div'); host.id = 'sc-npmap-host'; document.body.appendChild(host); }
      var cfg = {
        container: host, variant: 'widget', viewMode: 'popup', locale: 'uk', country: 'UA',
        divisionCategories: bat ? ['CargoBranch', 'PostBranch'] : ['PostBranch', 'CargoBranch', 'Postomat'],
        onSelect: function (d) { onPick(box, d); },
        onReady: function () {
          ready = true;
          // на телефоні віджет інколи відкривається з останнім своїм містом — ставимо наше ще раз
          if (c) { try { widget.updateParams({ city: c }); } catch (x) {} }
        },
        onError: function (e) { scErr(48, e && e.message ? e : new Error(String(e))); }
      };
      if (c) cfg.city = c;
      ready = false;
      widget = new window.NovaPostWidget.NovaPostWidget(cfg);
      widget.show();
      // запасний варіант: віджет не відповів за 10 с — закриваємо, звичайний список Хорошопа працює як завжди
      setTimeout(function () {
        if (ready || !widget) return;
        try { widget.destroy(); } catch (x) {}
        widget = null;
        ga('sc_npmap_pick', { result: 'timeout' });
        msg(box, 'err', 'Карта зараз не завантажилась — оберіть, будь ласка, відділення у списку.');
      }, 10000);
    }).catch(function () {
      btn.disabled = false;
      msg(box, 'err', 'Карта зараз не завантажилась — оберіть, будь ласка, місто й відділення у полях форми.');
    });
  }

  function onPick(box, d) {
    if (busy || !d) return;
    if (d.source !== 'NPUA' || !d.externalId) {
      ga('sc_npmap_pick', { result: 'foreign' });
      msg(box, 'err', 'Це пункт іншого перевізника — оберіть, будь ласка, відділення чи поштомат Нової пошти.');
      return;
    }
    busy = true;
    var name = d.shortName || d.name || ('№' + d.number);
    msg(box, '', 'Підставляємо «' + name + '»…');
    apply(d).then(function () {
      ga('sc_npmap_pick', { result: 'ok', category: d.divisionCategory });
      msg(box, 'ok', '✓ Обрано: ' + name, d.externalId);
    }).catch(function (e) {
      ga('sc_npmap_pick', { result: 'fail', category: d.divisionCategory });
      scHealth('блок 48: не підставилось', (e && e.message || e) + ' | ' + name);
      msg(box, 'err', 'Не вдалося підставити автоматично. Оберіть, будь ласка, «' + name + '» у полі «' +
        (d.divisionCategory === 'Postomat' ? 'Поштомат' : 'Відділення') + '».', d.externalId);
    }).then(function () { busy = false; });
  }

  function setLabel(box, t) { var l = box.querySelector('.sc-npmap__lbl'); if (l && l.textContent !== t) l.textContent = t; }

  function mount() {
    var ts = typeSel();
    var box = document.getElementById('sc-npmap');
    if (!ts || ts.value === TYPE.courier) { if (box) box.style.display = 'none'; return; }
    var cityEl = cityAnchor();
    var wh = whSel();
    // місце: з містом — під полем «Відділення/Поштомат», без міста — під полем «Місто»; у колонці поля
    // (десктоп: <dd>; мобільна: обгортка .select — кнопку ставимо після неї, не всередину)
    var anchor = cityId() ? (wh && wh.parentElement && wh.parentElement.getClientRects().length ? wh : ts) : (cityEl || ts);
    var dd = anchor.closest('dd');
    var wrap = dd ? null : (anchor.closest('.select') || anchor);
    var cell = dd || wrap.parentElement;
    var label = cityId() ? 'Обрати на карті' : 'Або оберіть місто й відділення на карті';
    if (!box) {
      scStyle('sc-npmap-style', CSS);
      box = document.createElement('div');
      box.id = 'sc-npmap';
      box.innerHTML = '<button type="button" class="sc-npmap__btn"><img src="' + SC_NP_LOGO + '" alt="" aria-hidden="true"><span class="sc-npmap__lbl"></span></button>';
      box.querySelector('img').onerror = function () { this.remove(); };
      box.querySelector('button').addEventListener('click', function (e) { e.preventDefault(); open(box); });
    }
    box.style.display = '';
    setLabel(box, label);
    if (box.parentNode !== cell) { if (wrap) cell.insertBefore(box, wrap.nextSibling); else cell.appendChild(box); }
    // повідомлення застаріло: «✓ Обрано», а у формі вже інше відділення; або підказку виконали — обрали вручну
    if (last && last.ref && !busy && wh) {
      var v = wh && wh.value;
      if ((last.cls === 'ok' && v !== last.ref) || (last.cls === 'err' && v === last.ref)) {
        last = null;
        var m = box.querySelector('.sc-npmap__msg'); if (m) m.remove();
      }
    }
    if (last && !box.querySelector('.sc-npmap__msg')) msg(box, last.cls, last.text, last.ref);
  }

  scReady(scSafe(48, function () {
    mount();
    setInterval(scSafe(48, mount), 1000);   // поля перемальовуються після кожної зміни — повертаємо кнопку на місце
  }));
});

/* =====================================================================
 * 49. Картка товару: «Характеристики» Хорошопа — перші 5 рядків + «Усі характеристики (N)» (19.11.2026)
 *     Повністю не ховаємо: у багатьох товарів таблиці в описі немає або вона коротша (Wi-Fi, температура,
 *     гарантія…), а цей список — ті самі дані, що й у фільтрах. Рядки лишаються в DOM (пошуковики, scFeatures).
 * ===================================================================== */
scModule(49, function () {
  'use strict';
  var SHOW = 5;          // скільки рядків видно одразу
  var MIN_HIDE = 3;      // ховаємо, лише якщо під кнопкою буде хоча б 3 рядки (інакше кнопка не варта місця)
  var CSS =
    '.product-features__row.sc-fx{display:none}' +
    '.product-features.sc-fx-open .product-features__row.sc-fx{display:table-row}' +
    '.sc-fx-btn{display:inline-block;margin:8px 0 0;padding:0;background:none;border:0;font:inherit;font-size:14px;color:#1f6fd1;' +
    'text-decoration:underline;text-underline-offset:2px;cursor:pointer}';
  function run() {
    [].forEach.call(document.querySelectorAll('.product-features'), function (pf) {
      if (pf.getAttribute('data-sc-fx') || pf.closest('.product-description, [itemprop="description"]')) return;
      var rows = pf.querySelectorAll('.product-features__row');
      if (rows.length < SHOW + MIN_HIDE) return;
      pf.setAttribute('data-sc-fx', '1');
      scStyle('sc-fx-style', CSS);
      for (var i = SHOW; i < rows.length; i++) rows[i].classList.add('sc-fx');
      var btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'sc-fx-btn';
      var more = 'Усі характеристики (' + rows.length + ')';
      btn.textContent = more;
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        var open = pf.classList.toggle('sc-fx-open');
        btn.textContent = open ? 'Згорнути' : more;
      });
      pf.appendChild(btn);
    });
  }
  if (!document.querySelector('[itemtype*="schema.org/Product"]')) return;
  scInit(49, run);
});

/* =====================================================================
 * 50. Оформлення: перевірка номера телефону (19.11.2026)
 *     Були замовлення з неправильним номером. Хорошоп сам лише підсвічує поле рамкою — без тексту.
 *     • під полем: підказка «прийде SMS з ТТН»; коли номер повний — показуємо його цілком для перевірки;
 *     • неповний / зайві цифри / «380» на початку / неіснуючий код оператора — червоний текст під полем;
 *     • номери, схожі на вигадані (111 11 11, 123 45 67), — лише попередження, оформити можна
 *       (такі номери теоретично існують);
 *     • з помилкою кнопка «Оформити» не відправляє форму (як блок 33 з відділенням).
 *     Діє на вкладках «Я новий покупець» і «Швидке замовлення». Інша країна (не +380) — не перевіряємо.
 *     ВІДКАТ: SC50_OFF = true.
 * ===================================================================== */
scModule(50, function () {
  'use strict';
  var SC50_OFF = false;
  if (SC50_OFF) return;
  if (location.pathname.indexOf('/checkout') === -1 || /checkout.*complete|complete.*order/i.test(location.pathname)) return;

  var FORMS = '#checkout-container, #quick-container';
  var TXT = {
    hint: 'На цей номер прийде SMS з номером ТТН',
    ok: 'Перевірте номер: ',
    okTail: ' — на нього прийде SMS з ТТН',
    empty: 'Вкажіть номер телефону — на нього прийде SMS з номером ТТН',
    short: 'Номер неповний: після +380 потрібно 9 цифр (зараз {n})',
    long: 'Забагато цифр: після +380 потрібно 9 цифр (зараз {n})',
    c380: 'Введіть номер без «380» на початку — код країни +380 уже стоїть перед полем',
    code: 'Перевірте код оператора — такого номера не існує',
    fake: 'Перевірте, будь ласка, номер: '
  };

  scStyle('sc50-style',
    '.sc50-msg{margin:5px 0 2px;font-size:13px;line-height:1.35;color:#6B716D}' +
    '.sc50-msg b{color:#1E1F1E;white-space:nowrap}' +
    '.sc50-msg.sc50-ok b{color:#2E9E4F}' +
    '.sc50-msg.sc50-bad{color:#B23A36;font-weight:600}' +
    '.sc50-msg.sc50-warn{color:#8A5A00;font-weight:600}.sc50-msg.sc50-warn b{color:#8A5A00}' +
    'input.iti__tel-input.sc50-err{border-color:#D9534F!important;box-shadow:0 0 0 3px rgba(217,83,79,.15)!important}');

  // поле телефону (видиме) в кожній формі
  function inputs() {
    return [].filter.call(document.querySelectorAll('#checkout-container input.iti__tel-input, #quick-container input.iti__tel-input'), function (i) {
      return /delivery_phone/.test(i.getAttribute('data-relation-input') || '');
    });
  }
  function dial(inp) {
    var w = inp.closest('.iti'), d = w && w.querySelector('.iti__selected-dial-code');
    return d ? d.textContent.trim() : '+380';
  }
  // перевірка: { st: 'empty'|'ok'|'warn'|'bad'|'skip', msg, nat }
  function check(inp) {
    var raw = (inp.value || '').trim();
    var d = raw.replace(/\D/g, '');
    if (!d) return { st: 'empty', msg: TXT.empty };
    if (raw.charAt(0) === '+') {
      if (d.indexOf('380') !== 0) return { st: 'skip' };   // ввели номер іншої країни з «+»
      d = d.slice(3);
    } else {
      if (dial(inp) !== '+380') return { st: 'skip' };    // обрана інша країна
      if (d.length === 12 && d.indexOf('380') === 0) return { st: 'bad', msg: TXT.c380 };
      if (d.charAt(0) === '0') d = d.slice(1);             // 050… → 50…
    }
    if (d.length < 9) return { st: 'bad', msg: TXT.short.replace('{n}', d.length) };
    if (d.length > 9) return { st: 'bad', msg: TXT.long.replace('{n}', d.length) };
    var tail = d.slice(2);
    if (/^(\d)\1{6}$/.test(tail) || '01234567890'.indexOf(tail) !== -1 || '98765432109'.indexOf(tail) !== -1 || /^(\d)\1{8}$/.test(d)) {
      if (inp.classList.contains('__error')) return { st: 'bad', msg: TXT.code };
      return { st: 'warn', nat: d };   // схожий на вигаданий — лише попередження, не блокуємо
    }
    if (inp.classList.contains('__error')) return { st: 'bad', msg: TXT.code };   // перевірка Хорошопа (код оператора)
    return { st: 'ok', nat: d };
  }
  function fmt(n) { return '+380 ' + n.slice(0, 2) + ' ' + n.slice(2, 5) + ' ' + n.slice(5, 7) + ' ' + n.slice(7); }

  function box(inp) {
    var w = inp.closest('.iti') || inp;
    var m = w.nextElementSibling;
    if (!m || !m.classList.contains('sc50-msg')) {
      m = document.createElement('div');
      m.className = 'sc50-msg';
      w.parentNode.insertBefore(m, w.nextSibling);
    }
    return m;
  }
  // loud = показувати помилку (після виходу з поля або спроби оформити); інакше лише нейтральна підказка
  function render(inp, loud) {
    var r = check(inp), m = box(inp);
    if (loud) inp.setAttribute('data-sc50-loud', '1');
    loud = loud || inp.getAttribute('data-sc50-loud') === '1';
    var html, cls = 'sc50-msg';
    if (r.st === 'ok') {
      html = TXT.ok + '<b>' + fmt(r.nat) + '</b>' + TXT.okTail; cls += ' sc50-ok';
    } else if (r.st === 'warn') {
      html = TXT.fake + '<b>' + fmt(r.nat) + '</b>' + TXT.okTail; cls += ' sc50-warn';
    } else if (r.st === 'skip' || !loud) {
      html = TXT.hint;
    } else {
      html = r.msg; cls += ' sc50-bad';
    }
    inp.classList.toggle('sc50-err', loud && r.st !== 'ok' && r.st !== 'warn' && r.st !== 'skip');
    if (m._scHtml !== html) { m.innerHTML = html; m._scHtml = html; }
    if (m.className !== cls) m.className = cls;
    return r;
  }

  function bind(inp) {
    if (inp._sc50) { render(inp); return; }
    inp._sc50 = 1;
    inp.addEventListener('input', function () { setTimeout(function () { render(inp); }, 0); });
    inp.addEventListener('blur', function () { setTimeout(function () { if (inp.value.trim()) render(inp, true); else render(inp); }, 150); });
    render(inp);
  }
  function tick() { inputs().forEach(bind); }

  // «Оформити» з помилкою в номері — не відправляємо, показуємо поле
  function guard(e, form) {
    if (!form) return;
    var inp = [].filter.call(form.querySelectorAll('input.iti__tel-input'), function (i) {
      return /delivery_phone/.test(i.getAttribute('data-relation-input') || '') && i.getClientRects().length;
    })[0];
    if (!inp) return;
    var r = render(inp, true);
    if (r.st === 'ok' || r.st === 'warn' || r.st === 'skip') return;
    e.preventDefault(); e.stopImmediatePropagation();
    inp.scrollIntoView({ block: 'center', behavior: 'smooth' });
    try { inp.focus({ preventScroll: true }); } catch (x) {}
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.j-submit, button[type="submit"], input[type="submit"]');
    var f = b && b.closest(FORMS);
    if (f) guard(e, f);
  }, true);
  document.addEventListener('submit', function (e) {
    if (e.target.matches && e.target.matches(FORMS)) guard(e, e.target);
  }, true);

  scReady(scSafe(50, function () { tick(); setInterval(scSafe(50, tick), 700); }));
});

/* =====================================================================
 * 51. Аналітика блоків підбору на картці товару (22.11.2026)
 *     Чи дивляться й клікають блоки 2 (БП до ДБЖ), 3 (АКБ), 6 (до камери), 7 (до реєстратора), 19 (супутні).
 *     Самі блоки не змінюються: цей блок лише знаходить їх на сторінці й надсилає події в GA4.
 *     Назва блоку — у назві події (у GA4 немає власних параметрів, тож так її видно у звітах без налаштувань):
 *       sc_reco_view_<блок>  — блок реально з'явився на екрані (раз за перегляд сторінки);
 *       sc_reco_click_<блок> — клік по товару / фішці / посиланню в блоці (kind: item | chip | link, pos, item_url);
 *       sc_reco_add_<блок>   — на сторінці товару, куди перейшли з блоку (протягом 30 хв), натиснули «Купити».
 *     <блок>: psu, akb, akbfit (з 24.11.2026 — «До яких ДБЖ підходить» на картці АКБ), cam, nvr, pick,
 *     need (з 27.11.2026 — «До цього знадобиться» на картці, блок 55).
 *     Вимкнути: SC_RECO_ON = false.
 * ===================================================================== */
scModule(51, function () {
  'use strict';
  var SC_RECO_ON = true;
  if (!SC_RECO_ON) return;

  var BOXES = { 'sc-psu': 'psu', 'sc-akb': 'akb', 'sc-akbfit': 'akbfit', 'sc-cam': 'cam', 'sc-nvr': 'nvr', 'sc-pick': 'pick', 'sc-need': 'need' };
  var KEY = 'sc_reco_last', TTL = 30 * 60 * 1000;
  var BUY = '.j-buy-button-add, .product-card__buy-button button';

  function ga(ev, p) { try { if (typeof window.gtag === 'function') window.gtag('event', ev, p || {}); } catch (x) {} }
  function path(u) { try { return new URL(u, location.href).pathname.replace(/\/$/, ''); } catch (x) { return ''; } }
  var here = path(location.href);

  // Кліки — один слухач на весь документ (блоки дорисовуються пізніше й можуть перебудовуватись)
  document.addEventListener('click', scSafe(51, function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var a = t.closest('a[href]');
    if (a) {
      for (var id in BOXES) {
        var box = a.closest('#' + id);
        if (!box) continue;
        var kind = a.classList.contains('sc-chip') ? 'chip' : a.querySelector('img') || /__item|scs-i/.test(a.className) ? 'item' : 'link';
        var links = [].slice.call(box.querySelectorAll('a[href]'));
        ga('sc_reco_click_' + BOXES[id], { kind: kind, pos: links.indexOf(a) + 1, item_url: path(a.href), item_id: scArt() });
        try { sessionStorage.setItem(KEY, JSON.stringify({ b: BOXES[id], u: path(a.href), t: Date.now() })); } catch (x) {}
        return;
      }
    }
    // «Купити» на товарі, куди перейшли з блоку підбору
    if (t.closest(BUY)) {
      var last = null;
      try { last = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (x) {}
      if (last && last.u === here && Date.now() - last.t < TTL) {
        ga('sc_reco_add_' + last.b, { item_url: here, item_id: scArt() });
        try { sessionStorage.removeItem(KEY); } catch (x) {}
      }
    }
  }), true);

  // Перегляди: блок справді на екрані (не просто вставлений нижче)
  var seen = {};
  function watch() {
    Object.keys(BOXES).forEach(function (id) {
      var box = document.getElementById(id);
      if (!box || seen[id]) return;
      seen[id] = 1;
      function fire() { ga('sc_reco_view_' + BOXES[id], { shown: box.querySelectorAll('a[href]').length, item_id: scArt(), non_interaction: true }); }
      if (!('IntersectionObserver' in window)) { fire(); return; }
      var io = new IntersectionObserver(function (es) {
        if (es[0].isIntersecting) { io.disconnect(); setTimeout(scSafe(51, fire), 600); }   // 0,6 с — товари блоку встигають підвантажитись
      }, { threshold: 0.15 });
      io.observe(box);
    });
  }
  // блоки 2–19 вставляються через scInit (idle + повтор через 2 с) — шукаємо їх двічі
  scIdle(scSafe(51, function () { setTimeout(scSafe(51, watch), 2500); setTimeout(scSafe(51, watch), 6000); }));
  window.scRecoWatch = scSafe(51, watch);   // 27.11.2026: блок 55 заповнюється при прокручуванні — кличе сам
});

/* =====================================================================
 * 20. Сторож: чи на місці опорні елементи верстки Хорошопа
 *     Хорошоп змінив шаблон — блоки мовчки перестають з'являтися. Раз за перегляд, через ~5 с після
 *     завантаження (сторінка дорисована), перевіряємо те, без чого блоки не працюють, і надсилаємо звіт
 *     через scHealth. Без спостерігачів за DOM. Те, що блок підбору не показався, — НЕ проблема
 *     (на більшості товарів так і має бути). Власні помилки — мовчки, без scErr.
 * ===================================================================== */
function scHealthCheck() {
  try {
    var miss = [], q = function (s) { return document.querySelector(s); };
    var path = location.pathname;
    if (q('[itemtype*="schema.org/Product"]')) {
      if (!SC_ORDER_SELS.some(function (s) { return q(s); })) miss.push('блок «Купити» (SC_ORDER_SELS)');
      if (!q('h1')) miss.push('h1');
      if (!q('[itemprop="availability"]')) miss.push('[itemprop="availability"]');
      if (miss.length) scHealth('перевірка: картка товару', 'не знайдено: ' + miss.join(', '));
    } else if (path.indexOf('/checkout') !== -1 && !/checkout.*complete|complete.*order/i.test(path)) {
      if (!q('#checkout-container')) miss.push('#checkout-container');
      if (!q('.j-total-sum')) miss.push('.j-total-sum');
      if (!q('[name="Recipient[delivery_city]"]')) miss.push('поле міста [name="Recipient[delivery_city]"]');
      if (miss.length) scHealth('перевірка: оформлення', 'не знайдено: ' + miss.join(', '));
    }
  } catch (x) {}
}
(function () {
  try {
    if (!(window.SC_HEALTH_URL_TEST || SC_HEALTH_URL)) return;
    var run = function () { setTimeout(function () { scIdle(scHealthCheck); }, 5000); };
    if (document.readyState === 'complete') run();
    else window.addEventListener('load', run);
  } catch (x) {}
})();


/* =====================================================================
 * 52. Картка камери / реєстратора, що входить у готовий комплект (23.11.2026)
 *     → блок «Ця модель є в готовому комплекті — на 10% дешевше» з комплектами в наявності (до 3).
 *     Ключ — «Артикул для відображення на сайті» (meta itemprop=sku, = код постачальника).
 *     Склад комплектів — claude/safecity-kits-state.json (проєкт); при зміні складу оновити KITS / MAP.
 * ===================================================================== */
scModule(52, function () {
  'use strict';
  var KITS = ["komplekt-ip-videonahliadu-na-1-kameru-2mp-hikvision-1-kupolna-4-kanalnyi-reiestrator-poe-k", "komplekt-ip-videonahliadu-na-1-kameru-2mp-hikvision-1-tsylindrychna-4-kanalnyi-reiestrator", "komplekt-ip-videonahliadu-na-10-kamer-5mp-ajax-10-tsylindrychnykh-16-kanalnyi-reiestrator", "komplekt-ip-videonahliadu-na-10-kamer-5mp-ajax-5-white-5-black-10-tsylindrychnykh-16-kanal", "komplekt-ip-videonahliadu-na-10-kamer-5mp-ajax-5-white-5-black-f-4mm-10-tsylindrychnykh-16", "komplekt-ip-videonahliadu-na-12-kamer-5mp-ajax-12-tsylindrychnykh-16-kanalnyi-reiestrator", "komplekt-ip-videonahliadu-na-12-kamer-5mp-ajax-f-4mm-12-tsylindrychnykh-16-kanalnyi-reiest", "komplekt-ip-videonahliadu-na-12-kamer-8mp-ajax-6-tsylindrychnykh-6-kupolnykh-16-kanalnyi-r", "komplekt-ip-videonahliadu-na-16-kamer-5mp-ajax-16-tsylindrychnykh-16-kanalnyi-reiestrator", "komplekt-ip-videonahliadu-na-16-kamer-5mp-ajax-bulletcam-domecam-mini-8-tsylindrychnykh-8", "komplekt-ip-videonahliadu-na-16-kamer-5mp-ajax-bulletcam-turretcam-8-tsylindrychnykh-8-kup", "komplekt-ip-videonahliadu-na-2-kamery-2mp-hikvision-2-kupolni-4-kanalnyi-reiestrator-poe-k", "komplekt-ip-videonahliadu-na-2-kamery-2mp-hikvision-2-tsylindrychni-4-kanalnyi-reiestrator", "komplekt-ip-videonahliadu-na-2-kamery-5mp-ajax-2-kupolni-8-kanalnyi-reiestrator-poe-komuta", "komplekt-ip-videonahliadu-na-2-kamery-5mp-ajax-2-tsylindrychni-8-kanalnyi-reiestrator-poe", "komplekt-ip-videonahliadu-na-24-kamery-6mp-tvt-12-kupolnykh-12-tsylindrychnykh-32-kanalnyi", "komplekt-ip-videonahliadu-na-24-kamery-6mp-tvt-24-kupolni-32-kanalnyi-reiestrator-poe-komu", "komplekt-ip-videonahliadu-na-24-kamery-6mp-tvt-24-tsylindrychni-32-kanalnyi-reiestrator-po", "komplekt-ip-videonahliadu-na-3-kamery-2mp-hikvision-3-kupolni-4-kanalnyi-reiestrator-poe-k", "komplekt-ip-videonahliadu-na-3-kamery-2mp-hikvision-3-tsylindrychni-4-kanalnyi-reiestrator", "komplekt-ip-videonahliadu-na-4-kamery-2mp-hikvision-4-kupolni-4-kanalnyi-reiestrator-poe-k", "komplekt-ip-videonahliadu-na-4-kamery-2mp-hikvision-4-tsylindrychni-4-kanalnyi-reiestrator", "komplekt-ip-videonahliadu-na-4-kamery-4mp-tvt-2-kupolni-2-tsylindrychni-4-kanalnyi-reiestr", "komplekt-ip-videonahliadu-na-4-kamery-4mp-tvt-4-kupolni-4-kanalnyi-reiestrator-z-poe-hdd-2", "komplekt-ip-videonahliadu-na-4-kamery-4mp-tvt-4-tsylindrychni-4-kanalnyi-reiestrator-z-poe", "komplekt-ip-videonahliadu-na-4-kamery-5mp-ajax-2-tsylindrychni-2-kupolni-8-kanalnyi-reiest", "komplekt-ip-videonahliadu-na-4-kamery-5mp-ajax-4-kupolni-8-kanalnyi-reiestrator-poe-komuta", "komplekt-ip-videonahliadu-na-4-kamery-5mp-ajax-4-tsylindrychni-8-kanalnyi-reiestrator-poe", "komplekt-ip-videonahliadu-na-5-kamer-4mp-dahua-dh-ipc-hdbw1431ep-s4-5-kupolnykh-hibrydnyi", "komplekt-ip-videonahliadu-na-5-kamer-4mp-dahua-dh-ipc-hdw2449t-s-il-5-kupolnykh-hibrydnyi", "komplekt-ip-videonahliadu-na-5-kamer-4mp-dahua-dh-ipc-hfw2449s-s-il-5-tsylindrychnykh-hibr", "komplekt-ip-videonahliadu-na-6-kamer-4mp-dahua-dh-ipc-hdbw1431ep-s4-6-kupolnykh-hibrydnyi", "komplekt-ip-videonahliadu-na-6-kamer-4mp-dahua-dh-ipc-hdw2449t-s-il-6-kupolnykh-hibrydnyi", "komplekt-ip-videonahliadu-na-6-kamer-4mp-dahua-dh-ipc-hfw2449s-s-il-6-tsylindrychnykh-hibr", "komplekt-ip-videonahliadu-na-8-kamer-2mp-hikvision-4-kupolni-4-tsylindrychni-8-kanalnyi-re", "komplekt-ip-videonahliadu-na-8-kamer-2mp-hikvision-8-kupolnykh-8-kanalnyi-reiestrator-poe", "komplekt-ip-videonahliadu-na-8-kamer-2mp-hikvision-8-tsylindrychnykh-8-kanalnyi-reiestrato", "komplekt-ip-videonahliadu-na-8-kamer-4mp-tvt-4-kupolni-4-tsylindrychni-8-kanalnyi-reiestra", "komplekt-ip-videonahliadu-na-8-kamer-4mp-tvt-8-kupolnykh-8-kanalnyi-reiestrator-z-poe-hdd", "komplekt-ip-videonahliadu-na-8-kamer-4mp-tvt-8-tsylindrychnykh-8-kanalnyi-reiestrator-z-po", "komplekt-ip-videonahliadu-na-8-kamer-5mp-ajax-4-tsylindrychni-4-kupolni-8-kanalnyi-reiestr", "komplekt-ip-videonahliadu-na-8-kamer-5mp-ajax-8-kupolnykh-8-kanalnyi-reiestrator-poe-komut", "komplekt-ip-videonahliadu-na-8-kamer-5mp-ajax-8-tsylindrychnykh-8-kanalnyi-reiestrator-poe", "komplekt-ip-videonahliadu-z-wi-fi-na-1-kameru-4mp-hikvision-1-kubichna-4-kanalnyi-reiestra", "komplekt-ip-videonahliadu-z-wi-fi-na-2-kamery-5mp-tvt-1-kupolna-1-tsylindrychna-4-kanalnyi", "komplekt-ip-videonahliadu-z-wi-fi-na-2-kamery-5mp-tvt-2-kupolni-4-kanalnyi-reiestrator-hdd", "komplekt-ip-videonahliadu-z-wi-fi-na-2-kamery-5mp-tvt-2-tsylindrychni-4-kanalnyi-reiestrat", "komplekt-ip-videonahliadu-z-wi-fi-na-3-kamery-4mp-hikvision-3-kubichni-4-kanalnyi-reiestra", "komplekt-ip-videonahliadu-z-wi-fi-na-4-kamery-4mp-hikvision-4-kubichni-4-kanalnyi-reiestra", "komplekt-ip-videonahliadu-z-wi-fi-na-4-kamery-5mp-tvt-2-kupolni-2-tsylindrychni-4-kanalnyi", "komplekt-ip-videonahliadu-z-wi-fi-na-4-kamery-5mp-tvt-4-kupolni-4-kanalnyi-reiestrator-mon", "komplekt-ip-videonahliadu-z-wi-fi-na-4-kamery-5mp-tvt-4-tsylindrychni-4-kanalnyi-reiestrat", "komplekt-ip-videonahliadu-z-wi-fi-na-8-kamer-5mp-tvt-4-kupolni-4-tsylindrychni-8-kanalnyi", "komplekt-ip-videonahliadu-z-wi-fi-na-8-kamer-5mp-tvt-8-kupolnykh-8-kanalnyi-reiestrator-hd", "komplekt-ip-videonahliadu-z-wi-fi-na-8-kamer-5mp-tvt-8-tsylindrychnykh-8-kanalnyi-reiestra"];
  var MAP = {"99-00014082":[1,19,21,0,18,20,43,47,48,12,11],"99-00019934":[1,19,21,12,36,34],"99-00020387":[0,18,20,11,35,34],"99-00020933":[43,47,48],"99-00014083":[36,35,34],"26-00322":[2,5,8,6,10,7],"26-00367":[2,5,8,3,10,9,14,27,25,42,40],"26-00369":[6,4],"26-00321":[3,4,9],"26-00368":[3],"26-00370":[4],"26-00371":[10,13,26,25,41,40],"26-00376":[9],"26-00379":[7],"26-00671":[7],"26-00324":[14,13,27,26,25,42,41,40],"99-00004548":[28,31,30,33,29,32],"99-00003082":[28,31],"99-00010272":[30,33],"99-00010268":[29,32],"77-00464":[23,24,22],"77-00470":[23,22,38,37],"77-00469":[24,22,39,37],"77-00465":[38,39,37],"77-00480":[45,46,44,50,51,49],"77-00473":[45,44,53,52,50,49],"77-00472":[46,44,54,52,51,49],"77-00481":[53,54,52],"77-00407":[17,16,15],"77-00361":[17,15],"77-00388":[16,15]};
  // відеодомофони: KIT-DOM-… (індекси DKITS), ключ — артикул монітора / панелі / комплекту TVT
  var DKITS = ["komplekt-videodomofona-light-vision-amsterdam-fhd-white-rio-fhd-silver","komplekt-videodomofona-dlia-khvirtky-light-vision-amsterdam-fhd-white-rio-fhd-silver","komplekt-videodomofona-dlia-dverei-light-vision-amsterdam-fhd-white-rio-fhd-silver","komplekt-videodomofona-light-vision-amsterdam-fhd-black-rio-fhd-black","komplekt-videodomofona-dlia-khvirtky-light-vision-amsterdam-fhd-black-rio-fhd-black","komplekt-videodomofona-dlia-dverei-light-vision-amsterdam-fhd-black-rio-fhd-black","komplekt-videodomofona-light-vision-amsterdam-fhd-grey-rio-fhd-grey","komplekt-videodomofona-dlia-khvirtky-light-vision-amsterdam-fhd-grey-rio-fhd-grey","komplekt-videodomofona-dlia-dverei-light-vision-amsterdam-fhd-grey-rio-fhd-grey","komplekt-videodomofona-light-vision-amsterdam-fhd-grey-rio-fhd-rf-grey","komplekt-videodomofona-dlia-khvirtky-light-vision-amsterdam-fhd-grey-rio-fhd-rf-grey","komplekt-videodomofona-dlia-dverei-light-vision-amsterdam-fhd-grey-rio-fhd-rf-grey","komplekt-videodomofona-light-vision-madrid-fhd-white-rio-fhd-rf-white","komplekt-videodomofona-dlia-khvirtky-light-vision-madrid-fhd-white-rio-fhd-rf-white","komplekt-videodomofona-dlia-dverei-light-vision-madrid-fhd-white-rio-fhd-rf-white","komplekt-videodomofona-light-vision-madrid-fhd-black-rio-fhd-black","komplekt-videodomofona-dlia-khvirtky-light-vision-madrid-fhd-black-rio-fhd-black","komplekt-videodomofona-dlia-dverei-light-vision-madrid-fhd-black-rio-fhd-black","komplekt-videodomofona-light-vision-madrid-fhd-white-rio-fhd-key-silver","komplekt-videodomofona-dlia-khvirtky-light-vision-madrid-fhd-white-rio-fhd-key-silver","komplekt-videodomofona-dlia-dverei-light-vision-madrid-fhd-white-rio-fhd-key-silver","komplekt-videodomofona-hikvision-ds-kh6350-wte1-ds-kv6103-pe1-c","komplekt-videodomofona-dlia-khvirtky-hikvision-ds-kh6350-wte1-ds-kv6103-pe1-c","komplekt-videodomofona-dlia-dverei-hikvision-ds-kh6350-wte1-ds-kv6103-pe1-c","komplekt-videodomofona-dlia-khvirtky-tvt-te-kt6101-001-black","komplekt-videodomofona-dlia-dverei-tvt-te-kt6101-001-black","komplekt-videodomofona-dlia-khvirtky-tvt-te-kt6101-001-white","komplekt-videodomofona-dlia-dverei-tvt-te-kt6101-001-white","komplekt-videodomofona-tvt-te-vh1104s1-ptw-te-vd1201s1-cepw","komplekt-videodomofona-dlia-khvirtky-tvt-te-vh1104s1-ptw-te-vd1201s1-cepw","komplekt-videodomofona-dlia-dverei-tvt-te-vh1104s1-ptw-te-vd1201s1-cepw"];
  var DMAP = {"82-00206":[0,1,2],"82-00217":[0,1,2],"82-00205":[3,4,5],"82-00213":[3,4,5,15,16,17],"82-00237":[6,7,8,9,10,11],"82-00216":[6,7,8],"82-00221":[9,10,11],"82-00245":[12,13,14,18,19,20],"82-00242":[12,13,14],"82-00249":[15,16,17],"82-00243":[18,19,20],"99-00013572":[21,22,23],"99-00014953":[21,22,23],"82-00411":[24,25],"82-00412":[26,27],"82-00413":[28,29,30],"77-00511":[28,29,30]};
  // Starlink: KIT-STARLINK-… (21.12.2026), ключ — артикул кріплення / кабелю
  var SKITS = [
    { url: '/komplekt-dlia-starlink-mini-v-avto/', note: 'доставимо безкоштовно', title: '🚗 Готовий комплект для Starlink Mini в авто', text: 'Магнітне кріплення на дах і кабель живлення 5 м разом. Доставка безкоштовна.' },
    { url: '/komplekt-dlia-starlink-gen-3-na-dakh/', note: 'комплект −5%', title: '🏠 Готовий комплект для Starlink Gen 3 на дах — на 5% дешевше', text: 'Поворотний кронштейн і вуличний кабель 23 м для Gen 3, Standard 4 і 4X.' }
  ];
  var SMAP = { '73-01029': 0, '73-00657': 0, '73-01023': 1, '73-00591': 1 };
  var MAX = 3;
  var C = scBem('sc-kitin');
  var CSS = scPickCss('sc-kitin', C) +
    '#sc-kitin a.sc-kitin__all{display:inline-block;margin-top:10px;font-size:13px;color:#2b7de9;text-decoration:none}' +
    '#sc-kitin a.sc-kitin__all:hover{text-decoration:underline}';
  function sku() {
    var m = document.querySelector('meta[itemprop="sku"]');
    return m ? (m.getAttribute('content') || '').trim() : '';
  }
  // Блок кнопок на десктопі має великий нижній відступ, тож перший блок під ним підтягують від'ємним margin-top
  // (див. блок 15). Рахуємо відступ за фактичним сусідом зверху — інакше блоки накладаються
  function gap(box) {
    var trust = document.getElementById('sc-trust');
    [box, trust && trust.previousElementSibling === box ? trust : null].forEach(function (el) {
      if (!el || !el.previousElementSibling) return;
      var mb = parseFloat(getComputedStyle(el.previousElementSibling).marginBottom) || 0;
      el.style.marginTop = mb > 16 ? (12 - mb) + 'px' : '';
    });
  }
  function init() {
    if (document.getElementById('sc-kitin')) return;
    var dom = !MAP[sku()] && !!DMAP[sku()];
    var star = SKITS[SMAP[sku()]];
    var ids = star ? [0] : dom ? DMAP[sku()] : MAP[sku()];
    if (!ids) return;
    var list_ = dom ? DKITS : KITS;
    var anchor = scAnchor();
    if (!anchor) return;
    scStyle('sc-kitin-style', CSS);
    var box = document.createElement('div');
    box.id = 'sc-kitin';
    box.style.display = 'none';
    box.innerHTML = star
      ? '<div class="sc-kitin__title">' + star.title + '</div><div class="sc-kitin__text">' + star.text + '</div><div class="sc-kitin__list"></div>'
      : (dom
        ? '<div class="sc-kitin__title">🔔 Ця модель є в готовому комплекті домофона — на 10% дешевше</div>' +
          '<div class="sc-kitin__text">Монітор і панель однієї серії, а у варіантах «для хвіртки» і «для дверей» — ще замок і ДБЖ з акумулятором.</div>'
        : '<div class="sc-kitin__title">🎥 Ця модель є в готовому комплекті — на 10% дешевше</div>' +
          '<div class="sc-kitin__text">Камери, реєстратор, жорсткий диск і (де потрібно) PoE-комутатор уже підібрані між собою.</div>') +
      '<div class="sc-kitin__list"></div>' +
      (dom
        ? '<a class="sc-kitin__all" href="' + SC_LANG + '/komplekty-videodomofoniv/2311/">Усі комплекти відеодомофонів →</a>'
        : '<a class="sc-kitin__all" href="' + SC_LANG + '/komplekty-videonahliadu/">Усі комплекти відеонагляду →</a>');
    anchor.parentNode.insertBefore(box, anchor.nextSibling);
    var list = box.querySelector('.sc-kitin__list');
    scNear(box, function () {
      Promise.all(ids.map(function (i) { return scPickLoad(star ? { url: star.url, note: star.note } : { url: '/' + list_[i] + '/', note: 'комплект −10%' }, scAvailOk); }))
        .then(function (items) {
          items.filter(Boolean).slice(0, MAX).forEach(function (p) { list.appendChild(scItem(p, C)); });
          if (list.children.length) {
            box.style.display = '';
            gap(box);
            setTimeout(function () { gap(box); }, 1500);   // інші блоки (опт, месенджери) можуть стати між кнопками й цим блоком пізніше
          }
          else box.remove();
        });
    });
  }
  scInit(52, init);
});


/* =====================================================================
 * 53. Картка товару зі статусом «Очікується» → дата поставки в плашці «Повідомити в Telegram» (26.11.2026)
 *     Лише для артикулів з EXPECT (артикул на сайті → коли чекаємо). Статус «Очікується» Хорошоп віддає
 *     в Google-фід і мікророзмітку як out of stock / OutOfStock — реклама не вмикається (перевірено 26.11).
 *     Передзамовлення НЕ пропонуємо (рішення власника 26.11: ціна до поставки може змінитися) — лише сповіщення в Telegram (блок 16).
 *     Хорошоп для «Очікується» ставить замість «Купити» кнопку «Повідомити, коли з'явиться» (список бажань, лише для
 *     авторизованих) — на цих картках ховаємо. Коли товар надійде — статус «В наявності», рядок з EXPECT прибрати.
 * ===================================================================== */
scModule(53, function () {
  'use strict';
  var EXPECT = {
    // 01.12.2026: WGP UPS103C 42-00248 (22339) і 42-00317 (23948) надійшли, «В наявності» — рядки прибрано
  };
  function init() {
    var m = document.querySelector('meta[itemprop="sku"]');
    var art = m ? (m.getAttribute('content') || '').trim() : '';
    if (!art || !EXPECT[art]) return;
    var st = document.querySelector('.product-header__availability, [class*="presence"], [class*="availability"]');
    if (!st || !/очікується/i.test(st.textContent || '')) return;   // надійшов — нічого не робимо
    var fav = document.querySelector('.product-order__block--buy .j-widget-favorites-add');
    if (fav) fav.style.display = 'none';
    var sub = document.querySelector('#sc-stock .scs-s');
    if (sub && !sub.getAttribute('data-sc-expect')) {
      sub.setAttribute('data-sc-expect', '1');
      sub.textContent = 'Очікуємо поставку ' + EXPECT[art] + ' — напишемо, щойно товар надійде';
    }
  }
  scInit(53, init);
});


/* =====================================================================
 * 54. Картка товару → «Від N шт. — гуртова ціна» (26.11.2026)
 *     Лише на товарах із BULK (артикул на сайті): те, що брали партіями, і цілі лінійки (оптичні HDMI,
 *     кабелі й перехідники Starlink, ІЧ-прожектори Light Vision, плати ДБЖ Trinix на DIN, Hiitio) — рішення власника 26.11.
 *     Лише в наявності. Під «Купити» (після «Або напишіть нам», блок 35). На мобільній згорнутий, на комп'ютері розгорнутий.
 *     Поріг: 10 шт., для дешевих — із BULK_MIN (партія від ~5 тис. грн). Ціна — «за запитом» (менеджер рахує сам).
 *     Telegram — клієнтський бот, start=bulk_<артикул>_<кількість> → менеджеру «📦 Гуртовий запит».
 *     WhatsApp (29.11.2026) — wa.me/SC_PHONE з тим самим текстом, що й Viber.
 *     Viber (29.11.2026) — чат +SC_PHONE з готовим текстом «Гуртовий запит: товар, арт., N шт.» і посиланням.
 *     «Передзвоніть мені» (29.11.2026) — для тих, у кого немає месенджерів: телефон + кількість ідуть POST-ом
 *     у веб-застосунок «сторожа» (SC_HEALTH_URL, apps-script/health/Code.gs, type=bulk) → у Telegram власнику.
 *     Клік → подія sc_bulk_click (messenger: telegram / viber / whatsapp / callback), розгортання → sc_bulk_open.
 *     Рядок «Є питання? Telegram · Viber» прибрано 29.11.2026 — дублював кнопки пропозиції (рішення власника).
 *     (рядок «Або напишіть нам», блок 35, вимкнено 26.11.2026).
 * ===================================================================== */
scModule(54, function () {
  'use strict';
  var BULK = [
    // оптичні HDMI (34)
    '74-00103', '74-00104', '74-00105', '74-00140', '74-00143', '74-00144', '74-00145', '74-00146', '74-00147', '74-00148', '74-00149', '74-00150', '74-00151', '74-00152', '74-00153', '74-00154', '74-00155', '74-00156', '74-00157', '74-00158', '74-00159', '74-00164', '74-00165', '74-00166', '74-00167', '74-00168', '74-00169', '74-00170', '74-00171', '74-00172', '74-00173', '74-00174', '74-00175', '74-00176',
    // кабелі й перехідники Starlink (45)
    '73-00559', '73-00560', '73-00561', '73-00562', '73-00563', '73-00564', '73-00568', '73-00569', '73-00589', '73-00590', '73-00591', '73-00592', '73-00593', '73-00594', '73-00595', '73-00596', '73-00597', '73-00598', '73-00656', '73-00657', '73-00658', '73-00661', '73-00662', '73-00663', '73-00664', '73-00665', '73-00666', '73-00667', '73-01010', '73-01011', '73-01013', '73-01014', '73-01015', '73-01016', '73-01017', '73-01018', '73-01019', '73-01020', '73-01021', '73-01022', '73-01033', '73-01036', '73-01639', '73-01640', '73-01641',
    // ІЧ-прожектори Light Vision (10)
    '80-00033', '80-00034', '80-00035', '80-00036', '80-00037', '80-00038', '80-00039', '80-00040', '80-00041', '80-00042',
    // плати ДБЖ Trinix на DIN-рейку (3)
    '41-00058', '41-00059', '41-00061',
    // Hiitio (5)
    '44-00501', '44-00502', '44-00503', '44-00504', '44-00505',
    // окремі товари, які брали партіями (14)
    '42-00172', '42-00269', '42-00272', '51-00116', '51-00134', '51-00144', '69-00071', '73-00135', '73-00148', '73-00278', '73-00521', '73-00604', '74-00102', '74-00118'
  ];
  // поріг для дешевих товарів (решта — 10 шт.)
  var BULK_MIN = { '74-00118': 20, '73-00559': 20, '73-01013': 20, '73-01022': 20, '73-01639': 20, '51-00134': 20, '51-00144': 20,
                   '74-00102': 50, '73-00604': 200, '69-00071': 500 };
  var TXT_HEAD = 'оптова ціна';
  var TXT_PAY = 'Оплата карткою, при отриманні або за рахунком — з ПДВ чи без';

  var CSS =
    '#sc-bulk{margin:12px 0 0;border:1px solid #cfe5cf;background:#f4faf4;border-radius:12px;font-size:14px;line-height:1.4;color:#1d2733}' +
    '#sc-bulk .scb-h{display:flex;align-items:center;gap:8px;width:100%;padding:10px 12px;border:0;background:none;cursor:pointer;text-align:left;font:inherit;color:#1f7a3a}' +
    '#sc-bulk .scb-h b{font-weight:600}' +
    '#sc-bulk .scb-h span{flex:1}' +
    '#sc-bulk .scb-h svg{flex:0 0 20px}' +
    '#sc-bulk .scb-c{transition:transform .2s}' +
    '#sc-bulk.open .scb-c{transform:rotate(180deg)}' +
    '#sc-bulk .scb-b{display:none;padding:0 12px 12px}' +
    '#sc-bulk.open .scb-b{display:block}' +
    '#sc-bulk .scb-t{background:#fff;border-radius:8px;padding:6px 10px}' +
    '#sc-bulk .scb-t div{display:flex;justify-content:space-between;gap:10px;padding:4px 0}' +
    '#sc-bulk .scb-t div+div{border-top:1px solid #e3e6ea}' +
    '#sc-bulk .scb-t span{color:#5f6b78}' +
    '#sc-bulk .scb-t b{color:#1f7a3a;font-weight:600}' +
    '#sc-bulk .scb-p{margin:10px 0 12px;color:#5f6b78;font-size:13px}' +
    '#sc-bulk .scb-f{display:flex;align-items:center;gap:8px;flex-wrap:wrap}' +
    '#sc-bulk .scb-f input{width:78px;height:38px;border:1px solid #cfd8e2;border-radius:8px;text-align:center;font:inherit;font-size:15px;background:#fff;color:#1d2733}' +
    '#sc-bulk .scb-f .scb-u{color:#5f6b78}' +
    '#sc-bulk .scb-l{margin-left:4px;color:#5f6b78;font-size:13px}' +
    '#sc-bulk .scb-k{display:flex;gap:8px;margin:8px 0 0}' +
    '#sc-bulk .scb-go{flex:1 1 0;min-width:0;display:inline-flex;align-items:center;justify-content:center;gap:6px;height:40px;padding:0 6px;border-radius:20px;font-size:14px;' +
      'background:#2aabee;color:#fff;text-decoration:none;font-weight:500;white-space:nowrap}' +
    '#sc-bulk .scb-go:hover{background:#229ed9;color:#fff}' +
    '#sc-bulk .scb-go.scb-vb{background:#7360f2}' +
    '#sc-bulk .scb-go.scb-vb:hover{background:#5f4ce0}' +
    '#sc-bulk .scb-go.scb-wa{background:#25d366}' +
    '#sc-bulk .scb-go.scb-wa:hover{background:#1ebe5b}' +
    '#sc-bulk .scb-go svg{flex:0 0 18px}' +
    '#sc-bulk .scb-cb{margin:12px 0 0;padding:10px 0 0;border-top:1px dashed #cfe5cf}' +
    '#sc-bulk .scb-cb>span{display:block;margin:0 0 6px;color:#5f6b78;font-size:13px}' +
    '#sc-bulk .scb-cr{display:flex;gap:8px;flex-wrap:wrap}' +
    '#sc-bulk .scb-cr input[type=tel]{flex:1 1 160px;min-width:0;height:38px;padding:0 10px;border:1px solid #cfd8e2;border-radius:8px;font:inherit;font-size:15px;background:#fff;color:#1d2733}' +
    '#sc-bulk .scb-cr button{flex:0 0 auto;height:38px;padding:0 14px;border:1px solid #2a9d4a;border-radius:19px;background:#fff;color:#1f7a3a;font:inherit;font-weight:500;cursor:pointer;white-space:nowrap}' +
    '#sc-bulk .scb-cr button:hover{background:#eaf6ec}' +
    '#sc-bulk .scb-cr button[disabled]{opacity:.6;cursor:default}' +
    '#sc-bulk .scb-hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}' +
    '#sc-bulk .scb-m{display:none;margin:6px 0 0;font-size:13px}' +
    '#sc-bulk .scb-m.ok{display:block;color:#1f7a3a}' +
    '#sc-bulk .scb-m.bad{display:block;color:#c0392b}' +
    '#sc-bulk .scb-e{display:none;width:100%;margin:6px 0 0;color:#c0392b;font-size:13px}';
  var BOX = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#2a9d4a" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>';
  var CHEV = '<svg class="scb-c" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#1f7a3a" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
  // білий значок Viber для зеленої/фіолетової кнопки
  var VB = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">' +
    '<path d="M9.3 6.6c-.3-.3-.8-.3-1.1 0l-.9.9c-.7.7-.8 1.9-.2 3.1 1.3 2.6 3.4 4.8 6.1 6.1 1.2.6 2.4.5 3.1-.2l.9-.9c.3-.3.3-.8 0-1.1l-1.7-1.5c-.3-.3-.8-.3-1.1 0l-.8.8c-1.4-.6-2.6-1.8-3.2-3.2l.8-.8c.3-.3.3-.8 0-1.1L9.3 6.6z" fill="#fff"/>' +
    '<path d="M13 6.3a4.8 4.8 0 0 1 4.7 4.7M13 8.3a2.8 2.8 0 0 1 2.7 2.7" fill="none" stroke="#fff" stroke-width="1.2" stroke-linecap="round"/></svg>';
  // білий значок WhatsApp
  var WA = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#fff" d="M12 2.2A9.8 9.8 0 0 0 3.6 17l-1.4 5 5.1-1.3A9.8 9.8 0 1 0 12 2.2zm0 17.9c-1.5 0-2.9-.4-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.1 8.1 0 1 1 12 20.1zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.6 6.6 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>';
  // куди йде «Передзвоніть мені»: веб-застосунок «сторожа» (обробник type=bulk). Порожньо — форма не показується
  var LEAD_URL = window.SC_LEAD_URL_TEST || SC_HEALTH_URL;
  var TG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5.4 11.7l11.2-4.3c.5-.2 1 .1.8.9l-1.9 9c-.1.6-.5.8-1 .5l-2.9-2.1-1.4 1.3c-.2.2-.3.3-.6.3l.2-3 5.4-4.9c.2-.2 0-.3-.3-.1l-6.7 4.2-2.9-.9c-.6-.2-.6-.6.1-.9z" fill="#fff"/></svg>';

  function track(ev, p) {
    try { (window.dataLayer = window.dataLayer || []).push(Object.assign({ event: ev }, p)); } catch (x) {}
    try { if (typeof window.gtag === 'function') window.gtag('event', ev, p); } catch (x) {}
  }
  function money(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' грн'; }
  // телефон → +380XXXXXXXXX (українські 0XXXXXXXXX / 380… / 80…); інші країни — + і 10–15 цифр; інакше ''
  function phone(v) {
    var plus = /^\s*\+/.test(v), d = String(v).replace(/\D/g, '');
    if (/^0\d{9}$/.test(d)) d = '38' + d;
    else if (/^80\d{9}$/.test(d)) d = '3' + d;
    if (/^380\d{9}$/.test(d)) return '+' + d;
    return plus && d.length >= 10 && d.length <= 15 ? '+' + d : '';
  }

  function init() {
    if (document.getElementById('sc-bulk')) return;
    var m = document.querySelector('meta[itemprop="sku"]');
    var art = m ? (m.getAttribute('content') || '').trim() : '';
    if (!art) art = scArt();
    if (BULK.indexOf(art) < 0) return;
    var anchor = scAnchor();
    if (!anchor || !document.querySelector(SC_AVAIL_SEL)) return;
    var name = scH1().replace(/\s+/g, ' ').trim();
    if (!name) return;
    var min = BULK_MIN[art] || 10;
    var pm = document.querySelector('[itemprop="offers"] [itemprop="price"], .product-card__price [itemprop="price"]');
    var price = pm ? parseFloat(String(pm.getAttribute('content') || '').replace(',', '.')) : 0;
    var url = location.origin + location.pathname;
    var mob = window.matchMedia && matchMedia('(max-width:767px)').matches;

    scStyle('sc-bulk-style', CSS);
    var box = document.createElement('div');
    box.id = 'sc-bulk';
    if (!mob) box.className = 'open';
    box.innerHTML =
      '<button type="button" class="scb-h" aria-expanded="' + (!mob) + '">' + BOX +
        '<span><b>Від ' + min + ' шт.</b> — ' + TXT_HEAD + '</span>' + CHEV + '</button>' +
      '<div class="scb-b">' +
        '<div class="scb-t">' +
          (price ? '<div><span>1–' + (min - 1) + ' шт.</span><span style="color:#1d2733">' + money(price) + '</span></div>' : '') +
          '<div><span>від ' + min + ' шт.</span><b>ціна за запитом</b></div>' +
        '</div>' +
        '<p class="scb-p">' + TXT_PAY + '</p>' +
        '<div class="scb-f">' +
          '<input type="number" inputmode="numeric" min="' + min + '" step="1" value="' + min + '" aria-label="Кількість, шт.">' +
          '<span class="scb-u">шт.</span><span class="scb-l">— отримати пропозицію:</span>' +
          '<p class="scb-e">Мінімум ' + min + ' шт. — для меншої кількості купуйте звичайно, кнопкою «Купити»</p>' +
        '</div>' +
        '<div class="scb-k">' +
          (SC_CLIENT_BOT ? '<a class="scb-go" data-m="telegram" target="_blank" rel="noopener">' + TG + 'Telegram</a>' : '') +
          '<a class="scb-go scb-vb" data-m="viber">' + VB + 'Viber</a>' +
          '<a class="scb-go scb-wa" data-m="whatsapp" target="_blank" rel="noopener">' + WA + 'WhatsApp</a>' +
        '</div>' +
        (LEAD_URL ? '<form class="scb-cb" novalidate><span>Немає месенджерів? Залиште телефон — передзвонимо з пропозицією</span>' +
          '<div class="scb-cr"><input type="tel" inputmode="tel" autocomplete="tel" placeholder="+380 __ ___ __ __" aria-label="Ваш телефон">' +
          '<input class="scb-hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">' +
          '<button type="submit">Передзвоніть мені</button></div><p class="scb-m" role="status"></p></form>' : '') +
      '</div>';

    var head = box.querySelector('.scb-h'), inp = box.querySelector('input'), err = box.querySelector('.scb-e');
    var tg = box.querySelector('[data-m="telegram"]'), vb = box.querySelector('[data-m="viber"]'), wa = box.querySelector('[data-m="whatsapp"]');
    function qty() { var q = parseInt(inp.value, 10); return q >= min && q <= 100000 ? q : 0; }
    function links() {
      var q = qty() || min;
      if (tg) tg.href = 'https://t.me/' + SC_CLIENT_BOT + '?start=bulk_' + art + '_' + q;
      var txt = encodeURIComponent('Добрий день! Оптовий запит: ' + name + ' (арт. ' + art + '), ' + q + ' шт.\n' + url);
      vb.href = 'viber://chat?number=%2B' + SC_PHONE + '&draft=' + txt;
      wa.href = 'https://wa.me/' + SC_PHONE + '?text=' + txt;
    }
    links();
    head.addEventListener('click', function () {
      var open = !box.classList.contains('open');
      box.classList.toggle('open', open);
      head.setAttribute('aria-expanded', String(open));
      if (open) track('sc_bulk_open', { item_id: art });
    });
    inp.addEventListener('input', function () { err.style.display = 'none'; links(); });
    [tg, vb, wa].forEach(function (a) {
      if (!a) return;
      a.addEventListener('click', function (e) {
        var q = qty();
        if (!q) { e.preventDefault(); err.style.display = 'block'; inp.focus(); return; }
        track('sc_bulk_click', { messenger: a.getAttribute('data-m'), item_id: art, quantity: q });
      });
    });

    // «Передзвоніть мені» — телефон і кількість у веб-застосунок «сторожа» → Telegram власнику
    var form = box.querySelector('.scb-cb');
    if (form) {
      var tel = form.querySelector('input[type=tel]'), hp = form.querySelector('.scb-hp'),
          btn = form.querySelector('button'), msg = form.querySelector('.scb-m');
      var say = function (t, ok) { msg.textContent = t; msg.className = 'scb-m ' + (ok ? 'ok' : 'bad'); };
      tel.addEventListener('input', function () { msg.className = 'scb-m'; });
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (btn.disabled) return;
        var q = qty();
        if (!q) { err.style.display = 'block'; inp.focus(); return; }
        var ph = phone(tel.value);
        if (!ph) { say('Вкажіть номер телефону, наприклад +380 50 123 45 67', false); tel.focus(); return; }
        if (hp.value) { say('Дякуємо! Менеджер зателефонує найближчим часом.', true); return; }   // бот заповнив приховане поле
        btn.disabled = true;
        var body = JSON.stringify({ type: 'bulk', art: art, name: name, qty: q, phone: ph, url: url, price: price || 0,
          device: mob ? 'mobile' : 'desktop', build: SC_BUILD });
        fetch(LEAD_URL, { method: 'POST', mode: 'no-cors', keepalive: true, body: body,
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' } })
          .then(function () {
            say('Дякуємо! Менеджер зателефонує на ' + ph + ' найближчим робочим часом.', true);
            tel.value = '';
            track('sc_bulk_click', { messenger: 'callback', item_id: art, quantity: q });
          })
          .catch(function () { say('Не вдалося надіслати. Перевірте інтернет і спробуйте ще раз або напишіть у Viber.', false); })
          .then(function () { setTimeout(function () { btn.disabled = false; }, 3000); });
      });
    }

    // після «Або напишіть нам» (блок 35, якщо його ввімкнуть), інакше одразу під «Купити»
    var after = document.getElementById('sc-msg') || anchor;
    after.parentNode.insertBefore(box, after.nextSibling);
    if (after === anchor) {
      // відступи як у блоках 16 і 35: плашка довіри (блок 15) могла підтягнутися до кнопок від'ємним відступом — тепер він у нас
      var trust = document.getElementById('sc-trust');
      if (trust && trust.previousElementSibling === box && trust.style.marginTop) {
        box.style.marginTop = trust.style.marginTop; trust.style.marginTop = '';
      } else {
        var mb = parseFloat(getComputedStyle(anchor).marginBottom) || 0;
        if (mb > 16) box.style.marginTop = (12 - mb) + 'px';
      }
    }
  }

  scInit(54, init);
});


/* =====================================================================
 * 55. Картка товару → «До цього знадобиться» (27.11.2026)
 *     Ті самі правила, що й у кошику (блок 39), але на картці — для розділів, де свого блоку підбору
 *     на картці немає: відеодомофони й панелі (панель / монітор того ж бренду й типу, замок, кнопка),
 *     комплекти домофонів, СКУД (зчитувачі, контролери, кнопки, клавіатури, ел.-мех. замки, защіпки → ключі,
 *     замок, кнопка, БЖ), мережа (комутатори, точки доступу, вита пара), шафи 19″, U-Prox (центр охорони),
 *     ІЧ-бар'єри, звук (гучномовці ↔ підсилювачі), АКБ LiFePO4 (зарядний), сонячні панелі, повербанки, генератори.
 *     Перевірено 27.11.2026 прогоном усіх товарів у наявності: у цих розділах блок є в 380 із ~460 карток;
 *     розділи, де підбирати нічого (кронштейни, коробки, доводчики, Akubela, кабелі живлення…), — не чіпаємо.
 *     Якщо на картці вже є інший блок підбору (2, 3, 6, 7, 9, 19, 44, 52) — нічого не додаємо.
 *     Лише товари в наявності; немає що запропонувати — блок не з'являється.
 *     Індекс пошуку (блок 37) вантажиться, коли покупець догортає до місця блоку (scNear).
 *     GA4 — через блок 51: sc_reco_view_need, sc_reco_click_need, sc_reco_add_need.
 *     Вимкнути: SC_NEED_ON = false.
 * ===================================================================== */
scModule(55, function () {
  'use strict';
  var SC_NEED_ON = true;
  if (!SC_NEED_ON) return;

  // розділи (адреси з хлібних крихт, без мовного префікса)
  var CATS = ['/videodomofony/2309/', '/videopaneli/2310/', '/komplekty-videodomofoniv/2311/', '/komutatory/',
    '/elektromekhanichni-zamky/', '/elektrozashchipky/', '/kontrolery/2370/', '/zchytuvachi/2366/', '/knopky-vykhodu/2368/',
    '/kodovi-klaviatury/', '/tochky-dostupu/2379/', '/syhnalizatsiia-u-prox/', '/ich-bariery/', '/huchnomovtsi/2341/',
    '/mikshery-i-pidsyliuvachi/2344/', '/shafy-ta-stiiky/2380/', '/poverbanky/2332/', '/akumuliatory-dlia-dbzh/',
    '/kabel-vyta-para/2348/', '/soniachni-paneli/2338/', '/heneratory/2328/'];
  // інші блоки підбору на картці — якщо є хоч один, цей не показуємо
  var OTHER = ['sc-pick', 'sc-akb', 'sc-akbfit', 'sc-psu', 'sc-cam', 'sc-nvr', 'sc-ajax', 'sc-en54', 'sc-kitin'];
  var C = { title: 'scn-t', text: 'scn-x', list: 'scn-l', a: 'scn-i', img: 'scn-img', info: 'scn-in',
            name: 'scn-n', note: 'scn-o', price: 'scn-p' };

  function strip(u) {
    var p;
    try { p = new URL(u, location.href).pathname; } catch (e) { return ''; }
    return SC_LANG && p.indexOf(SC_LANG + '/') === 0 ? p.slice(SC_LANG.length) : p;
  }
  function inCats() {
    // 29.12.2026: у розділі Starlink — лише термінали (у кабелів і кріплень свої блоки 19 і 52)
    var h1 = document.querySelector('h1');
    if (h1 && /^\s*супутникова система starlink/i.test(h1.textContent)) return true;
    var links = document.querySelectorAll('.breadcrumbs a, [itemtype*="BreadcrumbList"] a');
    for (var i = 0; i < links.length; i++) if (CATS.indexOf(strip(links[i].href)) >= 0) return true;
    return false;
  }
  function other() { return OTHER.some(function (id) { return document.getElementById(id); }); }
  function price(p) { return String(p).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' грн'; }

  function init() {
    if (document.getElementById('sc-need') || document.getElementById('sc-need-wait') || other()) return;
    var anchor = scAnchor();
    if (!anchor || !inCats() || !window.scSearchApi) return;
    var here = strip(location.href);

    // поки товарів немає — порожній блок без рамки (його видно лише scNear)
    var box = document.createElement('div');
    box.id = 'sc-need-wait';                                // id блоку — лише коли є товари (для аналітики, блок 51)
    var after = document.getElementById('sc-cheaper') || document.getElementById('sc-trust') || anchor;
    after.parentNode.insertBefore(box, after.nextSibling);

    scNear(box, function () {
      window.scSearchApi.load(scSafe(55, function () {
        if (!box.isConnected) return;
        if (other()) { box.remove(); return; }              // інший блок з'явився, поки вантажився індекс
        var items = (window.scUpsellPick ? window.scUpsellPick([here]) : []).filter(function (p) { return p.it.u !== here; });
        if (!items.length) { box.remove(); return; }
        box.id = 'sc-need';
        scStyle('sc-need-style', scPickCss('sc-need', C));
        box.innerHTML = '<div class="scn-t">До цього знадобиться</div>' +
          '<div class="scn-x">Товари в наявності, які беруть разом із цим</div><div class="scn-l"></div>';
        var list = box.querySelector('.scn-l');
        items.forEach(function (p) {
          var x = p.it;
          list.appendChild(scItem({ url: SC_LANG + x.u, name: x.n, price: price(x.p), img: x.i, note: p.note || '' }, C));
        });
        if (window.scRecoWatch) window.scRecoWatch();
      }));
    });
  }

  // після інших блоків картки: вони стартують через scInit (idle + повтор через 2 с)
  scIdle(function () { setTimeout(scSafe(55, init), 3000); });
});


/* =====================================================================
 * 56. Підбір резервного живлення (29.11.2026)
 *     Покупець позначає прилади (газовий котел — першим) і скільки годин без світла — отримує
 *     зарядні станції, Marstek Venus, ДБЖ 220 В з АКБ або інвертор 48 В з LiFePO4 з наявності, які впораються, і час роботи.
 *     Лише рішення на акумуляторах; чого немає в наявності — не показується (рішення власника 29.11.2026).
 *     Сам підбір — окремий файл power.js (правила там), вантажиться лише коли його відкрили:
 *       • посилання з href="#power" будь-де на сайті або адреса …/#power;
 *       • кнопка під заголовком категорій зарядних станцій, ДБЖ і систем накопичення енергії;
 *       • вбудовано в текст сторінки: <div data-sc-power="1"></div>.
 *     GA4: sc_power_open (from), sc_power_dev (dev, on), sc_power_add (value, option, hours, devices).
 *     ВІДКАТ: SC_POWER_ON = false.
 * ===================================================================== */
var SC_POWER_ON = true;
var SC_POWER_URL = 'https://valnuz-ops.github.io/safecity-scripts/power.js';

scModule(56, function () {
  'use strict';
  if (!SC_POWER_ON) return;
  var queue = null;
  function load(cb) {
    if (window.scPower) { cb(); return; }
    if (!queue) {
      queue = [];
      var s = document.createElement('script');
      s.src = SC_POWER_URL + '?v=' + encodeURIComponent(SC_BUILD); s.async = true;
      s.onload = scSafe(56, function () { var q = queue; queue = []; q.forEach(function (f) { f(); }); });
      s.onerror = function () { queue = null; };
      document.head.appendChild(s);
    }
    queue.push(cb);
  }
  function open(from) { load(function () { if (window.scPower) window.scPower.open(from); }); }
  window.scPowerOpen = open;

  document.addEventListener('click', scSafe(56, function (e) {
    var a = e.target.closest && e.target.closest('a[href$="#power"], [data-sc-power-open]');
    if (!a) return;
    e.preventDefault();
    open(a.classList.contains('sc56-btn') ? 'category' : 'link');
  }), true);
  function hash() { if (/^#power$/.test(location.hash)) open('hash'); }
  window.addEventListener('hashchange', scSafe(56, hash));

  scReady(scSafe(56, function () {
    hash();
    var inl = document.querySelector('div[data-sc-power]');
    if (inl) scIdle(scSafe(56, function () { load(function () { window.scPower.inline(inl); }); }));
    // кнопка в категоріях зарядних станцій, ДБЖ і систем накопичення (не в картці товару)
    var h1 = document.querySelector('h1');
    if (h1 && !document.querySelector('[itemtype*="schema.org/Product"]') && document.querySelector('.j-catalog-card') &&
        /^\s*(портативні зарядні станції|зарядні станції|джерела безперебійного живлення|дбж ups 220|дбж 220|системи накопичення енергії|портативные зарядные станции|зарядные станции|системы накопления энергии)/i.test(h1.textContent) &&
        !inl && !document.querySelector('.sc56-btn')) {
      scStyle('sc56-css', '.sc56-btn{display:inline-block;width:fit-content;max-width:100%;align-self:flex-start;margin:8px 0 12px;padding:9px 14px;border:1px solid #b9d8f2;border-radius:8px;background:#f1f8fe;color:#12609f;font-size:14px;font-weight:700;text-decoration:none;line-height:1.3}.sc56-btn:hover{background:#e3f0fb}');
      var b = document.createElement('a');
      b.className = 'sc56-btn'; b.href = '#power'; b.textContent = '🔋 Підібрати живлення для котла й техніки без світла';
      h1.parentNode.insertBefore(b, h1.nextSibling);
    }
  }));
});


/* =====================================================================
 * 57. Оформлення замовлення → приховати службові способи оплати (09.12.2026)
 *     «Післяплата (ФОП дружини)» (id 34) увімкнена в Хорошопі лише для того, щоб її можна було
 *     вибрати в адмінці; покупцям її не показуємо. Десктоп — список selectboxit (li[data-val]),
 *     мобільний — звичайний <select>: там прибираємо <option>.
 * ===================================================================== */
scModule(57, function () {
  'use strict';
  if (location.pathname.indexOf('/checkout') === -1) return;
  var HIDE = ['34'];
  var SEL = 'select[name="Payment[payment_type]"]';
  scStyle('sc57-css', HIDE.map(function (v) {
    return '.selectboxit-options li[data-val="' + v + '"],' + SEL + ' option[value="' + v + '"]';
  }).join(',') + '{display:none!important}');
  function fix() {
    [].forEach.call(document.querySelectorAll(SEL), function (s) {
      var boxit = s.nextElementSibling && /selectboxit/.test(s.nextElementSibling.className);
      HIDE.forEach(function (v) {
        var o = s.querySelector('option[value="' + v + '"]');
        if (!o) return;
        if (s.value === v) {                                   // раптом вибрано — повертаємо на перший
          s.value = s.options[0].value;
          s.dispatchEvent(new Event('change', { bubbles: true }));
          try { if (window.jQuery) window.jQuery(s).trigger('change').data('selectBox-selectBoxIt') && window.jQuery(s).data('selectBox-selectBoxIt').refresh(); } catch (e) {}
        }
        if (!boxit) o.parentNode.removeChild(o);                // мобільний <select>: CSS на <option> не діє в iOS
      });
    });
  }
  fix();
  scReady(scSafe(57, function () { fix(); setInterval(scSafe(57, fix), 700); }));
});


/* =====================================================================
 * 58. Новорічна гірлянда у верхній стрічці (23.12.2026)
 *     Стрічка Хорошопа (блок 47) стає темно-зеленою, над нею — дріт із вогниками, по боках — іграшки;
 *     текст стрічки не міняємо. На картці товару стрічка схована (блок 47), тож гірлянди там немає.
 *     Своє: кулі-камери (.c) стежать за курсором — повертають об'єктив, а поруч із курсором блимає червоний REC.
 *     Лише ПК з мишею; рухається тільки transform, рахуємо раз на кадр і лише коли миша рухається.
 *     Малюнки — SVG у коді, без зовнішніх файлів; кліки проходять крізь, висота сторінки не змінюється.
 *     Сама вмикається і вимикається за датами SC_XMAS (дата браузера покупця).
 *     Перегляд поза датами: ?sc_xmas=1. ВІДКАТ: SC_XMAS_ON = false.
 * ===================================================================== */
var SC_XMAS_ON = true;
var SC_XMAS = ['2026-12-23', '2027-01-10'];   // перший і останній день включно
// свята зараз? (блоки 58 і 59): за датами або ?sc_xmas=1; на оформленні замовлення — ніколи
function scXmasNow() {
  if (location.pathname.indexOf('/checkout') !== -1) return false;
  var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
  var day = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  return /[?&]sc_xmas=1/.test(location.search) || (day >= SC_XMAS[0] && day <= SC_XMAS[1]);
}

scModule(58, function () {
  'use strict';
  if (!SC_XMAS_ON || !scXmasNow()) return;

  var W = 480;
  function svg(body, h) {
    return 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + h + '">' + body + '</svg>') + '")';
  }
  var wire = '';
  for (var x = 0; x < W; x += 80) wire += 'M' + x + ' 0Q' + (x + 40) + ' 14 ' + (x + 80) + ' 0';
  wire = '<path d="' + wire + '" fill="none" stroke="#0d2a1a" stroke-width="1.5"/>';
  var COL = ['#ffd54a', '#ff5a4f', '#7ee29a', '#6cc4ff'];
  function lights(odd) {
    var s = '';
    for (var i = 0; i < 24; i++) {
      if (i % 2 !== odd) continue;
      var t = ((i % 4) + 0.5) / 4, lx = i * 20 + 10, ly = 28 * t * (1 - t) + 2, c = COL[(i >> 1) % 4];
      s += '<circle cx="' + lx + '" cy="' + ly + '" r="5" fill="' + c + '" opacity=".3"/><circle cx="' + lx + '" cy="' + ly + '" r="2.4" fill="' + c + '"/>';
    }
    return s;
  }
  function ball(bx, len, c) {
    var y = len + 11;
    return '<path d="M' + bx + ' 6V' + len + '" stroke="#e8d9a0" stroke-width="1"/><rect x="' + (bx - 2.5) + '" y="' + (len - 1) + '" width="5" height="4" rx="1" fill="#e9c765"/>' +
      '<circle cx="' + bx + '" cy="' + y + '" r="9" fill="' + c + '"/><path d="M' + (bx - 8.6) + ' ' + (y - 2) + 'q8.6 5 17.2 0" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="1.8"/>' +
      '<ellipse cx="' + (bx - 3.5) + '" cy="' + (y - 5) + '" rx="2" ry="1.4" fill="#fff" opacity=".7"/>';
  }
  function star(sx, len) {
    var y = len + 9, pts = [];
    for (var i = 0; i < 16; i++) { var r = i % 2 ? 4 : 9, a = i * Math.PI / 8; pts.push((sx + r * Math.sin(a)).toFixed(1) + ',' + (y - r * Math.cos(a)).toFixed(1)); }
    return '<path d="M' + sx + ' 6V' + len + '" stroke="#e8d9a0"/><polygon points="' + pts.join(' ') + '" fill="#ffd54a"/><circle cx="' + sx + '" cy="' + y + '" r="2.4" fill="#e5533d"/>';
  }
  // місця x=120 і x=360 у плитці — для куль-камер (додаються нижче окремими елементами)
  var toys = ball(40, 15, '#e5433d') + ball(200, 12, '#34a853') + star(280, 14) + ball(440, 16, '#f0b429');
  // купольна камера: біла основа, темний купол, всередині рухається об'єктив
  var CAM = '<svg width="30" height="40" viewBox="0 0 30 40"><path d="M15 5V9" stroke="#e8d9a0"/><rect x="12" y="8" width="6" height="3.5" rx="1" fill="#e9c765"/>' +
    '<path d="M4 23a11 11 0 0 0 22 0z" fill="#111614" stroke="#5d6b65" stroke-width=".8"/>' +
    '<g class="e"><circle cx="15" cy="27" r="4.6" fill="#7f8d87"/><circle cx="15" cy="27" r="3.4" fill="#0a0d0c"/><circle cx="15" cy="27" r="1.7" fill="#2f7d5b"/><circle cx="13.8" cy="25.8" r=".9" fill="#fff"/></g>' +
    '<path d="M6.5 27.5a9 9 0 0 0 3.6 4.4" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.1" stroke-linecap="round"/>' +
    '<path d="M5 17.5Q5 11 11 11H19Q25 11 25 17.5z" fill="#fff"/><rect x="2.5" y="17" width="25" height="6.4" rx="2.2" fill="#eef2f0"/><path d="M4 22.6H26" stroke="#b9c5bf" stroke-width="1"/>' +
    '<circle class="r" cx="22.5" cy="19.8" r="1.7" fill="#ff2d20"/></svg>';

  scStyle('sc58-css',
    '.sc58{position:absolute;left:0;right:0;top:0;height:40px;pointer-events:none;overflow:hidden;z-index:1}' +
    '.sc58 i{position:absolute;left:0;right:0;top:0;bottom:0;background:repeat-x 50% 0}' +
    '.sc58 .w{background-image:' + svg(wire, 40) + '}' +
    '.sc58 .a{background-image:' + svg(lights(0), 40) + '}' +
    '.sc58 .b{background-image:' + svg(lights(1), 40) + '}' +
    // іграшки — лише по боках, середина вільна для тексту
    '.sc58 .t{background-image:' + svg(toys, 40) + ';-webkit-mask-image:linear-gradient(90deg,#000 calc(50% - 320px),transparent 0,transparent calc(50% + 320px),#000 0);mask-image:linear-gradient(90deg,#000 calc(50% - 320px),transparent 0,transparent calc(50% + 320px),#000 0)}' +
    '.sc58 .a,.sc58 .b{animation:sc58 2.4s ease-in-out infinite alternate}.sc58 .b{animation-delay:-2.4s}' +
    '@keyframes sc58{0%,20%{opacity:1}80%,to{opacity:.25}}' +
    '.sc58 .c{position:absolute;top:0;width:30px;height:40px;margin-left:-15px}.sc58 .c svg{display:block}' +
    '.sc58 .e{transition:transform .18s ease-out}.sc58 .r{opacity:0}.sc58 .on .r{animation:sc58r .8s steps(2,jump-none) infinite}' +
    '@keyframes sc58r{0%{opacity:1}to{opacity:.15}}' +
    '@media (prefers-reduced-motion:reduce){.sc58 i,.sc58 .on .r{animation:none!important}}' +
    '.j-ribbon-banner .ribbon-banner__close{color:#fff!important;z-index:2;background:#1d4a31;box-shadow:0 0 0 6px #1d4a31}.j-ribbon-banner .ribbon-banner__close .icon{fill:#fff!important}' +
    '.j-ribbon-banner .ribbon-banner__container{background:#1d4a31!important}' +
    '.j-ribbon-banner .ribbon-banner__text,.j-ribbon-banner .ribbon-banner__text *{color:#fff!important}' +
    '.j-ribbon-banner .ribbon-banner__text{position:relative;z-index:2;top:3px}');

  // кулі-камери: на ±360, ±600, ±840… px від середини стрічки
  function cams(g) {
    if (!window.matchMedia || !matchMedia('(hover:hover) and (pointer:fine) and (min-width:1000px)').matches) return;
    var list = [], mx = 0, my = 0, wait = false, idle = 0;
    for (var off = 360; off < 1900; off += 240) [-off, off].forEach(function (o) {
      var c = document.createElement('span');
      c.className = 'c'; c.style.left = 'calc(50% + ' + o + 'px)'; c.innerHTML = CAM;
      g.appendChild(c);
      list.push({ o: o, el: c, eye: c.querySelector('.e') });
    });
    function look() {
      wait = false;
      var box = g.getBoundingClientRect();
      if (box.bottom < 0 || !box.width) return;               // стрічку прокрутили або закрили
      list.forEach(function (c) {
        var dx = mx - (box.left + box.width / 2 + c.o), dy = my - (box.top + 25), len = Math.sqrt(dx * dx + dy * dy) || 1;
        var k = 4.6 * Math.min(1, len / 60);
        c.eye.style.transform = 'translate(' + (dx / len * k).toFixed(1) + 'px,' + (Math.max(0, dy) / len * k * 0.45).toFixed(1) + 'px)';
        c.el.classList.toggle('on', len < 90);
      });
    }
    function rest() { list.forEach(function (c) { c.eye.style.transform = ''; c.el.classList.remove('on'); }); }
    document.addEventListener('mousemove', scSafe(58, function (e) {
      mx = e.clientX; my = e.clientY;
      clearTimeout(idle); idle = setTimeout(rest, 4000);
      if (!wait) { wait = true; requestAnimationFrame(scSafe(58, look)); }
    }), { passive: true });
  }

  scReady(scSafe(58, function () {
    if (document.querySelector('.sc58')) return;
    var host = document.querySelector('.j-ribbon-banner .ribbon-banner__container');
    if (!host) return;
    var g = document.createElement('div');
    g.className = 'sc58';
    g.setAttribute('aria-hidden', 'true');
    g.innerHTML = '<i class="w"></i><i class="t"></i><i class="a"></i><i class="b"></i>';
    host.appendChild(g);
    cams(g);
  }));
});

/* =====================================================================
 * 59. Зимове оформлення всього сайту, разом із картками (23.12.2026)
 *     1) над футером — нічне «безпечне місто»: будинки в снігу, вікна вмикаються й гаснуть, камери водять променем
 *        (рухається лише коли місто видно на екрані);
 *     2) картка товару — нитка вогників на верхньому краї плашки доставки (#ship-info, блок 1);
 *     3) шапочка на логотипі (ПК і мобільна); 4) сніг на кнопці «Каталог» (ПК).
 *     Кнопку «Купити», фото товару й оформлення замовлення не чіпаємо. Кліки проходять крізь.
 *     Дати й перегляд — як у блоку 58 (SC_XMAS, ?sc_xmas=1). ВІДКАТ: SC_WINTER_ON = false.
 * ===================================================================== */
var SC_WINTER_ON = true;

scModule(59, function () {
  'use strict';
  if (!SC_WINTER_ON || !scXmasNow()) return;

  function svg(body, w, h, extra) {
    return 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '"' + (extra || '') + '>' + body + '</svg>') + '")';
  }

  /* --- вогники на плашці доставки --- */
  var COL = ['#f2b200', '#e5433d', '#34a853', '#3aa0e8'];
  function bulbs(odd) {
    var s = odd ? '' : '<path d="M0 3Q18 13 36 3Q54 13 72 3Q90 13 108 3Q126 13 144 3" fill="none" stroke="#2c5a43" stroke-width="1.2"/>';
    for (var i = odd; i < 8; i += 2) {
      s += '<circle cx="' + (i * 18 + 9) + '" cy="8.2" r="5" fill="' + COL[i % 4] + '" opacity=".22"/><circle cx="' + (i * 18 + 9) + '" cy="8.2" r="2.8" fill="' + COL[i % 4] + '"/>';
    }
    return svg(s, 144, 15);
  }

  var snow = svg('<path d="M1 4Q20 .5 40 2.5Q58 4 76 2Q94 .5 112 2.5Q128 3.5 139 3Q141 12 134 13Q127 9 120 13Q112 18 104 12Q95 9 86 13Q78 17 70 12Q60 9 51 13Q43 18 35 12Q26 9 19 14Q11 17 6 12Q-1 13 1 5z" fill="#fff" stroke="#c3d5e0" stroke-width=".8"/>', 140, 18, ' viewBox="0 0 140 18" preserveAspectRatio="none"');

  scStyle('sc59-css',
    '#ship-info{position:relative}' +
    '#ship-info::before,#ship-info::after{content:"";position:absolute;left:10px;right:10px;top:-4px;height:15px;pointer-events:none;background:' + bulbs(0) + ' 0 0/144px 15px repeat-x}' +
    '#ship-info::after{background-image:' + bulbs(1) + ';animation:sc59b 2.4s ease-in-out infinite alternate}' +
    '@keyframes sc59b{0%,25%{opacity:1}80%,to{opacity:.3}}' +
    '.products-menu__button.j-productsMenu-toggleButton::before{content:"";position:absolute;left:-1px;right:-1px;top:-5px;height:18px;pointer-events:none;background:' + snow + ' 0 0/100% 100% no-repeat}' +
    '.sc59-l{position:relative}a.sc59-l{display:block}' +
    '.sc59-hat{position:absolute;width:32px;height:26px;transform:rotate(-14deg);pointer-events:none}' +
    '.sc59-hat.m{width:18px;height:14.6px}' +
    '.sc59{position:relative;height:150px;margin-top:30px;overflow:hidden;pointer-events:none;background:linear-gradient(#0d2233,#1d4a3f)}' +
    '.sc59 i{position:absolute;left:0;right:0;top:0;bottom:0;background:repeat-x 50% 100%}' +
    '.sc59 svg{position:absolute;top:0;width:220px;height:150px;margin-left:-110px;overflow:visible}' +
    '.sc59 .k{transform-origin:122px 56px;animation:sc59k 7s ease-in-out infinite alternate}' +
    '.sc59 .f .k{transform-origin:98px 56px}' +
    '@keyframes sc59k{from{transform:rotate(-9deg)}to{transform:rotate(13deg)}}' +
    '.sc59 .w1{animation:sc59w 9s linear infinite}.sc59 .w2{animation:sc59w 13s linear -5s infinite}' +
    '@keyframes sc59w{0%,46%{opacity:1}49%,94%{opacity:0}97%,to{opacity:1}}' +
    '.sc59:not(.run) *{animation-play-state:paused!important}' +
    '.sc59+footer .footer__container{border-top-color:transparent}' +
    '@media (prefers-reduced-motion:reduce){.sc59 *,#ship-info::after{animation:none!important}}');

  /* --- місто: одна плитка 1680 px, малюнок завжди однаковий (свій генератор випадкових чисел) --- */
  function city(foot) {
    var W = 1680, seed = 77, sky = '', far = '', near = '', win = ['', '', ''], x, w, h, y, a, b, q;
    function R() { seed = seed * 16807 % 2147483647; return seed / 2147483647; }
    function n(v) { return Math.round(v * 10) / 10; }
    for (x = 0; x < 60; x++) sky += '<circle cx="' + n(R() * W) + '" cy="' + n(R() * 105) + '" r="' + n(0.6 + R() * 1.4) + '" fill="#fff" opacity="' + n(0.3 + R() * 0.6) + '"/>';
    sky += '<path d="M970 24A14 14 0 1 0 984 44A12 12 0 0 1 970 24z" fill="#f6efc9"/>';
    for (x = 0; x < W - 4; x += w - 2) {
      w = Math.min(50 + R() * 50, W - x); h = 30 + R() * 50;
      far += '<path d="M' + n(x) + ' 150V' + n(140 - h) + 'h' + n(w) + 'V150z"/>';
    }
    for (x = 6; x < W - 70; x += w + 4 + R() * 24) {
      w = Math.min(54 + R() * 60, W - 8 - x); h = 30 + R() * 58; y = Math.round(140 - h); x = Math.round(x); w = Math.round(w);
      near += '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + (150 - y) + '" fill="#0a1d1a"/><rect x="' + (x - 2) + '" y="' + (y - 4) + '" width="' + (w + 4) + '" height="6" rx="3" fill="#fff"/>';
      for (a = x + 8; a < x + w - 10; a += 13) for (b = y + 9; b < 128; b += 14) {
        q = R();
        near += '<path d="M' + a + ' ' + b + 'h6v8h-6z" fill="#17352e"/>';
        if (q < 0.62) win[q < 0.34 ? 0 : q < 0.48 ? 1 : 2] += '<path d="M' + a + ' ' + b + 'h6v8h-6z" fill="' + (R() < 0.82 ? '#ffd873' : '#8fe3b0') + '"/>';
      }
    }
    // колір сугробу = фон футера; на мобільному сам футер прозорий, колір у вкладеного блоку
    var bg = '#fff', el = foot, step = 0, v;
    while (el && step++ < 4) {
      v = getComputedStyle(el).backgroundColor;
      if (!/^(transparent|rgba\(0, 0, 0, 0\))$/.test(v)) { bg = v; break; }
      el = el.firstElementChild;
    }
    function layer(body, cls) { return '<i' + (cls ? ' class="' + cls + '"' : '') + " style='background-image:" + svg(body, W, 150) + "'></i>"; }
    function cam(off, flip) {
      return '<svg viewBox="0 0 220 150" style="left:calc(50% + ' + off + 'px)"' + (flip ? ' class="f"' : '') + '>' +
        '<path d="M110 150V54H' + (flip ? 98 : 122) + '" stroke="#dfe8e4" stroke-width="3" fill="none"/>' +
        '<g class="k"><g transform="translate(' + (flip ? 98 : 122) + ' 56) scale(' + (flip ? -1 : 1) + ' 1) rotate(32)">' +
        '<path d="M22 -3L150 -34V42L22 3z" fill="#7ee29a" opacity=".2"/><rect x="-2" y="-6" width="24" height="11" rx="3" fill="#fff"/>' +
        '<rect x="18" y="-4.5" width="5" height="8" rx="1" fill="#111"/><circle cx="3" cy="-1" r="1.6" fill="#ff3b30"/></g></g></svg>';
    }
    var c = document.createElement('div');
    c.className = 'sc59'; c.setAttribute('aria-hidden', 'true');
    c.innerHTML = layer(sky + '<g fill="#16382f">' + far + '</g>' + near) + layer(win[0]) + layer(win[1], 'w1') + layer(win[2], 'w2') +
      cam(-1010) + cam(-510) + cam(-70) + cam(480, true) + cam(930, true) +
      layer('<path d="M0 137Q200 126 420 138T840 135T1260 138T1680 137V150H0z" fill="' + bg + '"/>');
    foot.parentNode.insertBefore(c, foot);
    if (window.IntersectionObserver) {
      new IntersectionObserver(scSafe(59, function (es) { c.classList.toggle('run', es[es.length - 1].isIntersecting); })).observe(c);
    }
  }

  scReady(scSafe(59, function () {
    // на головній логотип — просто картинка в .header__logo, на інших сторінках — у посиланні .header__logo-link
    var img = document.querySelector('header .header__logo img'), box = img && img.parentNode;
    if (img && !box.querySelector('.sc59-hat')) {
      box.classList.add('sc59-l');
      box.insertAdjacentHTML('beforeend', '<svg class="sc59-hat' + (img.className.indexOf('header__logo-img') !== -1 ? ' m' : '') + '" viewBox="0 0 32 26" aria-hidden="true">' +
        '<path d="M4 20Q8 3 20 3Q28 4 29 14Q25 9 22 10Q26 14 27 20z" fill="#e0382f"/><rect x="2" y="18" width="27" height="6.5" rx="3.2" fill="#fff" stroke="#c9d6dd" stroke-width=".8"/>' +
        '<circle cx="29" cy="15" r="3.2" fill="#fff" stroke="#c9d6dd" stroke-width=".8"/></svg>');
      var hat = box.querySelector('.sc59-hat'), m = hat.classList.contains('m');
      hat.style.left = img.offsetLeft + (m ? 22 : 46) + 'px';
      hat.style.top = img.offsetTop + (m ? -1 : 13) + 'px';
    }
    scIdle(scSafe(59, function () {
      var foot = document.querySelector('footer.footer');
      if (foot && !document.querySelector('.sc59')) city(foot);
    }));
  }));
});
