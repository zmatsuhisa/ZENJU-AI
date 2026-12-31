// trim.js — 外まわりの小物（モール・ミラー・取っ手・ステップ・ルーフレール）と荷台の内側、室内
import * as THREE from '../vendor/three.module.min.js';
import { curve, lerp, clamp, smooth, poly, ray, both, any, not, uv, grow, smoothPoly, outline, band, loft, skin, range, cut, merge, mirror, pair, at, rbox, box, sweep, tube, extrude, lathe, v3, geo, shade } from './mesh.js';
import { dipY, shell, flareSoft, FOS, ROS, arch, railY, railIn, bodyZ, roofY, hoodRear, hoodY, HANDLES } from './body.js';

const up = P => P.map(([x, y]) => [x, y + dipY(x)]); // 横の図の点 → 作るときの高さ（組み立てで前下がりに傾ける分）
// フェンダーモールの外形・段の線（外観図から）
const FOUT = up([[2.003, .54], [2.05, .609], [2.072, .655], [2.057, .819], [2.04, .903], [2.026, .934], [1.982, .991], [1.955, 1.007], [1.915, 1.019], [1.762, 1.043], [1.57, 1.055], [1.348, 1.055], [1.293, 1.054], [1.209, 1.04], [1.177, 1.025], [1.15, 1.001], [1.126, .966], [1.07, .787], [1.047, .655], [1.114, .54], [1.3, .3], [1.9, .3]]);
const FMID = up([[1.985, .56], [2.023, .642], [2.019, .699], [1.971, .864], [1.951, .903], [1.926, .93], [1.873, .954], [1.795, .967], [1.518, .984], [1.317, .977], [1.247, .958], [1.21, .928], [1.18, .883], [1.156, .832], [1.104, .687], [1.101, .646], [1.135, .56], [1.3, .3], [1.9, .3]]);
const ROUT = [[-1.09, .59], [-1.049, .686], [-1.05, .727], [-1.101, .985], [-1.122, 1.045], [-1.16, 1.092], [-1.215, 1.12], [-1.32, 1.134], [-1.619, 1.136], [-1.882, 1.13], [-1.936, 1.115], [-1.976, 1.085], [-1.993, 1.062], [-2.021, .994], [-2.062, .847], [-2.077, .757], [-2.075, .723], [-2.068, .709], [-1.99, .61], [-1.8, .3], [-1.3, .3]];
const ROUTL = [[-1.09, .59], [-1.049, .686], [-1.05, .727], [-1.101, .985], [-1.122, 1.035], [-1.145, 1.052], [-1.5, 1.063], [-1.524, 1.075], [-1.538, 1.129], [-1.619, 1.136], [-1.882, 1.13], [-1.936, 1.115], [-1.976, 1.085], [-1.993, 1.062], [-2.021, .994], [-2.062, .847], [-2.077, .757], [-2.075, .723], [-2.068, .709], [-1.99, .61], [-1.8, .3], [-1.3, .3]]; // 左は給油口を避ける
const RMID = [[-1.105, .6], [-1.081, .679], [-1.08, .705], [-1.105, .834], [-1.137, .935], [-1.183, .999], [-1.202, 1.011], [-1.299, 1.031], [-1.509, 1.046], [-1.815, 1.042], [-1.857, 1.032], [-1.892, 1.012], [-1.922, .984], [-1.957, .929], [-2.014, .761], [-2.019, .742], [-2.016, .716], [-1.975, .62], [-1.8, .3], [-1.3, .3]];

