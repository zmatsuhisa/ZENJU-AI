// 斜めから見た外観（たての線がまっすぐな2点透視）を、選んだ作風の手書きで描く。立体は house.js と skin.js のもの
import { Hand } from './pen.js';
import { paint } from './paint.js';
import { SIDE } from './place.js';
import { at } from './house.js';
import { wallRing, zAt } from './skin.js';
import { spans, ringArea } from './shape.js';
import { ELEV } from './elevstyles.js';
import { tilesFor, gridDots, face, win, door, treeE, hedgeE, people, title } from './elevdraw.js';
import { SITE, carAt } from './perssite.js';
import { OUT, persObjBox } from './persobj.js';

const RAD = Math.PI / 180;
/** 目の高さ：道に立つ人 / 2階の窓くらい / 空から */
export const EYES = { hito: 1600, ue: 5000, sora: 11000 };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + (a[2] || 0) * (b[2] || 0);

/**
 * 見る位置を決める。az：平面のどちらから見るか（度。右が 0、下が 90、左が 180、上が 270）、eye：目の高さ
 * 絵の座標は、家のいちばん手前の角が実寸になる mm。y=0 が目の高さ（地平線）で、下が＋
 */
export function camera(H, { az = 45, eye = 1600 } = {}) {
  const b = H.box, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, hw = (b.x1 - b.x0) / 2, hh = (b.y1 - b.y0) / 2, vx = Math.cos(az * RAD), vy = Math.sin(az * RAD);
  const wide = 2 * (hw * Math.abs(vy) + hh * Math.abs(vx)), near = hw * Math.abs(vx) + hh * Math.abs(vy), D = near + Math.max(8500, wide * 1.04 - near * 0.5, b.z * 1.7, eye * 1.75), E = [cx + vx * D, cy + vy * D, eye], f = D - near;
  const pj = (x, y, z) => { const dx = x - E[0], dy = y - E[1], d = Math.max(600, -dx * vx - dy * vy), s = f / d; return [(dx * vy - dy * vx) * s, (eye - z) * s, s]; };
  /** 絵の上の点 → 地面の位置 */
  const ground = (X, Y) => { const s = Math.max(0.05, Y / eye), d = f / s, r = X / s; return [E[0] - vx * d + vy * r, E[1] - vy * d - vx * r]; };
  return { az, eye, E, f, v: [vx, vy], pj, ground, mid: [cx, cy] };
}

/** 4つの角それぞれの、いちばん見ばえのする向き [{ az, sides, score }]。玄関・大きな窓がよく見えるほど score が高い */
export function corners(H) {
  return [[45, 'r', 'b'], [135, 'b', 'l'], [225, 'l', 't'], [315, 't', 'r']].map(([c, s, t]) => { let top = null; for (const e of [-15, 15]) { const score = appeal(H, (c + e + 360) % 360); if (!top || score > top.score) top = { az: (c + e + 360) % 360, sides: [s, t], score }; } return top; });
}
function appeal(H, az) {
  const cam = camera(H, { az }), hb = persBox(H, cam).house, Z = depthMap(facesOf(H, cam), hb, 260); let glass = 0, door = 0;
  for (const w of H.wins) {
    if (dot(OUT[w.s], cam.v) < 0.05) continue; let n = 0, a = 0;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const [x, y, s] = cam.pj(...SIDE[w.s].xy(w.x0 + (w.x1 - w.x0) * (i + 0.5) / 4, w.d), -(w.y0 + (w.y1 - w.y0) * (j + 0.5) / 4)), q = Z.at(x, y); if (q >= 0 && Z.z[q] <= s * 1.012) { n++; a += s * s; } }
    const m = a / 16 * (w.x1 - w.x0) * (w.y1 - w.y0) * dot(OUT[w.s], cam.v) / 1e6; if (w.door) { if (n > 5) door = Math.max(door, m); } else glass += m;
  }
  return Math.min(door, 1.6) * 4.5 + glass;
}

