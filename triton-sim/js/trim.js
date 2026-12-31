// trim.js — 外まわりの小物（モール・ミラー・取っ手・ステップ・ルーフレール）と荷台の内側、室内
import * as THREE from '../vendor/three.module.min.js';
import { curve, lerp, clamp, smooth, poly, ray, both, any, not, uv, grow, smoothPoly, outline, band, edges, loft, skin, range, cut, merge, mirror, pair, at, rbox, box, sweep, tube, extrude, lathe, v3, geo, shade } from './mesh.js';
import { cupFloor, dipY, shell, flareSoft, FOS, ROS, arch, railY, railIn, bodyZ, roofY, hoodRear, hoodY, HANDLES, tailX } from './body.js';

const up = P => P.map(([x, y]) => [x, y + dipY(x)]); // 横の図の点 → 作るときの高さ（組み立てで前下がりに傾ける分）
// フェンダーモールの外形・段の線（外観図から）
const FOUT = up([[2.003, .54], [2.05, .609], [2.072, .655], [2.057, .819], [2.04, .903], [2.026, .934], [1.982, .991], [1.955, 1.007], [1.915, 1.019], [1.762, 1.043], [1.57, 1.055], [1.348, 1.055], [1.293, 1.054], [1.209, 1.04], [1.177, 1.025], [1.15, 1.001], [1.126, .966], [1.07, .787], [1.047, .655], [1.114, .54], [1.3, .3], [1.9, .3]]);
const FMID = up([[1.985, .56], [2.023, .642], [2.019, .699], [1.971, .864], [1.951, .903], [1.926, .93], [1.873, .954], [1.795, .967], [1.518, .984], [1.317, .977], [1.247, .958], [1.21, .928], [1.18, .883], [1.156, .832], [1.104, .687], [1.101, .646], [1.135, .56], [1.3, .3], [1.9, .3]]);
const ROUT = [[-1.09, .59], [-1.049, .686], [-1.05, .727], [-1.101, .985], [-1.122, 1.045], [-1.16, 1.092], [-1.215, 1.12], [-1.32, 1.134], [-1.619, 1.136], [-1.882, 1.13], [-1.936, 1.115], [-1.976, 1.085], [-1.993, 1.062], [-2.021, .994], [-2.062, .847], [-2.077, .757], [-2.075, .723], [-2.068, .709], [-1.99, .61], [-1.8, .3], [-1.3, .3]];
const ROUTL = [[-1.09, .59], [-1.049, .686], [-1.05, .727], [-1.096, .965], [-1.113, 1.018], [-1.134, 1.05], [-1.158, 1.068], [-1.18, 1.0745], [-1.2, 1.066], [-1.225, 1.0555], [-1.5, 1.0685], [-1.522, 1.08], [-1.531, 1.1], [-1.538, 1.125], [-1.56, 1.134], [-1.619, 1.136], [-1.882, 1.13], [-1.936, 1.115], [-1.976, 1.085], [-1.993, 1.062], [-2.021, .994], [-2.062, .847], [-2.077, .757], [-2.075, .723], [-2.068, .709], [-1.99, .61], [-1.8, .3], [-1.3, .3]]; // 左は給油口を避ける
const RMID = [[-1.105, .6], [-1.081, .679], [-1.08, .705], [-1.105, .834], [-1.137, .935], [-1.183, .999], [-1.202, 1.011], [-1.299, 1.031], [-1.509, 1.046], [-1.815, 1.042], [-1.857, 1.032], [-1.892, 1.012], [-1.922, .984], [-1.957, .929], [-2.014, .761], [-2.019, .742], [-2.016, .716], [-1.975, .62], [-1.8, .3], [-1.3, .3]];

