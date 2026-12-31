// trim.js — 外まわりの小物（モール・ミラー・取っ手・ステップ・ルーフレール）と荷台の内側、室内
import * as THREE from '../vendor/three.module.min.js';
import { curve, lerp, clamp, smooth, poly, both, any, not, grow, smoothPoly, skin, range, cut, merge, mirror, pair, at, rbox, box, sweep, tube, extrude, lathe, v3, geo, shade } from './mesh.js';
import { shell, FO, RO, railY, bodyZ } from './body.js';

// フェンダーモールの外形・段の線（外観図から）
const FOUT = [[2.003, .54], [2.05, .609], [2.072, .655], [2.057, .819], [2.04, .903], [2.026, .934], [1.982, .991], [1.955, 1.007], [1.915, 1.019], [1.762, 1.043], [1.57, 1.055], [1.348, 1.055], [1.293, 1.054], [1.209, 1.04], [1.177, 1.025], [1.15, 1.001], [1.126, .966], [1.07, .787], [1.047, .655], [1.114, .54], [1.3, .3], [1.9, .3]];
const FMID = [[1.985, .56], [2.023, .642], [2.019, .699], [1.971, .864], [1.951, .903], [1.926, .93], [1.873, .954], [1.795, .967], [1.518, .984], [1.317, .977], [1.247, .958], [1.21, .928], [1.18, .883], [1.156, .832], [1.104, .687], [1.101, .646], [1.135, .56], [1.3, .3], [1.9, .3]];
const ROUT = [[-1.09, .59], [-1.049, .686], [-1.05, .727], [-1.101, .985], [-1.122, 1.045], [-1.16, 1.092], [-1.215, 1.12], [-1.32, 1.134], [-1.619, 1.136], [-1.882, 1.13], [-1.936, 1.115], [-1.976, 1.085], [-1.993, 1.062], [-2.021, .994], [-2.062, .847], [-2.077, .757], [-2.075, .723], [-2.068, .709], [-1.99, .61], [-1.8, .3], [-1.3, .3]];
const ROUTL = [[-1.09, .59], [-1.049, .686], [-1.05, .727], [-1.101, .985], [-1.122, 1.035], [-1.145, 1.052], [-1.5, 1.063], [-1.524, 1.075], [-1.538, 1.129], [-1.619, 1.136], [-1.882, 1.13], [-1.936, 1.115], [-1.976, 1.085], [-1.993, 1.062], [-2.021, .994], [-2.062, .847], [-2.077, .757], [-2.075, .723], [-2.068, .709], [-1.99, .61], [-1.8, .3], [-1.3, .3]]; // 左は給油口を避ける
const RMID = [[-1.105, .6], [-1.081, .679], [-1.08, .705], [-1.105, .834], [-1.137, .935], [-1.183, .999], [-1.202, 1.011], [-1.299, 1.031], [-1.509, 1.046], [-1.815, 1.042], [-1.857, 1.032], [-1.892, 1.012], [-1.922, .984], [-1.957, .929], [-2.014, .761], [-2.019, .742], [-2.016, .716], [-1.975, .62], [-1.8, .3], [-1.3, .3]];

