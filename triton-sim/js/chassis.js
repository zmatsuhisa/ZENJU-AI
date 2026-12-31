// chassis.js — タイヤ・ホイール・足まわり・床下
import * as THREE from '../vendor/three.module.min.js';
import { curve, lerp, clamp, smooth, smin, poly, smoothPoly, skin, range, cut, merge, mirror, pair, at, rbox, sweep, tube, extrude, lathe, v3, geo, shade } from './mesh.js';

// タイヤの寸法(m)。R=外径の半分, W=幅, rim=リム径の半分
export const TYRES = {
  ht18: { size: '265/60R18', R: .3875, W: .265, rim: .2286, pitch: 62, h: .0085, kind: 'ht' }, // 265/60R18 標準
  at18: { size: '265/60R18', R: .3885, W: .267, rim: .2286, pitch: 46, h: .0125, kind: 'at' }, // 265/60R18 A/T
  at17: { size: '265/70R17', R: .4015, W: .268, rim: .2159, pitch: 46, h: .0125, kind: 'at' }, // 265/70R17 A/T
  mt17: { size: '265/70R17', R: .404, W: .270, rim: .2159, pitch: 32, h: .017, kind: 'mt' }, // 265/70R17 M/T
  at285: { size: '285/70R17', R: .4155, W: .288, rim: .2159, pitch: 46, h: .013, kind: 'at' }, // 285/70R17 A/T
};

const onAxis = g => g.rotateX(Math.PI / 2); // 回転体の軸(Y)をZへ。外側が+Z

