// 是正写真しわけ：画面の動き。写真はこの端末の中だけで扱い、どこへも送らない。
import { loadSettings, saveSettings, normalizeSettings, cloneDefaults, wheelTrades, resolveMark, textColorOn, MAX_WHEEL, PALETTES } from './trades.js';
import { wedgeIndex, wedgeMidDeg, rayToRect, isFlick, formatDate, parseYmd, labelText, orderForPdf, paginate, cellRects, fitImage, tradeGroups, safeName } from './layout.js';
import { exifDate } from './exif.js';
import { buildPdf } from './pdf.js';

const $ = (s) => document.querySelector(s);
const store = (() => { try { return window.localStorage; } catch { return null; } })();

let S = loadSettings(store);
{ // 見本用：?pal= で色を差し替える（保存している設定は書きかえない）
  const pal = PALETTES[new URLSearchParams(location.search).get('pal')];
  if (pal) S.trades.forEach((t) => { if (pal[t.id]) t.color = pal[t.id]; });
}
const st = {
  photos: [], // {id,url,w,h,date,marks:[{id}|{name,color}],excluded,decided}
  cur: -1, // しわけ中の写真の番号
  pick: [], // いま選んでいる印（2つ選ぶときに1つ目をためる）
  two: false, // 2つ選ぶ
  history: [], // 1つ戻る用
  loading: 0, loaded: 0,
  pdfs: null, // できたPDF [{name,color,file,count,main}]
};
let seq = 0;

/* ================= 画面の切り替え ================= */
function route() {
  const v = (location.hash || '#sort').slice(1);
  const view = ['sort', 'list', 'settings'].includes(v) ? v : 'sort';
  document.querySelectorAll('[data-view]').forEach((el) => { el.hidden = el.dataset.view !== view; });
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === view));
  if (view === 'sort') renderSort();
  if (view === 'list') renderList();
  if (view === 'settings') renderSettings();
}
window.addEventListener('hashchange', route);

let toastTimer;
function toast(msg, ms = 2400) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  if (ms) toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

/* ================= 写真の取り込み ================= */
// 1枚読めたらすぐ仕分けを始められる。残りは裏で読む。
const MAX_SIDE = 1600;
const queue = [];
let pumping = false;

function addFiles(files) {
  const list = [...files].filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|heic|heif|webp)$/i.test(f.name));
  if (!list.length) return;
  queue.push(...list);
  st.loading += list.length;
  st.pdfs = null;
  pump();
}

async function pump() {
  if (pumping) return;
  pumping = true;
  let failed = 0;
  while (queue.length) {
    const f = queue.shift();
    try {
      st.photos.push(await readPhoto(f));
      // 最初の1枚、または全部済んで待っていたときは、新しい写真へ進む
      const c = curPhoto();
      if (!c || (c.decided && !st.pick.length && !redoing)) st.cur = nextUndecided(Math.max(st.cur, 0) - (c ? 0 : 1));
    } catch { failed++; }
    st.loaded++;
    updateLoading();
    if (st.photos.length === 1 || isView('sort')) renderSort(false);
  }
  pumping = false;
  st.loading = 0; st.loaded = 0;
  updateLoading();
  if (failed) toast(`読めない写真が ${failed} 枚ありました（とばしました）`, 4000);
  if (isView('list')) renderList();
}

async function readPhoto(file) {
  let date = null;
  try { date = exifDate(await file.slice(0, 256 * 1024).arrayBuffer()); } catch { date = null; }
  if (!date) date = new Date(file.lastModified || Date.now());
  const src = URL.createObjectURL(file);
  try {
    const img = await loadImg(src);
    const s = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * s)), h = Math.max(1, Math.round(img.naturalHeight * s));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.86));
    c.width = c.height = 0;
    if (!blob) throw new Error('jpeg');
    return { id: ++seq, url: URL.createObjectURL(blob), w, h, date, marks: [], excluded: false, decided: false };
  } finally {
    URL.revokeObjectURL(src);
  }
}

function loadImg(src) {
  return new Promise((ok, ng) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => ok(img);
    img.onerror = () => ng(new Error('image'));
    img.src = src;
  });
}

function updateLoading() {
  const n = $('#pdf-note');
  if (st.loading) {
    toast(`写真を読み込み中… ${st.loaded} / ${st.loading}（そのまま仕分けを始められます）`, 0);
  } else if (!$('#toast').hidden && /読み込み中/.test($('#toast').textContent)) {
    $('#toast').hidden = true;
  }
  if (n && isView('list')) renderList();
}

function isView(v) {
  const el = document.querySelector(`[data-view="${v}"]`);
  return el && !el.hidden;
}

/* ================= しわけ ================= */
const stage = $('#stage'), card = $('#card'), cardImg = $('#card-img'), wheel = $('#wheel'), wlabels = $('#wlabels');

function curPhoto() { return st.photos[st.cur] || null; }
function dateFor(p) {
  if (S.dateMode === 'fixed') { const d = parseYmd(S.fixedDate); if (d) return d; }
  return p.date;
}

