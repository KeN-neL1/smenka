'use strict';
/* =========================================================
   Сменка — график смен, замены и подсчёт заработка (₴).
   Всё хранится на телефоне (localStorage), без сервера.
   ========================================================= */

const KEY = 'smenka.v1';
const VERSION = '3.2';
const TAX = 0.23; // НДФЛ 18% + военный сбор 5%

/* ---------- Типы дней ---------- */
const TYPES = {
  D: { name: 'Дневная',    title: 'Дневная смена', short: 'Д', work: true },
  N: { name: 'Ночная',     title: 'Ночная смена',  short: 'Н', work: true },
  S: { name: 'Сутки',      title: 'Смена на сутки', short: 'С', work: true },
  W: { name: 'Выходной',   title: 'Выходной',      short: 'В', work: false },
  V: { name: 'Отпуск',     title: 'Отпуск',        short: 'О', work: false },
  B: { name: 'Больничный', title: 'Больничный',    short: 'Б', work: false },
};
const WORK = ['D', 'N', 'S'];

const PRESETS = [
  { id: '2/2',   p: 'DDWW',     sub: 'два через два' },
  { id: '3/3',   p: 'DDDWWW',   sub: 'три через три' },
  { id: '4/4',   p: 'DDDDWWWW', sub: 'четыре через четыре' },
  { id: '1/1',   p: 'DW',       sub: 'через день' },
  { id: '1/3',   p: 'SWWW',     sub: 'сутки через трое' },
  { id: '1/2',   p: 'SWW',      sub: 'сутки через двое' },
  { id: '5/2',   p: 'DDDDDWW',  sub: 'пятидневка', monday: true },
  { id: 'Д/Н',   p: 'DNWW',     sub: 'день, ночь, отдых' },
  { id: '2Д/2Н', p: 'DDWWNNWW', sub: 'два дня, две ночи' },
  { id: 'Свой',  p: null,       sub: 'любой цикл', custom: true },
];

const MONTHS = ['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь'];
const MONTHS_GEN = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
const MONTHS_SHORT = ['янв','фев','мар','апр','май','июн','июл','авг','сен','окт','ноя','дек'];
const WD_SHORT = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
const WD_MINI = ['вс','пн','вт','ср','чт','пт','сб'];
const WD_FULL = ['воскресенье','понедельник','вторник','среда','четверг','пятница','суббота'];

/* ---------- Состояние ---------- */
function defaults() {
  return {
    v: 3,
    onboarded: false,
    theme: 'auto',
    name: '',
    avatar: { k: 'letter' },
    patternId: '2/2',
    pattern: 'DDWW'.split(''),
    start: keyOf(new Date()),
    types: {
      D: { start: '08:00', len: 12, rate: 1200 },
      N: { start: '20:00', len: 12, rate: 1400 },
      S: { start: '08:00', len: 24, rate: 2400 },
    },
    pay: { mode: 'shift', hourly: 100, nightPct: 20, tax: false },
    overrides: {},
    monthly: {},
    done: {},                                  // отработанные смены: { 'ГГГГ-ММ-ДД': true }
    admins: { list: [], days: 2, start: '' },  // администраторы сменяют друг друга блоками
    adminOv: {},                               // замена администратора на один день: { дата: id }
  };
}

let S = load();
function load() {
  const d = defaults();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!raw) return d;
    const rt = raw.types || {};
    const av = raw.avatar && raw.avatar.k === 'photo' && raw.avatar.img ? raw.avatar : { k: 'letter' };
    const pid = raw.patternId === 'custom' ? 'Свой' : raw.patternId;
    return {
      ...d, ...raw, avatar: av, patternId: pid || d.patternId,
      types: { D: { ...d.types.D, ...rt.D }, N: { ...d.types.N, ...rt.N }, S: { ...d.types.S, ...rt.S } },
      pay: { ...d.pay, ...(raw.pay || {}) },
      overrides: raw.overrides || {},
      monthly: raw.monthly || {},
      done: raw.done || {},
      admins: { ...d.admins, ...(raw.admins || {}) },
      adminOv: raw.adminOv || {},
    };
  } catch (e) { return d; }
}
let saveTimer = 0;
function save() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 120); }
function saveNow() {
  clearTimeout(saveTimer);
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Не хватает места для сохранения'); }
}
window.addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); else renderAll(); });

/* ---------- Даты ---------- */
function pad(n) { return String(n).padStart(2, '0'); }
function keyOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function parseKey(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }
function dayNum(d) { return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000); }
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function today() { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()); }
function ymKey(y, m) { return y + '-' + pad(m + 1); }
function mondayOf(d) { const x = new Date(d); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x; }
function niceDate(d) { return d.getDate() + ' ' + MONTHS_GEN[d.getMonth()]; }
function shortDate(d) { return d.getDate() + ' ' + MONTHS_SHORT[d.getMonth()]; }
function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }

