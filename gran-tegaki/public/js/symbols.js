// 家具・設備・木・車を、手書きの記号で描く。st は作風（styles.js）
import { paint } from './paint.js';

/** 置くもの：{ t:種類, x,y:中心, w:幅, d:奥行, r:向き(度) }。向き0は背中が上（壁が上） */
export function drawObj(h, st, o) {
  const f = OBJ[o.t];
  if (!f) return;
  const g = frame(o);
  f(h, st, o, g);
}

function frame(o) {
  const a = (o.r || 0) * Math.PI / 180, co = Math.cos(a), si = Math.sin(a), w = o.w, d = o.d;
  const P = (u, v) => [o.x + (u - w / 2) * co - (v - d / 2) * si, o.y + (u - w / 2) * si + (v - d / 2) * co];
  const R = (u0, v0, u1, v1) => [...P(u0, v0), ...P(u1, v0), ...P(u1, v1), ...P(u0, v1)];
  const poly = (list) => list.flatMap(([u, v]) => P(u, v));
  // 角の丸い四角
  const RR = (u0, v0, u1, v1, q) => { const out = [], n = 4; for (const [cu, cv, s] of [[u1 - q, v0 + q, -90], [u1 - q, v1 - q, 0], [u0 + q, v1 - q, 90], [u0 + q, v0 + q, 180]]) for (let i = 0; i <= n; i++) { const t = (s + 90 * i / n) * Math.PI / 180; out.push(...P(cu + Math.cos(t) * q, cv + Math.sin(t) * q)); } return out; };
  const EL = (cu, cv, ru, rv, n = 22) => { const out = []; for (let i = 0; i < n; i++) { const t = i / n * Math.PI * 2; out.push(...P(cu + Math.cos(t) * ru, cv + Math.sin(t) * rv)); } return out; };
  const flat = Math.abs(co) > 0.7;
  return { P, R, RR, EL, poly, along: flat ? 'h' : 'v', across: flat ? 'v' : 'h', w, d, a, x: o.x, y: o.y };
}

const loop = (p) => [...p, p[0], p[1], p[2], p[3]];
const moved = (p, dx, dy) => p.map((v, i) => v + (i % 2 ? dy : dx));

function shadow(h, st, ring, k = 1) {
  if (!st.shadow) return;
  const s = st.shadow;
  h.fill([moved(ring, s.dx * k, s.dy * k)], s.col, { a: s.a, op: 'multiply', rough: 14 });
}
function body(h, st, ring, mat, o) { h.fill([ring], st.paper, { rough: 3 }); if (mat) paint(h, [ring], st.mat[mat], { o }); }
const ink = (h, st, fn, a = 1) => h.ink(st.ink, fn, a);

function chair(h, st, o, g) {
  const { w, d } = g, s = g.RR(0, 0, w, d, Math.min(w, d) * 0.16);
  shadow(h, st, s, 0.55); body(h, st, s, o.mat || 'chair', g.along);
  ink(h, st, () => { h.poly(g.R(0, 0, w, d), { over: 14, w: st.pen * 0.85 }); h.line([...g.P(-10, d * 0.17), ...g.P(w + 10, d * 0.17)], { w: st.pen * 0.8 }); });
}

function table(h, st, o, g) {
  const s = g.R(0, 0, g.w, g.d);
  shadow(h, st, s, 0.9); body(h, st, s, o.mat || 'table', g.along);
  ink(h, st, () => h.poly(s, { over: 30 }));
}

