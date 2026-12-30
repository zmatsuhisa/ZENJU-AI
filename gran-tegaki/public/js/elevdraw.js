// 立面図の絵の設計図（elev.js の elevModel）を、選んだ作風の手書きで描く
import { Hand, makeTiles, noise } from './pen.js';
import { paint } from './paint.js';
import { spans, boxOf, inRings } from './shape.js';
import { ELEV } from './elevstyles.js';

let TILES = new WeakMap();
function tilesFor(ctx, create) { let t = TILES.get(ctx); if (!t && create) { t = makeTiles(ctx, create); TILES.set(ctx, t); } return t || {}; }

/** 立面のまわりに置くもの（木・生垣・車・人）を決める。{t,x,w,h,…} x は中心、足もとは地盤の線 */
export function decorateElev(V, { trees = true, cars = true, people = true, seed = 5 } = {}) {
  const b = V.box, H = V.gl - b.y0, objs = [], r = (i) => 0.5 + 0.5 * noise(seed * 13.7 + i * 7.31), step = V.faces.filter((f) => f.kind === 'step').map((f) => f.box);
  const door = V.wins.find((w) => w.door) || (V.faces.find((f) => f.kind === 'recess') || {}).box;
  let id = 0; const put = (o) => objs.push({ id: 'e' + (id++), ...o });
  const tall = Math.min(5200, Math.max(3600, H * 0.82));
  if (trees) {
    put({ t: 'etree', x: b.x0 - 1500 - r(1) * 300, h: tall * (0.92 + r(2) * 0.14), w: tall * 0.46 });
    put({ t: 'etree', x: b.x1 + 1350 + r(3) * 300, h: tall * 0.82, w: tall * 0.4, c: 1 });
    // 建物の前の低い木は、窓と玄関をよけて壁の前に
    const busy = [...V.wins.map((w) => [w.x0 - 250, w.x1 + 250]), ...step.map((s) => [s.x0 - 200, s.x1 + 200])]; if (door) busy.push([door.x0 - 500, door.x1 + 500]);
    let best = null; for (let x = b.x0 + 700; x < b.x1 - 700; x += 100) { const d = Math.min(...busy.map(([p, q]) => (x < p ? p - x : x > q ? x - q : -1)), 1800); if (d > 350 && (!best || d > best.d + 60)) best = { x, d }; }
    if (best) put({ t: 'etree', x: best.x, h: Math.min(2900, tall * 0.62), w: Math.min(1250, best.d * 2 + 300), c: 2 });
    put({ t: 'ehedge', x: b.x0 - 1300, w: 2500, h: 430 }); put({ t: 'ehedge', x: b.x1 + 1300, w: 2400, h: 400 });
    if (best) put({ t: 'ehedge', x: best.x, w: Math.min(2300, best.d * 2 + 900), h: 330 });
  }
  if (people) put({ t: 'people', x: b.x1 + (cars ? 3300 : 2700), h: 1680, n: 3 });
  if (cars) put({ t: 'ecar', x: b.x0 - 3300, w: 1700, h: 1480 });
  return objs;
}

/** 紙に入れる範囲（mm） */
export function elevBox(V, m = {}) {
  const b = V.box; return { x0: b.x0 - (m.l ?? 4600), x1: b.x1 + (m.r ?? 4600), y0: b.y0 - (m.t ?? 1700), y1: V.gl + (m.b ?? 900) };
}

export const ELEV_TITLE = { 東: 'EAST', 西: 'WEST', 南: 'SOUTH', 北: 'NORTH' };

