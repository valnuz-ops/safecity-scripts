/* SafeCity — підбір резервного живлення (блок 56 safecity.js підвантажує цей файл лише за потреби).
 * Відкривається: посилання/кнопка з href="#power", кнопка в категоріях зарядних станцій, ДБЖ і систем
 * накопичення, або вбудовано на сторінці, де в тексті є <div data-sc-power="1"></div>.
 * Покупець обирає прилади (газовий котел — першим) і скільки годин без світла; отримує рішення з
 * НАЯВНОСТІ, які впораються. Чого немає в наявності — не показуємо (рішення власника 29.11.2026).
 * Лише рішення на акумуляторах: без генераторів і сонячних панелей (рішення власника 29.11.2026).
 * Дані — індекс пошуку (window.scSearchApi): назва, ціна, наявність, поле q (pw — потужність, Вт; wh — Вт·год).
 * Правила підбору:
 *   • P — сума потужностей приладів; пік — з пусковим кидком (холодильник ×3, котел ×1,5);
 *     енергія — середнє споживання × години (холодильник ≈ 30 Вт у середньому: 0,45–0,7 кВт·год/добу
 *     за EPREL, стаття «Яку зарядну станцію обрати»);
 *   • корисна енергія: станції й Marstek Venus — Вт·год × 0,85 (як у калькуляторах блоків 8 і 22);
 *     AGM/GEL у ДБЖ — В × А·год × 0,5 × 0,85 (свинцеві АКБ не розряджають глибше ~50 %);
 *   • зарядна станція: потужність ≥ 1,25 × P і 2 × потужність ≥ пік (у станцій каталогу пік = 2 × номінал);
 *   • Marstek Venus (резервна розетка BACKUP): потужність ≥ 1,25 × P і 1,09 × потужність ≥ пік (найменший запас
 *     у лінійці — Venus D: 2200 Вт, пік 2400 Вт за marstek.de; Venus A 1200/1440, E 3.0 2500/3500, X 6000/12000);
 *   • ДБЖ 220 В під зовнішній АКБ — лише з «чиста синусоїда» в назві (котлу потрібна чиста синусоїда),
 *     потужність ≥ 1,25 × P і 1,5 × потужність ≥ пік; АКБ AGM/GEL 12 В — по одній на кожні 12 В ДБЖ.
 *   • інвертор 48 В (гібридний / автономний однофазний) + 1–3 однакові батареї LiFePO4 51,2 В: потужність
 *     ≥ 1,25 × P і 1,5 × потужність ≥ пік; корисна енергія — Вт·год × 0,85; найдешевша пара, що впорається.
 *   Котлу потрібна чиста синусоїда: усі станції каталогу її мають (стаття «Яку зарядну станцію обрати»),
 *   Marstek Venus — чиста синусоїда на виході BACKUP (THDu < 3 % — marstek.de, Venus D; Venus A — pure sine).
 */