/* ---------- Форматирование ---------- */
const nf = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 0 });
function num(v) { return nf.format(Math.round(v || 0)).replace(/\s/g, '\u202f'); }
function money(v) { return num(v) + '\u00a0₴'; }
function hrs(h) { h = Math.round(h * 10) / 10; return (Number.isInteger(h) ? h : String(h).replace('.', ',')) + '\u00a0ч'; }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function plural(n, a, b, c) { n = Math.abs(n) % 100; const n1 = n % 10; if (n > 10 && n < 20) return c; if (n1 > 1 && n1 < 5) return b; if (n1 === 1) return a; return c; }
function toMin(t) { const [h, m] = (t || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); }
function fromMin(m) { m = ((m % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); }

/* ---------- Логика графика ---------- */
function baseType(d) {
  const p = S.pattern;
  if (!p || !p.length || !S.start) return 'W';
  const n = dayNum(d) - dayNum(parseKey(S.start));
  if (n < 0) return 'W'; // до начала учёта смен нет
  return p[((n % p.length) + p.length) % p.length];
}

// Часы, попадающие в ночное время 22:00–06:00
function nightHours(start, hours) {
  const s = toMin(start), end = s + Math.round(hours * 60);
  let total = 0;
  for (let t = s; t < end; t += 15) {
    const m = t % 1440;
    if (m >= 1320 || m < 360) total += Math.min(15, end - t);
  }
  return total / 60;
}

// Смена считается отработанной только после отметки
function isDone(c) { return TYPES[c.t].work && !!S.done[c.key]; }
function canMark(c) { return TYPES[c.t].work && dayNum(c.d) <= dayNum(today()); }
function isOver(c) {
  const end = new Date(c.d);
  end.setMinutes(toMin(c.from) + Math.round(c.hours * 60));
  return end <= new Date();
}
// Закончившиеся, но не отмеченные смены за последние два месяца
function unmarked() {
  const list = [];
  for (let i = 0; i <= 62; i++) {
    const c = calc(addDays(today(), -i));
    if (TYPES[c.t].work && !isDone(c) && isOver(c)) list.push(c);
  }
  return list;
}

/* ---------- Администраторы ---------- */
function adminName(a) { return a.name.trim() || 'Админ ' + (S.admins.list.indexOf(a) + 1); }
function adminColor(a) { return `var(--a${S.admins.list.indexOf(a) + 1})`; }
function adminBase(d) {
  const { list, days, start } = S.admins;
  if (!list.length || !start) return null;
  const n = dayNum(d) - dayNum(parseKey(start));
  if (n < 0) return null;
  return list[Math.floor(n / Math.max(1, Math.round(days) || 1)) % list.length];
}
function adminOf(d) {
  const id = S.adminOv[keyOf(d)];
  return (id && S.admins.list.find(a => a.id === id)) || adminBase(d);
}

function calc(d) {
  const key = keyOf(d);
  const ov = S.overrides[key] || null;
  const base = baseType(d);
  const t = ov && ov.t ? ov.t : base;
  const r = { key, d, t, base, ov, hours: 0, night: 0, pay: 0, from: '', to: '' };
  if (TYPES[t].work) {
    const tp = S.types[t];
    const hours = ov && ov.hours > 0 ? Number(ov.hours) : Number(tp.len) || 0;
    r.hours = hours;
    r.night = nightHours(tp.start, hours);
    r.from = tp.start;
    r.to = fromMin(toMin(tp.start) + Math.round(hours * 60));
    if (S.pay.mode === 'hour') {
      const h = Number(S.pay.hourly) || 0;
      r.pay = hours * h + r.night * h * (Number(S.pay.nightPct) || 0) / 100;
    } else {
      const len = Number(tp.len) || hours || 1;
      r.pay = (Number(tp.rate) || 0) * (hours / len);
    }
  }
  if (ov && ov.extra) r.pay += Number(ov.extra) || 0;
  return r;
}

function monthSummary(y, m) {
  const days = new Date(y, m + 1, 0).getDate();
  const tNum = dayNum(today());
  const s = { gross: 0, sofar: 0, shifts: 0, hours: 0, night: 0, byType: { D: 0, N: 0, S: 0, V: 0, B: 0 }, changes: [], swaps: 0, bonus: 0, minus: 0, workPay: 0, done: 0, planned: 0, missed: 0 };
  const now = today();
  const isPast = new Date(y, m + 1, 1) <= now;
  for (let i = 1; i <= days; i++) {
    const d = new Date(y, m, i);
    const c = calc(d);
    const work = TYPES[c.t].work, done = isDone(c);
    if (c.ov) { s.changes.push(c); if (c.ov.who) s.swaps++; }
    if (work) {
      s.planned++;
      if (done) s.done++;
      else if (isOver(c)) s.missed++;
      if (isPast && !done) continue; // в прошедших месяцах — только отмеченные смены
    }
    s.gross += c.pay;
    if (work ? done : dayNum(d) <= tNum) s.sofar += c.pay;
    if (work) { s.shifts++; s.hours += c.hours; s.night += c.night; s.workPay += c.pay; }
    if (s.byType[c.t] != null) s.byType[c.t]++;
  }
  const mm = S.monthly[ymKey(y, m)] || {};
  s.bonus = Number(mm.bonus) || 0;
  s.minus = Number(mm.minus) || 0;
  s.gross += s.bonus - s.minus;
  if (new Date(y, m, 1) <= now) s.sofar += s.bonus - s.minus;
  s.net = S.pay.tax ? s.gross * (1 - TAX) : s.gross;
  return s;
}

function upcoming(from, count) {
  const list = [];
  for (let i = 0; i <= 400 && list.length < count; i++) {
    const c = calc(addDays(from, i));
    if (TYPES[c.t].work) list.push({ c, inDays: i });
  }
  return list;
}

// Идёт ли смена прямо сейчас (с учётом ночной, начавшейся вчера)
function liveShift() {
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  const t = calc(today());
  if (TYPES[t.t].work) {
    const s = toMin(t.from), e = s + t.hours * 60;
    if (mins >= s && mins < e) return { c: t, done: (mins - s) / (e - s), left: e - mins };
  }
  const y = calc(addDays(today(), -1));
  if (TYPES[y.t].work) {
    const s = toMin(y.from), e = s + y.hours * 60 - 1440;
    if (mins < e) return { c: y, done: (mins + 1440 - s) / (y.hours * 60), left: e - mins };
  }
  return null;
}

/* ---------- Иллюстрации (линейные) ---------- */
function pig(cls = '') {
  return `<svg class="${cls}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M18.5 23 15 11.8c-.3-1 .6-1.8 1.5-1.3L27 16" fill="var(--pig-fill)"/>
    <path d="M45.5 23 49 11.8c.3-1-.6-1.8-1.5-1.3L37 16" fill="var(--pig-fill)"/>
    <circle cx="32" cy="35" r="19" fill="var(--pig-fill)"/>
    <ellipse cx="21" cy="40" rx="2.8" ry="1.6" fill="currentColor" stroke="none" opacity=".18"/>
    <ellipse cx="43" cy="40" rx="2.8" ry="1.6" fill="currentColor" stroke="none" opacity=".18"/>
    <circle cx="25.5" cy="31.5" r="1.7" fill="currentColor" stroke="none"/><circle cx="38.5" cy="31.5" r="1.7" fill="currentColor" stroke="none"/>
    <ellipse cx="32" cy="40.5" rx="7.5" ry="5.4" fill="var(--pig-snout)"/>
    <ellipse cx="29.4" cy="40.5" rx="1" ry="1.5" fill="currentColor" stroke="none"/><ellipse cx="34.6" cy="40.5" rx="1" ry="1.5" fill="currentColor" stroke="none"/>
  </svg>`;
}
function piggyBank(cls = '') {
  return `<svg class="${cls}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="31" cy="11" r="5.5" fill="var(--pig-snout)"/>
    <path d="M18 27.5 15.5 19c-.2-.9.7-1.6 1.5-1.1L25 23" fill="var(--pig-fill)"/>
    <path d="M19 47v6.5M39 47v6.5"/>
    <ellipse cx="30" cy="37" rx="20" ry="14.5" fill="var(--pig-fill)"/>
    <path d="M26 24h9"/>
    <rect x="46" y="32" width="9" height="11" rx="4.5" fill="var(--pig-snout)"/>
    <circle cx="40" cy="32" r="1.6" fill="currentColor" stroke="none"/>
    <path d="M10.5 35.5c-3 .3-4.5-2.3-2.8-4"/>
  </svg>`;
}

/* ---------- Иконки ---------- */
const IC = {
  left: '<svg viewBox="0 0 24 24"><path d="M14.5 6 8.5 12l6 6"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="m9.5 6 6 6-6 6"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5.5 12.5 4.2 4.2L18.5 8"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 7 12"><path d="M1 1l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="4"/><path d="M3.5 10h17M8.5 3v4M15.5 3v4"/></svg>',
};

function avatarHTML(cls = '') {
  const a = S.avatar;
  let inner;
  if (a.k === 'photo' && a.img) inner = `<img src="${a.img}" alt="">`;
  else if (curTheme() === 'anyuta') inner = pig();
  else inner = esc((S.name || '').trim().slice(0, 1).toUpperCase()) || '<svg viewBox="0 0 24 24" style="width:55%;height:55%" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/></svg>';
  return `<span class="avatar ${cls}">${inner}</span>`;
}

/* ---------- UI-состояние ---------- */
let view = { y: today().getFullYear(), m: today().getMonth() };
let slideDir = '';
let tab = 'cal';
let openKey = null;
let wizStep = 0;

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'Доброй ночи';
  if (h < 12) return 'Доброе утро';
  if (h < 18) return 'Добрый день';
  return 'Добрый вечер';
}
function adminTag(d) {
  const a = adminOf(d);
  return a ? ` · <em class="adm" style="color:${adminColor(a)}">${esc(adminName(a))}</em>` : '';
}
function dayLabel(inDays, d) {
  if (inDays === 0) return 'сегодня';
  if (inDays === 1) return 'завтра';
  return WD_MINI[d.getDay()] + ', ' + shortDate(d);
}

