/* КОНТАКТЫ — ШПД ВОРОНЕЖ. PWA: поиск, УК-фильтр, звонки, мессенджеры */
'use strict';

let ROWS = [];
let filtered = [];
let rendered = 0;
const PAGE = 80;
let lastInstall = null;

const $ = id => document.getElementById(id);
const listEl = $('list'), emptyEl = $('empty'), loaderEl = $('loader'),
      modalEl = $('modal'), toastEl = $('toast'), qEl = $('q'), ukEl = $('uk');

/* ---------- утилиты ---------- */
function fmt7(d) { // 79201234567 -> +7 (920) 123-45-67
  if (!/^7\d{10}$/.test(d)) return d;
  return `+7 (${d.slice(1, 4)}) ${d.slice(4, 7)}-${d.slice(7, 9)}-${d.slice(9)}`;
}
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
let toastT = null;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => { toastEl.hidden = true; }, 2600);
}
async function copyText(t, okMsg) {
  try {
    await navigator.clipboard.writeText(t);
    toast(okMsg || 'Скопировано');
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = t; document.body.appendChild(ta);
    ta.select(); document.execCommand('copy'); ta.remove();
    toast(okMsg || 'Скопировано');
  }
}

/* ---------- данные ---------- */
function ukShort(e) {
  if (!e) return '';
  let s = e.includes(',') ? e.split(',')[1] : e;
  return s.trim();
}
function buildUkFilter() {
  const cnt = new Map();
  for (const r of ROWS) {
    const u = ukShort(r.e);
    if (!u) continue;
    cnt.set(u, (cnt.get(u) || 0) + 1);
  }
  const arr = [...cnt.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'));
  for (const [u, n] of arr) {
    const o = document.createElement('option');
    o.value = u;
    o.textContent = `${u} (${n})`;
    ukEl.appendChild(o);
  }
}

// предвычисленные поля для быстрого поиска
function prepRow(r) {
  r.blow = (r.b || '').toLowerCase();
  r.bw = r.blow.split(/\s+/).filter(Boolean);
  r.bi = r.bw.map(w => w[0]).join('');                       // начальные буквы слов адреса: "вул1"
  r.cdlow = ((r.c || '') + ' ' + (r.d || '') + ' ' + (r.pd || '')).toLowerCase();
  r.elow = (r.e || '').toLowerCase();
  r.flow = ((r.f || '') + ' ' + (r.p || []).join(' ')).toLowerCase();
}

// оценка: каждое слово запроса должно совпасть; чем точнее — тем выше балл
function scoreRow(r, qwords) {
  let total = 0;
  for (const w of qwords) {
    let s = 0;
    if (r.bw.some(hw => hw.startsWith(w))) s = 20;          // первые буквы слова адреса (лом→ломоносова, 11→114)
    else if (r.bi.includes(w)) s = 15;                       // начальные буквы ряда слов (вул)
    else if (r.blow.includes(w)) s = 12;                     // вхождение в адрес (улица + дом)
    else if (r.cdlow.includes(w)) s = 3;                     // место/ЕРП/подъезды
    else if (r.flow.includes(w)) s = 1;                      // телефоны/почта
    if (!s) return 0;
    total += s;
  }
  return total;
}

function applyFilter() {
  const q = qEl.value.trim().toLowerCase();
  const uk = ukEl.value;
  const qwords = q ? q.split(/\s+/).filter(Boolean) : [];
  const arr = [];
  for (let i = 0; i < ROWS.length; i++) {
    const r = ROWS[i];
    if (uk && ukShort(r.e) !== uk) continue;
    if (qwords.length) {
      const s = scoreRow(r, qwords);
      if (!s) continue;
      arr.push({ r, s, i });
    } else {
      arr.push({ r, s: 1, i });
    }
  }
  arr.sort((x, y) => y.s - x.s || x.i - y.i);
  filtered = arr.map(x => x.r);
  rendered = 0;
  listEl.innerHTML = '';
  renderPage();
}

function phoneChips(r) {
  if (!r.p.length) return '';
  return `<div class="i-phones">` + r.p.slice(0, 3).map(p =>
    `<a class="pchip" data-tel="${p}" href="tel:+${p}">📞 ${fmt7(p)}</a>`).join('') + `</div>`;
}

function renderPage() {
  if (rendered >= filtered.length) {
    emptyEl.hidden = filtered.length > 0;
    return;
  }
  const end = Math.min(rendered + PAGE, filtered.length);
  let html = '';
  for (let i = rendered; i < end; i++) {
    const r = filtered[i];
    const idx = i;
    const badges = [];
    if (r.c) badges.push(`<span class="badge dim">${esc(r.c)}</span>`);
    if (r.d) badges.push(`<span class="badge dim">ЕРП ${esc(r.d)}</span>`);
    if (r.e) badges.push(`<span class="badge">${esc(ukShort(r.e))}</span>`);
    if (r.pd) badges.push(`<span class="badge pd">Подъезды с ТКД: ${esc(r.pd)}</span>`);
    const more = r.p.length > 3 ? `<div class="i-more">ещё ${r.p.length - 3} телефон(а) и контакты →</div>` :
                 (!r.p.length && r.f ? `<div class="i-more">контакты →</div>` : '');
    html += `<div class="item" data-i="${idx}">
      <div class="i-addr">${esc(r.b)}</div>
      ${badges.length ? `<div class="i-badges">${badges.join('')}</div>` : ''}
      ${phoneChips(r)}${more}
    </div>`;
  }
  listEl.insertAdjacentHTML('beforeend', html);
  rendered = end;
  emptyEl.hidden = filtered.length > 0;
  if (rendered < filtered.length) addSentinel();
}

let sentinel = null;
function addSentinel() {
  if (sentinel) return;
  sentinel = document.createElement('div');
  sentinel.className = 'loader';
  sentinel.textContent = '…';
  listEl.appendChild(sentinel);
  const io = new IntersectionObserver(es => {
    if (es[0].isIntersecting) {
      renderPage();
      if (rendered >= filtered.length) { io.disconnect(); sentinel.remove(); sentinel = null; }
    }
  }, { rootMargin: '600px' });
  io.observe(sentinel);
}

/* ---------- модалка ---------- */
function shareText(r) {
  const lines = [`📍 ${r.b}`];
  if (r.e) lines.push(`🏢 УК: ${ukShort(r.e)}`);
  if (r.pd) lines.push(`🚪 Подъезды с ТКД: ${r.pd}`);
  if (r.f) lines.push(r.f);
  return lines.join('\n');
}
function openModal(i) {
  const r = filtered[i];
  const phones = r.p.map(p => `
    <div class="pnum">
      <span class="pn-tel">${fmt7(p)}</span>
      <span class="pn-btns">
        <a class="a-btn a-call" href="tel:+${p}">📞</a>
        <a class="a-btn a-wa" href="https://wa.me/${p}" target="_blank" rel="noopener">WA</a>
        <a class="a-btn a-tg" href="https://t.me/+${p}" target="_blank" rel="noopener">TG</a>
        <a class="a-btn a-sms" href="sms:+${p}">SMS</a>
      </span>
    </div>`).join('');

  const links = [];
  for (const e of r.em) links.push(`<a class="a-btn a-mail" href="mailto:${esc(e)}">✉ ${esc(e)}</a>`);
  for (const s of r.s) links.push(`<a class="a-btn a-copy" href="${esc(s)}" target="_blank" rel="noopener">🌐 сайт</a>`);

  const text = shareText(r);
  const enc = encodeURIComponent(text);
  const first = r.p[0] || '';

  $('m-body').innerHTML = `
    <div class="m-addr">${esc(r.b)}</div>
    <div class="m-meta">
      ${r.c ? `<span class="badge dim">${esc(r.c)}</span>` : ''}
      ${r.d ? `<span class="badge dim">ЕРП ${esc(r.d)}</span>` : ''}
      ${r.e ? `<span class="badge">${esc(ukShort(r.e))}</span>` : ''}
      ${r.pd ? `<span class="badge pd">Подъезды с ТКД: ${esc(r.pd)}</span>` : ''}
    </div>
    ${phones ? `<div class="m-sec"><h3>Телефоны</h3><div class="m-phones">${phones}</div></div>` : ''}
    ${links.length ? `<div class="m-sec"><h3>Почта и сайт</h3><div class="m-links">${links.join('')}</div></div>` : ''}
    ${r.f ? `<div class="m-sec"><h3>Контактные данные</h3><div class="m-f">${esc(r.f)}</div></div>` : ''}
    <div class="m-act">
      <button class="a-btn a-share wide" id="m-share">📤 Поделиться в мессенджер</button>
      <a class="a-btn a-wa" id="m-wa" href="https://wa.me/${first}?text=${enc}" target="_blank" rel="noopener">WhatsApp</a>
      <a class="a-btn a-tg" id="m-tg" href="https://t.me/share/url?url=${encodeURIComponent('')}&text=${enc}" target="_blank" rel="noopener">Telegram</a>
      <button class="a-btn a-copy" id="m-copy">📋 Копировать</button>
      ${r.p[0] ? `<a class="a-btn a-sms" href="sms:+${r.p[0]}?body=${enc}">SMS</a>` : ''}
    </div>`;

  $('m-share').onclick = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: 'Контакт', text }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    location.href = first ? `https://wa.me/${first}?text=${enc}` : `https://wa.me/?text=${enc}`;
  };
  $('m-copy').onclick = () => copyText(text, 'Контакт скопирован');
  modalEl.hidden = false;
  document.body.style.overflow = 'hidden';
}
function closeModal() {
  modalEl.hidden = true;
  document.body.style.overflow = '';
}

