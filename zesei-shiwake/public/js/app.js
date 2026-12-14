// 是正写真しわけ：画面の動き。写真はこの端末の中だけで扱い、どこへも送らない。
import { loadSettings, saveSettings, normalizeSettings, cloneDefaults, wheelTrades, resolveMark, textColorOn, MAX_WHEEL, notesOf, parseNotes, COMMON_NOTES } from './trades.js';
import { wedgeIndex, wedgeMidDeg, rayToRect, isFlick, formatDate, parseYmd, labelText, orderForPdf, paginate, cellRects, fitImage, tradeGroups, safeName } from './layout.js';
import { exifDate } from './exif.js';
import { buildPdf } from './pdf.js';
import { putBlob, getBlob, delBlob, putMeta, getMeta, clearAll } from './session.js';
import { markNumbers, markKey, noteText, circled, plansWithPins, fitView, zoomAt, clampView, toPlan, toDisp, fromDisp, rotFor } from './plans.js';

const $ = (s) => document.querySelector(s);
// iPhone で画面全体が拡大されたままになり、図面の画面がはみ出すのを防ぐ（拡大は図面と写真の中だけでする）
{
  const vp = document.querySelector('meta[name=viewport]');
  if (vp && !/maximum-scale/.test(vp.content)) vp.content += ', maximum-scale=1';
}
const store = (() => { try { return window.localStorage; } catch { return null; } })();

let S = loadSettings(store);
const st = {
  photos: [], // {id,url,w,h,date,marks:[{id}|{name,color}],excluded,decided,pin:{plan,x,y}|null}
  plans: [], // 図面 {id,name,url,w,h}
  cur: -1, // しわけ中の写真の番号
  pick: [], // いま選んでいる印（2つ・3つ選ぶときにためる）
  multi: 1, // いくつ選ぶか（2回たたくと2、3回たたくと3）
  history: [], // 1つ戻る用
  loading: 0, loaded: 0,
  pdfs: null, // できたPDF [{name,color,file,count,main}]
};
let seq = 0;

/* ================= 画面の切り替え ================= */
function route() {
  const v = (location.hash || '#sort').slice(1);
  const view = ['sort', 'list', 'setting'].includes(v) ? v : 'sort';
  document.querySelectorAll('[data-view]').forEach((el) => { el.hidden = el.dataset.view !== view; });
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === view));
  if (view === 'sort') { renderSort(); setTimeout(() => toSorter(false), 60); }
  if (view === 'list') renderList();
  if (view === 'setting') renderSettings();
}
window.addEventListener('hashchange', route);

// 確認（ブラウザの小窓は Artifact の中では出ないので、画面の中に出す）
function ask(message, okLabel = 'はい') {
  const d = $('#ask');
  $('#ask-msg').textContent = message;
  $('#ask-ok').textContent = okLabel;
  return new Promise((resolve) => {
    d.addEventListener('close', () => resolve(d.returnValue === 'ok'), { once: true });
    d.returnValue = '';
    if (typeof d.showModal === 'function') d.showModal(); else resolve(false);
  });
}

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
  saveSoon(); // 取り込んだところで残す（まだ1枚も払っていなくても、続きから開けるように）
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
    const id = ++seq;
    putBlob(`p${id}`, blob);
    return { id, url: URL.createObjectURL(blob), w, h, date, marks: [], excluded: false, decided: false, pin: null, note: { tags: [], text: '' } };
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
  if ($('#sorter').hidden) { document.body.classList.remove('sorting'); renderHero(); return; }
  const first = !document.body.classList.contains('sorting');
  document.body.classList.add('sorting');
  if (layout || first || !stage.style.height) sizeStage(); // はじめて写真が出るときも、見えている高さに合わせる
  if (first) setTimeout(() => toSorter(true), 80); // 上の帯を上へずらして、払う画面を大きく見せる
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

// 実際に見えている高さ。Claude のアプリの中では表示領域が画面より縦に長いことがあるので、画面の高さと上の帯の分でおさえる
function viewH() {
  let h = window.innerHeight;
  if (window.visualViewport) h = Math.min(h, window.visualViewport.height);
  if (window.top !== window && screen.height) h = Math.min(h, screen.height - 120);
  return Math.max(420, Math.round(h));
}
// 図面の画面など、画面いっぱいに出すものの下はしを、見えている高さに合わせる
function fitFixed() {
  document.documentElement.style.setProperty('--app-gap', `${Math.max(0, window.innerHeight - viewH())}px`);
}

// 払う画面は、上の帯をスクロールで隠したときに、見える高さいっぱいになるようにする
function sizeStage() {
  const bar = $('.sortbar').offsetHeight + 8, hint = $('#sorter .hint').offsetHeight + 8;
  const h = Math.max(340, Math.min(900, viewH() - bar - hint - 16));
  stage.style.height = `${h}px`;
}

function renderWheel() { drawWheel(stage, wheel, wlabels); }

// 色の輪を描く（しわけ画面と、はじめの画面で使う）
function drawWheel(box, svgEl, labelsEl) {
  const w = box.clientWidth, h = box.clientHeight;
  const trades = wheelTrades(S), n = trades.length;
  svgEl.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const cx = w / 2, cy = h / 2, R = Math.hypot(w, h);
  // 色は外側の帯（額縁）だけに出し、まん中はくり抜く
  const band = bandWidth(w, h), hole = Math.round(band * 0.45);
  let svg = '';
  trades.forEach((t, i) => {
    const a0 = -90 + (360 / n) * i, a1 = a0 + 360 / n;
    let d = `M${cx},${cy}`;
    for (let a = a0; a <= a1 + 0.01; a += Math.min(3, (a1 - a0) / 4)) {
      d += ` L${(cx + R * Math.cos((a * Math.PI) / 180)).toFixed(1)},${(cy + R * Math.sin((a * Math.PI) / 180)).toFixed(1)}`;
    }
    svg += `<path d="${d} Z" fill="${t.color}" data-i="${i}"></path>`;
  });
  const m = `${svgEl.id}-band`;
  svgEl.innerHTML = `<defs><mask id="${m}"><rect width="${w}" height="${h}" fill="#fff"/>`
    + `<rect x="${band}" y="${band}" width="${w - band * 2}" height="${h - band * 2}" rx="${hole}" fill="#000"/></mask></defs>`
    + `<g class="tint">${svg}</g><g class="band" mask="url(#${m})">${svg}</g>`;
  // 名前は帯の中に。左右の帯は縦書き
  // 名前は帯の中に。左右の帯は縦書き。色の区切りの間に入りきらないときは「さん」を省き、それでも長ければ字を小さくする
  const hit = (deg) => { const q = rayToRect(deg, w, h); return { x: cx + q.x, y: cy + q.y }; };
  labelsEl.innerHTML = trades.map((t, i) => {
    const a0 = -90 + (360 / n) * i, a1 = a0 + 360 / n;
    const pt = rayToRect(wedgeMidDeg(i, n), w, h);
    const ex = cx + pt.x, ey = cy + pt.y;
    const side = Math.abs(Math.abs(pt.x) - w / 2) < 0.5; // 左右の縁に当たる
    // この色が縁にかかっている長さ（角をまたぐときは角まで）
    const p0 = hit(a0), p1 = hit(a1);
    let lo, hi;
    if (side) {
      const onSide = (q) => Math.abs(q.x - (ex < cx ? 0 : w)) < 0.5;
      const ys = [p0, p1].map((q) => (onSide(q) ? q.y : q.y < cy ? 0 : h));
      lo = Math.max(band * 0.55, Math.min(...ys)); hi = Math.min(h - band * 0.55, Math.max(...ys));
    } else {
      const onEdge = (q) => Math.abs(q.y - (ey < cy ? 0 : h)) < 0.5;
      const xs = [p0, p1].map((q) => (onEdge(q) ? q.x : q.x < cx ? 0 : w));
      lo = Math.max(band * 0.55, Math.min(...xs)); hi = Math.min(w - band * 0.55, Math.max(...xs));
    }
    const room = Math.max(24, hi - lo - 14);
    let name = t.name, fs = 12;
    const need = (txt, f) => Array.from(txt).length * f * (side ? 1.32 : 1.22);
    if (need(name, fs) > room && /さん$/.test(name)) name = name.replace(/さん$/, '');
    while (fs > 9 && need(name, fs) > room) fs -= 0.5;
    const x = side ? (ex < cx ? band / 2 : w - band / 2) : (lo + hi) / 2;
    const y = side ? (lo + hi) / 2 : (ey < cy ? band / 2 : h - band / 2);
    const tc = textColorOn(t.color);
    return `<span class="wlabel${side ? ' tate' : ''}" data-i="${i}" title="${esc(t.name)}" style="left:${x}px;top:${y}px;font-size:${fs}px;--t:${tc};--s:${tc === '#ffffff' ? 'rgba(0,0,0,.4)' : 'rgba(255,255,255,.6)'}">${esc(name)}</span>`;
  }).join('');
}