export function tyre(T) {
  const { R, W, rim, h, kind, pitch } = T, a = W / 2, H = R - rim, base = R - h;
  const crown = curve([[0, 0], [a * .5, .0012], [a * .72, .0055], [a * .845, .0145], [a * .93, .0295], [a * .985, .054], [a, .075]]); // 中央からの落ち
  const prof = [[a * .72, rim + .004], [a * .8, rim + .01], [a * .9, rim + H * .13], [a * .985, rim + H * .33], [a, rim + H * .5], [a * .985, base - .052], [a * .945, base - .032], [a * .89, base - .0195], [a * .82, base - .011], [a * .6, base - .003], [a * .3, base - .0006], [0, base]];
  const c = new THREE.CatmullRomCurve3(prof.map(p => v3(p[1], p[0], 0)), false, 'centripetal').getPoints(20).map(p => [p.x, p.y]);
  const full = [...c, ...c.slice(0, -1).reverse().map(([r, y]) => [r, -y])].reverse();
  const G = [onAxis(lathe(full, 60))], side = curve(c.filter(([r]) => r > rim + .006 && r < base - .004).filter((q, i, a) => !i || q[0] > a[i - 1][0] + 1e-5).map(([r, y]) => [r, y])); // side(r): 側面のふくらみ
  for (const r of [rim + .0145, rim + H * .3, rim + H * .33, rim + H * .73, rim + H * .76]) G.push(onAxis(lathe([[r + .0016, side(r + .0016) - .0002], [r, side(r) + .0011], [r - .0016, side(r - .0016) - .0002]].reverse(), 60)));
  // トレッドの山
  const pos = [], nor = [], idx = [], tau = Math.PI * 2;
  const P = (ax, th, dr) => { const r = R - crown(Math.abs(ax)) + dr; return [Math.cos(th) * r, Math.sin(th) * r, ax]; };
  const quad = (A, B, C, D) => { const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [D[0] - A[0], D[1] - A[1], D[2] - A[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1, k = pos.length / 3; for (const q of [A, B, C, D]) { pos.push(...q); nor.push(n[0] / l, n[1] / l, n[2] / l); } idx.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  const block = (a0, a1, t0, t1, skew, hh = h) => { // a: 横位置, t: 回転方向
    const sk = x => skew * (x - (a0 + a1) / 2);
    const [p, q, r, s] = [[a0, t0], [a1, t0], [a1, t1], [a0, t1]].map(([x, t]) => P(x, t + sk(x), 0)), [P0, Q0, R0, S0] = [[a0, t0], [a1, t0], [a1, t1], [a0, t1]].map(([x, t]) => P(x, t + sk(x), -hh - .001));
    quad(s, r, q, p); quad(p, q, Q0, P0); quad(r, s, S0, R0); quad(q, r, R0, Q0); quad(s, p, P0, S0);
  };
  const d = tau / pitch;
  if (kind === 'ht') for (let i = 0; i < pitch; i++) { const t = i * d; block(-.013, .013, t, t + d * .93, 1.2); for (const s of [1, -1]) { block(...ord(s * .02, s * .05), t + d * .3, t + d * 1.18, s * 1.8); block(...ord(s * .057, s * .084), t, t + d * .86, s * 1.3); block(...ord(s * .0885, s * .1165), t + d * .4, t + d * 1.18, s * .5); } }
  if (kind === 'at') for (let i = 0; i < pitch; i++) { const t = i * d; block(-.017, .017, t, t + d * .74, 2.6); for (const s of [1, -1]) { block(...ord(s * .024, s * .058), t + d * .42, t + d * 1.16, -s * 2.2); block(...ord(s * .066, s * .096), t + d * .05, t + d * .74, s * 1.5); block(...ord(s * .1, s * a * .925), t + d * .3, t + d * (i % 2 ? .92 : 1.02), 0); if (i % 2) block(...ord(s * a * .925, s * a * .99), t + d * .3, t + d * .85, 0, .007); } }
  if (kind === 'mt') for (let i = 0; i < pitch; i++) { const t = i * d; for (const s of [1, -1]) { block(...ord(s * .006, s * .046), t + (s > 0 ? 0 : d * .5), t + d * .62 + (s > 0 ? 0 : d * .5), s * 3.2); block(...ord(s * .055, s * .092), t + d * .28 + (s > 0 ? 0 : d * .5), t + d * .86 + (s > 0 ? 0 : d * .5), -s * 2); block(...ord(s * .099, s * a * .93), t + (s > 0 ? d * .5 : 0), t + d * .64 + (s > 0 ? d * .5 : 0), 0); block(...ord(s * a * .93, s * a * .998), t + (s > 0 ? d * .5 : 0), t + d * (i % 2 ? .64 : .5) + (s > 0 ? d * .5 : 0), 0, .009); } }
  G.push(geo(pos, nor, idx));
  // 文字を入れる帯（側面。u=1周, v=内→外）
  const n = 96, m = 5, r0 = rim + H * .36, r1 = rim + H * .7, tp = [], tn = [], tu = [], ti = []; for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const t = i / n * tau, r = lerp(r0, r1, j / m), k = (side(r + .002) - side(r - .002)) / .004, l = Math.hypot(1, k); tp.push(Math.cos(t) * r, Math.sin(t) * r, side(r) + .0007); tn.push(-Math.cos(t) * k / l, -Math.sin(t) * k / l, 1 / l); tu.push(1 - i / n, j / m); }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + m + 1; ti.push(a, a + 1, b + 1, a, b + 1, b); } const text = geo(tp, tn, ti, tu); text.userData.ratio = tau * (r0 + r1) / 2 / (r1 - r0);
  return { rubber: merge(G), text };
}
const ord = (x, y) => x < y ? [x, y] : [y, x];

// ---- ホイール ----
export function wheel(design, rimR = .2286) {
  const paint = [], metal = [], dark = [], r = rimR, F = .098;
  const barrel = [[r + .013, F], [r + .0145, F - .004], [r + .002, F - .012], [r - .008, F - .02], [r - .018, F - .045], [r - .022, F - .1], [r - .01, -F + .02], [r + .012, -F]];
  const lip = design === 'stock' ? [[r - .0055, F - .034], [r - .0045, F - .006], [r - .0025, F - .0008], [r + .0015, F + .0012], [r + .0085, F + .0018], [r + .0118, F + .0008], [r + .013, F - .002]] : [[r - .02, F - .03], [r - .012, F - .012], [r - .004, F - .001], [r + .006, F + .002], [r + .013, F]];
  paint.push(onAxis(lathe(lip.slice().reverse(), 60)));
  dark.push(onAxis(lathe(barrel.slice().reverse(), 40)));
  { const g = onAxis(lathe(barrel.map(([q, y]) => [q - .003, y]).reverse(), 40)); const a = g.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; } const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); dark.push(g); }
  // スポーク: 半径方向の並び [r, 幅の半分, 前面z, 厚み]。断面は台形
  const spoke = (ang, st, off = () => 0, edge = .006) => {
    const pos = [], idx = [], m = 6;
    st.forEach(([q, w, z, th]) => { const o = off(q); for (const [x, y] of [[-w, z - th], [-w, z - edge * .9], [-w + edge, z], [w - edge, z], [w, z - edge * .9], [w, z - th]]) pos.push(q, x + o, y); });
    for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + 1, c = a + m + 1, e = a + m; idx.push(a, e, c, a, c, b); }
    const g = geo(pos, null, idx).toNonIndexed(); g.computeVertexNormals(); return at(g, 0, 0, 0, 0, 0, ang);
  };
  const disc = (R1, z, th, seg = 48) => onAxis(lathe([[0, z], [R1 - .006, z], [R1, z - .005], [R1 + .004, z - th]].reverse(), seg));
  const nuts = (pcd = .0699, z = .062, n = 6, ph = 0) => { for (let i = 0; i < n; i++) { const a = i / n * 6.2832 + ph, x = Math.cos(a) * pcd, y = Math.sin(a) * pcd; metal.push(at(onAxis(new THREE.CylinderGeometry(.0106, .0112, .014, 6)), x, y, z), at(onAxis(lathe([[.0126, -.0072], [.0128, -.0058], [.0112, -.0042]].reverse(), 14)), x, y, z), at(onAxis(lathe([[.0104, .0068], [.0092, .0092], [.006, .0118], [0, .013]].reverse(), 12)), x, y, z)); } };
  // 面を輪郭で切り抜いて n 回くり返す。zf(q): 中心からの距離ごとの高さ, sd: 1組ぶんの輪郭（+xが中心線）
  const star = (n, ph, zf, sd, qs, { depth = .03, edge = .0022, step = .004, da = .07 } = {}) => { const h = Math.PI / n, g = cut(skin(range(-h, h, da), qs, (t, q) => [Math.cos(t) * q, Math.sin(t) * q, zf(q)], true), sd, { depth, r: edge, step }); for (let k = 0; k < n; k++) paint.push(at(g.clone(), 0, 0, 0, 0, 0, ph + k * 2 * h)); };
  if (design === 'stock') { // 純正18インチ（2本ひと組×6）: リムと同じ高さの幅広い面と、一段低い細い根もと。寸法比は公式写真から
    const R = r + .0124, zf = curve([[0, .0625], [.0615, .0632], [.0725, .0665], [.082, .0722], [.0964, .0802], [.1205, .0884], [.157, .0934], [.2, .094]].map(([q, y]) => [q < .08 ? q : q * R / .241, y])), sc = P => poly(smoothPoly(P.map(([x, y, c]) => [x * R, y * R, c * R])));
    const slit = sc([[.392, -.069, .055], [.545, -.069, .006], [.562, -.052, .006], [.8, -.052, 0], [.8, .052, 0], [.562, .052, .006], [.545, .069, .006], [.392, .069, .055]]), face = sc([[.632, .054, .006], [.632, .166, .012], [.67, .198, .012], [.918, .337, 0], [1.1, .44, 0], [1.1, .104, 0], [.97, .104, 0], [.685, .09, .006], [.655, .058, .006]]);
    star(6, Math.PI / 6, zf, (x, y) => { const ay = Math.abs(y), q = Math.hypot(x, y), arm = Math.min(lerp(.174, .2, (x / R - .34) / .3) * R - ay, .662 * R - x), hub = .338 * R - q; return Math.min(-smin(-arm, -hub, .034 * R), -slit(x, y), Math.hypot(x - .0699, y) - .0142); }, [.03, .045, ...range(.052, .1, .006), ...range(.108, .664 * R, .009)], { depth: .03 });
    star(6, Math.PI / 6, () => F - .0008, (x, y) => Math.min(face(x, Math.abs(y)), .9745 * R - Math.hypot(x, y)), [.62 * R, .7 * R, .8 * R, .9 * R, .98 * R], { depth: .036, edge: .0017, da: .09 });
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + Math.PI / 6, x = Math.cos(a) * .0699, y = Math.sin(a) * .0699; dark.push(at(onAxis(new THREE.CylinderGeometry(.0165, .0165, .002, 20)), x, y, .0545)); }
    paint.push(onAxis(lathe([[.0375, .0762], [.0395, .0752], [.0415, .0722], [.0475, .0655], [.054, .0625]].reverse(), 48)), onAxis(lathe([[.0318, .0752], [.033, .0776], [.0345, .0784], [.0362, .0778], [.0375, .0762]].reverse(), 48))); dark.push(onAxis(lathe([[0, .0792], [.018, .0786], [.028, .0769], [.0318, .0752]].reverse(), 40)));
    { const t = i => { const a = i * 2.0944 + Math.PI / 2; return [Math.cos(a), Math.sin(a)]; }, tri = q => [0, 1, 2].map(i => t(i).map(v => v * q)); metal.push(at(extrude(tri(.0175), .0012, { holes: [tri(.0108)], bevel: .0004 }), 0, 0, .0781)); }
    dark.push(at(new THREE.CylinderGeometry(.0042, .0042, .03, 10), -.212 * R / .241, 0, .077, 0, 0, Math.PI / 2 - .5)); nuts(.0699, .0625, 6, Math.PI / 6);
  } else if (design === 'six') { // 太い6本スポーク
    for (let k = 0; k < 6; k++) paint.push(spoke(k * Math.PI / 3 + Math.PI / 6, [[.03, .024, .058, .03], [.08, .0235, .062, .03], [.14, .024, .075, .032], [r - .03, .031, .087, .034], [r - .004, .044, .088, .04]], () => 0, .005));
    paint.push(disc(.092, .05, .04)); dark.push(at(onAxis(new THREE.CylinderGeometry(.034, .036, .03, 36)), 0, 0, .046)); nuts(.0699, .058);
  } else if (design === 'five') { // 5本スポーク（丸みのある旧車系）
    for (let k = 0; k < 5; k++) { const a = k * 1.25664 + Math.PI / 2; paint.push(spoke(a, [[.03, .034, .05, .03], [.08, .036, .056, .03], [.13, .04, .066, .032], [r - .034, .05, .078, .034], [r - .004, .066, .08, .04]], () => 0, .014)); }
    paint.push(disc(.095, .046, .04)); dark.push(at(onAxis(new THREE.CylinderGeometry(.04, .042, .034, 36)), 0, 0, .048)); nuts(.0699, .054);
  } else if (design === 'bead') { // 8本＋外周ボルト（ビードロック風）
    for (let k = 0; k < 8; k++) paint.push(spoke(k * Math.PI / 4 + .2, [[.03, .015, .04, .03], [.085, .0155, .045, .03], [.15, .017, .062, .032], [r - .02, .024, .082, .034]], () => 0, .004));
    paint.push(disc(.09, .036, .04)); dark.push(at(onAxis(new THREE.CylinderGeometry(.036, .04, .04, 36)), 0, 0, .04)); nuts(.0699, .046);
    paint.push(onAxis(lathe([[r - .03, F - .018], [r - .029, F + .001], [r - .024, F + .006], [r + .008, F + .006], [r + .013, F + .001]].reverse(), 72)));
    for (let i = 0; i < 24; i++) { const a = i / 24 * 6.2832; metal.push(at(onAxis(new THREE.CylinderGeometry(.0052, .0052, .008, 6)), Math.cos(a) * (r - .009), Math.sin(a) * (r - .009), F + .008)); }
  } else if (design === 'steel') { // 丸穴のスチール風
    const holes = []; for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, o = []; for (let i = 0; i < 18; i++) { const t = i / 18 * 6.2832; o.push([Math.cos(a) * r * .765 + Math.cos(t) * .025, Math.sin(a) * r * .765 + Math.sin(t) * .025]); } holes.push(o); }
    const o = []; for (let i = 0; i < 64; i++) { const t = i / 64 * 6.2832; o.push([Math.cos(t) * (r - .004), Math.sin(t) * (r - .004)]); }
    const g = extrude(o, .012, { holes, bevel: .003 }); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const q = Math.hypot(p.getX(i), p.getY(i)); p.setZ(i, p.getZ(i) + .03 + .03 * smooth(.09, .13, q) + .012 * smooth(.19, r, q)); } g.computeVertexNormals(); paint.push(g);
    dark.push(at(onAxis(new THREE.CylinderGeometry(.045, .048, .04, 36)), 0, 0, .046)); nuts(.0699, .044);
  }
  return { paint: merge(paint), metal: merge(metal), dark: merge(dark) };
}