// 中心から角度ごとに外端・段・開口の3本の線を求め、それに沿って断面を回す
function hit(P, cx, cy, a) { const dx = Math.cos(a), dy = Math.sin(a); let best = 0; for (let i = 0; i < P.length; i++) { const [x1, y1] = P[i], [x2, y2] = P[(i + 1) % P.length], ex = x2 - x1, ey = y2 - y1, d = dx * ey - dy * ex; if (Math.abs(d) < 1e-9) continue; const t = ((x1 - cx) * ey - (y1 - cy) * ex) / d, u = ((x1 - cx) * dy - (y1 - cy) * dx) / d; if (t > 0 && u >= -1e-6 && u <= 1.000001) best = Math.max(best, t); } return best; }
function moulding(outP, midP, inP, cx, wide, flip) {
  const cy = .6, W = wide ? .024 : 0, A = cx > 0 ? range(-.095, Math.PI + .09, .062) : range(0, Math.PI - .045, .062), blur = f => A.map((_, i) => (f[Math.max(0, i - 1)] + 2 * f[i] + f[Math.min(A.length - 1, i + 1)]) / 4);
  const [ro, rm, ri] = [outP, midP, inP].map(P => blur(A.map(a => hit(P, cx, cy, a))));
  // 断面: [外端→段→内端の位置, 厚み, 奥への折り返し]
  const V = [[0, -.004, 0], [0, .006, 0], [.02, .011, 0], [.35, .019 + W * .5, 0], [.75, .027 + W * .92, 0], [.94, .0305 + W, 0], [1, .031 + W, 0], [1.06, .0285 + W, 0], [1.2, .0255 + W, 0], [1.75, .0275 + W, 0], [1.94, .027 + W, 0], [1.99, .0235 + W, 0], [2, .017 + W, 0], [2, -.03, 0]];
  return skin(A.map((_, i) => i), range(0, V.length - 1, 1), (i, j) => { const [t, h] = V[j], r = t < 1 ? lerp(ro[i], rm[i], t) : lerp(rm[i], ri[i], t - 1), a = A[i], e = Math.min(1, Math.min(i, A.length - 1 - i) / 1.5); const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; return shell(x, y, lerp(-.012, h, e)); }, flip);
}
export function mouldings(wide) {
  const f = moulding(FOUT, FMID, FO, 1.57, wide), r = moulding(ROUT, RMID, RO, -1.55, wide), rl = moulding(ROUTL, RMID, RO, -1.55, wide);
  const [F, R, RL] = [f, r, rl].map(g => cut(g, null, { rim: false })), out = [pair(F), R, mirror(RL)];
  const bolts = []; if (wide) for (const [x, y] of [[2.045, .72], [2.02, .9], [1.9, 1.0], [1.7, 1.025], [1.44, 1.03], [1.22, 1.01], [1.115, .86], [1.07, .72], [-1.07, .72], [-1.12, .92], [-1.18, 1.06], [-1.42, 1.09], [-1.66, 1.095], [-1.9, 1.08], [-1.99, .97], [-2.045, .8]]) { const p = shell(x, y, .03); bolts.push(pair(at(new THREE.CylinderGeometry(.009, .011, .012, 14).rotateX(Math.PI / 2), p[0], y, p[2]))); }
  return { body: merge(out), bolts: bolts.length ? merge(bolts) : null };
}

