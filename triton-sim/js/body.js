// body.js — 車体の外板とガラス
// 寸法は三菱自動車が公開している外観図(GSR・全長5360/全幅1930/全高1815/ホイールベース3130mm)から読み取った値を基準にした近似。
import * as THREE from '../vendor/three.module.min.js';
import { curve, lerp, clamp, smooth, poly, circ, both, any, not, grow, smoothPoly, skin, range, cut, merge, mirror, pair, at, rbox, sweep, tube, extrude, v3, geo } from './mesh.js';

export const AXF = 1.565, AXR = -1.565; // 前後の車軸位置
const GAP = .0036; // パネルのすき間の半分

// ---- 上から見た車体の外形線。中央(x=0)から前へ/後ろへの道のり s で位置を表す ----
function track(pts) {
  const c = new THREE.CatmullRomCurve3(pts.map(p => v3(p[0], 0, p[1])), false, 'centripetal'), n = 900, P = c.getPoints(n), L = [0];
  for (let i = 1; i <= n; i++) L.push(L[i - 1] + P[i].distanceTo(P[i - 1]));
  return { len: L[n], at(s) { s = clamp(s, 0, L[n]); let a = 0, b = n; while (b - a > 1) { const m = (a + b) >> 1; L[m] <= s ? a = m : b = m; } const t = (s - L[a]) / (L[b] - L[a] || 1), p = P[a], q = P[b], i0 = Math.max(0, a - 3), i1 = Math.min(n, b + 3), dx = P[i1].x - P[i0].x, dz = P[i1].z - P[i0].z, l = Math.hypot(dx, dz); return [lerp(p.x, q.x, t), lerp(p.z, q.z, t), dx / l, dz / l]; } };
}
const FT = track([[0, .918], [.5, .918], [1, .917], [1.5, .9155], [1.75, .913], [1.92, .905], [2.05, .885], [2.15, .85], [2.235, .79], [2.3, .7], [2.345, .59], [2.372, .46], [2.388, .3], [2.396, .15], [2.4, 0]]);
const RT = track([[0, .918], [-.5, .9175], [-1, .917], [-1.6, .916], [-2.1, .912], [-2.4, .905], [-2.56, .893], [-2.66, .872], [-2.72, .832], [-2.75, .768], [-2.759, .68], [-2.763, .5], [-2.766, .25], [-2.767, 0]]);
export const SF = FT.len, SR = -RT.len;

// ---- 断面（高さごとの出入り） ----
const PC = curve([[.4, -.1], [.46, -.078], [.5, -.06], [.56, -.033], [.62, -.011], [.66, 0], [.7, .005], [.78, .006], [.84, .002], [.95, .001], [1.04, -.002], [1.075, -.007], [1.105, -.017], [1.15, -.036], [1.2, -.0595], [1.26, -.089], [1.32, -.112], [1.4, -.14]]);
const PF = curve([[.4, -.06], [.5, -.03], [.6, -.008], [.7, 0], [.9, 0], [1.045, .001], [1.075, -.002], [1.098, -.012], [1.118, -.026], [1.147, -.051], [1.175, -.075], [1.2, -.086], [1.272, -.117], [1.32, -.13], [1.4, -.15]]);
const PN = curve([[.36, -.13], [.4, -.1], [.44, -.062], [.5, -.026], [.56, -.004], [.62, .008], [.69, .013], [.722, .011], [.742, -.001], [.8, 0], [1.05, 0], [1.08, -.004], [1.11, -.014], [1.14, -.03], [1.175, -.055], [1.3, -.12]]);
const PB = curve([[.4, -.075], [.5, -.046], [.56, -.028], [.62, -.015], [.72, -.004], [.85, 0], [1, 0], [1.06, -.003], [1.12, -.012], [1.2, -.031], [1.255, -.047], [1.272, -.054], [1.29, -.066], [1.31, -.071], [1.345, -.079], [1.4, -.09]]);