// ブレーキ（車輪の内側）
export function brake() {
  return { disc: merge([onAxis(lathe([[.03, .03], [.06, .034], [.062, .008], [.158, .006], [.16, .003], [.16, -.022], [.03, -.024]].reverse(), 60))]), cal: merge([at(rbox(.075, .15, .075, .014, 2), -.145, .03, -.008)]) };
}

// ---- 床下（車体と一緒に上下する部分） ----
export function under() {
  const B = [], S = [];
  B.push(...[1, -1].map(s => sweep([v3(2.2, .44, s * .43), v3(1.95, .44, s * .43), v3(1.2, .4, s * .43), v3(.6, .38, s * .47), v3(-1.0, .38, s * .47), v3(-1.35, .5, s * .47), v3(-1.8, .52, s * .47), v3(-2.3, .51, s * .47), v3(-2.64, .525, s * .47)], () => [[-.035, -.06], [-.035, .06], [.035, .06], [.035, -.06]], { soft: false })));
  for (const [x, y] of [[2.0, .43], [1.1, .37], [.3, .36], [-.6, .36], [-1.2, .47], [-2.0, .5], [-2.5, .53]]) B.push(at(rbox(.09, .07, .9, .015, 1), x, y, 0));
  B.push(at(rbox(1.0, .28, .44, .08, 2), 1.45, .5, 0), at(rbox(.85, .22, .28, .06, 2), .45, .42, 0), at(rbox(.42, .2, .3, .05, 2), -.12, .4, .04));
  B.push(at(rbox(1.0, .22, .3, .05, 2), -.35, .46, -.28));
  const floor = merge([at(rbox(4.6, .02, 1.5, .004, 1), -.1, .56, 0)]);
  B.push(at(rbox(.5, .02, .55, .006, 1), 1.15, .285, 0));
  B.push(tube([[1.0, .34, .22], [.2, .33, .27], [-.8, .34, .3], [-1.25, .5, .33], [-1.75, .56, .3], [-2.02, .5, .42], [-2.2, .455, .55], [-2.29, .43, .63]], .03, { seg: 40, k: 10 }), at(rbox(.55, .13, .2, .05, 2), -.55, .34, .32));
  S.push(at(rbox(.01, .01, .01, .002, 1), -2.2, .5, 0)); // 排気管は右後輪の後ろで終わる
  B.push(at(new THREE.CylinderGeometry(.0285, .0285, 1.2, 20), -2.571, .477, 0, Math.PI / 2, 0, 0)); for (const s of [1, -1]) B.push(extrudeAt([[-2.45, .54], [-2.53, .447], [-2.575, .447], [-2.6, .47], [-2.585, .54]], .012, s * .585)); // 後ろの突入防止バー
  const spare = tyreSimple(.383, .25); B.push(at(spare, -2.095, .55, 0, Math.PI / 2, 0, 0)); // 荷台下のスペア
  // 改良後だけの部品: パフォーマンスダンパー（車体骨格の前と後ろを左右につなぐ細い筒。位置は目安）
  const D = []; for (const [x, y] of [[2.08, .5], [-2.62, .53]]) D.push(at(new THREE.CylinderGeometry(.024, .024, .46, 18), x, y, .16, Math.PI / 2, 0, 0), at(new THREE.CylinderGeometry(.012, .012, .42, 12), x, y, -.24, Math.PI / 2, 0, 0), at(rbox(.05, .07, .02, .006, 1), x, y, .4), at(rbox(.05, .07, .02, .006, 1), x, y, -.4));
  return { black: merge(B), metal: merge(S), damper: merge(D), floor };
}
const extrudeAt = (P, d, z) => at(extrude(P, d, {}), 0, 0, z - d / 2);
const tyreSimple = (R, W) => onAxis(lathe([[.0, W * .3], [.2, W * .3], [.22, W * .45], [R * .8, W * .5], [R * .96, W * .42], [R, W * .25], [R, -W * .25], [R * .96, -W * .42], [R * .8, -W * .5], [.0, -W * .5]].reverse(), 36));

