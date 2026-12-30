// 平面図と4面の立面図から、家の立体を組み立てる（屋根の高さの地図）。座標は1階平面の mm、高さは地盤から。
// 考え方：4面の輪郭がゆるす、いちばん大きな塊から始めて、立面図に見えている面の手前にはみ出す所を削っていく
import { SIDE, ORDER, profile } from './place.js';
import { spans, trace, inRings } from './shape.js';
import { components } from './grid.js';

export const G = 40, ZS = 20;
const med = (L) => { const a = [...L].sort((p, q) => p - q); return a.length ? a[a.length >> 1] : 0; };
const pct = (L, f) => { const a = [...L].sort((p, q) => p - q); return a.length ? a[Math.min(a.length - 1, Math.floor(a.length * f))] : 0; };
const isAlong = (s) => SIDE[s].o === 'h';
/** 立面の u の向きが、平面の座標と同じ（1）か逆（-1）か */
const DIR = { b: 1, l: 1, t: -1, r: -1 };

/** ななめの線を集める。一直線にならぶものは、すき間をまたいで1本にする */
function slants(V, off) {
  const L = V.lines.map((l) => { let [x0, y0, x1, y1] = l.p; if (x0 > x1) [x0, y0, x1, y1] = [x1, y1, x0, y0]; return { k: l.k, u0: x0 + off, u1: x1 + off, z0: V.gl - y0, z1: V.gl - y1 }; }).filter((l) => l.u1 - l.u0 > 180).map((l) => ({ ...l, a: (l.z1 - l.z0) / (l.u1 - l.u0) })).filter((l) => Math.abs(l.a) > 0.035 && Math.abs(l.a) < 1.6).sort((p, q) => q.u1 - q.u0 - p.u1 + p.u0);
  const O = [];
  for (const l of L) {
    const len = l.u1 - l.u0, g = O.find((g) => { if (Math.abs(g.a - l.a) > 0.012 + 40 / len) return false; const m = (l.u0 + l.u1) / 2, gap = Math.max(l.u0 - g.u1, g.u0 - l.u1); return gap < 900 && Math.abs(g.z0 + g.a * (m - g.u0) - (l.z0 + l.z1) / 2) < 32; });
    if (g) { const z = (u) => g.z0 + g.a * (u - g.u0), u0 = Math.min(g.u0, l.u0), u1 = Math.max(g.u1, l.u1); g.sum += len; g.z0 = z(u0); g.z1 = z(u1); g.u0 = u0; g.u1 = u1; if (l.k !== 'joint') g.k = l.k; } else O.push({ ...l, sum: len });
  }
  return O.filter((l) => l.sum > 0.35 * (l.u1 - l.u0));
}

/** 屋根の面の式の候補。{ ax:'x'|'y', a, b, r0, r1, t } 高さ = a × 位置 + b、t は屋根の厚み */
export function planesOf(sides) {
  const P = [];
  for (const [s, q] of Object.entries(sides)) for (const l of slants(q.V, q.off)) {
    if (l.sum < 700) continue; const g = DIR[s], a = g * l.a, r = g > 0 ? [l.u0, l.u1] : [-l.u1, -l.u0];
    P.push({ ax: isAlong(s) ? 'x' : 'y', a, b: l.z0 - l.a * l.u0, r0: r[0], r1: r[1], len: l.sum, t: 0 });
  }
  P.sort((p, q) => q.len - p.len); const O = [];
  for (const p of P) { // 平行に重なる線（屋根の上の面と、下の面）は、上を屋根の面とする
    const m = (p.r0 + p.r1) / 2, g = O.find((g) => g.ax === p.ax && Math.abs(g.a - p.a) < 0.012 + 30 / p.len && Math.abs(g.a * m + g.b - p.a * m - p.b) < 280 && Math.min(g.r1, p.r1) - Math.max(g.r0, p.r0) > 0.4 * Math.min(g.r1 - g.r0, p.r1 - p.r0));
    if (g) { const d = p.a * m + p.b - g.a * m - g.b; if (d > 0) { if (p.len > 600) { g.b += d; g.t += d; } } else g.t = Math.max(g.t, -d); g.r0 = Math.min(g.r0, p.r0); g.r1 = Math.max(g.r1, p.r1); g.len += p.len; } else O.push({ ...p });
  }
  return O.filter((p) => p.r1 - p.r0 > 700);
}