// ホイールアーチの開口（外観図から）
export const FO = [[1.092, .2], [1.101, .317], [1.122, .539], [1.173, .687], [1.226, .811], [1.259, .85], [1.297, .876], [1.343, .892], [1.396, .9], [1.573, .901], [1.757, .891], [1.817, .88], [1.866, .859], [1.904, .826], [1.932, .78], [1.989, .611], [2.021, .431], [2.024, .2]];
export const RO = [[-1.06, .2], [-1.074, .473], [-1.099, .643], [-1.136, .781], [-1.152, .818], [-1.186, .87], [-1.206, .891], [-1.256, .922], [-1.321, .941], [-1.452, .953], [-1.611, .957], [-1.747, .952], [-1.78, .947], [-1.832, .928], [-1.87, .899], [-1.908, .846], [-1.979, .613], [-2.017, .416], [-2.03, .2]];
export const archF = poly(FO), archR = poly(RO);
export const arch = (x, y) => x > 0 ? archF(x, y) : archR(x, y); // 開口の内側がプラス

// ドア下部のえぐれ。折れ線からの距離で深さを決める（前側の斜めの線はなだらか）
function indent(x, y) {
  const f = smooth(-1.0, -.9, x); if (!f || x > 1.02 || y < .7 || y > 1.14) return 0;
  const lo = y - (.788 + (.66 - x) * .0242), di = (y - .792) * .683 - (x - .69) * .73; // 水平の線 / 斜めの線からの距離（内側がプラス）
  const k = .05, h = clamp(.5 + .5 * (di - lo) / k), d = lerp(di, lo, h) - k * h * (1 - h); // 角はなめらかに
  const w = lerp(.017, .075, smooth(.45, .86, x)), top = 1 - smooth(.86, 1.12, y);
  return f * (d > 0 ? -.019 * smooth(0, w, d) * top : .0025 * smooth(-.05, -.004, d) * smooth(.8, .6, x));
}
export function profile(s, y) {
  let o;
  if (s > 0) { const a = smooth(.86, 1.2, s), b = smooth(1.86, 2.1, s); o = lerp(lerp(PC(y), PF(y), a), PN(y), b); }
  else o = lerp(PC(y), PB(y), smooth(-.98, -1.18, s));
  return o + indent(s, y);
}
const flare = (x, y) => { const d = -arch(x, y); return .017 * (1 - smooth(-.01, .085, d)); };
// 車体の外面: s=道のり, y=高さ, add=外側への上乗せ
export function shell(s, y, add = 0) {
  const T = s >= 0 ? FT : RT, q = T.at(Math.abs(s)), k = s >= 0 ? 1 : -1, nx = -k * q[3], nz = k * q[2] * (s >= 0 ? 1 : 1);
  // 進行方向(dx,dz)に対して外向き。前半は(+z側が外) 後半は向きを反転
  const ox = s >= 0 ? -q[3] : -q[3], oz = s >= 0 ? q[2] : -q[2], sx = s >= 0 ? ox : q[3], sz = oz;
  const x0 = q[0], o = profile(s, y) + add + (Math.abs(s) < 2.2 && Math.abs(s) > .9 ? flare(x0, y) : 0);
  return [x0 + sx * o * (s >= 0 ? 1 : 1), y, q[1] + sz * o];
}
export const bodyZ = (x, y) => shell(x, y)[2];

// ---- ボンネット ----
const HC = curve([[1.1, 1.323], [1.27, 1.323], [1.466, 1.311], [1.731, 1.285], [2.003, 1.248], [2.191, 1.209], [2.249, 1.184], [2.295, 1.152], [2.33, 1.12], [2.37, 1.07]]);
export const HE = curve([[1.12, 1.31], [1.165, 1.3], [1.2, 1.272], [1.29, 1.221], [1.357, 1.193], [1.414, 1.173], [1.7, 1.158], [1.93, 1.142], [2.07, 1.137], [2.185, 1.133], [2.265, 1.129], [2.312, 1.121], [2.338, 1.111], [2.352, 1.104]]);
const HOUT = [[2.352, -.2], [2.352, 0], [2.35, .2], [2.339, .38], [2.315, .49], [2.268, .595], [2.185, .695], [2.07, .772], [1.93, .815], [1.7, .838], [1.414, .8415], [1.3, .829], [1.2, .8], [1.166, .786], [1.2, .6], [1.245, .32], [1.262, 0], [1.262, -.2]];
const HZ = curve([[1.12, .775], [1.166, .786], [1.2, .8], [1.3, .829], [1.414, .8415], [1.7, .838], [1.93, .815], [2.07, .772], [2.185, .695], [2.268, .595], [2.315, .49], [2.339, .38], [2.352, .2]]);
const HD = curve([[0, 0], [.05, .06], [.12, .15], [.3, .27], [.6, .5], [.82, .75], [1, 1], [1.4, 1.8]]);
export function hoodY(x, z) {
  z = Math.abs(z); const c = HC(x), ze = HZ(x), w = Math.min(lerp(.5, .43, clamp((x - 1.25) / 1.05)), ze * .92), e = .008, D = Math.max(0, c - HE(x) - e);
  const base = z < w ? e * (z / w) ** 2 : e + D * HD((z - w) / (ze - w));
  const scoop = -.007 * smooth(0, .05, z - w * .6) * smooth(w, w - .06, z) * smooth(1.25, 1.5, x) * smooth(2.25, 1.9, x); // 中央の浅いくぼみ
  return c - base + scoop;
}