/** 立面1つを描く。opt:{ objs, seed, create, title, tone:{外壁1:'dark',…}, cut:{l,t,r,b} 切り取って絵が切れている側 } */
export function drawElev(ctx, V, st, box, k, opt = {}) {
  const S = ELEV[st.id], h = new Hand(ctx, { x0: box.x0, y0: box.y0, k, tiles: tilesFor(ctx, opt.create) }, opt.seed || 21), b = V.box, objs = opt.objs || [];
  h.wob = st.wob * 0.8; h.pen = st.pen; if (opt.at) { h.ox -= opt.at.x; h.oy -= opt.at.y; }
  if (!opt.over) h.fill([[box.x0 - 99, box.y0 - 99, box.x1 + 99, box.y0 - 99, box.x1 + 99, box.y1 + 99, box.x0 - 99, box.y1 + 99]], st.paper, { rough: 0 });
  if (st.grid && !opt.over) gridDots(h, st, box, b, V.gl);
  const out = outline(V), c = opt.cut || {}, B = { x0: box.x0 - (c.l ? 2600 : 0), x1: box.x1 + (c.r ? 2600 : 0), y0: box.y0 - (c.t ? 1200 : 0), y1: box.y1 }; // 切れ目のある側は、空と地面を外まで続けて描く
  S.sky(h, st, B, b, V, out);
  if (S.far) S.far(h, st, B, b, V);
  const put = (t, f) => { for (const o of objs) if (t(o)) f(h.seed('o' + o.id), st, S, o, V.gl); };
  put((o) => o.t === 'etree' && o.c !== 2, treeE);
  S.ground(h.seed('ground'), st, B, b, V);

  // 面（紙の色で下を消してから塗る）
  for (const p of out) h.fill([p], st.paper, { rough: 0 });
  const toneOf = (f) => (opt.tone && opt.tone[f.name || f.kind]) || f.tone;
  const order = { roof: 0, base: 1, step: 1, wall: 2, recess: 3, wood: 4, band: 5 };
  [...V.faces].sort((p, q) => order[p.kind] - order[q.kind]).forEach((f, i) => face(h.seed('a' + i), st, S, f, toneOf(f), V));
  // 線：張り線 → 材料の境目
  joints(h.seed('joints'), st, S, V, toneOf);
  // 軒の影
  for (const r of V.shade) h.within(r, () => { h.fill(r, S.shade.col, { a: S.shade.a, op: 'multiply', rough: 12 }); if (S.shade.hatch) paint(h, r, S.shade.hatch, { o: 'v' }); }, 6);
  V.wins.forEach((w, i) => (w.door ? door : win)(h.seed('w' + i), st, S, w, V));
  h.seed('edges');
  for (const l of V.lines) if (l.k === 'edge') h.ink(st.ink, () => h.line(l.p, { over: 26, w: st.pen * 0.95 }));
  for (const l of V.lines) if (l.k === 'out') h.ink(st.ink, () => h.line(l.p, { over: 60, w: st.pen * 1.25 }));
  h.ink(st.ink, () => { for (const p of bottoms(V)) h.line(p, { over: 40, w: st.pen * 1.1 }); });

  put((o) => o.t === 'ehedge', hedgeE);
  put((o) => o.t === 'etree' && o.c === 2, treeE);
  put((o) => o.t === 'ecar', carE);
  put((o) => o.t === 'people', people);
  if (S.front) S.front(h.seed('front'), st, B, b, V);
  if (opt.title) title(h.seed('title'), st, opt.title, box, V);
  return h;
}

/** 飾りを1つだけ描く（画面で動かしている間に見せる） */
export function drawElevObj(h, st, o, gl) { const f = { etree: treeE, ehedge: hedgeE, ecar: carE, people }[o.t]; if (f) f(h.seed('o' + o.id), st, ELEV[st.id], o, gl); }
/** 飾りの場所（四角） */
export function elevObjBox(o, gl) { const w = o.t === 'people' ? 1900 : o.t === 'etree' && o.c === 1 ? o.w * 1.1 : o.w, h = o.t === 'etree' && o.c === 1 ? o.h * 0.72 : o.h; return { x0: o.x - w / 2, x1: o.x + w / 2, y0: gl - h, y1: gl }; }

/** 建物の外まわり（面をまとめた輪郭の代わりに、面ぜんぶの輪を返す） */
const outline = (V) => [...V.faces.flatMap((f) => f.rings), ...V.wins.map((w) => [w.x0, w.y0, w.x1, w.y0, w.x1, w.y1, w.x0, w.y1])];
const bottoms = (V) => { const s = []; for (const f of V.faces) if (f.box.y1 > V.gl - 40) s.push([f.box.x0, f.box.x1]); s.sort((a, b) => a[0] - b[0]); const o = []; for (const [a, b] of s) { const l = o[o.length - 1]; if (l && a - l[1] < 60) l[1] = Math.max(l[1], b); else o.push([a, b]); } return o.map(([a, b]) => [a, V.gl, b, V.gl]); };

function gridDots(h, st, box, b, gl) {
  const g = st.grid, P = g.pitch; h.ink(g.col, () => {
    const c = h.c, q = Math.max(1, g.w * h.k), dash = 46 * h.k, gap = 38 * h.k;
    for (let x = b.x0 - Math.ceil((b.x0 - box.x0) / P) * P; x < box.x1; x += P) for (let y = h.Y(box.y0); y < h.Y(box.y1); y += dash + gap) c.rect(h.X(x) - q / 2, y, q, dash);
    for (let y = gl - Math.ceil((gl - box.y0) / P) * P; y < box.y1; y += P) for (let x = h.X(box.x0); x < h.X(box.x1); x += dash + gap) c.rect(x, h.Y(y) - q / 2, dash, q);
  }, g.a * 0.8);
}