// 色の帯の太さ（画面の大きさに合わせる）
function bandWidth(w, h) {
  return Math.round(Math.max(52, Math.min(96, Math.min(w, h) * 0.16)));
}

// はじめの画面：画面の高さいっぱいに色の輪を出す
function renderHero() {
  const hs = $('#hero-stage');
  const top = hs.getBoundingClientRect().top + window.scrollY;
  const rest = viewH() - top - $('.gest').offsetHeight - $('#plan-row').offsetHeight - 40;
  hs.style.height = `${Math.max(340, Math.min(620, rest))}px`;
  drawWheel(hs, $('#hero-wheel'), $('#hero-labels'));
  const hw = $('#hero-wheel');
  if (hw.dataset.shown) hw.classList.add('still');
  else hw.querySelectorAll('path').forEach((p, i) => { p.style.animationDelay = `${i * 45}ms`; });
  hw.dataset.shown = '1';
}

function showCard(p) {
  const w = stage.clientWidth, h = stage.clientHeight;
  const band = bandWidth(w, h);
  const maxW = Math.min(w * 0.6, w - band * 2 - 44), maxH = Math.min(h * 0.5, h - band * 2 - 44);
  const s = Math.min(maxW / p.w, maxH / p.h);
  card.style.width = `${Math.round(p.w * s) + 20}px`;
  card.style.height = `${Math.round(p.h * s) + 20}px`;
  if (cardImg.getAttribute('src') !== p.url) cardImg.src = p.url;
  card.classList.remove('anim');
  card.style.opacity = '1';
  card.style.transform = 'translate(-50%,-50%)';
  const marks = (st.pick.length ? st.pick : p.marks).map((m) => resolveMark(m, S)).filter(Boolean);
  paintFrame(marks, p.excluded && !st.pick.length);
  $('#card-label').innerHTML = p.excluded && !st.pick.length ? `【PDFに入れない】${labelHtml([], dateFor(p))}` : labelHtml(marks, dateFor(p), st.pick.length ? null : allNums().get(p.id), st.pick.length ? null : p.note);
  const mode = $('#card-mode');
  mode.hidden = st.multi < 2;
  if (st.multi > 1) mode.textContent = st.pick.length ? `${st.pick.length + 1}つ目の色へ払う` : `${st.multi}つ選べます：1つ目の色へ払う`;
}

function paintFrame(marks, excluded) {
  const f = frame(marks, excluded);
  card.style.borderColor = f.border;
  card.style.background = f.background;
}

// 枠の色。2つ・3つのときは左から順に同じ幅で塗り分ける
function frame(marks, excluded) {
  const inner = 'linear-gradient(#f4f4f4,#f4f4f4) padding-box';
  if (marks.length > 1) {
    const k = marks.length;
    const stops = marks.map((m, i) => `${m.color} ${((i / k) * 100).toFixed(2)}% ${(((i + 1) / k) * 100).toFixed(2)}%`).join(', ');
    return { border: 'transparent', background: `${inner}, linear-gradient(90deg, ${stops}) border-box` };
  }
  return { border: marks[0] ? marks[0].color : excluded ? '#c8c8c8' : '#ffffff', background: '#f4f4f4' };
}

// 画面に出す【業種】日付。長いときは日付の前で折り返す
function labelHtml(marks, date, nums, note) {
  const d = `<span class="ld">${esc(formatDate(date))}</span>`;
  const nt = noteText(note);
  const n = nt ? `<span class="lnote">${esc(nt)}</span>` : '';
  return marks.length ? `${esc(`【${numbered(marks, nums).join('・')}】`)}${d}${n}` : d + n;
}

// 業者さんの名前に番付を付ける：クロス屋さん①
const numbered = (marks, nums) => marks.map((m, i) => m.name + (nums && nums[i] ? circled(nums[i]) : ''));
const allNums = () => markNumbers(st.photos, S.trades, resolve);

// ---- 指の動き：払う・2回／3回たたく・長押し ----
let drag = null, taps = 0, tapTimer = 0, pressTimer = 0, redoing = false;