/** 車を上から見た形。前が v=0 側 */
function car(h, st, o, g) {
  const { w, d } = g, q = (l) => curve(l.map(([u, v]) => [u * w, v * d])).flatMap(([u, v]) => g.P(u, v));
  const b = q([[0.2, 0.004], [0.5, -0.008], [0.8, 0.004], [0.94, 0.045], [1, 0.16], [0.995, 0.5], [1, 0.84], [0.96, 0.955], [0.84, 0.995], [0.5, 1.004], [0.16, 0.995], [0.04, 0.955], [0, 0.84], [0.005, 0.5], [0, 0.16], [0.06, 0.045]]);
  const T = st.car[(o.c || 0) % st.car.length];
  shadow(h, st, b, 2.1);
  h.fill([b], st.paper, { rough: 4 });
  if (T.body) paint(h, [b], T.body, { o: g.across });
  const P = (l) => g.poly(l.map(([u, v]) => [u * w, v * d]));
  const front = P([[0.11, 0.315], [0.3, 0.278], [0.5, 0.268], [0.7, 0.278], [0.89, 0.315], [0.79, 0.425], [0.5, 0.408], [0.21, 0.425]]);
  const rear = P([[0.21, 0.845], [0.79, 0.845], [0.87, 0.925], [0.5, 0.94], [0.13, 0.925]]);
  const side = (s) => P([[0.075, 0.345], [0.165, 0.45], [0.165, 0.83], [0.085, 0.9]].map(([u, v]) => [s ? 1 - u : u, v]));
  const roof = P([[0.21, 0.44], [0.79, 0.44], [0.79, 0.835], [0.21, 0.835]]);
  for (const r of [front, rear, side(0), side(1)]) paint(h, [r], T.glass, { o: g.along });
  if (T.roof) paint(h, [roof], T.roof, { o: g.across });
  const W = st.pen;
  ink(h, st, () => {
    h.line(loop(b), { w: W * 1.15, wob: 0.6 });
    for (const r of [front, rear]) h.poly(r, { over: 6, w: W * 0.7 });
    h.poly(side(0), { over: 8, w: W * 0.6 }); h.poly(side(1), { over: 8, w: W * 0.6 });
    h.poly(roof, { over: 12, w: W * 0.6 });
    for (const s of [0, 1]) {
      const U = (u) => (s ? 1 - u : u) * w;
      h.line([...g.P(U(0.24), 0.275 * d), ...g.P(U(0.3), 0.04 * d)], { w: W * 0.55 });
      h.line([...g.P(U(0.055), 0.1 * d), ...g.P(U(0.24), 0.02 * d)], { w: W * 0.6 });
      h.line([...g.P(U(0.05), 0.95 * d), ...g.P(U(0.2), 0.975 * d)], { w: W * 0.6 });
      h.line([...g.P(U(0.02), 0.33 * d), ...g.P(U(-0.07), 0.318 * d), ...g.P(U(-0.075), 0.345 * d), ...g.P(U(0.02), 0.36 * d)], { w: W * 0.7 });
      h.line([...g.P(U(0.075), 0.63 * d), ...g.P(U(0.17), 0.63 * d)], { w: W * 0.8 });
    }
  });
  if (T.gleam) h.ink('#fff', () => { h.line([...g.P(0.3 * w, 0.4 * d), ...g.P(0.47 * w, 0.29 * d)], { w: 40 }); h.line([...g.P(0.42 * w, 0.4 * d), ...g.P(0.55 * w, 0.29 * d)], { w: 18 }); }, 0.75);
}

/** 点をなめらかにつなぐ（閉じた曲線） */
export function curve(p, k = 5) {
  const n = p.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = p[(i - 1 + n) % n], b = p[i], c = p[(i + 1) % n], d = p[(i + 2) % n];
    for (let j = 0; j < k; j++) { const t = j / k, t2 = t * t, t3 = t2 * t; out.push([0, 1].map((m) => 0.5 * (2 * b[m] + (c[m] - a[m]) * t + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t2 + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t3))); }
  }
  return out;
}

const ring = (x, y, r, n = 26) => { const p = []; for (let i = 0; i < n; i++) p.push(x + Math.cos(i / n * 6.2832) * r, y + Math.sin(i / n * 6.2832) * r); return p; };