// ---------------------------------------------------------------- 面

function face(h, st, S, f, tone, V) {
  h.fill(f.rings, st.paper, { rough: 2 });
  if (f.kind === 'roof') return paint(h, f.rings, S.roof[tone] || S.roof.dark, { o: f.pat === 'v' ? 'v' : 'h' });
  if (f.kind === 'base') return paint(h, f.rings, S.base, { o: 'h' });
  if (f.kind === 'step') return paint(h, f.rings, S.step || S.base, { o: 'h' });
  if (f.kind === 'band') return paint(h, f.rings, S.band[tone] || S.band.dark, { o: 'h' });
  if (f.kind === 'wood') return paint(h, f.rings, S.wall[tone] || S.wall.wood, { o: f.tex === 'v' ? 'v' : 'h' });
  const o = f.tex === 'v' ? 'v' : 'h';
  paint(h, f.rings, S.wall[tone] || S.wall.gray, { o });
  if (f.kind === 'recess') { // ポーチの奥：上から暗くなる
    h.fill(f.rings, S.shade.col, { a: S.shade.a * 0.62, op: 'multiply', rough: 8 });
    const b = f.box; h.within(f.rings, () => h.ink(S.shade.col, () => { h.swipe(b.x0 - 50, b.y0 + 150, b.x1 + 50, b.y0 + 170, 420); h.swipe(b.x0 + 60, b.y0, b.x0 + 60, b.y1, 200); }, S.shade.a * 0.9, 'multiply'));
  } else if (f.kind === 'wall' && f.tex !== 'p' && S.lines[tone] !== null) {
    const L = S.lines[tone] || S.lines.all; // 細かい張り線
    if (L) h.ink(L.col, () => h.hatch(f.rings, { o, pitch: L.pitch, w: L.w, brk: L.brk ?? 0.12, base: baseOf(V, f, o, L.pitch), jit: 0.03, wob: 0.6, ins: 14 }), L.a ?? 0.8);
  }
}
function baseOf(V, f, o, pitch) { // 元の図の張り線に合わせて並べる
  for (const l of V.lines) if (l.k === 'joint' && l.tone === f.name) { const flat = Math.abs(l.p[1] - l.p[3]) < 3; if ((o === 'h') === flat && Math.hypot(l.p[2] - l.p[0], l.p[3] - l.p[1]) > 500) return (flat ? l.p[1] : l.p[0]) % pitch; }
  return 0;
}

function joints(h, st, S, V, toneOf) {
  const wall = new Map(V.faces.filter((f) => f.kind === 'wall' || f.kind === 'recess').map((f) => [f.name, toneOf(f)]));
  for (const l of V.lines) {
    if (l.k !== 'joint' && l.k !== 'fine') continue;
    const t = wall.get(l.tone), roof = l.tone === 'roof', c = roof ? S.seam : S.joint[t] || S.joint.all, len = Math.hypot(l.p[2] - l.p[0], l.p[3] - l.p[1]);
    if (l.k === 'fine') { if (len > 500) h.ink(st.ink, () => h.line(l.p, { w: st.pen * 0.45, dry: 0.2 }), 0.7); continue; }
    h.ink(c.col, () => h.line(l.p, { w: st.pen * (c.w || 0.6), over: 8, dry: c.dry ?? 0.12, tip: 0.6 }), c.a ?? 0.8);
  }
}

// ---------------------------------------------------------------- 窓・玄関

const R4 = (x0, y0, x1, y1) => [x0, y0, x1, y0, x1, y1, x0, y1];

function win(h, st, S, w, V) {
  const g = S.glass, P = R4(w.x0, w.y0, w.x1, w.y1);
  h.fill([P], g.frame || st.paper, { rough: 2 });
  for (const p of w.panes) {
    const q = R4(p.x0, p.y0, p.x1, p.y1), H = p.y1 - p.y0;
    paint(h, [q], g.spec, { o: 'v' });
    if (g.reflect) g.reflect(h, p, st);
    if (g.top) h.within([q], () => h.fill([R4(p.x0 - 20, p.y0 - 20, p.x1 + 20, p.y0 + Math.min(130, H * 0.16))], g.top, { a: g.topA || 0.55, op: 'multiply', rough: 8 }));
  }
  if (w.deep) h.fill([P], S.shade.col, { a: S.shade.a * 0.5, op: 'multiply', rough: 6 });
  h.ink(g.line || st.ink, () => { h.rect(w.x0, w.y0, w.x1, w.y1, { over: 34, w: st.pen * 1.05 }); for (const p of w.panes) h.rect(p.x0, p.y0, p.x1, p.y1, { over: 6, w: st.pen * 0.6 }); });
  // 下の水切り・影
  if (S.sill) h.ink(S.sill, () => h.line([w.x0 - 20, w.y1 + 26, w.x1 + 40, w.y1 + 28], { w: st.pen * 1.2 }), 0.7);
  void V;
}