function renderSort(layout = true) {
  const has = st.photos.length > 0;
  $('#pick').hidden = has || st.loading > 0;
  $('#sorter').hidden = !has && !st.loading;
  if ($('#sorter').hidden) return;
  if (layout) sizeStage();
  renderWheel();
  const p = curPhoto();
  const allDone = has && st.photos.every((x) => x.decided) && !st.pick.length && (!p || p.decided) && !redoing;
  $('#pos').textContent = has ? String(Math.max(1, st.cur + 1)) : '0';
  $('#total').textContent = String(st.photos.length + queue.length);
  $('#undo-btn').disabled = !st.history.length && !st.pick.length;
  $('#done').hidden = !allDone;
  card.hidden = allDone || !p;
  if (allDone) {
    const out = st.photos.filter((x) => x.excluded).length;
    $('#done-sub').textContent = `${st.photos.length} 枚${out ? `（PDFに入れない ${out} 枚）` : ''}`;
    return;
  }
  if (p) showCard(p);
}

function sizeStage() {
  const top = stage.getBoundingClientRect().top + window.scrollY;
  const h = Math.max(380, Math.min(900, window.innerHeight - top - 40));
  stage.style.height = `${h}px`;
}

// 見た目（設定で選ぶ）。glass=すりガラス / night=夜 / line=線 / aurora=オーロラ / washi=和紙
const LOOKS = ['glass', 'night', 'line', 'aurora', 'washi', 'nordic', 'pastel', 'bauhaus', 'neon', 'earth'];
function currentLook() {
  const q = new URLSearchParams(location.search).get('look');
  return LOOKS.includes(q) ? q : LOOKS.includes(S.look) ? S.look : 'glass';
}

function renderWheel() {
  const w = stage.clientWidth, h = stage.clientHeight;
  const trades = wheelTrades(S), n = trades.length;
  const look = currentLook();
  stage.dataset.look = look;
  wheel.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const cx = w / 2, cy = h / 2, R = Math.hypot(w, h);
  const wedge = (i) => {
    const a0 = -90 + (360 / n) * i, a1 = a0 + 360 / n;
    let d = `M${cx},${cy}`;
    for (let a = a0; a <= a1 + 0.01; a += Math.min(3, (a1 - a0) / 4)) {
      d += ` L${(cx + R * Math.cos((a * Math.PI) / 180)).toFixed(1)},${(cy + R * Math.sin((a * Math.PI) / 180)).toFixed(1)}`;
    }
    return `${d} Z`;
  };
  const rr = Math.round((R / Math.max(w, h)) * 50);
  const center = (color, a0, a1, a2) => `<radialGradient id="wglow" cx="50%" cy="50%" r="${rr}%">
    <stop offset="0" stop-color="${color}" stop-opacity="${a0}"/><stop offset=".35" stop-color="${color}" stop-opacity="${a1}"/>
    <stop offset="1" stop-color="${color}" stop-opacity="${a2}"/></radialGradient>`;
  let defs = '', body = '', top = '';
  if (look === 'line' || look === 'neon') {
    // 面は塗らず、縁に色の帯。狙うと面がうっすら色づく
    trades.forEach((t, i) => {
      defs += `<clipPath id="wc${i}"><path d="${wedge(i)}"/></clipPath>`;
      body += `<path d="${wedge(i)}" fill="${t.color}" data-i="${i}"></path>`;
      top += `<rect class="edge" clip-path="url(#wc${i})" x="0" y="0" width="${w}" height="${h}" fill="none" stroke="${t.color}" stroke-width="14"/>`;
    });
  } else {
    trades.forEach((t, i) => { body += `<path d="${wedge(i)}" fill="${t.color}" data-i="${i}"></path>`; });
  }
  if (look === 'neon') {
    defs += `<filter id="wneon" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
    defs += center('#0d1020', 0.95, 0.7, 0);
    top = `<g filter="url(#wneon)">${top}</g><rect class="wglow" width="${w}" height="${h}" fill="url(#wglow)"/>`;
  }
  if (look === 'nordic') top += `<circle class="wglow" cx="${cx}" cy="${cy}" r="${Math.min(w, h) * 0.2}" fill="#f7f5f0"/>`;
  if (look === 'earth') {
    defs += `<filter id="wpaper"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 .45  0 0 0 0 .38  0 0 0 0 .3  0 0 0 .1 0"/></filter>`;
    top += `<rect class="paper" width="${w}" height="${h}" filter="url(#wpaper)"/>`;
  }
  if (look === 'glass') { defs += center('#fff', 0.95, 0.55, 0); top += `<rect class="wglow" width="${w}" height="${h}" fill="url(#wglow)"/>`; }
  if (look === 'night') { defs += center('#14161b', 1, 0.82, 0.1); top += `<rect class="wglow" width="${w}" height="${h}" fill="url(#wglow)"/>`; }
  if (look === 'aurora') {
    defs += `<filter id="wblur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${Math.round(Math.min(w, h) / 9)}"/></filter>`;
    defs += center('#fff', 0.9, 0.4, 0);
    body = `<g filter="url(#wblur)">${body}</g>`;
    top += `<rect class="wglow" width="${w}" height="${h}" fill="url(#wglow)"/>`;
  }
  if (look === 'washi') {
    defs += `<filter id="wpaper"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 .45  0 0 0 0 .38  0 0 0 0 .3  0 0 0 .09 0"/></filter>`;
    defs += center('#f6f1e7', 0.97, 0.6, 0);
    top += `<rect class="wglow" width="${w}" height="${h}" fill="url(#wglow)"/><rect class="paper" width="${w}" height="${h}" filter="url(#wpaper)"/>`;
  }
  wheel.innerHTML = `<defs>${defs}</defs>${body}${top}`;
  wlabels.innerHTML = trades.map((t, i) => {
    const pt = rayToRect(wedgeMidDeg(i, n), w, h);
    const x = Math.min(w - 50, Math.max(50, cx + pt.x * 0.84));
    const y = Math.min(h - 18, Math.max(18, cy + pt.y * 0.86));
    return `<span class="wlabel" data-i="${i}" style="left:${x}px;top:${y}px;--c:${t.color};--t:${textColorOn(t.color)}"><i></i>${esc(t.name)}</span>`;
  }).join('');
}

