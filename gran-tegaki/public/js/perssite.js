// 斜めの外観のまわり：作風ごとの地面と、斜めに見た車
import { paint } from './paint.js';

const RAD = Math.PI / 180;

/** 家のまわりの敷地（平面の四角）。手前は、紙の下からはみ出さない所まで */
function yard({ H, cam, box }, m) {
  const b = H.box, at = (M) => { const g = (s, a) => (s * a > 0.05 ? M : m * 0.8); return { x0: b.x0 - g(-1, cam.v[0]), x1: b.x1 + g(1, cam.v[0]), y0: b.y0 - g(-1, cam.v[1]), y1: b.y1 + g(1, cam.v[1]) }; }, low = (r) => Math.max(...[[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]].map(([x, y]) => cam.pj(x, y, 0)[1]));
  let M = Math.min(m, cam.f * 0.4); while (M > 900 && low(at(M)) > box.y1 - 420) M -= 100; return at(M);
}
const quad = (r) => [r.x0, r.y0, r.x1, r.y0, r.x1, r.y1, r.x0, r.y1];
/** 地面の上に描く */
const onGround = (G, fn) => G.h.onto((x, y) => G.cam.pj(x, y, 0), 1, fn);
/** 正面の壁とならぶ向き（'h' 平面の横 / 'v' たて） */
const along = (G) => (G.sun.lit === 'b' || G.sun.lit === 't' ? 'h' : 'v');
/** 手前の辺（敷地の境の線）。ほとんど真横から見える辺は、線が立って見えるので引かない */
function front(G, r) { const [vx, vy] = G.cam.v, L = []; if (Math.abs(vy) > 0.6) { const y = vy > 0 ? r.y1 : r.y0; L.push([r.x0, y, r.x1, y]); } if (Math.abs(vx) > 0.6) { const x = vx > 0 ? r.x1 : r.x0; L.push([x, r.y0, x, r.y1]); } return L; }