// ---- キャビン（ガラスと屋根） ----
const TW = curve([[-1.2, 1.74], [-1.1, 1.758], [-1.05, 1.776], [-.95, 1.789], [-.7, 1.797], [-.3, 1.797], [.05, 1.791], [.2, 1.783], [.305, 1.773], [.36, 1.763], [.43, 1.746], [.5, 1.7235], [.62, 1.67], [.802, 1.565], [.985, 1.45], [1.188, 1.306], [1.3, 1.225], [1.6, 1]]);
const roofY = (x, z) => { const k = smooth(.15, .5, x); return TW(x + .118 * k * (z / .7) ** 2) - .095 * z * z * (1 - k * .75); };
const SG = (x, y) => { // 側面ガラス面のz
  const d = Math.max(0, y - 1.32); return .805 - .3 * d - .24 * d * d - .012 * smooth(-.2, -1.1, x) - .01 * smooth(.6, 1.1, x);
};
const sideZ = (x, y) => y < 1.32 ? Math.min(bodyZ(x, y), 9) - (.012 * smooth(-.2, -1.1, x) + .01 * smooth(.6, 1.1, x)) * smooth(1.2, 1.32, y) : SG(x, y);
const xRear = y => -1.137 + Math.max(0, y - 1.31) * .112; // キャビン後端は上ほど前
function cabSection(x) { // 断面: 側面の下端→屋根中央。[y,z]の列(個数一定)
  let z = .65, y = 1.6; for (let i = 0; i < 40; i++) { y = roofY(x, z); z = lerp(z, SG(x, y), .7); }
  const yb = 1.2, h = clamp((y - yb) * .5, .004, .045), w = lerp(.085, .035, smooth(.25, .6, x)), out = [];
  const A = [y - h, SG(x, y - h)], B = [roofY(x, z - w), z - w], C = [y, z];
  for (let i = 0; i <= 26; i++) { const q = lerp(yb, y - h, i / 26); out.push([q, sideZ(x, q)]); }
  for (let i = 1; i < 6; i++) { const t = i / 6, k = 1 - t; out.push([k * k * A[0] + 2 * k * t * C[0] + t * t * B[0], k * k * A[1] + 2 * k * t * C[1] + t * t * B[1]]); }
  for (let i = 0; i <= 17; i++) { const q = (z - w) * (1 - i / 17); out.push([roofY(x, q), q]); }
  return out;
}