(function () {
  'use strict';
  if (window.scPower) return;

  var K_ST = 0.85, K_AGM = 0.5 * 0.85, MARGIN = 1.25;
  // id, назва, потужність (Вт), середнє споживання (Вт), пусковий коефіцієнт, підказка
  var DEV = [
    { id: 'boiler', t: 'Газовий котел', w: 120, avg: 120, k: 1.5, edit: true,
      hint: 'настінні котли беруть 80–150 Вт — точне значення в паспорті котла («Електрична потужність»)' },
    { id: 'net', t: 'Роутер + оптичний термінал', w: 15, avg: 15, k: 1 },
    { id: 'fridge', t: 'Холодильник', w: 150, avg: 30, k: 3,
      hint: 'компресор вмикається періодично: у середньому ≈ 30 Вт, але на старті — у кілька разів більше' },
    { id: 'light', t: 'Світло (LED, 3–5 ламп)', w: 30, avg: 30, k: 1 },
    { id: 'laptop', t: 'Ноутбук', w: 60, avg: 60, k: 1 },
    { id: 'tv', t: 'Телевізор', w: 100, avg: 100, k: 1 },
    { id: 'slmini', t: 'Starlink Mini', w: 40, avg: 40, k: 1 },
    { id: 'slgen3', t: 'Starlink Gen3 (Standard)', w: 100, avg: 100, k: 1 },
    { id: 'cctv', t: 'Відеонагляд (реєстратор + 4 камери)', w: 40, avg: 40, k: 1 },
    { id: 'own', t: 'Інший прилад', w: 100, avg: 100, k: 1, edit: true }
  ];
  var HOURS = [4, 6, 8, 12, 24];
  var WHY_INV = 'Стаціонарна система для будинку: інвертор 48 В і батарея LiFePO4 51,2 В. Монтаж і підключення до щитка — електрик; сумісність батареї з інвертором менеджер підтвердить перед відправкою.';
  var WHY_BIG = 'Система для всього будинку: ставиться в приміщенні (близько 160 кг), підключає електрик.';
  var S = { on: { boiler: 1 }, w: {}, h: 8, sel: {} };
  var D = null, root = null, modal = null;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function money(p) { return String(Math.round(p)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' грн'; }
  function num(v) { return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  function ga(ev, p) { try { if (typeof window.gtag === 'function') window.gtag('event', ev, p || {}); } catch (e) {} }
  function qv(it, key) { var m = String(it.q || '').match(new RegExp('(?:^|[ ,])' + key + ':([\\d.]+)')); return m ? parseFloat(m[1]) : 0; }
  function plural(n, f) { var a = n % 10, b = n % 100; return f[a === 1 && b !== 11 ? 0 : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 1 : 2]; }
  function hrs(h) {
    if (h >= 48) return 'понад 2 доби';
    if (h >= 10) return '≈ ' + Math.floor(h) + ' год';
    var m = Math.round(h * 60 / 10) * 10, H = Math.floor(m / 60), M = m % 60;
    return '≈ ' + (H ? H + ' год' : '') + (M ? (H ? ' ' : '') + M + ' хв' : '');
  }

  function parse(items) {
    var d = { st: [], venus: [], ups: [], agm: [], inv: [], b48: [] };
    items.forEach(function (it) {
      if (!it.s || !it.p) return;
      var n = it.n, pw = qv(it, 'pw'), wh = qv(it, 'wh'), m;
      if (/^Портативна зарядна станція/.test(n) && pw && wh) {
        d.st.push({ it: it, p: it.p, pw: pw, wh: wh, use: wh * K_ST, surge: 2 });
      } else if (/^Система резервного живлення/.test(n) && /Marstek Venus/i.test(n) && pw && wh) {
        d.venus.push({ it: it, p: it.p, pw: pw, wh: wh, use: wh * K_ST, surge: 1.09, big: /Venus X/i.test(n) });
      } else if (it.k === 'ДБЖ UPS 220V' && /чиста синусоїда/i.test(n) && pw && (m = n.match(/під зовнішній АКБ\s*(\d+)\s*V/i))) {
        d.ups.push({ it: it, p: it.p, pw: pw, v: +m[1], surge: 1.5 });
      } else if (/^Акумулятор (?:AGM|GEL) 12V/.test(n) && (m = n.match(/12V\s*(\d+(?:\.\d+)?)Ah/))) {
        d.agm.push({ it: it, p: it.p, ah: +m[1] });
      } else if (/^(?:Гібридний|Автономний) однофазний інвертор/.test(n) && /\b48V\b/.test(n) && pw) {
        d.inv.push({ it: it, p: it.p, pw: pw, surge: 1.5 });
      } else if (/^Акумулятор LiFePO4 51\.2V/.test(n) && wh) {
        d.b48.push({ it: it, p: it.p, wh: wh });
      }
    });
    ['st', 'venus', 'ups', 'agm', 'inv', 'b48'].forEach(function (k) { d[k].sort(function (a, b) { return a.p - b.p; }); });
    return d;
  }

  function load() {
    var r = { P: 0, pk: 0, avg: 0, list: [] };
    var maxExtra = 0;
    DEV.forEach(function (d) {
      if (!S.on[d.id]) return;
      var w = d.edit && S.w[d.id] > 0 ? S.w[d.id] : d.w;
      var avg = d.edit && S.w[d.id] > 0 ? S.w[d.id] : d.avg;
      r.P += w; r.avg += avg; r.list.push(d.t);
      maxExtra = Math.max(maxExtra, w * (d.k - 1));     // одночасно стартує один прилад
    });
    r.pk = r.P + maxExtra;
    r.E = r.avg * S.h;
    return r;
  }

  function fits(x, L) { return x.pw >= L.P * MARGIN && x.pw * x.surge >= L.pk; }

  // Варіанти: кожен — {id, title, why, rows:[{x,qty}], total, hours, alt:[…]}
  function solve() {
    var L = load(), out = [];
    if (!L.P) return { L: L, opts: out };
    function single(id, title, why, list) {
      var ok = list.filter(function (x) { return fits(x, L) && x.use >= L.E; });
      if (!ok.length) return;
      var cur = null;
      ok.forEach(function (x) { if (x.it.u === S.sel[id]) cur = x; });
      cur = cur || ok[0];
      out.push({ id: id, title: title, why: cur.big ? WHY_BIG : why, rows: [{ x: cur, qty: 1 }], total: cur.p, hours: cur.use / L.avg, alt: ok, cur: cur,
        spec: num(cur.pw) + ' Вт, ' + num(cur.wh) + ' Вт·год' });
    }
    single('st', 'Зарядна станція', 'Вмикаєте прилади в її розетки. Монтаж не потрібен; з режимом ДБЖ перемикається сама, коли зникає світло.', D.st);
    single('venus', 'Система резерву Marstek Venus', 'Стаціонарна батарея: вмикається вилкою в розетку, прилади — у розетку BACKUP (у застосунку ввімкнути резерв EPS).', D.venus);

    // ДБЖ 220 В + АКБ: N = В ДБЖ / 12 АКБ послідовно, ємність — найменша, що впорається
    D.ups.filter(function (u) { return fits(u, L) && u.v % 12 === 0; }).slice(0, 1).forEach(function (u) {
      var n = u.v / 12;
      var bat = D.agm.filter(function (b) { return 12 * n * b.ah * K_AGM >= L.E; })[0];
      if (!bat) return;
      var use = 12 * n * bat.ah * K_AGM;
      out.push({ id: 'ups', title: 'ДБЖ для котла + акумулятор', why: 'Класичне рішення для котла: ДБЖ з чистою синусоїдою й акумулятор поруч з котлом.',
        rows: [{ x: u, qty: 1 }, { x: bat, qty: n }], total: u.p + bat.p * n, hours: use / L.avg, alt: [],
        spec: num(u.pw) + ' Вт + ' + n + ' × ' + bat.ah + ' А·год' });
    });
    // інвертор 48 В + батарея(ї) LiFePO4 51,2 В — для великих навантажень і довгих відключень (до 3 однакових батарей)
    // для одного котла чи роутера на кілька годин — зайве: лише від 3 кВт·год, від 1,5 кВт або коли інших варіантів немає
    if (L.E >= 3000 || L.P >= 1500 || !out.length) D.inv.filter(function (v) { return fits(v, L); }).slice(0, 1).forEach(function (v) {
      var best = null;
      D.b48.forEach(function (b) {
        for (var n = 1; n <= 3; n++) {
          if (b.wh * n * K_ST < L.E) continue;
          var t = v.p + b.p * n;
          if (!best || t < best.t) best = { b: b, n: n, t: t };
          break;
        }
      });
      if (!best) return;
      out.push({ id: 'inv', title: 'Інвертор + акумулятор LiFePO4', why: WHY_INV,
        rows: [{ x: v, qty: 1 }, { x: best.b, qty: best.n }], total: best.t, hours: best.b.wh * best.n * K_ST / L.avg, alt: [],
        spec: num(v.pw) + ' Вт + ' + (best.n > 1 ? best.n + ' × ' : '') + num(best.b.wh) + ' Вт·год' });
    });
    out.sort(function (a, b) { return a.total - b.total; });
    // варіант утричі дорожчий за найдешевший — зайвий (роутеру не потрібна Venus за 34 тис.)
    if (out.length > 1) out = out.filter(function (o) { return o.total <= out[0].total * 3; });
    // жоден варіант не тягне потрібні години — показуємо найбільше з наявного, що потягне прилади за потужністю
    if (!out.length) {
      var near = D.st.concat(D.venus).filter(function (x) { return fits(x, L); }).sort(function (a, b) { return b.use - a.use || a.p - b.p; })[0];
      if (near) out.push({ id: 'near', title: 'Найближче з наявного', short: true,
        why: 'На ' + S.h + ' год ємності не вистачить — заряджайте між відключеннями або зменште кількість приладів.',
        rows: [{ x: near, qty: 1 }], total: near.p, hours: near.use / L.avg, alt: [], cur: near, spec: num(near.pw) + ' Вт, ' + num(near.wh) + ' Вт·год' });
    }
    return { L: L, opts: out };
  }

  var CSS =
    '.scpw{font-size:14px;line-height:1.4;color:#1d2733;box-sizing:border-box;max-width:860px;margin:0 auto}.scpw *{box-sizing:border-box}' +
    '.scpw__h{font-weight:700;font-size:20px;margin:0 0 4px}.scpw__s{color:#5f6b78;margin:0 0 14px;font-size:13px}' +
    '.scpw__b{display:block;font-weight:700;font-size:13px;margin:0 0 6px}.scpw__blk{margin:0 0 16px}' +
    '.scpw__chips{display:flex;flex-wrap:wrap;gap:6px}' +
    '.scpw__chip{padding:7px 12px;border:1px solid #cfd8e2;border-radius:18px;background:#fff;cursor:pointer;font:inherit;color:#1d2733;line-height:1.2}' +
    '.scpw__chip.on{background:#1b7fd1;border-color:#1b7fd1;color:#fff}' +
    '.scpw__w{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin:8px 0 0;font-size:13px}' +
    '.scpw .scpw__w input{width:84px!important;height:34px;padding:0 8px;border:1px solid #cfd8e2;border-radius:6px;font:inherit;font-size:14px;text-align:right}' +
    '.scpw__hint{font-size:12px;color:#5f6b78}' +
    '.scpw__sum{margin:0 0 14px;padding:10px 12px;border-radius:8px;background:#eef5fc;font-size:13px}' +
    '.scpw__opt{padding:14px 0;border-top:1px solid #e6ebf1}' +
    '.scpw__ot{font-size:12px;color:#5f6b78;text-transform:uppercase;letter-spacing:.03em;margin:0 0 6px}' +
    '.scpw__row{display:grid;grid-template-columns:64px minmax(0,1fr) auto;gap:12px;align-items:center;margin:0 0 6px}' +
    '.scpw__row img{width:64px;height:64px;object-fit:contain;border-radius:6px;background:#fff}' +
    '.scpw .scpw__n{display:block;color:#1d2733;text-decoration:none;border:0!important;box-shadow:none;font-weight:500;overflow-wrap:anywhere}.scpw .scpw__n:hover{color:#1b7fd1;text-decoration:underline}' +
    '.scpw__pr{text-align:right;white-space:nowrap;font-weight:700}.scpw__pr small{display:block;font-weight:400;color:#5f6b78;font-size:12px}' +
    '.scpw__res{font-size:15px;font-weight:700;color:#1f8a4c;margin:4px 0 2px}.scpw__why{font-size:12px;color:#5f6b78;margin:0 0 8px}' +
    '.scpw .scpw__opt select{display:block;width:100%!important;max-width:100%;height:34px;margin:0 0 8px;padding:0 10px;border:1px solid #cfd8e2;border-radius:6px;background:#fff;font:inherit;font-size:13px}' +
    '.scpw__foot{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px}' +
    '.scpw__buy{padding:11px 20px;border:0;border-radius:8px;background:#1f8a4c;color:#fff;font:inherit;font-weight:700;font-size:15px;cursor:pointer;text-decoration:none;display:inline-block}' +
    '.scpw__buy[disabled]{opacity:.6;cursor:default}.scpw__tot{font-size:18px;font-weight:700}' +
    '.scpw__note{margin:10px 0 0;padding:10px 12px;border-radius:8px;background:#fdf2e3;font-size:13px}' +
    '.scpw__f{font-size:12px;color:#7a828c;margin:12px 0 0}' +
    '.scpw-modal{position:fixed;inset:0;z-index:2147483000;background:rgba(15,23,32,.55);display:flex;align-items:flex-start;justify-content:center;overflow-y:auto;padding:24px 12px;-webkit-overflow-scrolling:touch}' +
    '.scpw-modal__box{position:relative;width:100%;max-width:900px;background:#fff;border-radius:12px;padding:22px 24px 24px;box-shadow:0 12px 40px rgba(0,0,0,.25)}' +
    '.scpw-modal__x{position:absolute;top:8px;right:8px;width:40px;height:40px;border:0;background:none;font-size:28px;line-height:1;cursor:pointer;color:#5f6b78}' +
    '.scpw-inline{margin:20px 0;padding:18px 20px;border:1px solid #d6e4f0;border-radius:12px;background:#f7fbff}' +
    '@media(max-width:640px){.scpw-modal{padding:0}.scpw-modal__box{border-radius:0;min-height:100%;padding:18px 14px 40px}.scpw__h{font-size:18px;padding-right:36px}' +
    '.scpw__row{grid-template-columns:48px minmax(0,1fr)}.scpw__row img{width:48px;height:48px}.scpw__pr{grid-column:2;text-align:left}.scpw__pr small{display:inline;margin-left:6px}.scpw__buy{flex:1 1 auto;text-align:center}}';

  function render() {
    if (!root) return;
    var r = solve(), L = r.L;
    var h = '<div class="scpw__h">Підбір резервного живлення</div>' +
      '<div class="scpw__s">Позначте, що має працювати без світла, і скільки годин. Покажемо, що з наявного впорається, і скільки воно пропрацює.</div>';
    h += '<div class="scpw__blk"><span class="scpw__b">Що живити</span><div class="scpw__chips">' + DEV.map(function (d) {
      return '<button type="button" class="scpw__chip' + (S.on[d.id] ? ' on' : '') + '" data-k="dev" data-v="' + d.id + '">' + esc(d.t) + '</button>';
    }).join('') + '</div>';
    DEV.forEach(function (d) {
      if (!S.on[d.id] || !d.edit) return;
      h += '<div class="scpw__w"><span>' + esc(d.t) + ':</span><input type="number" min="1" max="5000" step="1" inputmode="numeric" data-k="w" data-v="' + d.id + '" value="' + (S.w[d.id] || d.w) + '"> Вт' +
        (d.hint ? '<span class="scpw__hint">' + esc(d.hint) + '</span>' : '') + '</div>';
    });
    if (S.on.fridge) h += '<div class="scpw__w"><span class="scpw__hint">Холодильник: ' + esc(DEV[2].hint) + '.</span></div>';
    h += '</div>';
    h += '<div class="scpw__blk"><span class="scpw__b">Скільки годин без світла</span><div class="scpw__chips">' + HOURS.map(function (v) {
      return '<button type="button" class="scpw__chip' + (v === S.h ? ' on' : '') + '" data-k="h" data-v="' + v + '">' + v + ' год</button>';
    }).join('') + '</div></div>';

    if (!L.P) { root.innerHTML = h + '<div class="scpw__note">Оберіть хоча б один прилад.</div>'; return; }
    h += '<div class="scpw__sum">Навантаження ≈ <b>' + num(L.P) + ' Вт</b>' + (L.pk > L.P ? ' (на старті до ' + num(L.pk) + ' Вт)' : '') +
      ' · на ' + S.h + ' год потрібно ≈ <b>' + num(L.E) + ' Вт·год</b></div>';

    root._opts = r.opts;
    if (!r.opts.length) {
      h += '<div class="scpw__note">Під такі прилади й ' + S.h + ' год зараз немає готового рішення в наявності. Спробуйте менше годин або менше приладів — або напишіть нам, підберемо під замовлення.</div>';
    }
    r.opts.forEach(function (o, i) {
      h += '<div class="scpw__opt"><div class="scpw__ot">' + (i === 0 && r.opts.length > 1 ? 'Найвигідніше · ' : '') + esc(o.title) + '</div>';
      o.rows.forEach(function (row) {
        var x = row.x.it;
        h += '<div class="scpw__row">' + (x.i ? '<img src="' + esc(x.i) + '" alt="" loading="lazy">' : '<span></span>') +
          '<a class="scpw__n" href="' + esc(x.u) + '" target="_blank" rel="noopener">' + esc(x.n) + '</a>' +
          '<div class="scpw__pr">' + money(row.x.p * row.qty) + (row.qty > 1 ? '<small>' + row.qty + ' × ' + money(row.x.p) + '</small>' : '') + '</div></div>';
      });
      if (o.alt.length > 1) {
        h += '<select data-k="sel" data-v="' + o.id + '" aria-label="Інша модель">' + o.alt.map(function (x) {
          return '<option value="' + esc(x.it.u) + '"' + (x === o.cur ? ' selected' : '') + '>' + esc(x.it.n.replace(/^Портативна зарядна станція\s*|^Система резервного живлення\s*(?:«все-в-одному»\s*)?/, '')) + ' — ' + money(x.p) + ' (' + hrs(x.use / L.avg) + ')</option>';
        }).join('') + '</select>';
      }
      h += '<div class="scpw__res"' + (o.short ? ' style="color:#b45309"' : '') + '>' + hrs(o.hours) + ' роботи для обраних приладів' + (o.short ? ' з ' + S.h + ' потрібних' : '') + '</div>' +
        '<div class="scpw__why">' + esc(o.spec) + ' · ' + esc(o.why) + '</div>' +
        '<div class="scpw__foot">' + (o.rows.length > 1 ? '<span class="scpw__tot">' + money(o.total) + '</span>' : '') +
        '<button type="button" class="scpw__buy" data-i="' + i + '">' + (o.rows.length > 1 ? 'Додати комплект у кошик' : 'Купити') + '</button></div></div>';
    });
    h += '<p class="scpw__f">Розрахунок орієнтовний: корисна енергія — ' + Math.round(K_ST * 100) + ' % ємності станції чи батареї (втрати інвертора), ' +
      'потужність — із запасом 25 %. Котел рахуємо за максимальною потужністю, тож реально він пропрацює трохи довше. ' +
      'Котлу потрібна чиста синусоїда — у всіх варіантах вище вона є. Детальніше — у статтях ' +
      '<a href="/gazovyi-kotel-bez-svitla/" target="_blank">«Газовий котел без світла»</a> і <a href="/yaku-zariadnu-stantsiiu-obraty/" target="_blank">«Яку зарядну станцію обрати»</a>.</p>';
    root.innerHTML = h;
  }

  function onClick(e) {
    var t = e.target;
    var buyBtn = t.closest && t.closest('button.scpw__buy');
    if (buyBtn) { buy(buyBtn); return; }
    var b = t.closest && t.closest('button[data-k]');
    if (!b) return;
    var k = b.getAttribute('data-k'), v = b.getAttribute('data-v');
    if (k === 'dev') { if (S.on[v]) delete S.on[v]; else S.on[v] = 1; S.sel = {}; ga('sc_power_dev', { dev: v, on: S.on[v] ? 1 : 0 }); }
    else if (k === 'h') { S.h = +v; S.sel = {}; }
    render();
  }
  function onChange(e) {
    var t = e.target, k = t.getAttribute && t.getAttribute('data-k');
    if (k === 'w') { var w = Math.max(1, Math.min(5000, Math.round(+t.value || 0))); S.w[t.getAttribute('data-v')] = w; S.sel = {}; render(); }
    else if (k === 'sel') { S.sel[t.getAttribute('data-v')] = t.value; render(); }
  }

  function buy(btn) {
    var o = (root._opts || [])[+btn.getAttribute('data-i')];
    if (!o || btn.disabled) return;
    btn.disabled = true; btn.textContent = 'Додаємо…';
    var pid = window.scProductId;
    Promise.all(o.rows.map(function (row) { return pid(row.x.it.u); })).then(function (ids) {
      if (ids.some(function (id) { return !id; }) || typeof window.AjaxCart === 'undefined') throw new Error('no id');
      var cart = window.AjaxCart.getInstance();
      var prods = o.rows.map(function (row, i) { return { type: 'product', id: +ids[i], quantity: row.qty }; });
      var last = prods.pop();
      if (prods.length) cart.appendProducts(prods);
      ga('sc_power_add', { value: o.total, option: o.id, hours: S.h, devices: Object.keys(S.on).join(',') });
      // останній товар — штатним «Купити»: Хорошоп сам відкриває кошик
      setTimeout(function () {
        cart.appendProduct(last, undefined, true);
        btn.disabled = false; btn.textContent = 'Додано ✓';
      }, prods.length ? 1500 : 0);
    })['catch'](function () { btn.disabled = false; btn.textContent = 'Не вдалося — спробуйте ще раз'; });
  }

  function style() {
    if (document.getElementById('scpw-css')) return;
    var s = document.createElement('style'); s.id = 'scpw-css'; s.textContent = CSS; document.head.appendChild(s);
  }
  function ready(fn) {
    var api = window.scSearchApi;
    if (!api || !api.items) return;
    api.load(function () { if (!D) D = parse(api.items()); fn(); });
  }
  function mount(el) {
    style();
    root = el; el.classList.add('scpw');
    el.addEventListener('click', onClick); el.addEventListener('change', onChange);
    el.innerHTML = '<div class="scpw__s">Завантажуємо товари…</div>';
    ready(render);
  }
  function close() {
    if (!modal) return;
    modal.remove(); modal = null; root = null;
    document.documentElement.style.overflow = '';
    if (/^#power$/.test(location.hash)) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} }
  }
  function open(from) {
    if (modal) return;
    style();
    modal = document.createElement('div'); modal.className = 'scpw-modal';
    modal.innerHTML = '<div class="scpw-modal__box" role="dialog" aria-modal="true" aria-label="Підбір резервного живлення"><button type="button" class="scpw-modal__x" aria-label="Закрити">×</button><div></div></div>';
    modal.addEventListener('click', function (e) { if (e.target === modal || (e.target.closest && e.target.closest('.scpw-modal__x'))) close(); });
    document.body.appendChild(modal);
    document.documentElement.style.overflow = 'hidden';
    mount(modal.querySelector('.scpw-modal__box > div'));
    ga('sc_power_open', { from: from || '' });
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

  window.scPower = {
    open: open, close: close,
    inline: function (el) { if (el.getAttribute('data-sc-power-on')) return; el.setAttribute('data-sc-power-on', '1'); el.classList.add('scpw-inline'); mount(el); ga('sc_power_open', { from: 'page' }); },
    // для перевірки з консолі / тестів: scPower.test({on:{boiler:1,fridge:1}, h:12}) → варіанти
    test: function (o, items) {
      if (items) D = parse(items); else if (!D) D = parse(window.scSearchApi.items());
      S = { on: {}, w: {}, h: 8, sel: {} };
      for (var k in o) S[k] = o[k];
      var r = solve();
      return { load: r.L, opts: r.opts.map(function (x) { return x.title + ': ' + x.rows.map(function (row) { return row.qty + ' × ' + row.x.it.n + ' — ' + row.x.p; }).join(' + ') + ' | ' + hrs(x.hours); }) };
    }
  };
})();