/** 面の並び：{ t, ring:[[x,y,z],…]の輪, p:絵の上の輪, inv:奥行きの式, … }。向こうを向いた面は入れない */
function facesOf(H, cam) {
  const L = [], { E, pj } = cam, add = (t, rings3, o) => { const p = rings3.map((r) => r.flatMap((q) => pj(...q).slice(0, 2))); if (Math.abs(ringArea(p[0])) < 400) return; const e = fit(rings3[0].map((q) => pj(...q))); if (e) L.push({ t, rings3, p, e, i: L.length, ...o }); };
  for (const r of H.roofs) if (E[2] > at(r.pl, E[0], E[1])) add('roof', r.rings.map((p) => pts(p, (x, y) => [x, y, at(r.pl, x, y)])), { r });
  for (const r of H.soffits) if (E[2] < at(r.pl, E[0], E[1]) - r.t) add('soffit', r.rings.map((p) => pts(p, (x, y) => [x, y, at(r.pl, x, y) - r.t])), { r });
  for (const e of H.edges) if (dot(OUT[e.s], E) > dot(OUT[e.s], SIDE[e.s].xy(e.p[0], e.d))) { const q = (u, z) => [...SIDE[e.s].xy(u, e.d), z]; add('edge', [[q(e.p[0], e.p[1]), q(e.p[2], e.p[3]), q(e.p[2], e.p[3] - e.t), q(e.p[0], e.p[1] - e.t)]], { r: e, s: e.s }); }
  for (const w of H.walls) if (dot(OUT[w.s], E) > dot(OUT[w.s], SIDE[w.s].xy(w.u0, w.d))) add('wall', [pts(wallRing(w), (u, y) => [...SIDE[w.s].xy(u, w.d), -y])], { r: w, s: w.s });
  for (const b of H.slabs || []) {
    if (E[2] > b.z) add('slab', b.rings.map((p) => pts(p, (x, y) => [x, y, b.z])), { r: b });
    for (const p of b.rings) { const a = ringArea(p) > 0 ? 1 : -1; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length, n = [(p[j + 1] - p[i + 1]) * a, -(p[j] - p[i]) * a], l = Math.hypot(...n) || 1; n[0] /= l; n[1] /= l; if (dot(n, E) > dot(n, [p[i], p[i + 1]]) && l > 100) add('riser', [[[p[i], p[i + 1], 0], [p[j], p[j + 1], 0], [p[j], p[j + 1], b.z], [p[i], p[i + 1], b.z]]], { r: b, n }); } }
  }
  return L;
}
const pts = (p, f) => { const o = []; for (let i = 0; i < p.length; i += 2) o.push(f(p[i], p[i + 1])); return o; };
/** 平らな面では、近さ（絵の縮尺）は絵の上の位置の1次式になる */
function fit(q) { let b = null; const n = q.length; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) { const d = (q[j][0] - q[i][0]) * (q[k][1] - q[i][1]) - (q[k][0] - q[i][0]) * (q[j][1] - q[i][1]); if (!b || Math.abs(d) > Math.abs(b.d)) b = { d, i, j, k }; if (n > 12 && Math.abs(d) > 4e6) break; } if (!b || Math.abs(b.d) < 50) return null; const [A, B, C] = [q[b.i], q[b.j], q[b.k]], u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], gx = (u[2] * v[1] - v[2] * u[1]) / b.d, gy = (v[2] * u[0] - u[2] * v[0]) / b.d; return [gx, gy, A[2] - gx * A[0] - gy * A[1]]; }