/* ---------- ПИН-код ---------- */
const PIN_DEF_HASH = 'ca1cfe0ab6ec063f32890aea445640a1dd505be744a245b7ce7e3750a4bf8cd8'; // 241226
const PIN_AUTH_DAYS = 30, PIN_MAX_FAILS = 5, PIN_LOCK_MS = 60000;

function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }
function sha256hex(str) { // чистый JS, одинаковый результат в http и https
  const K = new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
  const H = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
  const bytes = new TextEncoder().encode(str);
  const l = bytes.length;
  const bitLen = l * 8;
  const pad = new Uint8Array(((l + 9) & ~63) + 64);
  pad.set(bytes);
  pad[l] = 0x80;
  const dv = new DataView(pad.buffer);
  dv.setUint32(pad.length - 8, Math.floor(bitLen / 0x100000000), false);
  dv.setUint32(pad.length - 4, bitLen >>> 0, false);
  const w = new Uint32Array(64);
  for (let off = 0; off < pad.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i-15], 7) ^ rotr(w[i-15], 18) ^ (w[i-15] >>> 3);
      const s1 = rotr(w[i-2], 17) ^ rotr(w[i-2], 19) ^ (w[i-2] >>> 10);
      w[i] = (w[i-16] + s0 + w[i-7] + s1) >>> 0;
    }
    let a=H[0], b=H[1], c=H[2], d=H[3], e=H[4], f=H[5], g=H[6], h=H[7];
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e,6) ^ rotr(e,11) ^ rotr(e,25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a,2) ^ rotr(a,13) ^ rotr(a,22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0]=(H[0]+a)>>>0; H[1]=(H[1]+b)>>>0; H[2]=(H[2]+c)>>>0; H[3]=(H[3]+d)>>>0;
    H[4]=(H[4]+e)>>>0; H[5]=(H[5]+f)>>>0; H[6]=(H[6]+g)>>>0; H[7]=(H[7]+h)>>>0;
  }
  return [...H].map(x => x.toString(16).padStart(8, '0')).join('');
}
const getPinHash = () => localStorage.getItem('pin_hash') || PIN_DEF_HASH;
const setPinHash = h => localStorage.setItem('pin_hash', h);
const isAuthed = () => {
  const ts = +localStorage.getItem('pin_ok_ts') || 0;
  return Date.now() - ts < PIN_AUTH_DAYS * 864e5;
};