function showCard(p) {
  const w = stage.clientWidth, h = stage.clientHeight;
  const maxW = w * (w < 600 ? 0.54 : 0.5), maxH = h * 0.44;
  const s = Math.min(maxW / p.w, maxH / p.h);
  card.style.width = `${Math.round(p.w * s) + 20}px`;
  card.style.height = `${Math.round(p.h * s) + 20}px`;
  if (cardImg.getAttribute('src') !== p.url) cardImg.src = p.url;
  card.classList.remove('anim');
  card.style.opacity = '1';
  card.style.transform = 'translate(-50%,-50%)';
  const marks = (st.pick.length ? st.pick : p.marks).map((m) => resolveMark(m, S)).filter(Boolean);
  paintFrame(marks, p.excluded && !st.pick.length);
  $('#card-label').textContent = marks.length ? labelText(marks.map((m) => m.name), dateFor(p))
    : `${p.excluded ? '【PDFに入れない】' : ''}${formatDate(dateFor(p))}`;
  const mode = $('#card-mode');
  mode.hidden = !st.two;
  if (st.two) mode.textContent = st.pick.length ? '2つ目の色へ払う' : '2つ選べます：1つ目の色へ払う';
}

function paintFrame(marks, excluded) {
  card.style.borderColor = marks[0] ? marks[0].color : excluded ? '#c8c8c8' : '#ffffff';
  $('#card-ring2').style.boxShadow = marks[1] ? `inset 0 0 0 8px ${marks[1].color}` : 'none';
}

// ---- 指の動き：払う・2回たたく・長押し ----
let drag = null, lastTap = 0, pressTimer = 0, redoing = false;

card.addEventListener('pointerdown', (e) => {
  if (e.button > 0) return;
  card.setPointerCapture(e.pointerId);
  card.classList.remove('anim');
  drag = { x0: e.clientX, y0: e.clientY, t0: performance.now(), dx: 0, dy: 0, moved: false };
  clearTimeout(pressTimer);
  pressTimer = setTimeout(() => {
    if (drag && !drag.moved) {
      drag = null;
      if (navigator.vibrate) navigator.vibrate(25);
      openSheet();
    }
  }, 550);
});
card.addEventListener('pointermove', (e) => {
  if (!drag) return;
  drag.dx = e.clientX - drag.x0; drag.dy = e.clientY - drag.y0;
  const d = Math.hypot(drag.dx, drag.dy);
  if (d > 10) { drag.moved = true; clearTimeout(pressTimer); }
  card.style.transform = `translate(calc(-50% + ${drag.dx}px), calc(-50% + ${drag.dy}px)) rotate(${drag.dx * 0.04}deg)`;
  aim(d > 36 ? wedgeIndex(drag.dx, drag.dy, wheelTrades(S).length) : -1);
});
card.addEventListener('pointerup', () => {
  clearTimeout(pressTimer);
  if (!drag) return;
  const { dx, dy, t0, moved } = drag;
  drag = null;
  aim(-1);
  if (!moved) {
    const now = performance.now();
    if (now - lastTap < 330) { lastTap = 0; toggleTwo(); } else lastTap = now;
    snapBack();
    return;
  }
  const n = wheelTrades(S).length;
  if (n && isFlick(dx, dy, performance.now() - t0)) {
    const t = wheelTrades(S)[wedgeIndex(dx, dy, n)];
    flyAndPick({ id: t.id }, dx, dy);
  } else snapBack();
});
card.addEventListener('pointercancel', () => { clearTimeout(pressTimer); drag = null; aim(-1); snapBack(); });
card.addEventListener('contextmenu', (e) => e.preventDefault());