// 中心から角度ごとに外端・段・開口の3本の線を求め、それに沿って断面を回す
const soft = P => outline(P.map((p, i) => i && i < P.length - 3 ? p : [p[0], p[1], .004]), 5); // 図面の点の間をなめらかにつなぐ（下の端だけ角）
function moulding(outP, midP, inP, cx, flip) {
  const cy = .6, A = cx > 0 ? range(-.095, Math.PI + .09, .031) : range(0, Math.PI - .045, .031), blur = f => A.map((_, i) => (f[Math.max(0, i - 1)] + 2 * f[i] + f[Math.min(A.length - 1, i + 1)]) / 4);
  const [ro, rm, ri] = [soft(outP), soft(midP), inP].map(P => blur(A.map(a => ray(P, cx, cy, a))));
  // 断面: [外端=0→段=1→開口=2 の位置, 厚み]。上向きの広い斜面 → 細い溝 → 内側の帯 → 奥への折り返し
  const V = [[0, -.012], [.012, .003], [.045, .0088], [.1, .0115], [.38, .0185], [.68, .0258], [.9, .0312], [.965, .0322], [1, .0312], [1.022, .0265], [1.045, .0222], [1.09, .0212], [1.17, .0232], [1.29, .0274], [1.35, .0284], [1.42, .0282], [1.88, .0268], [1.97, .0252], [2.03, .0205], [2.065, .0125], [2.08, .002], [2.09, -.055]];
  return shade(cut(skin(A.map((_, i) => i), range(0, V.length - 1, 1), (i, j) => { const [t, h] = V[j], r = t < 1 ? lerp(ro[i], rm[i], t) : lerp(rm[i], ri[i], t - 1), a = A[i], e = Math.min(1, Math.min(i, A.length - 1 - i) / 2.2); const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; return shell(x, y, lerp(-.012, h, e) + flareSoft(x, y), undefined, false); }, flip), null, { rim: false }), (x, y) => 1 - .94 * smooth(.0015, .0065, arch(x, y)));
}
// ---- 用品の張り出したモール（実車写真から）。平らな外つば → 影になる溝 → 上向きの斜面 → 張り出した帯 ----
const WOUT = [[-1.09, .59], [-1.049, .686], [-1.05, .727], [-1.101, .985], [-1.114, 1.045], [-1.132, 1.083], [-1.165, 1.104], [-1.23, 1.116], [-1.32, 1.122], [-1.6, 1.125], [-1.725, 1.127], [-1.83, 1.122], [-1.888, 1.105], [-1.926, 1.083], [-1.955, 1.052], [-1.988, .997], [-2.027, .919], [-2.055, .824], [-2.073, .75], [-2.075, .724], [-2.041, .667], [-1.99, .61], [-1.8, .3], [-1.3, .3]];
const WV = [[0, -.012], [.004, .0045], [.015, .0078], [.045, .0092], [.2, .0098], [.4, .0106], [.65, .0114], [.93, .0124], [.975, .0124], [1, .0112], [1.008, .0085], [1.014, .003], [1.03, -.0005], [1.07, -.002], [1.12, 0], [1.16, .006], [1.25, .0245], [1.302, .0362], [1.312, .0378], [1.322, .0386], [1.336, .0391], [1.6, .0462], [1.9, .0535], [1.965, .0545], [2, .053], [2.02, .048], [2.035, .038], [2.05, .02], [2.06, 0], [2.07, -.055]];
function wideArch(outP, midP, inP, cx, holes, { notch, split } = {}) {
  const cy = .6, A = cx > 0 ? range(-.095, Math.PI + .09, .031) : range(0, Math.PI - .045, .031), n = A.length - 1, blur = f => A.map((_, i) => (f[Math.max(0, i - 1)] + 2 * f[i] + f[Math.min(n, i + 1)]) / 4);
  const R = [soft(outP), soft(midP), inP].map(P => blur(A.map(a => ray(P, cx, cy, a)))), look = a => { const f = clamp((a - A[0]) / (A[n] - A[0])) * n, i = Math.min(n - 1, f | 0); return R.map(r => lerp(r[i], r[i + 1], f - i)); };
  const T = (x, y) => { let a = Math.atan2(y - cy, x - cx); if (a < -1.6) a += Math.PI * 2; const r = Math.hypot(x - cx, y - cy), [o, m, q] = look(a); return r > m ? (o - r) / (o - m) : 1 + (m - r) / (m - q); };
  const H = t => { let i = 0; while (i < WV.length - 2 && WV[i + 1][0] < t) i++; const a = WV[i], b = WV[i + 1]; return lerp(a[1], b[1], clamp((t - a[0]) / (b[0] - a[0]))); }, on = (x, y, h) => shell(x, y, h + flareSoft(x, y), undefined, false);
  const Q0 = holes.map(([a, b, c, d]) => b && poly(smoothPoly([[lerp(b[0], a[0], 1.8), lerp(b[1], a[1], 1.8)], [...b, .004], [...c, .004], [lerp(c[0], d[0], 1.8), lerp(c[1], d[1], 1.8)]], 4))), Q = Q0.filter(q => q), cutN = notch ? poly(smoothPoly(notch, 5)) : null;
  const S = skin(A.map((_, i) => i), WV.map((_, j) => j), (i, j) => { const [t, h] = WV[j], r = t < 1 ? lerp(R[0][i], R[1][i], t) : lerp(R[1][i], R[2][i], t - 1), e = Math.min(1, Math.min(i, n - i) / 1.4); return on(cx + Math.cos(A[i]) * r, cy + Math.sin(A[i]) * r, lerp(-.012, h, e)); });
  const free = (x, y) => { let d = cutN ? -cutN(x, y) : 1; for (const q of Q) d = Math.min(d, -q(x, y)); return d; };
  const G = [shade(cut(S, free, { depth: .013, r: .0016, join: (x, y) => Q.some(q => Math.abs(q(x, y)) < .003) }), (x, y) => { const t = T(x, y); return (1 - .94 * smooth(.0015, .0065, arch(x, y))) * (1 - .74 * smooth(.985, 1.02, t) * smooth(1.2, 1.08, t)) * (1 + .5 * smooth(1.14, 1.2, t) * smooth(1.335, 1.31, t) - .16 * smooth(1.31, 1.335, t)); })], B = [];
  // ねじ穴のくぼみ（外の縁まで抜ける）とねじ
  const bolt = (e, h) => { const p = on(e[0], e[1], h); B.push(at(new THREE.CylinderGeometry(.0072, .0084, .0065, 6).rotateX(Math.PI / 2), p[0], p[1], p[2] + .0035), at(new THREE.CylinderGeometry(.0112, .0118, .0024, 18).rotateX(Math.PI / 2), p[0], p[1], p[2] + .001)); };
  holes.forEach((h, k) => { if (h.length < 2) return bolt(h[0], H(T(...h[0]))); const [a, b, c, d, e] = h, P = [a, b, c, d], q = Q0[k], xs = P.map(p => p[0]), ys = P.map(p => p[1]), f = cutN; G.push(shade(cut(skin(range(Math.min(...xs) - .012, Math.max(...xs) + .012, .0042), range(Math.min(...ys) - .012, Math.max(...ys) + .012, .0042), (x, y) => on(x, y, H(clamp(T(x, y), .03, .97)) - .0004 - .0082 * smooth(0, .0085, q(x, y)) - .012 * smooth(.012, -.012, T(x, y)))), both((x, y) => q(x, y) + .0024, (x, y) => T(x, y) + .004, f ? (x, y) => -f(x, y) : () => 1), { rim: false }), (x, y) => 1 - .62 * smooth(.004, .012, q(x, y))));
    bolt(e, .0022); });
  // 前は2つに分かれる（継ぎ目の線）
  if (split) { const L = []; for (let i = 0; i < split.length - 1; i++) for (let j = 0; j < 14; j++) L.push([lerp(split[i][0], split[i + 1][0], j / 14), lerp(split[i][1], split[i + 1][1], j / 14), .0042]); L.push([...split.at(-1), .0042]); const [r, l] = edges(L); B.push(shade(band(r, l, (x, y, o) => on(x, y, H(clamp(T(x, y), .02, 1.96)) + o), .0005, .004), () => .02)); }
  return [merge(G), merge(B)];
}
export function mouldings(wide) {
  if (!wide) return { body: merge([pair(moulding(FOUT, FMID, FOS, 1.57)), moulding(ROUT, RMID, ROS, -1.55), mirror(moulding(ROUTL, RMID, ROS, -1.55))]), bolts: null };
  // [外の角, 内の角, 内の角, 外の角, ねじ]
  const F = [[[2.056, .903], [1.995, .873], [1.998, .836], [2.065, .829], [2.035, .861]], [[2.084, .722], [2.027, .698], [2.034, .661], [2.093, .653], [2.066, .686]], [[1.94, 1.016], [1.9, .987], [1.858, .991], [1.877, 1.03], [1.904, 1.008]], [[1.605, 1.053], [1.562, 1.016], [1.512, 1.016], [1.523, 1.056], [1.562, 1.039]], [[1.257, 1.056], [1.206, 1.012], [1.162, 1.005], [1.2, 1.047], [1.22, 1.036]], [[1.112, .904], [1.166, .885], [1.158, .847], [1.098, .848], [1.124, .874]], [[1.052, .723], [1.102, .699], [1.108, .66], [1.044, .653], [1.075, .686]]];
  const RR = [[[-1.108, 1.036], [-1.156, 1.03], [-1.17, 1.062], [-1.154, 1.096], [-1.137, 1.062]], [[-1.487, 1.116], [-1.497, 1.083], [-1.532, 1.086], [-1.551, 1.12], [-1.516, 1.101]], [[-1.811, 1.119], [-1.804, 1.079], [-1.844, 1.069], [-1.881, 1.113], [-1.836, 1.097]], [[-1.991, .981], [-1.954, .957], [-1.972, .916], [-2.019, .922], [-1.99, .944]], [[-2.055, .807], [-2.014, .787], [-2.025, .75], [-2.072, .745], [-2.047, .773]]];
  const NOTCH = [[-1.158, 1.2], [-1.163, 1.07, .006], [-1.176, 1.0465, .012], [-1.42, 1.0495, .02], [-1.45, 1.0605, .015], [-1.466, 1.0735, .01], [-1.505, 1.0815, .01], [-1.549, 1.13], [-1.6, 1.2]];
  const f = wideArch(FOUT, FMID, FOS, 1.57, up2(F), { split: up([[1.962, 1.012], [1.922, .983], [1.88, .951], [1.912, .937], [1.928, .909], [1.906, .872]]) }), r = wideArch(WOUT, RMID, ROS, -1.55, RR), l = wideArch(WOUT, RMID, ROS, -1.55, [[[-1.137, 1.063]], ...RR.slice(1)], { notch: NOTCH });
  return { body: merge([pair(f[0]), r[0], mirror(l[0])]), bolts: merge([pair(f[1]), r[1], mirror(l[1])]) };
}
const up2 = L => L.map(up);

