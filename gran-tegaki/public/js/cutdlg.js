// 立面図のどこを切り取るかを、元の図面の上で選ぶ画面。枠をさわって選び、四すみや辺を引いて大きさを変える
import { Viewer } from './viewer.js';
import { rectOf, belongs, dirNear, DIRS, LEAST } from './cuts.js';

const $ = (id) => document.getElementById(id), NS = 'http://www.w3.org/2000/svg', clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const svg = (tag, at) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); return e; };
const TICK = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l4 4 8-9"/></svg>';

let V = null, layer = null, S = null; // S：いま開いている仕事 { p, cuts, sel, neu, bad, g, on }

/**
 * 画面を開く
 * @param p ページ（w, h, sh, cuts, res.views）
 * @param on { image(p) → Promise<{canvas,k}>, settle(枠の一覧) → Promise<枠ごとの描けない理由の一覧>, done(枠の一覧) }
 */
export async function openCuts(p, on) {
  const box = $('cut'); if (!V) setup(); S = { p, on, cuts: p.cuts.map((c) => ({ ...c })), sel: null, neu: false, bad: {}, g: null, wait: true };
  if (box.showModal) box.showModal(); else box.setAttribute('open', ''); document.documentElement.classList.add('still'); layer.textContent = ''; $('cut-busy').hidden = false; tools(); const my = S;
  try { const { canvas, k } = await on.image(p); if (S !== my) { canvas.width = canvas.height = 0; return; } S.wait = false; V.show(canvas, { w: p.w, h: p.h }, k, false); } catch (e) { console.error(e); if (S === my) say('図面を出せませんでした。閉じて、もう一度開いてください。', true); return; } finally { if (S === my) $('cut-busy').hidden = true; }
  const first = S.cuts.filter((c) => c.on); if (first.length === 1 && !narrow()) S.sel = first[0].id; if (!S.cuts.length) begin(); tools(); draw();
}
const narrow = () => matchMedia('(max-width: 980px)').matches;
function close() { const box = $('cut'); if (V && V.canvas) { const c = V.canvas; V.off(c); c.width = c.height = 0; V.canvas = null; } S = null; if (box.close && box.open) box.close(); else box.removeAttribute('open'); document.documentElement.classList.remove('still'); }

const now = () => S && S.cuts.find((c) => c.id === S.sel);
const nameOf = (c) => { const same = S.cuts.filter((q) => q.dir === c.dir && q.mine === c.mine), n = same.length > 1 ? same.indexOf(c) + 1 : ''; return c.mine ? `囲んだ枠${n}${c.dir ? `（${c.dir}）` : ''}` : c.dir ? `${c.dir}側${n}` : `立面${n}`; };
function say(text, bad = false) { const t = $('cut-tip'); t.textContent = text; t.classList.toggle('bad', bad); }

function setup() {
  const stage = $('cut-stage'), box = $('cut'); layer = svg('svg', { class: 'frames', 'aria-hidden': 'true' });
  V = new Viewer(stage, {
    tap(x, y, tol) { if (!S || S.wait) return; if (S.neu) { say('囲みたい所の角から角へ、斜めに引いてください。'); return; } const c = hit(x, y, tol); if (c && c.id !== S.sel) choose(c.id); else if (!c) { S.sel = null; tools(); draw(); } },
    grab(x, y) { return !!S && !S.wait && hold(x, y); },
    drag(dx, dy) { pull(dx, dy); },
    drop(dx, dy) { drop(dx, dy); },
    view() { draw(); },
    key(e) { return keys(e); },
  });
  stage.append(layer);
  $('cut-x').addEventListener('click', close); $('cut-no').addEventListener('click', close); $('cut-ok').addEventListener('click', decide); $('cut-fit').addEventListener('click', () => V.fit());
  box.addEventListener('cancel', (e) => { e.preventDefault(); if (S && S.neu && S.cuts.length) { S.neu = false; tools(); draw(); } else close(); });
}