/** 立面を平面のます目の列ごとに読む。seg：下から { a, b, k:'w'壁|'b'帯|'r'屋根 } */
function strips(s, q, R) {
  const { V, off } = q, S = SIDE[s], hor = isAlong(s), N = hor ? R.W : R.H, T = new Float32Array(N), seg = [], ringsOf = (f) => V.faces.filter(f).flatMap((v) => v.rings), RF = ringsOf((f) => f.kind === 'roof'), BD = ringsOf((f) => f.kind === 'band'), WL = [...ringsOf((f) => f.kind !== 'roof' && f.kind !== 'band'), ...V.wins.map((w) => [w.x0, w.y0, w.x1, w.y0, w.x1, w.y1, w.x0, w.y1])];
  const top = Math.ceil((V.gl - V.box.y0) / ZS) + 4, col = new Uint8Array(top), cuts = slants(V, off).filter((l) => l.u1 - l.u0 > 420), U = (i) => { const c = (hor ? R.x0 : R.y0) + (i + 0.5) * G; return hor ? S.u(c, 0) : S.u(0, c); };
  for (let i = 0; i < N; i++) {
    const u = U(i), x = u - off; col.fill(0); seg.push([]); if (x < V.box.x0 - 5 || x > V.box.x1 + 5) continue;
    [[WL, 1], [RF, 3], [BD, 2]].forEach(([L, v]) => { for (const [a, b] of spans(L, 'v', x)) for (let j = Math.max(0, Math.round((V.gl - b) / ZS)), e = Math.min(top, Math.round((V.gl - a) / ZS)); j < e; j++) col[j] = v; });
    let hi = top - 1; while (hi >= 0 && !col[hi]) hi--; if (hi < 5) continue; const Z = [WL, RF, BD].flatMap((L) => spans(L, 'v', x)).flat().map((y) => V.gl - y), near = (h) => { let b = h, d = 26; for (const v of Z) if (Math.abs(v - h) < d) { d = Math.abs(v - h); b = v; } return b; }; T[i] = near((hi + 1) * ZS);
    let lo = 0; while (!col[lo]) lo++; if (lo < 25) { col.fill(col[lo], 0, lo); lo = 0; } // 軒だけの列は、下が空いている
    for (let j = lo, last = 0; j <= hi; j++) if (col[j]) last = col[j]; else { let e = j; while (!col[e]) e++; const v = e - j > 6 ? 1 : last; for (; j < e; j++) col[j] = v; j--; }
    for (let j = lo; j <= hi;) { let e = j; while (e <= hi && col[e] === col[j]) e++; seg[i].push({ a: j ? near(j * ZS) : 0, b: near(e * ZS), k: ' wbr'[col[j]] }); j = e; } for (let n = 1; n < seg[i].length; n++) seg[i][n].a = seg[i][n - 1].b;
    // うすい帯（線の太さほど）は、上下の面にふくめる
    seg[i] = seg[i].reduce((o, v) => { const l = o[o.length - 1]; if (l && v.k === l.k) l.b = v.b; else if (l && v.k !== 'b' && v.b - v.a <= 40 && o.length > 1) l.b = v.b; else o.push(v); return o; }, []);
    for (let n = 1; n + 1 < seg[i].length; n++) { const [p, q, r] = seg[i].slice(n - 1, n + 2); if (q.k === 'b' && p.k === 'r' && r.k === 'r' && q.b - q.a < 260) { p.b = r.a = (q.a + q.b) / 2; r.cut = true; seg[i].splice(n, 1); n--; } }
    const z = cuts.filter((l) => u > l.u0 - 260 && u < l.u1 + 260).map((l) => ({ z: l.z0 + l.a * (u - l.u0), k: l.k }));
    seg[i] = seg[i].flatMap((v) => { const c = v.k === 'b' ? [] : z.filter((c) => c.z > v.a + 60 && c.z < v.b - 60 && (v.k === 'r' || c.k !== 'joint')).map((c) => c.z).sort((p, q) => p - q).filter((c, j, L) => !j || c - L[j - 1] > 60); if (!c.length) return [v]; const o = []; let a = v.a; for (const e of [...c, v.b]) { o.push({ a, b: e, k: v.k, cut: a !== v.a || v.cut }); a = e; } return o; });
  }
  return { s, V, off, N, T, seg, U };
}

