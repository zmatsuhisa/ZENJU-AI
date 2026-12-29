// 平面図と立面図を、同じ縮尺で1枚の紙に並べて描く
import { Hand, makeTiles } from './pen.js';
import { drawPlan, drawGrid } from './draw.js';
import { drawElev } from './elevdraw.js';
import { drawTrace } from './trace.js';

const GAP = 500, EDGE = 420, HEAD = 760;

/**
 * 並べ方を決める。items: [{ kind:'elev'|'plan'|'trace', box, title, … }]。shape: 'tate' 縦長 / 'yoko' 横長 / 'auto'
 * @returns {{ w, h, items }} w,h は mm。items には置き場所 at:{x,y} を付ける
 */
export function layout(items, { shape = 'auto', grid = null } = {}) {
  const size = (q) => ({ w: q.box.x1 - q.box.x0, h: q.box.y1 - q.box.y0 + (q.title && q.kind === 'plan' ? HEAD : 0) });
  const E = items.filter((q) => q.kind === 'elev'), P = items.filter((q) => q.kind === 'plan'), T = items.filter((q) => q.kind === 'trace').map((q) => [q]), cand = []; // 線だけ手書きの図は、1段に1つ
  const rows = (L, n) => { const o = []; for (let i = 0; i < L.length; i += n) o.push(L.slice(i, i + n)); return o; };
  for (let a = 1; a <= Math.max(1, E.length); a++) for (let b = 1; b <= Math.max(1, P.length); b++) {
    const R = [...rows(E, a), ...rows(P, b), ...T], W = Math.max(...R.map((r) => r.reduce((s, q) => s + size(q).w, 0) + GAP * (r.length - 1))) + EDGE * 2, H = R.reduce((s, r) => s + Math.max(...r.map((q) => size(q).h)), 0) + GAP * (R.length - 1) + EDGE * 2;
    // A3 などの紙にいっぱいに置いたとき、図が占める割合が大きいものを選ぶ（紙の短い辺 : 長い辺 = 1 : √2）
    const k = Math.max(shape === 'yoko' ? 0 : Math.min(1 / W, Math.SQRT2 / H), shape === 'tate' ? 0 : Math.min(Math.SQRT2 / W, 1 / H));
    cand.push({ R, W, H, cost: -items.reduce((s, q) => s + size(q).w * size(q).h, 0) * k * k * (b === P.length ? 1.08 : 1) }); // 1階と2階は、できれば横に並べる
  }
  const c = cand.sort((p, q) => p.cost - q.cost)[0];
  let y = EDGE, ref = null; const out = [];
  for (const r of c.R) {
    const w = r.reduce((s, q) => s + size(q).w, 0) + GAP * (r.length - 1), h = Math.max(...r.map((q) => size(q).h)); let x = (c.W - w) / 2;
    for (const q of r) {
      const s = size(q), at = { x, y: y + (q.kind === 'plan' ? (h - s.h) / 2 : h - s.h) }, o = { ...q, at, w: s.w, h: s.h };
      if (grid && q.origin) { // 方眼を、どの図でも壁の中心に合わせる
        const gx = at.x + q.origin.x - q.box.x0, gy = at.y + q.origin.y - q.box.y0; if (!ref) ref = { x: gx, y: gy };
        const f = (v, r0) => { const d = ((v - r0) % grid + grid) % grid; return d > grid / 2 ? grid - d : -d; }; at.x += f(gx, ref.x); at.y += f(gy, ref.y);
      }
      out.push(o); x += s.w + GAP;
    }
    y += h + GAP;
  }
  return { w: c.W, h: c.H, items: out, ref };
}

/** 画像の細かさ：長い辺と面積の上限から、1mm の画素数を決める */
export const fit = (L, long = 3500, area = 15.5e6) => Math.min(long / Math.max(L.w, L.h), Math.sqrt(area / (L.w * L.h)));

/** 1枚ぶんを描く。step(i, n) は図を1つ描くたびに呼ぶ（待てる関数でもよい。false を返すと、そこでやめる）。only は描き直す図の番号（なければ全部） */
export async function drawSheet(ctx, L, st, k, { create, step, seed = 11, only = null } = {}) {
  const tiles = makeTiles(ctx, create), h = new Hand(ctx, { x0: 0, y0: 0, k, tiles }, seed), box = { x0: 0, y0: 0, x1: L.w, y1: L.h };
  const base = () => { h.fill([[-99, -99, L.w + 99, -99, L.w + 99, L.h + 99, -99, L.h + 99]], st.paper, { rough: 0 }); if (st.grid) drawGrid(h, st, L.ref ? L.ref.x : EDGE, L.ref ? L.ref.y : EDGE, box); if (L.note) h.seed('note').text(L.note, L.w - 160, L.h - 170, 170, { font: /[^\x00-\x7f]/.test(L.note) ? st.font.ja : st.font.en, col: st.ink, a: 0.72, align: 'right' }); };
  if (!only) base();
  for (let i = 0; i < L.items.length; i++) {
    if (only && !only.includes(i)) continue;
    const q = L.items[i]; if (step && (await step(i, L.items.length, q)) === false) return null;
    ctx.save();
    const x = q.at.x * k, y = q.at.y * k; ctx.beginPath(); ctx.rect(Math.floor(x - 200 * k), Math.floor(y - 200 * k), Math.ceil((q.w + 400) * k), Math.ceil((q.h + 400) * k)); ctx.clip(); if (only) base();
    if (q.kind === 'plan') { drawPlan(ctx, q.D, st, q.box, k, { create, over: true, at: q.at, objs: q.objs, labels: q.labels, seed: q.seed || seed }); if (q.title) planTitle(h.seed('t' + i), st, q, k); }
    else if (q.kind === 'trace') drawTrace(ctx, q.T, st, q.box, k, { create, at: q.at, title: q.title });
    else drawElev(ctx, q.V, st, q.box, k, { create, over: true, at: q.at, objs: q.objs, title: q.title, tone: q.tone, seed: q.seed || seed + 10 });
    ctx.restore();
  }
  if (step) await step(L.items.length, L.items.length, null);
  return h;
}

/** 平面図の題名と、長さの目もり */
function planTitle(h, st, q) {
  const s = q.title, ja = /[^\x00-\x7f]/.test(s), H = 430, w = s.length * H * (ja ? 1.0 : 0.62), cx = q.at.x + q.w / 2, y = q.at.y + q.h - HEAD * 0.52, x = cx - (w + 3900) / 2;
  h.pen = st.pen; h.wob = st.wob;
  h.text(s, x, y, H, { font: ja ? st.font.ja : st.font.en, col: st.ink, align: 'left', rot: -0.6 });
  h.ink(st.ink, () => { h.line([x - 120, y + H * 0.68, x + w + 160, y + H * 0.64], { w: st.pen * 0.9 }); });
  const bx = x + w + 900, by = y + H * 0.28; // 0〜3m
  h.ink(st.ink, () => { h.line([bx, by, bx + 3000, by], { w: st.pen * 0.8, wob: 0.6 }); for (let i = 0; i <= 3; i++) h.line([bx + i * 1000, by - (i % 3 ? 70 : 120), bx + i * 1000, by + (i % 3 ? 40 : 60)], { w: st.pen * 0.8, wob: 0.5 }); });
  for (const [v, t] of [[0, '0'], [3000, '3m']]) h.text(t, bx + v, by - 260, 210, { font: st.font.en, col: st.ink });
}
export { GAP, EDGE, HEAD };