card.addEventListener('pointerdown', (e) => {
  if (e.button > 0 || e.target.closest('.czoom')) return;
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
    // たたいた回数を数えて、少し待ってから決める（2回＝2つ、3回＝3つ）
    taps++;
    clearTimeout(tapTimer);
    tapTimer = setTimeout(() => { const n = taps; taps = 0; if (n >= 2) setMulti(Math.min(3, n)); }, 340);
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

function setMulti(n) {
  if (st.pick.length) return; // 1つ目を選んだあとは切り替えない
  st.multi = st.multi === n ? 1 : n; // 同じ回数でもう一度たたくと、1つに戻る
  showCard(curPhoto());
}

function flyAndPick(mark, dx, dy) {
  const p = curPhoto();
  if (!p) return;
  const last = st.pick.length + 1 >= st.multi;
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

// 印を1つ決める。2つ・3つ選ぶときは決まるまでためて、写真を真ん中に戻す。
function pick(mark) {
  const p = curPhoto();
  if (!p) return;
  if (!st.pick.length) st.history.push({ id: p.id, prev: snap(p) });
  const dup = st.pick.some((m) => sameMark(m, mark));
  if (!dup) st.pick.push(mark);
  if (st.pick.length < st.multi) {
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
  commit(p, { marks: [], excluded: true, decided: true, pin: null });
}

function commit(p, next) {
  Object.assign(p, next);
  saveSoon();
  st.pick = []; st.multi = 1; st.pdfs = null; redoing = false;
  if (navigator.vibrate) navigator.vibrate(10);
  st.cur = nextUndecided(st.cur);
  renderSort(false);
  // 図面があれば場所を、なくても（設定で出すなら）補足を、続けて入れてもらう
  if (!p.excluded && (usePlans().length || S.notesAfter)) openPinPick(p, 'sort');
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
  if (st.pick.length) { // 2つ・3つ選ぶ途中なら、選んだ分を取り消すだけ
    st.pick = [];
    const h = st.history.pop();
    if (h) restore(h);
    renderSort(false);
    return;
  }
  const h = st.history.pop();
  if (!h) return;
  restore(h);
  st.multi = 1; st.pdfs = null;
  redoing = true;
  saveSoon();
  renderSort(false);
}

function restore(h) {
  const i = st.photos.findIndex((x) => x.id === h.id);
  if (i < 0) return;
  Object.assign(st.photos[i], h.prev);
  st.cur = i;
}

const snap = (p) => ({ marks: p.marks.slice(), excluded: p.excluded, decided: p.decided, pin: p.pin ? { ...p.pin } : null, note: { tags: p.note.tags.slice(), text: p.note.text } });
const sameMark = (a, b) => (a.id && b.id ? a.id === b.id : !a.id && !b.id && a.name === b.name && a.color === b.color);

/* ================= 長押し：名前と色を別々に選ぶ ================= */
const sheet = $('#sheet');
const EXTRA_COLORS = ['#e53935', '#ff8f00', '#ff6fa5', '#00897b', '#1e88e5', '#795548', '#222222'];
let sel = { id: null, name: '', color: '' };

function openSheet() {
  const p = curPhoto();
  if (!p) return;
  snapBack();
  const first = st.pick[0] && st.multi < 2 ? st.pick[0] : null;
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
  if (v === 'exclude') { st.pick = []; st.multi = 1; excludeCurrent(); return; }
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

  listNums = allNums();
  renderPlanOverview();
  const groups = [];
  groups.push(...tradeGroups(ps.filter((p) => p.decided), S.trades, resolve));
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

let listNums = new Map();
function thumb(p) {
  const marks = p.marks.map(resolve).filter(Boolean);
  const f = frame(marks, p.excluded);
  return `<button type="button" class="thumb${p.excluded ? ' out' : ''}" data-id="${p.id}" style="border:8px solid ${f.border};background:${f.background}">
    <img src="${p.url}" alt="" loading="lazy"><span class="tl">${labelHtml(marks, dateFor(p), listNums.get(p.id), p.note)}</span></button>`;
}

$('#groups').addEventListener('click', (e) => {
  const b = e.target.closest('.thumb');
  if (!b) return;
  const i = st.photos.findIndex((p) => String(p.id) === b.dataset.id);
  if (i < 0) return;
  const p = st.photos[i];
  if (p.decided && !p.excluded) { openPinPick(p, 'list'); return; }
  resortPhoto(i);
});

// 仕分けからやり直す
function resortPhoto(i) {
  st.cur = i; st.pick = []; st.multi = 1; redoing = true;
  location.hash = '#sort';
}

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
    const nums = allNums();
    const colorsOf = (p) => p.marks.map(resolve).filter(Boolean).map((m) => m.color);
    jobs.forEach((j) => {
      // 全部入り：1つ目の業者さんの番号と、全部の色／業者さんごと：その業者さんの番号と色
      const info = j.main
        ? (p) => ({ no: (nums.get(p.id) || [])[0], colors: colorsOf(p) })
        : (p) => {
          const i = p.marks.findIndex((m) => markKey(m, S.trades, resolve) === j.key);
          return { no: (nums.get(p.id) || [])[i], colors: [j.color] };
        };
      j.plans = plansWithPins(usePlans(), j.photos, info);
    });
    const pagesTotal = jobs.reduce((n, j) => n + j.plans.length + Math.ceil(j.photos.length / 16), 0);
    let done = 0;
    const tick = () => toast(`PDFを作っています… ${done} / ${pagesTotal} ページ`, 0);
    tick();
    const out = [];
    for (const j of jobs) {
      const pages = [];
      const chunks = paginate(j.photos, 16);
      const all = j.plans.length + chunks.length;
      // 最初のページに、印の付いた図面（業者さんごとのPDFでは、その業者さんの印だけ）
      for (let i = 0; i < j.plans.length; i++) {
        pages.push(await renderPlanPage(j.plans[i], { head, trade: j.main ? null : j.name, page: i + 1, pages: all }));
        done++; tick();
      }
      for (let i = 0; i < chunks.length; i++) {
        pages.push(await renderPage(chunks[i], { head, trade: j.main ? null : j.name, page: j.plans.length + i + 1, pages: all, nums }));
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

async function renderPage(photos, { head, trade, page, pages, nums }) {
  const c = document.createElement('canvas');
  c.width = PAGE.W; c.height = PAGE.H;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, PAGE.W, PAGE.H);
  const M = 44, TOP = 132;
  const usedTrades = legendItems(photos);
  const BOTTOM = S.legend && usedTrades.length ? 96 : M;

  pageHead(g, `是正写真　${head.kind}${trade ? `　【${trade}】` : ''}`, head, page, pages);

  // ---- 写真 ----
  const cells = cellRects({ pageW: PAGE.W, pageH: PAGE.H, cols: 4, rows: 4, margin: M, gap: 22, top: TOP, bottom: BOTTOM });
  for (let i = 0; i < photos.length; i++) {
    await drawCell(g, photos[i], cells[i], nums && nums.get(photos[i].id));
  }

  if (S.legend && usedTrades.length) drawLegend(g, usedTrades, M);

  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
  c.width = c.height = 0;
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), width: PAGE.W, height: PAGE.H };
}

// ページの上（題・物件・日付・担当・ページ）
function pageHead(g, title, head, page, pages) {
  const M = 44;
  g.fillStyle = '#272727'; g.textBaseline = 'alphabetic';
  g.font = `700 50px ${FONT}`;
  g.fillText(title, M, 84);
  g.font = `500 32px ${FONT}`; g.textAlign = 'right';
  const right = [head.code && `物件 ${head.code}`, head.date && formatDate(head.date), head.person && `担当 ${head.person}`, pages > 1 && `${page} / ${pages}`]
    .filter(Boolean).join('　　');
  g.fillText(right, PAGE.W - M, 82);
  g.textAlign = 'left';
  g.fillStyle = '#f7890a'; g.fillRect(M, 106, PAGE.W - M * 2, 5);
}

// 色の見本（ページの下）
function drawLegend(g, items, M) {
  let x = M;
  const y = PAGE.H - 44;
  g.font = `700 30px ${FONT}`; g.textBaseline = 'middle';
  for (const t of items) {
    g.fillStyle = t.color; roundRect(g, x, y - 18, 36, 36, 8); g.fill();
    g.fillStyle = '#272727'; g.fillText(t.name, x + 48, y + 1);
    x += 48 + g.measureText(t.name).width + 44;
  }
  g.textBaseline = 'alphabetic';
}

// 図面のページ：図面をできるだけ大きく入れ、番号入りの色の丸を描く
async function renderPlanPage({ plan, pins }, { head, trade, page, pages }) {
  const c = document.createElement('canvas');
  c.width = PAGE.W; c.height = PAGE.H;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, PAGE.W, PAGE.H);
  const M = 44, TOP = 132;
  const ps = pins.map((p) => st.photos.find((x) => x.id === p.id)).filter(Boolean);
  const used = legendItems(ps).filter((t) => !trade || t.name === trade); // 業者さんごとのPDFは、その業者さんだけ
  const BOTTOM = S.legend && used.length ? 96 : M;
  pageHead(g, `是正写真　${head.kind}　図面 ${plan.name}${trade ? `　【${trade}】` : ''}`, head, page, pages);
  const box = { x: M, y: TOP, w: PAGE.W - M * 2, h: PAGE.H - TOP - BOTTOM };
  const img = await loadImg(plan.url);
  const f = fitImage(img.naturalWidth, img.naturalHeight, box, 'contain');
  g.drawImage(img, f.dx, f.dy, f.dw, f.dh);
  g.strokeStyle = '#e6e6e6'; g.lineWidth = 2; g.strokeRect(f.dx, f.dy, f.dw, f.dh);
  const r = Math.max(18, Math.min(28, Math.min(f.dw, f.dh) * 0.018));
  for (const p of pins) drawPinCanvas(g, f.dx + p.x * f.dw, f.dy + p.y * f.dh, r, p.colors.length ? p.colors : ['#888888'], p.no);
  if (S.legend && used.length) drawLegend(g, used, M);
  const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.88));
  c.width = c.height = 0;
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), width: PAGE.W, height: PAGE.H };
}