/** となりの列とつながる面を、1つのまとまりにする */
function runsOf(E) {
  const R = []; let live = [];
  E.seg.forEach((L, i) => {
    const now = []; L.forEach((v, n) => {
      if (v.k === 'b') return; const r = live.filter((r) => r.k === v.k && !now.includes(r) && Math.abs(r.e.b - v.b) < 140 && (Math.abs(r.e.a - v.a) < 140 || (n === 0 && r.e.n === 0))).sort((p, q) => Math.abs(p.e.a - v.a) + Math.abs(p.e.b - v.b) - Math.abs(q.e.a - v.a) - Math.abs(q.e.b - v.b))[0], c = { i, n, a: v.a, b: v.b, v };
      if (r) { r.L.push(c); r.e = c; r.miss = 0; now.push(r); } else { const g = { k: v.k, L: [c], e: c, miss: 0 }; R.push(g); now.push(g); }
    });
    live = [...now, ...live.filter((r) => !now.includes(r) && ++r.miss < 6)];
  });
  for (const r of R) { r.lo = Math.min(...r.L.map((c) => c.a)); r.hi = Math.max(...r.L.map((c) => c.b)); for (const c of r.L) c.v.r = r; }
  return R;
}


/** たて・よこの辺だけの輪から、d mm より浅い段（窓わくの出・給湯器など）をならす。袖壁のような細い出っぱりは残す */
export function unjog(p, d = 190) {
  let P = []; for (let i = 0; i < p.length; i += 2) P.push([p[i], p[i + 1]]);
  const merge = () => { for (let ch = true; ch && P.length > 4;) { ch = false; for (let i = 0; i < P.length; i++) { const a = P[(i + P.length - 1) % P.length], q = P[i], b = P[(i + 1) % P.length]; if ((a[0] === q[0] && q[0] === b[0]) || (a[1] === q[1] && q[1] === b[1]) || (q[0] === b[0] && q[1] === b[1])) { P.splice(i, 1); ch = true; break; } } } };
  merge();
  for (let guard = 0; guard < 400 && P.length > 4; guard++) {
    const n = P.length, len = (i) => Math.abs(P[(i + 1) % n][0] - P[i][0]) + Math.abs(P[(i + 1) % n][1] - P[i][1]); let k = -1, m = d;
    for (let i = 0; i < n; i++) { const L = len(i); if (L >= m) continue; const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n], e = P[(i + 2) % n], cap = (b[0] - a[0]) * (e[0] - c[0]) + (b[1] - a[1]) * (e[1] - c[1]) < 0; if (cap && Math.min(len((i + n - 1) % n), len((i + 1) % n)) >= 330) continue; m = L; k = i; }
    if (k < 0) break;
    // 短い辺をなくし、となりの2辺を、長いほうの線にそろえる
    const i0 = (k + n - 1) % n, i1 = (k + 1) % n, i2 = (k + 2) % n, h = P[k][1] === P[i1][1] ? 0 : 1; // h：短い辺がのびる軸
    if (len(i0) >= len(i1)) { P[i1][h] = P[k][h]; P[i2][h] = P[k][h]; } else { P[k][h] = P[i1][h]; P[i0][h] = P[i1][h]; }
    merge();
  }
  return P.flat();
}
/** 外形のます目をきれいにする：点線の切れ端を外し、浅い段をならす。1つだけ立つ細い柱は残す */
function neat(a, R) {
  const { W, H } = R, { label, comps } = components(W, H, (q) => a[q] === 1), small = comps.filter((c) => Math.max(c.x1 - c.x0, c.y1 - c.y0) < 7), drop = new Set(), out = new Uint8Array(W * H);
  for (const c of small) { const near = small.filter((o) => o !== c && ((Math.abs(o.x0 - c.x0) < 3 && Math.abs(o.y0 - c.y0) < 20) || (Math.abs(o.y0 - c.y0) < 3 && Math.abs(o.x0 - c.x0) < 20))); if (near.length) drop.add(c.id).add(near[0].id); }
  for (const c of comps) {
    if (drop.has(c.id) || c.area < 4) continue; if (small.includes(c)) { for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) out[y * W + x] = 1; continue; }
    const rings = trace(c, (x, y) => label[y * W + x] === c.id, 1).map((p) => unjog(p, 190 / G)); for (let y = Math.max(0, c.y0 - 5); y <= Math.min(H - 1, c.y1 + 5); y++) for (let x = Math.max(0, c.x0 - 5); x <= Math.min(W - 1, c.x1 + 5); x++) if (inRings(rings, x + 0.5, y + 0.5)) out[y * W + x] = 1;
  }
  for (let q = 0; q < W * H; q++) if (!out[q] && a[q] === 2) out[q] = 2;
  for (let q = 3 * W; q < W * (H - 3); q++) if (!out[q] && drop.has(label[q]) && [1, 2, 3].some((d) => out[q + d] === 2 || out[q - d] === 2 || out[q + d * W] === 2 || out[q - d * W] === 2)) out[q] = 2;
  return out;
}

