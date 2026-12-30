// 手書き図面の画面
// 流れ：1 図面を選ぶ → 平面図・立面図を読み取る（外観は、2つを合わせて家の立体を組み立てる）→ できあがりを見て、さわって直す → 2 描き方・3 のせるものを選ぶ → 保存
import { classify, pickPages } from './pages.js';
import { readPage, pageTexts } from './read.js';
import { openPdf } from './pdfjs.js';
import { analyze } from './engine.js';
import { STYLES, styleOf } from './styles.js';
import { drawSheet, fit } from './sheet.js';
import { buildScene, pick, frameOf, faceOf, standAt, newObj, DEFAULTS, OBJ_NAME, FACE_NAME, FLOORS, TONES, ADD } from './scene.js';
import { ghost } from './ghost.js';
import { Viewer, shrink } from './viewer.js';
import { drawPlain } from './plain.js';
import { imagePdf } from './pdfout.js';
import { MM } from './walls.js';
import { firstCuts, settle, forHouse, frameOf as cutFrame } from './cuts.js';
import { openCuts } from './cutdlg.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const frame = () => new Promise((r) => { let done = 0; const f = () => { if (!done++) r(); }; requestAnimationFrame(() => setTimeout(f, 0)); setTimeout(f, 120); });
const small = () => matchMedia('(max-width: 980px)').matches;
const KEEP = 'gran-tegaki.v1', LONG = () => (small() ? 2300 : 3000);

const S = { sample: true, doc: null, lib: null, pages: [], figs: [], style: 'enpitsu', opt: { ...DEFAULTS }, E: {}, undo: [], L: null, k: 1, sel: null, cmp: 0, addN: 1, allPages: false, open: !small(), house: null, az: null };
try { const o = JSON.parse(localStorage.getItem(KEEP) || '{}'); if (STYLES.some((s) => s.id === o.style)) S.style = o.style; for (const k of Object.keys(DEFAULTS)) if (o.opt && typeof o.opt[k] === typeof DEFAULTS[k]) S.opt[k] = o.opt[k]; } catch { /* 前の設定が読めなくても動かす */ }
const remember = () => { try { localStorage.setItem(KEEP, JSON.stringify({ style: S.style, opt: S.opt })); } catch { /* 覚えられなくても動かす */ } };

// ---------------------------------------------------------------- おしらせ

function status(text, warn = false) { $('sync-text').textContent = text; $('sync-dot').classList.toggle('warn', warn); }
function toast(text) { const t = $('toast'); t.textContent = text; t.hidden = false; clearTimeout(toast.tm); toast.tm = setTimeout(() => { t.hidden = true; }, 2800); }
function fileMsg(text, kind = '') { const m = $('filemsg'); m.textContent = text; m.className = 'filemsg ' + kind; m.hidden = !text; }
function busy(text) { const b = $('busy'); b.hidden = !text; if (text) $('busy-text').textContent = text; b.classList.toggle('corner', !!S.L); }

// ---------------------------------------------------------------- 1 図面を選ぶ

const drop = $('drop');
$('file').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; if (f) openFile(f); e.target.value = ''; });
for (const t of ['dragover', 'dragleave', 'drop']) drop.addEventListener(t, (e) => {
  e.preventDefault(); drop.classList.toggle('over', t === 'dragover'); if (t !== 'drop') return;
  const f = [...((e.dataTransfer && e.dataTransfer.files) || [])].find((x) => /\.pdf$/i.test(x.name) || x.type === 'application/pdf'); if (f) openFile(f); else fileMsg('PDFのファイルを選んでください', 'error');
});

let loading = 0;
async function openFile(file) {
  const my = ++loading; fileMsg(`「${file.name}」を開いています…`); status('読み込み中', true); busy('図面を開いています…');
  try {
    const { lib, doc } = await openPdf(new Uint8Array(await file.arrayBuffer())); if (my !== loading) { doc.destroy(); return; }
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const p = await doc.getPage(i), vp = p.getViewport({ scale: 1 }), t = await pageTexts(p); if (my !== loading) { doc.destroy(); return; }
      pages.push(newPage(i, classify(t, vp.width, vp.height), vp)); if (i % 4 === 0) fileMsg(`「${file.name}」のページを調べています…（${i} / ${doc.numPages}）`);
    }
    if (S.doc) S.doc.destroy();
    Object.assign(S, { sample: false, doc, lib, pages, E: {}, undo: [], sel: null, allPages: false, house: null, az: null });
    let use = pickPages(pages); if (!use.length) use = pages.filter((p) => p.kind === 'site').slice(0, 1).map((p) => p.no); if (!use.length) use = [1];
    for (const p of pages) p.use = p.auto = use.includes(p.no);
    drop.querySelector('.drop-main').textContent = '別の図面を選ぶ'; const n = pages.length;
    await refresh(my); if (my !== loading) return;
    const used = pages.filter((p) => p.use), scan = used.every((p) => p.err === 'scan');
    if (scan) fileMsg('このPDFは、線が画像になっています（紙をスキャンしたもの、写真など）。今は読み取れません。CADから書き出したPDFを選んでください。', 'error');
    else { fileMsg(`${n}ページの中から、${[...new Set(used.map((p) => (p.res.T ? '図面' : p.res.plans.length ? '平面図' : '立面図')))].join('と')}を見つけて描きました。`, 'done'); if (small()) $('step-view').scrollIntoView({ behavior: 'smooth' }); }
    thumbsOfPages(my);
  } catch (e) {
    if (my !== loading) return; console.error(e); busy('');
    fileMsg(e && e.name === 'PasswordException' ? 'パスワードのかかったPDFは開けません。パスワードを外したものを選んでください。' : `開けませんでした（${(e && e.message) || e}）。PDFが壊れていないか確かめてください。`, 'error'); status('読み込み失敗', true);
  }
}
const newPage = (no, c, vp) => ({ no, ...c, w: vp.width, h: vp.height, use: false, auto: false, mode: c.kind === 'plan' || c.kind === 'elev' ? c.kind : 'trace', scale: 0, sh: null, res: null, cuts: [], err: '' });