export function buildTrim() {
  const G = {}, add = (k, ...g) => (G[k] ||= []).push(...g);
  // ---- ホイールハウス ----
  const arcF = [[1.095, .3], [1.101, .4], [1.122, .539], [1.173, .687], [1.226, .811], [1.297, .876], [1.396, .9], [1.573, .901], [1.757, .891], [1.866, .859], [1.932, .78], [1.989, .611], [2.03, .431]], arcR = [[-1.07, .3], [-1.074, .473], [-1.099, .643], [-1.136, .781], [-1.206, .891], [-1.321, .941], [-1.452, .953], [-1.747, .952], [-1.87, .899], [-1.908, .846], [-1.979, .613], [-2.017, .416], [-2.03, .25]];
  for (const [A0, flip] of [[arcF, true], [arcR, false]]) {
    const cx = flip ? 1.565 : -1.565, A = A0.map(([x, y]) => [cx + (x - cx) * 1.03, .4 + (y - .4) * 1.035]);
    const n = A.length, S = skin(A.map((_, i) => i), range(0, 1, .25), (i, v) => { const [x, y] = A[i]; return [x, y + .012 * v, lerp(.914, flip ? .52 : .6, v)]; }, flip); add('house', cut(S, null, { rim: false }));
    const wall = extrude(A.map(([x, y]) => [cx + (x - cx) * 1.05, .4 + (y - .4) * 1.07]), .01, {}); add('house', at(wall, 0, 0, flip ? .515 : .592));
  }
  // ---- 取っ手 ----
  for (const [hx, hy] of [[.084, 1.133], [-.808, 1.156]]) {
    const L = .118, path = range(-1, 1, .1).map(t => { const x = hx + t * L, e = 1 - Math.pow(Math.abs(t), 5); return v3(x, hy + .004, bodyZ(x, hy) + .008 + .03 * e); });
    add('handle', sweep(path, (i, t) => { const k = 1 - .35 * Math.pow(Math.abs(t * 2 - 1), 6); return [[-.007, -.017 * k], [.006, -.02 * k], [.012, -.008 * k], [.011, .013 * k], [.004, .02 * k], [-.008, .017 * k]]; }, { up: v3(0, 1, 0) }));
    add('handle', at(rbox(.05, .038, .03, .01, 2), hx + (.135) * -1, hy + .003, bodyZ(hx - .13, hy) + .008));
    const cup = poly(smoothPoly([[hx - .1, hy - .04, .035], [hx + .1, hy - .034, .035], [hx + .1, hy + .03, .03], [hx - .1, hy + .034, .03]]));
    add('cup', cut(skin(range(hx - .13, hx + .13, .013), range(hy - .06, hy + .06, .01), (s, y) => shell(s, y, .0012)), cup, { rim: false }));
  }
  // ---- ドアミラー ----
  { const h = new THREE.SphereGeometry(1, 34, 24), p = h.attributes.position; const sq = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
    for (let i = 0; i < p.count; i++) { let x = sq(p.getX(i), .6), y = sq(p.getY(i), .42), z = sq(p.getZ(i), .46); const u = (z + 1) / 2; // 0=車体側 1=外端
      const X = .735 + x * (x > 0 ? lerp(.098, .066, u) : .05) - u * .035, Y = 1.378 + y * lerp(.079, .067, u) + u * .004 - (x > 0 ? .012 * (y < 0 ? -1 : 0) * x : 0), Z = .968 + z * .112; p.setXYZ(i, X, Y, Z); }
    h.computeVertexNormals(); const cutY = 1.327;
    add('mirror', h);
    add('mirrorGlass', at(rbox(.006, .118, .176, .02, 3), .6835 - .012, 1.379, .968, 0, .16, 0));
    add('mirrorTurn', sweep(range(0, 1, .1).map(t => v3(lerp(.832, .752, Math.pow(t, 1.9)) + .004, 1.392, lerp(.965, 1.083, t))), () => [[-.004, -.0065], [.005, -.005], [.005, .005], [-.004, .0065]]));
    add('mirrorBase', sweep([v3(.79, 1.292, .79), v3(.77, 1.3, .85), v3(.75, 1.309, .92), v3(.745, 1.318, .99)], (i, t) => { const w = lerp(.06, .045, t), q = lerp(.03, .016, t); return [[-w, -q], [-w, q * .6], [w, q * .6], [w, -q]]; }, { up: v3(0, 1, 0) }));
    add('mirrorBase', extrude(smoothPoly([[.7, 1.262, .01], [.935, 1.27, .02], [.742, 1.43, .02], [.7, 1.43, .01]]), .02, { bevel: .004 }).applyMatrix4(new THREE.Matrix4().makeShear(0, 0, 0, 0, 0, 0)).translate(0, 0, .0)); tiltSail(G.mirrorBase); }
  // ---- サイドステップ ----
  { const prof = [[-.112, .0], [-.112, .03], [-.1, .037], [.075, .04], [.098, .032], [.103, .012], [.095, -.022], [.06, -.045], [-.06, -.04]];
    const xs = [1.075, 1.03, .985, .94, .9, .87, .5, 0, -.5, -.84, -.875, -.915, -.96, -1.01, -1.06];
    const k = x => { const e = x > 0 ? (x - .87) / .205 : (-.84 - x) / .22; return clamp(e); };
    add('step', sweep(xs.map(x => v3(x, .402 + (x - .1) * -.012 - .0 * k(x), .818 - .075 * k(x))), i => { const e = k(xs[i]), w = 1 - .62 * e, h = 1 - .18 * e; return prof.map(([a, b]) => [-a * w, b * h]); }, { up: v3(0, 1, 0), soft: false }));
    for (let i = 0; i < 40; i++) for (let j = 0; j < 4; j++) { const x = .85 - i * .0425; add('stepPad', at(box(.03, .005, .033), x, .402 + (x - .1) * -.012 + .041, .752 + j * .042)); }
    add('stepAccent', at(rbox(1.62, .012, .012, .004, 1), .02, .381, .9135, 0, 0, -.012), at(rbox(.3, .011, .012, .004, 1), .58, .366, .9, 0, 0, -.012), at(rbox(.3, .011, .012, .004, 1), -.55, .38, .9, 0, 0, -.012));
    for (const x of [.8, .1, -.7]) add('under', at(rbox(.07, .03, .3, .008, 1), x, .372, .6)); }
  // ---- ルーフレール ----
  { const roof = x => curve([[-1.02, 1.742], [-.9, 1.752], [-.4, 1.764], [0, 1.76], [.25, 1.742], [.35, 1.722], [.46, 1.688]])(x);
    const top = [[.462, 1.694], [.4, 1.733], [.33, 1.77], [.25, 1.792], [.1, 1.804], [-.033, 1.811], [-.412, 1.8165], [-.86, 1.814], [-.96, 1.808], [-.995, 1.795], [-1.008, 1.752]], bot = range(-1.0, .46, .08).map(x => [x, roof(x) - .006]);
    const slot = [...range(.2, -.84, .08).map(x => [x, curve([[-.84, 1.785], [-.4, 1.791], [0, 1.788], [.2, 1.777]])(x)]), ...range(-.84, .2, .08).map(x => [x, roof(x) + .008])];
    const g = extrude([...top, ...bot], .04, { bevel: .006, holes: [slot] }), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, p.getZ(i) + .556 - (y - 1.78) * .22 - .012 * smooth(-.3, -1, x) + .014 * smooth(0, .45, x)); } g.computeVertexNormals(); add('rails', g); }
  // ---- 後ろの泥よけ・前の泥よけ ----
  add('flap', at(rbox(.012, .3, .25, .005, 1), -2.045, .395, .79, 0, 0, .06), at(rbox(.012, .2, .19, .005, 1), 1.075, .375, .8, 0, 0, -.05));
  // ---- ワイパー・カウル ----
  const cowl = skin(range(0, .8, .05), range(0, 1, .2), (z, v) => [lerp(1.29, 1.135, v) - .1 * (z / .75) ** 2, lerp(1.288, 1.318, v) - .02 * smooth(.6, .8, z), z]); add('cowl', cut(cowl, null, { rim: false }));
  G.solo = [tube([[1.19, 1.322, .1], [1.13, 1.352, .25], [1.09, 1.36, .5], [1.075, 1.357, .66]], .0065, { k: 8 }), tube([[1.2, 1.322, -.52], [1.165, 1.35, -.35], [1.175, 1.352, -.1], [1.185, 1.342, .06]], .0065, { k: 8 }), at(rbox(.05, .028, .034, .008, 2), .345, 1.776, 0), tube([[.35, 1.785, 0], [.235, 1.9, 0]], .0035, { straight: true, k: 8 })];
  for (const k of Object.keys(G)) G[k] = k === 'solo' ? merge(G[k]) : pair(merge(G[k]));
  return G;
}
function tiltSail(list) { const g = list[list.length - 1], p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setZ(i, p.getZ(i) + (y < 1.32 ? .805 + (1.32 - y) * .4 : .805 - (y - 1.32) * .33) - .008); } g.computeVertexNormals(); }