/** 奥から順にならべる。小さな表の上で、どの面がどの面の手前にあるかを数える。見えない面は外す */
function sortFaces(L, box) {
  const W = 420, k = W / (box.x1 - box.x0), HH = Math.ceil((box.y1 - box.y0) * k), K = 7, id = new Int16Array(W * HH * K).fill(-1), dv = new Float32Array(W * HH * K), n = L.length;
  for (const f of L) { let y0 = 1e9, y1 = -1e9; for (let i = 1; i < f.p[0].length; i += 2) { y0 = Math.min(y0, f.p[0][i]); y1 = Math.max(y1, f.p[0][i]); }
    for (let r = Math.max(0, Math.floor((y0 - box.y0) * k)); r <= Math.min(HH - 1, (y1 - box.y0) * k); r++) { const y = box.y0 + (r + 0.5) / k; for (const [a, b] of spans(f.p, 'h', y)) for (let c = Math.max(0, Math.ceil((a - box.x0) * k - 0.5)); c < Math.min(W, (b - box.x0) * k - 0.5); c++) { const v = f.e[0] * (box.x0 + (c + 0.5) / k) + f.e[1] * y + f.e[2], q = (r * W + c) * K; let j = 0; while (j < K && id[q + j] >= 0 && dv[q + j] > v) j++; for (let m = K - 1; m > j; m--) { id[q + m] = id[q + m - 1]; dv[q + m] = dv[q + m - 1]; } if (j < K) { id[q + j] = f.i; dv[q + j] = v; } } } }
  const vote = Array.from({ length: n }, () => new Map()), seen = new Int32Array(n); // vote[手前].get(奥)
  for (let q = 0; q < W * HH; q++) { if (id[q * K] >= 0) seen[id[q * K]]++; for (let j = 0; j + 1 < K && id[q * K + j + 1] >= 0; j++) { const a = id[q * K + j], b = id[q * K + j + 1], d = dv[q * K + j] - dv[q * K + j + 1]; if (d > 0.0015 && a !== b) vote[a].set(b, (vote[a].get(b) || 0) + 1); } }
  // 屋根の端の板は、いつも屋根・軒天のあと
  const left = new Set(L.map((f) => f.i)), O = [], far = L.map((f) => { let s = 0; for (const q of f.p[0].length ? [0, 2, 4] : []) s += f.e[0] * f.p[0][q] + f.e[1] * f.p[0][q + 1] + f.e[2]; return s / 3; });
  while (left.size) { let b = -1, m = 1e9; for (const i of left) { let w = 0; for (const [j, c] of vote[i]) if (left.has(j)) w += Math.max(0, c - (vote[j].get(i) || 0)); w += far[i] * 1e-3; if (w < m) { m = w; b = i; } } left.delete(b); if (seen[b] > 0) O.push(L[b]); }
  return O;
}

/** 手前の面だけを記した表（線の見えかくれと、輪郭かどうかに使う） */
function depthMap(L, box, W = 1300) {
  const k = W / (box.x1 - box.x0), HH = Math.ceil((box.y1 - box.y0) * k), z = new Float32Array(W * HH), id = new Int16Array(W * HH).fill(-1);
  for (const f of L) { let y0 = 1e9, y1 = -1e9; for (let i = 1; i < f.p[0].length; i += 2) { y0 = Math.min(y0, f.p[0][i]); y1 = Math.max(y1, f.p[0][i]); } for (let r = Math.max(0, Math.floor((y0 - box.y0) * k)); r <= Math.min(HH - 1, (y1 - box.y0) * k); r++) { const y = box.y0 + (r + 0.5) / k; for (const [a, b] of spans(f.p, 'h', y)) { let v = f.e[0] * (box.x0 + (Math.max(0, Math.ceil((a - box.x0) * k - 0.5)) + 0.5) / k) + f.e[1] * y + f.e[2]; const dx = f.e[0] / k; for (let c = Math.max(0, Math.ceil((a - box.x0) * k - 0.5)), q = r * W + c; c < Math.min(W, (b - box.x0) * k - 0.5); c++, q++, v += dx) if (v > z[q]) { z[q] = v; id[q] = f.i; } } } }
  return { W, H: HH, k, z, id, at: (x, y) => { const c = Math.floor((x - box.x0) * k), r = Math.floor((y - box.y0) * k); return c >= 0 && r >= 0 && c < W && r < HH ? r * W + c : -1; } };
}

// ---------------------------------------------------------------- 影

