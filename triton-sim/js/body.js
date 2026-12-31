// body.js — 車体の外板とガラス
// 寸法は三菱自動車が公開している外観図(GSR・全長5360/全幅1930/全高1815/ホイールベース3130mm)から読み取った値を基準にした近似。
import * as THREE from '../vendor/three.module.min.js';
import { detail, curve, lerp, clamp, smooth, smin, smax, band, insetPoly, poly, ray, both, any, not, grow, smoothPoly, outline, skin, range, cut, merge, mirror, pair, at, rbox, sweep, v3, geo, shade } from './mesh.js';

export const AXF = 1.565, AXR = -1.565; // 前後の車軸位置
export const GAP = .0034, GAPB = .0062; // パネルのすき間の半分 / キャビンと荷台の間は太い

// ---- 上から見た車体の外形線。中央(x=0)から前へ/後ろへの道のり s で位置を表す ----
function track(pts) {
  const c = new THREE.CatmullRomCurve3(pts.map(p => v3(p[0], 0, p[1])), false, 'centripetal'), n = 900, P = c.getPoints(n), L = [0];
  for (let i = 1; i <= n; i++) L.push(L[i - 1] + P[i].distanceTo(P[i - 1]));
  return { len: L[n], at(s) { s = clamp(s, 0, L[n]); let a = 0, b = n; while (b - a > 1) { const m = (a + b) >> 1; L[m] <= s ? a = m : b = m; } const t = (s - L[a]) / (L[b] - L[a] || 1), p = P[a], q = P[b], i0 = Math.max(0, a - 3), i1 = Math.min(n, b + 3), dx = P[i1].x - P[i0].x, dz = P[i1].z - P[i0].z, l = Math.hypot(dx, dz); return [lerp(p.x, q.x, t), lerp(p.z, q.z, t), dx / l, dz / l]; } };
}
const FT = track([[0, .918], [.5, .918], [1, .917], [1.5, .9155], [1.75, .913], [1.92, .905], [2.05, .885], [2.15, .85], [2.235, .79], [2.3, .7], [2.345, .59], [2.372, .46], [2.388, .3], [2.396, .15], [2.4, 0]]);
const RT = track([[0, .918], [-.5, .9175], [-1, .917], [-1.6, .916], [-2.1, .915], [-2.4, .9125], [-2.55, .9075], [-2.63, .8965], [-2.69, .874], [-2.727, .838], [-2.745, .79], [-2.7525, .72], [-2.757, .6], [-2.765, .3], [-2.767, 0]]);
// 後バンパー: 上から見た線と、横から見た角の形
export const RBUMP = track([[-2.2, .9], [-2.4, .9135], [-2.5, .919], [-2.6, .922], [-2.68, .914], [-2.74, .894], [-2.79, .861], [-2.822, .82], [-2.836, .772], [-2.8393, .72], [-2.8395, .5], [-2.8395, 0]]);
export const RBUMP_SIDE = poly(outline([[-2.4935, .505, 0], [-2.4925, .56], [-2.496, .604, .016], [-2.6, .77], [-2.622, .7885], [-2.652, .796], [-2.75, .802, 0], [-3, .802, 0], [-3, .505, 0]]));
const BPR = curve([[.49, -.13], [.51, -.075], [.525, -.045], [.54, -.025], [.56, -.012], [.59, -.004], [.62, -.001], [.65, 0], [.722, 0], [.73, -.0015], [.76, -.0045], [.785, -.007], [.795, -.0085], [.803, -.012]]), BPS = curve([[.49, -.2], [.505, -.135], [.513, -.108], [.525, -.082], [.548, -.051], [.575, -.031], [.608, -.0145], [.64, -.005], [.68, -.001], [.72, 0], [.765, -.004], [.785, -.0075], [.795, -.011], [.803, -.016]]);
export const rbump = (s, y, add = 0) => { const q = RBUMP.at(s), w = clamp(-q[3]) ** 2, o = lerp(BPS(y), BPR(y), w) + add; return [q[0] + q[3] * o, y, q[1] - q[2] * o]; };
export const SF = FT.len, SR = -RT.len;

// ---- 断面（高さごとの出入り） ----
const PC = curve([[.4, -.1], [.46, -.078], [.5, -.06], [.56, -.033], [.62, -.011], [.66, 0], [.7, .005], [.78, .005], [.86, .001], [.9, .0005], [.93, -.0004], [.96, -.0018], [1.0, -.005], [1.04, -.0099], [1.075, -.0163], [1.105, -.0243], [1.15, -.0405], [1.2, -.061], [1.26, -.0895], [1.32, -.112], [1.4, -.14]]); // 胴の面はわずかに丸い
const PF = curve([[.4, -.06], [.5, -.03], [.6, -.008], [.7, 0], [.88, 0], [.95, -.0008], [1.0, -.002], [1.05, -.0042], [1.09, -.0068], [1.13, -.0105]]), PG = curve([[1.04, -.0036], [1.07, -.0056], [1.09, -.0085], [1.105, -.0125], [1.125, -.0205], [1.15, -.0325], [1.175, -.0455], [1.218, -.067], [1.272, -.092], [1.32, -.117], [1.4, -.15]]); // 前フェンダーの側面と、肩から上
// 前フェンダーの肩にある細長いくぼみ。下は鋭い折れ目、上はゆるい稜線で、後ろはドアの手前の一点に閉じる（外観図の2本の線と実車写真から）
export const keelY = curve([[1.03, 1.1055], [1.155, 1.108], [1.3, 1.103], [1.5, 1.094], [1.7, 1.083], [1.85, 1.073], [1.95, 1.055], [2.1, 1.045]]), ridgeY = curve([[1.05, 1.108], [1.1, 1.126], [1.15, 1.146], [1.2, 1.1585], [1.25, 1.165], [1.3, 1.1665], [1.41, 1.1635], [1.5, 1.1585], [1.7, 1.15], [1.85, 1.118], [1.94, 1.06]]);
function fenderP(s, y) { const a = keelY(s), b = ridgeY(s); if (y <= a) return PF(y); if (y >= b) return PG(y); const t = (y - a) / (b - a); return lerp(PF(a), PG(b), t) - .0095 * smooth(1.06, 1.2, s) * smooth(1.94, 1.7, s) * t ** .55 * (1 - t) ** 1.3 / .325; }
const PN = curve([[.36, -.03], [.5, -.01], [.56, -.003], [.62, 0], [1.05, 0], [1.078, -.005], [1.1, -.0125], [1.135, -.029], [1.16, -.046], [1.2, -.075], [1.3, -.12]]); // 前の角
const PI = curve([[.36, -.03], [.5, -.01], [.56, -.003], [.62, 0], [1, 0], [1.025, -.004], [1.05, -.021], [1.076, -.043], [1.09, -.0495], [1.14, -.0535], [1.3, -.13]]); // 顔の面。上の細い灯火は奥まる
const PB = curve([[.4, -.075], [.5, -.046], [.56, -.028], [.62, -.015], [.72, -.004], [.82, 0], [.88, 0], [.94, -.0012], [1, -.0042], [1.06, -.0098], [1.12, -.0192], [1.2, -.0368], [1.255, -.0505], [1.272, -.057], [1.29, -.068], [1.31, -.077], [1.345, -.092], [1.3625, -.1], [1.4, -.115]]);
// あおりの端・テールランプの後ろ面（横から見た線）
export const tailX = curve([[.795, -2.7445], [.805, -2.744], [.84, -2.7385], [.855, -2.74], [.9, -2.7505], [.95, -2.752], [1.05, -2.753], [1.15, -2.7505], [1.2, -2.7475], [1.25, -2.7425], [1.28, -2.738], [1.3, -2.733], [1.32, -2.724], [1.355, -2.705], [1.3625, -2.7], [1.4, -2.68]]);
const over = (t, k) => t <= -k ? 0 : t >= k ? t : (t + k) ** 2 / (4 * k); // 0から先だけ伸びる（角は丸い）
const tuckY = curve([[1.9, .4], [2, .42], [2.1, .46], [2.2, .527], [2.27, .541], [2.6, .545]]); // バンパー角の下のしぼり込みが始まる高さ

