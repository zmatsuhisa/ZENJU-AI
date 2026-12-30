// 絵の設計図（model.js）を、選んだ作風の手書きで描く
import { Hand, makeTiles, offset } from './pen.js';
import { paint } from './paint.js';
import { drawObj } from './symbols.js';
import { boxOf, spans } from './shape.js';

const FIX = { toilet: 'toilet', tub: 'tub', basin: 'basin', sink: 'sink', stove: 'stove', fridge: 'box', washer: 'box' };

/** 紙に入れる範囲（mm）。まわりに庭のぶんの余白をとる */
export function viewBox(D, margin = 2600) {
  const m = typeof margin === 'number' ? { l: margin, t: margin, r: margin, b: margin } : margin;
  const b = { ...D.box };
  for (const r of D.rooms) { b.x0 = Math.min(b.x0, r.box.x0); b.y0 = Math.min(b.y0, r.box.y0); b.x1 = Math.max(b.x1, r.box.x1); b.y1 = Math.max(b.y1, r.box.y1); }
  return { x0: b.x0 - m.l, y0: b.y0 - m.t, x1: b.x1 + m.r, y1: b.y1 + m.b };
}

/**
 * @param ctx 描く先  @param D 設計図  @param st 作風  @param box 紙の範囲(mm)  @param k 1mm の画素数
 * @param opt { objs:家具や木, labels:[{s,x,y,h,…}], seed, create(w,h) }
 */
export function drawPlan(ctx, D, st, box, k, opt) {
  const h = new Hand(ctx, { x0: box.x0, y0: box.y0, k, tiles: tilesFor(ctx, opt.create) }, opt.seed || 11);
  h.wob = st.wob; h.pen = st.pen; if (opt.at) { h.ox -= opt.at.x; h.oy -= opt.at.y; }
  const full = [[box.x0 - 99, box.y0 - 99, box.x1 + 99, box.y0 - 99, box.x1 + 99, box.y1 + 99, box.x0 - 99, box.y1 + 99]];
  if (!opt.over) { h.fill(full, st.paper, { rough: 0 }); if (st.grid) drawGrid(h, st, D.box.x0 + D.wallT / 2, D.box.y0 + D.wallT / 2, box); }
  const objs = opt.objs || [];
  drawSite(h, st, D, box, objs.filter((o) => SITE.has(o.t)));

  for (const r of D.rooms) drawRoom(h.seed('r' + r.id), st, r, D);
  D.stairs.forEach((t, i) => drawStairs(h.seed('s' + i), st, t, D));
  h.seed('lines');
  // 棚・台・段差の線
  h.ink(st.ink, () => { for (const l of D.lines) h.line(l.o === 'h' ? [l.a, l.c, l.b, l.c] : [l.c, l.a, l.c, l.b], { over: 22, w: st.pen * 0.85 }); });
  for (const c of D.counters) {
    const b = c.box, p = [b.x0, b.y0, b.x1, b.y0, b.x1, b.y1, b.x0, b.y1];
    if (st.shadow) h.fill([p.map((v, i) => v + (i % 2 ? st.shadow.dy : st.shadow.dx))], st.shadow.col, { a: st.shadow.a, op: 'multiply', rough: 14 });
    h.fill([p], st.paper, { rough: 3 }); paint(h, [p], st.mat.counter, { o: c.o }); h.ink(st.ink, () => h.poly(p, { over: 26 }));
  }
  const put = (o) => drawObj(h.seed('o' + o.id), st, o);
  D.fixtures.forEach((f, i) => drawObj(h.seed('f' + i), st, fixtureObj(f)));
  const out = objs.filter((o) => !SITE.has(o.t));
  out.filter((q) => q.t === 'rug').forEach(put);
  out.filter((q) => q.t !== 'rug' && q.t !== 'tree' && q.t !== 'car').forEach(put);
  drawWalls(h.seed('walls'), st, D);
  D.openings.forEach((q, i) => drawOpening(h.seed('w' + i), st, q));
  D.doors.forEach((d, i) => drawDoor(h.seed('d' + i), st, d));
  out.filter((q) => q.t === 'car').forEach(put);
  out.filter((q) => q.t === 'tree').forEach(put);
  for (const l of opt.labels || []) drawLabel(h.seed('l' + (l.id || l.s)), st, l);
  return h;
}

const SITE = new Set(['hedge', 'road', 'joint', 'path']);
let TILES = new WeakMap();
function tilesFor(ctx, create) { let t = TILES.get(ctx); if (!t && create) { t = makeTiles(ctx, create); TILES.set(ctx, t); } return t || {}; }