function door(h, st, S, w) {
  const P = R4(w.x0, w.y0, w.x1, w.y1), D = S.door;
  h.fill([P], st.paper, { rough: 2 }); paint(h, [P], D.spec, { o: 'v' });
  if (w.deep) h.fill([P], S.shade.col, { a: S.shade.a * 0.5, op: 'multiply', rough: 6 });
  h.within([P], () => h.fill([R4(w.x0 - 20, w.y0 - 20, w.x1 + 20, w.y0 + 150)], S.shade.col, { a: S.shade.a * 0.8, op: 'multiply', rough: 8 }));
  const p = w.panes[0];
  h.ink(st.ink, () => {
    h.rect(w.x0, w.y0, w.x1, w.y1, { over: 34, w: st.pen * 1.1 }); h.rect(p.x0, p.y0, p.x1, p.y1, { over: 6, w: st.pen * 0.6 });
    const n = Math.max(4, Math.round((p.x1 - p.x0) / 150)); for (let i = 1; i < n; i++) { const x = p.x0 + (p.x1 - p.x0) * i / n; h.line([x, p.y0, x, p.y1], { w: st.pen * 0.5, dry: 0.1 }); }
  });
  const hx = w.hinge === 'r' ? p.x0 + 120 : p.x1 - 120, hy = (p.y0 + p.y1) / 2;
  h.ink(st.dark, () => h.line([hx, hy - 380, hx, hy + 380], { w: 42, tip: 0.95, wob: 0.4 }));
}

// ---------------------------------------------------------------- 木・生垣・車・人

function treeE(h, st, S, o, gl) { (TREES[S.tree] || TREES.branch)(h, st, S, o, gl); }

/** 幹から枝分かれする線を集める */
function limbs(h, x, y0, H, W, { n = 9, trunk = 0.34, lean = 0 } = {}) {
  const L = [], top = y0 - H, X = (t) => x + lean * t + 26 * Math.sin(t * 5 + x);
  const st = []; for (let i = 0; i <= 6; i++) { const t = i / 6 * 0.93; st.push(X(t), y0 - H * t); }
  L.push({ p: st, w: 1 });
  for (let i = 0; i < n; i++) {
    const t = trunk + (0.88 - trunk) * i / (n - 1), s = i % 2 ? 1 : -1, r = W * 0.5 * Math.sin(Math.PI * Math.min(0.96, 0.2 + (t - trunk) / (1 - trunk) * 0.78)) * h.rand(0.72, 1.02), up = H * h.rand(0.1, 0.17);
    const bx = X(t), by = y0 - H * t, ex = bx + s * r, ey = Math.max(top + 40, by - up), mx = bx + s * r * 0.5, my = by - up * 0.32;
    L.push({ p: [bx, by, mx, my, ex, ey], w: 0.62 });
    for (let j = 0; j < 3; j++) { const u = h.rand(0.35, 0.95), px = bx + s * r * u, py = by - up * (u < 0.5 ? u * 0.64 : 0.32 + (u - 0.5) * 1.36), q = h.rand(0.13, 0.26) * W, a = h.rand(0.5, 1.5); L.push({ p: [px, py, px + s * Math.cos(a) * q, py - Math.sin(a) * q], w: 0.4 }); }
  }
  return L;
}
const crown = (o, gl) => ({ cx: o.x, cy: gl - o.h * 0.64, rx: o.w * 0.5, ry: o.h * 0.37 });
const inCrown = (h, c, f = 1) => { const a = h.rand(0, 6.283), r = Math.sqrt(h.r()) * f; return [c.cx + Math.cos(a) * c.rx * r, c.cy + Math.sin(a) * c.ry * r * (Math.sin(a) > 0 ? 0.9 : 1)]; };