/** 1ページを読み取る（同じ読み方なら、前の結果を使う） */
async function ensure(p) {
  const key = `${p.mode}|${p.scale}`; if (p.done === key) return;
  p.sh ??= await readPage(S.lib, await S.doc.getPage(p.no)); p.err = '';
  if (p.sh.lines.length < 40) { p.err = p.sh.images ? 'scan' : 'empty'; p.res = { plans: [], views: [], T: null }; p.cuts = []; p.done = key; return; }
  const res = { plans: [], views: [], T: null }, job = { sh: p.sh, scale: p.scale }, list = [];
  if (p.mode === 'plan') for (const r of p.regions.length > 1 ? p.regions : [null]) list.push(analyze({ ...job, kind: 'plan', region: r, floor: r ? r.floor : p.floor }).then((q) => { if (q.ok) res.plans.push({ D: q.D, mm: MM * q.scale, floor: q.D.floorNo }); p.read = q.scale; }));
  if (p.mode === 'elev' || (p.mode === 'plan' && p.also === 'elev')) list.push(analyze({ ...job, kind: 'elev', scale: p.mode === 'elev' ? p.scale : 0 }).then((q) => { if (q.ok) { res.views = q.views.map((V) => ({ V, mm: q.mm })); if (p.mode === 'elev') p.read = q.scale; } }));
  await Promise.all(list); res.plans.sort((a, b) => a.floor - b.floor);
  if (!res.plans.length && !res.views.length) { if (p.mode !== 'trace') p.err = p.mode; const T = await analyze({ ...job, kind: 'trace' }); if (T.ok) { res.T = T; p.read = T.scale; } else p.err = 'empty'; }
  const L = p.mode === 'trace' ? [] : await frames(p, res.views); p.res = res; p.cuts = L; p.done = key;
}
const readFrame = (p) => (r) => analyze({ kind: 'elev', sh: p.sh, scale: p.mode === 'elev' ? p.scale : 0, frame: r }).then((q) => (q.ok && q.views[0] ? { V: q.views[0], mm: q.mm } : null));
/** 立面図の切り取り枠を用意する。読み直したときは、前に直した枠を引き継ぐ */
async function frames(p, views) {
  const old = p.cuts || [], L = firstCuts(views, p.sh, views.length ? frontView(views) : -1);
  if (old.filter((c) => !c.mine).length === L.length) for (const c of L) { const o = old.find((q) => q.id === c.id); if (o) Object.assign(c, { on: o.on, r: o.r, dir: o.r || o.dir !== c.dir ? o.dir : c.dir }); }
  for (const c of old) if (c.mine) L.push({ ...c, vi: c.vi < views.length ? c.vi : -1, own: null });
  await Promise.all(L.map((c) => settle(c, views, p.sh, readFrame(p)))); return L;
}
/** はじめに見せる立面：玄関ドアのある面 → 玄関の凹みのある面 → 南 */
function frontView(L) {
  const at = (f) => L.findIndex(({ V }) => f(V)), d = at((V) => V.wins.some((w) => w.door)), r = at((V) => V.faces.some((f) => f.kind === 'recess')), s = at((V) => V.dir === '南');
  return d >= 0 ? d : r >= 0 ? r : Math.max(0, s);
}

/** 使うページを読み取り直して、描く */
async function refresh(my = ++loading) {
  const use = S.pages.filter((p) => p.use); closeEdit(); listPages();
  for (const p of use) if (p.done !== `${p.mode}|${p.scale}`) { busy(`${{ plan: '平面図', elev: '立面図', trace: '図面の線' }[p.mode]}を読み取っています…`); await frame(); }
  await Promise.all(use.map(ensure)); if (my !== loading) return;
  if (S.opt.view !== 'front') await raise(my); if (my !== loading) return;
  await redraw();
}

/** 平面図（各階）と立面図（各方向）から、家の立体を組み立てる。材料が前と同じなら、前の結果を使う */
async function raise(my = loading) {
  if (!outer().length) return; const plans = [], from = [], look = (L, fn) => [...L].sort((a, b) => b.use - a.use).reduce((q, p) => q.then(() => fn(p)), Promise.resolve());
  await look(S.pages.filter((p) => p.mode === 'plan' && (p.use || p.auto)), async (p) => { await ensure(p); for (const q of p.res.plans) if (!plans.some((D) => D.floorNo === q.D.floorNo)) plans.push(q.D); });
  // 立面図が2枚に分かれているときは、使うページにしていないものも読む
  await look(S.pages.filter((p) => p.use || p.kind === 'elev'), async (p) => { if (my !== loading || (!p.use && from.length > 3)) return; await ensure(p); for (const { V, mm } of forHouse(p.cuts)) if (from.length < 4 && !(V.dir && from.some((q) => q.V.dir === V.dir))) from.push({ p, V, mm }); });
  const h = S.house, same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]); if (my !== loading || (h && same(h.plans, plans) && same(h.from.map((q) => q.V), from.map((q) => q.V)))) return;
  busy('家の形を組み立てています…'); let r = { ok: false, reason: plans.length ? 'noview' : 'noplan' }; try { if (plans.length && from.length > 1) r = await analyze({ kind: 'house', plans, views: from.map((q) => q.V) }); } catch (e) { console.error(e); r = { ok: false, reason: 'shape' }; }
  if (my === loading) S.house = { ...r, plans, from };
}
/** 立面図を使っているページ（外観を描くページ） */
const outer = () => S.pages.filter((p) => p.use && p.cuts.length);
const slant = () => S.opt.view !== 'front' && !!S.house && S.house.ok && outer().length > 0;

/** いま描く図の一覧。外観は、選んだ見せ方（斜め・正面・両方）にする */
function compose() {
  const L = S.pages.filter((p) => p.use && p.res).flatMap((p) => {
    const r = p.res, E = p.cuts.filter((c) => c.on && c.fig).map((c) => ({ key: `e${p.no}.${c.id}`, kind: 'elev', ...c.fig, p })); if (r.T && !E.length) return [{ key: `t${p.no}`, kind: 'trace', T: r.T, mm: r.T.mm, p }];
    return [...E, ...r.plans.map((q, i) => ({ key: `p${p.no}.${i}`, kind: 'plan', D: q.D, mm: q.mm, p }))];
  });
  if (!slant()) return L; const h = S.house, az = S.az ?? h.views[h.best].az;
  return [{ key: 'x', kind: 'pers', H: h.H, az, name: h.views[Math.floor(az / 90)].name }, ...L.filter((f) => S.opt.view === 'both' || f.kind !== 'elev')];
}
async function redraw(thumbs = true) {
  const use = S.pages.filter((p) => p.use); S.figs = compose(); outside();
  listPages();
  if (!S.figs.length) { S.L = null; if (V.canvas) { V.canvas.remove(); V.canvas = null; } busy(''); status(use.length ? '読み取れません' : 'ページなし', true); for (const b of ['save-png', 'save-pdf', 'add']) $(b).disabled = true; if (!use.length) toast('使うページを1つ以上選んでください'); return; }
  for (const b of ['save-png', 'save-pdf']) $(b).disabled = false;
  const bare = S.figs.every((f) => f.kind === 'trace'); if (bare && !$('palette').hidden) $('add').click(); $('add').disabled = bare; // 線だけの図には、ものをのせられない
  await render(); if (!$('palette').hidden) palette(); if (thumbs) styleThumbs();
}