/* ---------- Экран «График» ---------- */
function renderCal() {
  const el = document.getElementById('view-cal');
  const t = today();
  const tc = calc(t);
  const live = liveShift();
  const next = upcoming(t, 6);
  const missed = unmarked();
  const nx = next.find(x => x.inDays > 0);
  const ms = monthSummary(t.getFullYear(), t.getMonth());

  // Главная карточка
  let k, title, meta, prog = '';
  if (live) {
    const h = Math.floor(live.left / 60), m = live.left % 60;
    k = `<i class="live"></i>Сейчас на смене`;
    title = TYPES[live.c.t].title;
    meta = `Осталось <b>${h ? h + ' ч ' : ''}${m} мин</b> · ${money(live.c.pay)}`;
    prog = `<div class="prog"><i style="width:${Math.round(live.done * 100)}%"></i></div>
      <div class="prog-cap"><span>${live.c.from}</span><span>${live.c.to}</span></div>`;
  } else {
    k = `Сегодня · ${WD_MINI[t.getDay()]}, ${niceDate(t)}`;
    title = TYPES[tc.t].title;
    if (TYPES[tc.t].work) meta = `<b>${tc.from} – ${tc.to}</b> · ${hrs(tc.hours)} · ${money(tc.pay)}`;
    else if (nx) meta = `Следующая смена — <b>${dayLabel(nx.inDays, nx.c.d)}</b> в\u00a0${nx.c.from}`;
    else meta = 'Смен пока не запланировано';
  }

  const heroAdmin = adminOf(live ? live.c.d : t);

  // Смены, которые закончились, но ещё не отмечены
  const todo = missed.length ? `
    <div class="sec"><h2>Отметь отработанные</h2>${missed.length > 1 ? `<button data-act="markAll">Отметить все · ${missed.length}</button>` : ''}</div>
    <div class="card rows">${missed.slice(0, 3).map(c => `
      <div class="r t-${c.t}">
        <button class="r-main" data-act="openDay" data-key="${c.key}">
          <div class="date"><b>${c.d.getDate()}</b><span>${WD_MINI[c.d.getDay()]}</span></div>
          <i class="sw"></i>
          <div class="body"><b>${TYPES[c.t].title}</b><span>${money(c.pay)}</span></div>
        </button>
        <button class="mark-btn" data-act="mark" data-key="${c.key}" aria-label="Отметить отработанной: ${niceDate(c.d)}">${IC.check}</button>
      </div>`).join('')}${missed.length > 3 ? `<div class="more">и ещё ${missed.length - 3}</div>` : ''}</div>` : '';

  // Ближайшие смены
  const rows = next.filter(x => !isDone(x.c) && !isOver(x.c)).slice(0, 4).map(({ c, inDays }) => `
    <button class="r t-${c.t}" data-act="openDay" data-key="${c.key}">
      <div class="date"><b>${c.d.getDate()}</b><span>${inDays === 0 ? 'сегодня' : inDays === 1 ? 'завтра' : WD_MINI[c.d.getDay()]}</span></div>
      <i class="sw"></i>
      <div class="body"><b>${TYPES[c.t].title}</b><span>${c.from} – ${c.to}${adminTag(c.d)}${c.ov && c.ov.who ? ' · замена: ' + esc(c.ov.who) : ''}</span></div>
      <div class="amt">${money(c.pay)}</div>
    </button>`).join('');

  // Месяц
  const y = view.y, m = view.m;
  const first = new Date(y, m, 1);
  const startGrid = addDays(first, -((first.getDay() + 6) % 7));
  const tNum = dayNum(t);
  let cells = '';
  for (let i = 0; i < 42; i++) {
    const d = addDays(startGrid, i);
    if (i >= 35 && d.getMonth() !== m) break;
    const c = calc(d);
    const cls = ['day', 't-' + c.t, d.getMonth() !== m ? 'out' : '', dayNum(d) === tNum ? 'today' : '', isDone(c) ? 'done' : ''].join(' ');
    const adm = adminOf(d);
    const mk = c.ov ? `<i class="mk ${c.ov.who ? 'swap' : ''}"></i>` : '';
    cells += `<button class="${cls}" data-act="openDay" data-key="${c.key}" aria-label="${niceDate(d)}, ${TYPES[c.t].name}${isDone(c) ? ', отработано' : ''}${adm ? ', админ ' + esc(adminName(adm)) : ''}"><span class="n">${d.getDate()}</span><i class="snout"></i>${mk}${S.admins.list.length ? `<span class="ad" style="${adm ? 'color:' + adminColor(adm) : ''}">${adm ? esc(adminName(adm)[0].toUpperCase()) : ''}</span>` : ''}</button>`;
  }
  const vs = monthSummary(y, m);
  const isCur = y === t.getFullYear() && m === t.getMonth();
  const used = new Set();
  for (let i = 1; i <= new Date(y, m + 1, 0).getDate(); i++) used.add(calc(new Date(y, m, i)).t);
  const hasWork = WORK.some(x => used.has(x));
  const legend = (hasWork ? '<span><i class="lg-plan"></i>План</span><span><i class="lg-done"></i>Отработано</span>' : '') + ['D', 'N', 'S', 'V', 'B'].filter(x => used.has(x) && (x === 'V' || x === 'B' || WORK.filter(w => used.has(w)).length > 1))
    .map(x => `<span><i style="background:var(--${x.toLowerCase()})"></i>${TYPES[x].name}</span>`).join('')
    + (vs.swaps ? '<span><i style="background:var(--swap)"></i>Замена</span>' : '')
    + (vs.changes.length > vs.swaps ? '<span><i style="background:var(--text-3)"></i>Изменено</span>' : '')
    + S.admins.list.map(a => `<span><b style="color:${adminColor(a)}">${esc(adminName(a)[0].toUpperCase())}</b>${esc(adminName(a))}</span>`).join('');
  const daysIn = new Date(y, m + 1, 0).getDate();

  el.innerHTML = `
    <div class="top">
      <div><div class="eyebrow">${greeting()}</div><h1>${S.name ? esc(S.name) : 'Сменка'}</h1></div>
      <button data-act="goProfile" aria-label="Профиль">${avatarHTML()}</button>
    </div>

    <div class="hero">
      ${pig('pig pig-only pig-float')}
      <div class="k">${k}</div>
      <div class="title">${title}</div>
      <div class="meta">${meta}</div>
      ${heroAdmin ? `<div class="meta">Администратор — <b>${esc(adminName(heroAdmin))}</b></div>` : ''}
      ${prog}
      <div class="split">
        <div><b>${money(ms.gross)}</b><span>прогноз на ${MONTHS[t.getMonth()]}</span></div>
        <div><b>${money(ms.sofar)}</b><span>уже заработано</span></div>
      </div>
    </div>

    ${todo}

    <div class="sec"><h2>Ближайшие смены</h2><span>${next.length ? '' : 'нет'}</span></div>
    <div class="card rows">${rows || '<div class="empty">В графике нет рабочих дней</div>'}</div>

    <div class="sec"><h2>${cap(MONTHS[m])}${y !== t.getFullYear() ? ' ' + y : ''}</h2>${isCur ? '' : '<button data-act="todayM">К сегодня</button>'}</div>
    <div class="card cal" id="calCard">
      <div class="cal-head" style="padding-bottom:10px">
        <div class="eyebrow">${vs.shifts} ${plural(vs.shifts, 'смена', 'смены', 'смен')} · ${money(vs.gross)}</div>
        <div class="nav">
          <button class="icon-btn" data-act="prevM" aria-label="Предыдущий месяц">${IC.left}</button>
          <button class="icon-btn" data-act="nextM" aria-label="Следующий месяц">${IC.right}</button>
        </div>
      </div>
      <div class="wd">${WD_SHORT.map(w => `<span>${w}</span>`).join('')}</div>
      <div class="grid ${slideDir}">${cells}</div>
      ${legend ? `<div class="legend">${legend}</div>` : ''}
    </div>

    <div class="card stats">
      <div><b>${vs.done} из ${vs.planned}</b><span>отработано</span></div>
      <div><b>${hrs(vs.hours)}</b><span>работы</span></div>
      <div><b>${daysIn - vs.planned}</b><span>${plural(daysIn - vs.planned, 'день', 'дня', 'дней')} отдыха</span></div>
    </div>`;
  slideDir = '';
  bindSwipe(document.getElementById('calCard'));
}