// 窓・ドアの輪郭（横から見た x,y）
const DF = [[-.108, 1.734], [.094, 1.725], [.29, 1.706], [.398, 1.676], [.506, 1.625], [.646, 1.542], [.846, 1.411], [.924, 1.346], [.965, 1.285], [.99, 1.21], [1.002, 1.133], [1, .923], [.977, .64], [.964, .564], [.95, .539], [.928, .524], [.871, .515], [-.102, .531], [-.095, .682], [-.109, .806], [-.097, .978], [-.097, 1.079]];
const DR = [[-.108, 1.734], [-.474, 1.741], [-.8, 1.738], [-.969, 1.726], [-.994, 1.708], [-1.009, 1.655], [-1.022, 1.485], [-1.024, 1.292], [-1.019, 1.227], [-.995, 1.09], [-.89, .596], [-.871, .569], [-.837, .553], [-.713, .545], [-.102, .531], [-.095, .682], [-.109, .806], [-.097, .978], [-.097, 1.079]];
const WF = smoothPoly([[.945, 1.291, .02], [.74, 1.455, .3], [.613, 1.542], [.494, 1.61], [.434, 1.64], [.356, 1.668], [.197, 1.693], [-.063, 1.708, .02], [-.018, 1.303, .01], [.72, 1.262]]);
const WR = smoothPoly([[-.184, 1.313, .02], [-.197, 1.716, .03], [-.915, 1.714, .05], [-.935, 1.436, .05], [-.719, 1.361], [-.586, 1.33], [-.469, 1.314]]);
const DLO = smoothPoly([[.985, 1.268, .01], [.76, 1.462, .3], [.613, 1.56], [.494, 1.63], [.42, 1.66], [.34, 1.688], [.197, 1.711], [-.1, 1.724], [-.6, 1.731], [-.93, 1.728, .06], [-.954, 1.418, .05], [-.735, 1.344], [-.59, 1.312], [-.469, 1.296], [-.1, 1.284], [.72, 1.245]]);
const WS = smoothPoly([[-.4, 1.7165], [0, 1.7165], [.324, 1.709], [.62, 1.69, .03], [.667, 1.567], [.717, 1.395], [.726, 1.29, .02], [0, 1.26], [-.4, 1.26]]); // フロントガラス(z,y)
const inset = f => (x, y, z) => f(x, y);