// ================= 荷台の内側 =================
export const BED = { x0: -1.2, x1: -2.655, z: .7625, zw: .5625, y: .828, rail: 1.345 };
export function buildBed() {
  const G = { body: [], liner: [] };
  for (const [k, e, amp, n] of [['body', 0, .006, 26], ['liner', .007, .006, 34]]) {
    const y = BED.y + (k === 'liner' ? .004 : -.006), zi = BED.z - e, A = G[k];
    A.push(cut(skin([...range(BED.x0, BED.x1, .06)], range(0, zi, .0145), (x, z) => [x, y + amp * smooth(-.35, .35, Math.cos(z * Math.PI * 2 / .115)), z]), (x, q, z) => Math.max(BED.zw - e - z, x + 1.09, -2.03 - x) + .0001, { rim: false }));
    A.push(cut(skin(range(BED.x0 + .02, BED.x1 - .02, .0163), range(y - .01, k === 'liner' ? 1.33 : 1.342, .06), (x, q) => [x, q, zi + .012 * smooth(-.2, .2, Math.cos(x * Math.PI * 2 / .13)) * smooth(1.32, 1.27, q)]), null, { rim: false }));
    A.push(cut(skin(range(0, zi + .02, .0163), range(y - .01, k === 'liner' ? 1.318 : 1.335, .06), (z, q) => [BED.x0 - e + .012 * smooth(-.2, .2, Math.cos(z * Math.PI * 2 / .13)) * smooth(1.32, 1.27, q), q, z]), null, { rim: false }));
    const well = [[-1.115, y - .02], [-1.15, .93], [-1.185, .985], [-1.25, 1.02], [-1.34, 1.035], [-1.79, 1.035], [-1.88, 1.02], [-1.945, .985], [-1.98, .93], [-2.015, y - .02]].map(([a, b]) => [a, b + e]); // タイヤハウスの張り出し
    A.push(cut(skin(well.map((_, i) => i), [0, 1], (i, v) => [well[i][0], well[i][1], lerp(BED.zw - e, .78, v)]), null, { rim: false }), at(extrude(well, .012, { bevel: .003 }), 0, 0, BED.zw - e - .004));
  }
  G.rim = [at(rbox(.045, .024, 1.62, .01, 2), BED.x0 + .02, 1.334, 0)];
  G.hook = []; for (const s of [1, -1]) for (const x of [-1.35, -2.5]) G.hook.push(tube([[x + .035, .9, s * .752], [x + .03, .9, s * .72], [x - .03, .9, s * .72], [x - .035, .9, s * .752]], .006, { k: 8, seg: 16 }));
  G.post = [at(rbox(.09, .52, .06, .01, 1), -2.628, 1.06, .735)];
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