/** 平面のます目（G mm）に、1階・2階の外形を写す */
function gridFrom(P) {
  const F0 = P.floors.map((f) => ({ ...f.F, x0: f.F.x0 + f.dx, y0: f.F.y0 + f.dy })), lo = (k) => Math.floor((Math.min(...F0.map((f) => f[k])) - 1200) / G) * G, x0 = lo('x0'), y0 = lo('y0');
  const W = Math.ceil((Math.max(...F0.map((f) => f.x0 + f.W * 20)) + 1200 - x0) / G), H = Math.ceil((Math.max(...F0.map((f) => f.y0 + f.H * 20)) + 1200 - y0) / G), R = { x0, y0, W, H };
  R.C = F0.map((f) => { const a = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let one = 0, two = 0; for (const q of [0.25, 0.75]) for (const r of [0.25, 0.75]) { const i = Math.floor((x0 + (x + q) * G - f.x0) / 20), j = Math.floor((y0 + (y + r) * G - f.y0) / 20), v = i >= 0 && j >= 0 && i < f.W && j < f.H ? f.a[j * f.W + i] : 0; if (v === 1) one++; else if (v === 2) two++; } a[y * W + x] = one >= 2 ? 1 : two >= 2 ? 2 : 0; } return neat(a, R); });
  for (let f = 1; f < R.C.length; f++) snap(R.C[f], R.C[0], R);
  return R;
}
/** 上の階の壁が、下の階の壁と 120mm 以内でずれているときは、下の階にそろえる */
function snap(a, b, R) {
  const { W, H } = R, D = 3, go = (n, m, at) => { for (let i = 0; i < n; i++) for (const dir of [1, -1]) for (let k = D + 1; k < m - D - 1; k++) { const j = dir > 0 ? k : m - 1 - k, q = at(i, j); if (a[q] !== 1 || a[at(i, j - dir)] === 1) continue; let d = 0; for (const t of [0, 1, -1, 2, -2, 3, -3]) if (b[at(i, j + t * dir)] === 1 && b[at(i, j + (t - 1) * dir)] !== 1) { d = t; break; } for (let t = 0; t < d; t++) a[at(i, j + t * dir)] = 0; for (let t = -1; t >= d; t--) a[at(i, j + t * dir)] = 1; k += Math.max(0, d); } };
  go(H, W, (y, x) => y * W + x); go(W, H, (x, y) => y * W + x);
}
/** ある面から見た列 i・奥行き j のますの番号 */
const cellOf = (s, R) => (s === 'b' ? (i, j) => (R.H - 1 - j) * R.W + i : s === 't' ? (i, j) => j * R.W + i : s === 'l' ? (i, j) => i * R.W + j : (i, j) => i * R.W + R.W - 1 - j);
const depths = (s, R) => (isAlong(s) ? R.H : R.W);
/** 奥行き（手前の端から mm）⇔ 平面の位置 */
const posOf = (s, R) => ({ b: (d) => R.y0 + R.H * G - d, t: (d) => R.y0 + d, r: (d) => R.x0 + R.W * G - d, l: (d) => R.x0 + d })[s];

/** 壁に囲まれた外（ポーチ・中庭・袖壁の間）を、ひとまとまりずつ取り出す */
function pockets(R, C) {
  const { W, H } = R, far = 225, k = new Uint8Array(W * H), run = (n, m, at) => { for (let a = 0; a < n; a++) { let last = -1; for (let b = 0; b < m; b++) if (C[at(a, b)] === 1) { if (last >= 0 && b - last > 1 && b - last < far) for (let c = last + 1; c < b; c++) if (C[at(a, c)] !== 1) k[at(a, c)] = 1; last = b; } } };
  run(H, W, (y, x) => y * W + x); run(W, H, (x, y) => y * W + x); for (let q = 0; q < W * H; q++) if (C[q] === 2) k[q] = 1;
  const seen = new Uint8Array(W * H), O = [];
  for (let s = 0; s < W * H; s++) { if (!k[s] || seen[s]) continue; const c = [], st = [s]; seen[s] = 1; while (st.length) { const q = st.pop(); c.push(q); for (const o of [q - 1, q + 1, q - W, q + W]) if (k[o] && !seen[o]) { seen[o] = 1; st.push(o); } } if (c.length * G * G > 4e5) O.push(c); }
  return O.sort((p, q) => q.length - p.length);
}