export function buildTrim() {
  const G = {}, add = (k, ...g) => (G[k] ||= []).push(...g);
  // ---- ホイールハウス（たてのすじ入りの樹脂） ----
  const arcF = up([[1.111, .45], [1.122, .539], [1.173, .687], [1.226, .811], [1.297, .876], [1.396, .9], [1.573, .901], [1.757, .891], [1.866, .859], [1.932, .78], [1.989, .611], [2.015, .47]]), arcR = [[-1.076, .48], [-1.099, .643], [-1.136, .781], [-1.206, .891], [-1.321, .941], [-1.452, .953], [-1.747, .952], [-1.87, .899], [-1.908, .846], [-1.979, .613], [-2.008, .46]];
  for (const [A0, flip] of [[arcF, true], [arcR, false]]) {
    const cx = flip ? 1.565 : -1.565, za = .914, zb = flip ? .52 : .6, n = 15, vs = [0]; for (let i = 0; i < n; i++) vs.push((i + .3) / n, (i + .5) / n, (i + .8) / n, (i + 1) / n);
    add('house', cut(skin(A0.map((_, i) => i), vs, (i, v) => { const [x, y] = A0[i], q = (vs.indexOf(v) - 1) % 4, k = v < .06 || v > .94 ? 0 : q === 1 || q === 2 ? .0075 : 0, dx = x - cx, dy = y - .4, l = Math.hypot(dx, dy) || 1; const X = cx + dx * lerp(1.03, .985, v), Y = .4 + dy * lerp(1.035, 1, v); return [X + dx / l * k, Y + dy / l * k, lerp(Math.min(za, bodyZ(cx + dx * 1.03, .4 + dy * 1.035) - .02), zb, v)]; }, flip), null, { rim: false }));
    add('house', at(extrude(A0.map(([x, y]) => [cx + (x - cx) * 1.06, .4 + (y - .4) * 1.09]), .01, {}), 0, 0, zb - .006));
  }
  // ---- 取っ手（くぼみをまたぐ棒） ----
  for (const [hx, hy] of HANDLES) {
    add('handleBase', cut(skin(range(hx + .06, hx - .06, .008), range(hy - .05, hy + .045, .006), (x, y) => cupFloor(x, y, .0025), true), poly(outline([[-.046, -.041, .008], [.046, -.041, .008], [.058, -.004, .01], [.05, .0365, .008], [-.05, .0365, .008], [-.058, -.004, .01]]).map(p => [p[0] + hx, p[1] + hy])), { depth: .003, r: .001 })); // くぼみの奥の黒い板
    const P = range(-1, 1, .085).map(t => { const x = hx + t * .1295, e = 1 - Math.abs(t) ** 4.5; return v3(x, hy + .0025, bodyZ(x, hy) - .003 + .04 * e); });
    add('handle', sweep(P, (i, t) => { const u = Math.abs(t * 2 - 1), k = 1 - .12 * u ** 4; return [[-.0075, -.0125 * k], [.001, -.017 * k], [.0085, -.0135 * k], [.012, -.003 * k], [.011, .0105 * k], [.004, .0165 * k], [-.0075, .013 * k]]; }, { up: v3(0, 1, 0) }));
    for (const [P, d] of [[[[.1335, -.021, .012], [.1335, .024, .012], [.092, .027, .006], [.079, .017, .004], [.079, -.013, .004], [.092, -.024, .006]], .011], [[[-.1335, -.0235, .012], [-.1335, .0275, .012], [-.082, .0305, .006], [-.067, .018, .004], [-.067, -.0135, .004], [-.082, -.0265, .006]], .013]]) { // 両端の台座
      const g = extrude(outline(P), .024, { bevel: .003, seg: 2 }), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = hx + p.getX(i), y = hy + p.getY(i); p.setXYZ(i, x, y, bodyZ(x, y) - .024 + d + p.getZ(i)); } g.computeVertexNormals(); add('handleBase', g); }
  }
  // ---- ドアミラー（図面の正面・上面・側面から） ----
  { const xf = curve([[.838, .786], [.848, .822], [.865, .8475], [.89, .857], [.92, .847], [.95, .823], [.98, .791], [1.02, .743], [1.05, .704], [1.07, .668], [1.082, .634], [1.0852, .62], [1.0872, .607], [1.088, .597]]), xr = z => .706 - Math.max(0, z - .885) * .575 + .045 * smooth(.885, .838, z);
    const yt = curve([[.838, 1.372], [.844, 1.402], [.856, 1.427], [.878, 1.4435], [.91, 1.449], [.98, 1.4445], [1.03, 1.4365], [1.06, 1.423], [1.074, 1.407], [1.082, 1.388], [1.0852, 1.375], [1.0872, 1.362], [1.088, 1.352]]), yb = curve([[.838, 1.337], [.846, 1.322], [.86, 1.3185], [.884, 1.3165], [.898, 1.307], [.912, 1.303], [1.05, 1.303], [1.068, 1.306], [1.082, 1.322], [1.0852, 1.331], [1.0872, 1.342], [1.088, 1.35]]);
    const zs = [.838, .8405, .845, .852, .862, .874, .883, .8865, .89, .894, .9, .912, .935, .96, .985, 1.01, 1.033, 1.052, 1.066, 1.075, 1.08, 1.0828, 1.0852, 1.0872, 1.088], face = z => xf(z) + .0032 * smooth(.884, .8945, z) * smooth(1.08, 1.045, z);
    const yc = (z, t) => z < .9 ? t - .035 : Math.min(t - .005, 1.4135 + (z - .9) * .02); // 上の面取りの下の線はほぼ水平
    add('mirror', loft(zs.map(z => { const a = face(z), b = xr(z), t = yt(z), d = yb(z), w = a - b, h = t - d, k = Math.min(1, h / .14); return smoothPoly([[b, d + .002, .007 * k], [a - .0045 * k, d, .0055 * k], [a + .0026 * k, d + h * .42, .07 * k], [a - .0012 * k, yc(z, t), Math.min(.0085, (t - yc(z, t)) * .4)], [a - w * .34, t - .001, w * .3], [b + .002, t - .003, .01 * k]], 4).map(([x, y]) => [x, y, z]); })));
    // 鏡
    const gl = extrude(outline([[.893, 1.321, .02], [1.053, 1.323, .016], [1.043, 1.415, .022], [.893, 1.429, .03]]), .004, { bevel: .0012, seg: 1 }), q = gl.attributes.position; for (let i = 0; i < q.count; i++) { const z = q.getX(i), y = q.getY(i), t = q.getZ(i); q.setXYZ(i, xr(z) - t * .87 + .001, y, z - t * .5); } gl.computeVertexNormals(); { const a = gl.attributes.position.array; for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) { const t = a[i + k]; a[i + k] = a[i + 3 + k]; a[i + 3 + k] = t; } gl.computeVertexNormals(); } add('mirrorGlass', gl);
    // 方向指示の細い帯
    const way = [...range(.996, 1.0735, .0097).map(z => [face(z) + .002, z]), [.6385, 1.0828], [.629, 1.0857], [.618, 1.0885]], far = [0]; for (let i = 1; i < way.length; i++) far.push(far[i - 1] + Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1])); // 外の端で横へ回りこむ
    const wx = curve(far.map((l, i) => [l, way[i][0]])), wz = curve(far.map((l, i) => [l, way[i][1]])), S = (u, y, o) => { const dx = wx(u + .001) - wx(u - .001), dz = wz(u + .001) - wz(u - .001), l = Math.hypot(dx, dz) || 1; return [wx(u) + o * dz / l, y, wz(u) - o * dx / l]; }, U = range(.0011, far.at(-1) - .0011, .0062).reverse();
    add('handleBase', band(U.map(u => [u, 1.3395 + u * .075]), U.map(u => [u, 1.361 + u * .075]), S, .0009, .004)); // 灯火のまわりの黒い縁
    add('mirrorTurn', band(U.map(u => [u, 1.342 + u * .075]), U.map(u => [u, 1.3585 + u * .075]), S, .0016, .004));
    // 台座と腕（ざらっとした黒）
    const arm = [[.785, .7, .872, 1.25, 1.318], [.812, .712, .892, 1.2495, 1.3185], [.832, .724, .8985, 1.2505, 1.3185], [.843, .731, .895, 1.2512, 1.3172], [.85, .735, .89, 1.252, 1.313], [.858, .738, .882, 1.253, 1.309], ...[[.87, 1.254], [.89, 1.2555], [.912, 1.257], [.935, 1.2585], [.96, 1.26], [.99, 1.2625], [1.02, 1.2655], [1.045, 1.271], [1.06, 1.278], [1.07, 1.287], [1.0765, 1.297]].map(([z, y]) => [z, Math.min(.742, xr(z) + .005), xf(z) - .0015 + .0022 * smooth(.88, .9, z), y, yb(z) + .006])];
    add('mirrorBase', loft(arm.map(([z, a, b, c, d]) => smoothPoly([[a, c + .004, .012], [b - .004, c, .02], [b, d - .002, .009], [a + .003, d, .007]], 4).map(([x, y]) => [x, y, z])))); }
  // ---- サイドステップ（側面図の線と公式写真から。踏み面は外へ向けて下がる） ----
  { const yT = x => .4395 - (x - .55) * .0148, yL = x => .395 - (x - .55) * .0141, yA = x => .3805 - (x - .55) * .0142, yB = x => .3535 - (x - .55) * .0129;
    const e1 = x => clamp((x - .845) / .21), e2 = x => clamp((-.845 - x) / .19), zo = x => .932 - .036 * e1(x) ** 1.6 - .028 * e2(x) ** 1.6; // 前後の端は内へすぼまる
    const nose = x => x > .845 ? lerp(yL(.845), .395, e1(x)) : x < -.845 ? lerp(yL(-.845), .421, e2(x)) : yL(x), low = x => x > .845 ? lerp(yA(.845), .3885, e1(x)) : x < -.845 ? lerp(yA(-.845), .4145, e2(x)) : yA(x);
    const xs = [1.069, 1.065, 1.05, 1.0, .95, .9, .845, .5, 0, -.5, -.845, -.9, -.95, -1.0, -1.035, -1.047, -1.051];
    add('step', loft(xs.map((x, i) => { const q = i === 0 || i === xs.length - 1 ? .004 : 0, k = x > .95 ? .2 : x < -.95 ? -.12 : 0; return smoothPoly([[.8, yT(x) - q, .004], [zo(x) - .013 - q, nose(x) - q, .005], [zo(x) - q, low(x), .004], [zo(x) - .005 - q, yB(x) + q, .005], [.81, yB(x) + .008 + q, .004]], 4).map(([z, y]) => [x + (y - .39) * k, y, z]); })));
    // すべり止め: 外の縁からの距離 w の列に、短い溝を互い違いに並べる
    const W = (x, w, o = 0) => { const z0 = zo(x) - .013, y0 = nose(x), dz = .8 - z0, dy = yT(x) - y0, l = Math.hypot(dz, dy); return [x, y0 + dy / l * w - dz / l * o, z0 + dz / l * w + dy / l * o]; };
    const slots = { p: [], n: [], i: [] }, slot = (a, b, c, d, o = .0007) => { const k = slots.p.length / 3; for (const [x, w] of [a, b, c, d]) { const q = W(x, w, o), u = W(x, w, o + 1); slots.p.push(...q); slots.n.push(u[0] - q[0], u[1] - q[1], u[2] - q[2]); } slots.i.push(k, k + 1, k + 2, k, k + 2, k + 3); };
    for (let r = 0; r < 6; r++) for (let x = .83 + r * .0085 - (r & 1) * .0315; x > -.82 - r * .009; x -= .063) { const w = .0125 + r * .0168; slot([x + .0125, w], [x - .0125, w], [x - .0125, w + .0062], [x + .0125, w + .0062]); }
    slot([.849, 0], [.845, 0], [.925, .117], [.929, .117]); slot([-.838, 0], [-.842, 0], [-.945, .117], [-.941, .117]);
    add('stepSlot', geo(slots.p, slots.n, slots.i));
    // 縁の飾り。下半分は3か所でへこむ
    const A = skin([...range(-.86, .86, .0573)], [0, .0135, .027], (x, h) => { const t = h / .027; return [x, lerp(yB(x), yA(x), t), zo(x) - .005 * (1 - t)]; }), rec = (x0, x1) => uv(not(poly(smoothPoly([[x0 - .012, -.01, 0], [x1 + .012, -.01, 0], [x1, .0148, .002], [x0, .0148, .002]], 2))));
    add('stepAccent', cut(A, both(uv(poly([[-.852, .0015], [.845, .0015], [.822, .0262], [-.83, .0262]])), rec(.345, .748), rec(-.279, .154), rec(-.9, -.467)), { lift: .0016, depth: .004, r: .0011 }));
    for (const x of [.8, .1, -.7]) add('under', at(rbox(.07, .03, .32, .008, 1), x, .378, .66)); }
  // ---- ルーフレール ----
  { const roof = x => curve([[-1.02, 1.742], [-.9, 1.752], [-.4, 1.764], [0, 1.76], [.25, 1.742], [.35, 1.722], [.46, 1.688]])(x);
    const top = [[.462, 1.694], [.4, 1.733], [.33, 1.77], [.25, 1.792], [.1, 1.804], [-.033, 1.811], [-.412, 1.8165], [-.86, 1.814], [-.96, 1.808], [-.995, 1.795], [-1.008, 1.752]], bot = range(-1.0, .46, .08).map(x => [x, roof(x) - .006]);
    const slot = [...range(.2, -.84, .08).map(x => [x, curve([[-.84, 1.785], [-.4, 1.791], [0, 1.788], [.2, 1.777]])(x)]), ...range(-.84, .2, .08).map(x => [x, roof(x) + .008])];
    const g = extrude([...top, ...bot], .04, { bevel: .006, holes: [slot] }), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, p.getZ(i) + .556 - (y - 1.78) * .22 - .012 * smooth(-.3, -1, x) + .014 * smooth(0, .45, x)); } g.computeVertexNormals(); add('rails', g); }
  // ---- 泥よけ ----
  const flap = (path, z0, z1, r0, r1) => { const L = [0]; for (let i = 1; i < path.length; i++) L.push(L[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1])); const X = curve(L.map((l, i) => [l, path[i][0]])), Y = curve(L.map((l, i) => [l, path[i][1]])), e = L.at(-1), P = poly(smoothPoly([[0, z0], [e, z0 + .02, r0], [e, z1 - .012, r1], [e * .55, z1], [0, z1]])); for (const f of [false, true]) add('flap', cut(skin(range(0, e, .03), range(z0, z1, .03), (l, z) => [X(l) + (f ? -.006 : 0), Y(l), z], f), (x, y, z, u, v) => Math.min(P(u, v), x < 0 && y > .47 ? bodyZ(x, y) - .024 - z : 1), { depth: .003, r: .0015, step: .03, tol: .001 })); };
  flap([[1.222, .775], [1.182, .69], [1.15, .58], [1.13, .45], [1.116, .34], [1.108, .262]], .66, .95, .05, .075); flap([[-1.99, .64], [-2.012, .53], [-2.024, .44], [-2.03, .38], [-2.033, .322]], .655, .905, .03, .05);
  add('flap', cut(skin(range(0, 1, .1), range(0, 1, .25), (t, v) => { const x = curve([[0, -1.17], [.4, -1.123], [.75, -1.1], [1, -1.09]])(t), y = lerp(.82, .43, t); return [x - .012 * (1 - v), y, lerp(.72, Math.min(.925, bodyZ(x, y) - .02), v)]; }), null, { rim: false })); // 後輪の前側の内張り
  for (const [x, y] of [[1.196, .72], [1.153, .59], [1.133, .47], [-1.108, .72], [-1.096, .58]]) add('flap', at(new THREE.CylinderGeometry(.0085, .0095, .006, 12), x + .003 * Math.sign(x), y, x > 0 ? .925 : .9, 0, 0, -Math.PI / 2 + .25));
  // ---- カウル（ボンネットとガラスの間の黒い樹脂） ----
  const xg = curve([[0, 1.212], [.25, 1.206], [.45, 1.19], [.57, 1.176], [.68, 1.16], [.722, 1.158]]), cy = (z, v) => { const a = xg(z), b = hoodRear(z) + .02; return lerp(a, b, v); };
  add('cowl', cut(skin(range(0, .722, .0451), [0, .06, .14, .3, .5, .7, .85, 1, 1.2], (z, v) => { if (v > 1) return [cy(z, 1) + .003, hoodY(cy(z, 1) + .003, z) - .003, z]; const x = cy(z, v), yg = roofY(xg(z), z) + .0045, yh = hoodY(hoodRear(z), z) - .032; return [x, v < .1 ? yg - v * .02 : lerp(yg - .002, Math.min(yh, yg - .004), smooth(.1, .75, v)) - .006 * smooth(.1, .3, v), z]; }), null, { rim: false }));
  for (let i = 0; i < 13; i++) { const z = .03 + i * .045, x = cy(z, .5), y = roofY(xg(z), z) - .004; add('cowl', at(box(.04, .003, .006), x, y - .006, z, 0, -.18 * z, -.1)); } // 空気取り入れ口の桟
  // ---- ワイパー（運転席は右） ----
  const on = (x, z, h) => v3(x, roofY(x, z) + h, z), wipe = (P, h) => new THREE.CatmullRomCurve3(P.map(([x, z, d = h]) => on(x, z, d))).getPoints(14), nrm = v3(.62, .78, 0);
  const blade = P => sweep(wipe(P, .012), (i, t) => { const e = 1 - .45 * Math.abs(t * 2 - 1) ** 3; return [[-.0045, -.011], [-.0085, -.002], [-.006, .0055 * e], [0, .0085 * e], [.006, .0055 * e], [.0085, -.002], [.0045, -.011]]; }, { up: nrm }), armS = P => sweep(wipe(P, .024), (i, t) => { const w = lerp(.0105, .006, t); return [[-w, -.004], [-w * .7, .004], [w * .7, .004], [w, -.004]]; }, { up: nrm });
  G.solo = [blade([[1.157, .425], [1.168, .12], [1.177, -.19]]), blade([[1.172, -.215], [1.128, -.46], [1.073, -.708]]), armS([[1.202, .655, .008], [1.2, .5, .012], [1.193, .3, .02], [1.171, .13, .024]]), armS([[1.258, .125, .004], [1.243, .02, .012], [1.212, -.19, .02], [1.13, -.455, .024]])];
  for (const [x, z, a] of [[1.169, .125, 0], [1.129, -.455, .2]]) G.solo.push(at(rbox(.024, .016, .066, .005, 2), ...on(x, z, .021).toArray(), 0, a, -.66)); for (const [x, z] of [[1.202, .665], [1.258, .135]]) G.solo.push(at(rbox(.034, .022, .055, .009, 2), ...on(x, z, .006).toArray(), 0, 0, -.4));
  // ---- アンテナ ----
  G.solo.push(at(rbox(.058, .026, .032, .012, 3), .345, 1.777, 0, 0, 0, -.12), tube([[.352, 1.787, 0], [.24, 1.897, 0]], .0034, { straight: true, k: 8 }), tube([[.352, 1.787, 0], [.33, 1.8085, 0]], .0058, { straight: true, k: 8 }));
  for (const k of Object.keys(G)) G[k] = k === 'solo' ? merge(G[k]) : pair(merge(G[k]));
  return G;
}
// ================= 荷台の内側 =================
const WELL_P = outline([[-1.115, .8, 0], [-1.15, .93], [-1.185, .985], [-1.25, 1.022], [-1.35, 1.035], [-1.78, 1.035], [-1.88, 1.022], [-1.945, .985], [-1.98, .93], [-2.015, .8, 0]], 3), wellTop = curve([...WELL_P].sort((a, b) => a[0] - b[0])), wellIn = poly(WELL_P);
export const BED = { x0: -1.2, x1: -2.655, z: .7625, zw: .5625, y: .828, rail: 1.345 };
export function buildBed() {
  const G = { body: [], liner: [] }, rib = (t, p) => smooth(-.3, .3, Math.cos(t * Math.PI * 2 / p));
  for (const [k, e] of [['body', 0], ['liner', .007]]) { // 波板。すじは端の手前で平らに戻し、床・壁・タイヤハウスの継ぎ目をまっすぐにする
    const yf = BED.y + (e ? .004 : -.006), zi = BED.z - e, xa = BED.x0 - e, x1 = BED.x1, A = G[k], open = (x, y, z) => Math.max(BED.zw + .012 - z, -wellIn(x, y)), put = (S, f = null) => A.push(cut(S, f, { rim: false })), M = [0, 0, 1, 1, 0, 0], up = x => railY(x) - (e ? .0065 : .004), row = (b, i, x = xa) => [b - .014, b, b + .03, 1.282, 1.31, up(x)][i];
    const xs = [xa + .016, xa, xa - .012, xa - .045, -1.6, -2.1, x1 + .045, x1 + .012, x1], fx = [0, 0, 0, 1, 1, 1, 1, 0, 0];
    put(skin(xs, [...range(0, .5175, .0144), .53, .545, .66, zi + .016], (x, z) => [x, yf + .006 * rib(z, .115) * fx[xs.indexOf(x)] * (z < .52 ? 1 : 0), z]), open);
    put(skin(range(xa + .016, -2.597, .0163), [0, 1, 2, 3, 4, 5, 6], (x, i) => { const b = x > -2.015 && x < -1.115 ? Math.max(yf, wellTop(x) + e) : yf; return i > 5 ? [x, up(x), (e ? Math.max(zi, railIn(x) - .004) : railIn(x)) + .018] : [x, row(b, i, x), (e || i < 4 ? zi : i > 4 ? railIn(x) - .001 : lerp(zi, railIn(x), .5)) + .012 * rib(x, .13) * M[i]]; }));
    put(skin(range(0, zi + .016, .0163), [0, 1, 2, 3, 4, 5], (z, i) => [xa + .012 * rib(z, .13) * M[i], row(yf, i), z]), open);
    const well = WELL_P.map(([a, b]) => [a, b + e]); put(skin(well.map((_, i) => i), [0, 1], (i, v) => [well[i][0], well[i][1], lerp(BED.zw - e + .006, .782, v)])); A.push(at(extrude(well, .024, { bevel: .008, seg: 3 }), 0, 0, BED.zw - e - .002)); // タイヤハウスの張り出し
    if (e) A.push(at(rbox(1.368, .012, .011, .004, 1), -1.892, up(-1.892) - .0004, zi - .002, 0, 0, -.0168), at(rbox(.011, .012, .776, .004, 1), xa + .002, up(xa), .374)); // 上のふち
  }
  G.rim = [at(rbox(.045, .024, 1.565, .01, 2), BED.x0 + .02, 1.334, 0)];
  G.hook = []; for (const s of [1, -1]) for (const [x, y] of [[-1.29, 1.17], [-2.5, .93]]) G.hook.push(tube([[x + .035, y, s * .752], [x + .03, y, s * .72], [x - .03, y, s * .72], [x - .035, y, s * .752]], .006, { k: 8, seg: 16 }));
  { const g = extrude(smoothPoly([[-2.583, .7635], [-2.594, .741, .008], [-2.606, .7225, .012], [-2.652, .7215, .006], [-2.658, .7035, .004], [-2.6865, .7035, .003], [-2.679, .722], [-2.66, .744], [-2.632, .757]], 4), .5275, { bevel: .003, seg: 1 }).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -p.getZ(i)); { const a = p.array; for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) { const t = a[i + k]; a[i + k] = a[i + 3 + k]; a[i + 3 + k] = t; } } g.computeVertexNormals(); G.post = [at(g, 0, .829, 0), shade(cut(skin([0, 1], range(.82, 1.352, .076), (t, y) => [lerp(-2.68, tailX(Math.max(y, .95)) + .014, t), y, .7037]), null, { rim: false }), () => .3)]; } // あおりの両わきの柱
  G.body = pair(merge(G.body)); G.liner = pair(merge(G.liner)); G.rim = merge(G.rim); G.hook = merge(G.hook); G.post = pair(merge(G.post));
  return G;
}