// ---------------------------------------------------------------- 枠をさわる

/** さわった所の枠（重なるときは小さいほう） */
const hit = (x, y, tol) => S.cuts.filter((c) => { const r = rectOf(c); return x > r.x0 - tol && x < r.x1 + tol && y > r.y0 - tol && y < r.y1 + tol; }).sort((a, b) => size(rectOf(a)) - size(rectOf(b)))[0];
const size = (r) => (r.x1 - r.x0) * (r.y1 - r.y0);
function choose(id) { const c = S.cuts.find((q) => q.id === id); S.sel = id; c.on = true; S.neu = false; if (narrow()) V.zoomTo(rectOf(c)); tools(); draw(); }

/** 指が、選んでいる枠の角・辺・中のどれをつかんだか */
function hold(x, y) {
  if (S.neu) { S.g = { neu: true, x: clamp(x, 0, S.p.w), y: clamp(y, 0, S.p.h) }; return true; }
  const c = now(); if (!c) return false; const r = rectOf(c), w = r.x1 - r.x0, h = r.y1 - r.y0, out = V.mmPer(24), tx = Math.min(out, w * 0.3), ty = Math.min(out, h * 0.3);
  if (x < r.x0 - out || x > r.x1 + out || y < r.y0 - out || y > r.y1 + out) return false;
  const side = (v, a, b, t) => (v < a + t ? 0 : v > b - t ? 1 : -1), i = side(x, r.x0, r.x1, tx), j = side(y, r.y0, r.y1, ty); S.g = { c, r, x: i < 0 ? null : 'x' + i, y: j < 0 ? null : 'y' + j }; return true;
}
function pull(dx, dy) {
  const g = S && S.g; if (!g) return; const { w, h } = S.p;
  if (g.neu) { const x = clamp(g.x + dx, 0, w), y = clamp(g.y + dy, 0, h); g.r = { x0: Math.min(x, g.x), x1: Math.max(x, g.x), y0: Math.min(y, g.y), y1: Math.max(y, g.y) }; draw(); return; }
  const r = { ...g.r }; if (!g.x && !g.y) { const u = clamp(dx, -r.x0, w - r.x1), v = clamp(dy, -r.y0, h - r.y1); r.x0 += u; r.x1 += u; r.y0 += v; r.y1 += v; }
  if (g.x === 'x0') r.x0 = clamp(r.x0 + dx, 0, r.x1 - LEAST); if (g.x === 'x1') r.x1 = clamp(r.x1 + dx, r.x0 + LEAST, w); if (g.y === 'y0') r.y0 = clamp(r.y0 + dy, 0, r.y1 - LEAST); if (g.y === 'y1') r.y1 = clamp(r.y1 + dy, r.y0 + LEAST, h);
  g.c.r = r; g.c.moved = true; delete S.bad[g.c.id]; draw();
}
function drop(dx, dy) {
  const g = S && S.g; if (!g) return; S.g = null;
  if (g.neu) { if (!(dx || dy) || !g.r || g.r.x1 - g.r.x0 < LEAST || g.r.y1 - g.r.y0 < LEAST) { say('小さすぎました。囲みたい所の角から角へ、斜めに引いてください。', true); draw(); return; } add(g.r); return; }
  if (!dx && !dy) g.c.r = g.r === g.c.home ? null : g.r; tools(); draw();
}
function add(r) {
  const vi = belongs(r, S.p.res.views), c = { id: 'u' + Date.now().toString(36), vi, dir: vi >= 0 ? S.p.res.views[vi].V.dir : dirNear(S.p.sh, r), on: true, r, home: r, mine: true, own: null, fig: null, moved: true };
  // はじめの枠のままだったものは、囲んだ枠に置きかえる
  const auto = S.cuts.filter((q) => q.on && !q.mine && !q.r); if (auto.length === 1) auto[0].on = false; S.cuts.push(c); S.neu = false; S.sel = c.id; if (narrow()) V.zoomTo(r); tools(); draw();
}
function begin() { S.neu = true; S.sel = null; V.fit(); tools(); draw(); }
function keys(e) {
  if (!S || S.wait) return false; if (e.key === 'Escape') return false; const c = now(), n = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!c) return false;
  if (n) { const r = { ...rectOf(c) }, k = V.mmPer(4); if (!e.shiftKey) { r.x0 += n[0] * k; r.y0 += n[1] * k; } r.x1 += n[0] * k; r.y1 += n[1] * k; if (r.x0 >= 0 && r.y0 >= 0 && r.x1 <= S.p.w && r.y1 <= S.p.h && r.x1 - r.x0 >= LEAST && r.y1 - r.y0 >= LEAST) { c.r = r; c.moved = true; delete S.bad[c.id]; tools(); draw(); } return true; }
  if (e.key === 'Delete' || e.key === 'Backspace') { off(c); return true; } return false;
}
/** 枠を使わない（自分で囲んだ枠は消す） */
function off(c) { if (c.mine) S.cuts.splice(S.cuts.indexOf(c), 1); else c.on = false; delete S.bad[c.id]; S.sel = null; tools(); draw(); }