export function buildBody() {
  const G = {}, doorF = poly(DF), doorR = poly(DR), winF = poly(WF), winR = poly(WR), dlo = poly(DLO), ws = poly(WS), hoodOut = poly(new THREE.CatmullRomCurve3(HOUT.map(p => v3(p[0], p[1], 0)), false, 'centripetal').getPoints(90).map(p => [p.x, p.y]));
  const S_ = f => (x, y) => f(x, y);
  // --- 前フェンダー ---
  const seamF = poly([[2.0, .2], [2.0, .95], [1.988, 1.05], [1.925, 1.13], [1.9, 1.4], [.5, 1.4], [.5, .2]]);
  const fTop = (x, y) => HE(x) - .003 - y;
  const fend = skin(range(.93, 2.12, .0155), range(.4, 1.34, .0145), (s, y) => shell(s, y));
  const fSide = both((x, y) => -doorF(x, y) - GAP * 2, not(archF), seamF, (x, y) => x > 1.166 ? fTop(x, y) : 1.303 - .13 * (1.166 - x) - y, (x, y) => y - (.44 + smooth(1.05, .95, x) * .02));
  G.fender = cut(fend, fSide, { depth: .022 });
  // --- ドア（下半分） ---
  const lower = skin(range(-1.16, 1.06, .0185), range(.4, 1.215, .0145), (s, y) => shell(s, y));
  const cabU = [...range(1.23, .95, .02), ...range(.94, .25, .0172), ...range(.225, -1.0, .035), ...range(-1.02, -1.137, .0117)];
  const secs = new Map(), sec = x => { let q = secs.get(x); if (!q) secs.set(x, q = cabSection(x)); return q; };
  const nT = cabSection(0).length, tix = Array.from({ length: nT }, (_, i) => i);
  const shear = (x, y) => x < -.85 ? x + smooth(-.85, -1.137, x) * Math.max(0, y - 1.31) * .112 : x;
  const cab = skin(cabU, tix, (x, i) => { const q = sec(x)[i]; return [shear(x, q[0]), q[0], q[1]]; }, true);
  const upper = (x, y) => y - 1.2;
  const isWS = (x, y, z) => x > .22 ? ws(z, y) : -1;
  const holeF = both(winF), holeR = both(winR);
  const doorCut = (d, o) => both(grow(S_(d), -GAP), not(grow(S_(dlo), -.001)));
  G.doorF = merge([cut(lower, both(grow(S_(doorF), -GAP), (x, y) => 1.2 - y), { depth: .02 }), cut(cab, doorCut(doorF), { depth: .02 })]);
  G.doorR = merge([cut(lower, both(grow(S_(doorR), -GAP), (x, y) => 1.2 - y), { depth: .02 }), cut(cab, doorCut(doorR), { depth: .02 })]);
  // --- キャビンの残り（ピラー・屋根・ドア後ろ） ---
  const notDoor = both(not(grow(S_(doorF), GAP)), not(grow(S_(doorR), GAP)));
  G.cab = merge([
    cut(cab, both((x, y, z) => z > .5 ? notDoor(x, y) : 1, not(isWS), (x, y, z) => z > .5 ? -dlo(x, y) : 1, (x, y) => x > .99 ? y - (1.306 - .13 * (1.166 - x) + .003) : 1, (x, y) => 1.19 - x), { depth: .02 }),
    cut(lower, both(notDoor, (x, y) => 1.2 - y, (x, y) => -.9 - x > -2 ? 1 : 1, not(archR), (x, y) => .95 - x, (x, y) => y - .445, (x, y) => gapLine(x, y) - GAP), { depth: .02 }),
  ]);
  // キャビン後面
  const endSec = sec(cabU[cabU.length - 1]), R = .035, outl = endSec.map((p, i) => { const a = endSec[Math.max(0, i - 1)], b = endSec[Math.min(nT - 1, i + 1)], dy = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dy, dz); return [p[0], p[1], dz / l * -1, dy / l]; });
  const corner = skin(range(0, 1, 1 / 6), tix, (a, i) => { const [y, z, ny, nz] = outl[i], t = a * Math.PI / 2, x = xRear(y) - R * Math.sin(t), k = R * (1 - Math.cos(t)); return [x, y - ny * k, z - nz * k]; }, true);
  const inn = outl.map(([y, z, ny, nz]) => [z - nz * R, y - ny * R]);
  const backPoly = [...inn, [-.3, inn[nT - 1][1]], [-.3, 1.0], [inn[0][0], 1.0]];
  const back = skin(range(0, .85, .025), range(1.0, 1.8, .025), (z, y) => [xRear(y) - R - .012 * (1 - (z / .7) ** 2), y, z]);
  const bw = poly(smoothPoly([[-.4, 1.665], [0, 1.665], [.56, 1.645, .06], [.62, 1.355, .06], [0, 1.345], [-.4, 1.345]])), bwIn = grow(S_(bw), -.022);
  G.cabBack = merge([cut(corner, null, { rim: false }), cut(back, both((x, y, z) => poly(backPoly)(z, y), (x, y, z) => -bw(z, y)), { depth: .015 })]);
  G.glassBack = cut(back, (x, y, z) => bw(z, y) - .001, { lift: .001, depth: .004 });
  // --- 窓 ---
  G.pillarTrim = merge([cut(cab, both(S_(dlo), not(grow(S_(winF), -.001)), not(grow(S_(winR), -.001)), (x, y) => doorF(x, y) - GAP, (x, y, z) => z - .45), { lift: -.002, depth: .012 }), cut(cab, both(S_(dlo), not(grow(S_(winR), -.001)), (x, y) => -doorF(x, y) - GAP, (x, y, z) => z - .45), { lift: -.002, depth: .012 })]);
  G.glassF = cut(cab, both(S_(winF), (x, y, z) => z - .45), { lift: -.008, rim: false });
  G.glassR = cut(cab, both(S_(winR), (x, y, z) => z - .45), { lift: -.008, rim: false });
  const wsIn = grow(isWS, -.028);
  G.windshield = cut(cab, both(wsIn, (x, y) => 1.2 - x), { lift: -.003, rim: false });
  G.wsFrame = cut(cab, both(grow(isWS, -.003), not(wsIn), (x, y) => 1.2 - x), { lift: -.003, depth: .012 });
  // 室内側の内張り
  const cabIn = skin([...range(1.15, .25, .05), ...range(.2, -1.1, .1)], tix, (x, i) => { const q = sec(x)[i]; return [shear(x, q[0]), q[0], q[1]]; });
  G.lining = cut(cabIn, both(not(grow(isWS, -.03)), (x, y, z) => z > .5 ? -Math.max(winF(x, y), winR(x, y)) - .03 : 1), { lift: .026, rim: false });
  // ベルトライン(窓下)のモール
  const belt = []; for (const x of range(.965, -.94, .03)) { const yb = curve([[-.954, 1.43], [-.9, 1.408], [-.735, 1.352], [-.59, 1.318], [-.469, 1.303], [-.1, 1.29], [.72, 1.251], [.97, 1.262]])(x); belt.push(v3(x, yb, SG(x, Math.max(1.32, yb)) + (yb < 1.32 ? (1.32 - yb) * .42 : 0) + .002)); }
  G.beltTrim = sweep(belt, () => [[.0045, -.009], [.0075, -.006], [.0075, .005], [.004, .009], [-.008, .009], [-.008, -.009]], { up: v3(0, 1, 0) });
  // --- ボンネット ---
  const hood = skin(range(1.14, 2.372, .0165), range(0, .86, .016), (x, z) => [x, hoodY(x, z), z], true);
  G.hood = cut(hood, (x, y, z) => hoodOut(x, z) - .0025, { depth: .02, r: .004 });
  // --- 荷台の外板 ---
  const bedS = skin(range(-.97, SR + .74, .0165), range(.42, 1.372, .0148), (s, y) => shell(s, y), true);
  const lampZone = tailOut;
  G.bedSide = cut(bedS, both((x, y) => -gapLine(x, y) - GAP, not(archR), (x, y) => railY(x) - y, (x, y) => y - lerp(.53, .5, clamp((-2 - x) / .5)) - (x > -1.3 ? -.09 : 0), (x, y, z) => x < -2.3 ? -lampZone(x, y, z) : 1, (x, y, z) => x < -2.6 ? z - .703 : 1, bumperTop), { depth: .02 });
  // 荷台のふち（上面）
  const railPath = []; for (const s of range(-1.15, SR + .77, .03)) { const q = shell(s, 1.345); railPath.push([q[0], railY(q[0]), q[2]]); }
  const cap = []; for (const p of railPath) cap.push(p);
  G.bedRail = skinRail(cap);
  // --- 内側の暗い面（すき間から向こうが見えないように） ---
  const inner = skin(range(-1.1, 1.95, .05), range(.45, 1.2, .05), (s, y) => shell(s, y, -.028));
  G.innerShell = cut(inner, both(not(any(archF, archR)), (x, y) => x > 1.1 ? HE(x) - .035 - y : 1), { rim: false });
  for (const k of Object.keys(G)) G[k] = pair(G[k]);
  G.fuel = fuelLid();
  return G;
}
export const railY = x => 1.337 + clamp((-1.144 - x) / 1.55) * .026;
const gapLine = (x, y) => { // キャビンと荷台の境目。前側がプラス
  const gx = curve([[.4, -.99], [.485, -.993], [.523, -.998], [1.337, -1.144], [1.8, -1.226]])(y); return x - gx;
};
export const tailShape = poly(smoothPoly([[-2.487, .848], [-2.483, .875], [-2.513, .955, .05], [-2.523, 1.03], [-2.533, 1.238, .02], [-2.6, 1.27, .03], [-2.9, 1.278], [-2.9, .842]]));
export const tailOut = (x, y, z) => Math.min(tailShape(x, y), z - .7);
const bumperTop = (x, y) => x < -2.36 ? y - lerp(.5, .795, smooth(-2.44, -2.56, x)) : 1;