// パソコンでは色の扇を押しても選べる
wheel.addEventListener('click', (e) => {
  const i = e.target.dataset && e.target.dataset.i;
  if (i == null || card.hidden) return;
  const t = wheelTrades(S)[+i];
  const m = (wedgeMidDeg(+i, wheelTrades(S).length) * Math.PI) / 180;
  flyAndPick({ id: t.id }, Math.cos(m) * 100, Math.sin(m) * 100);
});

function aim(i) {
  wheel.classList.toggle('aiming', i >= 0);
  wheel.querySelectorAll('path').forEach((p) => p.classList.toggle('on', +p.dataset.i === i));
  wlabels.querySelectorAll('.wlabel').forEach((p) => p.classList.toggle('on', +p.dataset.i === i));
}

function snapBack() {
  card.classList.add('anim');
  card.style.transform = 'translate(-50%,-50%)';
}

function toggleTwo() {
  if (st.pick.length) return; // 1つ目を選んだあとは切り替えない
  st.two = !st.two;
  toast(st.two ? '2つ選べます。1つ目の色へ払ってください' : '1つだけ選ぶに戻しました', 1600);
  showCard(curPhoto());
}

function flyAndPick(mark, dx, dy) {
  const p = curPhoto();
  if (!p) return;
  const last = st.pick.length + 1 >= (st.two ? 2 : 1);
  const m = Math.hypot(dx, dy) || 1, far = Math.hypot(stage.clientWidth, stage.clientHeight);
  if (last) {
    card.classList.add('anim');
    card.style.transform = `translate(calc(-50% + ${(dx / m) * far}px), calc(-50% + ${(dy / m) * far}px)) rotate(${dx > 0 ? 12 : -12}deg)`;
    card.style.opacity = '0';
    setTimeout(() => pick(mark), 200);
  } else {
    pick(mark);
  }
}

// 印を1つ決める。2つ選ぶときは1つ目をためて、写真を真ん中に戻す。
function pick(mark) {
  const p = curPhoto();
  if (!p) return;
  if (!st.pick.length) st.history.push({ id: p.id, prev: snap(p) });
  const dup = st.pick.some((m) => sameMark(m, mark));
  if (!dup) st.pick.push(mark);
  if (st.two && st.pick.length < 2) {
    toast(`1つ目：${(resolveMark(mark, S) || {}).name}。2つ目の色へ払ってください`, 1800);
    showCard(p); snapBack();
    $('#undo-btn').disabled = false;
    return;
  }
  commit(p, { marks: st.pick.slice(), excluded: false, decided: true });
}

function excludeCurrent() {
  const p = curPhoto();
  if (!p) return;
  if (!st.pick.length) st.history.push({ id: p.id, prev: snap(p) });
  commit(p, { marks: [], excluded: true, decided: true });
}

function commit(p, next) {
  Object.assign(p, next);
  st.pick = []; st.two = false; st.pdfs = null; redoing = false;
  if (navigator.vibrate) navigator.vibrate(10);
  st.cur = nextUndecided(st.cur);
  renderSort(false);
}

function nextUndecided(from) {
  const n = st.photos.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    if (!st.photos[i].decided) return i;
  }
  return from; // 全部済み
}

function undo() {
  if (st.pick.length) { // 2つ選ぶ途中なら、1つ目を取り消すだけ
    st.pick = [];
    const h = st.history.pop();
    if (h) restore(h);
    renderSort(false);
    return;
  }
  const h = st.history.pop();
  if (!h) return;
  restore(h);
  st.two = false; st.pdfs = null;
  redoing = true;
  renderSort(false);
}

function restore(h) {
  const i = st.photos.findIndex((x) => x.id === h.id);
  if (i < 0) return;
  Object.assign(st.photos[i], h.prev);
  st.cur = i;
}

const snap = (p) => ({ marks: p.marks.slice(), excluded: p.excluded, decided: p.decided });
const sameMark = (a, b) => (a.id && b.id ? a.id === b.id : !a.id && !b.id && a.name === b.name && a.color === b.color);

/* ================= 長押し：名前と色を別々に選ぶ ================= */
const sheet = $('#sheet');
const EXTRA_COLORS = ['#e53935', '#ff8f00', '#ff6fa5', '#00897b', '#1e88e5', '#795548', '#222222'];
let sel = { id: null, name: '', color: '' };

function openSheet() {
  const p = curPhoto();
  if (!p) return;
  snapBack();
  const first = st.pick[0] && !st.two ? st.pick[0] : null;
  const m = resolveMark(first || p.marks[0], S);
  sel = m ? { id: (first || p.marks[0]).id || null, name: m.name, color: m.color } : { id: null, name: '', color: '' };
  $('#sheet-free').value = sel.id ? '' : sel.name;
  drawSheet();
  if (typeof sheet.showModal === 'function') sheet.showModal(); else sheet.setAttribute('open', '');
}