// 番号入りの色の丸（2つ・3つのときは色を分けて塗る）
function drawPinCanvas(g, x, y, r, colors, no) {
  g.save();
  g.shadowColor = 'rgba(0,0,0,.3)'; g.shadowBlur = r * 0.4; g.shadowOffsetY = r * 0.12;
  g.beginPath(); g.arc(x, y, r + r * 0.16, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill();
  g.restore();
  const k = colors.length;
  colors.forEach((col, i) => {
    g.beginPath(); g.moveTo(x, y);
    g.arc(x, y, r, -Math.PI / 2 + (Math.PI * 2 * i) / k, -Math.PI / 2 + (Math.PI * 2 * (i + 1)) / k);
    g.closePath(); g.fillStyle = col; g.fill();
  });
  const t = String(no);
  g.font = `700 ${Math.round(r * (t.length > 1 ? 1.0 : 1.15))}px Poppins, ${FONT}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = r * 0.18; g.strokeStyle = 'rgba(0,0,0,.35)'; g.strokeText(t, x, y + r * 0.06);
  g.fillStyle = '#ffffff'; g.fillText(t, x, y + r * 0.06);
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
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

async function drawCell(g, p, cell, no) { // no：印ごとの番付
  const marks = p.marks.map(resolve).filter(Boolean);
  const ft = Math.round(Math.min(cell.w, cell.h) * 0.05);
  g.save();
  roundRect(g, cell.x, cell.y, cell.w, cell.h, 14); g.clip();
  g.fillStyle = marks[0].color; g.fillRect(cell.x, cell.y, cell.w, cell.h);
  for (let i = 1; i < marks.length; i++) { // 2つ・3つのときは左から同じ幅で塗り分ける
    g.fillStyle = marks[i].color;
    g.fillRect(cell.x + (cell.w * i) / marks.length, cell.y, cell.w / marks.length + 1, cell.h);
  }
  g.restore();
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
  const names = numbered(marks, no);
  const one = labelText(names, dateFor(p));
  const maxW = inner.w - 40;
  let fs = Math.round(inner.h * 0.08);
  g.font = `700 ${fs}px ${FONT}`;
  // 1行に入らなければ、【業種】と日付の2行にする
  const lines = g.measureText(one).width <= maxW ? [one] : [`【${names.join('・')}】`, formatDate(dateFor(p))];
  const widest = () => Math.max(...lines.map((l) => g.measureText(l).width));
  while (fs > 14 && widest() > maxW) { fs -= 1; g.font = `700 ${fs}px ${FONT}`; }
  // 補足は【業種】の下の行に（入りきらなければ2行まで、それより長いと「…」）
  const nt = noteText(p.note);
  if (nt) lines.push(...wrapText(g, nt, maxW, 2));
  const tw = widest(), pad = Math.round(fs * 0.4), lh = Math.round(fs * 1.25);
  g.fillStyle = 'rgba(255,255,255,.93)';
  roundRect(g, inner.x + 8, inner.y + 8, tw + pad * 2, lh * lines.length + pad * 0.9, 8); g.fill();
  g.fillStyle = '#111111'; g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, inner.x + 8 + pad, inner.y + 8 + pad * 0.45 + lh * (i + 0.5) + 1));
  g.textBaseline = 'alphabetic';
}

function wrapText(g, text, maxW, maxLines) {
  const out = [];
  let cur = '';
  for (const ch of Array.from(text)) {
    if (g.measureText(cur + ch).width > maxW && cur) {
      out.push(cur); cur = ch;
      if (out.length === maxLines) break;
    } else cur += ch;
  }
  if (out.length < maxLines && cur) out.push(cur);
  else if (out.length === maxLines && (cur || out.join('').length < Array.from(text).length)) {
    let last = out[maxLines - 1];
    while (last && g.measureText(last + '…').width > maxW) last = last.slice(0, -1);
    out[maxLines - 1] = last + '…';
  }
  return out;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

function sizeText(n) {
  return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
}

// Artifact（claude.ai）の中で開いたときだけ使える「保存」
let dl = null;
if (window.claude && typeof window.claude.use === 'function') {
  window.claude.use('downloads').then((d) => { dl = d; if (st.pdfs) renderPdfOut(); }).catch(() => { dl = null; });
}

function canShare(files) {
  try { return !!(navigator.canShare && navigator.canShare({ files })); } catch { return false; }
}

function renderPdfOut() {
  const box = $('#pdf-out');
  box.hidden = !st.pdfs;
  if (!st.pdfs) return;
  $('#pdf-list').innerHTML = st.pdfs.map((x, i) => {
    const btns = dl
      ? `<button class="btn${x.main ? '-primary' : ''} btn-sm" type="button" data-save="${i}">保存・共有</button>`
      : `${canShare([x.file]) ? `<button class="btn${x.main ? '-primary' : ''} btn-sm" type="button" data-share="${i}">共有</button>` : ''}
         <a class="btn btn-sm" href="${x.url}" download="${esc(x.file.name)}">保存</a>`;
    return `
    <div class="prow${x.main ? ' main' : ''}">
      <i class="sw" style="background:${x.main ? 'var(--grad-orange)' : x.color}"></i>
      <span class="pn">${esc(x.name)}<small>${x.count} 枚・${sizeText(x.file.size)}</small></span>
      ${btns}
    </div>`;
  }).join('');
  const each = st.pdfs.filter((x) => !x.main);
  $('#share-each').textContent = dl ? '業者さんごとのPDFを順に保存・共有' : '業者さんごとのPDFをまとめて共有';
  $('#share-each').hidden = !(each.length > 1 && (dl || canShare(each.map((x) => x.file))));
}

$('#pdf-list').addEventListener('click', (e) => {
  const d = e.target.dataset || {};
  if (d.save != null) { saveOne(st.pdfs[+d.save]); return; }
  if (d.share == null) return;
  const x = st.pdfs[+d.share];
  share([x.file], x.main ? '是正写真' : `是正写真（${x.name}）`);
});
$('#share-each').addEventListener('click', async () => {
  const each = st.pdfs.filter((x) => !x.main);
  if (!dl) { share(each.map((x) => x.file), '是正写真（業者さんごと）'); return; }
  for (const x of each) { if (!(await saveOne(x))) break; } // 1つずつ確かめてもらう。やめたらそこで止める
});

// 1つ保存する。保存できたら true
async function saveOne(x) {
  try {
    await dl.save({ filename: x.file.name, data: x.file });
    toast(`保存しました：${x.name}`, 1800);
    return true;
  } catch (e) {
    const code = e && e.code;
    if (code === 'declined') return false;
    if (code === 'rate_limited') toast('少し待ってから、もう一度押してください', 3000);
    else if (code === 'host_unavailable') toast('このアプリでは保存できません。ブラウザかパソコンで開いてください', 5000);
    else toast('保存できませんでした', 3000);
    return false;
  }
}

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
      <input type="text" class="tnotes" value="${esc(notesOf(t).join('、'))}" data-k="notes" aria-label="${esc(t.name)}の補足の言葉" placeholder="補足の言葉（、で区切る）">
    </div>`).join('');
  document.querySelectorAll('input[name=fit]').forEach((r) => { r.checked = r.value === S.fit; });
  document.querySelectorAll('input[name=dateMode]').forEach((r) => { r.checked = r.value === S.dateMode; });
  $('#fixed-date').value = S.fixedDate || '';
  $('#legend').checked = S.legend;
  $('#notes-after').checked = S.notesAfter;
  document.querySelectorAll('input[name=planRotate]').forEach((r) => { r.checked = r.value === S.planRotate; });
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
  if (k === 'notes') { t.notes = parseNotes(e.target.value); saveS(false); return; }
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
    const t = S.trades[i];
    ask(`「${t.name}」を消しますか？（もう仕分けた写真の色はそのまま残ります）`, '消す').then((ok) => {
      if (!ok) return;
      st.photos.forEach((p) => { p.marks = p.marks.map((m) => (m.id === t.id ? { id: t.id, name: t.name, color: t.color } : m)); });
      S.trades.splice(S.trades.indexOf(t), 1);
      saveS();
    });
  }
});
document.addEventListener('click', (e) => {
  const act = e.target.closest('[data-act]');
  if (!act) return;
  const a = act.dataset.act;
  if (a === 'add') $('#file').click();
  if (a === 'plans') openPlans();
  if (a === 'undo') undo();
  if (a === 'pdf') makePdfs();
  if (a === 'clear') {
    if (!st.photos.length) return;
    ask('取り込んだ写真と仕分けを全部消しますか？', '全部消す').then((ok) => {
      if (!ok) return;
      st.photos.forEach((p) => URL.revokeObjectURL(p.url));
      st.photos.forEach((p) => delBlob(`p${p.id}`));
      Object.assign(st, { photos: [], cur: -1, pick: [], multi: 1, history: [], pdfs: null });
      saveSoon();
      location.hash = '#sort';
      route();
    });
  }
  if (a === 'add-trade') {
    const wheelOn = S.trades.filter((t) => t.wheel).length < MAX_WHEEL;
    S.trades.push({ id: `u${Date.now().toString(36)}`, name: '新しい業者さん', color: '#ff8f00', wheel: wheelOn, notes: COMMON_NOTES.slice() });
    saveS();
    const rows = document.querySelectorAll('.trow input[type=text]');
    rows[rows.length - 1].select();
  }
  if (a === 'reset-trades') {
    ask('業者さんを最初の11に戻しますか？', '戻す').then((ok) => {
      if (!ok) return;
      S.trades = cloneDefaults().trades;
      saveS();
    });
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
$('#notes-after').addEventListener('change', (e) => { S.notesAfter = e.target.checked; saveS(false); });
document.querySelectorAll('input[name=planRotate]').forEach((r) => r.addEventListener('change', () => { S.planRotate = r.value; saveS(false); }));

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

/* ================= 3本線：使い方と安全 ================= */
const help = $('#help'), helpBtn = $('#help-button'), helpBack = $('#help-backdrop');
function openHelp(open) {
  help.classList.toggle('open', open);
  help.setAttribute('aria-hidden', String(!open));
  help.inert = !open;
  helpBack.hidden = !open;
  helpBtn.setAttribute('aria-expanded', String(open));
  document.body.classList.toggle('list-drawer-open', open);
  if (open) $('#help-close').focus(); else helpBtn.focus();
}
helpBtn.addEventListener('click', () => openHelp(true));
$('#help-close').addEventListener('click', () => openHelp(false));
helpBack.addEventListener('click', () => openHelp(false));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && help.classList.contains('open')) openHelp(false); });
// 目次は、画面を切り替えずにメニューの中で動かす
$('.help-toc').addEventListener('click', (e) => {
  const a = e.target.closest('a');
  if (!a) return;
  e.preventDefault();
  const to = help.querySelector(a.getAttribute('href'));
  if (to) help.scrollTo({ top: to.offsetTop - 12, behavior: 'smooth' });
});