const KIND = { plan: '平面図', elev: '立面図', site: '配置図', other: 'そのほか' };
function listPages() {
  const box = $('pages'); box.textContent = ''; if (S.sample) box.append(el('p', 'filemsg', 'いま出ている絵は、見本の図面（架空の平屋）を変換したものです。PDFを選ぶと置きかわります。'));
  if (!S.pages.length || (S.sample && !S.pages[0].res)) return;
  const drawn = (p) => p.cuts.filter((c) => c.on && c.fig), wrong = (p) => (p.err && !drawn(p).length ? p.err : ''), front = !slant() || S.opt.view === 'both', used = S.pages.filter((p) => p.use), bad = used.some(wrong), show1 = S.open || bad || !used.length;
  const h = el('button', 'using'); h.type = 'button'; h.setAttribute('aria-expanded', String(show1)); h.append(el('small', '', '使うページ'), el('b', '', used.map((p) => (p.title || `${p.no}ページ目`) + (front && p.cuts.length > 1 ? `（${drawn(p).map((c) => c.dir || '枠').join('・') || 'なし'}）` : '')).join(' ＋ ') || '選んでください')); h.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 7.5l5 5 5-5"/></svg>');
  h.addEventListener('click', () => { S.open = !show1; listPages(); }); box.append(h); if (!show1) return;
  const ul = el('ul', 'plist2'), show = S.pages.filter((p) => p.use || S.allPages || p.kind === 'plan' || p.kind === 'elev'), rest = S.pages.length - show.length;
  for (const p of show) {
    const li = el('li', p.use ? 'on' : ''), b = el('button', 'pg'); b.type = 'button'; b.setAttribute('aria-pressed', String(p.use));
    const im = p.thumb || el('span', 'noimg'), t = el('span'); t.append(el('b', '', p.title || `${p.no}ページ`), el('small', '', `${p.no}ページ目・${p.res && p.res.T && !drawn(p).length ? '線だけ手書き' : KIND[p.kind]}`));
    const tick = el('span', 'tick'); tick.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l4 4 8-9"/></svg>'; b.append(im, t, tick);
    b.addEventListener('click', () => { p.use = !p.use; refresh(); }); li.append(b);
    if (p.use && p.res) {
      if (wrong(p)) li.append(el('p', 'pgbad', { plan: '壁や部屋を見分けられなかったので、線だけ手書きにしています。', elev: '立面図を見つけられなかったので、線だけ手書きにしています。下のボタンから、立面図の所を自分で囲めます。', scan: '線が画像になっているため、読み取れません。', empty: '線が見つかりませんでした。' }[p.err]));
      const sub = el('div', 'pgsub');
      if (front && p.cuts.length > 1) for (const c of p.cuts) { const b = el('button', 'ch', c.mine ? `囲んだ枠${c.dir && `（${c.dir}）`}` : c.dir || '立面'); b.type = 'button'; b.disabled = !c.fig; b.setAttribute('aria-pressed', String(c.on)); b.addEventListener('click', () => { c.on = !c.on; closeEdit(); redraw(); }); sub.append(b); }
      if (p.cuts.length || (p.err === 'elev' && p.sh)) sub.append(cutButton(p, p.cuts.length ? '切り取る所を選ぶ' : '立面図の所を囲む'));
      if (!S.sample && p.err !== 'scan' && p.err !== 'empty') {
        if (p.more || p.err) sub.append(choose(`p${p.no}-mode`, '読み方', [['plan', '平面図として読む'], ['elev', '立面図として読む'], ['trace', '線だけ手書きにする']], p.mode, (v) => { p.mode = v; refresh(); }), choose(`p${p.no}-scale`, '縮尺', [[0, p.read && !p.scale ? `縮尺 1/${p.read}（自動）` : '縮尺 自動'], ...[30, 40, 50, 60, 75, 80, 100, 150, 200].map((v) => [v, `縮尺 1/${v}`])], p.scale, (v) => { p.scale = +v; refresh(); }));
        else { const m = el('button', 'lk', `縮尺 1/${p.read || '？'}・読み方を変える`); m.type = 'button'; m.addEventListener('click', () => { p.more = true; listPages(); }); sub.append(m); }
      }
      if (sub.childNodes.length) li.append(sub);
    }
    ul.append(li);
  }
  box.append(ul);
  if (rest > 0 || S.allPages) { const m = el('button', 'btn btn-sm more', S.allPages ? 'ほかのページを閉じる' : `ほかのページも見る（${rest}）`); m.type = 'button'; m.addEventListener('click', () => { S.allPages = !S.allPages; listPages(); if (S.allPages) thumbsOfPages(loading); }); box.append(m); }
}
function choose(id, label, list, val, fn) { const s = el('select'); s.id = id; s.setAttribute('aria-label', label); for (const [v, t] of list) { const o = el('option', '', t); o.value = v; o.selected = String(v) === String(val); s.append(o); } s.addEventListener('change', () => fn(s.value)); return s; }

const CUT = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 1.5v13h13M1.5 5.5h13v13"/></svg>';
function cutButton(p, text) { const b = el('button', 'ch cutb', text); b.type = 'button'; b.insertAdjacentHTML('afterbegin', CUT); b.addEventListener('click', () => pickCuts(p)); return b; }
/** 立面図のどこを切り取るかを、元の図面の上で選んでもらう */
function pickCuts(p) {
  closeEdit();
  openCuts(p, {
    image: async () => { const k = Math.min(3, 2600 / Math.max(p.w, p.h)); return { canvas: await paper(p, k, 0, 0, Math.ceil(p.w * k), Math.ceil(p.h * k)), k }; },
    settle: (L) => Promise.all(L.map((c) => (c.moved || !c.fig ? settle(c, p.res.views, p.sh, readFrame(p)) : ''))),
    done(L) { p.cuts = L; p.use = true; if (S.opt.view === 'pers' && S.house && S.house.ok) { S.opt.view = 'both'; remember(); toast('切り取った立面図を、斜めの外観と並べました'); } refresh(); if (small()) $('step-view').scrollIntoView({ behavior: 'smooth' }); },
  });
}
/** 元の図面の一部を絵にする。s は紙の 1pt の画素数、ox・oy はずらす画素数 */
async function paper(p, s, ox, oy, w, h) {
  const t = canvas(w, h), y = t.getContext('2d'); y.fillStyle = '#fff'; y.fillRect(0, 0, w, h);
  if (S.doc && !S.sample) { const g = await S.doc.getPage(p.no); await g.render({ canvasContext: y, viewport: g.getViewport({ scale: s }), transform: [1, 0, 0, 1, ox, oy] }).promise; } else drawPlain(y, p.sh, s, ox, oy);
  return t;
}