function drawSheet() {
  $('#sheet-names').innerHTML = S.trades.map((t) =>
    `<button type="button" data-id="${esc(t.id)}" class="${sel.id === t.id ? 'on' : ''}">${esc(t.name)}</button>`).join('');
  const colors = [...new Set([...S.trades.map((t) => t.color), ...EXTRA_COLORS])];
  $('#sheet-colors').innerHTML = colors.map((c) =>
    `<button type="button" data-c="${c}" style="background:${c}" class="${sel.color === c ? 'on' : ''}" aria-label="色"></button>`).join('')
    + `<input type="color" id="sheet-pick" value="${sel.color || '#888888'}" aria-label="色を自由に選ぶ">`;
  const prev = $('#sheet-prev');
  prev.textContent = sel.name ? `【${sel.name}】` : '名前を選んでください';
  prev.style.borderColor = sel.color || '#cccccc';
  $('#sheet-ok').disabled = !(sel.name && sel.color);
}

$('#sheet-names').addEventListener('click', (e) => {
  const id = e.target.dataset && e.target.dataset.id;
  if (!id) return;
  const t = S.trades.find((x) => x.id === id);
  sel = { id: t.id, name: t.name, color: t.color };
  $('#sheet-free').value = '';
  drawSheet();
});
$('#sheet-free').addEventListener('input', (e) => {
  sel.id = null; sel.name = e.target.value.trim();
  if (!sel.color) sel.color = EXTRA_COLORS[0];
  drawSheet();
  $('#sheet-free').focus();
});
$('#sheet-colors').addEventListener('click', (e) => {
  const c = e.target.dataset && e.target.dataset.c;
  if (!c) return;
  sel.color = c; drawSheet();
});
$('#sheet-colors').addEventListener('input', (e) => {
  if (e.target.id === 'sheet-pick') { sel.color = e.target.value.toLowerCase(); drawSheet(); }
});
sheet.addEventListener('close', () => {
  const v = sheet.returnValue;
  sheet.returnValue = '';
  if (v === 'exclude') { st.pick = []; st.two = false; excludeCurrent(); return; }
  if (v !== 'ok' || !sel.name || !sel.color) return;
  const t = sel.id && S.trades.find((x) => x.id === sel.id);
  const mark = t && t.color === sel.color ? { id: t.id } : { name: sel.name, color: sel.color };
  flyAndPick(mark, 0, -1);
});

/* ================= 一覧・PDF ================= */
const resolve = (m) => resolveMark(m, S);
const HEAD_KEY = 'zesei-shiwake.person';

function renderList() {
  const ps = st.photos;
  const done = ps.filter((p) => p.decided && !p.excluded).length;
  const todo = ps.filter((p) => !p.decided).length;
  const out = ps.filter((p) => p.excluded).length;
  $('#summary').innerHTML = [
    ['全部', ps.length + queue.length, '取り込んだ写真', false],
    ['しわけ済み', done, 'PDFに入る写真', true],
    ['まだ', todo, 'PDFに入りません', false],
    ['入れない', out, '長押しで外した写真', false],
  ].map(([k, n, l, a]) => `<div class="card stat${a ? ' accent' : ''}"><span class="k">${k}</span><span class="n">${n}<span class="u">枚</span></span><span class="l">${l}</span></div>`).join('');

  $('#pdf-btn').disabled = !done || st.loading > 0;
  $('#pdf-note').textContent = st.loading ? '写真を読み込み中です'
    : !done ? 'しわけた写真がまだありません'
      : todo ? `まだの写真 ${todo} 枚は入りません` : `${done} 枚を業者さんごとに並べます`;

  const groups = [];
  const order = orderForPdf(ps, S.trades);
  const byFirst = new Map();
  for (const p of order) {
    const m = resolve(p.marks[0]);
    const key = p.marks[0].id || `n:${m.name}`;
    if (!byFirst.has(key)) byFirst.set(key, { name: m.name, color: m.color, photos: [] });
    byFirst.get(key).photos.push(p);
  }
  groups.push(...byFirst.values());
  const rest = ps.filter((p) => !p.decided);
  if (rest.length) groups.push({ name: 'まだ', color: '#ffffff', photos: rest });
  const ex = ps.filter((p) => p.excluded);
  if (ex.length) groups.push({ name: 'PDFに入れない', color: '#c8c8c8', photos: ex });

  $('#groups').innerHTML = groups.map((g) => `
    <div class="group">
      <div class="ghead"><i class="sw" style="background:${g.color};box-shadow:inset 0 0 0 1px rgba(0,0,0,.15)"></i>${esc(g.name)}<span class="cnt">${g.photos.length} 枚</span></div>
      <div class="thumbs">${g.photos.map(thumb).join('')}</div>
    </div>`).join('') || '<p class="muted">まだ写真がありません。「しわけ」から写真を選んでください。</p>';
  renderPdfOut();
}

function thumb(p) {
  const marks = p.marks.map(resolve).filter(Boolean);
  const b1 = marks[0] ? marks[0].color : p.excluded ? '#c8c8c8' : '#ffffff';
  const ring = marks[1] ? `box-shadow:inset 0 0 0 5px ${marks[1].color}` : '';
  const label = marks.length ? labelText(marks.map((m) => m.name), dateFor(p)) : formatDate(dateFor(p));
  return `<button type="button" class="thumb${p.excluded ? ' out' : ''}" data-id="${p.id}" style="border:8px solid ${b1}">
    <img src="${p.url}" alt="" loading="lazy"><span class="tl">${esc(label)}</span><i style="position:absolute;inset:0;${ring}"></i></button>`;
}