/** 光の向き。見えている2面のうち、広いほうに日が当たり、もう片方は影になる */
function sunOf(H, cam) {
  const W = { b: 0, r: 0, t: 0, l: 0 }; for (const w of H.walls) W[w.s] += (w.u1 - w.u0) * Math.max(0, dot(OUT[w.s], cam.v)); const [a, b] = Object.keys(W).sort((p, q) => W[q] - W[p]), A = OUT[a], B = W[b] > 0 ? OUT[b] : [-A[1], A[0]];
  const to = [A[0] * 0.86 - B[0] * 0.5, A[1] * 0.86 - B[1] * 0.5, 0.92]; return { lit: a, L: to.map((v) => -v) };
}
/** 影を落とすもの（面の外まわり）を、受ける面（点 p0・外向き n）に光の向きで写す */
function castOn(occ, p0, n, L, local) {
  const ln = dot(L, n), out = []; if (ln > -0.03) return out;
  for (const ring of occ) {
    const h = ring.map((p) => dot([p[0] - p0[0], p[1] - p0[1], p[2] - p0[2]], n) - 12), q = []; if (h.every((v) => v <= 0)) continue;
    for (let i = 0; i < ring.length; i++) { const j = (i + 1) % ring.length; if (h[i] > 0) q.push(ring[i]); if ((h[i] > 0) !== (h[j] > 0)) { const t = h[i] / (h[i] - h[j]); q.push([0, 1, 2].map((c) => ring[i][c] + (ring[j][c] - ring[i][c]) * t)); } }
    if (q.length < 3) continue; const p = q.flatMap((v) => { const t = -dot([v[0] - p0[0], v[1] - p0[1], v[2] - p0[2]], n) / ln; return local(v[0] + L[0] * t, v[1] + L[1] * t, v[2] + L[2] * t); }); const a = ringArea(p); if (Math.abs(a) < 3000) continue; if (a < 0) { const r = []; for (let i = p.length - 2; i >= 0; i -= 2) r.push(p[i], p[i + 1]); out.push(r); } else out.push(p);
  }
  return out;
}

// ---------------------------------------------------------------- 描く

/** 紙に入れる範囲（絵の mm） */
export function persBox(H, cam, m = {}) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const go = (x, y, z) => { const p = cam.pj(x, y, z); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); };
  for (const r of H.roofs) for (const p of r.rings) for (let i = 0; i < p.length; i += 2) go(p[i], p[i + 1], at(r.pl, p[i], p[i + 1])); for (const w of H.walls) for (const u of [w.u0, w.u1]) go(...SIDE[w.s].xy(u, w.d), 0);
  const b = { x0, x1, y0, y1 }, h = y1 - y0, O = (m.objs || []).map((o) => persObjBox(o, cam)), lo = (k, v) => Math.min(v, ...O.map((o) => o[k])), hi = (k, v) => Math.max(v, ...O.map((o) => o[k]));
  return { house: b, x0: lo('x0', x0 - 1500) - 700, x1: hi('x1', x1 + 1500) + 700, y0: Math.min(y0 - Math.max(1500, h * 0.24), lo('y0', 1e9) - 400), y1: hi('y1', y1 + 1000 + Math.max(0, cam.eye - 1600) * 0.12) + 300 };
}

/** 木・生垣・車・人を1つ描く（足もとは絵の上の x,y、大きさは実寸 × s） */
export function drawPersObj(h, st, o, H, cam, sun = sunOf(H, cam)) {
  const S = ELEV[st.id], f = { etree: treeE, ehedge: hedgeE, people }[o.t]; h.seed('o' + o.id);
  if (o.t === 'ecar') carAt({ h, st, S, cam, sun }, o); else if (f) f(h, st, S, { ...o, w: o.w * o.s, h: o.h * o.s, c: o.c || (o.wall ? 2 : 0) }, o.y); // 後ろに家の壁がある木は、壁がすけて黒ずまないように下地を敷く
}