/** ページ一覧の小さな絵 */
async function thumbsOfPages(my) {
  for (const p of S.pages) {
    if (p.thumb || !(p.use || S.allPages || p.kind === 'plan' || p.kind === 'elev')) continue; if (my !== loading || S.sample) return;
    try { const pg = await S.doc.getPage(p.no), vp = pg.getViewport({ scale: 216 / Math.max(p.w, 1) }), c = canvas(Math.ceil(vp.width), Math.ceil(vp.height)), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: x, viewport: vp }).promise; if (my !== loading) return; p.thumb = shrink(c, 72); listPages(); } catch { /* 絵が出なくても使える */ }
    await frame();
  }
}

// ---------------------------------------------------------------- できあがりを描く

let turn = 0;
/** only：直した図の番号だけ描き直す */
async function render(only = null) {
  const my = ++turn, st = styleOf(S.style), L = buildScene(S.figs, st, S.opt, S.E), old = S.L; S.L = L;
  await fonts(); if (my !== turn) return;
  if (only && old && V.canvas && Math.abs(old.w - L.w) < 1 && Math.abs(old.h - L.h) < 1 && old.items.length === L.items.length && !S.dirty) { await drawSheet(V.canvas.getContext('2d'), L, st, S.k, { create: canvas, only }); V.redone(); if (my === turn) mark(); return; }
  S.dirty = true; busy('描いています…');
  const k = fit(L, LONG()), c = canvas(Math.round(L.w * k), Math.round(L.h * k));
  const h = await drawSheet(c.getContext('2d'), L, st, k, { create: canvas, step: async (i, n) => { if (n > 1 && i < n) busy(`描いています…（${i + 1} / ${n}）`); await frame(); return my === turn; } });
  if (!h || my !== turn) { c.width = c.height = 0; return; }
  S.k = k; S.dirty = false; stageSize(L); V.show(c, L, k); busy(''); status('端末の中で処理'); clearOver(); if (S.cmp) compare(S.cmp); mark(); document.body.dataset.ready = String(my);
}

// ---------------------------------------------------------------- 外観の見せ方（斜め・正面・見る角・目の高さ）