const TREE = {
  /** 方眼フリーハンド：二重の円＋右上に黄緑の三日月＋白い中心＋点線 */
  double(h, st, x, y, r) {
    const c = ring(x, y, r);
    h.fill([c], '#fff', { rough: 5 });
    h.fill([c], st.leaf[0], { a: 0.85, rough: 8 });
    h.within([c], () => {
      for (const [col, a, k, q] of [[st.leaf[1], 0.8, 0.2, 0.94], [st.leaf[2], 0.55, 0.3, 0.97]]) h.ink(col, () => { h.area([ring(x, y, r * 1.1)], { rough: 6 }); h.area([ring(x - r * k, y + r * k * 0.75, r * q)], { rough: 22 }); }, a, 'source-over', 'evenodd');
      h.light(x - r * 0.06, y + r * 0.04, r * 0.85, 0.98);
      h.ink(st.leaf[1], () => { for (let i = 0; i < 9; i++) { const a = h.rand(0, 6.28), q = r * h.rand(0.4, 0.85); h.blob(x + Math.cos(a) * q, y + Math.sin(a) * q, r * h.rand(0.03, 0.09), { flat: 0.6, a0: a }); } }, 0.55);
    });
    ink(h, st, () => { h.circle(x, y, r, { w: st.pen * 1.15 }); h.circle(x, y, r * 1.035, { w: st.pen * 0.55, turn: h.rand(0.55, 0.9) }); h.circle(x, y, r * 0.05, { w: st.pen * 0.6 }); for (let i = 0; i < 4; i++) { const a = h.rand(0, 6.28); h.line([x + Math.cos(a) * r * 0.96, y + Math.sin(a) * r * 0.96, x + Math.cos(a + 0.06) * r * 1.12, y + Math.sin(a + 0.06) * r * 1.12], { w: st.pen * 0.7 }); } });
    h.ink(st.ink, () => { for (let i = 0, n = Math.round(r / 11); i < n; i++) { const a = i / n * 6.2832; h.dot(x + Math.cos(a) * r * 1.1 + r * 0.03, y + Math.sin(a) * r * 1.1 - r * 0.03, 6); } }, 0.5);
  },
  /** 色えんぴつ・マーカー：左上が明るく、右下に濃い三日月 */
  marker(h, st, x, y, r) {
    const c = ring(x, y, r), L = st.leaf;
    if (st.shadow) h.fill([ring(x + r * 0.12, y + r * 0.14, r)], st.shadow.col, { a: st.shadow.a * 0.7, op: 'multiply', rough: 30 });
    h.fill([c], '#fff', { rough: 4 });
    h.fill([c], L[0], { rough: 10 });
    h.within([c], () => {
      for (const [col, a, k, q] of [[L[1], 0.75, 0.16, 0.98], [L[2], 0.8, 0.3, 1.02], [L[3], 0.85, 0.46, 1.1]]) h.ink(col, () => { h.area([ring(x, y, r * 1.2)], { rough: 0 }); h.area([ring(x - r * k, y - r * k, r * q)], { rough: 40 }); }, a, 'source-over', 'evenodd');
      h.ink(L[1], () => { for (let i = 0; i < 12; i++) h.blob(x + h.rand(-0.7, 0.7) * r, y + h.rand(-0.7, 0.7) * r, r * h.rand(0.05, 0.15), { flat: 0.6 }); }, 0.45);
      h.light(x - r * 0.38, y - r * 0.38, r * 0.62, 0.92);
      h.ink(L[3], () => { for (let i = 0; i < 6; i++) { const a = h.rand(-0.4, 1.9); h.blob(x + Math.cos(a) * r * 0.72, y + Math.sin(a) * r * 0.72, r * h.rand(0.05, 0.12), { flat: 0.6 }); } }, 0.7);
    });
    h.grain([c], 'pencil', 0.5);
    ink(h, st, () => { h.circle(x, y, r, { w: st.pen * 0.95 }); h.circle(x, y, r * 1.02, { w: st.pen * 0.5, turn: 0.6 }); });
  },
  /** 茶マーカー：濃い緑＋放射状の枝＋左上に灰紫の影 */
  branch(h, st, x, y, r) {
    const c = ring(x, y, r), L = st.leaf;
    if (st.shadow) h.fill([ring(x - r * 0.2, y - r * 0.17, r * 1.02)], st.shadow.col, { a: st.shadow.a, op: 'multiply', rough: 26 });
    h.fill([c], '#fff', { rough: 4 }); h.fill([c], L[1], { rough: 16 });
    h.within([c], () => { h.ink(L[2], () => { for (let i = 0; i < 12; i++) h.blob(x + h.rand(-0.8, 0.8) * r, y + h.rand(-0.8, 0.8) * r, r * h.rand(0.12, 0.28), { flat: 0.6 }); }, 0.5); h.ink(L[0], () => { for (let i = 0; i < 5; i++) h.blob(x + h.rand(-0.2, 0.8) * r, y + h.rand(-0.2, 0.8) * r, r * h.rand(0.1, 0.22), { flat: 0.7 }); }, 0.6); });
    ink(h, st, () => { h.circle(x, y, r, { w: st.pen * 0.9 }); const n = 9, s = h.rand(0, 6); for (let i = 0; i < n; i++) { const a = s + i / n * 6.2832 + h.rand(-0.15, 0.15), q = h.rand(0.6, 0.92) * r; h.line([x, y, x + Math.cos(a + 0.05) * q * 0.5, y + Math.sin(a + 0.05) * q * 0.5, x + Math.cos(a) * q, y + Math.sin(a) * q], { w: st.pen * 0.6, tip: 0.2 }); } });
  },
  /** 淡彩：丸い輪郭線と、少しずれた緑のにじみ */
  wash(h, st, x, y, r) {
    const L = st.leaf;
    h.ink(L[0], () => h.blob(x + r * 0.1, y + r * 0.14, r * 1.02, { bump: 0.3 }), 0.6, 'multiply');
    h.ink(L[1], () => h.blob(x + r * 0.24, y + r * 0.28, r * 0.66, { bump: 0.4 }), 0.5, 'multiply');
    h.ink(L[2], () => h.blob(x + r * 0.34, y + r * 0.38, r * 0.36, { bump: 0.5 }), 0.45, 'multiply');
    ink(h, st, () => { h.circle(x, y, r * 0.98, { w: st.pen * 0.95 }); h.circle(x - r * 0.02, y, r * 1.02, { w: st.pen * 0.65, turn: 0.75 }); });
  },
  /** もくもくした輪郭＋緑の点 */
  cloud(h, st, x, y, r) {
    const L = st.leaf, n = Math.max(9, Math.round(r / 75)), p = [];
    h.ink('#fff', () => h.area([ring(x, y, r)], { rough: 6 }));
    h.within([ring(x, y, r * 0.98)], () => { for (let j = 0; j < 3; j++) h.ink(L[j], () => { for (let i = 0, m = Math.round((r / 105) ** 2 * 1.5); i < m; i++) { const a = h.rand(0, 6.28), q = r * Math.sqrt(h.r()) * 0.93; h.blob(x + Math.cos(a) * q, y + Math.sin(a) * q, h.rand(38, 78), { flat: 0.68, a0: h.rand(0, 3) }); } }, 0.85); });
    for (let i = 0; i < n; i++) { const a0 = i / n * 6.2832, a1 = (i + 1) / n * 6.2832, bx = x + Math.cos((a0 + a1) / 2) * r * 0.96, by = y + Math.sin((a0 + a1) / 2) * r * 0.96, q = r * Math.sin(Math.PI / n) * 1.12, m = (a0 + a1) / 2; for (let j = 0; j <= 6; j++) { const t = m - 1.75 + 3.5 * j / 6; p.push(bx + Math.cos(t) * q, by + Math.sin(t) * q); } }
    ink(h, st, () => h.line([...p, p[0], p[1]], { w: st.pen * 0.75, wob: 0.6 }));
  },
};