const TREES = {
  /** 枝の線に、淡い葉をぽんぽんと重ねる（色えんぴつマーカー） */
  branch(h, st, S, o, gl) {
    const c = crown(o, gl), L = st.leaf;
    if (o.c === 1) return TREES.cypress(h, st, S, o, gl);
    const sets = [[0, 20, 0.11, 0.24, 0.55], [1, 15, 0.08, 0.17, 0.62], [2, 11, 0.06, 0.13, 0.7]].map(([i, n, r0, r1, a]) => { const B = []; for (let k = 0; k < n; k++) { const [x, y] = inCrown(h, i === 2 ? { ...c, cx: c.cx + c.rx * 0.22, cy: c.cy + c.ry * 0.25, rx: c.rx * 0.7, ry: c.ry * 0.62 } : c, 0.92); B.push([x, y, o.w * h.rand(r0, r1), { flat: h.rand(0.45, 0.8), a0: h.rand(-0.6, 0.6), bump: 0.4 }]); } return { i, a, B }; });
    if (o.c === 2) h.ink('#f6f9ec', () => { for (const q of sets.slice(0, 2)) for (const b of q.B) h.blob(b[0], b[1], b[2] * 1.02, b[3]); }, 0.86);
    for (const q of sets) h.ink(L[q.i], () => { for (const b of q.B) h.blob(...b); }, o.c === 2 ? Math.min(1, q.a + 0.2) : q.a, 'multiply');
    h.ink(L[3], () => { for (let k = 0; k < 14; k++) { const [x, y] = inCrown(h, { ...c, cx: c.cx + c.rx * 0.18, cy: c.cy + c.ry * 0.3, rx: c.rx * 0.6, ry: c.ry * 0.5 }); h.swipe(x, y, x + h.rand(-90, 90), y + h.rand(-60, 60), h.rand(24, 60)); } }, 0.6, 'multiply');
    h.ink(st.ink, () => { for (const l of limbs(h, o.x, gl, o.h, o.w * 1.02, { n: o.c === 2 ? 7 : 11 })) h.line(l.p, { w: st.pen * (l.w === 1 ? 1.25 : l.w * 1.15), wob: 1.8, tip: 0.3 }); });
  },
  cypress(h, st, S, o, gl) {
    for (const [dx, f] of [[-0.17, 1], [0.17, 0.92]]) {
      const x = o.x + o.w * dx * 1.1, H = o.h * 0.68 * f, w = o.w * 0.27, p = [x, gl - H, x + w * 0.24, gl - H * 0.62, x + w * 0.46, gl - H * 0.2, x + w * 0.4, gl - 20, x - w * 0.4, gl - 20, x - w * 0.46, gl - H * 0.2, x - w * 0.22, gl - H * 0.62];
      h.fill([p], st.paper, { rough: 8 }); h.fill([p], st.leaf[0], { a: 0.75, rough: 16 });
      h.within([p], () => { h.ink(st.leaf[1], () => { for (let i = 0; i < 9; i++) { const t = h.rand(0.05, 0.95); h.swipe(x + w * 0.12 * h.rand(-0.4, 1.8), gl - H * t, x + w * h.rand(-0.1, 0.4), gl - H * t + H * 0.3, w * 0.16); } }, 0.75, 'multiply'); h.ink(st.leaf[2], () => { for (let i = 0; i < 8; i++) { const t = h.rand(0.02, 0.6); h.swipe(x + w * h.rand(0.05, 0.38), gl - H * t - H * 0.1, x + w * h.rand(0.12, 0.42), gl - H * t + H * 0.12, w * 0.12); } }, 0.7, 'multiply'); });
      h.ink(st.ink, () => { h.line([x, gl - H, x - w * 0.22, gl - H * 0.62, x - w * 0.45, gl - H * 0.18, x - w * 0.42, gl - 10], { w: st.pen * 0.75, wob: 1.6 }); h.line([x + 8, gl - H, x + w * 0.26, gl - H * 0.6, x + w * 0.47, gl - H * 0.18, x + w * 0.42, gl - 10], { w: st.pen * 0.75, wob: 1.6 }); h.line([x, gl - H * 0.95, x + 10, gl - H * 0.2], { w: st.pen * 0.5, dry: 0.4 }); });
    }
  },
  /** 茶マーカー：重なる葉のかたまりと、こまかい線、赤い実 */
  scribble(h, st, S, o, gl) {
    const c = crown(o, gl), L = st.leaf;
    if (o.c === 2) h.ink('#e9ecd2', () => { for (let k = 0; k < 16; k++) { const [x, y] = inCrown(h, c, 0.9); h.blob(x, y, o.w * h.rand(0.14, 0.24), { flat: 0.75, bump: 0.5 }); } }, 0.9);
    for (const [i, n, a] of [[0, 17, 0.75], [1, 13, 0.62], [2, 8, 0.6]]) h.ink(L[i], () => { for (let k = 0; k < n; k++) { const [x, y] = inCrown(h, c, 0.95); h.blob(x, y, o.w * h.rand(0.08, 0.2), { flat: h.rand(0.5, 0.9), a0: h.rand(-0.8, 0.8), bump: 0.55 }); } }, a, i ? 'multiply' : 'source-over');
    h.ink(st.ink, () => {
      for (const l of limbs(h, o.x, gl, o.h, o.w, { n: 8 })) h.line(l.p, { w: st.pen * (l.w === 1 ? 1.35 : l.w), wob: 1.8, tip: 0.35 });
      for (let k = 0; k < 46; k++) { const [x, y] = inCrown(h, c, 1.04), p = []; let u = x, v = y; for (let j = 0; j < 5; j++) { p.push(u, v); u += h.rand(-85, 85); v += h.rand(-60, 60); } h.line(p, { w: st.pen * 0.5, wob: 1 }); }
    }, 0.88);
    if (S.berry) h.ink(S.berry, () => { for (let k = 0; k < 9; k++) h.dot(...inCrown(h, c, 0.9), h.rand(16, 30)); }, 0.9);
  },
  /** 淡彩：もこもこの輪郭と、にじむ緑 */
  wash(h, st, S, o, gl) {
    const c = crown(o, gl), L = st.leaf, H = c.ry * 2, y0 = c.cy - c.ry, pr = (t) => c.rx * (t < 0.66 ? 0.1 + 0.9 * Math.sin(t / 0.66 * Math.PI / 2) ** 0.85 : Math.cos((t - 0.66) / 0.34 * 1.12));
    const B = []; for (let i = 0; i <= 14; i++) B.push(c.cx - pr(i / 14) * 1.02, y0 + H * i / 14); for (let i = 14; i >= 0; i--) B.push(c.cx + pr(i / 14) * 1.02, y0 + H * i / 14);
    h.fill([B], st.paper, { a: 0.55, rough: 40 }); h.fill([B], L[0], { a: 0.7, rough: 46 });
    for (const [i, n, a] of [[1, 13, 0.6], [2, 8, 0.45], [3, 4, 0.22]]) h.ink(L[i], () => { for (let k = 0; k < n; k++) { const t = h.rand(0.08, 0.98), x = c.cx + pr(t) * h.rand(i > 1 ? -0.35 : -0.75, 0.85), y = y0 + H * t; h.blob(x, y, o.w * h.rand(0.09, 0.2) * (i > 1 ? 0.85 : 1), { flat: 0.82, bump: 0.4 }); } }, a, 'multiply');
    h.within([B], () => h.light(c.cx - c.rx * 0.45, y0 + H * 0.3, c.rx * 0.6, 0.45));
    h.ink(st.ink, () => {
      for (const s of [-1, 1]) for (let t = 0; t < 0.98;) { const q = h.rand(0.05, 0.1), p = [], x0 = pr(t), x1 = pr(Math.min(1, t + q)), y1 = y0 + H * t, y2 = y0 + H * Math.min(1, t + q), b = h.rand(0.07, 0.13) * o.w; for (let j = 0; j <= 5; j++) { const u = j / 5, a = Math.sin(Math.PI * u); p.push(c.cx + s * (x0 + (x1 - x0) * u + b * a), y1 + (y2 - y1) * u + b * 0.35 * a); } h.line(p, { w: st.pen * 0.75, wob: 0.7 }); t += q * (h.r() < 0.16 ? 1.9 : 1); }
      h.line([o.x, gl, o.x + 14, gl - o.h * 0.3, o.x - 6, gl - o.h * 0.66], { w: st.pen * 1.05, wob: 1.4 }); for (const [t, s] of [[0.33, 1], [0.42, -1], [0.5, 1]]) h.line([o.x + 8, gl - o.h * t, o.x + s * o.w * 0.2, gl - o.h * (t + 0.1)], { w: st.pen * 0.7 });
    });
  },
  /** サインペン：細い枝に、黄緑と緑の丸い葉 */
  dots(h, st, S, o, gl) {
    const c = crown(o, gl), L = st.leaf;
    h.ink(st.ink, () => { for (const l of limbs(h, o.x, gl, o.h, o.w * 0.86, { n: 7, trunk: 0.24 }).filter((q) => q.w > 0.5)) h.line(l.p, { w: st.pen * (l.w === 1 ? 1 : 0.65), wob: 1.4 }); });
    for (const [i, n] of [[0, 46], [1, 30], [2, 17]]) h.ink(L[i], () => { for (let k = 0; k < n; k++) { const [x, y] = inCrown(h, c); h.blob(x, y, o.w * h.rand(0.034, 0.06), { flat: 0.72, a0: h.rand(-0.7, 0.7), n: 9 }); } }, 0.88);
  },
  /** 方眼フリーハンド：丸い輪郭と、黄緑の三日月 */
  ring(h, st, S, o, gl) {
    const c = crown(o, gl), R = Math.min(c.rx, c.ry) * 1.06, L = st.leaf, cy = gl - o.h + R;
    const O = []; for (let i = 0; i < 30; i++) { const a = i / 30 * 6.283; O.push(c.cx + Math.cos(a) * R, cy + Math.sin(a) * R * 1.05); }
    h.fill([O], st.paper, { a: 0.9, rough: 10 });
    h.within([O], () => { for (const [i, d, r] of [[0, 0.12, 1.02], [1, 0.3, 0.98], [2, 0.5, 0.92]]) { const c0 = h.c; c0.save(); c0.beginPath(); h.area([O], { rough: 0 }); const q = []; for (let j = 0; j < 26; j++) { const a = -j / 26 * 6.283; q.push(c.cx - R * d + Math.cos(a) * R * r, cy - R * d * 0.2 + Math.sin(a) * R * r); } h.area([q], { rough: 26 }); c0.clip('evenodd'); h.fill([O], L[i], { a: 0.92, rough: 8 }); c0.restore(); } });
    h.ink(st.ink, () => { h.circle(c.cx, cy, R, { ry: R * 1.05, w: st.pen * 0.9, wob: 2 }); h.circle(c.cx + 14, cy - 10, R * 0.94, { ry: R * 0.98, w: st.pen * 0.5, wob: 2.4 }); for (const l of limbs(h, o.x, gl, o.h * 0.9, R * 1.5, { n: 6, trunk: 0.42 })) h.line(l.p, { w: st.pen * (l.w === 1 ? 1.15 : l.w * 0.9), wob: 1.5 }); });
    h.ink(L[2], () => { for (let k = 0; k < 9; k++) { const a = h.rand(0, 6.283), r = R * h.rand(1.06, 1.35); h.blob(c.cx + Math.cos(a) * r, cy + Math.sin(a) * r, h.rand(14, 32), { flat: 0.6, a0: a }); } }, 0.85);
  },
};