// 中心から角度ごとに外端・段・開口の3本の線を求め、それに沿って断面を回す
const soft = P => outline(P.map((p, i) => i && i < P.length - 3 ? p : [p[0], p[1], .004]), 5); // 図面の点の間をなめらかにつなぐ（下の端だけ角）
function moulding(outP, midP, inP, cx, wide, flip) {
  const cy = .6, W = wide ? .024 : 0, A = cx > 0 ? range(-.095, Math.PI + .09, .031) : range(0, Math.PI - .045, .031), blur = f => A.map((_, i) => (f[Math.max(0, i - 1)] + 2 * f[i] + f[Math.min(A.length - 1, i + 1)]) / 4);
  const [ro, rm, ri] = [soft(outP), soft(midP), inP].map(P => blur(A.map(a => ray(P, cx, cy, a))));
  // 断面: [外端=0→段=1→開口=2 の位置, 厚み]。上向きの広い斜面 → 細い溝 → 内側の帯 → 奥への折り返し
  const V = [[0, -.012], [.012, .003], [.045, .0088], [.1, .0115], [.38, .0185 + W * .4], [.68, .0258 + W * .8], [.9, .0312 + W], [.965, .0322 + W], [1, .0312 + W], [1.022, .0265 + W], [1.045, .0222 + W], [1.09, .0212 + W], [1.17, .0232 + W], [1.29, .0274 + W], [1.35, .0284 + W], [1.42, .0282 + W], [1.88, .0268 + W], [1.97, .0252 + W], [2.03, .0205 + W], [2.065, .0125 + W], [2.08, .002 + W], [2.09, -.055]];
  return shade(cut(skin(A.map((_, i) => i), range(0, V.length - 1, 1), (i, j) => { const [t, h] = V[j], r = t < 1 ? lerp(ro[i], rm[i], t) : lerp(rm[i], ri[i], t - 1), a = A[i], e = Math.min(1, Math.min(i, A.length - 1 - i) / 2.2); const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; return shell(x, y, lerp(-.012, h, e) + flareSoft(x, y), undefined, false); }, flip), null, { rim: false }), (x, y) => 1 - .94 * smooth(.0015, .0065, arch(x, y)));
}
export function mouldings(wide) {
  const f = moulding(FOUT, FMID, FOS, 1.57, wide), r = moulding(ROUT, RMID, ROS, -1.55, wide), rl = moulding(ROUTL, RMID, ROS, -1.55, wide);
  const out = [pair(f), r, mirror(rl)];
  const bolts = []; if (wide) for (const [x, y] of [[2.045, .72], [2.02, .9], [1.9, 1.0], [1.7, 1.025], [1.44, 1.03], [1.22, 1.01], [1.115, .86], [1.07, .72], [-1.07, .72], [-1.12, .92], [-1.18, 1.06], [-1.42, 1.09], [-1.66, 1.095], [-1.9, 1.08], [-1.99, .97], [-2.045, .8]]) { const p = shell(x, y, .03 + flareSoft(x, y), undefined, false); bolts.push(pair(at(new THREE.CylinderGeometry(.009, .011, .012, 14).rotateX(Math.PI / 2), p[0], y, p[2]))); }
  return { body: merge(out), bolts: bolts.length ? merge(bolts) : null };
}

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
    const P = range(-1, 1, .085).map(t => { const x = hx + .003 + t * .1335, e = 1 - Math.abs(t) ** 4.5; return v3(x, hy + .002, bodyZ(x, hy) - .003 + .04 * e); });
    add('handle', sweep(P, (i, t) => { const u = Math.abs(t * 2 - 1), k = 1 - .3 * u ** 4; return [[-.0065, -.016 * k], [.002, -.0205 * k], [.0085, -.0165 * k], [.0115, -.004 * k], [.0105, .0125 * k], [.004, .0195 * k], [-.0065, .0165 * k]]; }, { up: v3(0, 1, 0) }));
    add('handle', at(rbox(.036, .036, .02, .009, 2), hx - .1255, hy + .002, bodyZ(hx - .1255, hy) + .0035), at(rbox(.03, .034, .018, .008, 2), hx + .1305, hy + .002, bodyZ(hx + .13, hy) + .0015)); // 両端の台座
  }
  // ---- ドアミラー（図面の正面・上面・側面から） ----
  { const xf = curve([[.838, .775], [.848, .808], [.865, .832], [.89, .845], [.92, .838], [.95, .816], [.98, .787], [1.02, .742], [1.05, .704], [1.07, .668], [1.082, .634]]), xr = z => .706 - Math.max(0, z - .885) * .575 + .045 * smooth(.885, .838, z);
    const yt = curve([[.838, 1.372], [.844, 1.402], [.856, 1.427], [.878, 1.4435], [.91, 1.449], [.98, 1.4445], [1.03, 1.4365], [1.06, 1.423], [1.074, 1.407], [1.082, 1.388]]), yb = curve([[.838, 1.335], [.848, 1.312], [.868, 1.302], [1.06, 1.304], [1.074, 1.308], [1.082, 1.322]]);
    const zs = [.838, .8405, .845, .852, .862, .876, .893, .912, .935, .96, .985, 1.01, 1.033, 1.052, 1.066, 1.075, 1.08, 1.082];
    add('mirror', loft(zs.map(z => { const a = xf(z), b = xr(z), t = yt(z), d = yb(z), w = a - b, h = t - d, k = Math.min(1, h / .14); return smoothPoly([[b, d + .002, .007 * k], [a - .006 * k, d, .014 * k], [a, t - .031 * k, .0085 * k], [a - w * .34, t - .001, w * .3], [b + .002, t - .003, .01 * k]], 4).map(([x, y]) => [x, y, z]); })));
    // 鏡
    const gl = extrude(outline([[.893, 1.318, .02], [1.06, 1.319, .016], [1.05, 1.424, .022], [.893, 1.432, .03]]), .004, { bevel: .0012, seg: 1 }), q = gl.attributes.position; for (let i = 0; i < q.count; i++) { const z = q.getX(i), y = q.getY(i), t = q.getZ(i); q.setXYZ(i, xr(z) - t * .87 + .001, y, z - t * .5); } gl.computeVertexNormals(); { const a = gl.attributes.position.array; for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) { const t = a[i + k]; a[i + k] = a[i + 3 + k]; a[i + 3 + k] = t; } gl.computeVertexNormals(); } add('mirrorGlass', gl);
    // 方向指示の細い帯
    const S = (z, y, o) => { const m = (xf(z + .004) - xf(z - .004)) / .008, l = Math.hypot(1, m); return [xf(z) + o / l, y, z - o * m / l]; }, Z = range(.967, 1.0795, .0141); add('mirrorTurn', band([...Z].reverse().map(z => [z, 1.3495 + (z - .967) * .03]), [...Z].reverse().map(z => [z, 1.3645 + (z - .967) * .03]), S, .0016, .004));
    // 台座と腕（ざらっとした黒）
    const arm = [[.785, .7, .872, 1.25, 1.318], [.812, .712, .892, 1.2495, 1.3185], [.835, .726, .898, 1.2505, 1.317], [.856, .74, .892, 1.2525, 1.31], [.872, .745, .881, 1.254, 1.3015], [.89, .748, .866, 1.2555, 1.2965], [.912, .742, .848, 1.257, 1.2965], [.935, .7, .826, 1.2585, 1.299], [.96, .674, .802, 1.26, 1.3], [.99, .652, .77, 1.2625, 1.301], [1.02, .634, .735, 1.2655, 1.302], [1.045, .62, .702, 1.27, 1.303], [1.06, .612, .676, 1.276, 1.303], [1.068, .612, .655, 1.284, 1.302]];
    add('mirrorBase', loft(arm.map(([z, a, b, c, d]) => smoothPoly([[a, c + .004, .012], [b - .004, c, .02], [b, d - .002, .009], [a + .003, d, .007]], 4).map(([x, y]) => [x, y, z])))); }
  // ---- サイドステップ（側面図の線と公式写真から。踏み面は外へ向けて下がる） ----
  { const yT = x => .4395 - (x - .55) * .0148, yL = x => .395 - (x - .55) * .0141, yA = x => .3805 - (x - .55) * .0142, yB = x => .3535 - (x - .55) * .0129;
    const e1 = x => clamp((x - .845) / .21), e2 = x => clamp((-.845 - x) / .19), zo = x => .932 - .036 * e1(x) ** 1.6 - .028 * e2(x) ** 1.6; // 前後の端は内へすぼまる
    const nose = x => x > .845 ? lerp(yL(.845), .395, e1(x)) : x < -.845 ? lerp(yL(-.845), .421, e2(x)) : yL(x), low = x => x > .845 ? lerp(yA(.845), .3885, e1(x)) : x < -.845 ? lerp(yA(-.845), .4145, e2(x)) : yA(x);
    const xs = [1.069, 1.065, 1.05, 1.0, .95, .9, .845, .5, 0, -.5, -.845, -.9, -.95, -1.0, -1.035, -1.047, -1.051];
    add('step', loft(xs.map((x, i) => { const q = i === 0 || i === xs.length - 1 ? .004 : 0, k = x > .95 ? .2 : x < -.95 ? -.12 : 0; return smoothPoly([[.8, yT(x) - q, .004], [zo(x) - .013 - q, nose(x) - q, .005], [zo(x) - q, low(x), .004], [zo(x) - .005 - q, yB(x) + q, .005], [.81, yB(x) + .008 + q, .004]], 4).map(([z, y]) => [x + (y - .39) * k, y, z]); })));
    // すべり止め: 外の縁からの距離 w で並べる
    const W = skin([...range(-1.0, -.86, .035), ...range(-.845, .845, .0563), ...range(.86, 1.03, .034)], [0, .03, .06, .09, .12], (x, w) => { const z0 = zo(x) - .013, y0 = nose(x), dz = .8 - z0, dy = yT(x) - y0, l = Math.hypot(dz, dy); return [x, y0 + dy / l * w, z0 + dz / l * w]; }), pads = [];
    for (let k = -1; k < 16; k++) { const a = k < 0 ? w => .84 + w * .7 : () => .7655 - .104 * k, b = k > 14 ? w => -.835 - w * .86 : () => .7905 - .104 * (k + 1); for (const [w0, w1] of [[.005, .021], [.0255, .108]]) pads.push(uv(poly(smoothPoly([[b(w0), w0, .0025], [a(w0), w0, .0025], [a(w1), w1, .0025], [b(w1), w1, .0025]], 2)))); }
    for (const p of pads) add('stepPad', cut(W, p, { lift: .0028, depth: .004, r: .0011 }));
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
  add('cowl', cut(skin(range(0, .722, .0451), [0, .06, .14, .3, .5, .7, .85, 1], (z, v) => { const x = cy(z, v), yg = roofY(xg(z), z) + .0045, yh = hoodY(hoodRear(z), z) - .032; return [x, v < .1 ? yg - v * .02 : lerp(yg - .002, Math.min(yh, yg - .004), smooth(.1, .75, v)) - .006 * smooth(.1, .3, v), z]; }), null, { rim: false }));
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
    const yf = BED.y + (e ? .004 : -.006), zi = BED.z - e, xa = BED.x0 - e, x1 = BED.x1, top = e ? 1.3305 : 1.345, A = G[k], open = (x, y, z) => Math.max(BED.zw + .012 - z, -wellIn(x, y)), put = (S, f = null) => A.push(cut(S, f, { rim: false })), M = [0, 0, 1, 1, 0, 0], up = x => e ? top : railY(x) - .004, row = (b, i, x = xa) => [b - .014, b, b + .03, 1.282, 1.31, up(x)][i];
    const xs = [xa + .016, xa, xa - .012, xa - .045, -1.6, -2.1, x1 + .045, x1 + .012, x1], fx = [0, 0, 0, 1, 1, 1, 1, 0, 0];
    put(skin(xs, [...range(0, .5175, .0144), .53, .545, .66, zi + .016], (x, z) => [x, yf + .006 * rib(z, .115) * fx[xs.indexOf(x)] * (z < .52 ? 1 : 0), z]), open);
    put(skin(range(xa + .016, -2.597, .0163), [0, 1, 2, 3, 4, 5, 6], (x, i) => { const b = x > -2.015 && x < -1.115 ? Math.max(yf, wellTop(x) + e) : yf; return i > 5 ? [x, up(x), (e ? zi : railIn(x)) + .018] : [x, row(b, i, x), (e || i < 4 ? zi : i > 4 ? railIn(x) - .001 : lerp(zi, railIn(x), .5)) + .012 * rib(x, .13) * M[i]]; }));
    put(skin(range(0, zi + .016, .0163), [0, 1, 2, 3, 4, 5], (z, i) => [xa + .012 * rib(z, .13) * M[i], row(yf, i), z]), open);
    const well = WELL_P.map(([a, b]) => [a, b + e]); put(skin(well.map((_, i) => i), [0, 1], (i, v) => [well[i][0], well[i][1], lerp(BED.zw - e + .006, .782, v)])); A.push(at(extrude(well, .024, { bevel: .008, seg: 3 }), 0, 0, BED.zw - e - .002)); // タイヤハウスの張り出し
    if (e) A.push(at(rbox(1.44, .012, .011, .004, 1), -1.928, 1.3305, zi - .002), at(rbox(.011, .012, .776, .004, 1), xa + .002, 1.3305, .374)); // 上のふち
  }
  G.rim = [at(rbox(.045, .024, 1.565, .01, 2), BED.x0 + .02, 1.334, 0)];
  G.hook = []; for (const s of [1, -1]) for (const [x, y] of [[-1.29, 1.17], [-2.5, .93]]) G.hook.push(tube([[x + .035, y, s * .752], [x + .03, y, s * .72], [x - .03, y, s * .72], [x - .035, y, s * .752]], .006, { k: 8, seg: 16 }));
  { const g = extrude(smoothPoly([[-2.583, .7635], [-2.594, .741, .008], [-2.606, .7225, .012], [-2.652, .7215, .006], [-2.658, .7035, .004], [-2.6865, .7035, .003], [-2.679, .722], [-2.66, .744], [-2.632, .757]], 4), .516, { bevel: .003, seg: 1 }).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -p.getZ(i)); { const a = p.array; for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) { const t = a[i + k]; a[i + k] = a[i + 3 + k]; a[i + 3 + k] = t; } } g.computeVertexNormals(); G.post = [at(g, 0, .829, 0)]; } // あおりの両わきの柱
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