function bindSwipe(node) {
  let x0 = null, y0 = null;
  node.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  node.addEventListener('touchend', e => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) shiftMonth(dx < 0 ? 1 : -1);
  }, { passive: true });
}
function shiftMonth(n) {
  const d = new Date(view.y, view.m + n, 1);
  view = { y: d.getFullYear(), m: d.getMonth() };
  slideDir = n > 0 ? 'slide-l' : 'slide-r';
  renderTab();
}

/* ---------- Экран «Деньги» ---------- */
function renderMoney() {
  const el = document.getElementById('view-money');
  const { y, m } = view;
  const s = monthSummary(y, m);
  const t = today();
  const isCur = y === t.getFullYear() && m === t.getMonth();
  const isFuture = new Date(y, m, 1) > t;
  const pct = s.gross > 0 ? Math.max(0, Math.min(100, s.sofar / s.gross * 100)) : 0;
  const mm = S.monthly[ymKey(y, m)] || {};

  const year = [];
  let maxV = 1;
  for (let i = 0; i < 12; i++) { const v = monthSummary(y, i).gross; year.push(v); maxV = Math.max(maxV, v); }
  const yearTotal = year.reduce((a, b) => a + b, 0);

  const changes = s.changes.map(c => {
    const o = c.ov;
    const bits = [];
    if (o.t && o.t !== c.base) bits.push('вместо: ' + TYPES[c.base].name.toLowerCase());
    if (o.who) bits.push('замена · ' + esc(o.who));
    if (o.pair && S.overrides[o.pair]) bits.push('⇄ ' + shortDate(parseKey(o.pair)));
    if (o.hours) bits.push(hrs(o.hours));
    if (o.extra) bits.push((o.extra > 0 ? '+' : '') + money(o.extra));
    if (o.note) bits.push(esc(o.note));
    return `<button class="r t-${c.t}" data-act="openDay" data-key="${c.key}">
      <div class="date"><b>${c.d.getDate()}</b><span>${WD_MINI[c.d.getDay()]}</span></div>
      <i class="sw"></i>
      <div class="body"><b>${TYPES[c.t].title}</b><span>${bits.join(' · ') || 'изменено'}</span></div>
      <div class="amt">${c.pay ? money(c.pay) : ''}</div></button>`;
  }).join('');

  const label = isFuture ? `Ожидается за ${MONTHS[m]}` : isCur ? `Прогноз на ${MONTHS[m]}` : `Заработано за ${MONTHS[m]}`;
  const avg = s.shifts ? s.workPay / s.shifts : 0;
  const daysIn = new Date(y, m + 1, 0).getDate();

  el.innerHTML = `
    <div class="top">
      <div><div class="eyebrow">Заработок</div><h1>Деньги</h1></div>
      <div class="month-switch">
        <button class="icon-btn" data-act="prevM" aria-label="Предыдущий месяц">${IC.left}</button>
        <span>${cap(MONTHS_SHORT[m])} ${y}</span>
        <button class="icon-btn" data-act="nextM" aria-label="Следующий месяц">${IC.right}</button>
      </div>
    </div>

    <div class="card pad" style="position:relative;padding:22px 20px 20px">
      ${piggyBank('money-pig pig-only pig-float')}
      <div class="total-k">${label}</div>
      <div class="total">${num(s.gross)}<small>₴</small></div>
      <div class="total-sub">${S.pay.tax ? `На руки после налогов ≈ <b>${money(s.net)}</b>` : `${s.shifts} ${plural(s.shifts, 'смена', 'смены', 'смен')} · ${hrs(s.hours)}`}</div>
      ${s.missed ? `<div class="total-sub">Не отмечено: <b>${s.missed} ${plural(s.missed, 'смена', 'смены', 'смен')}</b></div>` : ''}
      ${isCur ? `<div class="meter"><i style="width:${pct}%"></i></div>
        <div class="meter-cap"><span>Заработано ${money(s.sofar)}</span><span>${Math.round(pct)}%</span></div>` : ''}
    </div>

    <div class="grid2">
      <div class="card stat"><div class="k"><i style="background:var(--d)"></i>Смены</div><div class="v">${s.done} из ${s.planned}</div><div class="s">${[s.byType.D && s.byType.D + ' дн.', s.byType.N && s.byType.N + ' ночн.', s.byType.S && s.byType.S + ' сут.'].filter(Boolean).join(' · ') || (s.planned ? 'не отмечены' : 'нет смен')}</div></div>
      <div class="card stat"><div class="k"><i style="background:var(--n)"></i>Часы</div><div class="v">${hrs(s.hours)}</div><div class="s">ночных ${hrs(s.night)}</div></div>
      <div class="card stat"><div class="k"><i style="background:var(--v)"></i>За смену</div><div class="v">${s.shifts ? money(avg) : '—'}</div><div class="s">${s.hours ? money(s.workPay / s.hours) + ' в час' : '&nbsp;'}</div></div>
      <div class="card stat"><div class="k"><i style="background:var(--swap)"></i>Замены</div><div class="v">${s.swaps}</div><div class="s">отдых: ${daysIn - s.planned} ${plural(daysIn - s.planned, 'день', 'дня', 'дней')}</div></div>
    </div>

    <div class="sec"><h2>Премии и вычеты</h2></div>
    <div class="group">
      <div class="row-f"><label for="mb">Премия</label><input id="mb" type="number" inputmode="decimal" placeholder="0" value="${mm.bonus || ''}" data-mbind="bonus"><span class="suffix">₴</span></div>
      <div class="row-f"><label for="mm">Вычеты и штрафы</label><input id="mm" type="number" inputmode="decimal" placeholder="0" value="${mm.minus || ''}" data-mbind="minus"><span class="suffix">₴</span></div>
    </div>

    <div class="sec"><h2>Изменения</h2><span>${s.changes.length || ''}</span></div>
    <div class="card rows">${changes || `<div class="empty">${curTheme() === 'anyuta' ? pig('ill pig-ill') : `<div class="ill">${IC.cal}</div>`}Всё по графику. Замены, отпуск<br>и другие отметки появятся здесь.</div>`}</div>

    <div class="sec"><h2>${y} год</h2><span>${money(yearTotal)}</span></div>
    <div class="card chart">
      <div class="bars">${year.map((v, i) => `<div class="bar-c ${i === m ? 'cur' : ''}" data-act="goMonth" data-m="${i}"><div style="height:${Math.max(3, v / maxV * 100)}%"></div><span>${MONTHS_SHORT[i][0].toUpperCase()}</span></div>`).join('')}</div>
    </div>
    <p class="note">«Заработано» — это смены с отметкой «Отработано». Прогноз считается по графику и ставкам из профиля.</p>`;
}