// ホイールアーチの開口（外観図から）
export const FO = [[1.092, .2], [1.101, .317], [1.122, .539], [1.173, .687], [1.226, .811], [1.259, .85], [1.297, .876], [1.343, .892], [1.396, .9], [1.573, .901], [1.757, .891], [1.817, .88], [1.866, .859], [1.904, .826], [1.932, .78], [1.989, .611], [2.021, .431], [2.024, .2]];
export const RO = [[-1.06, .2], [-1.074, .473], [-1.099, .643], [-1.136, .781], [-1.152, .818], [-1.186, .87], [-1.206, .891], [-1.256, .922], [-1.321, .941], [-1.452, .953], [-1.611, .957], [-1.747, .952], [-1.78, .947], [-1.832, .928], [-1.87, .899], [-1.908, .846], [-1.979, .613], [-2.017, .416], [-2.03, .2]];
export const FOS = outline(FO.map((p, i, a) => i && i < a.length - 1 ? p : [...p, 0]), 4), ROS = outline(RO.map((p, i, a) => i && i < a.length - 1 ? p : [...p, 0]), 4); // 点の間をなめらかにつないだ線
function dome(P, cx, cy) { // 中心からの角度で縁までの長さを引く（なめらかで、何十万回呼んでも軽い）
  const n = 900, R = new Float64Array(n + 2), C = new Float64Array(n + 2), st = Math.PI * 2 / n; for (let i = 0; i <= n + 1; i++) R[i] = ray(P, cx, cy, i * st - Math.PI);
  for (let i = 0; i <= n + 1; i++) { const a = R[(i + n - 1) % n], b = R[(i + 1) % n]; C[i] = R[i] / Math.hypot(R[i], (b - a) / (2 * st)); }
  const F = (x, y) => { const dx = x - cx, dy = y - cy, t = (Math.atan2(dy, dx) + Math.PI) / st, i = Math.min(n, t | 0), f = t - i; return (lerp(R[i], R[i + 1], f) - Math.sqrt(dx * dx + dy * dy)) * lerp(C[i], C[i + 1], f); };
  F.out = (a, d) => { const t = ((a + Math.PI) / (Math.PI * 2) % 1 + 1) % 1 * n, i = t | 0, f = t - i, r = lerp(R[i], R[i + 1], f) + d / lerp(C[i], C[i + 1], f); return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; }; return F; // 開口からdだけ外の点
}
export const archF = dome(FOS, 1.56, .5), archR = dome(ROS, -1.55, .5);
export const arch = (x, y) => x > 0 ? archF(x, y) : archR(x, y); // 開口の内側がプラス