/* ================= ？：使い方の動画 ================= */
const VIDEOS = [
  { file: '01', title: 'はじめての仕分け', note: '写真を選んで、色の方へ払う' },
  { file: '02', title: '2つ・3つ選ぶ・長押し', note: '何人かの業者さん、ほかの業者さん' },
  { file: '03', title: 'PDFを作って送る', note: '一覧で確かめて、保存・共有' },
  { file: '04', title: '設定を変える', note: '名前・色・並び、PDFの設定' },
];
let vidIndex = 0;
$('#vid-list').innerHTML = VIDEOS.map((v, i) => `
  <button class="vid-card" type="button" data-v="${i}">
    <span class="pv"><img src="videos/${v.file}.jpg" alt="" loading="lazy"><i></i></span>
    <span class="no">${i + 1} / ${VIDEOS.length}</span>
    <b>${esc(v.title)}</b><small>${esc(v.note)}</small>
  </button>`).join('');
$('#vid-open').addEventListener('click', () => {
  const list = $('#vid-list'), open = list.hidden;
  list.hidden = !open;
  $('#vid-open').setAttribute('aria-expanded', String(open));
});
$('#vid-list').addEventListener('click', (e) => {
  const b = e.target.closest('.vid-card');
  if (b) playVideo(+b.dataset.v);
});
function playVideo(i) {
  vidIndex = (i + VIDEOS.length) % VIDEOS.length;
  const v = VIDEOS[vidIndex], el = $('#vp-video');
  $('#vp-title').textContent = `${vidIndex + 1}. ${v.title}`;
  el.poster = `videos/${v.file}.jpg`;
  el.src = `videos/${v.file}.mp4`;
  const d = $('#vid-player');
  if (!d.open && typeof d.showModal === 'function') d.showModal();
  el.play().catch(() => { /* 自動で始まらないときは、再生ボタンを押してもらう */ });
}
$('#vp-close').addEventListener('click', () => $('#vid-player').close());
$('#vid-player').addEventListener('close', () => { const el = $('#vp-video'); el.pause(); });
$('#vp-prev').addEventListener('click', () => playVideo(vidIndex - 1));
$('#vp-next').addEventListener('click', () => playVideo(vidIndex + 1));
$('#vp-video').addEventListener('ended', () => { if (vidIndex < VIDEOS.length - 1) playVideo(vidIndex + 1); });

/* ================= 図面 ================= */
const PLAN_MAX = 3000; // 図面を絵にするときの長い辺（細かい線も読めるように）
let planSeq = 0, pdfjsLib = null;

async function loadPdfjs() {
  if (pdfjsLib) return pdfjsLib;
  const base = new URL('vendor/pdfjs/', document.baseURI).href;
  pdfjsLib = await import(base + 'pdf.min.mjs');
  pdfjsLib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
  return pdfjsLib;
}

// 使う図面（図面の画面で選んだもの）
const usePlans = () => st.plans.filter((pl) => pl.use);
let planFileNo = 0;

// 図面の名前は「5ページ」のように短くする（ファイル名にはお施主様のお名前が入っていることがあるので使わない）
function planName(base) {
  let name = base, k = 2;
  while (st.plans.some((pl) => pl.name === name)) name = `${base}（${k++}）`;
  return name;
}

// 図面のまわりの白い余白を切る（線のある範囲だけ残すと、画面にもPDFにも大きく出る）
function cropWhite(cv) {
  const { width: w, height: h } = cv;
  const d = cv.getContext('2d').getImageData(0, 0, w, h).data;
  const dark = (i) => d[i] < 225 || d[i + 1] < 225 || d[i + 2] < 225;
  let top = -1, bottom = -1, left = w, right = -1;
  for (let y = 0; y < h; y += 2) {
    let any = false;
    for (let x = 0; x < w; x += 2) {
      if (dark((y * w + x) * 4)) { any = true; if (x < left) left = x; if (x > right) right = x; }
    }
    if (any) { if (top < 0) top = y; bottom = y; }
  }
  if (top < 0) return cv;
  const pad = Math.round(Math.max(w, h) * 0.012);
  const x0 = Math.max(0, left - pad), y0 = Math.max(0, top - pad);
  const cw = Math.min(w, right + pad + 2) - x0, ch = Math.min(h, bottom + pad + 2) - y0;
  if (cw * ch > w * h * 0.95) return cv; // ほとんど余白がない
  const out = document.createElement('canvas');
  out.width = cw; out.height = ch;
  out.getContext('2d').drawImage(cv, x0, y0, cw, ch, 0, 0, cw, ch);
  cv.width = cv.height = 0;
  return out;
}

async function canvasToPlan(cv, name, use) {
  cv = cropWhite(cv);
  const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.9));
  const plan = { id: `pl${++planSeq}`, name: planName(name), use, url: URL.createObjectURL(blob), w: cv.width, h: cv.height };
  putBlob(plan.id, blob);
  cv.width = cv.height = 0;
  return plan;
}

async function addPlanFiles(files) {
  const list = [...files];
  if (!list.length) return;
  let failed = 0;
  for (const f of list) {
    planFileNo++;
    try {
      if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
        toast('図面を読み込み中…', 0);
        const pdfjs = await loadPdfjs();
        const doc = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false }).promise;
        for (let i = 1; i <= doc.numPages; i++) {
          toast(`図面を読み込み中… ${i} / ${doc.numPages} ページ`, 0);
          const pg = await doc.getPage(i);
          const v1 = pg.getViewport({ scale: 1 });
          const vp = pg.getViewport({ scale: PLAN_MAX / Math.max(v1.width, v1.height) });
          const cv = document.createElement('canvas');
          cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
          const g = cv.getContext('2d');
          g.fillStyle = '#ffffff'; g.fillRect(0, 0, cv.width, cv.height);
          await pg.render({ canvasContext: g, viewport: vp }).promise;
          // 何ページもあるPDFは、はじめは選ばずに入れる（使う図面だけ選んでもらう）。1ページだけなら選んでおく
          st.plans.push(await canvasToPlan(cv, `${i}ページ`, doc.numPages === 1));
        }
        doc.destroy();
      } else {
        const src = URL.createObjectURL(f);
        try {
          const img = await loadImg(src);
          const k = Math.min(1, PLAN_MAX / Math.max(img.naturalWidth, img.naturalHeight));
          const cv = document.createElement('canvas');
          cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
          cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
          st.plans.push(await canvasToPlan(cv, `図面${planFileNo}`, true));
        } finally { URL.revokeObjectURL(src); }
      }
    } catch (e) {
      console.error(e);
      failed++;
    }
  }
  st.pdfs = null;
  $('#toast').hidden = true;
  if (failed) toast(`読めない図面が ${failed} 件ありました`, 4000);
  else toast(usePlans().length ? `図面が ${st.plans.length} 枚になりました` : '使う図面をたたいて選んでください', 2400);
  renderPlans();
}