/**
 * 屋根の高さの地図を作る。place() の結果から
 * @returns {{ x0,y0,W,H, z, E, C, … }} z：屋根の上の面の高さ（0＝屋根なし）
 */
export function solve(P, opt = {}) {
  const R = gridFrom(P), { W, H } = R, N = W * H, planes = planesOf(P.sides), S = {}; for (const [s, q] of Object.entries(P.sides)) { S[s] = strips(s, q, R); S[s].runs = runsOf(S[s]); }
  const flat = (list) => { const L = list.filter(Boolean).map((e) => e.T); if (!L.length) return null; const n = L[0].length, o = new Float32Array(n); for (let i = 0; i < n; i++) for (const T of L) for (const d of [-1, 0, 1]) o[i] = Math.max(o[i], T[i + d] || 0); return o; };
  const TX = flat([S.b, S.t]), TY = flat([S.l, S.r]); if (!TX || !TY) return null;
  const two = P.floors.length > 1, zf = two ? P.floors[1].z + 1500 : 1e9, D = { R, S, TX, TY, planes, two, zf, P };
  D.pk = R.C.map((c) => pockets(R, c)); let best = null; const pick = opt.pick || D.pk.map((L) => L.map(() => true));
  const run = () => { const r = carve(D, pick); r.score = score(D, r); r.pick = pick.map((l) => l.slice()); if (!best || r.score > best.score) best = r; return r; };
  run(); if (!opt.pick) for (let f = 0; f < pick.length; f++) for (let i = 0; i < Math.min(5, pick[f].length); i++) { const was = best; pick[f][i] = false; if (run() !== best || best.score < was.score + 0.0005) { pick[f][i] = true; best = was; } }
  const last = best.pick; pick.forEach((l, f) => l.forEach((_, i) => { l[i] = last[f][i]; })); Object.assign(best, carve(D, pick));
  // 2階の壁の上は、かならず2階の屋根にする（1ますほどの読みのずれを、となりから埋める）
  if (two) { const { z } = best; for (let k = 0; k < 6; k++) { const add = []; for (let q = W; q < N - W; q++) if (R.C[1][q] === 1 && z[q] < zf - 300) { const h = Math.max(...[1, -1, W, -W].map((o) => (R.C[1][q + o] === 1 ? z[q + o] : 0))); if (h > zf - 300) add.push(q, h); } if (!add.length) break; for (let i = 0; i < add.length; i += 2) z[add[i]] = add[i + 1]; } }
  return { ...R, ...best, S, planes, TX, TY, pk: D.pk, two, zf };
}