function hedgeE(h, st, S, o, gl) {
  const C = S.hedge || st.site.hedge, x0 = o.x - o.w / 2, x1 = o.x + o.w / 2, H = o.h, wash = st.id === 'tansai', top = (x) => { const t = (x - x0) / o.w; return H * (0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, Math.max(0, t))) ** 0.6) * (0.82 + 0.3 * noise(x / 260 + 40)); };
  C.forEach((col, i) => h.ink(col, () => { const n = Math.round(o.w / [120, 130, 190][i]); for (let k = 0; k < n; k++) { const x = x0 + (k + 0.5) / n * o.w + h.rand(-60, 60), t = top(x); h.blob(x, gl - t * h.rand(0.2, [0.75, 0.62, 0.42][i]), [150, 105, 80][i] * h.rand(0.7, 1.25) * (H / 430), { flat: 0.72, bump: 0.4 }); } }, [0.8, 0.75, 0.72][i], wash || i ? 'multiply' : 'source-over'));
  if (S.hedgeLine !== null) h.ink(st.ink, () => { for (let x = x0; x < x1 - 100;) { const n = Math.floor(h.rand(2, 6)), p = []; for (let i = 0; i < n && x < x1; i++) { const q = h.rand(90, 190), y = gl - top(x + q / 2); for (let j = 0; j <= 4; j++) { const a = Math.PI * j / 4; p.push(x + q * (1 - Math.cos(a)) / 2, y - Math.sin(a) * q * 0.36); } x += q; } if (p.length > 4) h.line(p, { w: st.pen * 0.6, wob: 0.8 }); x += h.rand(20, 260); } }, 0.9);
}