const OBJ = {
  tree(h, st, o) { TREE[st.tree](h, st, o.x, o.y, o.w / 2); },
  car, chair,
  stool(h, st, o, g) { const s = g.EL(g.w / 2, g.d / 2, g.w / 2, g.d / 2); shadow(h, st, s, 0.55); body(h, st, s, o.mat || 'chair', g.along); ink(h, st, () => h.circle(o.x, o.y, g.w / 2, { w: st.pen * 0.85 })); },
  table, desk: table, low: table,
  round(h, st, o, g) { const s = g.EL(g.w / 2, g.d / 2, g.w / 2, g.d / 2); shadow(h, st, s, 0.8); body(h, st, s, o.mat || 'table', g.along); ink(h, st, () => { h.circle(o.x, o.y, g.w / 2); }); },
  tv(h, st, o, g) {
    const s = g.R(0, 0, g.w, g.d); shadow(h, st, s, 0.7); body(h, st, s, 'board', g.along);
    ink(h, st, () => { h.poly(s, { over: 26 }); });
    h.ink(st.dark, () => h.line([...g.P(g.w * 0.2, g.d * 0.42), ...g.P(g.w * 0.8, g.d * 0.42)], { w: 55, tip: 1, wob: 0.4 }), 0.92);
    ink(h, st, () => h.line([...g.P(g.w * 0.34, g.d * 0.62), ...g.P(g.w * 0.66, g.d * 0.62)], { w: st.pen * 0.7 }));
  },
  sofa(h, st, o, g) {
    const { w, d } = g, s = g.RR(0, 0, w, d, 70), bk = d * 0.24, ar = Math.min(190, w * 0.1), n = Math.max(1, Math.round((w - 2 * ar) / 640));
    shadow(h, st, s, 1.1); body(h, st, s, 'sofa', g.along);
    paint(h, [g.R(ar, bk, w - ar, d - 20)], st.mat.seat, { o: g.along });
    if (st.mat.cushion) for (const u of [ar + 60, w - ar - 330]) { if (u > w / 2 && n < 2) continue; const c = g.poly([[u + 40, bk - 30], [u + 270, bk + 20], [u + 230, bk + 250], [u, bk + 200]]); h.fill([c], st.paper, { rough: 3 }); paint(h, [c], st.mat.cushion, { o: g.along }); ink(h, st, () => { h.poly(c, { over: 8, w: st.pen * 0.7 }); }); if (n < 3) break; }
    ink(h, st, () => {
      h.line(loop(s), { w: st.pen * 1.05 }); h.line([...g.P(ar, bk), ...g.P(w - ar, bk)], { w: st.pen * 0.8, over: 12 });
      h.line([...g.P(ar, bk * 0.6), ...g.P(ar, d)], { w: st.pen * 0.8 }); h.line([...g.P(w - ar, bk * 0.6), ...g.P(w - ar, d)], { w: st.pen * 0.8 });
      for (let i = 1; i < n; i++) h.line([...g.P(ar + (w - 2 * ar) * i / n, bk), ...g.P(ar + (w - 2 * ar) * i / n, d)], { w: st.pen * 0.75 });
    });
  },
  rug(h, st, o, g) {
    const s = g.R(0, 0, g.w, g.d);
    paint(h, [s], st.mat.rug, { o: g.along });
    ink(h, st, () => { for (const v of [0, g.d]) for (let u = 30; u < g.w; u += h.rand(55, 85)) h.line([...g.P(u, v), ...g.P(u + h.rand(-12, 12), v + (v ? 60 : -60))], { w: st.pen * 0.5 }); }, 0.55);
  },
  bed(h, st, o, g) {
    const { w, d } = g, s = g.R(0, 0, w, d), n = w > 1250 ? 2 : 1;
    shadow(h, st, s, 1.1); body(h, st, s, 'sheet', g.along);
    const bl = g.poly([[-10, d * 0.32], [w * 0.62, d * 0.32], [w + 10, d * 0.42], [w + 10, d + 5], [-10, d + 5]]);
    h.fill([bl], st.paper, { rough: 4 }); paint(h, [bl], st.mat.blanket, { o: g.across });
    ink(h, st, () => {
      h.poly(s, { over: 26 }); h.line([...g.P(0, d * 0.32), ...g.P(w * 0.62, d * 0.32), ...g.P(w, d * 0.42)], { w: st.pen * 0.85 }); h.line([...g.P(w * 0.62, d * 0.32), ...g.P(w * 0.72, d * 0.45), ...g.P(w, d * 0.42)], { w: st.pen * 0.7 });
    });
    for (let i = 0; i < n; i++) { const u0 = w * (i + 0.5) / n - 290, p = g.RR(u0, 90, u0 + 580, 430, 60); h.fill([p], st.paper, { rough: 6 }); ink(h, st, () => { h.line(loop(p), { w: st.pen * 0.85 }); h.line([...g.P(u0 + 80, 330), ...g.P(u0 + 240, 270)], { w: st.pen * 0.5 }); }); }
  },
  plant(h, st, o) {
    const r = o.w / 2, L = st.leaf, n = 9, s = h.rand(0, 6);
    if (st.shadow) h.ink(st.shadow.col, () => h.blob(o.x + st.shadow.dx * 0.5, o.y + st.shadow.dy * 0.5, r * 0.72), st.shadow.a, 'multiply');
    for (const [col, k, w] of [[L[1], 1, 95], [L[3] || L[2], 0.8, 48]]) h.ink(col, () => { for (let i = 0; i < n; i++) { const a = s + i / n * 6.2832 + h.rand(-0.2, 0.2), q = r * k * h.rand(0.75, 1.05); h.line([o.x, o.y, o.x + Math.cos(a) * q * 0.5, o.y + Math.sin(a) * q * 0.5, o.x + Math.cos(a + 0.12) * q, o.y + Math.sin(a + 0.12) * q], { w, tip: 0.05 }); } }, 0.9);
    ink(h, st, () => { for (let i = 0; i < n; i++) { const a = s + i / n * 6.2832 + h.rand(-0.2, 0.2), q = r * h.rand(0.7, 1.05); h.line([o.x, o.y, o.x + Math.cos(a + 0.1) * q, o.y + Math.sin(a + 0.1) * q], { w: st.pen * 0.55, tip: 0.2 }); } }, 0.8);
  },
  toilet(h, st, o, g) {
    const { w, d } = g, tk = g.R(w * 0.03, 0, w * 0.97, d * 0.24), b = g.EL(w / 2, d * 0.62, w * 0.44, d * 0.38);
    shadow(h, st, b, 0.5); body(h, st, tk, 'ceramic', g.along); body(h, st, b, 'ceramic', g.along); paint(h, [g.EL(w / 2, d * 0.64, w * 0.28, d * 0.26)], st.mat.water, { o: g.along });
    ink(h, st, () => { h.poly(tk, { over: 14, w: st.pen * 0.9 }); h.line(loop(b), { w: st.pen * 0.95 }); h.line(loop(g.EL(w / 2, d * 0.64, w * 0.29, d * 0.27)), { w: st.pen * 0.6 }); });
  },
  tub(h, st, o, g) {
    const { w, d } = g, s = g.R(0, 0, w, d), q = Math.min(w, d) * 0.12, i = g.RR(q, q, w - q, d - q, Math.min(w, d) * 0.2);
    body(h, st, s, 'ceramic', g.along); paint(h, [i], st.mat.bathwater, { o: g.along });
    ink(h, st, () => { h.poly(s, { over: 22 }); h.line(loop(i), { w: st.pen * 0.9 }); });
  },
  basin(h, st, o, g) {
    const { w, d } = g, s = g.RR(w * 0.06, d * 0.08, w * 0.94, d * 0.95, Math.min(w, d) * 0.22);
    h.fill([s], st.paper, { rough: 3 }); paint(h, [s], st.mat.water, { o: g.along });
    ink(h, st, () => { h.line(loop(s), { w: st.pen * 0.95 }); h.line([...g.P(w / 2, 0), ...g.P(w / 2, d * 0.42)], { w: st.pen * 1.2, tip: 1 }); });
  },
  sink(h, st, o, g) {
    const { w, d } = g, s = g.RR(0, 0, w, d, 45);
    h.fill([s], st.paper, { rough: 3 }); paint(h, [g.RR(35, 35, w - 35, d - 35, 40)], st.mat.water, { o: g.along });
    ink(h, st, () => { h.poly(g.R(0, 0, w, d), { over: 18, w: st.pen * 0.95 }); h.line([...g.P(w / 2, -20), ...g.P(w / 2 + 10, d * 0.45)], { w: st.pen * 1.1, tip: 1 }); });
  },
  stove(h, st, o, g) {
    const { w, d } = g, s = g.R(0, 0, w, d), r = Math.min(w, d) * 0.19;
    body(h, st, s, 'stove', g.along);
    ink(h, st, () => { h.poly(s, { over: 18, w: st.pen * 0.95 }); for (const [u, v, k] of [[0.27, 0.36, 1], [0.73, 0.36, 1], [0.5, 0.76, 0.72]]) { const [x, y] = g.P(u * w, v * d); h.circle(x, y, r * k, { w: st.pen * 0.85 }); h.circle(x, y, r * k * 0.45, { w: st.pen * 0.6 }); } });
  },
  box(h, st, o, g) { // 冷蔵庫 R・洗濯機 W
    const s = g.R(0, 0, g.w, g.d); shadow(h, st, s, 0.6); body(h, st, s, 'box', g.along);
    ink(h, st, () => h.poly(s, { over: 24 }));
    h.text(o.s, o.x, o.y, Math.min(g.w, g.d) * 0.46, { font: st.font.en, col: st.ink });
  },
  zabuton(h, st, o, g) { const s = g.RR(0, 0, g.w, g.d, 60); body(h, st, s, 'chair', g.along); ink(h, st, () => { h.line(loop(s), { w: st.pen * 0.8 }); }); },
  stone(h, st, o) { const t = h.rand(0, 9), p = []; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832, q = o.w / 2 * (0.86 + 0.24 * Math.sin(t + i * 2.4)); p.push([o.x + Math.cos(a) * q, o.y + Math.sin(a) * q * 0.86]); } const s = curve(p, 3).flat(); shadow(h, st, s, 0.6); body(h, st, s, 'stone', 'h'); ink(h, st, () => h.line(loop(s), { w: st.pen * 0.85 })); },
};
export const KINDS = Object.keys(OBJ);