/** 1つの組み方（囲まれた外に屋根をかけるか）で、塊を削り出す */
function carve(D, pick) {
  const { R, S, TX, TY, planes, two, zf } = D, { W, H } = R, N = W * H, B = R.C.map((c, f) => { const a = new Uint8Array(N); for (let q = 0; q < N; q++) a[q] = c[q] === 1 ? 1 : 0; D.pk[f].forEach((p, i) => { if (pick[f][i]) for (const q of p) a[q] = 1; }); return neat(a, R); });
  // 軒の出：輪郭の端と、壁の端の差
  const E = B.map((a, f) => { const t = f ? zf : 1800, ext = (n, hit) => { let p = 0, q = n - 1; while (p < n && !hit(p)) p++; while (q >= 0 && !hit(q)) q--; return [p, q]; }, bx = ext(W, (x) => { for (let y = 0; y < H; y++) if (a[y * W + x]) return true; return false; }), by = ext(H, (y) => { for (let x = 0; x < W; x++) if (a[y * W + x]) return true; return false; }), tx = ext(W, (x) => TX[x] > t), ty = ext(H, (y) => TY[y] > t), lim = (v) => Math.max(0, Math.min(32, v));
    const o = { l: lim(bx[0] - tx[0]), r: lim(tx[1] - bx[1]), t: lim(by[0] - ty[0]), b: lim(ty[1] - by[1]) }, e = a.slice(), on = (q) => !f && B.length > 1 && B[1][q]; // 2階の下の壁からは、下の屋根の軒を出さない
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (a[y * W + x] && !on(y * W + x)) { if (!a[y * W + x - 1]) for (let k = 1; k <= o.l && x - k >= 0; k++) e[y * W + x - k] = 1; if (!a[y * W + x + 1]) for (let k = 1; k <= o.r && x + k < W; k++) e[y * W + x + k] = 1; }
    const g = e.slice(); for (let x = 0; x < W; x++) for (let y = 1; y < H - 1; y++) if (e[y * W + x] && !on(y * W + x)) { if (!e[(y - 1) * W + x]) for (let k = 1; k <= o.t && y - k >= 0; k++) g[(y - k) * W + x] = 1; if (!e[(y + 1) * W + x]) for (let k = 1; k <= o.b && y + k < H; k++) g[(y + k) * W + x] = 1; }
    g.o = o; return g; });
  const z = new Float32Array(N); let low = 0; // 1階だけの所の高さの上限
  if (two) { for (const s of ORDER) if (S[s]) for (const L of S[s].seg) { const r = L.find((v) => v.k === 'r'); if (r && r.b < zf + 1200 && L.indexOf(r) < 4) low = Math.max(low, r.b); } low = Math.max(zf, low + 60); }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const q = y * W + x, up = two && E.some((e, f) => f && e[q]); if (!E[0][q] && !up) continue; const v = Math.min(TX[x], TY[y]); if (v < 1800) continue; z[q] = up || !two ? v : Math.min(v, low); }
  const info = {};
  for (let it = 0; it < 3; it++) { const nz = z.slice(); for (const s of ORDER) if (S[s]) info[s] = cut(D, E, z, nz, s); let ch = 0; for (let q = 0; q < N; q++) { if (nz[q] < z[q] - 30) ch++; z[q] = nz[q]; } if (ch < 40) break; }
  return { z, E, B, info };
}