function showPinScreen(allowChange) {
  const pinEl = $('pin');
  pinEl.hidden = false;
  document.body.style.overflow = 'hidden';
  $('pin-change').hidden = !allowChange;
  $('pin-input').value = '';
  $('pin-err').hidden = true;
  $('pin-go').hidden = true;
}
function hidePinScreen() {
  $('pin').hidden = true;
  document.body.style.overflow = '';
}
function pinFailsState() {
  try { return JSON.parse(localStorage.getItem('pin_fails') || 'null') || { n: 0, until: 0 }; }
  catch (e) { return { n: 0, until: 0 }; }
}
function pinSubmit() {
  const st = pinFailsState();
  const now = Date.now();
  if (st.until > now) {
    $('pin-err').hidden = false;
    $('pin-err').textContent = `Слишком много попыток. Повторите через ${Math.ceil((st.until - now) / 1000)} с.`;
    return;
  }
  const val = $('pin-input').value;
  if (!/^\d{4,6}$/.test(val)) {
    $('pin-err').hidden = false;
    $('pin-err').textContent = 'ПИН — 4–6 цифр';
    return;
  }
  if (sha256hex(val) === getPinHash()) {
    localStorage.setItem('pin_ok_ts', String(Date.now()));
    localStorage.setItem('pin_fails', JSON.stringify({ n: 0, until: 0 }));
    hidePinScreen();
  } else {
    st.n = (st.n || 0) + 1;
    if (st.n >= PIN_MAX_FAILS) { st.until = now + PIN_LOCK_MS; st.n = 0; }
    localStorage.setItem('pin_fails', JSON.stringify(st));
    $('pin-err').hidden = false;
    $('pin-err').textContent = st.until > Date.now()
      ? `Неверно. Ввод заблокирован на ${PIN_LOCK_MS / 1000} с.`
      : 'Неверный ПИН-код (осталось попыток: ' + (PIN_MAX_FAILS - st.n) + ')';
    $('pin-input').value = '';
    $('pin-input').focus();
  }
}
function changePin() {
  const oldPin = prompt('Текущий ПИН-код:');
  if (!oldPin || sha256hex(oldPin) !== getPinHash()) {
    if (oldPin !== null) alert('Текущий ПИН не совпал.');
    return;
  }
  const np1 = prompt('Новый ПИН-код (4–6 цифр):');
  if (!np1 || !/^\d{4,6}$/.test(np1)) { if (np1 !== null) alert('ПИН — 4–6 цифр.'); return; }
  const np2 = prompt('Повторите новый ПИН-код:');
  if (np1 !== np2) { alert('ПИН-коды не совпали.'); return; }
  setPinHash(sha256hex(np1));
  alert('ПИН-код изменён.');
}