const EYE = [['hito', '人の目'], ['ue', '少し上'], ['sora', '空から']], NO = { noplan: '斜めの絵には、平面図も必要です。平面図と立面図の両方が入ったPDFなら、斜めの絵も描けます。', noview: '斜めの絵には、となり合う2方向（南と西など）の立面図が必要です。', nofit: '平面図と立面図の形が合わなかったので、斜めの絵は作れませんでした。正面の絵にしています。', shape: 'この図面からは家の形を組み立てられなかったので、斜めの絵は作れませんでした。正面の絵にしています。' };
const ARC = (d) => `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${d < 0 ? 'M7.5 5L3 9.5l4.5 4.5M3.5 9.5H12a5 5 0 0 1 5 5' : 'M12.5 5L17 9.5 12.5 14M16.5 9.5H8a5 5 0 0 0-5 5'}"/></svg>`;
/** 15度ずつまわる。真正面（90度ごと）はとばす */
const turned = (az, d) => { do az = (az + d * 15 + 360) % 360; while (az % 90 === 0); return az; };
function outside() {
  const box = $('out'), go2 = $('cut-go'), P = outer(), h = S.house, no = !!h && !h.ok, view = no ? 'front' : S.opt.view; box.textContent = go2.textContent = ''; box.hidden = !P.length; for (const p of P) go2.append(cutButton(p, P.length > 1 ? `${p.no}ページの立面図を切り取る` : '立面図を切り取る')); if (!P.length) return;
  const grp = (cls, name, ...nodes) => { const g = el('div', 'grp ' + cls), r = el('div', 'grp-r'); r.append(...nodes); g.append(el('span', '', name), r); box.append(g); return g; };
  const seg = el('div', 'seg cmp view'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', '外観の見せ方'); for (const [v, t] of [['pers', '斜めから'], ['front', '正面から'], ['both', '両方']]) { const b = el('button', v === view ? 'on' : '', t); b.type = 'button'; b.dataset.v = v; b.disabled = no && v !== 'front'; b.setAttribute('aria-pressed', String(v === view)); b.addEventListener('click', () => setView(v)); seg.append(b); } grp('g-view', '外観', seg);
  if (no && S.opt.view !== 'front') box.append(el('p', 'why', NO[h.reason] || NO.shape));
  if (slant()) {
    const az = S.az ?? h.views[h.best].az, at = Math.floor(az / 90), go = (v) => { S.az = v; closeEdit(); redraw(false); }, spin = (d, t) => { const b = el('button', 'ib'); b.type = 'button'; b.setAttribute('aria-label', t); b.innerHTML = ARC(d); b.addEventListener('click', () => go(turned(az, -d))); return b; };
    const c = el('div', 'chips'); [3, 2, 1, 0].forEach((i) => { const b = el('button', 'ch', h.views[i].name); b.type = 'button'; b.setAttribute('aria-pressed', String(i === at)); b.addEventListener('click', () => go(h.views[i].az)); c.append(b); });
    grp('g-side', '見る角', spin(-1, '左へまわる'), c, spin(1, '右へまわる')); grp('g-eye', '目の高さ', chips(EYE, S.opt.eye, (v) => { S.opt.eye = v; remember(); closeEdit(); redraw(false); }));
    if (h.guess.length) box.append(el('p', 'why', `立面図のない側${h.guess.every(Boolean) ? `（${h.guess.join('・')}）` : ''}は、平面図から推し量って描いています。`));
  }
}
async function setView(v) { if (v === S.opt.view && (v === 'front') === !slant()) return; S.opt.view = v; remember(); closeEdit(); const my = loading; if (v !== 'front') await raise(my); if (my === loading) redraw(); }

let fontJob = null;
const fonts = () => (fontJob ??= Promise.race([Promise.all([document.fonts.load('40px "Yomogi"', '居間1'), document.fonts.load('40px "Architects Daughter"', 'LDK')]), new Promise((r) => setTimeout(r, 6000))]).catch(() => {}));
/** スマホでは、絵の形に合わせて見る所の高さを決める */
function stageSize(L) { const w = $('stage').clientWidth; $('stage').style.setProperty('--stage-h', Math.round(Math.min(w * L.h / L.w, innerHeight * 0.76)) + 'px'); }
let lastW = innerWidth; addEventListener('resize', () => { if (innerWidth !== lastW) { lastW = innerWidth; if (S.L) stageSize(S.L); } });

// ---------------------------------------------------------------- さわって直す

const figEdit = (key) => { const e = (S.E[key] ??= {}); for (const k of ['gone', 'move', 'rooms', 'tone']) e[k] ??= {}; e.add ??= []; return e; };
function change(i, fn) { S.undo.push(JSON.stringify(S.E)); if (S.undo.length > 60) S.undo.shift(); fn(figEdit(S.L.items[i].key)); $('undo').disabled = false; return render([i]); }
$('undo').addEventListener('click', () => { if (!S.undo.length) return; S.E = JSON.parse(S.undo.pop()); $('undo').disabled = !S.undo.length; closeEdit(); render(S.L ? S.L.items.map((_, i) => i) : null); });

/** 選んでいるものを、今の絵の中から探し直す */
function current() {
  const s = S.sel; if (!s || !S.L) return null; const q = S.L.items[s.i]; if (!q || q.key !== s.key) return null;
  const o = s.type === 'obj' ? q.objs.find((v) => v.id === s.id) : s.type === 'label' ? q.labels.find((v) => v.id === s.id) : s.type === 'room' ? q.D.rooms.find((v) => v.id === s.id) : faceOf(q, s.id, s.p);
  return o ? { q, o } : null;
}
/** 広い画面では、直す箱が選んだものに重なるとき、反対側に出す */
function dodge() {
  const box = $('edit'); box.classList.remove('left'); if (box.hidden || small()) return; const m = V.poly.getBoundingClientRect(), lap = () => { const r = box.getBoundingClientRect(); return Math.max(0, Math.min(r.right, m.right) - Math.max(r.left, m.left)) * Math.max(0, Math.min(r.bottom, m.bottom) - Math.max(r.top, m.top)); }, a = lap();
  if (a) { box.classList.add('left'); if (lap() >= a) box.classList.remove('left'); }
}
function mark(d) {
  const c = current(); if (!c) { V.setMark(null); return; } const { q, o } = c, X = (x) => x - q.box.x0 + q.at.x, Y = (y) => y - q.box.y0 + q.at.y;
  if (S.sel.type === 'obj' || S.sel.type === 'label') { const f = frameOf(q, d && q.kind === 'pers' ? standAt(q, o, ...d) : o); V.setMark({ ...f, cx: X(f.cx), cy: Y(f.cy), move: true }, q.kind === 'pers' ? undefined : d); } else {
    const r = o.rings.reduce((a, b) => (b.length > a.length ? b : a)), P = []; for (let i = 0; i < r.length; i += 2) P.push([X(r[i]), Y(r[i + 1])]); V.setMark({ rings: P });
  }
  if (!d) dodge();
}
let G = null; // 動かしている間の絵
const V = new Viewer($('stage'), {
  tap(x, y, tol) { const p = S.L && pick(S.L, x, y, tol); if (!p) { closeEdit(); return; } S.sel = { type: p.type, i: p.i, id: p.id, key: S.L.items[p.i].key, p: p.p }; mark(); openEdit(); },
  grab(x, y, tol) { const c = current(); if (!c || (S.sel.type !== 'obj' && S.sel.type !== 'label')) return false; const f = frameOf(c.q, c.o), a = -f.r * Math.PI / 180, dx = x - c.q.at.x + c.q.box.x0 - f.cx, dy = y - c.q.at.y + c.q.box.y0 - f.cy; return Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) < f.w / 2 + tol && Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) < f.h / 2 + tol; },
  drag(dx, dy) {
    const c = current(); if (!c) return; if (c.q.kind === 'elev') dy = 0;
    if (!G) { G = ghost(c.q, c.o, styleOf(S.style), S.k, canvas); G.canvas.className = 'ghost'; $('stage').append(G.canvas); }
    let x = G.x + dx, y = G.y + dy, s = 1; if (c.q.kind === 'pers') { const n = standAt(c.q, c.o, dx, dy); s = n.s / c.o.s; x = n.x - (c.o.x - G.x) * s; y = n.y - (c.o.y - G.y) * s; } // 斜めの絵では、奥へ動かすほど小さくなる
    G.canvas.style.transform = `translate(${(x - c.q.box.x0 + c.q.at.x) * S.k * V.z + V.x}px,${(y - c.q.box.y0 + c.q.at.y) * S.k * V.z + V.y}px) scale(${V.z * s})`; mark([dx, dy]);
  },
  async drop(dx, dy) {
    const c = current(), g = G; G = null; if (c && (dx || dy)) await shift(c, dx, dy); else mark(); if (g) g.canvas.remove();
  },
  key(e) {
    if (!current()) return false; if (e.key === 'Escape') { closeEdit(); return true; } if (S.sel.type !== 'obj' && S.sel.type !== 'label') return false;
    const n = { ArrowLeft: [-50, 0], ArrowRight: [50, 0], ArrowUp: [0, -50], ArrowDown: [0, 50] }[e.key]; if (n) { shift(current(), ...n); return true; } if (e.key === 'Delete' || e.key === 'Backspace') { remove(); return true; } if (e.key === 'r' && S.sel.type === 'obj') { move({ r: 45 }); return true; } return false;
  },
});
/** 引いて動かした先を覚える。斜めの絵では、地面の上の位置で覚える（見る角を変えても、同じ所に立つ） */
function shift({ q, o }, dx, dy) { if (q.kind === 'pers') { const n = standAt(q, o, dx, dy); return move({ g: [n.gx, n.gy] }); } return move({ dx, dy: q.kind === 'elev' ? 0 : dy }); }
/** いまの直しに足し合わせる */
function move(d) { const { i, id } = S.sel; return change(i, (e) => { const m = e.move[id] || {}; e.move[id] = { dx: (m.dx || 0) + (d.dx || 0), dy: (m.dy || 0) + (d.dy || 0), r: ((m.r || 0) + (d.r || 0)) % 360, s: (m.s || 1) * (d.s || 1), ...(d.c !== undefined ? { c: d.c } : m.c !== undefined ? { c: m.c } : {}), ...(d.g || m.g ? { g: d.g || m.g } : {}) }; }); }
function remove() { const { i, id } = S.sel; closeEdit(); return change(i, (e) => { e.gone[id] = 1; }); }