/* ---------- Экран «Профиль» ---------- */
function themePicker() {
  const opts = [
    { v: 'auto', n: 'Авто', bg: 'linear-gradient(135deg,#f6f6f3 50%,#0a0a0b 50%)' },
    { v: 'light', n: 'Светлая', bg: '#f6f6f3' },
    { v: 'dark', n: 'Тёмная', bg: '#0a0a0b' },
    { v: 'anyuta', n: 'Анюта', bg: '#f8e1e7', pig: true },
  ];
  return `<div class="themes">${opts.map(o => `
    <button class="theme-opt ${S.theme === o.v ? 'on' : ''}" data-act="theme" data-v="${o.v}">
      <span class="sw" style="background:${o.bg}">${o.pig ? `<span style="color:#d24f74;--pig-fill:#fde6ec;--pig-snout:#f6bccb">${pig()}</span>` : ''}</span>
      <span>${o.n}</span>
    </button>`).join('')}</div>`;
}

function patternPicker() {
  const preset = PRESETS.find(p => p.id === S.patternId) || PRESETS[0];
  const custom = !!preset.custom;
  const chips = PRESETS.map(p => `<button class="chip ${p.custom ? 'full' : ''} ${S.patternId === p.id ? 'on' : ''}" data-act="preset" data-v="${p.id}"><b>${p.id}</b><small>${p.sub}</small></button>`).join('');
  const prev = S.pattern.map((t, i) => `<div class="pp t-${t} ${custom ? 'edit' : ''}" ${custom ? `data-act="ppCycle" data-i="${i}"` : ''}>${TYPES[t].short}</div>`).join('')
    + (custom ? '<button class="pp add" data-act="ppAdd" aria-label="Добавить день">+</button>' : '');
  return `
    <div class="chips">${chips}</div>
    <div class="card pattern" style="margin-top:10px">
      <div class="h"><span>Цикл</span><span>${S.pattern.length} ${plural(S.pattern.length, 'день', 'дня', 'дней')}</span></div>
      <div class="pattern-preview">${prev}</div>
      ${custom ? `<p class="note" style="margin:12px 0 0">Нажимай на кружок, чтобы сменить тип дня: Д → Н → С → В.</p>
        <div class="tools"><button data-act="ppDel">Убрать последний</button><button data-act="ppClear">Очистить</button></div>` : ''}
    </div>
    <div class="group" style="margin-top:10px">
      <div class="row-f"><label for="st">Начало учёта<span class="hint">первый день цикла («${TYPES[S.pattern[0]].short}»); раньше смены не считаются</span></label><input id="st" type="date" value="${S.start}" data-bind="start"></div>
    </div>`;
}

function adminEditor() {
  const { list, days, start } = S.admins;
  const ord = ['Первый', 'Второй', 'Третий', 'Четвёртый'];
  return `
    <div class="group">
      ${list.map((a, i) => `<div class="row-f"><label for="ad${a.id}">${ord[i]}</label><input id="ad${a.id}" class="wide" type="text" placeholder="Имя" maxlength="20" value="${esc(a.name)}" data-abind="${a.id}"><button class="icon-btn" data-act="adminDel" data-id="${a.id}" aria-label="Удалить: ${esc(adminName(a))}">${IC.close}</button></div>`).join('')}
      ${list.length < 4 ? '<button class="row-f add-row" data-act="adminAdd">Добавить администратора</button>' : ''}
      ${list.length ? `
      <div class="row-f"><label for="adn">Дней подряд<span class="hint">сколько работает каждый, потом меняются</span></label><input id="adn" type="number" inputmode="numeric" min="1" value="${days}" data-bind="admins.days" data-num></div>
      <div class="row-f"><label for="ads">Начало<span class="hint">первый рабочий день: ${esc(adminName(list[0]))}</span></label><input id="ads" type="date" value="${start}" data-bind="admins.start"></div>` : ''}
    </div>
    <p class="note">${list.length ? 'Если администраторы поменялись, нажми на день в календаре и выбери другого: изменится только эта дата.' : 'Впиши имена, и в календаре будет видно, какая смена с каким администратором.'}</p>`;
}

function payEditor() {
  const hour = S.pay.mode === 'hour';
  const used = WORK.filter(t => S.pattern.includes(t));
  if (!used.length) used.push('D');
  return `
    <div class="seg">
      <button class="${!hour ? 'on' : ''}" data-act="payMode" data-v="shift">За смену</button>
      <button class="${hour ? 'on' : ''}" data-act="payMode" data-v="hour">Почасовая</button>
    </div>
    ${hour ? `<div class="group" style="margin-top:10px">
      <div class="row-f"><label for="ph">Ставка в час</label><input id="ph" type="number" inputmode="decimal" value="${S.pay.hourly}" data-bind="pay.hourly" data-num><span class="suffix">₴</span></div>
      <div class="row-f"><label for="pn">Ночная надбавка<span class="hint">за часы с 22:00 до 06:00</span></label><input id="pn" type="number" inputmode="decimal" value="${S.pay.nightPct}" data-bind="pay.nightPct" data-num><span class="suffix">%</span></div>
    </div>` : ''}
    ${used.map(t => `
      <div class="cap">${TYPES[t].title}</div>
      <div class="group">
        <div class="row-f"><label for="ts${t}">Начало</label><input id="ts${t}" type="time" value="${S.types[t].start}" data-bind="types.${t}.start"></div>
        <div class="row-f"><label for="tl${t}">Длительность</label><input id="tl${t}" type="number" inputmode="decimal" value="${S.types[t].len}" data-bind="types.${t}.len" data-num><span class="suffix">ч</span></div>
        ${hour ? '' : `<div class="row-f"><label for="tr${t}">Оплата за смену</label><input id="tr${t}" type="number" inputmode="decimal" value="${S.types[t].rate}" data-bind="types.${t}.rate" data-num><span class="suffix">₴</span></div>`}
      </div>`).join('')}`;
}