/** 斜めの外観を1つ描く。opt:{ cam または az・eye, objs（onPicture ずみ）, seed, create, title, tone, at, over } */
export function drawPers(ctx, H, st, box, k, opt = {}) {
  const S = ELEV[st.id], cam = opt.cam || camera(H, opt), h = new Hand(ctx, { x0: box.x0, y0: box.y0, k, tiles: tilesFor(ctx, opt.create) }, opt.seed || 21), hb = box.house || persBox(H, cam).house, sun = sunOf(H, cam), objs = [...(opt.objs || [])].sort((p, q) => p.s - q.s);
  h.wob = st.wob * 0.8; h.pen = st.pen; if (opt.at) { h.ox -= opt.at.x; h.oy -= opt.at.y; }
  const near = { x0: hb.x0 - 300, x1: hb.x1 + 300, y0: hb.y0 - 300, y1: hb.y1 + 300 }, F = sortFaces(facesOf(H, cam), near), Z = depthMap(F, near), tone = (f) => (opt.tone && opt.tone[f.name || f.kind]) || f.tone;
  const base = hb.y1, far = Math.max(cam.eye * 0.32, Math.min(...F.filter((f) => f.t === 'wall' && f.r.bot[1] < 50).map((f) => Math.min(...f.p[0].filter((_, i) => i % 2 === 1).slice(-2))), base));
  if (!opt.over) { h.fill([[box.x0 - 99, box.y0 - 99, box.x1 + 99, box.y0 - 99, box.x1 + 99, box.y1 + 99, box.x0 - 99, box.y1 + 99]], st.paper, { rough: 0 }); if (st.grid) gridDots(h, st, box, hb, base); }
  const mid = (box.x0 + box.x1) / 2, V = { gl: far, box: { ...hb, y1: far }, faces: [{ kind: 'wall', area: 1, box: { y0: hb.y0 + (far - hb.y0) * 0.35 } }], wins: [] }; // 空・遠くの景色は、正面の絵と同じ描き方で
  S.sky(h.seed('sky'), st, box, { ...V.box, x0: mid - 100, x1: mid + 100 }, V, []); if (S.far) S.far(h, st, box, V.box, V);
  for (const o of objs) if (o.back) drawPersObj(h, st, o, H, cam, sun);
  const G = { h, st, S, cam, H, box, hb, far, sun }; SITE[st.id](G);
  const occ = [...H.roofs.map((r) => pts(r.rings[0], (x, y) => [x, y, at(r.pl, x, y)])), ...H.walls.map((w) => pts(wallRing(w), (u, y) => [...SIDE[w.s].xy(u, w.d), -y])), ...H.edges.map((e) => { const q = (u, z) => [...SIDE[e.s].xy(u, e.d), z]; return [q(e.p[0], e.p[1]), q(e.p[2], e.p[3]), q(e.p[2], e.p[3] - e.t), q(e.p[0], e.p[1] - e.t)]; })];
  const shade = (polys, clip, a = 1) => { if (polys.length) h.within(clip, () => h.ink(S.shade.col, () => h.area(polys, { rough: 11 }), S.shade.a * a, 'multiply')); };
  { const g = castOn(occ, [0, 0, 0], [0, 0, 1], sun.L, (x, y) => [x, y]); h.onto((x, y) => cam.pj(x, y, 0), 1, () => { if (g.length) h.ink(S.shade.col, () => h.area(g, { rough: 22 }), S.shade.a * 0.7, 'multiply'); }); }

  for (const f of F) {
    h.seed('f' + f.t + (f.s || '') + Math.round(f.rings3[0][0][0] / 50) + ',' + Math.round(f.rings3[0][0][1] / 50) + ',' + Math.round(f.rings3[0][0][2] / 50));
    h.fill(f.p, st.paper, { rough: 0 }); const under = baseCol(G, f, tone); if (under) h.fill(f.p, under.col, { a: under.a ?? 1, rough: 0, out: 7 }); const mid = f.p[0].reduce((a, v, i) => a + (i % 2 ? f.e[1] : f.e[0]) * v, 0) / (f.p[0].length / 2) + f.e[2], ws = Math.min(1.15, Math.sqrt(Math.max(0.1, mid)));
    if (f.t === 'wall') wall(G, f, ws, tone, (p0, n, loc) => castOn(occ, p0, n, sun.L, loc), shade);
    else if (f.t === 'roof') roof(G, f, ws, tone, occ, shade);
    else if (f.t === 'edge') { const e = f.r, y = [e.p[0], -e.p[1], e.p[2], -e.p[3], e.p[2], -e.p[3] + e.t, e.p[0], -e.p[1] + e.t], b = H.look.band; h.onto((u, z) => cam.pj(...SIDE[e.s].xy(u, e.d), -z), ws, () => { paint(h, [y], S.band[tone(b)] || S.band.dark, { o: 'h' }); if (e.s !== sun.lit) h.fill([y], S.shade.col, { a: S.shade.a * 0.35, op: 'multiply', rough: 3 }); }); }
    else if (f.t === 'soffit') { h.onto((x, y) => cam.pj(x, y, at(f.r.pl, x, y) - f.r.t), ws, () => { paint(h, f.r.rings, S.band[H.look.soffit] || S.band.white, { o: 'h' }); h.fill(f.r.rings, S.shade.col, { a: S.shade.a * 0.62, op: 'multiply', rough: 3 }); }); }
    else if (f.t === 'slab') h.onto((x, y) => cam.pj(x, y, f.r.z), ws, () => { paint(h, f.r.rings, top(st, S, f.r), { o: long(f.r) }); shade(castOn(occ, [0, 0, f.r.z], [0, 0, 1], sun.L, (x, y) => [x, y]), f.r.rings, 0.8); });
    else if (f.t === 'riser') { const [a, b] = f.rings3[0], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, r = [0, 0, l, 0, l, -f.r.z, 0, -f.r.z]; h.onto((u, z) => cam.pj(a[0] + (b[0] - a[0]) * u / l, a[1] + (b[1] - a[1]) * u / l, -z), ws, () => { paint(h, [r], f.r.deck ? S.wall.wood : S.base, { o: 'h' }); if (dot(f.n, sun.L) > -0.05) h.fill([r], S.shade.col, { a: S.shade.a * 0.5, op: 'multiply', rough: 3 }); }); }
  }
  h.seed('lines'); lines(G, F, Z);
  for (const o of objs) if (!o.back) drawPersObj(h, st, o, H, cam, sun);
  if (opt.title) title(h.seed('title'), st, opt.title, box, { box: { x1: box.x1, y0: box.y0 + 260 } });
  return h;
}