// 車軸まわり（路面側に残る部分）。y=0が車軸の高さ。 up=車体の持ち上げ量
export function axles(up = 0) {
  const front = [], rear = [], spring = [], shock = [];
  for (const s of [1, -1]) {
    front.push(sweep([v3(1.565, -.075, s * .7), v3(1.6, -.06 + up * .6, s * .42)], () => [[-.09, -.018], [-.09, .018], [.09, .018], [.09, -.018]]), sweep([v3(1.565, .27, s * .66), v3(1.54, .27 + up * .7, s * .45)], () => [[-.05, -.012], [-.05, .012], [.05, .012], [.05, -.012]]));
    front.push(at(rbox(.09, .4, .06, .02, 2), 1.565, .1, s * .69), tube([[1.565, 0, s * .68], [1.565, .02 + up * .5, s * .2]], .022, { straight: true, k: 10 }), at(new THREE.CylinderGeometry(.022, .022, .2, 10), 1.43, .02, s * .55, Math.PI / 2, 0, 0));
    shock.push(at(new THREE.CylinderGeometry(.026, .03, .26, 16), 1.56, .1 + up * .3, s * .545, s * -.18, 0, 0)); const c = []; for (let i = 0; i <= 110; i++) { const t = i / 110; c.push([1.56 + Math.cos(t * 6 * 6.2832) * .062, .1 + t * (.29 + up), s * (.545 - t * .055) + Math.sin(t * 6 * 6.2832) * .062]); } spring.push(tube(c, .0085, { seg: 220, k: 6 }));
    // 後ろは板ばね
    const y0 = up; for (let i = 0; i < 4; i++) { const L = .66 - i * .13; rear.push(sweep(range(-L, L, .08).map(t => v3(-1.565 + t, -.075 + i * -.013 + (t / .66) ** 2 * (.13 + y0), s * .53)), () => [[-.03, -.0055], [-.03, .0055], [.03, .0055], [.03, -.0055]])); }
    rear.push(at(rbox(.11, .05, .1, .012, 2), -1.565, -.05, s * .53));
    shock.push(at(new THREE.CylinderGeometry(.026, .028, .22, 16), -1.72, .02 + up * .4, s * .42, 0, 0, -.35), at(new THREE.CylinderGeometry(.016, .016, .2, 12), -1.79, .2 + up * .6, s * .42, 0, 0, -.35));
  }
  rear.push(at(new THREE.CylinderGeometry(.042, .042, 1.42, 20), -1.565, 0, 0, Math.PI / 2, 0, 0), at(new THREE.SphereGeometry(.135, 24, 16), -1.565, -.012, .06, 0, 0, 0, [1.05, 1.02, .82]), tube([[-1.45, .0, .06], [-.25, .06 + up, .05]], .034, { straight: true, k: 12 }), tube([[1.3, -.02, -.1], [.1, .03 + up, -.08]], .028, { straight: true, k: 12 }), at(new THREE.SphereGeometry(.1, 18, 12), 1.5, .01 + up * .4, -.1));
  return { black: merge([...front, ...rear]), spring: merge(spring), shock: merge(shock) };
}