export function fixtureObj(f) {
  const b = f.box, w = b.x1 - b.x0, d = b.y1 - b.y0, r = f.r || 0, s = r % 180 === 0;
  return { t: FIX[f.t] || 'box', x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, w: s ? w : d, d: s ? d : w, r, s: f.t === 'fridge' ? 'R' : f.t === 'washer' ? 'W' : '' };
}

// ---------------------------------------------------------------- 方眼

/** 910mm の点線の方眼。(bx, by) を通るように引く（壁の中心に合わせる） */
export function drawGrid(h, st, bx, by, box) {
  const g = st.grid, P = g.pitch;
  h.ink(g.col, () => {
    const c = h.c, q = Math.max(1, g.w * h.k), dash = 46 * h.k, gap = 38 * h.k;
    for (let x = bx - Math.ceil((bx - box.x0) / P) * P; x < box.x1; x += P) for (let y = h.Y(box.y0); y < h.Y(box.y1); y += dash + gap) c.rect(h.X(x) - q / 2, y, q, dash);
    for (let y = by - Math.ceil((by - box.y0) / P) * P; y < box.y1; y += P) for (let x = h.X(box.x0); x < h.X(box.x1); x += dash + gap) c.rect(x, h.Y(y) - q / 2, dash, q);
  }, g.a);
}

// ---------------------------------------------------------------- 部屋

const WET = new Set(['wc', 'bath', 'utility', 'sanitary']);
const longSide = (b) => (b.x1 - b.x0 >= b.y1 - b.y0 ? 'h' : 'v');

function floorSpec(st, r) {
  if (r.kind === 'shelf') return st.mat.shelf;
  if (r.kind === 'counter') return st.mat.counter;
  if (r.kind === 'closet') return st.floor.plain;
  const z = st.zone[r.kind], g = r.floor === 'vinyl' && !r.floorSet && !WET.has(r.kind) ? 'wood' : r.floor, f = z && !r.floorSet ? z : g; // 居室のフロアタイルは板の床として描く
  return st.floor[f] === undefined ? null : st.floor[f];
}

function drawRoom(h, st, r, D) {
  const spec = floorSpec(st, r), o = longSide(r.box);
  // 方眼が部屋の中では薄くなるように、先に紙の色をのせる
  h.fill(r.rings, st.paper, { a: st.grid ? 0.72 : 1, rough: 3 });
  if (spec) paint(h, r.rings, spec, { o });
  if (r.kind === 'void') voidMark(h, st, r);
  if (r.kind === 'shelf' && r.hang) hangers(h, st, r, o);
  if (r.kind === 'closet' && r.label) hangers(h, st, r, o);
}

function voidMark(h, st, r) {
  const b = r.box;
  h.within(r.rings, () => h.ink(st.ink, () => { h.line([b.x0, b.y0, b.x1, b.y1], { w: st.pen * 0.6, dry: 0.3 }); h.line([b.x0, b.y1, b.x1, b.y0], { w: st.pen * 0.6, dry: 0.3 }); }, 0.6));
}

/** ハンガーパイプ：1本の線に、服の短い線を不ぞろいに並べる */
function hangers(h, st, r, o) {
  const b = r.box, c = o === 'h' ? (b.y0 + b.y1) / 2 : (b.x0 + b.x1) / 2, D = o === 'h' ? b.y1 - b.y0 : b.x1 - b.x0;
  if (D < 260) return;
  h.within(r.rings, () => h.ink(st.ink, () => {
    for (const [p, q] of spans(r.rings, o, c)) {
      if (q - p < 400) continue;
      const L = (a, u, e, v, w) => h.line(o === 'h' ? [a, u, e, v] : [u, a, v, e], { w, wob: 0.7 });
      L(p + 20, c, q - 20, c, st.pen * 0.75);
      const n = Math.min(210, D * 0.32);
      for (let t = p + 90; t < q - 80; t += h.rand(70, 210)) { const s = h.rand(-55, 55); L(t - s, c - n * h.rand(0.8, 1), t + s, c + n * h.rand(0.8, 1), st.pen * h.rand(0.5, 0.85)); }
    }
  }, 0.85));
}