export const SITE = {
  enpitsu(G) {
    const { h, st } = G, r = yard(G, 3600), q = [quad(r)];
    onGround(G, () => { h.seed('ground'); h.fill(q, '#dfe0e2', { a: 0.85, rough: 60 }); h.ink('#8f9196', () => h.hatch(q, { o: along(G), pitch: 210, w: 13, brk: 0.2 }), 0.6); h.grain(q, 'pencil', 0.95); h.ink('#33353a', () => { for (const l of front(G, r)) h.line(l, { w: 70, over: 60, wob: 2 }); }, 0.9); h.ink(st.ink, () => { for (const l of front(G, { x0: r.x0 - 500, x1: r.x1 + 500, y0: r.y0 - 500, y1: r.y1 + 500 })) h.line(l, { w: 15, dry: 0.3 }); }, 0.8); });
  },
  hougan(G) {
    const { h } = G, r = yard(G, 3400), q = [quad(r)];
    onGround(G, () => { h.seed('ground'); h.ink('#c3c6c7', () => h.hatch(q, { o: along(G), pitch: 330, w: 20, brk: 0.45 }), 0.9); h.ink('#5b5f60', () => h.dots(q, { n: 260, r: [8, 17] }), 0.8); h.ink('#2a3330', () => { for (const l of front(G, r)) h.line(l, { w: 40, over: 70 }); }); });
  },
  cha(G) {
    const { h, st } = G, r = yard(G, 3400), q = [quad(r)], P = 1200;
    onGround(G, () => { h.seed('ground'); h.fill(q, '#ece7de', { a: 0.95, rough: 70 }); h.ink('#a49b8b', () => h.dots(q, { n: 900, r: [8, 18] }), 0.8); h.ink(st.ink, () => { for (const o of ['h', 'v']) h.hatch(q, { o, pitch: P, w: 12, brk: 0.12, jit: 0.01 }); for (const l of front(G, r)) h.line(l, { w: 26, over: 60 }); }, 0.8); });
  },
  tansai(G) {
    const { h, H, cam } = G, r = yard(G, 3500), q = [quad(r)];
    onGround(G, () => {
      h.seed('ground'); ['#b9dc98', '#9fce78', '#8cc062'].forEach((c, i) => h.ink(c, () => { const n = [26, 18, 10][i]; for (let k = 0; k < n; k++) { const a = h.r(), e = h.r(), s = h.r() < 0.5; h.blob(s ? r.x0 + (r.x1 - r.x0) * a : (cam.v[0] > 0 ? r.x1 - e * 3000 : r.x0 + e * 3000), s ? (cam.v[1] > 0 ? r.y1 - e * 3000 : r.y0 + e * 3000) : r.y0 + (r.y1 - r.y0) * a, h.rand(500, 1300), { flat: 0.8, bump: 0.4 }); } }, 0.5, 'multiply')); h.grain(q, 'water', 0.6);
      const d = H.wins.filter((w) => w.door)[0]; if (d) { const o = { b: [0, 1], t: [0, -1], r: [1, 0], l: [-1, 0] }[d.s], S = { b: (u, v) => [u, -v], t: (u, v) => [-u, v], r: (u, v) => [-v, -u], l: (u, v) => [v, u] }[d.s], c = S((d.x0 + d.x1) / 2, d.d); if (o[0] * cam.v[0] + o[1] * cam.v[1] > 0.1) { const s = [-o[1], o[0]], L = 5200, P = [[-650, 0], [650, 0], [900, L], [-900, L]].flatMap(([a, b]) => [c[0] + s[0] * a + o[0] * b, c[1] + s[1] * a + o[1] * b]); h.fill([P], '#ffffff', { a: 0.75, rough: 30 }); h.fill([P], '#cfcccb', { a: 0.8, rough: 40 }); h.grain([P], 'water', 0.7); } }
    });
  },
  hai(G) {
    const { h, st } = G, r = yard(G, 3300), q = [quad(r)], o = along(G);
    onGround(G, () => { h.seed('ground'); h.within(q, () => h.ink('#e6e6ea', () => { for (let i = 0; i < 24; i++) { const x = h.rand(r.x0, r.x1), y = h.rand(r.y0, r.y1), L = h.rand(2500, 7000), w = h.rand(200, 420); if (o === 'h') h.swipe(x - L / 2, y, x + L / 2, y, w); else h.swipe(x, y - L / 2, x, y + L / 2, w); } }, 0.75)); h.ink(st.ink, () => { for (const l of front(G, r)) h.line(l, { w: 24, over: 80 }); for (const l of front(G, { x0: r.x0 - 420, x1: r.x1 + 420, y0: r.y0 - 420, y1: r.y1 + 420 })) h.line(l, { w: 13, dry: 0.12 }); }); });
  },
};