/** 1つの向きから見て、見えている面より手前にはみ出す所を削る */
function cut(D, E, z, nz, s) {
  const { R, S, planes, two, zf } = D, e = S[s], M = depths(s, R), at = cellOf(s, R), pos = posOf(s, R), ax = isAlong(s) ? 'y' : 'x', sg = s === 't' || s === 'l' ? 1 : -1; // 高さは、奥へ行くほど上がる
  const F = new Int16Array(e.N).fill(-1), F2 = new Int16Array(e.N).fill(-1); // 列ごとの、いちばん手前のます（全体・2階）
  for (let i = 0; i < e.N; i++) for (let j = 0; j < M; j++) { const q = at(i, j); if (F[i] < 0 && z[q] > 0) F[i] = j; if (two && F2[i] < 0 && E.some((g, f) => f && g[q])) F2[i] = j; if (F[i] >= 0 && (!two || F2[i] >= 0)) break; }
  const first = (i, h) => { for (let j = Math.max(0, F[i]); j < M; j++) if (z[at(i, j)] >= h - 50) return j; return -1; }; // 高さ h がゆるされる、いちばん手前
  const cand = planes.filter((p) => p.ax === ax && Math.sign(p.a) === sg && Math.abs(p.a) > 0.03), slopes = [...new Set((cand.length ? cand : planes).map((p) => Math.round(Math.abs(p.a) * 100) / 100))];
  const depthOf = (p, h) => { const v = (h - p.b) / p.a; return ({ b: R.y0 + R.H * G - v, t: v - R.y0, r: R.x0 + R.W * G - v, l: v - R.x0 })[s] / G; };
  // 地面から続く壁の、すぐ上の面は手前にある
  const front = (c) => { const L = e.seg[c.i]; for (let n = 0; n < c.n; n++) if (L[n].k === 'r' || L[n].r?.up) return false; return true; };
  const runs = [...e.runs].sort((p, q) => p.lo - q.lo);
  for (const r of runs) {
    r.up = false; r.d = null; r.pl = null; const L = r.L.filter((c) => F[c.i] >= 0); if (L.length < 6) continue; const step = Math.max(1, Math.floor(L.length / 40)), Q = L.filter((_, i) => i % step === 0);
    if (r.k === 'w') {
      const g = Q.filter(front).length / Q.length, h = Q.map((c) => ({ c, j: first(c.i, c.b - 60) })).filter((v) => v.j >= 0); if (!h.length) continue;
      if (two && r.hi > zf + 400 && med(Q.map((c) => c.a)) > 1800) { const b = med(Q.map((c) => F2[c.i]).filter((v) => v >= 0)); if (Q.some((c) => F2[c.i] >= 0) && b > 0) { r.up = true; r.d = b; continue; } }
      const far = pct(h.map((v) => v.j), 0.85), near = med(h.map((v) => F[v.c.i])); if (g > 0.5 && far - near < 9) continue; // 手前の壁の続き
      if (med(Q.map((c) => c.a)) < 1000 && g > 0.5) continue;
      r.up = true; const under = med(Q.map((c) => { const u = e.seg[c.i].slice(0, c.n).reverse().find((v) => v.k === 'r' && v.r && v.r.pl); return u ? depthOf(u.r.pl, u.b) : 0; })); r.d = Math.max(far, under);
      continue;
    }
    const known = Q.map((c) => { if (front(c)) return { c, j: F[c.i] }; const u = e.seg[c.i].slice(0, c.n).reverse().find((v) => v.k === 'w'), t = e.seg[c.i][c.n - 1]; return u && u.r && u.r.up && t && t.k !== 'r' && !e.seg[c.i][c.n].cut ? { c, j: u.r.d } : null; }).filter((v) => v && v.j !== null && !e.seg[v.c.i][v.c.n].cut);
    const lim = Q.flatMap((c) => [0.1, 0.5, 0.9].map((t) => { const h = c.a + (c.b - c.a) * t; return { h, j: first(c.i, h) }; })).filter((v) => v.j >= 0); if (!lim.length) continue;
    const fits = (p, base) => { let c = base; if (known.length > 2) c += med(known.map((v) => Math.abs(p.a * pos(v.j * G) + p.b - v.c.a - 30))); else c += 40; const lo = pct(Q.map((v) => v.a), 0.1), hi = pct(Q.map((v) => v.b), 0.9); if (!p.made) { const m = [p.a * p.r0 + p.b, p.a * p.r1 + p.b]; c += 0.5 * Math.max(0, hi - Math.max(...m) - 120) + 0.5 * Math.max(0, Math.min(...m) - lo - 280); } const bad = lim.map((v) => Math.max(0, v.j - depthOf(p, v.h) - 2) * G * Math.abs(p.a)); c += 1.5 * med(bad) + 0.5 * pct(bad, 0.9);
      // 面の奥の端が、家の外へ出ていないか
      const out = Q.filter((v) => { const j = Math.round(depthOf(p, v.b - 40)); return j < 0 || j >= M || z[at(v.i, j)] < v.b - 220; }).length / Q.length; return c + 500 * out; };
    let b = null; for (const p of cand) { const c = fits(p, 0); if (!b || c < b.c) b = { c, p }; }
    if ((!b || b.c > 130) && L.length * G > 1100) for (const a of slopes) { const j = known.length > 2 ? med(known.map((v) => v.j)) : pct(lim.map((v) => v.j - v.h / a / G), 0.85) + r.lo / a / G, h = known.length > 2 ? med(known.map((v) => v.c.a)) + 30 : r.lo, p = { ax, a: sg * a, made: true }; p.b = h - p.a * pos(j * G); const c = fits(p, 110); if (!b || c < b.c) b = { c, p }; }
    if (b && b.c < 420) { r.pl = b.p; r.c = b.c; } else r.c = b ? b.c : -1;
  }
  // 列ごとに、手前から「ここまでの高さ」を決める
  const A = new Float32Array(e.N * M).fill(1e6);
  for (let i = 0; i < e.N; i++) { if (F[i] < 0) continue; const L = e.seg[i]; if (!L.length) { for (let j = 0; j < M; j++) A[i * M + j] = 0; continue; }
    const Z = new Float32Array(M), put = (j, h) => { j = Math.max(F[i], Math.min(M - 1, Math.round(j))); if (h > Z[j]) Z[j] = h; }; let dj = F[i], up = false;
    L.forEach((v) => {
      const r = v.r;
      if (v.k === 'r') { if (r && r.pl) { const j0 = Math.max(F[i], Math.floor(depthOf(r.pl, v.a))), j1 = Math.max(j0, Math.ceil(depthOf(r.pl, v.b))); for (let j = j0; j <= j1 && j < M; j++) put(j, Math.min(v.b, r.pl.a * pos((j + 0.5) * G) + r.pl.b)); put(j1, v.b); dj = j1; up = true; } else { put(dj, v.b); up = true; } } else if (v.k === 'w') { if (r && r.up) { dj = Math.max(two && r.hi > zf + 400 ? F[i] : dj, r.d); if (two && r.hi > zf + 400 && F2[i] >= 0) dj = F2[i]; up = true; } else if (up) { const f = first(i, v.b - 60); dj = Math.max(dj, f < 0 ? dj : f); } put(dj, v.b); } else put(dj, v.b);
    });
    const T = L[L.length - 1].b; let m = 0; for (let j = F[i]; j < M; j++) { m = Math.max(m, Z[j]); A[i * M + j] = m >= T - 30 ? Math.max(m, T) : m || 1e6; }
  }
  const K = 7, lim2 = 60 + K * G * Math.max(0.1, ...slants(e.V, e.off).filter((l) => l.sum > 900).map((l) => Math.abs(l.a))), row = new Float32Array(e.N), low = new Float32Array(e.N);
  for (let j = 0; j < M; j++) { // 600mm より細い筋は、となりにそろえる
    for (let i = 0; i < e.N; i++) row[i] = F[i] < 0 || j < F[i] ? 1e6 : A[i * M + j];
    for (let i = 0; i < e.N; i++) { let v = 1e7; for (let k = Math.max(0, i - K); k <= Math.min(e.N - 1, i + K); k++) if (row[k] < v) v = row[k]; low[i] = v; }
    for (let i = 0; i < e.N; i++) { if (F[i] < 0) continue; let v = 0; for (let k = Math.max(0, i - K); k <= Math.min(e.N - 1, i + K); k++) if (low[k] > v) v = low[k]; const q = at(i, j), h = row[i] - v > lim2 ? v : row[i]; if (j >= F[i] && h < nz[q]) nz[q] = h; }
  }
  return { F };
}