function drawStairs(h, st, t, D) {
  const at = (c, v) => (t.o === 'h' ? [v, c] : [c, v]);
  h.ink(st.ink, () => { for (const c of t.cs) h.line([...at(c, t.a), ...at(c, t.b)], { over: 12, w: st.pen * 0.85 }); });
  h.ink(st.ink, () => { for (const f of t.fan || []) h.line(f, { over: 12, w: st.pen * 0.85 }); });
  if (t.prev !== undefined) return; // 折り返しの続き：矢印は、始まりの側でまとめて描く
  const u = D.stairs[t.next], m = (t.a + t.b) / 2, a = t.up === -1 ? t.c1 : t.c0, b = t.up === -1 ? t.c0 : t.c1, s = Math.sign(b - a) || 1, w = { w: st.pen * 0.75 };
  const P = [[a - s * 60, m]];
  let e = [b - s * 40, m], d = s;
  if (u) { // 曲がり角のまん中を通って、となりの段へ折り返す
    const far = [...(t.fan || []), ...(u.fan || [])].map((f) => ((t.o === 'h' ? f[3] : f[2]) - b) * s), c = b + s * Math.min(450, (far.length ? Math.max(...far) : t.b - t.a) / 2), n = (u.a + u.b) / 2;
    P.push([c, m], [c, n]); e = [s > 0 ? u.c0 + 40 : u.c1 - 40, n]; d = -s;
  }
  P.push(e);
  h.ink(st.ink, () => { for (let i = 1; i < P.length; i++) h.line([...at(...P[i - 1]), ...at(...P[i])], w); for (const k of [-1, 1]) h.line([...at(...e), ...at(e[0] - d * 150, e[1] + k * 80)], w); h.circle(...at(...P[0]), 28, { w: st.pen * 0.7 }); });
}

// ---------------------------------------------------------------- 壁

function drawWalls(h, st, D) {
  const w = st.wall, inset = w.thin ? D.wallT * (1 - w.thin) / 2 : 0;
  const rings = inset > 4 ? D.walls.map((p) => offset(p, -inset)) : D.walls;
  h.fill(rings, w.col, { rough: w.rough });
  if (w.mode === 'solid') h.within(rings, () => { h.ink('#ffffff', () => { for (const p of rings) for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length, L = Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]); for (let s = 200; s < L - 150; s += h.rand(500, 1500)) { const u = s / L, e = Math.min(1, u + h.rand(120, 420) / L); h.line([p[i] + (p[j] - p[i]) * u, p[i + 1] + (p[j + 1] - p[i + 1]) * u, p[i] + (p[j] - p[i]) * e, p[i + 1] + (p[j + 1] - p[i + 1]) * e], { w: 26, tip: 0.2 }); } } }, 0.13); });
  h.ink(w.edge, () => { for (const p of rings) for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length, L = Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]); if (L > 12) h.line([p[i], p[i + 1], p[j], p[j + 1]], { w: w.edgeW, over: L > 300 ? 34 : 8, tip: 0.5 }); } });
}

// ---------------------------------------------------------------- 窓・建具

function drawOpening(h, st, q) {
  const { o, c, a, b, T } = q, L = b - a, W = st.pen;
  const ln = (a0, c0, a1, c1, opt) => h.line(o === 'h' ? [a0, c0, a1, c1] : [c0, a0, c1, a1], opt);
  const e = Math.min(T, 180) * 0.5 * (st.wall.thin || 0.9);
  if (q.t === 'window') {
    h.ink(st.ink, () => {
      ln(a - 20, c - e, b + 20, c - e, { w: W * 0.7 }); ln(a - 20, c + e, b + 20, c + e, { w: W * 0.7 });
      if (L > 1200) { const m = (a + b) / 2; ln(a, c - 14, m + 70, c - 16, { w: W * 0.8 }); ln(m - 70, c + 14, b, c + 16, { w: W * 0.8 }); } else ln(a, c, b, c, { w: W * 0.75 });
      const m = (a + b) / 2; ln(m, c - e - 95, m, c + e + 95, { w: W * 0.8 });
    });
  } else if (q.t === 'slide') {
    const m = (a + b) / 2;
    h.ink(st.ink, () => { ln(a, c - 22, L > 1100 ? m + 60 : b, c - 20, { w: W * 0.9 }); if (L > 1100) ln(m - 60, c + 22, b, c + 20, { w: W * 0.9 }); ln(m, c - 130, m, c + 130, { w: W * 0.7 }); });
  } else if (q.t === 'fold') {
    h.ink(st.ink, () => { for (const f of q.folds) { const m = (f.a + f.b) / 2, d = Math.sign(f.d) * Math.min(330, Math.abs(f.d)); ln(f.a, c, m, c + d, { w: W * 0.85, tip: 0.8 }); ln(m, c + d, f.b, c, { w: W * 0.85, tip: 0.8 }); } });
  }
}