/** 正面から見た車 */
function carE(h, st, S, o, gl) {
  const w = o.w, H = o.h, X = (u) => o.x + (u - 0.5) * w, Y = (v) => gl - v * H, P = (l) => l.flatMap(([u, v]) => [X(u), Y(v)]);
  const body = P([[0.02, 0.2], [0.03, 0.52], [0.1, 0.62], [0.2, 0.96], [0.32, 1], [0.68, 1], [0.8, 0.96], [0.9, 0.62], [0.97, 0.52], [0.98, 0.2], [0.94, 0.14], [0.06, 0.14]]);
  const glass = P([[0.16, 0.65], [0.245, 0.925], [0.755, 0.925], [0.84, 0.65]]);
  const tire = (u0, u1) => P([[u0, 0.16], [u1, 0.16], [u1, 0], [u0, 0]]);
  h.ink(S.shade.col, () => h.swipe(X(-0.02), gl - 10, X(1.06), gl - 6, 80), S.shade.a * 0.8, 'multiply');
  for (const t of [tire(0.05, 0.19), tire(0.81, 0.95)]) h.fill([t], st.dark, { rough: 6 });
  h.fill([body], S.car && S.car.body ? S.car.body : '#ffffff', { rough: 5 });
  if (S.car && S.car.spec) paint(h, [body], S.car.spec, { o: 'h' });
  paint(h, [glass], (S.car && S.car.glass) || [{ t: 'fill', col: '#3b3d44' }, { t: 'gleam', a: 0.3, w: 60 }], { o: 'h' });
  h.ink(st.ink, () => {
    h.poly(body, { over: 16, w: st.pen * 0.85 }); h.poly(glass, { over: 10, w: st.pen * 0.65 });
    h.line(P([[0.08, 0.6], [0.92, 0.6]]), { w: st.pen * 0.6 }); h.line(P([[0.05, 0.3], [0.5, 0.27], [0.95, 0.3]]), { w: st.pen * 0.6 }); h.line(P([[0.3, 0.42], [0.7, 0.42]]), { w: st.pen * 0.6 }); h.line(P([[0.3, 0.36], [0.7, 0.36]]), { w: st.pen * 0.5 });
    for (const s of [0, 1]) { const u = (v) => (s ? 1 - v : v); h.poly(P([[u(0.07), 0.5], [u(0.25), 0.46], [u(0.25), 0.38], [u(0.09), 0.38]]), { over: 5, w: st.pen * 0.6 }); h.poly(P([[u(-0.05), 0.68], [u(0.07), 0.7], [u(0.08), 0.62], [u(-0.04), 0.6]]), { over: 5, w: st.pen * 0.6 }); }
  });
}