/** 斜めに見た車。形は横から見た輪郭を幅の分だけのばしたもの */
export function carAt(G, o) {
  const { h, st, S, cam } = G, cx = o.gx, cy = o.gy, a = ((o.a || 0) + (o.r || 0)) * RAD, F = [Math.cos(a), Math.sin(a)], R = [-F[1], F[0]], k = (o.w || 1700) / 1700, K = 1000 * k;
  const P = [[-1.92, 0.3], [-1.96, 0.86], [-1.74, 1.42], [-1.45, 1.52], [0.3, 1.52], [0.62, 1.45], [1.2, 0.96], [1.78, 0.84], [1.95, 0.62], [1.95, 0.3]], half = (z) => (z > 0.97 ? 0.66 : 0.8), pj = (l, s, z) => cam.pj(cx + (F[0] * l + R[0] * s) * K, cy + (F[1] * l + R[1] * s) * K, z * K).slice(0, 2);
  const view = [cam.E[0] - cx, cam.E[1] - cy], side = view[0] * R[0] + view[1] * R[1] > 0 ? 1 : -1, nose = view[0] * F[0] + view[1] * F[1] > 0, ring = (L) => L.flat(), ws = Math.min(1.1, Math.sqrt(o.s)), body = (S.car && S.car.body) || '#ffffff', glass = (S.car && S.car.glass) || [{ t: 'fill', col: '#3b3d44' }, { t: 'gleam', a: 0.3, w: 60 }];
  const line = (p, w = 0.8, over = 10) => h.ink(st.ink, () => h.line(p, { w: st.pen * w * ws, over })), shape = (p, col, w = 0.8) => { h.fill([p], col, { rough: 3 }); h.ink(st.ink, () => h.poly(p, { over: 10, w: st.pen * w * ws })); };
  // 影
  h.ink(S.shade.col, () => h.area([ring([pj(-2.1, -0.95, 0), pj(2.1, -0.95, 0), pj(2.1, 0.95, 0), pj(-2.1, 0.95, 0)])], { rough: 14 }), S.shade.a * 0.85, 'multiply');
  const wheel = (l, s) => { const e = []; for (let i = 0; i < 20; i++) { const t = i / 20 * 6.2832; e.push(...pj(l + Math.cos(t) * 0.32, s * 0.79, 0.32 + Math.sin(t) * 0.32)); } h.fill([e], st.dark, { rough: 3 }); const c = []; for (let i = 0; i < 14; i++) { const t = i / 14 * 6.2832; c.push(...pj(l + Math.cos(t) * 0.17, s * 0.8, 0.32 + Math.sin(t) * 0.17)); } h.fill([c], '#d9dadb', { rough: 2 }); };
  for (const l of [-1.22, 1.22]) wheel(l, -side);
  // 上と前後の面：見えているものだけ
  P.forEach((p, i) => { const q = P[(i + 1) % P.length]; if (i === P.length - 1) return; const n = [-(q[1] - p[1]), q[0] - p[0]], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], toE = [(view[0] * F[0] + view[1] * F[1]) / K - m[0], cam.eye / K - m[1]]; if (n[0] * toE[0] + n[1] * toE[1] <= 0) return; const r = ring([pj(p[0], half(p[1]), p[1]), pj(q[0], half(q[1]), q[1]), pj(q[0], -half(q[1]), q[1]), pj(p[0], -half(p[1]), p[1])]); shape(r, body); if (i === 5 || i === 1) { const g = (t, s) => pj(p[0] + (q[0] - p[0]) * t, half(p[1] + (q[1] - p[1]) * t) * s, p[1] + (q[1] - p[1]) * t); const w = ring([g(0.12, 0.86), g(0.92, 0.9), g(0.92, -0.9), g(0.12, -0.86)]); paint(h, [w], glass, { o: 'h' }); h.ink(st.ink, () => h.poly(w, { over: 6, w: st.pen * 0.6 * ws })); } });
  // 横の面
  const sd = (l, z) => pj(l, side * half(z), z), B = ring(P.map(([l, z]) => sd(l, z))); shape(B, body, 0.9); if (S.car && S.car.spec) paint(h, [B], S.car.spec, { o: 'h' });
  for (const g of [[[-1.64, 0.97], [-1.52, 1.4], [-0.62, 1.43], [-0.62, 0.97]], [[-0.52, 0.97], [-0.52, 1.43], [0.3, 1.43], [0.92, 0.97]]]) { const w = ring(g.map(([l, z]) => sd(l, z))); paint(h, [w], glass, { o: 'h' }); h.ink(st.ink, () => h.poly(w, { over: 6, w: st.pen * 0.6 * ws })); }
  line([...sd(-0.57, 0.95), ...sd(-0.55, 0.36)], 0.5); line([...sd(0.98, 0.93), ...sd(0.85, 0.36)], 0.5); line([...sd(-1.9, 0.72), ...sd(1.85, 0.68)], 0.45);
  // 前・後ろの灯りとナンバー
  const e = nose ? 1.95 : -1.95, z0 = nose ? 0.62 : 0.78; for (const s of [-1, 1]) { const q = ring([pj(e, s * 0.72, z0 + 0.14), pj(e, s * 0.42, z0 + 0.1), pj(e, s * 0.42, z0 - 0.02), pj(e, s * 0.74, z0)]); h.ink(st.ink, () => h.poly(q, { over: 4, w: st.pen * 0.5 * ws })); } line([...pj(e, -0.36, 0.46), ...pj(e, 0.36, 0.46)], 0.45, 2);
  for (const l of [-1.22, 1.22]) wheel(l, side);
}