/** デッキ・ポーチの床の塗り方と、板の向き（長いほうに流す） */
const top = (st, S, b) => (b.deck && st.floor.deck) || S.step || S.base, long = (b) => { const p = b.rings[0], w = (k) => { const v = p.filter((_, i) => i % 2 === k); return Math.max(...v) - Math.min(...v); }; return b.deck && w(1) > w(0) ? 'v' : 'h'; };
/** その面のいちばん下の色（となりの面とのすき間に、紙の白が出ないように先に敷く） */
function baseCol({ st, S, H }, f, tone) {
  const s = f.t === 'wall' ? S.wall[tone(f.r.mat)] || S.wall.gray : f.t === 'roof' ? S.roof[tone(H.look.roof)] || S.roof.dark : f.t === 'edge' ? S.band[tone(H.look.band)] || S.band.dark : f.t === 'soffit' ? S.band[H.look.soffit] || S.band.white : f.t === 'riser' && f.r.deck ? S.wall.wood : top(st, S, f.r); return s && s[0] && s[0].t === 'fill' ? s[0] : null;
}
/** 壁1枚：材料 → 基礎 → 張り線 → 影 → 窓 */
function wall(G, f, ws, tone, cast, shade) {
  const { h, st, S, cam, H, sun } = G, w = f.r, ring = wallRing(w), box = { x0: w.u0, x1: w.u1, y0: Math.min(...ring.filter((_, i) => i % 2)), y1: Math.max(...ring.filter((_, i) => i % 2)) }, sd = SIDE[w.s], V = { lines: w.joints }, m = { ...w.mat, rings: [ring], box };
  h.onto((u, y) => cam.pj(...sd.xy(u, w.d), -y), ws, () => {
    face(h, st, S, m, tone(m), V);
    if (w.faces.length) h.within([ring], () => { const all = () => { for (const q of w.faces) face(h, st, S, q, tone(q), V); }; if (w.clip) h.within(w.clip.map(([a, b]) => [a, box.y0 - 9, b, box.y0 - 9, b, box.y1 + 9, a, box.y1 + 9]), all); else all(); });
    if (w.bot[1] < 50 && H.base) { const b = [w.u0, -H.base, w.u1, -H.base, w.u1, 0, w.u0, 0]; h.fill([b], st.paper, { rough: 2 }); paint(h, [b], S.base, { o: 'h' }); h.ink(st.ink, () => h.line([w.u0, -H.base, w.u1, -H.base], { w: st.pen * 0.7, over: 10 }), 0.85); }
    const names = new Map([[m.name, tone(m)], ...w.faces.map((q) => [q.name, tone(q)])]);
    for (const l of w.joints) {
      const len = Math.hypot(l.p[2] - l.p[0], l.p[3] - l.p[1]); if (l.k === 'edge') { h.ink(st.ink, () => h.line(l.p, { over: 14, w: st.pen * 0.8 })); continue; } if (l.k === 'fine') { if (len > 500) h.ink(st.ink, () => h.line(l.p, { w: st.pen * 0.45, dry: 0.2 }), 0.7); continue; }
      const c = S.joint[names.get(l.tone)] || S.joint.all; h.ink(c.col, () => h.line(l.p, { w: st.pen * (c.w || 0.6), over: 8, dry: c.dry ?? 0.12, tip: 0.6 }), c.a ?? 0.8);
    }
    const n = [...OUT[w.s], 0], p0 = [...sd.xy(w.u0, w.d), 0]; if (dot(n, sun.L) > -0.05) h.fill([ring], S.shade.col, { a: S.shade.a * 0.55, op: 'multiply', rough: 3 }); else shade(cast(p0, n, (x, y, z) => [sd.u(x, y), -z]), [ring]);
    for (const v of H.wins) if (v.wall === w.id) (v.door ? door : win)(h, st, S, v, V);
  });
}