function drawDoor(h, st, d) {
  const W = st.pen, dx = d.ox - d.hx, dy = d.oy - d.hy, L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L;
  const a0 = Math.atan2(d.oy - d.hy, d.ox - d.hx); let a1 = Math.atan2(d.cy - d.hy, d.cx - d.hx), s = a1 - a0;
  if (s > Math.PI) s -= 2 * Math.PI; if (s < -Math.PI) s += 2 * Math.PI;
  h.ink(st.ink, () => {
    h.line([d.hx, d.hy, d.ox, d.oy], { w: W * 1.2, over: 20, tip: 0.9 });
    h.line([d.hx + nx * 34, d.hy + ny * 34, d.ox + nx * 34, d.oy + ny * 34], { w: W * 0.6 });
    h.arc(d.hx, d.hy, d.r, a0, a0 + s, { w: W * 0.6, wob: 0.8 });
  });
}

// ---------------------------------------------------------------- 外（生垣・道路・目地）

function drawSite(h, st, D, box, objs) {
  if (st.site.ground) {
    const o = [[box.x0, box.y0, box.x1, box.y0, box.x1, box.y1, box.x0, box.y1]];
    paint(h.seed('ground'), o, st.site.ground);
  }
  for (const o of objs) {
    h.seed('o' + o.id);
    if (o.t === 'hedge') hedge(h, st, o);
    else if (o.t === 'joint') { h.ink(st.site.joint, () => { for (const l of o.lines) h.line(l, { w: 62, wob: 1.3, tip: 0.9 }); }, 0.9); h.ink(st.ink, () => { for (const l of o.lines) { const dx = l[2] - l[0], dy = l[3] - l[1], L = Math.hypot(dx, dy) || 1; for (const s of [-1, 1]) h.line([l[0] - dy / L * 36 * s, l[1] + dx / L * 36 * s, l[2] - dy / L * 36 * s, l[3] + dx / L * 36 * s], { w: st.pen * 0.55 }); } }); } else if (o.t === 'path') paint(h, [o.p], st.floor.tile);
    else if (o.t === 'road') { h.ink(st.site.road, () => h.swipe(...o.l, 150), 0.7, 'multiply'); h.ink(st.site.line, () => h.line(o.l, { w: st.pen * 1.1 })); }
  }
}

function hedge(h, st, o) {
  const [x0, y0, x1, y1] = o.l, L = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / L, uy = (y1 - y0) / L, w = o.w || 520, C = st.site.hedge;
  C.forEach((col, i) => h.ink(col, () => {
    for (let s = 0; s < L; s += [150, 170, 260][i]) { const v = h.rand(-0.5, 0.5) * w * [0.6, 0.8, 0.7][i], k = w * [0.44, 0.27, 0.15][i] * h.rand(0.6, 1.25); if (h.r() < [0.04, 0.25, 0.4][i]) continue; h.blob(x0 + ux * s - uy * v, y0 + uy * s + ux * v, k, { flat: 0.72, a0: h.rand(0, 3) }); }
  }, [0.7, 0.75, 0.8][i], st.id === 'tansai' ? 'multiply' : 'source-over'));
  h.ink(st.ink, () => { // もくもくした輪郭
    for (const sd of [-1, 1]) for (let s = 0; s < L - 200;) { const n = Math.floor(h.rand(2, 5)), p = []; for (let i = 0; i < n && s < L; i++) { const q = h.rand(110, 190); for (let j = 0; j <= 5; j++) { const t = Math.PI * j / 5, u = s + q * (1 - Math.cos(t)) / 2 * 1.1, v = sd * (w * 0.48 + Math.sin(t) * q * 0.42); p.push(x0 + ux * u - uy * v, y0 + uy * u + ux * v); } s += q; } if (p.length > 4) h.line(p, { w: st.pen * 0.6, wob: 0.7 }); s += h.rand(60, 700); }
  }, 0.85);
}

// ---------------------------------------------------------------- 字

export function drawLabel(h, st, l) {
  const ja = /[^\x00-\x7f]/.test(l.s), f = ja ? st.font.ja : st.font.en, hh = l.h || 270;
  l.s.split('\n').forEach((s, i, a) => h.text(s, l.x + h.rand(-6, 6), l.y + (i - (a.length - 1) / 2) * hh * 1.12, hh * (i && ja ? 0.8 : 1), { font: f, col: l.col || st.ink, rot: h.rand(-1.6, 1.6), halo: l.halo ? st.paper : null }));
}
export { boxOf, hedge as drawHedge };