function openPlans() {
  renderPlans();
  const d = $('#plans-dlg');
  if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
}

function renderPlans() {
  saveSoon();
  $('#plan-items').innerHTML = st.plans.length ? st.plans.map((pl) => `
    <button type="button" class="plan-item${pl.use ? ' on' : ''}" data-pick="${pl.id}" aria-pressed="${pl.use}">
      <img src="${pl.url}" alt=""><span class="pn">${esc(pl.name)}</span><i class="pick" aria-hidden="true">${pl.use ? '✓' : ''}</i></button>`).join('')
    : '<p class="plan-empty">まだ図面がありません。「図面を足す」から、PDFか図面の写真を選んでください。</p>';
  const n = usePlans().length, all = st.plans.length;
  $('#plan-count').textContent = all ? `使う図面 ${n} / ${all} 枚` : '';
  $('#plan-clear').hidden = !all;
  $('#plan-row').classList.toggle('has', n > 0);
  $('#plan-row-t').textContent = n ? `図面 ${n} 枚を使います` : all ? '使う図面を選んでください' : '図面を入れる（PDF・画像）';
  $('#plan-row-s').textContent = n ? '写真を払ったあと、図面に場所を付けます。たたくと選び直せます' : all ? `入れた図面 ${all} 枚から、使うものをたたいて選びます` : '先に入れておくと、写真を払ったあと図面に場所を付けられます';
  $('#plans-btn').textContent = n ? `図面 ${n}` : '図面';
  if (isView('list')) renderList();
  if (isView('sort') && !st.photos.length) renderHero();
}

$('#plan-add').addEventListener('click', () => $('#plan-file').click());
$('#plan-file').addEventListener('change', (e) => { addPlanFiles(e.target.files); e.target.value = ''; });
$('#plans-close').addEventListener('click', () => $('#plans-dlg').close());
// たたいて選ぶ・はずす
$('#plan-items').addEventListener('click', (e) => {
  const b = e.target.closest('[data-pick]');
  if (!b) return;
  const pl = st.plans.find((x) => x.id === b.dataset.pick);
  const pinned = st.photos.filter((p) => p.pin && p.pin.plan === pl.id);
  const off = () => { pl.use = false; pinned.forEach((p) => { p.pin = null; }); st.pdfs = null; renderPlans(); };
  if (!pl.use) { pl.use = true; st.pdfs = null; renderPlans(); return; }
  if (!pinned.length) { off(); return; }
  ask(`「${pl.name}」をはずしますか？（この図面に付けた場所 ${pinned.length} 件も消えます）`, 'はずす').then((ok) => { if (ok) off(); });
});
// 別の物件にするときなど：入れた図面を全部消す
$('#plan-clear').addEventListener('click', () => {
  ask('入れた図面を全部消しますか？（図面に付けた場所も消えます）', '全部消す').then((ok) => {
    if (!ok) return;
    st.photos.forEach((p) => { p.pin = null; });
    st.plans.forEach((pl) => { URL.revokeObjectURL(pl.url); delBlob(pl.id); });
    st.plans = []; st.pdfs = null;
    renderPlans();
  });
});

// ---- 払ったあと：図面に場所を付ける ----
const pp = { photo: null, plan: null, v: null, ptrs: new Map(), start: null, pinch: null };
const ppView = $('#pp-view'), ppLayer = $('#pp-layer'), ppImg = $('#pp-img');

function openPinPick(p, from = 'sort') {
  pp.photo = p; pp.from = from;
  const marks = p.marks.map(resolve).filter(Boolean);
  const nums = allNums().get(p.id) || [];
  $('#pp-photo img').src = p.url;
  $('#pp-chip').innerHTML = `${pinHtml(marks.map((m) => m.color), nums[0], 'chip')}${esc(numbered(marks, nums).join('・'))}`;
  const hasPlan = usePlans().length > 0;
  $('#pinpick').classList.toggle('noplan', !hasPlan);
  $('#pp-title').textContent = hasPlan ? '補足を選んで、場所をタップ' : '補足を選ぶ';
  $('#pp-resort').hidden = from !== 'list';
  // 図面があるときは、場所をタップした時点で閉じる。このボタンは場所を付けないときだけ
  $('#pp-done').textContent = hasPlan ? (p.pin ? '場所はそのままで閉じる' : '場所なしで進む') : '決める';
  // 補足：選んだ業者さんの言葉をまとめて並べる（前に選んだ言葉も出す）
  const words = [];
  for (const m of p.marks) {
    const t = m.id && S.trades.find((x) => x.id === m.id);
    for (const w of (t ? notesOf(t) : COMMON_NOTES)) if (!words.includes(w)) words.push(w);
  }
  for (const w of p.note.tags) if (!words.includes(w)) words.push(w);
  pp.tags = new Set(p.note.tags);
  pp.words = words;
  drawTags();
  $('#pp-text').value = p.note.text;
  toTop();
  $('#pinpick').hidden = false;
  document.body.classList.add('list-drawer-open');
  $('#pp-unpin').hidden = !p.pin;
  if (hasPlan) {
    const ups = usePlans();
    const start = (p.pin && ups.find((x) => x.id === p.pin.plan)) || pp.plan && ups.find((x) => x.id === pp.plan.id) || ups[0];
    showPlan(start);
  }
}

function drawTags() {
  $('#pp-tags').innerHTML = pp.words.map((w) =>
    `<button type="button" data-tag="${esc(w)}" class="${pp.tags.has(w) ? 'on' : ''}">${esc(w)}</button>`).join('');
}

// 払う画面を上の帯の下までスクロールする（Claude のアプリの中でも外側ごと動く）
function toSorter(smooth) {
  if (!isView('sort') || $('#sorter').hidden) return;
  $('#sorter').scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
}
// 画面いっぱいに出すもの（図面・写真を大きく見る）は、アプリの一番上から見えるようにする
function toTop() {
  window.scrollTo(0, 0);
  document.documentElement.scrollIntoView({ block: 'start' });
}

function closePinPick() {
  $('#pinpick').hidden = true;
  if (pp.from !== 'list') setTimeout(() => toSorter(false), 30);
  document.body.classList.remove('list-drawer-open');
  const from = pp.from;
  pp.photo = null;
  if (from === 'list') renderList(); else renderSort(false);
}

// 決める：補足を写真に入れて閉じる（場所はタップしたときに入っている）
function finishPinPick() {
  const p = pp.photo;
  if (p) {
    p.note = { tags: pp.words.filter((w) => pp.tags.has(w)), text: $('#pp-text').value.trim() };
    st.pdfs = null;
    saveSoon();
  }
  closePinPick();
}

$('#pp-tags').addEventListener('click', (e) => {
  const w = e.target.dataset && e.target.dataset.tag;
  if (w == null) return;
  if (pp.tags.has(w)) pp.tags.delete(w); else pp.tags.add(w);
  e.target.classList.toggle('on', pp.tags.has(w));
});
$('#pp-done').addEventListener('click', finishPinPick);
// 戻る：払ったところから取り消して、その写真に戻る（一覧から開いたときは何も変えずに閉じる）
$('#pp-back').addEventListener('click', () => {
  const from = pp.from;
  closePinPick();
  if (from !== 'list') undo();
});
$('#pp-text').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); finishPinPick(); } });
$('#pp-unpin').addEventListener('click', () => {
  if (!pp.photo) return;
  pp.photo.pin = null; st.pdfs = null; saveSoon();
  $('#pp-unpin').hidden = true;
  drawPins();
});
$('#pp-resort').addEventListener('click', () => {
  const p = pp.photo;
  finishPinPick();
  const i = st.photos.indexOf(p);
  if (i >= 0) resortPhoto(i);
});