/** 屋根1面：色 → 筋（たてはぜ・横ぶき） → ほかの屋根や2階の影 */
function roof(G, f, ws, tone, occ, shade) {
  const { h, st, S, cam, H, sun } = G, { pl, rings } = f.r, along = pl.ax === 'x', R = rings.map((p) => { const o = []; for (let i = 0; i < p.length; i += 2) o.push(...(along ? [p[i + 1], p[i]] : [p[i], p[i + 1]])); return o; }), map = (t, v) => (along ? cam.pj(v, t, at(pl, v, t)) : cam.pj(t, v, at(pl, t, v))), K = H.look.roof, o = K.pat === 'h' ? 'h' : 'v';
  h.onto(map, ws, () => {
    paint(h, R, S.roof[tone(K)] || S.roof.dark, { o }); const c = S.seam; h.ink(c.col, () => h.hatch(R, { o, pitch: o === 'v' ? 455 : 330, w: st.pen * (c.w || 0.6), brk: 0.06, base: 0, jit: 0.02, ins: 8, wob: 0.6 }), (c.a ?? 0.8) * 0.85);
    const n0 = along ? [-pl.a, 0, 1] : [0, -pl.a, 1], l = Math.hypot(...n0), n = n0.map((v) => v / l), x = f.rings3[0][0]; if (dot(n, sun.L) > -0.3) h.fill(R, S.shade.col, { a: S.shade.a * 0.42, op: 'multiply', rough: 3 }); shade(castOn(occ, x, n, sun.L, (a, b) => (along ? [b, a] : [a, b])), R, 0.8);
  });
}

// ---------------------------------------------------------------- さわった所の面

/** 見えている面を、手前から順に。{ kind, name, tone, area, rings（絵の上の輪） }。壁に重なる別の材料（木の部分など）は、その壁より前に */
export function persFaces(q) {
  if (q.faces) return q.faces; const { H, cam } = q, F = sortFaces(facesOf(H, cam), { x0: q.box.house.x0 - 300, x1: q.box.house.x1 + 300, y0: q.box.house.y0 - 300, y1: q.box.house.y1 + 300 }).reverse(), out = [], put = (m, rings) => out.push({ kind: m.kind, name: m.name, tone: m.tone, rings, area: rings.reduce((a, r) => a + Math.abs(ringArea(r)), 0) });
  for (const f of F) {
    if (f.t === 'wall') { const w = f.r, S = SIDE[w.s], to = (r) => { const o = []; for (let i = 0; i < r.length; i += 2) o.push(...cam.pj(...S.xy(Math.max(w.u0, Math.min(w.u1, r[i])), w.d), -r[i + 1]).slice(0, 2)); return o; }; for (const m of [...w.faces].reverse()) if (m.name) put(m, m.rings.map(to)); put(w.mat, f.p); } else if (f.t === 'roof') put(H.look.roof, f.p); else if (f.t === 'edge') put(H.look.band, f.p);
  }
  return (q.faces = out);
}

// ---------------------------------------------------------------- 線