$('#groups').addEventListener('click', (e) => {
  const b = e.target.closest('.thumb');
  if (!b) return;
  const i = st.photos.findIndex((p) => String(p.id) === b.dataset.id);
  if (i < 0) return;
  st.cur = i; st.pick = []; st.two = false; redoing = true;
  location.hash = '#sort';
});

// ---- PDFを作る ----
const PAGE = { W: 2480, H: 1754 }; // A3横・150dpi
const FONT = '"Zen Kaku Gothic New","Hiragino Sans","Yu Gothic UI",Meiryo,sans-serif';

function headInfo() {
  return {
    code: $('#h-code').value.trim(), kind: $('#h-kind').value,
    date: parseYmd($('#h-date').value), person: $('#h-person').value.trim(),
  };
}

async function makePdfs() {
  const btn = $('#pdf-btn');
  btn.disabled = true;
  try {
    try { await document.fonts.load(`700 40px ${FONT}`); } catch { /* 書体が無くても端末の字で描く */ }
    const head = headInfo();
    const all = orderForPdf(st.photos, S.trades);
    const groups = tradeGroups(st.photos, S.trades, resolve);
    const jobs = [{ main: true, name: '全部', photos: all }, ...groups.map((g) => ({ ...g, main: false }))];
    const pagesTotal = jobs.reduce((n, j) => n + Math.ceil(j.photos.length / 16), 0);
    let done = 0;
    const tick = () => toast(`PDFを作っています… ${done} / ${pagesTotal} ページ`, 0);
    tick();
    const out = [];
    for (const j of jobs) {
      const pages = [];
      const chunks = paginate(j.photos, 16);
      for (let i = 0; i < chunks.length; i++) {
        pages.push(await renderPage(chunks[i], { head, trade: j.main ? null : j.name, page: i + 1, pages: chunks.length }));
        done++; tick();
      }
      const bytes = buildPdf(pages);
      const parts = ['是正写真', safeName(head.code), j.main ? '' : safeName(j.name), ymd(head.date || new Date())].filter(Boolean);
      const file = new File([bytes], `${parts.join('_')}.pdf`, { type: 'application/pdf' });
      out.push({ main: j.main, name: j.main ? '全部入り' : j.name, color: j.color || '', count: j.photos.length, file, url: URL.createObjectURL(file) });
    }
    if (st.pdfs) st.pdfs.forEach((x) => URL.revokeObjectURL(x.url));
    st.pdfs = out;
    toast('PDFができました', 2000);
  } catch (e) {
    toast('PDFを作れませんでした。写真の枚数を減らしてもう一度ためしてください', 5000);
    console.error(e);
  } finally {
    btn.disabled = false;
    renderList();
  }
}

const ymd = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

async function renderPage(photos, { head, trade, page, pages }) {
  const c = document.createElement('canvas');
  c.width = PAGE.W; c.height = PAGE.H;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, PAGE.W, PAGE.H);
  const M = 44, TOP = 132;
  const usedTrades = legendItems(photos);
  const BOTTOM = S.legend && usedTrades.length ? 96 : M;

  // ---- ページの上 ----
  g.fillStyle = '#272727'; g.textBaseline = 'alphabetic';
  g.font = `700 50px ${FONT}`;
  const title = `是正写真　${head.kind}${trade ? `　【${trade}】` : ''}`;
  g.fillText(title, M, 84);
  g.font = `500 32px ${FONT}`; g.textAlign = 'right';
  const right = [head.code && `物件 ${head.code}`, head.date && formatDate(head.date), head.person && `担当 ${head.person}`, pages > 1 && `${page} / ${pages}`]
    .filter(Boolean).join('　　');
  g.fillText(right, PAGE.W - M, 82);
  g.textAlign = 'left';
  g.fillStyle = '#f7890a'; g.fillRect(M, 106, PAGE.W - M * 2, 5);

  // ---- 写真 ----
  const cells = cellRects({ pageW: PAGE.W, pageH: PAGE.H, cols: 4, rows: 4, margin: M, gap: 22, top: TOP, bottom: BOTTOM });
  for (let i = 0; i < photos.length; i++) {
    await drawCell(g, photos[i], cells[i]);
  }

  // ---- 色の見本 ----
  if (S.legend && usedTrades.length) {
    let x = M;
    const y = PAGE.H - 44;
    g.font = `700 30px ${FONT}`; g.textBaseline = 'middle';
    for (const t of usedTrades) {
      g.fillStyle = t.color; roundRect(g, x, y - 18, 36, 36, 8); g.fill();
      g.fillStyle = '#272727'; g.fillText(t.name, x + 48, y + 1);
      x += 48 + g.measureText(t.name).width + 44;
    }
    g.textBaseline = 'alphabetic';
  }

  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
  c.width = c.height = 0;
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), width: PAGE.W, height: PAGE.H };
}