// ---------------------------------------------------------------- 枠を描く・下の操作

function draw() {
  if (!S || !V.canvas || !layer) return; layer.textContent = ''; const px = (r) => { const [x0, y0] = V.toPx(r.x0, r.y0), [x1, y1] = V.toPx(r.x1, r.y1); return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; }, path = (b) => `M${b.x} ${b.y}h${b.w}v${b.h}h${-b.w}z`;
  const lit = S.neu ? (S.g && S.g.r ? [S.g.r] : []) : S.cuts.filter((c) => c.on).map(rectOf); layer.append(svg('path', { class: 'dim', 'fill-rule': 'evenodd', d: `M0 0h${V.vw}v${V.vh}h${-V.vw}z` + lit.map((r) => path(px(r))).join('') }));
  if (S.neu) { if (S.g && S.g.r) { const b = px(S.g.r); layer.append(svg('rect', { class: 'fr on sel', x: b.x, y: b.y, width: b.w, height: b.h })); } return; }
  for (const c of [...S.cuts].sort((a, b) => (a.id === S.sel) - (b.id === S.sel) || size(rectOf(b)) - size(rectOf(a)))) {
    const b = px(rectOf(c)), sel = c.id === S.sel; layer.append(svg('rect', { class: `fr${c.on ? ' on' : ''}${sel ? ' sel' : ''}${S.bad[c.id] ? ' bad' : ''}`, x: b.x, y: b.y, width: b.w, height: b.h }));
    const t = nameOf(c), w = [...t].reduce((a, q) => a + (q.charCodeAt(0) > 255 ? 12 : 7), 0) + 16, x = clamp(b.x, 2, Math.max(2, V.vw - w - 2)), y = b.y - 24 > 2 ? b.y - 24 : b.y + 2, g = svg('g', { class: `tag${c.on ? ' on' : ''}${S.bad[c.id] ? ' bad' : ''}` }), s = svg('text', { x: x + 8, y: y + 15 }); s.textContent = t; g.append(svg('rect', { x, y, width: w, height: 21, rx: 6 }), s); layer.append(g);
    if (sel) for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) layer.append(svg('path', { class: 'knob', d: corner(b, u, v) })); if (sel) for (const [u, v] of [[0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5]]) { const h = u === 0.5, L = Math.min(26, (h ? b.w : b.h) * 0.3); layer.append(svg('path', { class: 'knob', d: h ? `M${b.x + b.w / 2 - L / 2} ${b.y + b.h * v}h${L}` : `M${b.x + b.w * u} ${b.y + b.h / 2 - L / 2}v${L}` })); }
  }
}
const corner = (b, u, v) => { const L = Math.min(22, b.w * 0.25, b.h * 0.25), x = b.x + b.w * u, y = b.y + b.h * v; return `M${x + (u ? -L : L)} ${y}H${x}V${y + (v ? -L : L)}`; };