function renderSettings() {
  const el = document.getElementById('view-settings');
  const hasPhoto = S.avatar.k === 'photo';
  el.innerHTML = `
    <div class="top"><div><div class="eyebrow">Сменка ${VERSION}</div><h1>Профиль</h1></div></div>

    <div class="group">
      <div class="profile">
        ${avatarHTML()}
        <div class="info">
          <input type="text" value="${esc(S.name)}" placeholder="Твоё имя" data-bind="name" maxlength="24" aria-label="Имя">
          <div class="acts">
            <label>${hasPhoto ? 'Сменить фото' : 'Добавить фото'}<input type="file" accept="image/*" data-act="photo" hidden></label>
            ${hasPhoto ? '<button data-act="noPhoto">Убрать</button>' : ''}
          </div>
        </div>
      </div>
    </div>

    <div class="sec"><h2>Оформление</h2></div>
    ${themePicker()}

    <div class="sec"><h2>График</h2></div>
    ${patternPicker()}

    <div class="sec"><h2>Администраторы</h2></div>
    ${adminEditor()}

    <div class="sec"><h2>Оплата</h2></div>
    ${payEditor()}
    <div class="group" style="margin-top:10px">
      <div class="row-f"><span class="lbl">Показывать «на руки»<span class="hint">за вычетом НДФЛ 18% и военного сбора 5%</span></span>
        <label class="switch"><input type="checkbox" ${S.pay.tax ? 'checked' : ''} data-bind="pay.tax" data-bool><span></span></label></div>
    </div>

    <div class="sec"><h2>Данные</h2></div>
    <div class="group">
      <button class="row-f" data-act="export"><span class="lbl">Сохранить копию<span class="hint">в «Файлы» или себе в мессенджер</span></span>${IC.chev}</button>
      <label class="row-f" style="cursor:pointer"><span class="lbl">Восстановить из копии</span>${IC.chev}<input type="file" accept="application/json,.json" data-act="import" hidden></label>
    </div>
    <p class="note">Данные хранятся только на этом телефоне. Если удалить приложение или очистить данные Safari, записи пропадут, поэтому иногда сохраняй копию.</p>

    <div class="sec"><h2>Установка</h2></div>
    <div class="group"><div class="row-f"><span class="lbl">На экран «Домой»<span class="hint">Safari → «Поделиться» → «На экран „Домой“». После этого Сменка работает без интернета.</span></span></div></div>

    <div style="margin-top:24px"><button class="btn danger" data-act="reset">Сбросить все данные</button></div>`;
}

/* ---------- Лист дня ---------- */
function openDay(key) {
  openKey = key;
  renderSheet();
  const w = document.getElementById('sheetWrap');
  w.classList.add('open');
  w.setAttribute('aria-hidden', 'false');
}
function closeSheet() {
  const w = document.getElementById('sheetWrap');
  w.classList.remove('open');
  w.setAttribute('aria-hidden', 'true');
  openKey = null;
  renderTab(true);
}
function renderSheet() {
  if (!openKey) return;
  const d = parseKey(openKey);
  const c = calc(d);
  const o = c.ov || {};
  const baseWork = TYPES[c.base].work;
  const nowWork = TYPES[c.t].work;
  const types = ['D', 'N', 'S', 'W', 'V', 'B'].map(t => `
    <button class="type-btn t-${t} ${c.t === t ? 'on' : ''}" data-act="setType" data-t="${t}"><i></i>${TYPES[t].name}${c.base === t ? '<em>график</em>' : ''}</button>`).join('');

  let swap = '';
  if (baseWork && c.t === 'W') {
    swap = `
      <div class="cap">Замена</div>
      <div class="group">
        <div class="row-f"><label for="sw">С кем поменялись</label><input id="sw" class="wide" type="text" placeholder="Имя" value="${esc(o.who || '')}" data-dbind="who"></div>
        <div class="row-f"><label for="sp">Отрабатываю<span class="hint">день, когда выйдешь вместо коллеги</span></label><input id="sp" type="date" value="${o.pair || ''}" data-dbind="pair"></div>
      </div>`;
  } else if (!baseWork && nowWork) {
    swap = `
      <div class="cap">Замена</div>
      <div class="group">
        <div class="row-f"><label for="sw">За кого выхожу<span class="hint">необязательно</span></label><input id="sw" class="wide" type="text" placeholder="Имя" value="${esc(o.who || '')}" data-dbind="who"></div>
      </div>`;
  }
  const pairInfo = o.pair && S.overrides[o.pair] && !(baseWork && c.t === 'W')
    ? `<p class="note">Связано с ${niceDate(parseKey(o.pair))}${o.who ? ' · ' + esc(o.who) : ''}</p>` : '';

  const adm = adminOf(d), admBase = adminBase(d);
  const admins = S.admins.list.length ? `
    <div class="cap">Администратор</div>
    <div class="types two">${S.admins.list.map(a => `<button class="type-btn ${adm === a ? 'on' : ''}" data-act="setAdmin" data-id="${a.id}"><i style="background:${adminColor(a)};box-shadow:none"></i><span class="el">${esc(adminName(a))}</span>${admBase === a ? '<em>график</em>' : ''}</button>`).join('')}</div>` : '';

  document.getElementById('sheet').innerHTML = `
    <div class="grabber"></div>
    <div class="sheet-head">
      <div><div class="eyebrow">${WD_FULL[d.getDay()]}</div><h3>${niceDate(d)}</h3>
      <div class="sub">По графику — ${TYPES[c.base].name.toLowerCase()}${c.ov ? ' · изменено' : ''}</div></div>
      <button class="close-x" data-act="closeSheet" aria-label="Закрыть">${IC.close}</button>
    </div>
    ${canMark(c) ? `<div class="group" style="margin-bottom:16px"><div class="row-f"><span class="lbl">Смена отработана<span class="hint">${isDone(c) ? 'учтена в заработке' : 'отметь, чтобы учесть в заработке'}</span></span>
      <label class="switch"><input type="checkbox" aria-label="Смена отработана" ${isDone(c) ? 'checked' : ''} data-done><span></span></label></div></div>` : ''}
    <div class="types">${types}</div>
    ${swap}
    ${pairInfo}
    ${admins}
    <div class="cap">Детали</div>
    <div class="group">
      ${nowWork ? `<div class="row-f"><label for="dh">Часы<span class="hint">обычно ${hrs(S.types[c.t].len)}</span></label><input id="dh" type="number" inputmode="decimal" placeholder="${S.types[c.t].len}" value="${o.hours || ''}" data-dbind="hours"><span class="suffix">ч</span></div>` : ''}
      <div class="row-f"><label for="de">Доплата или вычет<span class="hint">со знаком минус — штраф</span></label><input id="de" type="number" inputmode="decimal" placeholder="0" value="${o.extra || ''}" data-dbind="extra"><span class="suffix">₴</span></div>
    </div>
    <div class="note-box"><textarea rows="2" placeholder="Заметка" data-dbind="note">${esc(o.note || '')}</textarea></div>
    <div class="card day-sum">${daySumInner(c)}</div>
    <div style="margin-top:16px" class="btn-row">
      ${c.ov ? '<button class="btn ghost" data-act="resetDay">Как в графике</button>' : ''}
      <button class="btn" data-act="closeSheet">Готово</button>
    </div>`;
}
function daySumInner(c) {
  return `<span>${TYPES[c.t].work ? `${c.from} – ${c.to} · ${hrs(c.hours)}` : 'Заработок за день'}</span><b>${money(c.pay)}</b>`;
}