function closeEdit() { S.sel = null; $('edit').hidden = true; $('edit').textContent = ''; V.setMark(null); }
function chips(list, on, fn, cls = '') { const b = el('div', 'chips'); for (const [v, t, col] of list) { const c = el('button', 'ch ' + cls, ''); c.type = 'button'; if (col) { const i = el('i'); i.style.background = col; c.append(i); } c.append(t); if (on !== undefined) c.setAttribute('aria-pressed', String(v === on)); c.addEventListener('click', () => fn(v)); b.append(c); } return b; }
function openEdit() {
  const c = current(), box = $('edit'); if (!c) { closeEdit(); return; } const { q, o } = c, s = S.sel; box.textContent = ''; box.hidden = false;
  const head = (name, sub) => { const h = el('div', 'edit-h'), x = el('button', 'ib'); x.type = 'button'; x.setAttribute('aria-label', '閉じる'); x.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg>'; x.addEventListener('click', closeEdit); h.append(el('b', '', name)); if (sub) h.append(el('small', '', sub)); h.append(x); box.append(h); };
  const line = (name, node) => { const l = el('div', 'line'); l.append(el('span', '', name), node); box.append(l); };
  if (s.type === 'obj') {
    head(OBJ_NAME[o.t] || '飾り', '引いて動かせます'); const b = el('div', 'chips'), add = (t, fn, cls = '') => { const k = el('button', 'ch ' + cls, t); k.type = 'button'; k.addEventListener('click', fn); b.append(k); };
    if (q.kind === 'plan' ? !['tree', 'plant', 'stone', 'round'].includes(o.t) : q.kind === 'pers' && o.t === 'ecar') add('回す', () => move({ r: o.t === 'car' || o.t === 'hedge' ? 90 : 45 }));
    if (o.t === 'car' && styleOf(S.style).car.length > 1) add('色を変える', () => move({ c: ((o.c || 0) + 1) % styleOf(S.style).car.length }));
    add('大きく', () => move({ s: 1.12 })); add('小さく', () => move({ s: 1 / 1.12 })); add('消す', remove, 'del'); box.append(b);
  } else if (s.type === 'label') {
    head('部屋の字', '引いて動かせます'); const b = el('div', 'chips'), r = o.room && q.D.rooms.find((v) => v.id === o.room);
    if (r) { const k = el('button', 'ch', '名前と床を直す'); k.type = 'button'; k.addEventListener('click', () => { S.sel = { ...s, type: 'room', id: r.id }; mark(); openEdit(); }); b.append(k); }
    const d = el('button', 'ch del', '消す'); d.type = 'button'; d.addEventListener('click', remove); b.append(d); box.append(b);
  } else if (s.type === 'room') {
    const now = (S.E[q.key] && S.E[q.key].rooms && S.E[q.key].rooms[o.id]) || {}; head('部屋', `${o.area.toFixed(1)}㎡`);
    const inp = el('input', 'input'); inp.id = 'room-name'; inp.value = o.label ? o.label.ja : ''; inp.placeholder = '例：LDK、書斎、収納'; inp.maxLength = 14; inp.enterKeyHint = 'done'; inp.autocomplete = 'off'; inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
    inp.addEventListener('change', () => change(s.i, (e) => { e.rooms[o.id] = { ...now, name: inp.value }; }).then(() => { if (S.sel === s) openEdit(); })); line('名前', inp);
    line('床', chips(FLOORS, o.floor, (v) => change(s.i, (e) => { e.rooms[o.id] = { ...now, floor: v }; }).then(() => { if (S.sel === s) openEdit(); })));
  } else {
    const set = TONES[o.kind === 'roof' ? 'roof' : o.kind === 'band' ? 'band' : 'wall'], now = ((S.E['*'] || {}).tone || {})[s.id] || (o.kind === 'wood' ? 'wood' : o.tone); head(FACE_NAME[o.kind], '同じ材料の所が、まとめて変わります');
    line('色', chips(set, now, (v) => { const mine = S.L.items.map((t, i) => [t, i]).filter(([t]) => t.kind === 'elev' || t.kind === 'pers').map(([, i]) => i); S.undo.push(JSON.stringify(S.E)); $('undo').disabled = false; figEdit('*').tone[s.id] = v; render(mine).then(() => { if (S.sel === s) openEdit(); }); }));
  }
  dodge();
}

// ---------------------------------------------------------------- 足す

$('add').addEventListener('click', () => { const p = $('palette'), show = p.hidden; p.hidden = !show; $('add').setAttribute('aria-expanded', String(show)); if (show) { palette(); if (small()) p.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } });
function palette() {
  const p = $('palette'); p.textContent = '';
  for (const kind of ['pers', 'plan', 'elev']) {
    const list = S.L ? S.L.items.map((q, i) => [q, i]).filter(([q]) => q.kind === kind) : []; if (!list.length) continue;
    p.append(el('p', '', { pers: '斜めの外観に足す（家の手前に置きます）', plan: '平面図に足す（今見えている所の真ん中に置きます）', elev: '立面図に足す' }[kind]), chips(ADD[kind === 'pers' ? 'elev' : kind].map((a) => [a[0], OBJ_NAME[a[0]]]), undefined, (t) => put(kind, list, t)));
  }
}
function put(kind, list, t) {
  const [mx, my] = [(V.vw / 2 - V.x) / V.z / S.k, (V.vh / 2 - V.y) / V.z / S.k], far = ([q]) => Math.hypot(Math.max(q.at.x - mx, 0, mx - q.at.x - q.w), Math.max(q.at.y - my, 0, my - q.at.y - q.h)), [q, i] = [...list].sort((a, b) => far(a) - far(b))[0];
  const inB = V.isFit() || far([q]) > 0 ? null : [mx, my], b = kind === 'plan' ? q.D.box : kind === 'pers' ? q.box.house : q.V.box, x = inB ? inB[0] - q.at.x + q.box.x0 : (b.x0 + b.x1) / 2, y = inB ? inB[1] - q.at.y + q.box.y0 : (b.y0 + b.y1) / 2, at = kind === 'pers' ? q.cam.ground(x, Math.max(y, b.y1 + 200)) : [x, y], o = newObj(kind, t, ...at, Date.now().toString(36) + S.addN++); if (kind === 'pers') o.a = Math.round(q.cam.az) - 35;
  change(i, (e) => { e.add.push(o); }).then(() => { S.sel = { type: 'obj', i, id: o.id, key: q.key }; mark(); openEdit(); if (small()) $('stage').scrollIntoView({ block: 'center', behavior: 'smooth' }); });
}

// ---------------------------------------------------------------- 元の図と見比べる

let over = null;
function clearOver() { V.cover(null); over = null; }
$('cmp').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) compare(+b.dataset.v); });
async function compare(v) {
  S.cmp = v; for (const b of $('cmp').children) { const on = +b.dataset.v === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
  if (over && over.cmp !== v && slant()) clearOver(); // 斜めの絵の所は「重ねる」と「元の図」で出すものが違う
  if (v && !over && S.L) { const L = S.L, k = S.k, c = canvas(Math.round(L.w * k), Math.round(L.h * k)); busy('元の図面を重ねています…'); await original(c, L, k, v); busy(''); if (L !== S.L || k !== S.k || over || v !== S.cmp) return; c.cmp = v; over = c; V.cover(c); await frame(); }
  $('stage').dataset.cmp = S.cmp;
}
async function original(c, L, k, v) {
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  for (const q of L.items) {
    if (q.kind === 'pers') { if (v === 2) await facades(x, q, k); continue; }
    const f = S.figs.find((v) => v.key === q.key), s = k * f.mm, [X, Y] = q.V ? q.V.at : [0, 0], t = await paper(f.p, s, -(q.box.x0 + X) * k, -(q.box.y0 + Y) * k, Math.ceil(q.w * k), Math.ceil((q.box.y1 - q.box.y0) * k)); x.drawImage(t, Math.round(q.at.x * k), Math.round(q.at.y * k)); t.width = t.height = 0;
  }
}
/** 斜めの絵の所には、いま見えている2つの面の立面図を、同じ大きさの割合で並べて出す */
async function facades(x, q, k) {
  const h = S.house, gap = 500, L = [...h.views[Math.floor(q.cam.az / 90)].sides].reverse().map((s) => h.from[h.sides[s]]).filter(Boolean).map((v) => ({ ...v, r: cutFrame(v.V, v.mm, v.p.sh) })), wide = (v) => (v.r.x1 - v.r.x0) * v.mm;
  const sum = L.reduce((a, v) => a + wide(v), 0), room = q.w - gap * (L.length - 1), f = Math.min(room / sum, ...L.map((v) => (q.h - 900) / ((v.r.y1 - v.r.y0) * v.mm))); let at = q.at.x + (room - sum * f) / 2;
  for (const v of L) {
    const { p, V: E, r } = v, s = f * v.mm * k, w = Math.ceil((r.x1 - r.x0) * s), g = Math.ceil((r.y1 - r.y0) * s), t = await paper(p, s, -r.x0 * s, -r.y0 * s, w, g), y = (q.at.y + q.h - 900) * k - g, cx = at * k + w / 2; at += wide(v) * f + gap;
    x.drawImage(t, Math.round(cx - w / 2), Math.round(y)); t.width = t.height = 0; x.fillStyle = '#555'; x.textAlign = 'center'; x.font = `700 ${Math.round(420 * k)}px "Zen Kaku Gothic New", sans-serif`; x.fillText(`${E.dir ? E.dir + '側' : ''}立面図`, cx, y + g + 620 * k);
  }
}

$('z-in').addEventListener('click', () => V.zoom(1.6)); $('z-out').addEventListener('click', () => V.zoom(1 / 1.6)); $('z-fit').addEventListener('click', () => V.fit());

// ---------------------------------------------------------------- 2 描き方

function styleCards() {
  const box = $('styles');
  STYLES.forEach((s, i) => {
    const b = el('button', 'sty'); b.type = 'button'; b.id = 'sty-' + s.id; b.setAttribute('role', 'radio'); b.append(el('span', 'noimg'), el('b', '', s.name), el('small', '', s.note)); b.addEventListener('click', () => setStyle(s.id));
    b.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); const n = STYLES[(i + d + STYLES.length) % STYLES.length]; setStyle(n.id); $('sty-' + n.id).focus(); } }); box.append(b);
  });
  markStyle();
}
const markStyle = () => { for (const s of STYLES) { const b = $('sty-' + s.id), on = s.id === S.style; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; } };
function setStyle(id) { if (id === S.style) return; S.style = id; remember(); markStyle(); closeEdit(); if (S.figs.length) render(); }
let tTurn = 0;
/** 見本に写す所：斜めの外観があればそれ、なければ平面図の家の中、立面図の順 */
function closeUp(L) {
  const i = Math.max(0, ['pers', 'plan', 'elev'].map((k) => L.items.findIndex((v) => v.kind === k)).find((v) => v >= 0) ?? 0), q = L.items[i], b = q.kind === 'pers' ? { ...q.box.house, y0: q.box.house.y0 - 500, y1: q.box.house.y1 + 500 } : q.kind === 'plan' ? q.D.box : q.kind === 'elev' ? q.V.box : q.box, x = b.x0 - q.box.x0 + q.at.x, y = b.y0 - q.box.y0 + q.at.y, w = b.x1 - b.x0, h = b.y1 - b.y0, W = Math.max(w, h * 1.25) * 1.07;
  return { i, x: x + w / 2 - W / 2, y: y + h / 2 - W * 0.4, w: W };
}
/** 5つの描き方の見本を、いま開いている図面で描く */
async function styleThumbs() {
  const my = ++tTurn, figs = S.figs;
  for (const s of [...STYLES].sort((a, b) => (b.id === S.style) - (a.id === S.style))) {
    await new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 500 }) : setTimeout(r, 60))); while (S.dirty) await new Promise((r) => setTimeout(r, 200)); if (my !== tTurn) return;
    const L = buildScene(figs, s, S.opt, S.E), a = closeUp(L), k = 330 / a.w, c = canvas(Math.round(L.w * k), Math.round(L.h * k)); if (!(await drawSheet(c.getContext('2d'), L, s, k, { create: canvas, only: [a.i], step: async () => { await frame(); return my === tTurn; } }))) return;
    const t = canvas(330, 264), x = t.getContext('2d'); x.fillStyle = s.paper; x.fillRect(0, 0, 330, 264); x.drawImage(c, -Math.round(a.x * k), -Math.round(a.y * k)); c.width = c.height = 0; $('sty-' + s.id).firstChild.replaceWith(shrink(t, 150));
  }
}