/** できた塊を4つの向きから見て、立面図とどれだけ同じに見えるか（0〜1）。面の種類と、面の切れ目の高さを見くらべる */
function score(D, r) {
  const { R, S } = D; let ok = 0, all = 0, hit = 0, cuts = 0;
  for (const s of ORDER) { const e = S[s]; if (!e) continue; const M = depths(s, R), at = cellOf(s, R); let was = [];
    for (let i = 0; i < e.N; i += 2) { const L = e.seg[i], see = [], C = []; let h = 0, still = 0; for (let j = 0; j < M; j++) { const v = r.z[at(i, j)]; if (v > h + 1) { const k = v - h > 110 || !h ? 'w' : 'r', l = see[see.length - 1]; if (still * G > 350 && k === 'r' && l && l.k === 'r') C.push(h); if (l && l.k === k) l.b = v; else see.push({ a: h, b: v, k }); h = v; still = 0; } else still++; }
      const T = L.length ? L[L.length - 1].b : 0; for (let zz = 60; zz < Math.max(T, h); zz += 80) { const a = L.find((v) => v.a <= zz && v.b > zz), b = see.find((v) => v.a <= zz && v.b > zz); all++; const ka = a ? a.k : '-', kb = b ? b.k : '-'; if (ka === kb || (ka === 'b' && kb !== '-')) ok++; else if (ka !== '-' && kb !== '-') ok += 0.25; else if (zz < 3300 && kb === 'w' && L.length) ok++; }
      const A = L.filter((v, n) => v.k === 'r' && n && (L[n - 1].k === 'r' || (L[n - 1].k === 'b' && n > 1 && L[n - 2].k === 'r'))).map((v) => v.a); for (const c of A) { cuts++; if (C.some((q) => Math.abs(q - c) < 160)) hit++; } for (const c of C) if (was.some((q) => Math.abs(q - c) > 6 && Math.abs(q - c) < 110)) { cuts++; if (A.some((q) => Math.abs(q - c) < 160)) hit++; } was = C; } }
  r.label = all ? ok / all : 0; r.crease = cuts > 12 ? hit / cuts : 1; return r.label * 0.85 + r.crease * 0.15;
}

export { strips, runsOf, slants, med, pct, isAlong, DIR, ORDER, profile, cellOf, depths, posOf };