// ドアの折れ線（外観図と実車写真から）。上の線の下は一段引っこみ、その下に傾いた棚が張り出して、いちばん外の鋭い線になる。そこから下は内へしぼる
export const edgeLo = x => .6618 + (.66 - x) * .0238; // 鋭い線の高さ
const SHELF = .083, soft = t => Math.max(0, 1 - over(1 - t, .14));
function doors(x, y, o) {
  const w = smooth(1.085, 1.0, x) * smooth(-1.02, -.93, x); if (!w || y > 1.12) return o;
  const e = edgeLo(x), u = y - e, h = SHELF * soft((1.0 - x) / .19) * soft((x + .9) / .3), g = Math.max(u, h), v = e + g;
  const lo = g - .1262, di = (v - .792) * .683 - (x - .69) * .73, k = .05, q = clamp(.5 + .5 * (di - lo) / k), d = lerp(di, lo, q) - k * q * (1 - q); // 内側の面のふちまでの距離（角はなめらかに）
  const r = clamp(over(-d, lerp(.0012, .015, smooth(.92, .99, v))) / lerp(.034, .06, smooth(.6, .85, x))), wall = lerp(.001, PC(v), smooth(.86, 1.0, v)) - .0125 * r * (2 - r) * smooth(1.04, .84, x) * smooth(-.98, -.78, x) * smooth(1.09, .93, v);
  return lerp(o, u >= 0 ? wall + .34 * over(h - u, .005) * smooth(0, .012, h) : wall + .34 * h - .38 * over(-u, .002), w);
}
// 後輪の後ろの棚（荷台の側面からテールランプの下へ）
const bedLo = x => .735 + (-2.09 - Math.min(x, -2.09)) * .0686;
function quarter(x, y, o) { const w = smooth(-1.95, -2.05, x) * smooth(-2.7, -2.58, x); if (!w || y > .88) return o; const u = y - bedLo(x), E = .027 * smooth(-2.74, -2.16, x), k = E * over(1 - u / .118, .05); return lerp(o, u >= 0 ? Math.max(o, k) : E - .28 * over(-u, .002), w); } // o: アーチの張り出しを足した値
const gapX = curve([[.4, -.99], [.485, -.993], [.523, -.998], [.93, -1.0695], [1.337, -1.1335], [1.8, -1.207]]); // キャビンと荷台の境目
const haunch = curve([[-1.2, 1.2625], [-.95, 1.256], [-.8, 1.24], [-.65, 1.195], [-.54, 1.15], [-.4, 1.1]]); // 後ドアから荷台へつながる肩の線
export function profile(s, y, bed) {
  let o;
  if (s > 0) {
    o = lerp(PC(y), fenderP(s, y), smooth(1.02, 1.19, s)); if (s > 1.86) o = lerp(o, lerp(PN(y), PI(y), smooth(2.2, 2.6, s)), smooth(1.86, 2.1, s)) + .046 * smooth(2.12, 2.42, s) * smooth(.7286, .706, y) - 1.4 * over(tuckY(s) - y, .02) * smooth(1.95, 2.12, s);
  } else if (bed) { const w = smooth(-2.62, -2.84, s); o = PB(y); if (w) o = lerp(o, y < .8 ? -.009 : -2.753 - tailX(y), w); }
  else { const w = smooth(-.5, -1.04, s); o = PC(y); if (w) { const h = haunch(s); o = lerp(o, PB(y), w * smooth(h + .034, h - .006, y)); } }
  return bed ? o : doors(s, y, o);
}
const ramp = t => t <= -.12 ? 0 : t < .12 ? (t + .12) ** 2 / .48 : t <= .88 ? t : t < 1.12 ? 1 - (1.12 - t) ** 2 / .48 : 1;
const flare = (x, y) => .016 * ramp((.1 + arch(x, y)) / .018); // アーチの縁は、開口から8〜10cmの所で一段張り出す
export const flareSoft = (x, y) => .019 * ramp((.165 + arch(x, y)) / .078); // 樹脂モールの下地に使うゆるい張り出し
// 車体の外面: s=道のり, y=高さ, add=外側への上乗せ, fl=アーチの段を付けるか
export function shell(s, y, add = 0, bed = s < gapX(y), fl = true) {
  const q = (s >= 0 ? FT : RT).at(Math.abs(s)), k = s >= 0 ? 1 : -1; let o = profile(s, y, bed) + (fl && Math.abs(s) < 2.3 && Math.abs(s) > .8 ? flare(q[0], y) : 0); if (bed) o = quarter(s, y, o); o += add;
  return [q[0] - k * q[3] * o, y, q[1] + k * q[2] * o]; // (dx,dz)に直角な外向き
}
export const bodyZ = (x, y) => shell(x, y)[2];
// アーチの縁の帯。格子を開口に沿わせるので、段の折れ目がくっきり通る
const sAt = x => { if (Math.abs(x) < 1.7) return x; const T = x > 0 ? FT : RT; let a = 1.6, b = 2.6; for (let i = 0; i < 22; i++) { const m = (a + b) / 2; Math.abs(T.at(m)[0]) < Math.abs(x) ? a = m : b = m; } return x > 0 ? a : -a; };
export const BANDW = .1285, notBand = (x, y) => -BANDW - arch(x, y), onBand = (x, y) => Math.abs(arch(x, y) + BANDW) < .002; // 帯の外側だけを選ぶ
export function archSkin(front, bed) {
  const D = front ? archF : archR, [a0, a1] = front ? [-.62, 3.78] : [-.62, 3.76], A = [a0]; let p = D.out(a0, .09), pt = null, acc = 0;
  for (let a = a0; a < a1; a += .004) { const q = D.out(a, .09), dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy); if (l < 1e-6) continue; const t = Math.atan2(dy, dx); acc += (l / .032 + (pt === null ? 0 : Math.abs(Math.atan2(Math.sin(t - pt), Math.cos(t - pt))) / .085)) / detail.q; pt = t; p = q; if (acc >= 1) { A.push(a); acc = 0; } } A.push(a1);
  return skin(A, [-.012, .002, .018, .045, .068, .0765, .0798, .0812, .0826, .0842, .088, .094, .0978, .0993, .1007, .1022, .106, .114, .1295], (a, d) => { const [x, y] = D.out(a, d); return shell(sAt(x), y, 0, bed); }, true);
}

// 外皮の上で、前から見た位置(z)や横から見た位置(x)にあたる道のりを探す
const seek = (k, up) => (v, y) => { let a = 1.85, b = SF; for (let i = 0; i < 26; i++) { const m = (a + b) / 2; shell(m, y)[k] > v === up ? b = m : a = m; } return (a + b) / 2; };
export const sZ = seek(2, false), sX = seek(0, true);

// ---- 灯火の輪郭。外皮の上の (道のり, 高さ) で持つので、前と横のどちらから見ても合う ----
const Z = (z, y, r) => r === undefined ? [sZ(z, y), y] : [sZ(z, y), y, r], X = (x, y, r) => r === undefined ? [sX(x, y), y] : [sX(x, y), y, r];
export const onFaceZ = Z, onFaceX = X;
const REAR = [X(2.19, .985), X(2.178, 1.012), X(2.15, 1.04), X(2.1, 1.067)]; // 灯火の後ろの縁（横から見た線）
export const STRIP_P = [Z(.425, 1.128), Z(.4732, 1.0763), Z(.55, 1.0825), Z(.63, 1.0889), Z(.7, 1.0945), Z(.76, 1.0993), Z(.8131, 1.1036), X(2.022, 1.108), X(1.928, 1.158), [1.93, 1.2], [SF - .3, 1.2]], STRIP = poly(STRIP_P); // 上の細い灯火
export const tailTip = (s, y) => STRIP(s, y);
export const FACE = poly(outline([[SF - .2, .7286, 0], Z(.8526, .7286, .004), Z(.848, .8129, .018), Z(.5763, .8129, .012), Z(.5763, .9046, .004), X(2.19, .9046, .008), ...REAR, X(2.022, 1.107, .001), [2.02, 1.25, 0], [SF - .2, 1.25, 0]])); // 黒い「C」の字と灯火をあわせた範囲
export const LAMP_P = outline([Z(.5795, .908, .006), X(2.194, .908, .008), X(2.194, .985), X(2.1823, 1.0125), X(2.155, 1.0408), X(2.1215, 1.0605, .006), X(2.1165, 1.0735, .006), Z(.8, 1.0735), Z(.7, 1.0635), Z(.607, 1.0525, .03), Z(.5795, 1.02, .02)]), LAMP = poly(LAMP_P); // ヘッドライト