// ---------------------------------------------------------------- 3 のせるもの・紙の向き

function options() {
  const box = $('opts'), group = (name) => { const g = el('div', 'opt'); g.append(el('span', '', name)); box.append(g); return g; }, apply = () => { remember(); closeEdit(); if (S.figs.length) render(); };
  const c = el('div', 'chips'); for (const [k, t] of [['furniture', '家具'], ['trees', '木・生垣'], ['cars', '車・道路'], ['people', '人'], ['title', '図の題名'], ['note', '「イメージです」の一言']]) { const b = el('button', 'ch', t); b.type = 'button'; b.id = 'opt-' + k; b.setAttribute('aria-pressed', String(S.opt[k])); b.addEventListener('click', () => { S.opt[k] = !S.opt[k]; b.setAttribute('aria-pressed', String(S.opt[k])); apply(); }); c.append(b); } group('のせるもの').append(c);
  for (const [k, name, list] of [['lang', '部屋の字', [['auto', '描き方に合わせる'], ['ja', '日本語'], ['en', '英語'], ['none', 'なし']]], ['road', '道路のある側（平面図）', [['auto', '自動'], ['t', '上'], ['b', '下'], ['l', '左'], ['r', '右']]], ['shape', '紙の向き', [['auto', '自動'], ['tate', 'たて'], ['yoko', 'よこ']]]]) {
    const g = group(name), draw = () => { const n = chips(list, S.opt[k], (v) => { S.opt[k] = v; draw(); apply(); }); if (g.children[1]) g.children[1].replaceWith(n); else g.append(n); }; draw();
  }
}