// 回した図面の絵（一度作ったら取っておく）
async function rotatedUrl(plan, rot) {
  plan.rot = plan.rot || {};
  if (plan.rot[rot]) return plan.rot[rot];
  const img = await loadImg(plan.url);
  const c = document.createElement('canvas');
  c.width = plan.h; c.height = plan.w;
  const g = c.getContext('2d');
  if (rot === 'cw') { g.translate(plan.h, 0); g.rotate(Math.PI / 2); } else { g.translate(0, plan.w); g.rotate(-Math.PI / 2); }
  g.drawImage(img, 0, 0);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
  c.width = c.height = 0;
  return (plan.rot[rot] = URL.createObjectURL(blob));
}

// はじめの見え方：図面の横幅を画面の横幅より少し大きく（はしの表題欄が少し切れるくらい）。全体は「全体」で
function startView(r, d) {
  const k = Math.max(Math.min(r.width / d.w, r.height / d.h), (r.width / d.w) * 1.1);
  return { k, tx: (r.width - d.w * k) / 2, ty: (r.height - d.h * k) / 2 };
}

async function showPlan(plan) {
  pp.plan = plan;
  $('#pp-tabs').innerHTML = usePlans().length > 1 ? usePlans().map((pl) =>
    `<button type="button" data-plan="${pl.id}" class="${pl.id === plan.id ? 'on' : ''}">${esc(pl.name)}</button>`).join('') : '';
  // スマホの縦長の画面で大きく見えるよう、横長の図面は設定の向きに回して見せる（場所は元の図面の位置で持つ）
  let rot = rotFor(plan.w, plan.h, S.planRotate), src = plan.url;
  if (rot) {
    try { src = await rotatedUrl(plan, rot); } catch { rot = ''; } // 回せなかったら、回さずに見せる（白いままにしない）
  }
  if (pp.plan !== plan) return;
  pp.disp = rot ? { rot, w: plan.h, h: plan.w } : { rot: '', w: plan.w, h: plan.h };
  ppImg.src = src;
  ppImg.width = pp.disp.w; ppImg.height = pp.disp.h;
  ppImg.style.width = `${pp.disp.w}px`; ppImg.style.height = `${pp.disp.h}px`; // 縮めずに、図面の大きさのまま置く（拡大・縮小は外側で）
  const r = ppView.getBoundingClientRect();
  pp.v = startView(r, pp.disp);
  drawPins();
  applyView();
}

function applyView() {
  const r = ppView.getBoundingClientRect();
  pp.v = clampView(pp.v, r.width, r.height, pp.disp.w, pp.disp.h);
  ppLayer.style.transform = `translate(${pp.v.tx}px, ${pp.v.ty}px) scale(${pp.v.k})`;
  ppLayer.style.setProperty('--z', String(pp.v.k));
}

// 図面の上の印。いま付けている写真の印ははっきり、ほかの写真の印はうすく
function drawPins(nowId) {
  const nums = allNums();
  $('#pp-pins').innerHTML = st.photos.filter((p) => p.pin && p.pin.plan === pp.plan.id && nums.has(p.id)).map((p) => {
    const cols = p.marks.map(resolve).filter(Boolean).map((m) => m.color);
    const cls = p === pp.photo ? (p.id === nowId ? 'now' : '') : 'other';
    const d = toDisp(p.pin.x, p.pin.y, pp.disp.rot);
    return pinHtml(cols, nums.get(p.id)[0], cls, d.x * pp.disp.w, d.y * pp.disp.h);
  }).join('');
}

// 番号入りの色の丸（HTML）。2つ・3つは色を分ける
function pinHtml(colors, no, cls = '', x, y) {
  const cols = colors.length ? colors : ['#888888'];
  const k = cols.length;
  const bg = k > 1 ? `conic-gradient(${cols.map((c, i) => `${c} ${(i / k) * 100}% ${((i + 1) / k) * 100}%`).join(', ')})` : cols[0];
  const pos = x == null ? '' : `left:${x}px;top:${y}px;`;
  return `<i class="pin ${cls}" style="${pos}background:${bg};color:#fff;text-shadow:0 1px 2px rgba(0,0,0,.45)">${no || ''}</i>`;
}

$('#pp-tabs').addEventListener('click', (e) => {
  const id = e.target.dataset && e.target.dataset.plan;
  if (id) showPlan(st.plans.find((x) => x.id === id));
});
$('#pp-fit').addEventListener('click', () => { const r = ppView.getBoundingClientRect(); pp.v = fitView(r.width, r.height, pp.disp.w, pp.disp.h); applyView(); });
const zoomBy = (f) => { const r = ppView.getBoundingClientRect(); pp.v = zoomAt(pp.v, pp.v.k * f, r.width / 2, r.height / 2); applyView(); };
$('#pp-in').addEventListener('click', () => zoomBy(1.6));
$('#pp-out').addEventListener('click', () => zoomBy(1 / 1.6));

// 指の動き：1本指でずらす（ほとんど動かさずに離したら、そこに印）、2本指で拡大
const local = (e) => { const r = ppView.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
ppView.addEventListener('pointerdown', (e) => {
  ppView.setPointerCapture(e.pointerId);
  pp.ptrs.set(e.pointerId, local(e));
  if (pp.ptrs.size === 1) pp.start = { p: local(e), v: { ...pp.v }, moved: false };
  if (pp.ptrs.size === 2) {
    const [a, b] = [...pp.ptrs.values()];
    pp.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), v: { ...pp.v }, c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
    pp.start = null;
  }
});
ppView.addEventListener('pointermove', (e) => {
  if (!pp.ptrs.has(e.pointerId)) return;
  pp.ptrs.set(e.pointerId, local(e));
  if (pp.pinch && pp.ptrs.size >= 2) {
    const [a, b] = [...pp.ptrs.values()];
    const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const z = zoomAt(pp.pinch.v, pp.pinch.v.k * (d / pp.pinch.d), pp.pinch.c[0], pp.pinch.c[1]);
    pp.v = { k: z.k, tx: z.tx + c[0] - pp.pinch.c[0], ty: z.ty + c[1] - pp.pinch.c[1] };
    applyView();
  } else if (pp.start) {
    const [x, y] = local(e);
    const dx = x - pp.start.p[0], dy = y - pp.start.p[1];
    if (Math.hypot(dx, dy) > 8) pp.start.moved = true;
    if (pp.start.moved) { pp.v = { ...pp.start.v, tx: pp.start.v.tx + dx, ty: pp.start.v.ty + dy }; applyView(); }
  }
});
const ppUp = (e) => {
  if (!pp.ptrs.has(e.pointerId)) return;
  const was = pp.start;
  pp.ptrs.delete(e.pointerId);
  if (pp.ptrs.size < 2) pp.pinch = null;
  if (pp.ptrs.size === 0) pp.start = null;
  if (e.type === 'pointerup' && was && !was.moved && pp.photo) {
    const [x, y] = local(e);
    const atD = toPlan(pp.v, x, y, pp.disp.w, pp.disp.h);
    if (!atD) return;
    const at = fromDisp(atD.x, atD.y, pp.disp.rot);
    pp.photo.pin = { plan: pp.plan.id, x: at.x, y: at.y };
    st.pdfs = null;
    if (navigator.vibrate) navigator.vibrate(12);
    drawPins(pp.photo.id);
    $('#pp-unpin').hidden = false;
    setTimeout(finishPinPick, 260); // 場所をタップしたら、補足も入れて元の画面へ
  }
};
ppView.addEventListener('pointerup', ppUp);
ppView.addEventListener('pointercancel', ppUp);
ppView.addEventListener('wheel', (e) => {
  e.preventDefault();
  const [x, y] = local(e);
  pp.v = zoomAt(pp.v, pp.v.k * (e.deltaY < 0 ? 1.15 : 1 / 1.15), x, y);
  applyView();
}, { passive: false });