function tools() {
  if (!S) return; const list = $('cut-list'), row = $('cut-tool'), c = now(), n = S.cuts.filter((q) => q.on).length; list.textContent = ''; row.textContent = '';
  const btn = (text, fn, cls = '') => { const b = el('button', 'ch ' + cls); b.type = 'button'; b.append(text); b.addEventListener('click', fn); return b; };
  for (const q of S.cuts) { const b = btn(nameOf(q), () => { if (!S.wait) choose(q.id); }, q.on ? 'use' : ''); if (q.on) b.insertAdjacentHTML('afterbegin', TICK); b.setAttribute('aria-pressed', String(q.id === S.sel)); b.setAttribute('aria-label', `${nameOf(q)}${q.on ? '（使う）' : ''}`); list.append(b); }
  const neu = btn('＋ 自分で囲む', () => { if (S.wait) return; if (S.neu && S.cuts.length) { S.neu = false; tools(); draw(); } else begin(); }); neu.setAttribute('aria-pressed', String(S.neu)); list.append(neu);
  if (c) {
    const s = el('select'); s.id = 'cut-dir'; s.setAttribute('aria-label', 'この枠の向き'); for (const [v, t] of [['', '向き：なし'], ...DIRS.map((d) => [d, `向き：${d}側`])]) { const o = el('option', '', t); o.value = v; o.selected = v === c.dir; s.append(o); } if (c.dir && !DIRS.includes(c.dir)) { const o = el('option', '', `向き：${c.dir}側`); o.value = c.dir; o.selected = true; s.append(o); }
    s.addEventListener('change', () => { c.dir = s.value; c.moved = true; tools(); draw(); }); row.append(s); if (c.r && !c.mine) row.append(btn('元に戻す', () => { c.r = null; c.moved = true; delete S.bad[c.id]; if (narrow()) V.zoomTo(rectOf(c)); tools(); draw(); })); row.append(btn(c.mine ? 'この枠を消す' : 'この枠は使わない', () => off(c), 'del'));
  }
  row.hidden = !c; $('cut-ok').disabled = !n || S.wait; $('cut-ok').textContent = n > 1 ? `${n}つの範囲で描く` : 'この範囲で描く';
  const bad = c && S.bad[c.id]; if (bad) say(bad, true); else say(S.neu ? '囲みたい所の角から角へ、斜めに引いてください。' : c ? '枠の角や辺を引くと、切り取る範囲が変わります。中を引くと、枠ごと動きます。' : '切り取りたい所の枠をさわってください。指2本で大きく見られます。');
}

const WHY = { read: 'この枠からは、立面図を読み取れませんでした。建物と地面の線がぜんぶ入るように囲んでください（あとから小さくできます）。', empty: 'この枠の中には、建物が見つかりませんでした。枠を建物に合わせてください。' };
async function decide() {
  if (!S || S.wait) return; const my = S, ok = $('cut-ok'), t = ok.textContent; S.wait = true; ok.disabled = true; ok.textContent = '読み取っています…';
  let R; try { R = await S.on.settle(S.cuts); } catch (e) { console.error(e); R = null; } if (S !== my) return; S.wait = false; ok.disabled = false; ok.textContent = t;
  if (!R) { say('うまく読み取れませんでした。もう一度押してください。', true); return; }
  S.bad = {}; S.cuts.forEach((c, i) => { if (c.on && R[i]) S.bad[c.id] = WHY[R[i]] || WHY.read; }); const b = S.cuts.find((c) => S.bad[c.id]); if (b) { S.sel = b.id; tools(); draw(); return; }
  const cuts = S.cuts.map(({ moved, ...c }) => c), done = S.on.done; close(); done(cuts);
}