// ---------------------------------------------------------------- 保存

const inClaude = !!(window.claude && window.claude.use), dl = inClaude ? window.claude.use('downloads').catch(() => null) : null;
const fileName = (ext) => { const d = new Date(), z = (v) => String(v).padStart(2, '0'); return `手書き図面_${styleOf(S.style).name}_${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}.${ext}`; };
async function big(type, q) {
  const st = styleOf(S.style), L = buildScene(S.figs, st, S.opt, S.E), k = fit(L, 4096, 16e6), c = canvas(Math.round(L.w * k), Math.round(L.h * k)); await fonts();
  await drawSheet(c.getContext('2d'), L, st, k, { create: canvas, step: async () => { await frame(); return true; } });
  const w = c.width, h = c.height, blob = await new Promise((r) => c.toBlob(r, type, q)); c.width = c.height = 0; if (!blob) throw new Error('画像を作れませんでした'); return { blob, w, h, paper: st.paper };
}
async function keepFile(blob, name) {
  if (inClaude) {
    const d = await Promise.race([dl, new Promise((r) => setTimeout(() => r(null), 4000))]); if (!d) return false;
    try { await d.save({ filename: name, data: blob }); toast('保存しました'); return true; } catch (e) { if (e && e.code === 'declined') { toast('保存をやめました'); return true; } return false; }
  }
  const a = el('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast('保存しました'); return true;
}
let shown = '';
function showImage(blob, text) { const b = $('saved'); b.textContent = ''; if (shown) URL.revokeObjectURL(shown); shown = URL.createObjectURL(blob); const i = el('img'); i.src = shown; i.alt = '手書きにした図面'; b.append(el('div', '', text), i); b.hidden = false; }
async function save(kind, btn) {
  const t = btn.textContent; btn.disabled = true; btn.textContent = '作っています…';
  try {
    if (kind === 'png') { const { blob } = await big('image/png'), ok = await keepFile(blob, fileName('png')); if (!ok || matchMedia('(pointer: coarse)').matches) showImage(blob, ok ? '写真に入れたいときは、下の絵を長押しして保存してください。' : 'ここでは直接保存できません。下の絵を長押し（パソコンは右クリック）して保存してください。'); } else {
      const { blob, w, h, paper } = await big('image/jpeg', 0.93), pdf = new Blob([imagePdf(new Uint8Array(await blob.arrayBuffer()), w, h, { paper })], { type: 'application/pdf' }); if (!(await keepFile(pdf, fileName('pdf')))) showImage(blob, 'ここではPDFを保存できません。下の絵を長押し（パソコンは右クリック）して保存してください。');
    }
  } catch (e) { console.error(e); toast('作れませんでした。もう一度押してください'); }
  btn.disabled = false; btn.textContent = t;
}
$('save-png').addEventListener('click', (e) => save('png', e.currentTarget)); $('save-pdf').addEventListener('click', (e) => save('pdf', e.currentTarget));

// ---------------------------------------------------------------- はじめ：見本の図面を変換して見せる

async function start(back = {}) {
  if (STYLES.some((s) => s.id === back.style)) S.style = back.style; for (const k of Object.keys(DEFAULTS)) if (back.opt && typeof back.opt[k] === typeof DEFAULTS[k]) S.opt[k] = back.opt[k];
  if (back.E && back.sample) S.E = back.E; if (typeof back.az === 'number') S.az = back.az; styleCards(); options(); const my = ++loading;
  try {
    const r = await fetch(new URL('../sample/sample.json', import.meta.url)); if (!r.ok) throw new Error('見本がありません'); const L = await r.json(); if (my !== loading) return;
    S.pages = L.map((sh, i) => ({ ...newPage(i + 1, classify(sh.texts, sh.w, sh.h), { width: sh.w, height: sh.h }), sh, use: true, auto: true })); for (const p of S.pages) { const c = canvas(216, Math.round(216 * p.h / p.w)), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); drawPlain(x, p.sh, 216 / p.w); p.thumb = shrink(c, 72); }
    await refresh(my); if (back.sample === false && S.sample) fileMsg('画面が新しくなりました。お手数ですが、もう一度PDFを選んでください。');
  } catch (e) { if (my !== loading) return; console.error(e); busy(''); status('PDFを選んでください', true); }
}
// Claude の中で開いているときは、画面が新しい版に替わっても選んだ内容を引き継ぐ
const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => ({ style: S.style, opt: S.opt, sample: S.sample, E: S.sample ? S.E : null, az: S.sample ? S.az : null }));
if (hot && hot.ready) hot.ready((d) => { start(d || {}); }); else start((hot && hot.data) || {});