// ---- 一覧：図面と場所 ----
function renderPlanOverview() {
  const box = $('#plan-overview');
  const nums = allNums();
  const ok = st.photos.filter((p) => p.decided && !p.excluded);
  const withPins = plansWithPins(usePlans(), ok, (p) => ({ no: (nums.get(p.id) || [])[0], colors: p.marks.map(resolve).filter(Boolean).map((m) => m.color) }));
  const noPin = ok.filter((p) => !p.pin).length;
  const hasPin = ok.length - noPin;
  if (!usePlans().length) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="group plan-ov">
    <div class="ghead"><b>図面と場所</b><span class="cnt">場所あり ${hasPin} 枚${noPin ? `・場所なし ${noPin} 枚` : ''}</span></div>
    <div class="plan-ov-grid">${(withPins.length ? withPins : usePlans().map((plan) => ({ plan, pins: [] }))).map(({ plan, pins }) => `
      <div class="plan-mini"><div class="pm-in"><img src="${plan.url}" alt="">
        ${pins.map((p) => pinHtml(p.colors, p.no, '', null, null)
          .replace('style="', `style="left:${(p.x * 100).toFixed(3)}%;top:${(p.y * 100).toFixed(3)}%;`)).join('')}
      </div><span class="pn">${esc(plan.name)}</span></div>`).join('')}</div></div>`;
}

/* ================= 写真を大きく見る ================= */
const vw = { v: null, w: 0, h: 0, ptrs: new Map(), start: null, pinch: null, lastTap: 0 };
const vwView = $('#vw-view'), vwImg = $('#vw-img');
$('#card-zoom').addEventListener('click', (e) => {
  e.stopPropagation();
  const p = curPhoto();
  if (p) openViewer(p);
});
function openViewer(p) {
  vw.w = p.w; vw.h = p.h;
  vwImg.src = p.url; vwImg.style.width = `${p.w}px`; vwImg.style.height = `${p.h}px`;
  toTop();
  $('#viewer').hidden = false;
  const r = vwView.getBoundingClientRect();
  vw.v = fitView(r.width, r.height, p.w, p.h);
  vwApply();
}
function vwApply() {
  const r = vwView.getBoundingClientRect();
  vw.v = clampView(vw.v, r.width, r.height, vw.w, vw.h);
  vwImg.style.transform = `translate(${vw.v.tx}px, ${vw.v.ty}px) scale(${vw.v.k})`;
}
$('#vw-close').addEventListener('click', () => {
  $('#viewer').hidden = true;
  if ($('#pinpick').hidden) setTimeout(() => toSorter(false), 30); // 図面の画面から開いたときは、その画面に戻るだけ
});
// 図面の画面の左上の小さな写真：たたくと、いまの写真を大きく見返せる
$('#pp-photo').addEventListener('click', () => { if (pp.photo) openViewer(pp.photo); });
const vwLocal = (e) => { const r = vwView.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
vwView.addEventListener('pointerdown', (e) => {
  vwView.setPointerCapture(e.pointerId);
  vw.ptrs.set(e.pointerId, vwLocal(e));
  if (vw.ptrs.size === 1) vw.start = { p: vwLocal(e), v: { ...vw.v }, moved: false };
  if (vw.ptrs.size === 2) {
    const [a, b] = [...vw.ptrs.values()];
    vw.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), v: { ...vw.v }, c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
    vw.start = null;
  }
});
vwView.addEventListener('pointermove', (e) => {
  if (!vw.ptrs.has(e.pointerId)) return;
  vw.ptrs.set(e.pointerId, vwLocal(e));
  if (vw.pinch && vw.ptrs.size >= 2) {
    const [a, b] = [...vw.ptrs.values()];
    const d = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const z = zoomAt(vw.pinch.v, vw.pinch.v.k * (d / vw.pinch.d), vw.pinch.c[0], vw.pinch.c[1]);
    vw.v = { k: z.k, tx: z.tx + c[0] - vw.pinch.c[0], ty: z.ty + c[1] - vw.pinch.c[1] };
    vwApply();
  } else if (vw.start) {
    const [x, y] = vwLocal(e), dx = x - vw.start.p[0], dy = y - vw.start.p[1];
    if (Math.hypot(dx, dy) > 8) vw.start.moved = true;
    if (vw.start.moved) { vw.v = { ...vw.start.v, tx: vw.start.v.tx + dx, ty: vw.start.v.ty + dy }; vwApply(); }
  }
});
const vwUp = (e) => {
  if (!vw.ptrs.has(e.pointerId)) return;
  const was = vw.start;
  vw.ptrs.delete(e.pointerId);
  if (vw.ptrs.size < 2) vw.pinch = null;
  if (vw.ptrs.size === 0) vw.start = null;
  if (e.type === 'pointerup' && was && !was.moved) {
    const now = performance.now();
    if (now - vw.lastTap < 320) { // 2回たたく：全体なら2.5倍、拡大中なら全体へ
      const r = vwView.getBoundingClientRect(), fit = fitView(r.width, r.height, vw.w, vw.h);
      const [x, y] = vwLocal(e);
      vw.v = vw.v.k > fit.k * 1.05 ? fit : zoomAt(vw.v, fit.k * 2.5, x, y);
      vwApply(); vw.lastTap = 0;
    } else vw.lastTap = now;
  }
};
vwView.addEventListener('pointerup', vwUp);
vwView.addEventListener('pointercancel', vwUp);
vwView.addEventListener('wheel', (e) => {
  e.preventDefault();
  const [x, y] = vwLocal(e);
  vw.v = zoomAt(vw.v, vw.v.k * (e.deltaY < 0 ? 1.15 : 1 / 1.15), x, y);
  vwApply();
}, { passive: false });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#viewer').hidden) $('#viewer').hidden = true; });

/* ================= 続きから開く（この端末の中に残す） ================= */
let saveTimer = 0;
function saveSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 400); }
function saveNow() {
  clearTimeout(saveTimer);
  return putMeta({
    v: 1, seq, planSeq, cur: st.cur,
    head: { code: $('#h-code').value, kind: $('#h-kind').value, date: $('#h-date').value },
    photos: st.photos.map((p) => ({ id: p.id, w: p.w, h: p.h, date: p.date ? p.date.getTime() : null, marks: p.marks, excluded: p.excluded, decided: p.decided, pin: p.pin, note: p.note })),
    plans: st.plans.map((pl) => ({ id: pl.id, name: pl.name, use: pl.use, w: pl.w, h: pl.h })),
  });
}
// アプリから離れるとき（LINE などへ共有するとき）は、すぐ残す
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });
window.addEventListener('pagehide', () => { saveNow(); });
['#h-code', '#h-kind', '#h-date'].forEach((k) => $(k).addEventListener('change', saveSoon));

async function restoreSession() {
  const m = await getMeta();
  if (!m || !Array.isArray(m.photos) || (!m.photos.length && !(m.plans || []).length)) return;
  const photos = [];
  for (const p of m.photos) {
    const blob = await getBlob(`p${p.id}`);
    if (!blob) continue;
    photos.push({ ...p, url: URL.createObjectURL(blob), date: p.date ? new Date(p.date) : new Date(), note: p.note || { tags: [], text: '' } });
  }
  const plans = [];
  for (const pl of m.plans || []) {
    const blob = await getBlob(pl.id);
    if (!blob) continue;
    const url = URL.createObjectURL(blob);
    try { await loadImg(url); } catch { URL.revokeObjectURL(url); continue; } // 開けない図面は戻さない
    plans.push({ ...pl, url });
  }
  if (st.photos.length || st.plans.length) return; // 読み込む間に新しく始めていたら、そちらを優先
  st.photos = photos; st.plans = plans;
  seq = Math.max(m.seq || 0, ...photos.map((p) => p.id), 0);
  planSeq = Math.max(m.planSeq || 0, ...plans.map((pl) => +String(pl.id).slice(2) || 0), 0);
  st.cur = photos.length ? Math.min(Math.max(0, m.cur | 0), photos.length - 1) : -1;
  if (st.cur >= 0 && photos[st.cur].decided) st.cur = nextUndecided(st.cur);
  if (m.head) {
    if (m.head.code) $('#h-code').value = m.head.code;
    if (m.head.kind) $('#h-kind').value = m.head.kind;
    if (m.head.date) $('#h-date').value = m.head.date;
  }
  renderPlans();
  route();
  if (photos.length) toast(`前回の続きから開きました（写真 ${photos.length} 枚）`, 2600);
}

let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { fitFixed(); if (isView('sort')) renderSort(); }, 120);
});
fitFixed();
if (window.visualViewport) window.visualViewport.addEventListener('resize', fitFixed);
route();
restoreSession();