/* ---------- события ---------- */
let qT = null;
qEl.addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(applyFilter, 150); });
ukEl.addEventListener('change', applyFilter);
listEl.addEventListener('click', ev => {
  const chip = ev.target.closest('.pchip');
  if (chip) { ev.preventDefault(); location.href = 'tel:+7' + chip.dataset.tel.slice(1); return; }
  const item = ev.target.closest('.item');
  if (item) openModal(+item.dataset.i);
});
$('m-bg').addEventListener('click', closeModal);
$('m-close').addEventListener('click', closeModal);

$('pin-go').addEventListener('click', pinSubmit);
$('pin-input').addEventListener('input', () => { $('pin-go').hidden = !$('pin-input').value; });
$('pin-input').addEventListener('keydown', e => { if (e.key === 'Enter') pinSubmit(); });
$('pin-change').addEventListener('click', changePin);
$('btn-lock').addEventListener('click', () => {
  localStorage.removeItem('pin_ok_ts');
  showPinScreen(true);
});

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  lastInstall = e;
  $('btn-install').hidden = false;
});
$('btn-install').addEventListener('click', async () => {
  if (!lastInstall) return;
  lastInstall.prompt();
  await lastInstall.userChoice;
  lastInstall = null;
  $('btn-install').hidden = true;
});

/* ---------- старт ---------- */
(async function init() {
  try {
    const res = await fetch('data.json', { cache: 'force-cache' });
    const data = await res.json();
    ROWS = data.rows;
    ROWS.forEach(prepRow);
  } catch (e) {
    loaderEl.textContent = 'Ошибка загрузки данных. Проверьте соединение.';
    return;
  }
  loaderEl.hidden = true;
  $('count').textContent = `· ${ROWS.length} адресов`;
  buildUkFilter();
  applyFilter();
  if (!isAuthed()) showPinScreen(true);
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