function legendItems(photos) {
  const seen = new Map();
  for (const p of photos) for (const m of p.marks) {
    const r = resolve(m);
    if (r && !seen.has(r.name + r.color)) seen.set(r.name + r.color, r);
  }
  const order = new Map(S.trades.map((t, i) => [t.name + t.color, i]));
  return [...seen.values()].sort((a, b) => (order.get(a.name + a.color) ?? 99) - (order.get(b.name + b.color) ?? 99));
}

async function drawCell(g, p, cell) {
  const marks = p.marks.map(resolve).filter(Boolean);
  const ft = Math.round(Math.min(cell.w, cell.h) * (marks[1] ? 0.06 : 0.045));
  g.fillStyle = marks[0].color; roundRect(g, cell.x, cell.y, cell.w, cell.h, 14); g.fill();
  if (marks[1]) { g.fillStyle = marks[1].color; roundRect(g, cell.x + ft / 2, cell.y + ft / 2, cell.w - ft, cell.h - ft, 10); g.fill(); }
  const inner = { x: cell.x + ft, y: cell.y + ft, w: cell.w - ft * 2, h: cell.h - ft * 2 };
  g.fillStyle = '#f2f2f2'; g.fillRect(inner.x, inner.y, inner.w, inner.h);
  try {
    const img = await loadImg(p.url);
    const f = fitImage(img.naturalWidth, img.naturalHeight, inner, S.fit);
    g.save(); g.beginPath(); g.rect(inner.x, inner.y, inner.w, inner.h); g.clip();
    g.drawImage(img, f.sx, f.sy, f.sw, f.sh, f.dx, f.dy, f.dw, f.dh);
    g.restore();
  } catch { /* 読めなかった写真は灰色のまま */ }
  // 左上に【業種】日付
  const text = labelText(marks.map((m) => m.name), dateFor(p));
  let fs = Math.round(inner.h * 0.08);
  g.font = `700 ${fs}px ${FONT}`;
  while (fs > 14 && g.measureText(text).width > inner.w - 40) { fs -= 1; g.font = `700 ${fs}px ${FONT}`; }
  const tw = g.measureText(text).width, pad = Math.round(fs * 0.4);
  g.fillStyle = 'rgba(255,255,255,.93)';
  roundRect(g, inner.x + 8, inner.y + 8, tw + pad * 2, fs + pad * 1.6, 8); g.fill();
  g.fillStyle = '#111111'; g.textBaseline = 'middle';
  g.fillText(text, inner.x + 8 + pad, inner.y + 8 + (fs + pad * 1.6) / 2 + 1);
  g.textBaseline = 'alphabetic';
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

function sizeText(n) {
  return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function canShare(files) {
  try { return !!(navigator.canShare && navigator.canShare({ files })); } catch { return false; }
}

function renderPdfOut() {
  const box = $('#pdf-out');
  box.hidden = !st.pdfs;
  if (!st.pdfs) return;
  $('#pdf-list').innerHTML = st.pdfs.map((x, i) => `
    <div class="prow${x.main ? ' main' : ''}">
      <i class="sw" style="background:${x.main ? 'var(--grad-orange)' : x.color}"></i>
      <span class="pn">${esc(x.name)}<small>${x.count} 枚・${sizeText(x.file.size)}</small></span>
      ${canShare([x.file]) ? `<button class="btn${x.main ? '-primary' : ''} btn-sm" type="button" data-share="${i}">共有</button>` : ''}
      <a class="btn btn-sm" href="${x.url}" download="${esc(x.file.name)}">保存</a>
    </div>`).join('');
  const each = st.pdfs.filter((x) => !x.main).map((x) => x.file);
  $('#share-each').hidden = !(each.length > 1 && canShare(each));
}

$('#pdf-list').addEventListener('click', (e) => {
  const i = e.target.dataset && e.target.dataset.share;
  if (i == null) return;
  const x = st.pdfs[+i];
  share([x.file], x.main ? '是正写真' : `是正写真（${x.name}）`);
});
$('#share-each').addEventListener('click', () => {
  share(st.pdfs.filter((x) => !x.main).map((x) => x.file), '是正写真（業者さんごと）');
});

async function share(files, title) {
  try { await navigator.share({ files, title }); } catch (e) {
    if (e && e.name !== 'AbortError') toast('共有できませんでした。「保存」をためしてください', 4000);
  }
}

/* ================= 設定 ================= */
function renderSettings() {
  const wheelCount = S.trades.filter((t) => t.wheel).length;
  $('#trade-rows').innerHTML = S.trades.map((t, i) => `
    <div class="trow" data-i="${i}">
      <input type="color" value="${t.color}" data-k="color" aria-label="${esc(t.name)}の色">
      <input type="text" value="${esc(t.name)}" data-k="name" maxlength="20" aria-label="業者さんの名前">
      <label><input type="checkbox" data-k="wheel" ${t.wheel ? 'checked' : ''} ${!t.wheel && wheelCount >= MAX_WHEEL ? 'disabled' : ''}>輪に出す</label>
      <button class="ib" type="button" data-mv="-1" ${i === 0 ? 'disabled' : ''} aria-label="上へ">↑</button>
      <button class="ib" type="button" data-mv="1" ${i === S.trades.length - 1 ? 'disabled' : ''} aria-label="下へ">↓</button>
      <button class="ib" type="button" data-del aria-label="消す">✕</button>
    </div>`).join('');
  document.querySelectorAll('input[name=fit]').forEach((r) => { r.checked = r.value === S.fit; });
  document.querySelectorAll('input[name=dateMode]').forEach((r) => { r.checked = r.value === S.dateMode; });
  $('#fixed-date').value = S.fixedDate || '';
  $('#legend').checked = S.legend;
}

function saveS(rerender = true) {
  S = normalizeSettings(S);
  saveSettings(store, S);
  st.pdfs = null;
  if (rerender) renderSettings();
}

$('#trade-rows').addEventListener('input', (e) => {
  const row = e.target.closest('.trow');
  if (!row) return;
  const t = S.trades[+row.dataset.i], k = e.target.dataset.k;
  if (k === 'color') t.color = e.target.value.toLowerCase();
  if (k === 'name') t.name = e.target.value;
  if (k === 'wheel') t.wheel = e.target.checked;
  saveS(k === 'wheel');
});
$('#trade-rows').addEventListener('change', (e) => { if (e.target.dataset.k === 'name') saveS(); });
$('#trade-rows').addEventListener('click', (e) => {
  const row = e.target.closest('.trow');
  if (!row) return;
  const i = +row.dataset.i;
  if (e.target.dataset.mv) {
    const j = i + +e.target.dataset.mv;
    [S.trades[i], S.trades[j]] = [S.trades[j], S.trades[i]];
    saveS();
  } else if (e.target.hasAttribute('data-del')) {
    if (S.trades.length <= 1) { toast('業者さんは1つ以上必要です'); return; }
    if (!confirm(`「${S.trades[i].name}」を消しますか？（もう仕分けた写真の色はそのまま残ります）`)) return;
    const t = S.trades[i];
    st.photos.forEach((p) => { p.marks = p.marks.map((m) => (m.id === t.id ? { id: t.id, name: t.name, color: t.color } : m)); });
    S.trades.splice(i, 1);
    saveS();
  }
});
document.addEventListener('click', (e) => {
  const act = e.target.closest('[data-act]');
  if (!act) return;
  const a = act.dataset.act;
  if (a === 'add') $('#file').click();
  if (a === 'undo') undo();
  if (a === 'pdf') makePdfs();
  if (a === 'clear') {
    if (!st.photos.length || !confirm('取り込んだ写真と仕分けを全部消しますか？')) return;
    st.photos.forEach((p) => URL.revokeObjectURL(p.url));
    Object.assign(st, { photos: [], cur: -1, pick: [], two: false, history: [], pdfs: null });
    location.hash = '#sort';
    route();
  }
  if (a === 'add-trade') {
    const wheelOn = S.trades.filter((t) => t.wheel).length < MAX_WHEEL;
    S.trades.push({ id: `u${Date.now().toString(36)}`, name: '新しい業者さん', color: '#ff8f00', wheel: wheelOn });
    saveS();
    const rows = document.querySelectorAll('.trow input[type=text]');
    rows[rows.length - 1].select();
  }
  if (a === 'reset-trades') {
    if (!confirm('業者さんを最初の8つに戻しますか？')) return;
    S.trades = cloneDefaults().trades;
    saveS();
  }
});
document.querySelectorAll('input[name=fit]').forEach((r) => r.addEventListener('change', () => { S.fit = r.value; saveS(false); }));
document.querySelectorAll('input[name=dateMode]').forEach((r) => r.addEventListener('change', () => {
  S.dateMode = r.value;
  if (r.value === 'fixed' && !S.fixedDate) { S.fixedDate = toYmdInput(new Date()); $('#fixed-date').value = S.fixedDate; }
  saveS(false);
}));
$('#fixed-date').addEventListener('change', (e) => { S.fixedDate = e.target.value; if (S.fixedDate) S.dateMode = 'fixed'; saveS(); });
$('#legend').addEventListener('change', (e) => { S.legend = e.target.checked; saveS(false); });

/* ================= はじめ ================= */
const toYmdInput = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

$('#file').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
$('#h-date').value = toYmdInput(new Date());
try { $('#h-person').value = (store && store.getItem(HEAD_KEY)) || ''; } catch { /* 読めなくても動く */ }
$('#h-person').addEventListener('change', (e) => { try { store && store.setItem(HEAD_KEY, e.target.value.trim()); } catch { /* 保存できなくても動く */ } });
['#h-code', '#h-kind', '#h-date', '#h-person'].forEach((s) => $(s).addEventListener('change', () => { if (st.pdfs) { st.pdfs = null; renderList(); } }));

let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (isView('sort')) renderSort(); }, 120);
});
route();