function ovGet(key) { return S.overrides[key] || (S.overrides[key] = {}); }
function ovClean(key) {
  const o = S.overrides[key];
  if (!o) return;
  for (const k of Object.keys(o)) if (o[k] === '' || o[k] == null || o[k] === 0) delete o[k];
  if (o.t && o.t === baseType(parseKey(key))) delete o.t;
  if (!Object.keys(o).length) delete S.overrides[key];
}
function unlinkPair(key) {
  const o = S.overrides[key];
  if (!o || !o.pair) return;
  const p = S.overrides[o.pair];
  if (p && p.pair === key) { delete p.pair; delete p.who; delete p.t; ovClean(o.pair); }
  delete o.pair;
}

function setDayType(t) {
  const key = openKey;
  const o = ovGet(key);
  const base = baseType(parseKey(key));
  if (TYPES[base].work && o.t === 'W' && t !== 'W') unlinkPair(key);
  o.t = t;
  if (!TYPES[t].work) { delete o.hours; delete S.done[key]; }
  ovClean(key);
  save();
  renderSheet();
}

function setDayField(field, val) {
  const key = openKey;
  const o = ovGet(key);
  if (field === 'pair') {
    unlinkPair(key);
    if (val && val !== key) {
      const base = baseType(parseKey(key));
      const p = S.overrides[val] || (S.overrides[val] = {});
      const pBase = baseType(parseKey(val));
      p.t = TYPES[pBase].work ? pBase : (TYPES[base].work ? base : 'D');
      p.pair = key;
      if (o.who) p.who = o.who;
      o.pair = val;
      ovClean(val);
      toast(`Выход ${niceDate(parseKey(val))} добавлен в график`);
    }
  } else if (field === 'who') {
    o.who = val.trim();
    if (o.pair && S.overrides[o.pair]) S.overrides[o.pair].who = o.who;
  } else if (field === 'hours' || field === 'extra') {
    o[field] = val === '' ? 0 : Number(String(val).replace(',', '.')) || 0;
  } else {
    o[field] = val;
  }
  ovClean(key);
  save();
}

/* ---------- Первый запуск ---------- */
function renderWizard() {
  const w = document.getElementById('wizard');
  if (S.onboarded) { w.hidden = true; return; }
  w.hidden = false;
  const steps = `<div class="wiz-steps">${[0, 1, 2].map(i => `<i class="${i <= wizStep ? 'on' : ''}"></i>`).join('')}</div>`;
  let body = '';
  if (wizStep === 0) {
    body = `
      <div class="wiz-logo no-pig"><img src="icons/icon-512.png" alt=""></div>
      ${pig('wiz-pig pig-only pig-float')}
      <h1 class="wiz-title">Твой график —<br>всегда под рукой</h1>
      <p class="wiz-sub">Сменка покажет рабочие дни, учтёт замены с коллегами и посчитает заработок за месяц.</p>
      <div class="group"><div class="row-f"><label for="wn">Как тебя зовут?</label><input id="wn" class="wide" type="text" value="${esc(S.name)}" placeholder="Имя" data-bind="name" maxlength="24"></div></div>
      <div class="cap">Оформление</div>
      ${themePicker()}
      <div class="wiz-foot"><button class="btn" data-act="wizNext">Продолжить</button></div>`;
  } else if (wizStep === 1) {
    body = `
      <h1 class="wiz-title">Как ты работаешь?</h1>
      <p class="wiz-sub">Выбери график и дату, с которой начинается цикл. Замены и отпуск можно будет отметить в календаре.</p>
      ${patternPicker()}
      <div class="wiz-foot"><button class="btn ghost" data-act="wizBack">Назад</button><button class="btn" data-act="wizNext">Продолжить</button></div>`;
  } else {
    body = `
      <h1 class="wiz-title">Сколько платят?</h1>
      <p class="wiz-sub">По этим ставкам Сменка посчитает заработок в гривнах. Изменить можно в любой момент.</p>
      ${payEditor()}
      <div class="wiz-foot"><button class="btn ghost" data-act="wizBack">Назад</button><button class="btn" data-act="wizDone">Начать</button></div>`;
  }
  w.innerHTML = `<div class="wiz-in">${steps}${body}</div>`;
}

/* ---------- Тема ---------- */
function curTheme() {
  if (S.theme === 'auto') return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  return S.theme;
}
function applyTheme() {
  const t = curTheme();
  document.documentElement.setAttribute('data-theme', t);
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  document.getElementById('metaTheme').setAttribute('content', bg);
  document.getElementById('metaStatus').setAttribute('content', t === 'dark' ? 'black-translucent' : 'default');
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (S.theme === 'auto') renderAll(); });

/* ---------- Общая отрисовка ---------- */
function renderTab() {
  if (tab === 'cal') renderCal();
  else if (tab === 'money') renderMoney();
  else renderSettings();
}
function renderAll() { applyTheme(); renderTab(); renderWizard(); if (openKey) renderSheet(); }
function switchTab(t) {
  if (t === tab) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  tab = t;
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + t));
  renderTab();
  window.scrollTo(0, 0);
}

let toastTimer = 0;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2300);
}

/* ---------- Действия ---------- */
function setPath(path, val) {
  const parts = path.split('.');
  let o = S;
  for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]];
  o[parts[parts.length - 1]] = val;
}
function settingsRerender() { if (!S.onboarded) renderWizard(); else renderTab(); }

const actions = {
  prevM: () => shiftMonth(-1),
  nextM: () => shiftMonth(1),
  todayM: () => { const t = today(); const back = new Date(view.y, view.m) > t; view = { y: t.getFullYear(), m: t.getMonth() }; slideDir = back ? 'slide-r' : 'slide-l'; renderTab(); },
  goMonth: el => { view = { y: view.y, m: Number(el.dataset.m) }; renderTab(); },
  goProfile: () => switchTab('settings'),
  openDay: el => openDay(el.dataset.key),
  closeSheet: () => closeSheet(),
  setType: el => setDayType(el.dataset.t),
  resetDay: () => { unlinkPair(openKey); delete S.overrides[openKey]; save(); renderSheet(); toast('День снова как в графике'); },
  theme: el => { S.theme = el.dataset.v; save(); applyTheme(); settingsRerender(); },
  mark: el => { S.done[el.dataset.key] = true; saveNow(); renderTab(); toast('Смена отмечена'); },
  markAll: () => { const l = unmarked(); l.forEach(c => { S.done[c.key] = true; }); saveNow(); renderTab(); toast(`Отмечено: ${l.length} ${plural(l.length, 'смена', 'смены', 'смен')}`); },
  setAdmin: el => {
    const b = adminBase(parseKey(openKey));
    if (b && b.id === el.dataset.id) delete S.adminOv[openKey]; else S.adminOv[openKey] = el.dataset.id;
    save(); renderSheet();
  },
  adminAdd: () => {
    const id = 'a' + Date.now().toString(36);
    if (!S.admins.start) S.admins.start = S.start;
    S.admins.list.push({ id, name: '' });
    save(); renderTab();
    document.getElementById('ad' + id).focus();
  },
  adminDel: el => {
    const id = el.dataset.id;
    S.admins.list = S.admins.list.filter(a => a.id !== id);
    for (const k of Object.keys(S.adminOv)) if (S.adminOv[k] === id) delete S.adminOv[k];
    save(); renderTab();
  },
  noPhoto: () => { S.avatar = { k: 'letter' }; save(); settingsRerender(); },
  preset: el => {
    const p = PRESETS.find(x => x.id === el.dataset.v);
    S.patternId = p.id;
    if (p.p) S.pattern = p.p.split('');
    else if (!S.pattern.length) S.pattern = ['D', 'W'];
    if (p.monday) S.start = keyOf(mondayOf(today()));
    save(); settingsRerender();
  },
  ppCycle: el => {
    const order = ['D', 'N', 'S', 'W'];
    const i = Number(el.dataset.i);
    S.pattern[i] = order[(order.indexOf(S.pattern[i]) + 1) % order.length];
    save(); settingsRerender();
  },
  ppAdd: () => { if (S.pattern.length < 28) { S.pattern.push('W'); save(); settingsRerender(); } },
  ppDel: () => { if (S.pattern.length > 1) { S.pattern.pop(); save(); settingsRerender(); } },
  ppClear: () => { S.pattern = ['D']; save(); settingsRerender(); },
  payMode: el => { S.pay.mode = el.dataset.v; save(); settingsRerender(); },
  export: () => exportData(),
  reset: () => {
    if (!confirm('Удалить все настройки, замены и отметки? Это нельзя отменить.')) return;
    localStorage.removeItem(KEY);
    S = defaults(); wizStep = 0;
    renderAll();
  },
  wizNext: () => { wizStep = Math.min(2, wizStep + 1); renderWizard(); document.getElementById('wizard').scrollTo(0, 0); },
  wizBack: () => { wizStep = Math.max(0, wizStep - 1); renderWizard(); document.getElementById('wizard').scrollTo(0, 0); },
  wizDone: () => { S.onboarded = true; saveNow(); renderAll(); toast(curTheme() === 'anyuta' ? 'Готово, хрю 🐷' : 'График настроен'); },
};