/** 人の影絵（大人2人と子ども） */
function people(h, st, S, o, gl) {
  const fig = (x, H, a) => {
    const w = H * 0.15, Y = (v) => gl - v * H, q = (l) => l.flatMap(([u, v]) => [x + u * w, Y(v)]);
    const body = q([[-0.5, 0.83], [0.5, 0.83], [0.95, 0.66], [0.9, 0.46], [0.62, 0.45], [0.66, 0.02], [0.2, 0], [0.06, 0.36], [-0.1, 0.36], [-0.3, 0], [-0.74, 0.02], [-0.6, 0.45], [-0.95, 0.44], [-0.98, 0.66]]);
    h.ink(S.person || st.dark, () => { h.area([body], { rough: 7 }); h.blob(x, Y(0.925), H * 0.068, { bump: 0.05, n: 14 }); if (a) h.line([x + a[0] * w, Y(0.62), x + a[1] * w, Y(0.44)], { w: H * 0.045, tip: 0.8 }); }, S.personA ?? 0.92);
  };
  const H = o.h, g = H / 3; fig(o.x - g, H * 1.02, [0.8, 1.7]); fig(o.x, H * 0.95, [0.8, 2.1]); if (o.n > 2) fig(o.x + g, H * 0.6);
}

function title(h, st, s, box, V) {
  const ja = /[^\x00-\x7f]/.test(s), H = 420, x = V.box.x1 + 700, y = V.box.y0 + 200, w = s.length * H * (ja ? 1.02 : 0.62);
  const X = Math.min(x, box.x1 - w - 260);
  h.text(s, X, y, H, { font: ja ? st.font.ja : st.font.en, col: st.ink, align: 'left', rot: -1 });
  h.ink(st.ink, () => { h.line([X - 160, y + H * 0.66, X + w + 160, y + H * 0.6], { w: st.pen * 0.9 }); h.line([X - 60, y + H * 0.8, X + w * 0.7, y + H * 0.76], { w: st.pen * 0.5 }); });
}
export { boxOf, spans, inRings, tilesFor, gridDots, face, win, door, treeE, hedgeE, people, title };