function skinRail(path) {
  const sect = [[0, 0], [-.012, .0055], [-.03, .007], [-.05, .006], [-.066, 0], [-.07, -.03]]; // [内側への距離, 高さ]
  const pos = [], idx = [], n = path.length, m = sect.length;
  for (let i = 0; i < n; i++) { const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, nx = dz / l, nz = -dx / l; for (const [d, h] of sect) pos.push(path[i][0] - nx * -d * -1, path[i][1] + h - .001, path[i][2] + nz * d * 1); }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + 1, c = a + m + 1, d = a + m; idx.push(a, c, d, a, b, c); }
  return geo(pos, null, idx);
}
function fuelLid() { // 給油口（左側）
  const S = skin(range(-1.16, -1.56, .01), range(1.02, 1.28, .01), (s, y) => shell(s, y, .0015), true);
  const r = poly(smoothPoly([[-1.197, 1.243, .02], [-1.202, 1.07, .02], [-1.515, 1.083, .02], [-1.522, 1.246, .02]]));
  return { lid: mirror(cut(S, (x, y) => r(x, y) - .002, { depth: .004, r: .001 })), seam: mirror(cut(S, both((x, y) => r(x, y) + .001, (x, y) => .0022 - r(x, y)), { lift: -.0008, rim: false })) };
}