// ================= 室内 =================
export function buildCabin() {
  const D = [], S = [], A = [], M = [];
  D.push(at(rbox(2.2, .04, 1.5, .01, 1), -.02, .57, 0), at(rbox(.05, .7, 1.45, .02, 1), -1.06, .92, 0));
  for (const s of [1, -1]) { D.push(at(rbox(1.9, .62, .05, .02, 1), -.05, .93, s * .8)); }
  // 座席
  const seat = (x, z, w) => { const c = at(rbox(.5, .15, w, .055, 3), x, .815, z, 0, 0, .1), b = at(rbox(.14, .6, w, .06, 3), x - .27, 1.13, z, 0, 0, .24), h = at(rbox(.09, .16, w * .5, .04, 3), x - .37, 1.51, z, 0, 0, .2); S.push(c, b, h, at(rbox(.4, .2, w * .8, .03, 1), x, .68, z)); for (const s of [1, -1]) S.push(at(rbox(.46, .11, .07, .035, 2), x, .87, z + s * (w / 2 - .02), 0, 0, .1), at(rbox(.11, .46, .07, .035, 2), x - .23, 1.1, z + s * (w / 2 - .02), 0, 0, .24)); A.push(at(rbox(.004, .5, .006, .002, 1), x - .193, 1.12, z + w * .28, 0, 0, .24), at(rbox(.004, .5, .006, .002, 1), x - .193, 1.12, z - w * .28, 0, 0, .24)); };
  seat(.08, .37, .5); seat(.08, -.37, .5);
  S.push(at(rbox(.46, .15, 1.36, .055, 3), -.72, .82, 0, 0, 0, .08), at(rbox(.13, .6, 1.36, .055, 3), -.97, 1.12, 0, 0, 0, .16)); for (const z of [.42, 0, -.42]) S.push(at(rbox(.08, .14, .24, .035, 3), -1.0, 1.47, z, 0, 0, .12));
  // ダッシュ・コンソール
  const dash = sweep([v3(.76, 1.1, .76), v3(.76, 1.1, -.76)], () => [[-.2, -.16], [-.17, .02], [-.1, .1], [.06, .135], [.3, .12], [.3, -.2]].map(([a, b]) => [a, b]), { soft: false }); D.push(dash);
  D.push(at(rbox(.62, .24, .24, .04, 2), .32, .78, 0), at(rbox(.3, .1, .22, .04, 2), .0, .93, 0));
  M.push(at(rbox(.012, .17, .29, .01, 2), .575, 1.215, 0, 0, 0, -.12)); A.push();
  // ハンドル（右）
  const wh = new THREE.TorusGeometry(.18, .0155, 12, 44); D.push(at(wh, .44, 1.12, .37, 0, Math.PI / 2, 0)); D.push(at(rbox(.05, .12, .14, .03, 2), .455, 1.12, .37), at(rbox(.025, .03, .34, .01, 2), .447, 1.125, .37), at(rbox(.24, .06, .06, .02, 1), .58, 1.08, .37));
  D.push(at(rbox(.04, .07, .24, .015, 2), .56, 1.63, 0)); // ルームミラー
  return { dark: merge(D), seat: merge(S), accent: merge(A), screen: merge(M) };
}