document.addEventListener('click', e => {
  const tabBtn = e.target.closest('.tab');
  if (tabBtn) { switchTab(tabBtn.dataset.tab); return; }
  const el = e.target.closest('[data-act]');
  if (!el || el.tagName === 'INPUT') return;
  const fn = actions[el.dataset.act];
  if (fn) fn(el);
});

document.addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.bind) {
    let v = el.value;
    if ('bool' in el.dataset) v = el.checked;
    else if ('num' in el.dataset) v = v === '' ? 0 : Number(v.replace(',', '.')) || 0;
    setPath(el.dataset.bind, v);
    save();
  } else if (el.dataset.abind) {
    const a = S.admins.list.find(x => x.id === el.dataset.abind);
    if (a) a.name = el.value;
    save();
  } else if (el.dataset.mbind) {
    const k = ymKey(view.y, view.m);
    const mm = S.monthly[k] || (S.monthly[k] = {});
    mm[el.dataset.mbind] = Number(el.value.replace(',', '.')) || 0;
    if (!mm.bonus && !mm.minus) delete S.monthly[k];
    save();
  } else if (el.dataset.dbind && openKey) {
    if (el.dataset.dbind === 'pair') return; // обрабатывается на change
    setDayField(el.dataset.dbind, el.value);
    if (el.dataset.dbind === 'hours' || el.dataset.dbind === 'extra') refreshDaySum();
  }
});

// Последняя верная дата: пустую дату вернуть к ней
let lastDate = '';
document.addEventListener('focusin', e => { if (e.target.type === 'date' && e.target.value) lastDate = e.target.value; });

document.addEventListener('change', e => {
  const el = e.target;
  if ('done' in el.dataset && openKey) {
    if (el.checked) S.done[openKey] = true; else delete S.done[openKey];
    saveNow(); renderSheet(); return;
  }
  if (el.dataset.act === 'import') { importData(el.files[0]); el.value = ''; return; }
  if (el.dataset.act === 'photo') { loadPhoto(el.files[0]); el.value = ''; return; }
  if (el.dataset.bind) {
    if (el.type === 'date' && !el.value) { el.value = lastDate; setPath(el.dataset.bind, lastDate); save(); return; }
    if (el.dataset.bind === 'admins.days') { S.admins.days = Math.min(31, Math.max(1, Math.round(S.admins.days) || 1)); el.value = S.admins.days; saveNow(); }
    if (el.type === 'checkbox' || el.type === 'date' || el.dataset.bind === 'name') { saveNow(); settingsRerender(); }
  } else if (el.dataset.mbind) {
    renderTab();
  } else if (el.dataset.dbind === 'pair' && openKey) {
    setDayField('pair', el.value);
    renderSheet();
  }
});

function refreshDaySum() {
  const box = document.querySelector('.day-sum');
  if (box && openKey) box.innerHTML = daySumInner(calc(parseKey(openKey)));
}

/* ---------- Фото профиля ---------- */
function loadPhoto(file) {
  if (!file) return;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    const size = 256, cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const s = Math.min(img.width, img.height);
    cv.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
    S.avatar = { k: 'photo', img: cv.toDataURL('image/jpeg', 0.85) };
    URL.revokeObjectURL(url);
    saveNow(); settingsRerender();
  };
  img.onerror = () => { URL.revokeObjectURL(url); toast('Не удалось открыть фото'); };
  img.src = url;
}

/* ---------- Резервная копия ---------- */
async function exportData() {
  saveNow();
  const name = 'smenka-' + keyOf(new Date()) + '.json';
  const blob = new Blob([JSON.stringify(S)], { type: 'application/json' });
  try {
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Сменка — резервная копия' });
      return;
    }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast('Копия сохранена');
}
function importData(file) {
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const data = JSON.parse(r.result);
      if (!data || !Array.isArray(data.pattern) || !data.start) throw new Error('bad');
      if (!confirm('Заменить текущие данные данными из копии?')) return;
      localStorage.setItem(KEY, JSON.stringify(data));
      S = load(); S.onboarded = true; saveNow();
      renderAll();
      toast('Данные восстановлены');
    } catch (e) { toast('Это не похоже на копию Сменки'); }
  };
  r.readAsText(file);
}

/* ---------- Закрытие листа свайпом вниз ---------- */
(function () {
  const sheet = document.getElementById('sheet');
  let y0 = null, dy = 0;
  sheet.addEventListener('touchstart', e => { if (sheet.scrollTop <= 0) { y0 = e.touches[0].clientY; dy = 0; } }, { passive: true });
  sheet.addEventListener('touchmove', e => {
    if (y0 == null) return;
    dy = e.touches[0].clientY - y0;
    if (dy > 0) { sheet.style.transition = 'none'; sheet.style.transform = `translateY(${dy}px)`; }
  }, { passive: true });
  sheet.addEventListener('touchend', () => {
    if (y0 == null) return;
    sheet.style.transition = ''; sheet.style.transform = '';
    if (dy > 110) closeSheet();
    y0 = null;
  });
})();

/* ---------- Обновление раз в несколько минут, офлайн ---------- */
let lastStamp = '';
setInterval(() => {
  if (document.hidden || openKey || tab !== 'cal' || !S.onboarded) return;
  const n = new Date(), stamp = keyOf(n) + n.getHours() + Math.floor(n.getMinutes() / 5);
  if (stamp !== lastStamp) { lastStamp = stamp; const y = scrollY; renderCal(); scrollTo(0, y); }
}, 60000);

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

renderAll();