// ---- キャビンの側面 ----
const SG = (x, y) => { // 側面ガラス面のz
  const d = Math.max(0, y - 1.32); return .805 - .3 * d - .24 * d * d - .012 * smooth(-.2, -1.1, x) - .01 * smooth(.6, 1.1, x);
};
const cabZ = (x, y) => shell(x, y, 0, false)[2];
const sideZ = (x, y) => y < 1.32 ? cabZ(x, y) - (.012 * smooth(-.2, -1.1, x) + .01 * smooth(.6, 1.1, x)) * smooth(1.2, 1.32, y) : SG(x, y);
const fendAt = (s, y) => { const q = shell(s, y); if (y > 1.2 && s < 1.4) q[2] -= (cabZ(s, y) - sideZ(s, y)) * smooth(1.4, 1.25, s); return q; }; // 前フェンダーの面。上の後ろはキャビンの側面へつなぐ

// ---- ボンネット ----
export const HE = curve([[1.12, 1.312], [1.166, 1.302], [1.2, 1.272], [1.29, 1.221], [1.357, 1.195], [1.414, 1.179], [1.5, 1.1715], [1.7, 1.1675], [1.93, 1.161], [2.1, 1.1555], [2.4, 1.146]]); // 横から見た合わせ目の高さ
const HF = curve([[0, 1.132], [.3, 1.132], [.45, 1.133], [.6, 1.1375], [.74, 1.147], [.8, 1.152], [.87, 1.1565]]); // 前から見た合わせ目の高さ
export const edgeY = (x, z) => x < 2.02 ? HE(x) : lerp(HE(x), HF(Math.abs(z)), smooth(2.02, 2.2, x));
export const EDGE = (() => { const P = range(1.2, SF, .017).map(s => { let y = 1.15, q; for (let i = 0; i < 9; i++) { q = fendAt(s, y); y = edgeY(q[0], q[2]); } return [q[0], q[2], y]; }); for (let k = 0; k < 3; k++) { const Q = P.map(p => [...p]); for (let i = 1; i < P.length - 1; i++) for (let c = 0; c < 3; c++) P[i][c] = (Q[i - 1][c] + 2 * Q[i][c] + Q[i + 1][c]) / 4; } return P; })(); // 合わせ目 [x,z,y]。外皮の上を通るのですき間がそろう
const RIM = [[1.04, .782, 1.324], [1.12, .799, 1.312], [1.166, .8095, 1.302], ...EDGE]; // 高さを決める線は後ろへまっすぐ延ばす
const REARL = outline([[1.266, -.2, 0], [1.266, 0], [1.26, .3], [1.249, .5], [1.234, .6], [1.213, .662], [1.189, .714], [1.177, .734], [1.17, .75, .008], [1.1785, .784], [1.2, EDGE[0][1], 0]], 5);
const HOUT = [[EDGE.at(-1)[0], -.2], ...[...EDGE].reverse().map(p => [p[0], p[1]]), ...[...REARL].reverse().slice(1)];
export const hoodRear = curve([[0, 1.266], [.3, 1.26], [.5, 1.249], [.6, 1.234], [.662, 1.213], [.714, 1.189], [.734, 1.177], [.75, 1.17]]); // 後ろの縁
const cat = (a, b, c, d, t) => [.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t), .5 * (c - a + 2 * (2 * a - 5 * b + 4 * c - d) * t + 3 * (3 * b - a - 3 * c + d) * t * t), 2 * a - 5 * b + 4 * c - d + 3 * (3 * b - a - 3 * c + d) * t]; // 点を通るなめらかな曲線の値・傾き・曲がり
function nearEdge(x, z) { // 合わせ目（なめらかな曲線）までの距離（内側がプラス）と、いちばん近い所の高さ・前後位置
  let best = 1e9, u = 0; const n = RIM.length - 1; for (let i = 0; i < n; i++) { const a = RIM[i], b = RIM[i + 1], ex = b[0] - a[0], ez = b[1] - a[1], t = clamp(((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez)), dx = x - a[0] - ex * t, dz = z - a[1] - ez * t, d = dx * dx + dz * dz; if (d < best) { best = d; u = i + t; } }
  let X, Z, i, t; const at_ = v => { i = Math.min(n - 1, v | 0); t = v - i; const a = RIM[Math.max(0, i - 1)], b = RIM[i], c = RIM[i + 1], d = RIM[Math.min(n, i + 2)]; X = cat(a[0], b[0], c[0], d[0], t); Z = cat(a[1], b[1], c[1], d[1], t); return [a, b, c, d]; };
  for (let k = 0; k < 4; k++) { at_(u); const dx = X[0] - x, dz = Z[0] - z, g = dx * X[1] + dz * Z[1], h = X[1] * X[1] + Z[1] * Z[1], w = h + dx * X[2] + dz * Z[2]; u = clamp(u - g / Math.max(w, h * .3), 0, n - 1e-6); }
  const [a, b, c, d] = at_(u), dx = x - X[0], dz = z - Z[0], side = X[1] * dz - Z[1] * dx; return [Math.hypot(dx, dz) * (side > 0 ? -1 : 1), cat(a[2], b[2], c[2], d[2], t)[0], X[0]];
}
const TOP = curve([[1.1, 1.325], [1.27, 1.324], [1.5, 1.311], [1.8, 1.289], [2, 1.269], [2.1, 1.2535], [2.2, 1.233], [2.3, 1.206], [2.42, 1.165]]); // 中央の高さ
const LA = curve([[1.15, .5], [1.5, .487], [1.9, .47], [2.2, .449], [2.4, .436]]), LB = curve([[1.15, .628], [1.5, .612], [1.8, .595], [1.95, .574], [2.05, .54], [2.15, .505], [2.4, .47]]); // 中央の盛り上がりの縁 / その脇の谷
const MA = curve([[1.15, .03], [1.2, .06], [1.3, .15], [1.5, .235], [1.8, .25], [2, .24], [2.1, .2], [2.2, .22], [2.25, .29], [2.35, .34], [2.4, .34]]), MB = curve([[1.15, .085], [1.2, .085], [1.3, .085], [1.5, .093], [1.8, .062], [1.95, .078], [2.05, .125], [2.12, .165], [2.2, .18], [2.25, .16], [2.35, .12], [2.4, .1]]); // 盛り上がりの脇の傾き / 谷から外側の稜線までの傾き
const RISE = curve([[1.1, .012], [1.2, .029], [1.25, .054], [1.3, .066], [1.35, .075], [1.5, .078], [1.9, .069], [2, .065], [2.1, .06], [2.2, .054], [2.4, .056]]), ROLL = curve([[0, 0], [.02, .32], [.045, .64], [.07, .86], [.095, 1.04], [.16, 1.5], [.3, 2.4], [.6, 4.2], [2, 12]]); // 縁から折れ目までの立ち上がり
export function hoodY(x, z) {
  z = Math.abs(z); const t = TOP(x) - .014, za = LA(x), zb = LB(x), ma = MA(x), mb = MB(x), [d, ye, px] = nearEdge(x, z);
  const bulge = smin(t + .014 * (1 - (z / za) ** 2), t - ma * (z - za), .0014), side = t - ma * (zb - za) - mb * (Math.max(z, za) - zb);
  return smin(smax(bulge, side, .0045), ye + RISE(px) * (d < 0 ? 16 * d : ROLL(d)) - .011 * (1 - Math.exp(-over(z - za, .006) / .055)) * smooth(0, .05, d) * smooth(2.02, 2.2, x), lerp(.0045, .014, smooth(2.1, 2.3, x)));
}

// ---- キャビン（ガラスと屋根） ----
const TW = curve([[-1.2, 1.74], [-1.1, 1.758], [-1.05, 1.776], [-.95, 1.789], [-.7, 1.797], [-.3, 1.797], [.05, 1.791], [.2, 1.783], [.305, 1.773], [.36, 1.763], [.43, 1.746], [.5, 1.7235], [.62, 1.67], [.802, 1.565], [.985, 1.45], [1.188, 1.306], [1.3, 1.225], [1.6, 1]]);
const SWEEP = curve([[.7, .118], [.85, .096], [1, .062], [1.1, .032], [1.2, .006], [1.3, 0]]);
export const roofY = (x, z) => { const k = smooth(.15, .5, x); return TW(x + SWEEP(x) * k * (z / .7) ** 2) - .095 * z * z * (1 - k * .75); }; // 裾ほどまわり込みが浅い
const xRear = y => -1.137 + Math.max(0, y - 1.31) * .112; // キャビン後端は上ほど前
const ROWS = [...range(0, .16, .032), ...range(.2, 1, .0471)]; // 肩の線のあたりは細かく
function cabSection(x) { // 断面: 側面の下端→屋根中央。[y,z]の列(個数一定)
  let z = .65, y = 1.6; for (let i = 0; i < 40; i++) { y = roofY(x, z); z = lerp(z, sideZ(x, y), .7); }
  const yb = 1.2, h = clamp((y - yb) * .5, .004, .045), w = lerp(.085, .035, smooth(.25, .6, x)), out = [];
  const A = [y - h, sideZ(x, y - h)], B = [roofY(x, z - w), z - w], C = [y, z];
  for (const t of ROWS) { const q = lerp(yb, y - h, t); out.push([q, sideZ(x, q)]); }
  for (let i = 1; i < 6; i++) { const t = i / 6, k = 1 - t; out.push([k * k * A[0] + 2 * k * t * C[0] + t * t * B[0], k * k * A[1] + 2 * k * t * C[1] + t * t * B[1]]); }
  for (let i = 0; i <= 17; i++) { const q = (z - w) * (1 - i / 17); out.push([roofY(x, q), q]); }
  return out;
}

// 窓・ドアの輪郭（横から見た x,y）。[x,y]は曲線が通る点、[x,y,r]は角
const DF = outline([[-.108, 1.734, .012], [.094, 1.725], [.29, 1.706], [.398, 1.676], [.506, 1.625], [.646, 1.542], [.846, 1.411], [.924, 1.346], [.965, 1.285], [.99, 1.21], [1.002, 1.133], [1, .923], [.977, .64], [.964, .564], [.95, .539], [.928, .524], [.871, .5155], [.7, .5165], [.3, .523], [-.102, .531, .012]]);
const DR = outline([[-.108, 1.734, .012], [-.102, .531, .012], [-.4, .5375], [-.713, .545], [-.8, .549], [-.837, .553], [-.871, .569], [-.89, .596], [-.92, .74], [-.995, 1.09], [-1.019, 1.227], [-1.024, 1.292], [-1.022, 1.485], [-1.009, 1.655], [-.994, 1.708], [-.969, 1.726], [-.9, 1.733], [-.8, 1.738], [-.474, 1.741], [-.3, 1.739]]);
const WF = outline([[-.06, 1.697, .022], [.1, 1.689], [.2, 1.68], [.3, 1.664], [.38, 1.642], [.46, 1.607], [.54, 1.566], [.63, 1.51], [.72, 1.449], [.805, 1.388, .012], [.765, 1.272, .012], [.4, 1.284], [-.018, 1.3, .012]]);
const WR = outline([[-.184, 1.312, .014], [-.197, 1.711, .022], [-.5, 1.713], [-.912, 1.71, .045], [-.935, 1.436, .05], [-.83, 1.394], [-.719, 1.361], [-.586, 1.33], [-.469, 1.3145], [-.3, 1.3125]]);
const DLO = outline([[.988, 1.262, .014], [.9, 1.345], [.805, 1.42], [.74, 1.47], [.613, 1.555], [.494, 1.626], [.42, 1.657], [.34, 1.684], [.197, 1.707], [-.1, 1.7205], [-.6, 1.7275], [-.8, 1.7265], [-.934, 1.7235, .05], [-.956, 1.42, .05], [-.86, 1.383], [-.735, 1.344], [-.59, 1.312], [-.469, 1.296], [-.1, 1.284], [.3, 1.268], [.72, 1.25]]);
const WS = outline([[-.4, 1.7165, 0], [0, 1.7165], [.324, 1.709], [.5, 1.6995], [.62, 1.69, .03], [.667, 1.567], [.717, 1.395], [.729, 1.3], [.728, 1.275, .02], [.4, 1.262], [0, 1.26], [-.4, 1.26, 0]]); // フロントガラス(z,y)
// 取っ手のくぼみ
export const HANDLES = [[.084, 1.13], [-.808, 1.153]];
const OVAL = outline([[-.138, 0], [-.129, .026], [-.09, .037], [0, .044], [.09, .037], [.129, .026], [.138, 0], [.129, -.026], [.08, -.034], [.045, -.047], [-.045, -.047], [-.08, -.034], [-.129, -.026]], 5);
const cups = HANDLES.map(([x, y]) => poly(OVAL.map(p => [p[0] + x, p[1] + y])));

const slant = (x, y) => y + (.66 - x) * .0238 * smooth(.47, .6, y) * smooth(1.02, .88, y); // 折れ線と同じ傾きで格子の横線をずらす
export function buildBody() {
  const G = {}, doorF = poly(DF), doorR = poly(DR), winF = poly(WF), winR = poly(WR), dlo = poly(DLO), ws = poly(WS), hoodOut = poly(HOUT);
  // --- 前フェンダー ---
  const fTop = (x, y, z) => x > 1.2 ? edgeY(x, z) - .0045 - y : 1, seamA = (x, y) => (y - 1.302 - (x - .955) * .447) * .913; // seamA: 前のピラーとフェンダーの境目
  const fendY = (x, t) => slant(x, t) + (keelY(x) - 1.1) * smooth(1, 1.085, t) * smooth(1.3, 1.115, t); // t=1.1 の横線を肩の折れ目に沿わせる
  const fend = skin(range(.93, 2.06, .0165), [...range(.4, .64, .024), .652, .658, .6618, .6656, .674, ...range(.692, .98, .0206), 1, 1.02, 1.04, 1.058, 1.073, 1.085, 1.093, 1.097, 1.0987, 1.1, 1.1013, 1.103, 1.106, 1.111, 1.118, 1.126, 1.135, 1.1445, 1.154, ...range(1.165, 1.34, .0135)], (s, t) => fendAt(s, fendY(s, t))), upper = (x, y) => Math.min(y - 1.21, 1.2145 - x); // upper: キャビンの側面から作る範囲
  const fEdge = both((x, y) => -doorF(x, y) - GAP * 2, (x, y) => seamF(x, y) - GAP, (x, y) => y - (.44 + smooth(1.05, .95, x) * .02)), fArch = archSkin(true), rim = { depth: .022, step: .0062 };
  const fLow = merge([cut(fend, both((x, y) => .0006 - upper(x, y), fEdge, notBand, (x, y, z, u, v) => -tailTip(u, fendY(u, v)) - .002, fTop), { ...rim, hi: (u, v) => v > 1.04 && v < 1.2 ? 4 : 6, join: (x, y) => Math.abs(upper(x, y)) < .003 || onBand(x, y) }), cut(fArch, both(fEdge, not(archF)), rim)]);
  // --- キャビンの側面。下端から屋根の中央までを1枚で作る ---
  const cabU = [...range(1.23, 1.03, .02), ...range(1.014, .846, .0168), .833, .82, .807, .794, .784, .775, .767, .761, .7565, .7536, .7506, .746, .738, .728, .716, .703, .69, ...range(.675, .25, .0172), ...range(.225, -1.0, .035), ...range(-1.02, -1.137, .0117)];
  const lean = (x, y) => x + .9356 * (clamp(y, .775, .96) - .86) * smooth(.4, .72, x) * smooth(1.1, .8, x) * smooth(.68, .775, y) * smooth(1.12, .97, y); // 前ドアの斜めの折れ線と同じ傾きで縦線をずらす
  const LOW = [.42, .45, .48, .51, .54, .57, .6, .63, .65, .6582, .6618, .6654, .674, .69, .71, .727, .738, .745, .752, .76, .77, .78, .7862, .79, .796, .807, .825, .85, .88, .915, .95, .985, 1.02, 1.05, 1.075, 1.095, 1.115, 1.135, 1.153, 1.17, 1.186]; // 格子の横線を折れ線に沿わせる
  const secs = new Map(), sec = x => { let q = secs.get(x); if (!q) secs.set(x, q = cabSection(x)); return q; };
  const nT = cabSection(0).length, tix = Array.from({ length: nT }, (_, i) => i), nL = LOW.length, six = Array.from({ length: nT + nL }, (_, i) => i);
  const shear = (x, y) => x < -.85 ? x + smooth(-.85, -1.137, x) * Math.max(0, y - 1.31) * .112 : x;
  const sideF = (u, i) => { const k = Math.min(six.length - 1, i | 0), f = i - k; if (f && k >= nL - 1) return null; // 屋根の側は点の間の式がない
    if (k >= nL) { const q = sec(u)[k - nL]; return [shear(u, q[0]), q[0], q[1]]; } const t = f ? lerp(LOW[k], LOW[k + 1], f) : LOW[k], x = lean(u, t), e = slant(x, t); return [shear(x, e), e, cabZ(x, e)]; };
  const side = skin(cabU, six, sideF, true);
  const isWS = (x, y, z) => x > .22 ? ws(z, y) : -1, out = (x, y, z) => z - .45; // 側面だけを選ぶ
  G.fender = merge([fLow, cut(side, both((x, y) => upper(x, y) + .0006, (x, y) => -doorF(x, y) - GAP * 2, (x, y, z) => -isWS(x, y, z), (x, y) => -seamA(x, y) - .0014, (x, y, z) => x > 1.2 ? fTop(x, y, z) : -hoodOut(x, z) - GAP * lerp(.5, 1, smooth(.8, .77, z)), (x, y, z) => z - .7), { depth: .016, join: (x, y) => Math.abs(upper(x, y)) < .003 })]);
  const atCup = (x, y) => Math.abs(Math.max(cups[0](x, y), cups[1](x, y))) < .002;
  const door = (d, c) => cut(side, both((x, y) => d(x, y) - GAP, (x, y) => -dlo(x, y) + .001, (x, y) => -c(x, y), out), { depth: .02, hi: (u, i) => i > 25 && u > .72 ? 3 : 6, step: .0062, join: (x, y) => atCup(x, y) || Math.abs(dlo(x, y)) < .003 });
  G.doorF = door(doorF, cups[0]); G.doorR = door(doorR, cups[1]);
  G.cup = merge(cups.map((c, i) => shade(cut(skin(range(HANDLES[i][0] + .147, HANDLES[i][0] - .147, .007), range(HANDLES[i][1] - .056, HANDLES[i][1] + .053, .0055), (s, y) => shell(s, y, -.0004 - .023 * smooth(-.002, .034, c(s, y)), false), true), (x, y) => c(x, y) + .0025, { rim: false }), (x, y) => 1 - .5 * smooth(0, .03, c(x, y)))));
  // --- キャビンの残り（ピラー・屋根・ドアの下と後ろ） ---
  const notDoor = (x, y, z) => z > .5 ? -Math.max(doorF(x, y), doorR(x, y)) - GAP : 1, pillarBase = (x, y) => Math.max(.93 - x, seamA(x, y) - .0014);
  G.cab = merge([cut(archSkin(false, false), both(notDoor, (x, y) => y - .445, not(archR), (x, y) => x - gapX(y) - GAPB), { depth: .024, step: .006 }), cut(side, both(notDoor, (x, y, z) => -isWS(x, y, z), (x, y, z) => z > .5 ? -dlo(x, y) : 1, pillarBase, x => 1.21 - x, (x, y) => y - .445, (x, y) => x > 0 ? 1 : notBand(x, y), (x, y) => Math.max(y - 1.337, x - gapX(y) - GAPB)), { depth: .024, join: (x, y, z) => (y > 1.336 && x < -1.05) || (z > .5 && Math.abs(dlo(x, y)) < .002) || (x < 0 && onBand(x, y)) })]);
  // キャビン後面
  const endSec = sec(cabU[cabU.length - 1]), R = .035, outl = endSec.map((p, i) => { const a = endSec[Math.max(0, i - 1)], b = endSec[Math.min(nT - 1, i + 1)], dy = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dy, dz); return [p[0], p[1], dz / l * -1, dy / l]; });
  const corner = skin(range(0, 1, 1 / 6), tix, (a, i) => { const [y, z, ny, nz] = outl[i], t = a * Math.PI / 2, x = xRear(y) - R * Math.sin(t), k = R * (1 - Math.cos(t)); return [x, y - ny * k, z - nz * k]; }, true);
  for (let a = 0; a < corner.nu; a++) for (let i = 0; i < nT; i++) { const [, , ny, nz] = outl[i], t = corner.us[a] * Math.PI / 2, k = (a * nT + i) * 3; corner.N[k] = -Math.sin(t); corner.N[k + 1] = Math.cos(t) * ny; corner.N[k + 2] = Math.cos(t) * nz; }
  const inn = outl.map(([y, z, ny, nz]) => [z - nz * R, y - ny * R]);
  const backP = poly([...inn, [-.3, inn[nT - 1][1]], [-.3, 1.0], [inn[0][0], 1.0]]);
  const back = skin(range(0, .85, .025), range(1.0, 1.8, .025), (z, y) => [xRear(y) - R - .012 * (1 - (z / .7) ** 2), y, z]);
  const bw = poly(outline([[-.4, 1.6547, 0], [-.2, 1.6625], [0, 1.665], [.2, 1.6625], [.4, 1.6547], [.56, 1.6435, .06], [.62, 1.355, .06], [.4, 1.3492], [.2, 1.346], [0, 1.345], [-.2, 1.346], [-.4, 1.3492, 0]]));
  G.cabBack = merge([cut(corner, (x, y) => y - 1.337, { rim: false }), cut(back, both((x, y, z) => backP(z, y), (x, y, z) => -bw(z, y)), { depth: .015 })]);
  G.glassBack = cut(back, (x, y, z) => bw(z, y) - .001, { lift: .001, depth: .004 });
  // --- 窓 ---
  const frame = d => cut(side, both((x, y) => dlo(x, y), (x, y) => -Math.max(winF(x, y), winR(x, y)) + .001, d, out), { lift: -.002, depth: .012 });
  G.pillarTrim = merge([frame((x, y) => doorF(x, y) - GAP), frame((x, y) => -doorF(x, y) - GAP)]);
  G.glassF = cut(side, both((x, y) => winF(x, y) + .002, out), { lift: -.008, rim: false });
  G.glassR = cut(side, both((x, y) => winR(x, y) + .002, out), { lift: -.008, rim: false });
  G.windshield = cut(side, both((x, y, z) => isWS(x, y, z) - .004, x => 1.2 - x), { lift: -.003, rim: false });
  G.wsFrame = cut(side, both((x, y, z) => isWS(x, y, z) - .003, (x, y, z) => .028 - isWS(x, y, z), x => 1.2 - x), { lift: -.006, depth: .012 });
  // 室内側の内張り
  const cabIn = skin([...range(1.15, .25, .05), ...range(.2, -1.1, .1)], tix, (x, i) => { const q = sec(x)[i]; return [shear(x, q[0]), q[0], q[1]]; });
  G.lining = cut(cabIn, both((x, y, z) => .012 - isWS(x, y, z), (x, y, z) => z > .5 ? -Math.max(winF(x, y), winR(x, y)) - .005 : 1), { lift: .024, rim: false });
  // ベルトライン(窓下)のモール
  const beltY = curve([[-.954, 1.43], [-.9, 1.408], [-.735, 1.352], [-.59, 1.319], [-.469, 1.303], [-.1, 1.291], [.3, 1.275], [.72, 1.257], [.97, 1.267]]);
  G.beltTrim = [[.87, -.1 + GAP], [-.1 - GAP, -.94]].map(([a, b]) => sweep(range(a, b, .03).map(x => { const y = beltY(x); return v3(x, y, SG(x, Math.max(1.32, y)) + (y < 1.32 ? (1.32 - y) * .42 : 0) + .002); }), (i, t) => { const k = b < -.5 ? 1 - .55 * smooth(.965, 1, t) : 1; return [[.0045, -.009], [.0075, -.006], [.0075, .005], [.004, .009], [-.008, .009], [-.008, -.009]].map(([u, v]) => [u > 0 ? u * k - .004 * (1 - k) : u, v * k]); }, { up: v3(0, 1, 0) }));
  G.beltTrim = merge(G.beltTrim);
  // --- ボンネット ---
  const zE = curve([[1.13, .806], [1.2, EDGE[0][1]], ...[1.3, 1.45, 1.65, 1.85, 2].map(x => { const i = EDGE.findIndex(p => p[0] >= x), a = EDGE[i - 1], b = EDGE[i]; return [x, lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0]))]; }), [2.12, EDGE[0][1] + .008]]); // 格子の線を合わせ目に沿わせる
  const hoodF = (x, w) => { const a = LA(x), z = w < .55 ? w / .55 * a : lerp(a, zE(x), (w - .55) / .45); return [x, hoodY(x, z), z]; }; // w=.55 が中央の盛り上がりの縁
  const hood = skin([...range(1.14, 1.98, .021), ...range(1.991, 2.36, .0112)], [...range(0, .49, .035), .515, .532, .542, .547, .55, .553, .558, .568, ...range(.585, .84, .017), ...range(.8495, 1.02, .0095)], hoodF, true);
  for (let k = 0; k < hood.P.length; k += 3) { const x = hood.P[k], z = hood.P[k + 2], e = .004, a = (hoodY(x + e, z) - hoodY(x - e, z)) / (2 * e), b = (hoodY(x, z + e) - hoodY(x, z - e)) / (2 * e), l = Math.hypot(a, 1, b); hood.N[k] = -a / l; hood.N[k + 1] = 1 / l; hood.N[k + 2] = -b / l; } // 面の向きは式から直接求める（写りこみのギザつき防止）
  G.hood = cut(hood, (x, y, z) => hoodOut(x, z) - GAP * .6, { depth: .02, r: .004, hi: 6, step: .0062 });
  // --- 荷台の外板 ---
  const RU = .008, TA = .335, rows = [...range(0, TA - .012, .0157), TA - .0037, TA, TA + .0037, ...range(TA + .012, 1, .0157), 2, 3, 4, 5], rTop = s => railY(s < -2.6 ? -2.69 : s) - RU, S0 = -2.5, S1 = SR + .69; // 上のふちは丸めて内側へ折り返す
  const q0 = shell(S0, rTop(S0), 0, true), TE = track([[S0, q0[2]], [-2.56, q0[2] - .0015], [-2.61, q0[2] - .0045], [-2.652, q0[2] - .0145], [-2.6815, q0[2] - .036], [-2.6955, q0[2] - .066], [-2.6985, .7]]), te = s => TE.at((S0 - s) / (S0 - S1) * TE.len), rim_ = (s, o) => { if (s > S0) { const q = shell(s, rTop(s) + RU, o, true); return [q[0], q[2]]; } const q = te(s); return [q[0] + q[3] * o, q[1] - q[2] * o]; }; // 後ろの角の上から見た線
  const bedS = skin([...range(-.97, S0, .0165), ...range(-2.5115, -2.6625, .0125), ...range(-2.67, -2.82, .0072), ...range(-2.832, S1, .0125)], rows, (s, t) => { if (t > 1) { const a = (t - 1) * Math.PI / 8, q = rim_(s, -RU * (1 - Math.cos(a))); return [q[0], rTop(s) + RU * Math.sin(a), q[1]]; }
    const y = t < TA ? lerp(.42, bedLo(s), t / TA) : lerp(bedLo(s), rTop(s), (t - TA) / (1 - TA)), q = shell(s, y, 0, true); if (s < S0 && y > 1.284) { const w = smooth(1.284, rTop(s), y), p = shell(s, rTop(s), 0, true), e = te(s); q[0] += (e[0] - p[0]) * w; q[2] += (e[1] - p[2]) * w; } return q; }, true);
  const bedLow = (x, y) => y - (x > -1.3 ? .44 : lerp(.487, .535, clamp((-2.03 - x) / .45)));
  G.bedSide = merge([cut(archSkin(false, true), both((x, y) => gapX(y) - x - GAPB, not(archR), bedLow), { depth: .024, step: .006 }), cut(bedS, both((x, y) => gapX(y) - x - GAPB, notBand, bedLow, (x, y, z) => x < -2.3 ? -tailOut(x, y, z) : 1, (x, y, z) => x < -2.6 ? z - .703 : 1, (x, y) => x < -2.4 ? -RBUMP_SIDE(x, y) - .0035 : 1), { depth: .024, hi: 6, step: .0062, join: (x, y) => y > railY(x) - .002 || onBand(x, y) })]);
  // 荷台のふち（上面）
  { const L = [...range(-1.1, S0, .1), ...range(-2.505, S1, .006), SR + .7].map(s => rim_(s, -RU + .0004)), rail = poly([...L, [-2.7, .7035], [-2.658, .7035], [-2.652, .7215], [-2.606, .7225], [-2.594, .745], [-2.582, .767], [-1.1, .767]]); // 上から見たふちの形（後ろの角の柱の上面まで）
    G.bedRail = cut(skin([...range(-1.13, -2.56, .055), ...range(-2.575, -2.715, .012)], range(.69, .85, .016), (x, z) => [x, railY(x) - .0006, z]), both((x, y, z) => rail(x, z), (x, y) => gapX(1.36) - x - GAPB), { r: .003, depth: .03 }); }
  // --- 内側の暗い面（すき間から向こうが見えないように） ---
  const inner = skin(range(-1.25, 1.95, .05), range(.45, 1.2, .05), (s, y) => shell(s, y, -.032)), gapIn = skin(range(-1.24, -1.0, .04), range(1.17, 1.33, .04), (s, y) => shell(s, y, -.032));
  G.innerShell = merge([cut(inner, both(not(any(archF, archR)), (x, y, z) => x > 1.1 ? edgeY(x, z) - .035 - y : 1), { rim: false }), cut(gapIn, null, { rim: false })]);
  for (const k of Object.keys(G)) G[k] = pair(G[k]);
  G.fuel = fuelLid();
  return G;
}
// 前フェンダーとバンパーの境目。灯火の後ろの先から斜め後ろへ下り、モールの下に入る
export const seamF = poly([[1.935, .2], [1.935, 1], [1.955, 1.032], [2.022, 1.107], [2.022, 1.4], [.5, 1.4], [.5, .2]]);
export const railY = x => 1.337 + clamp((-1.144 - x) / 1.55) * .026;
export const tailShape = poly(outline([[-2.9, .8545, 0], [-2.502, .8505, .016], [-2.4825, .874, .012], [-2.505, .908], [-2.531, .947], [-2.542, .987], [-2.5415, 1.09], [-2.538, 1.19], [-2.5375, 1.2715, .03], [-2.9, 1.2795, 0]]));
export const tailOut = (x, y, z) => Math.min(tailShape(x, y), z - .7);

function fuelLid() { // 給油口（左側）
  const S = skin(range(-1.16, -1.56, .01), range(1.02, 1.28, .01), (s, y) => shell(s, y, .0009, true), true), P = smoothPoly([[-1.197, 1.243, .02], [-1.202, 1.07, .02], [-1.515, 1.083, .02], [-1.522, 1.246, .02]], 8), r = poly(P);
  let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } const c = a > 0 ? P : [...P].reverse();
  return { lid: mirror(cut(S, (x, y) => r(x, y) - .001, { depth: .003, r: .0012 })), seam: mirror(band(insetPoly(c, -.0024), insetPoly(c, .0012), (s, y, o) => shell(s, y, o, true), .0004, .001, { closed: true, deep: 1 })) };
}