/** 立体のかど・軒・棟の線を集めて、見えている所だけを引く。空と接する線は太く */
function lines(G, F, Z) {
  const { h, st, cam, H } = G, S3 = [], add = (a, b, w = 0.95) => S3.push({ a, b, w }), key = (x, y) => Math.round(x / 40) + ',' + Math.round(y / 40), C = new Map(), show = new Set(F.map((f) => f.r));
  for (const w of H.walls) { const e = (u, d) => { const [x, y] = SIDE[w.s].xy(u, w.d), k = key(x, y); if (!C.has(k)) C.set(k, { x, y, L: [] }); C.get(k).L.push({ w, d, a: zAt(w.bot, u), b: zAt(w.top, u), seen: show.has(w) }); }; e(w.u0, 0); e(w.u1, 1); }
  for (const c of C.values()) { // たての角：同じ平らな壁が続く所は引かない
    const cut = new Set([0]); for (const l of c.L) cut.add(l.a).add(l.b); const Zs = [...cut].sort((a, b) => a - b); let run = null; const end = () => { if (run && run[1] - run[0] > 60) add([c.x, c.y, run[0]], [c.x, c.y, run[1]]); run = null; };
    for (let i = 0; i + 1 < Zs.length; i++) { const m = (Zs[i] + Zs[i + 1]) / 2, on = c.L.filter((l) => l.a < m && l.b > m), flat = on.length === 2 && on[0].w.s === on[1].w.s && Math.abs(on[0].w.d - on[1].w.d) < 30 && on[0].d !== on[1].d; if (on.some((l) => l.seen) && !flat) { if (run) run[1] = Zs[i + 1]; else run = [Zs[i], Zs[i + 1]]; } else end(); } end();
  }
  for (const f of F) {
    if (f.t === 'wall') { const w = f.r, q = (l, wd) => { for (let i = 0; i + 3 < l.length; i += 2) add([...SIDE[w.s].xy(l[i], w.d), l[i + 1]], [...SIDE[w.s].xy(l[i + 2], w.d), l[i + 3]], wd); }; q(w.bot, w.bot[1] < 50 ? 1.1 : 0.9); q(w.top, 0.75); }
    else if (f.t === 'edge') { const r = f.rings3[0]; for (let i = 0; i < 4; i++) add(r[i], r[(i + 1) % 4], i % 2 ? 0.8 : 0.95); } else if (f.t === 'slab' || f.t === 'riser') for (const r of f.rings3) r.forEach((p, i) => add(p, r[(i + 1) % r.length], 0.8));
    else if (f.t === 'roof') for (const r of f.rings3) r.forEach((p, i) => add(p, r[(i + 1) % r.length], 0.9));
  }
  for (const l of H.lines) add(l.p.slice(0, 3), l.p.slice(3), 1);
  // 同じ所の線は1本に
  const D = [], near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 34; for (const l of S3) { l.p = cam.pj(...l.a); l.q = cam.pj(...l.b); if (Math.hypot(l.p[0] - l.q[0], l.p[1] - l.q[1]) < 50) continue; const o = D.find((o) => (near(o.p, l.p) && near(o.q, l.q)) || (near(o.p, l.q) && near(o.q, l.p))); if (o) o.w = Math.max(o.w, l.w); else D.push(l); }
  const thin = [], bold = [];
  for (const l of D) {
    const [x0, y0, s0] = l.p, [x1, y1, s1] = l.q, len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(3, Math.ceil(len / 28)), nx = -(y1 - y0) / len, ny = (x1 - x0) / len; let run = null; const put = (e) => { if (run && (e - run.i) * len / n > 60) { const t0 = run.i / n, t1 = e / n, o = { p: [x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0, x0 + (x1 - x0) * t1, y0 + (y1 - y0) * t1], w: l.w * Math.min(1.12, Math.sqrt((s0 + s1) / 2)), over: t0 < 0.01 && t1 > 0.99 ? 1 : 0.3 }; (run.out > (e - run.i) * 0.55 ? bold : thin).push(o); } run = null; };
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, s = s0 + (s1 - s0) * t; let ok = false, out = false; for (const [a, b] of [[0, 0], [14, 0], [-14, 0], [0, 14], [0, -14]]) { const q = Z.at(x + a, y + b); if (q < 0 || Z.z[q] <= s * 1.0065) { ok = true; break; } } for (const e of [48, -48]) { const q = Z.at(x + nx * e, y + ny * e); if (q < 0 || Z.id[q] < 0) out = true; } if (ok) { if (!run) run = { i, out: 0 }; if (out) run.out++; } else put(i); } put(n);
  }
  for (const l of thin) h.ink(st.ink, () => h.line(l.p, { over: 26 * l.over, w: st.pen * l.w }));
  for (const l of bold) h.ink(st.ink, () => h.line(l.p, { over: 48 * l.over, w: st.pen * l.w * 1.3 }));
}
