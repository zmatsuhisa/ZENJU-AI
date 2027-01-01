// face.js — 前まわり（グリル・灯火・前バンパー）と後ろまわり（あおり・テールランプ・後バンパー）
import * as THREE from '../vendor/three.module.min.js';
import { curve, lerp, clamp, smooth, poly, both, any, not, grow, uv, smoothPoly, insetPoly, outline, band, edges, skin, range, cut, merge, mirror, pair, at, rbox, pillow, box, sweep, tube, extrude, v3, geo, shade, smin, mark } from './mesh.js';
import { shell, SR, tailOut, tailShape, TAIL_P, sAt, tailX, RBUMP, rbS, rbump, archF, archSkin, archHi, notBand, onBand, edgeY, EDGE, GAP, seamF, sZ, sX, onFaceZ, onFaceX, FOLD, foldY, STRIP, STRIP_P, FACE, LAMP, LAMP_P } from './body.js';

const angle = (s, y) => { const p = shell(s, y), q = shell(s, y, 1); return Math.atan2(q[0] - p[0], q[2] - p[2]); }; // 外皮の向き（上から見た角度）

const over = (t, k) => t <= -k ? 0 : t >= k ? t : (t + k) ** 2 / (4 * k);

const zy = f => (x, y, z) => f(z, y);
// 前向きの面: X=fx(z,y) を格子で作る
const frontSkin = (z0, z1, y0, y1, st, fx) => skin(range(z0, z1, st), range(y0, y1, st), (z, y) => [fx(z, y), y, z], true);

// ---- 文字 TRITON（単純な多角形で描き起こし） ----
const LET = {
  T: [1.34, [[0, 1], [1.34, 1], [1.26, .72], [.85, .72], [.85, 0], [.5, 0], [.5, .72], [0, .72]]],
  R: [1.3, [[0, 0], [0, 1], [1.12, 1], [1.25, .87], [1.25, .48], [1.07, .35], [1.3, 0], [.9, 0], [.7, .32], [.34, .32], [.34, 0]], [[.34, .56], [.34, .75], [.9, .75], [.9, .56]]],
  I: [.35, [[0, 0], [0, 1], [.35, 1], [.35, 0]]],
  O: [1.26, [[0, .17], [0, .83], [.17, 1], [1.09, 1], [1.26, .83], [1.26, .17], [1.09, 0], [.17, 0]], [[.34, .27], [.34, .73], [.92, .73], [.92, .27]]],
  N: [1.26, [[0, 0], [0, 1], [.42, 1], [.92, .44], [.92, 1], [1.26, 1], [1.26, 0], [.86, 0], [.34, .58], [.34, 0]]],
  G: [1.22, [[0, .17], [0, .83], [.17, 1], [1.2, 1], [1.1, .74], [.34, .74], [.34, .26], [.88, .26], [.88, .38], [.6, .38], [.6, .6], [1.22, .6], [1.22, 0], [.17, 0]]],
  S: [1.2, [[0, 0], [.1, .26], [.86, .26], [.86, .38], [.17, .38], [0, .52], [0, .86], [.17, 1], [1.2, 1], [1.1, .74], [.34, .74], [.34, .63], [1.03, .63], [1.2, .48], [1.2, .14], [1.03, 0]]],
};
// あおりの TRITON。高さに対してとても横長で、字と字がほとんど触れる
const WIDE = {
  T: [1.92, [[0, 1], [1.92, 1], [1.86, .7], [1.24, .7], [1.24, 0], [.68, 0], [.68, .7], [.03, .7]], .07],
  R: [1.8, [[0, 0], [0, .52], [1.2, .52], [1.2, .7], [0, .7], [0, 1], [1.46, 1], [1.7, .82], [1.7, .5], [1.42, .34], [1.8, 0], [1.2, 0], [.84, .26], [.54, .26], [.54, 0]], .2],
  I: [.66, [[0, 0], [0, 1], [.66, 1], [.66, 0]], .05],
  O: [1.72, [[0, .2], [0, .8], [.24, 1], [1.48, 1], [1.72, .8], [1.72, .2], [1.48, 0], [.24, 0]], .16, [[.54, .27], [.54, .73], [1.18, .73], [1.18, .27]]],
  N: [1.86, [[0, 0], [0, 1], [.7, 1], [1.32, .42], [1.32, 1], [1.86, 1], [1.86, 0], [1.24, 0], [.54, .64], [.54, 0]], 0],
};
function wide(txt, h, depth, bevel) { const out = []; let x = 0; for (const c of txt) { const [w, p, gap, hole] = WIDE[c], m = q => q.map(([a, b]) => [(a + x) * h, b * h]); out.push(extrude(m(p), depth, { bevel, seg: 1, holes: hole ? [m(hole)] : [] })); x += w + gap; } return merge(out); }
export function word(txt, h, depth = .004, gap = .2, bevel = 0, sx = 1, lean = 0) { // 左下が原点、xy平面
  const out = []; let x = 0;
  for (const c of txt) { const [w, p, hole] = LET[c]; const m = q => q.map(([a, b]) => [((a + x) * sx + b * lean) * h, b * h]), q = extrude(m(p), depth, { bevel, seg: 1, holes: hole ? [m(hole)] : [] }); out.push(q); x += w + gap; }
  const g = merge(out); g.userData.w = (x - gap) * h; return g;
}
// グリルの上の、車体色の文字。上ほど奥へ寝た面に沿わせる。字の間隔は実車写真から
const CAPS = {
  M: [[[0, 0], [0, 1], [.34, 1], [.5, .6], [.66, 1], [1, 1], [1, 0], [.73, 0], [.73, .52], [.56, .12], [.44, .12], [.27, .52], [.27, 0]]], I: [[[0, 0], [0, 1], [.31, 1], [.31, 0]]], T: [[[0, 1], [.95, 1], [.95, .74], [.63, .74], [.63, 0], [.32, 0], [.32, .74], [0, .74]]],
  S: [LET.S[1].map(([a, b]) => [a * .76, b])], U: [[[0, 1], [.3, 1], [.3, .27], [.6, .27], [.6, 1], [.9, 1], [.9, .16], [.74, 0], [.16, 0], [0, .16]]], H: [[[0, 0], [0, 1], [.3, 1], [.3, .63], [.68, .63], [.68, 1], [.98, 1], [.98, 0], [.68, 0], [.68, .37], [.3, .37], [.3, 0]]],
  B: [[[0, 0], [0, 1], [.74, 1], [.88, .86], [.88, .6], [.78, .51], [.9, .42], [.9, .14], [.76, 0]], [[.3, .6], [.3, .77], [.58, .77], [.58, .6]], [[.3, .23], [.3, .42], [.6, .42], [.6, .23]]],
};
function hoodWord() {
  const X = [0, 70, 107, 172, 235, 305, 375, 427, 493, 567].map(v => v * .001116), W = .658, H = .038, y0 = 1.0878, y1 = 1.1275, out = [];
  [...'MITSUBISHI'].forEach((c, i) => { const [p, ...h] = CAPS[c], m = q => q.map(([a, b]) => [X[i] + (a + b * .24) * H, b * H]); out.push(extrude(m(p), .0016, { holes: h.map(m) })); });
  const g = merge(out), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const z = W / 2 - P.getX(i), a = X0(z, y0), b = hoodEdgeX(Math.abs(z)) - .003, l = Math.hypot(a - b, y1 - y0), u = .021 + P.getY(i), d = P.getZ(i) + .0001; P.setXYZ(i, a - (a - b) / l * u + (y1 - y0) / l * d, y0 + (y1 - y0) / l * u + (a - b) / l * d, z); }
  g.computeVertexNormals(); return shade(g, () => .6);
}
const onFace = (g, x, y, z, ry, rz = 0) => at(g, x, y, z, 0, ry, rz); // ry: 90°=前向き, -90°=後ろ向き

export function buildFront() {
  const G = {}, add = (k, ...g) => (G[k] ||= []).push(...g), Z = onFaceZ, X = onFaceX, S0 = 1.79, S1 = sZ(.425, .95);
  const zyP = pts => poly(pts.map(([z, y]) => Z(z, y))); // 前から見た形を外皮の上に写す
  const line = (L, off, th = .005) => { const q = L.map(([z, y, w]) => [...Z(z, y), w]), [r, l] = edges(q[0][0] > q.at(-1)[0] ? q.reverse() : q); return band(r, l, shell, off, th); }; // 前から見た折れ線 [z,y,幅] に沿う細い帯
  const sh = (a, b, ds, y0, y1, dy, off = 0) => skin(range(a, b, ds), range(y0, y1, dy), (s, y) => shell(s, y, typeof off === 'function' ? off(s, y) : off));
  const hoodGap = (x, y, z) => edgeY(x, z) - .0045 - y;
  // ---------------- 車体色の角（フェンダーの先からバンパー角まで） ----------------
  const rows = [...range(.385, .56, .0125), ...range(.578, .688, .022), .6965, .7015, .7055, .7105, .716, .7225, .7286, .7345, ...range(.752, .96, .0265), .98, .991, .9965, 1, 1.0035, 1.009, ...range(1.02, 1.17, .0126)];
  const noseY = (s, t) => t + (foldY(s) - 1) * smooth(.8, .99, t) * smooth(1.17, 1.01, t) * smooth(2.45, 2.2, s); // t=1 の横線を肩の折れ目に沿わせる
  const nose = skin([...range(S0, 2.12, .0135), 2.133, FOLD - .0035, FOLD, FOLD + .0035, 2.16, ...range(2.173, sZ(.55, .95), .0135)], rows, (s, t) => shell(s, noseY(s, t)), false);
  const corner = both((x, y, z, s, t) => -FACE(s, noseY(s, t)) - .0022, (x, y) => -seamF(x, y) - GAP, notBand, (x, y) => y - .411, (x, y, z) => y < .7286 ? z - .6655 : 1);
  add('paint', cut(nose, both(corner, hoodGap), { depth: .024, r: .003, hi: 5, join: onBand }), cut(archSkin(true), both((x, y) => -seamF(x, y) - GAP, not(archF), (x, y) => y - .411), { depth: .024, r: .003, step: .006, hi: archHi(true) }));
  add('dark', cut(sh(1.8, sZ(.6, .95), .06, .42, 1.13, .06, -.034), both(hoodGap, (x, y) => -.03 - archF(x, y), uv((s, y) => .004 - Math.max(LAMP(s, y), STRIP(s, y)))), { rim: false })); // すき間の奥をふさぐ
  add('gsrDark', at(new THREE.TorusGeometry(.0118, .0009, 6, 28), ...shell(sZ(.692, .616), .616, .0004), 0, angle(sZ(.692, .616), .616), 0)); // 超音波センサー（車体色の丸）の縁
  // ---------------- 黒い「C」の字のパネル ----------------
  const FOG_P = outline([Z(.7065, .7435, .004), Z(.8295, .7435, .004), Z(.825, .8045, .004), Z(.7075, .8045, .004)]), FOG = poly(FOG_P);
  const faceS = skin(range(sX(2.0, 1.1), S1, .0135), [...range(.7286, .98, .0265), ...range(.992, 1.145, .0108)], (s, y) => shell(s, y));
  const edgeL = [X(2.194, .896), X(2.194, .985), X(2.1823, 1.0125), X(2.155, 1.0408), X(2.1215, 1.0605)], sideL = poly([...edgeL.map(([s, y]) => [s + .004, y]), ...[...edgeL].reverse().map(([s, y]) => [s - .03, y])]); // 灯体の外側の縁
  const sf = sZ(.5785, .77), panel = both(uv(FACE), uv((s, y) => -Math.max(LAMP(s, y), y > .9 ? sideL(s, y) : -1) - .001), uv((s, y) => -STRIP(s, y) - .001), uv((s, y) => -FOG(s, y))), isFog = (s, y) => Math.min(sf - s, .8135 - y); // フォグのまわりは別部品（GLSは銀色）
  add('gloss', cut(faceS, both(panel, uv((s, y) => -isFog(s, y) - .0005)), { depth: .024, lift: -.004, r: .003, join: (x, y, z) => y < .8155 && Math.abs(z - .5785) < .004 })); add('fogPanel', cut(faceS, both(panel, uv((s, y) => isFog(s, y) - .0005)), { depth: .024, lift: -.004, r: .003 }));
  const frame = (P, w, off, th, open = 0) => { const c = areaOf(P) > 0 ? P : [...P].reverse(), q = insetPoly(c, w); if (!open) return band(c, q, shell, off, th, { closed: true, deep: .12 }); const k = c.length - open; return band(c.slice(k), q.slice(k), shell, off, th, { deep: .12 }); }; // 輪郭に沿った縁取り
  // ---------------- デイライト（上の細い灯火） ----------------
  const stripS = sh(sX(1.92, 1.15), sZ(.41, 1.1), .0125, 1.068, 1.17, .0085), strip = d => both(uv((s, y) => STRIP(s, y) - d), hoodGap);
  add('lampBase', cut(stripS, strip(.0006), { lift: -.011, rim: false }), frame(STRIP_P, .0034, -.0018, .012, 9));
  add('lens', cut(stripS, strip(.003), { lift: -.0014, rim: false }));
  // 「L」の字の導光体3つと、その奥の反射板
  add('drl', ...[[[.4457, 1.1114], [.4836, 1.1125], [.5091, 1.0896], [.5991, 1.0962], [.6026, 1.0881], [.478, 1.079]], [[.5895, 1.1245], [.6165, 1.1272], [.6365, 1.0993], [.7138, 1.1075], [.7156, 1.101], [.6085, 1.0889]], [[.7075, 1.1312], [.7256, 1.133], [.7452, 1.1066], [.7884, 1.1177], [.7899, 1.1104], [.727, 1.1006]]].map(P => cut(stripS, uv(zyP(P)), { lift: -.0048, depth: .008, r: .0012, step: .004 })));
  add('lampGrey', ...[[[.4925, 1.1145], [.5135, 1.0945], [.5975, 1.1006], [.5835, 1.1222]], [[.6265, 1.1268], [.6425, 1.1036], [.7105, 1.1112], [.698, 1.1325]], [[.735, 1.1325], [.7495, 1.1115], [.7865, 1.1218], [.7785, 1.137]]].map(P => cut(stripS, uv(zyP(P)), { lift: -.0082, depth: .003, r: .001 })));
  // ---------------- ヘッドライト ----------------
  const la = sX(2.07, 1.07), lb = sZ(.572, .95), at_ = (d, k = 1) => sh(la, lb, .0125 * k, .9, 1.082, .0115 * k, -d);
  add('lens', cut(at_(0), uv((s, y) => LAMP(s, y) - .0045), { lift: -.0022, rim: false }));
  const bowl = (e, d) => sh(la, lb, .0105, .9, 1.082, .0092, (s, y) => -lerp(e, d, smooth(.002, .017, LAMP(s, y)))); // ふちへ向かって浅くなる、器のような内側
  add('lampBase', frame(LAMP_P, .0034, -.0026, .012), cut(bowl(.0055, .034), uv((s, y) => LAMP(s, y) - .001), { rim: false }));
  // 中の形は実車写真から: 上半分は明るい灰色の板、その下に暗い帯と投影レンズ、左下に透明な方向指示、「Z」の形の銀色の線
  const inL = P => { const f = zyP(P); return uv((s, y) => Math.min(LAMP(s, y) - .0022, f(s, y))); }, bar = (P, d, k = 'silverLamp', th = .009) => add(k, cut(at_(d, .7), inL(P), { depth: th, r: .001, step: .004 }));
  add('lampUp', cut(bowl(.006, .025), inL([[.56, 1.008], [.706, 1.0145], [.7525, 1.0485], [.9, 1.0635], [.9, 1.09], [.56, 1.09]]), { depth: .016, r: .0015 }));
  bar([[.571, 1.0137], [.6858, 1.0212], [.7209, 1.0483], [.7456, 1.0554], [.812, 1.0657], [.814, 1.0622], [.7534, 1.0505], [.7079, 1.0172], [.571, 1.0098]], .016); // 上の線: 途中で太くなって折れ上がる
  bar([[.5795, .9738], [.7156, .9768], [.746, .9293], [.8164, .9293], [.8176, .9246], [.7432, .9228], [.7128, .9716], [.5795, .9676]], .014); bar([[.7257, .9201], [.8166, .9199], [.8166, .9164], [.7257, .9164]], .016);
  bar([[.6993, .9676], [.7112, .968], [.7402, .9222], [.7238, .9222]], .021, 'lampGrey', .006);
  // 方向指示（たてのすじ入りの透明な樹脂。奥にうっすら橙色）
  { const a = sZ(.7, .93), b = sZ(.5885, .93), n = 20, T = inL([[.5895, .9527], [.6702, .9555], [.6975, .9212], [.5895, .92]]), w = (b - a) / n;
    for (const [k, i0, i1] of [['turn', 0, 4], ['amber', 4, 7], ['turn', 7, n]]) { const us = [], h = []; for (let i = i0; i < i1; i++) for (const t of [.04, .5, .96]) { us.push(a + w * (i + t)); h.push(t === .5 ? .0036 : 0); } add(k, cut(skin(us, range(.914, .961, .0117), (s, y) => shell(s, y, -.0175 + h[us.indexOf(s)] + .0022 * Math.cos((y - .914) * 268))), T, { rim: false })); } }
  // 投影レンズ（四角い小さな目が3つ。明かりをつけると光る）
  for (const [z, y, W0, H0] of [[.7845, 1.0262, .0255, .0108], [.7885, .9565, .0225, .0145], [.6645, .9925, .0265, .0092]]) for (const [k, m, d, o, e] of [['eye', 0, .0205, .006, 0], ['eyeLens', .0021, .0196, .003, .006]]) { const w = W0 - m, h = H0 - m, u = Z(z, y), W = Math.abs(Z(z + w, y)[0] - u[0]);
    add(k, cut(sh(u[0] - W - .004, u[0] + W + .004, e ? .0045 : .008, y - h - .004, y + h + .004, e ? .0045 : .008, (s, t) => -d + e * Math.max(0, 1 - ((s - u[0]) / W) ** 2) * Math.max(0, 1 - ((t - y) / h) ** 2)), uv(poly(smoothPoly([[z - w, y - h, .0035], [z + w, y - h, .0035], [z + w, y + h, .0035], [z - w, y + h, .0035]].map(([a, c, i]) => [...Z(a, c), i]), 3))), { depth: o, r: .001 })); }
  // ---------------- フォグ ----------------
  { const f0 = sX(2.192, .77), f1 = sZ(.698, .77), deep = s => -.01 - .03 * smooth(f1 - .01, f0 + .05, s), L = P => P.map(([z, y, w]) => [...Z(z, y), w]).reverse();
    add('lampBase', cut(sh(f0, f1, .0125, .738, .812, .0085, deep), uv(grow(FOG, .001)), { rim: false }), frame(FOG_P, .0032, -.0024, .05));
    for (const P of [[[.7135, .7522, .0018], [.79, .7728, .0018]], [[.7135, .7502, .0032], [.779, .7523, .0032]]]) { const [r, l] = edges(L(P)); add('silverLamp', band(r, l, (s, y, o) => shell(s, y, deep(s) + o), .008, .008)); }
    add('lampGrey', at(rbox(.02, .041, .046, .004, 2), 2.2, .7805, .797, 0, -.42, 0)); add('fog', at(pillow(.009, .034, .036), 2.2095, .7805, .8005, 0, -.42, 0)); }
  grille(add);
  bumpers(add);
  for (const k of Object.keys(G)) G[k] = pair(merge(G[k]));
  G.word = hoodWord();
  G.plate = at(new THREE.PlaneGeometry(.33, .165), 2.5005, .618, 0, 0, Math.PI / 2, 0);
  G.plateBack = merge([at(rbox(.014, .172, .337, .005, 2), 2.491, .618, 0), at(rbox(.08, .09, .25, .01, 1), 2.45, .645, 0)]);
  return G;
}

// ---- グリル: 車体色の枠・蜂の巣の網・中央の飾り ----
const XT = curve([[.7, 0], [.955, 0], [1, .0017], [1.03, .0047], [1.06, .0092], [1.0878, .0166], [1.1, .0208], [1.1275, .0318]]), X0 = (z, y) => 2.434 - .12 * z * z - XT(y); // 枠の前面
const ROW = [[.7503, .8447, .031, .042], [.8644, .9595, .031, .042], [.9765, 1.068, .046, .05]]; // 開口の下端・上端・上の角の落とし（たて・よこ）
function clip(P, Q) { // 凸多角形Pを凸多角形Q(反時計回り)の内側だけ残す
  for (let i = 0; i < Q.length && P.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length], s = p => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]), O = []; for (let k = 0; k < P.length; k++) { const p = P[k], q = P[(k + 1) % P.length], sp = s(p), sq = s(q); if (sp >= 0) O.push(p); if (sp >= 0 !== sq >= 0) { const t = sp / (sp - sq); O.push([lerp(p[0], q[0], t), lerp(p[1], q[1], t)]); } } P = O; }
  return P;
}
const areaOf = P => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
function grille(add) {
  const hole = ([a, b, c, w], g = 0) => { const L = -.45, k = g * .45; return smoothPoly([[L, a - g], [.377 + k, a - g, .016], [.417 + g, a + .025 - k, .012], [.417 + g, b - c + k, .013], [.417 - w + k, b + g, .02], [L, b + g]], 7); };
  const holes = ROW.map(r => poly(hole(r, .006)));
  // 前面（平ら）
  const inPts = [[0, 1.0878], [.3725, 1.0878, .022], [.4355, 1.0245, .022], [.4355, .76, .02], [.402, .7275, .018], [0, .7275]], outPts = [[0, 1.1275], [.4225, 1.1275, .003], [.4715, 1.0745, .004], [.4715, .7305, .008], [.4139, .7155, .01], [0, .7155]];
  const IN = smoothPoly(inPts, 5), OUT = smoothPoly(outPts, 5), inF = poly([[-.3, 1.0878], ...IN, [-.3, .7275]]);
  const face = skin(range(0, .444, .0222), [...range(.72, .94, .044), ...range(.952, 1.094, .0118)], (z, y) => [X0(z, y), y, z], true);
  add('grille', cut(face, both((x, y, z) => inF(z, y), ...holes.map(h => (x, y, z) => -h(z, y))), { depth: .042, r: .006, dir: [-1, 0, 0], join: (x, y, z) => inF(z, y) < .003 }));
  // 枠のふち（外へ向かって斜めに落ちる面）
  { const L = []; for (let i = 0; i < IN.length - 1; i++) { const n = Math.max(1, Math.ceil(Math.hypot(IN[i + 1][0] - IN[i][0], IN[i + 1][1] - IN[i][1]) / .04)); for (let k = 0; k < n; k++) { const t = k / n; L.push([lerp(IN[i][0], IN[i + 1][0], t), lerp(IN[i][1], IN[i + 1][1], t), lerp(OUT[i][0], OUT[i + 1][0], t), lerp(OUT[i][1], OUT[i + 1][1], t)]); } } L.push([...IN.at(-1), ...OUT.at(-1)]);
    const back = (z, y) => { const c = shell(sZ(Math.max(.2, z), y), y)[0], h = hoodEdgeX(z) - .003; return y > 1.1 ? h : y < .728 ? 2.42 - .12 * z * z : lerp(c + .004, h, smooth(1.07, 1.1, y)); };
    const V = [-.004, 0, .003, .008, 1, 2, 3, 4]; // 前面の下にもぐる→角の丸み→斜面→外の角→奥
    const g = skin(L.map((_, i) => i), V, (i, v) => { const [z0, y0, z1, y1] = L[i], w = Math.hypot(z1 - z0, y1 - y0), xi = X0(z0, y0), xo = back(z1, y1), P = d => [lerp(z0, z1, d / w), lerp(y0, y1, d / w)]; let q, x;
      if (v < 1) { q = P(v); const sl = (xi - xo) / w; x = v <= 0 ? xi - .0004 - Math.max(0, v + .004) * .06 : xi - sl * over(v - .0022, .0022) - .0006; } else { q = P(v === 1 ? w - .003 : v === 2 ? w - .0005 : w); x = v === 1 ? lerp(xi, xo, 1 - .003 / w) : v === 2 ? xo - .0004 : v === 3 ? xo - .004 : xo - .03; }
      return [x, q[1], Math.max(0, q[0])]; }, true); add('grille', cut(g, null, { rim: false })); }
  // 網: 横長の六角形をつなぐ細い桟。正面だけ明るく、奥へのびる壁は暗い（寸法は実車写真から）
  const pitch = .2068, HA = [.0792, .0492], HB = [.0542, .0242], V = .0193, bw = .0019, face_ = [], wall = [];
  ROW.forEach((r, ri) => {
    const yc = (r[0] + r[1]) / 2, O = hole(r, -.0002).map(p => [Math.max(-.0005, p[0]), p[1]]), Q = areaOf(O) < 0 ? [...O].reverse() : O, X = (z, y, d) => [X0(z, y) - d, y, z];
    const bar = (a, b, near = .0055) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = (b[0] - a[0]) / l, v = (b[1] - a[1]) / l, e = bw * .55, L = [[-e, -1], [l + e, -1], [l + e, 1], [-e, 1]].map(([t, s]) => [a[0] + u * t - v * bw * s, a[1] + v * t + u * bw * s]), P = clip(L, Q); if (P.length < 3) return;
      for (let i = 1; i < P.length - 1; i++) face_.push(...X(...P[0], near), ...X(...P[i + 1], near), ...X(...P[i], near)); for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], A = X(...p, near), B = X(...q, near), C = X(...q, near + .019), D = X(...p, near + .019); wall.push(...A, ...B, ...C, ...A, ...C, ...D); } };
    for (let i = -1; i < 2; i++) { const c = (i + .5) * pitch, [t, h] = HA; for (const k of [1, 0, -1]) bar([c - h, yc + 2 * k * V], [c + h, yc + 2 * k * V]); for (const s of [1, -1]) for (const k of [1, -1]) { bar([c + s * h, yc], [c + s * t, yc + k * V]); bar([c + s * t, yc + k * V], [c + s * h, yc + 2 * k * V]); if (i === 1 && s > 0) bar([c + t, yc + k * V], [.43, yc + k * V], .009); } }
    for (let i = 0; i < 2; i++) for (const k of [1, -1]) bar([i * pitch - HB[1], yc + k * V], [i * pitch + HB[1], yc + k * V]);
    // 枠の下側から網へのぼる、台形の斜面（車体色）
    const ramp = i => i === 1 || (i === 0 && ri === 1); for (const i of [0, 1]) if (ramp(i)) { const zc = i * pitch, a = r[0], P = [[.0425, a - .0015, .0035], [.0145, a + .019, .0095]], f = [], e = [], v = (sz, k, back) => { const z = zc + sz * P[k][0], y = P[k][1]; return [X0(z, y) - (back ? .034 : P[k][2]), y, z]; }; const A = v(1, 0), B = v(-1, 0), C = v(-1, 1), D = v(1, 1), A2 = v(1, 0, 1), B2 = v(-1, 0, 1), C2 = v(-1, 1, 1), D2 = v(1, 1, 1); for (const q of [[A, B, C], [A, C, D], [A, D, D2], [A, D2, A2], [B, B2, C2], [B, C2, C], [D, C, C2], [D, C2, D2]]) f.push(...q.flat()); const w = geo(f, null, null); if (zc === 0) { const m = w.attributes.position; for (let i = 0; i < m.count; i++) m.setZ(i, Math.max(0, m.getZ(i))); w.computeVertexNormals(); } add('grille', w); }
  });
  add('mesh', geo(face_, null, null)); add('meshWall', geo(wall, null, null));
  add('dark', cut(frontSkin(0, .46, .72, 1.1, .05, (z, y) => X0(z, y) - .105), null, { rim: false }));
  for (let y = .7565; y < .955; y += .0165) add('fins', at(box(.03, .0035, .42), 2.345, y, .21, 0, 0, .35));
  // 中央の三角プレートとレーダー窓
  const T = (k, r) => smoothPoly([[0, 1.0945], [.101, .9155], [-.101, .9155]].map(([a, b]) => [a * k, 1.004 - .029 + (b - .975) * k, r]), 5), F = (g, x) => onFace(g, x, 0, 0, Math.PI / 2);
  add('centerGloss', F(extrude(T(1, .02), .034, { bevel: .006, seg: 3 }), 2.4135), F(extrude(T(.86, .014), .006, { bevel: .0016 }), 2.4438)); add('centerSilver', at(mark(.0448, .0085, { bevel: .0016 }), 2.4472, .9765, 0, 0, Math.PI / 2, 0));
  add('centerBlack', at(rbox(.04, .098, .137, .004, 2), 2.4135, .7975, 0));
}
const hoodEdgeX = z => { for (let i = EDGE.length - 1; i > 0; i--) if (EDGE[i - 1][1] >= z) { const a = EDGE[i - 1], b = EDGE[i]; return lerp(a[0], b[0], clamp((a[1] - z) / (a[1] - b[1]))); } return EDGE[0][0]; };
const flipIdx = g => { if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; } } else { const p = g.attributes.position; for (let i = 0; i < p.count; i += 3) for (let k = 0; k < 3; k++) { const a = p.array, u = i * 3 + k, w = u + 3, t = a[u]; a[u] = a[w]; a[w] = t; } } };

// ---- 前バンパー ----
function bumpers(add) {
  // GSR: 黒い棚＋ダークチタンの輪が左右に1つずつ、下でつながる
  const bz = curve([[0, 2.478], [.2, 2.476], [.4, 2.467], [.54, 2.453], [.572, 2.447], [.588, 2.437], [.66, 2.386], [.68, 2.372]]);
  const bk = curve([[.36, -.25], [.405, -.187], [.45, -.127], [.48, -.087], [.515, -.043], [.54, -.02], [.565, -.008], [.6, -.003], [.65, 0], [.694, 0], [.6985, -.0025], [.702, -.0085], [.7095, -.037], [.7155, -.065], [.722, -.09], [.7275, -.112], [.74, -.16]]);
  const bump = skin([...range(0, .54, .06), .558, .572, .579, .585, .592, .602, .62, .64, .655, .665], [...range(.395, .565, .0114), .59, .62, .65, .675, .688, .693, .6955, .698, .7005, .7035, .7085, .714, .7205, .727, .7335], (z, y) => [bz(z) + bk(y), y, z], true);
  const tz = poly(outline([[-.3, .5195, 0], [.1995, .5195, .006], [.2085, .532, .008], [.2095, .6476, .014], [.5905, .6476, .014], [.596, .56], [.597, .47], [.597, .4155, .005], [-.3, .4175, 0]])), op = poly(outline([[.2475, .581, .003], [.5475, .581, .003], [.5455, .6235, .007], [.247, .6235, .003]])), low = poly(outline([[.2475, .5805, .003], [.5475, .5805, .003], [.546, .5135, .003], [.284, .5135, .004], [.257, .541, .012]])); // 口 / その下の一段奥の板
  add('gsrGloss', cut(bump, both(zy(poly([[-.3, .731], [.6595, .731], [.6585, .411], [.59, .411], [.58, .47], [-.3, .47]])), (x, y, z) => .012 - tz(z, y)), { depth: .04, r: .003 }));
  const tk = curve([[.36, -.3], [.382, -.255], [.387, -.24], [.437, -.142], [.47, -.09], [.488, -.058], [.496, -.041], [.503, -.029], [.514, -.0225], [.54, -.012], [.6, -.001], [.63, 0], [.638, -.003], [.6435, -.0095], [.6465, -.024], [.65, -.06]]);
  const titX = (z, y) => 2.498 - .06 * z * z - .45 * over(z - .573, .004) + tk(y), tit = skin([...range(0, .546, .021), .558, .5655, .5695, .5735, .578, .587, .599], [.408, ...range(.414, .48, .0132), .488, .4935, .498, .503, .509, .518, .535, .555, .58, .605, .625, .632, .637, .641, .6445, .6475, .65], (z, y) => [titX(z, y), y, z], true);
  add('gsrTitan', cut(tit, both(zy(tz), zy(not(op)), zy(not(low))), { depth: .06, r: .0035 }), cut(tit, zy(grow(low, .002)), { lift: -.0065, depth: .03, r: .003 }));
  add('gsrDark', at(rbox(.01, .1, .34, .002, 1), 2.4, .585, .386), at(rbox(.02, .12, .3, .004, 1), 2.43, .6, 0));
  add('sensor', at(rbox(.016, .033, .064, .003, 2), 2.4715, .6745, .3575), at(new THREE.CylinderGeometry(.0085, .0095, .008, 18), 2.4795, .6755, .3402, 0, 0, Math.PI / 2)); add('sensorRing', at(new THREE.TorusGeometry(.0088, .0011, 6, 26), 2.4836, .6755, .3402, 0, Math.PI / 2, 0));
  // GLS・BLACK Edition: 車体色。上の帯 → 一段奥の横長の口 → 縦のみぞで区切られた3枚の板（公式写真から）
  const cx = curve([[-.3, 2.45], [0, 2.454], [.3, 2.444], [.5, 2.42], [.6, 2.394], [.66, 2.3685], [.7, 2.35]]), ck = curve([[.36, -.17], [.4, -.115], [.44, -.066], [.48, -.03], [.52, -.008], [.56, 0], [.69, 0], [.7, -.003], [.708, -.012], [.72, -.045], [.735, -.09]]);
  const cr = new Map(), side = (z, y) => { const k = Math.max(.5, z) + y * 1e3; let c = cr.get(k); if (c === undefined) cr.set(k, c = shell(sZ(Math.max(.5, z), y), y)[0]); return c; };
  const face = (z, y) => lerp(cx(z) + ck(y), side(z, y), smooth(.54, .66, z)), rec = poly(smoothPoly([[-.3, .6365], [.548, .6365, .02], [.6, .572, .02], [.694, .404], [.694, .3], [-.3, .3]])), rows2 = [...range(.38, .55, .0124), ...range(.558, .61, .0074), .62, .63, .64, .65, .667, .685, .694, .7, .706, .713, .7205, .7265, .7325]; // rec: 一段奥まる範囲
  const up = skin([...range(0, .5, .025), ...range(.512, .672, .0095)], rows2, (z, y) => [face(z, y) + .0008 * smooth(.645, .66, z), y, z], true), floor = skin([...range(0, .5, .025), ...range(.512, .7, .0125)], rows2.filter(y => y < .66), (z, y) => [face(z, y) - lerp(.0135, .024, smooth(.556, .588, y)) * smooth(.71, .62, z), y, z], true);
  const gz = poly([[-.3, .731], [.56, .731], [.575, .7262], [.6705, .7262], [.6705, .404], [-.3, .404]]), slot = poly(smoothPoly([[.262, .5885, .005], [.485, .5885, .006], [.503, .606, .008], [.495, .6225, .005], [.262, .6225, .005]])), slot0 = poly(smoothPoly([[-.2, .5885, .005], [.187, .5885, .005], [.187, .6225, .005], [-.2, .6225, .005]]));
  add('glsPaint', cut(up, both(zy(gz), zy(not(rec))), { depth: .03, r: .0045, join: (x, y, z) => z > .668 }), cut(floor, both(zy(gz), zy(grow(rec, .006)), zy(not(slot)), zy(not(slot0))), { depth: .04, r: .003, join: (x, y, z) => rec(z, y) < .004 }));
  const plate = (z0, z1, bend) => skin(range(z0, z1, .0125), [...range(.385, .565, .0125), .571, .58], (z, y) => { const d = bend ? (z - .478) * .838 + (y - .574) * .546 : 0; return [face(z, y) + .0015 - (d > 0 ? .42 * d * d / (d + .004) : 0), y, z]; }, true); // 外の端は斜めに落とす
  const pA = plate(0, .19, 0), pB = plate(.21, .64, 1), zyR = P => zy(poly(smoothPoly(P)));
  add('glsPaint', cut(pA, zyR([[-.156, .574, .006], [.156, .574, .006], [.18, .404, .006], [-.18, .404, .006]]), { depth: .026, r: .004 }), cut(pB, zyR([[.226, .574, .008], [.517, .574, .012], [.62, .404, .012], [.255, .404, .008]]), { depth: .026, r: .004 }));
  add('glsPaint', cut(pA, zyR([[-.1, .466, .008], [.1, .466, .008], [.128, .4085, .004], [-.128, .4085, .004]]), { lift: .0045, depth: .008, r: .0028 }), cut(pB, zyR([[.33, .466, .008], [.452, .466, .008], [.498, .4085, .004], [.3, .4085, .004]]), { lift: .0045, depth: .008, r: .0028 })); // 下の浮き出し
  add('glsDark', at(rbox(.014, .07, .53, .003, 1), 2.362, .605, .255), cut(skin(range(0, .7, .05), [0, 1], (z, v) => [lerp(face(z, .404) - .012, 2.1, v), .4065, z]), null, { rim: false })); for (const y of [.5985, .6125]) add('glsDark', at(rbox(.012, .0035, .225, .001, 1), 2.38, y, .374, 0, .1, 0));
  for (const [z, y] of [[.262, .6865], [.7135, .651]]) { const c = z < .5 ? [face(z, y) + .0004, y, z] : shell(sZ(z, y), y, .0004), a = z < .5 ? Math.PI / 2 : angle(sZ(z, y), y); add('glsDark', at(new THREE.TorusGeometry(.0118, .0009, 6, 28), ...c, 0, a, 0)); } // 超音波センサー
  // ---------------- 下まわり（公式写真: 中央は3列×2段の格子、両わきに けん引フック、その外になめらかな板と灰色の整流板） ----------------
  const valance = (key, back) => { // back: バンパーの下端が奥にあるGSRでは、その分だけ下げる
    const lx = (z, y) => face(z, .404) - .03 - back * smooth(.72, .5, z) - (.404 - y) * .62, S = skin([...range(-.02, .5, .026), ...range(.52, .8, .014)], range(.298, .42, .0125), (z, y) => [lx(z, y), y, z], true);
    const rect = (z0, z1, y0, y1, r = .0045) => zy(not(poly(smoothPoly([[z0, y0, r], [z1, y0, r], [z1, y1, r], [z0, y1, r]])))), slots = []; for (const [y0, y1] of [[.3355, .3555], [.3645, .389]]) slots.push(rect(-.084, .084, y0, y1), rect(.0975, .264, y0, y1));
    add(key, cut(S, both(zy(poly([[-.02, .3165], [.4265, .3155], [.4265, .42], [-.02, .42]])), ...slots, zy(not(poly(smoothPoly([[.291, .3355, .008], [.388, .3355, .012], [.407, .356, .01], [.407, .389, .005], [.291, .389, .005]]))))), { depth: .024, r: .0028, join: (x, y, z) => z < .002 }));
    add(back ? 'gsrDark' : 'glsDark', cut(skin(range(0, .41, .04), [.318, .405], (z, y) => [lx(z, y) - .034, y, z], true), null, { rim: false })); // 格子の奥。見えている側の下まわりだけに付ける
    { const X = lx(.35, .36); add(key, tube([[X - .05, .397, .318], [X - .018, .378, .319], [X - .004, .356, .325], [X, .3475, .3475], [X - .004, .356, .37], [X - .018, .378, .376], [X - .05, .397, .377]], .0072, { seg: 32, k: 9 })); } // けん引フック
    add(key, cut(S, zy(poly(outline([[.4305, .3035, .006], [.648, .3035, .03], [.7, .3345], [.762, .4075, 0], [.762, .42, 0], [.4305, .42, 0]]))), { depth: .014, r: .003 }), at(rbox(.012, .012, .03, .003, 1), lx(.49, .372) + .003, .372, .49));
    add(key + 'F', cut(skin([...range(.42, .6, .03), ...range(.615, .82, .014)], range(.262, .425, .0135), (z, y) => [lx(z, y) - .004 - .5 * Math.max(0, .305 - y), y, z], true), zy(poly(outline([[.432, .2747, .006], [.745, .2915], [.7769, .322], [.808, .4115, 0], [.808, .42, 0], [.75, .42, 0], [.75, .4], [.694, .338], [.645, .311], [.432, .311, 0]]))), { depth: .01, r: .0035 })); // タイヤの前の整流板
  };
  valance('chinS', 0); valance('chinG', .1);
  add('chin', cut(skin(range(0, .42, .0105), range(.258, .33, .024), (z, y) => [2.17 - (.33 - y) * .5 + .0045 * Math.sin(z * 60), y, z], true), zy(poly(smoothPoly([[-.02, .2615, 0], [.415, .2615, .01], [.415, .326, .01], [-.02, .326, 0]]))), { depth: .012, r: .003, join: (x, y, z) => z < .002 })); // 奥の下板（縦の波つき）
  { const g = extrude(smoothPoly([[-.02, .3], [-.02, .182], [.082, .182, .02], [.2, .26, .03], [.25, .268, .02], [.26, .3]], 4), .42, { bevel: .012, seg: 2 }); add('chin', at(g, 2.08, 0, 0, 0, -Math.PI / 2, 0)); } // 中央の張り出し
}
// ================= 後ろまわり =================
export const HINGE = [-2.722, .803]; // あおりの回転中心
const sB = (z, y) => { let a = SR, b = -2.5; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; shell(m, y, 0, true)[2] > z ? b = m : a = m; } return (a + b) / 2; }; // 後ろから見た位置zにあたる道のり
// 並んだ断面の帯。P=[x,y]の列, z0(x,y)→始まり, z1=終わり。向きは「後ろ・上」に合わせる
const ledge = (P, z0, z1, n = 6) => { const f = (t, i) => { const [x, y] = P[i]; return [x, y, lerp(typeof z0 === 'function' ? z0(x, y) : z0, z1, t)]; }, mk = flip => skin(Array.from({ length: n + 1 }, (_, i) => i / n), P.map((_, i) => i), f, flip); let S = mk(false), d = 0; for (let k = 0; k < S.N.length; k += 3) d += -S.N[k] + S.N[k + 1] * .8; if (d < 0) S = mk(true); return cut(S, null, { rim: false }); };
const flat = (...q) => { const g = geo(q.flatMap(([a, b, c, d]) => [...a, ...b, ...c, ...a, ...c, ...d]), null, null); return g; }; // 四角い面

// ---------------- 後バンパー（実車写真2枚と外観図の線を突き合わせた位置） ----------------
const PLATE = .4; // ナンバーは上が前へ倒れて付く
function rearBumper(put) {
  const add = (k, ...g) => put(k, ...g.map(q => at(q, 0, 0, 0, 0, 0, 0, [1, 1, .985]))); // 車体の幅に合わせて少しすぼめる
  const L = RBUMP.len, X = rbS, Z = z => L - z; // 位置は「道のりと高さ」で書く。X=横から見た位置, Z=後ろから見た位置
  const line = (P, n = 8) => { const c = new THREE.CatmullRomCurve3(P.map(p => v3(p[0], p[1], 0)), false, 'centripetal'), m = (P.length - 1) * n; return Array.from({ length: m + 1 }, (_, i) => { const q = c.getPoint(i / m); return [q.x, q.y]; }); };
  // 角のふち: 上の辺から前の辺へまわる細い面。O=外の線, I=内の線
  const O = [[Z(.7165), .7972], [Z(.76), .798], [Z(.82), .7987], [X(-2.79), .7995], [X(-2.74), .7997], [X(-2.69), .7985], [X(-2.655), .7958], [X(-2.625), .7893], [X(-2.604), .7755], [X(-2.585), .746], [X(-2.53), .6585], [X(-2.4985), .607], [X(-2.4945), .59], [X(-2.494), .572], [X(-2.4965), .556], [X(-2.503), .5455], [X(-2.513), .541], [X(-2.53), .5395]];
  const I = [[Z(.7165), .7785], [Z(.76), .7785], [Z(.82), .7785], [X(-2.79), .7785], [X(-2.742), .7775], [X(-2.695), .7745], [X(-2.664), .77], [X(-2.642), .764], [X(-2.628), .7545], [X(-2.607), .732], [X(-2.552), .6445], [X(-2.522), .5965], [X(-2.5165), .583], [X(-2.5145), .57], [X(-2.5155), .558], [X(-2.519), .5485], [X(-2.525), .5435], [X(-2.534), .5415]];
  const out = line(O), inn = line(I), front = i => smooth(5.5 * 8, 8.5 * 8, i), R = [[0, -.03], [0, -.0072], [0, -.0026], [.1, 0], [.5, 0], [.93, 0], [1, -.0011], [1.03, -.0056]];
  const rim = cut(skin([-1, ...out.keys()], [0, 1, 2, 3, 4, 5, 6, 7], (i, j) => { const e = i < 0, k = Math.max(0, i), f = front(k), [t, o] = R[j], a = out[k], b = inn[k], h = j ? o - .006 * f * (1 - t) : -.03; return rbump(lerp(a[0], b[0], t), lerp(a[1], b[1], t), e ? Math.min(h, -.03) : h); }, true), null, { rim: false }), rn = rim.attributes.normal, ra = rim.attributes.ao; for (let i = 0; i < ra.count; i++) ra.setX(i, ra.getX(i) * lerp(.12, 1, smooth(-.62, -.02, rn.getY(i)))); add('rbGloss', rim); // 段の下は影
  add('rbDark', cut(skin(out.slice(40).map((_, i) => i + 40).filter(i => i % 2 === 0), [0, 1, 2], (i, v) => { const q = rbump(...out[i], -.0298), b = shell(Math.max(q[0], -2.6), q[1], 0, true)[2]; return [q[0] + [0, .003, .16][v], q[1], [q[2], Math.min(q[2], b) - .014, .69][v]]; }), null, { rim: false })); // 角の内側から車体の裏へ続く暗い面。すき間から向こうの景色が見えないように
  add('rbBlack', cut(skin([-1, ...range(0, 56, 4)], [0, 1], (i, v) => { const a = out[Math.max(0, i)], q = rbump(...a, -.029); q[1] = Math.min(q[1] - .0004, .7975); return i < 0 ? [v ? -2.69 : -2.7, .7958, .7165] : v ? [lerp(q[0], -2.69, .92), lerp(q[1], .7958, .92), lerp(q[2], .765, .92)] : q; }), null, { rim: false })); // 上の面
  // 角の面と、内側へ続く面（1枚の艶のある板）。下のふちはチタンの帯との境目
  const low = line([[X(-2.534), .5415], [X(-2.6), .5465], [X(-2.71), .558], [X(-2.79), .566], [Z(.82), .5735], [Z(.793), .5835], [Z(.772), .5935], [Z(.757), .604], [Z(.745), .612], [Z(.733), .6165]]);
  const M = poly([...smoothPoly([[Z(.3765), .6165], [Z(.392), .648, .006], [Z(.392), .7235, .006], [Z(.7165), .7235, .016]]), ...inn.map((p, i) => [lerp(p[0], out[i][0], .06), lerp(p[1], out[i][1], .06)]), ...low.slice(1)]);
  add('rbGloss', cut(skin([...range(X(-2.49), Z(.7), .0098), ...[.66, .62, .58, .54, .5, .46, .43, .41, .398, .38, .366].map(Z)], [...range(.53, .632, .0042), .6385, .6405, .6425, .65, .67, .69, .71, .722, .735, .75, .765, .779, .79], (s, y) => rbump(s, y, -.0008 - .0024 * smooth(X(-2.59), X(-2.68), s)), true), uv(M), { depth: .007, r: .003, step: .0055 }));
  // 段（樹脂）: 奥から後ろの折れ口まで。外の端は角の内側の壁へ丸く立ち上がる
  const zin = x => .392 - (x + 2.838) * .5, S = [[-2.692, .806], [-2.6985, .7395], [-2.7005, .7374], [-2.76, .7372], [-2.82, .7372], [-2.8275, .7368], [-2.8303, .7353], [-2.8364, .7245], [-2.8368, .7228], [-2.83, .7212]], r = .014, zc = .7163 - r;
  const st = [[0, -1], [0, 0], [.3, 0], [.65, 0], [1, 0], ...[.3, .55, .78, .93, 1].map(t => [1 + t, r - r * Math.sqrt(1 - t * t)]), [2, r + .016], [2, r + .034], [2, .06]];
  add('rbBlack', cut(skin(st.map((_, i) => i), S.map((_, j) => j), (i, j) => { const [t, d] = st[i], [x, y] = S[j]; return [x + Math.max(0, d - r) * .12, d < 0 ? Math.min(y, .7212) : y + d, t <= 1 ? lerp(zin(x), zc, t) : zc + r * (t - 1)]; }, true), null, { rim: false }));
  const slat = (x, y, a, b, tilt = .16) => add('rbBlack', at(rbox(.0112, .0052, b - a, .0017, 1), x, y, (a + b) / 2, 0, 0, tilt)); // すべり止めの細長い山。すき間は水の通り道
  for (let i = 0; i < 5; i++) { const x = -2.8195 + i * .0131; for (const [a, b] of [[zin(x) + .003, .4855], [.506, .5865], [.607, .692]]) slat(x, .7378, a, b); }
  // 内側の壁: 上は立ち、下はナンバーの前の段へ斜めに下りる
  const wy = [.7225, .7, .665, .6525, .648, .6435, .635, .626, .6175, .611, .6, .574], WZ = (x, y) => zin(x) + .002 - .7 * over(.648 - y, .004);
  add('rbBlack', cut(skin([0, 1, 2, 3, 4, 5, 6, 7], wy, (i, y) => { const k = smooth(.648, .64, y), [x, d] = [[lerp(-2.835, -2.8, k), lerp(.012, .0065, k)], [-2.8385, .0045], [-2.8388, .0012], [-2.836, 0], [-2.8, 0], [-2.75, 0], [-2.7, 0], [-2.699, .03]][i]; return [x, y, WZ(x, y) + d]; }), null, { rim: false }));
  // ナンバーの後ろの板と、その下の段
  const px = y => -2.6715 - Math.tan(PLATE) * (.685 - y), pz = [0, .1, .2, .274, .2815, .2855, .287, .287], pd = [0, 0, 0, 0, .0006, .003, .0075, .04];
  add('rbBlack', cut(skin(range(0, 7, 1), [.8, .75, .7, .66, .6505, .646, .6425, .63, .61, .588], (i, y) => { const k = clamp((.646 - y) / .054), x = y > .646 ? px(y) : lerp(px(.646), -2.716, k ** .8); return [x + pd[i], y, pz[i] * (1 - .115 * k)]; }, true), null, { rim: false }));
  const cy = x => .5925 + (x + 2.742) * .1665; // まん中の段。後ろへ少し下がる
  add('rbBlack', cut(skin(range(0, 1, .25), [-2.7, -2.75, -2.8, -2.832, -2.836, -2.838], (t, x) => [x, cy(x) - (x < -2.835 ? .0012 : 0), t * (WZ(x, cy(x)) + .004)], true), null, { rim: false }));
  for (let i = 0; i < 6; i++) { const x = -2.8265 + i * .0131, e = WZ(x, cy(x)) - .006; for (const [a, b] of [[.0115, .0915], [.1155, .1995], [.2225, e]]) slat(x, cy(x) + .0006, a, b, .32); }
  // 下の帯（GSRはダークチタン）。まん中は細く、左右は太い。外の端は斜めの面になって角の下へ回り込む
  const C = [[-2.8, .5815], [-2.836, .5768], [-2.8388, .5752], [-2.8402, .5722], [-2.84, .566], [-2.838, .5595], [-2.834, .553], [-2.826, .5475], [-2.811, .5415], [-2.78, .5345], [-2.74, .528]], D = [[-2.8, .6205], [-2.8425, .6068], [-2.8452, .6048], [-2.8466, .6012], [-2.8462, .588], [-2.8435, .572], [-2.838, .5585], [-2.829, .5485], [-2.812, .54], [-2.78, .533], [-2.74, .527]];
  const K = D.map(([x, y], j) => [j && j < 9 ? x + .005 * (1 - j / 9) : x, y]), js = range(0, 10, 1), P = f => cut(skin(f.map((_, i) => i), js, (i, j) => f[i](j), true), null, { rim: false }), sec = (A, z) => j => [A[j][0], A[j][1], typeof z === 'function' ? z(A[j][1]) : z], mid = (A, B, t, z) => j => [lerp(A[j][0], B[j][0], t), lerp(A[j][1], B[j][1], t), z], zf = y => .706 + .012 * clamp((.6048 - y) / .055);
  add('rbTitan', P([sec(C, 0), sec(C, .12), sec(C, .24), sec(C, .342)]), P([sec(C, .342), mid(C, K, .5, .358), sec(K, .374), sec(D, .4)]), P([sec(D, .4), sec(D, .5), sec(D, .6), sec(D, zf)]));
  // 外の端の斜めの面: 上の端の点 → 下の端の点 を、角のふちに沿って並べる
  const T = [[74, -2.8, .5395, .717, .004], [62, -2.793, .5375, .7155, .006], [54, -2.785, .5355, .7145, .007], [46, -2.775, .533, .714, .008], [38, -2.758, .5305, .716, .007], [29, -2.73, .526, .725, .006], [20, -2.665, .52, .741, .005], [10, -2.6, .519, .77, .004], [2, -2.55, .53, .81, .001]].map(([i, ...e]) => { const [s, y] = i > 72 ? [Z(.737), .617] : low[i]; return i > 72 ? [-2.8165, .6152, .7447, ...e] : [...rbump(s, y + .0065, -.0042), ...e]; });
  const tail = ([x0, y0, z0, x1, y1, z1, b]) => j => { const t = clamp((j - 1) / 9) ** 1.6, w = b * 4 * t * (1 - t); return [lerp(x0, x1, t) - w * .75, lerp(y0, y1, t), lerp(z0, z1, t) + w * .65]; };
  const F = curve(D.slice(1, 9).map(([x, y]) => [-y, x])); // 折れ目の断面（高さ→奥行き）
  add('rbTitan', P([j => { const y = lerp(.6068, .5405, clamp((j - 1) / 9) ** 1.6); return [j ? F(-y) : -2.8, j ? y : .6205, zf(y)]; }, ...T.map(tail)]), flat([[-2.8, .6205, .706], [-2.8425, .6068, .706], [-2.8168, .6155, .7442], [-2.8, .6205, .738]]));
  add('rbDark', at(box(.02, .27, .76), -2.635, .665, .38), at(box(.08, .06, .13), -2.655, .822, .772), at(box(.12, .008, .72), -2.71, .557, .36));
  for (const z of [.43, .7312]) { const q = rbump(Z(z), .678, -.0031), n = rbump(Z(z), .678, .0069); add('rbSensor', at(new THREE.TorusGeometry(.0116, .0007, 5, 30), 0, 0, 0, 0, Math.atan2(n[0] - q[0], n[2] - q[2]), 0).translate(...q)); } // 駐車センサーのふち
}
// ---------------- テールランプ（後ろから側面へ回り込む） ----------------
// 中の部品は、レンズの奥の折れた面に並ぶ。u=たての光る帯の前の縁からの道のり, y=高さ, d=手前への張り出し
const TLF = curve([[.85, -2.5], [.874, -2.4875], [.908, -2.508], [.947, -2.533], [.987, -2.5435], [1.09, -2.543], [1.28, -2.5395]]), TLX = curve([[.87, -2.6185], [.93, -2.617], [1.11, -2.6085], [1.18, -2.6], [1.25, -2.592]]), TLZ = curve([[.87, .86], [.93, .8595], [1.11, .8555], [1.18, .85], [1.25, .844]]), TLU = [0, .06, .1127, .2043, .2288], TLR = [.007, .012, .016, .006], tlRow = new Map();
function tlRowAt(y) {
  let r = tlRow.get(y); if (r) return r; const c = clamp(y, .87, 1.25), F = shell(TLF(y), y, -.0045, true), k = smooth(1.06, 1.15, y);
  const P = [[F[0], F[2]], [TLX(c), TLZ(c)], [lerp(-2.656, -2.644, k), lerp(.831, .824, k)], [-2.7065, .8145], [-2.737, .728], [-2.738, .7035]], D = [], L = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]);
  for (let i = 0; i < 5; i++) { const l = i ? TLU[i] - TLU[i - 1] : L; D.push([(P[i + 1][0] - P[i][0]) / l, (P[i + 1][1] - P[i][1]) / l]); } r = { A: P[1], D, L }; tlRow.set(y, r); return r;
}
function tl(u, y, d = 0) {
  const { A, D } = tlRowAt(y); let x = A[0] + D[0][0] * u, z = A[1] + D[0][1] * u, tx = D[0][0], tz = D[0][1];
  for (let i = 0; i < 4; i++) { const r = TLR[i], t = (u - TLU[i]) / r; if (t <= -1) break; const g = r * (t >= 1 ? t : (t + 1) ** 2 / 4), h = t >= 1 ? 1 : (t + 1) / 2, a = D[i + 1][0] - D[i][0], b = D[i + 1][1] - D[i][1]; x += a * g; z += b * g; tx += a * h; tz += b * h; }
  const l = Math.hypot(tx, tz); return [x + tz / l * d, y, z - tx / l * d];
}
function tailLamp(add) {
  const S = (us, vs, d) => skin(us, vs, typeof d === 'function' ? (u, y) => tl(u, y, d(u, y)) : (u, y) => tl(u, y, d), true), uz = z => TLU[2] + (.8145 - z) / .0865 * .0916, W = .0115, O = grow(tailOut, -.0025); // 後ろの面の位置z→u
  const T = (P, o = {}, d = 0) => { const Q = smoothPoly(P), a = Q.map(p => p[0]), b = Q.map(p => p[1]); return cut(S(range(Math.min(...a) - .001, Math.max(...a) + .001, .0105), range(Math.min(...b) - .001, Math.max(...b) + .001, .012), d), uv(poly(Q)), { depth: W, r: .002, ...o }); };
  const swell = curve([[-2.69, 0], [-2.665, .0025], [-2.645, .0055], [-2.622, .0105], [-2.602, .0125], [-2.582, .0112], [-2.56, .0085], [-2.544, .0055], [-2.52, .003], [-2.48, .0015]]), lens = (s, y, o = 0) => { const q = shell(s, y, 0, true), e = 1 - clamp((tailShape(q[0], y) - .002) / .011); return shell(s, y, o + swell(s) * smooth(1.265, 1.12, y) * (1 - e * e), true); };
  const lg = [[...range(-2.44, -2.62, .009), ...range(-2.6315, SR + .69, .0115)], range(.842, 1.287, .0112)];
  add('tailLens', cut(skin(...lg, (s, y) => lens(s, y), true), O, { rim: false }));
  { // レンズのふちの黒い枠: 輪郭に沿って、内側へ細く、奥へ深く折り返す
    const Q = [], e = sB(.7035, 1.06), ln = (a, b) => x => a[1] + (x - a[0]) * (b[1] - a[1]) / (b[0] - a[0]), side = TAIL_P.filter(p => p[0] > -2.575), top = side[0][1] > 1.1 ? side : [...side].reverse(), t = top[0], b = top.at(-1), yt = ln(t, [-2.9, 1.2795]), yb = ln(b, [-2.9, .8545]);
    for (const s of range(e, sAt(t[0]) - .012, .02)) Q.push([s, yt(shell(s, 1.27, 0, true)[0])]); for (const p of top) Q.push([sAt(p[0]), p[1]]); for (const s of range(sAt(b[0]) - .012, e, .02)) Q.push([s, yb(shell(s, .86, 0, true)[0])]);
    const N = Q.map((p, i) => { const a = Q[Math.max(0, i - 1)], c = Q[Math.min(Q.length - 1, i + 1)], x = c[0] - a[0], y = c[1] - a[1], l = Math.hypot(x, y); return [y / l, -x / l]; }), sg = N[Q.length >> 1][0] > 0 ? -1 : 1, V = [[1, -.03], [1, -.0026], [.75, -.0016], [0, -.0012], [0, -.03]];
    add('tailDark', cut(skin(Q.map((_, i) => i), V.map((_, j) => j), (i, j) => { const w = .0026 + V[j][0] * lerp(.0048, .008, smooth(1.2, 1.262, Q[i][1])); return lens(Q[i][0] + sg * N[i][0] * w, Q[i][1] + sg * N[i][1] * w, V[j][1]); }), null, { rim: false })); }
  // 奥の暗い箱と、口までの壁
  const us = range(-.165, TLU[4], .012), sOf = curve([[-.165, -2.4], [-.1, -2.47], [-.04, -2.543], [0, -2.612], [.06, -2.668], [.1127, -2.745], [.2043, -2.8615], [.2288, sB(.7035, 1)]]);
  add('tailDark', shade(cut(S(us, [...range(.852, 1.0725, .0245), 1.0735, 1.0745, 1.099, 1.1005, 1.1025, 1.1155, 1.1175, 1.132, 1.15, ...range(1.17, 1.28, .022)], -W), (x, y) => tailShape(x, y) - .005, { rim: false }), (x, y) => 1 - .62 * smooth(1.0995, 1.102, y) * smooth(1.1185, 1.116, y))); // 2つのL字のすき間は奥が暗い
  for (const y of [.8565, 1.2765]) add('tailDark', shade(cut(skin(us, [0, 1, 2], (u, v) => { const s = sOf(u), q = shell(s, y, -.0012, true), e = tl(u, y, -W); return [lerp(q[0], e[0], v / 2), y, lerp(q[2], e[2], v / 2)]; }), null, { rim: false }), () => .7));
  add('tailDark', cut(skin(range(.857, 1.276, .03), [0, 1], (y, v) => shell(sB(.7035, y), y, -.0012 - .045 * v, true)), null, { rim: false })); // あおり側の端の壁
  // 光る帯: 上下に向かい合うL字。角をまわって後ろの面まで伸びる
  const R = uz(.724), c = TLU[1];
  add('tailRed', T([[R, 1.1165, .003], [R, 1.1375, .003], [c + .004, 1.1375, .005], [c, 1.2475, .003], [.021, 1.2475, .004], [0, 1.2225, .004], [0, 1.1165, .002]]), T([[R, 1.0735, .003], [R, 1.1015, .003], [0, 1.1015, .002], [0, .889, .004], [.013, .8705, .004], [c, .8705, .004], [c, 1.0735, .005]]));
  add('tailRed', T([[uz(.805), 1.163, .012], [uz(.7255), 1.163, .012], [uz(.7255), 1.2445, .012], [uz(.805), 1.2445, .012]], {}, -.003), T([[c + .031, .8705, .004], [uz(.733), .8705, .004], [uz(.733), .8965, .004], [c + .031, .8965, .004]], {}, -.004));
  { const w = .0058, n = 23, a = [], h = []; for (let i = 0; i < n; i++) for (const t of [.04, .5, .96]) { a.push(-.0016 - w * (i + t)); h.push(t === .5 ? -.0008 : -.0034); } a.reverse(); h.reverse(); // 側面はたてのすじ入り
    add('tailSide', cut(S(a, range(.853, 1.25, .0125), (u, y) => h[a.indexOf(u)] * smooth(.86, .885, y) - .001), (x, y, z, u) => Math.min(tailShape(x, y) - .0045, 1.2475 - y, -u - .0016), { rim: false })); }
  // 透明レンズ2つ。外よりのところは粒、残りは細い横すじ。8の字の銀の枠の中に収まる
  const u0 = TLU[2] + .0012, u1 = uz(.7275), m = .0078, F = smoothPoly([[u0 - m + .009, .8995, .002], [u1 + m - .009, .8995, .003], [u1 + m, .9085, .003], [u1 + m, .974, .002], [u1 + m - .0085, .9825, .002], [u1 + m, .991, .002], [u1 + m, 1.0555, .003], [u1 + m - .009, 1.0645, .003], [u0 - m + .009, 1.0645, .002], [u0 - m, 1.0555, .002], [u0 - m, .9915, .002], [u0 - m + .009, .9825, .002], [u0 - m, .9735, .002], [u0 - m, .9085, .002]], 2), Fc = areaOf(F) > 0 ? F : [...F].reverse();
  add('tailGrey', shade(cut(S(range(u0 - m, u1 + m, .0105), range(.8995, 1.0645, .012), -.0085), uv(grow(poly(F), -.0008)), { rim: false }), () => .8));
  add('tailGrey', band(insetPoly(Fc, .0011), insetPoly(Fc, -.0009), (u, y, o) => tl(u, y, o), .0012, .0125, { closed: true, deep: .25 }));
  for (const [a, b] of [[.986, 1.057], [.907, .978]]) {
    const P = smoothPoly([[u0 + .008, a, .002], [u1 - .005, a, .003], [u1, a + .005, .003], [u1, b - .005, .003], [u1 - .005, b, .003], [u0 + .008, b, .002], [u0, b - .008, .002], [u0, a + .008, .002]], 2), xs = [], hx = [], ys = [], hy = [], e = u0 + (u1 - u0) * .34, nx = 4, ny = 11;
    for (let i = 0; i < nx; i++) for (const t of [.05, .5, .95]) { xs.push(lerp(u0, e, (i + t) / nx)); hx.push(t === .5 ? .0011 : 0); } for (const t of [.05, .35, .68, 1]) { xs.push(lerp(e, u1 + .0004, t)); hx.push(.0004); } xs[0] = u0 - .0004;
    for (let i = 0; i < ny; i++) for (const t of [.05, .5, .95]) { ys.push(lerp(a - .0004, b + .0004, (i + t) / ny)); hy.push(t === .5 ? .0011 : 0); }
    add('tailClear', shade(cut(S(xs, ys, (u, y) => -.0045 + hx[xs.indexOf(u)] + hy[ys.indexOf(y)]), uv(poly(P)), { depth: .005, r: .0009 }), (x, y, z) => { const t = clamp((.8145 - z) / .087); return lerp(.66 + .34 * Math.abs(Math.sin(z * 431 + Math.floor((y - a) / .0065) * 2.4)), lerp(.98, .8, t), smooth(.3, .42, t)) * lerp(.86, 1, smooth(a, b, y)); })); }
  add('tailClear', shade(cut(skin(range(c + .003, R, .0105), [0, 1], (u, v) => tl(u, v ? 1.1475 : 1.1385, v ? -.0112 : -.0012), true), null, { rim: false }), () => .72)); // 上のL字の上に見える銀の段
  add('tailClear', shade(T([[uz(.7205), 1.0695, .001], [uz(.7135), 1.0695, .001], [uz(.7135), 1.137, .001], [uz(.7205), 1.137, .001]], { depth: .008, r: .0008 }, -.0015), () => .72));
}
export function buildRear() {
  const G = {}, add = (k, ...g) => (G[k] ||= []).push(...g);
  // ---------------- あおり ----------------
  const bulge = curve([[.796, .014], [.8175, .0165], [.85, .019], [.9, .0205], [1, .0205], [1.2, .0195], [1.27, .02], [1.29, .0185], [1.36, .0105]]); // 中央のふくらみ
  const low = curve([[.796, -2.7437], [.8175, -2.7462], [.85, -2.7488], [.9, -2.751], [.95, -2.752], [1, -2.7526]]), plain = y => y < .95 ? low(y) : tailX(y);
  // 下の両わきの、くさび形のえぐれ。上の折れ目T・谷V・下の折れ目F
  const gT = z => .893 + .04 * over(z - .566, .02) - .32 * over(.566 - z, .012), gV = z => .857 - .135 * over(.545 - z, .03) - .2 * over(.44 - z, .03), gF = .8175;
  const groove = (z, y) => { const t = gT(z), v = gV(z), d = Math.max(0, (t - v) * .44), lo = v - gF > .002 ? d / (v - gF) : .4, a = (t - y) * .44, b = (y - gF) * Math.min(lo, .6), k = .0009, m = a - b, q = Math.abs(m) < k ? (a + b) / 2 - (m * m + k * k) / (4 * k) : Math.min(a, b); return over(q, .0008) * smooth(.335, .4, z); };
  const side = z => 1 - (1 - clamp((.583 - z) / .07)) ** 2, hz = poly(smoothPoly([[-.3, 1.151], [.0685, 1.151, .022], [.1065, 1.195, .006], [.1065, 1.255, .004], [-.3, 1.255]]));
  const fx = (z, y) => { z = Math.abs(z); const x = plain(y) - bulge(y) * (1 - (z / .7) ** 2) + .0065 * smooth(-.009, .009, 1.2745 - y) * side(z) * smooth(.87, .98, y) + groove(z, y); return lerp(x, tailX(y), smooth(.625, .699, z)); };
  const zs = [...range(0, .06, .02), ...range(.07, .12, .0072), ...range(.14, .32, .03), ...range(.335, .54, .0137), ...range(.5535, .603, .0055), .62, .635, .65, .665, .68, .6965, .7];
  const gy = (z, t) => { if (t >= 4) return t - 4 + .95; const v = Math.max(gV(z), gF + .009), A = [.796, gF, v, Math.max(gT(z), v + .009), .95], i = Math.min(3, t | 0); return lerp(A[i], A[i + 1], t - i); }; // 格子の横線を折れ目に沿わせる
  const ys = [0, .35, .7, .9, .97, 1.03, 1.1, 1.3, 1.6, 1.85, 1.95, 1.985, 2.015, 2.05, 2.15, 2.4, 2.7, 2.88, 2.96, 3.02, 3.08, 3.2, 3.45, 3.7, ...[.95, 1, 1.05, 1.1, 1.13, 1.15, 1.16, 1.17, 1.18, 1.19, 1.2, 1.23, 1.25, 1.262, 1.268, 1.2735, 1.279, 1.285, 1.293, 1.305, 1.32, 1.34, 1.362].map(y => y + 3.05)];
  const gate = skin(zs, ys, (z, t) => { const y = gy(z, t); return [fx(z, y), y, z]; }), gOut = poly(smoothPoly([[-.3, 1.3575], [.6965, 1.3575, .008], [.6965, .803, .008], [-.3, .803]]));
  add('gatePaint', cut(gate, both(zy(gOut), zy(not(hz))), { depth: .012, r: .004, hi: 5 }));
  const xi = y => -2.664 - .024 * (y - .83) / .525; // 内側の面
  add('gatePaint', cut(skin([.806, .8175, .83, .845, .857, .87, .885, .897, .91, ...range(.95, 1.355, .04)], [0, 1], (y, v) => [lerp(fx(.6965, y) + .008, xi(y), v), y, .6965], true), null, { rim: false }), cut(skin(range(0, .69, .06), [0, 1], (z, v) => [lerp(fx(z, .805) + .01, -2.662, v), .8045, z], true), null, { rim: false })); // 横と下の面
  add('gateBlack', cut(skin(range(0, .692, .05), [0, 1, 2, 3, 4, 5, 6], (z, i) => { const o = fx(z, 1.3575), q = [[o + .004, 1.355], [o + .0045, 1.3595], [o + .009, 1.3615], [-2.672, 1.3615], [-2.664, 1.3595], [-2.6625, 1.355], [-2.6625, 1.33]][i]; return [q[0], q[1], z]; }), null, { rim: false })); // 上のふちの樹脂カバー
  const pan = poly([[-1, .88], [.6, .88], [.6, 1.29], [-1, 1.29]]);
  add('gateIn', cut(skin(range(0, .6965, .02), range(.805, 1.357, .02), (z, y) => [xi(y) - .012 * smooth(0, .02, pan(z, y)) * (.5 + .5 * Math.cos(z * 60)), y, z], true), null, { rim: false }));
  add('gateLiner', at(rbox(.024, .024, .672, .005, 1), xi(.815) + .01, .8165, .336), cut(skin(range(0, .66, .012), range(.825, 1.335, .1), (z, y) => [xi(y) + .012 + .008 * smooth(-.3, .3, Math.cos(z * 62)), y, z], true), null, { rim: false }), at(rbox(.02, .018, .67, .005, 1), xi(1.336) + .012, 1.336, .33), at(rbox(.02, .52, .016, .005, 1), xi(1.08) + .012, 1.08, .662, 0, 0, .0457));
  // 指を入れるくぼみ。左右はなだらか、下は急に立ち上がる
  const base = (z, y) => tailX(y) - bulge(y) * (1 - (z / .7) ** 2), rimZ = y => .0685 + .038 * clamp((y - 1.151) / .044), bowl = (t, w) => 1 - (1 - clamp(t / w)) ** 2;
  add('gatePaint', shade(cut(skin([0, .02, .04, ...range(.05, .114, .004)], [1.146, 1.149, 1.151, 1.153, 1.155, 1.158, 1.161, 1.165, 1.172, 1.18, 1.19, 1.2, 1.22, 1.25, 1.26], (z, y) => [fx(z, y) + .0026 + .0315 * smin(bowl(rimZ(y) - z, Math.max(.006, rimZ(y) - .052)), bowl(y - 1.1495, .0125), .2), y, z]), null, { rim: false }), (x, y) => lerp(.5, .95, smooth(1.2, 1.156, y))));
  // 取っ手（面取りした台形の板。下の4分の1は内へ倒れる。まん中が引き手）と後方カメラ・鍵穴
  const HY = 1.2194, hh = (z, y) => { const k = .0016, e = .2165 - z, d = (.2165 - z) * .5578 + (y - 1.2185) * .8299; return smin(smin(smin(.0112 + (1.2755 - y) * 1.05, .0182 + (1.268 - y) * .15, k), .0255 - (HY - y) * .64, k), .0112 + smin(e, d, .003) * .8, k); };
  const hs = (Z, k = 0) => skin(Z, [1.191, 1.194, 1.1965, 1.1985, 1.202, 1.207, 1.212, 1.2162, 1.218, 1.2194, 1.2208, 1.2226, 1.227, 1.2305, 1.2335, 1.241, 1.25, 1.259, 1.2645, 1.2668, 1.2682, 1.2696, 1.272, 1.2745, 1.279], (z, y) => [base(z, y) - hh(z, y) - k, y, z]);
  const hO = poly(smoothPoly([[-.3, 1.2755], [.2165, 1.2755, .006], [.2165, 1.2185, .005], [.186, 1.198, .005], [-.3, 1.198]])), grip = poly(smoothPoly([[-.3, 1.2322], [.0715, 1.2322, .003], [.0715, 1.196, .002], [-.3, 1.196]])), slit = poly([[-.3, 1.2322], [.0715, 1.2322], [.0715, 1.18], [-.3, 1.18]]);
  add('handle', cut(hs([0, .024, .048, .064, .069, .0715, .074, .079, .094, .114, .134, .154, .172, ...range(.178, .2206, .0024)]), both(zy(hO), zy(grow(not(slit), -.0014))), { depth: .02, r: .0016, dir: [1, 0, 0] }), cut(hs([0, .024, .048, .064, .069, .0715, .075], .0008), zy(grow(grip, -.0014)), { depth: .02, r: .0014, dir: [1, 0, 0] }));
  add('gateBlack', cut(skin(range(0, .18, .045), [1.2015, 1.23, 1.272], (z, y) => [base(z, y) - .0035, y, z]), null, { rim: false })); // すき間の奥
  const eye = (g, y, o, z, ry = 0, rz = 0) => at(g, base(z, 1.2185) - o, y, z, 0, ry, rz), TAU = Math.PI / 2;
  G.solo = [eye(rbox(.03, .029, .025, .0052, 3), 1.2197, .0215, -.122, 0, .1), eye(new THREE.CylinderGeometry(.0096, .0096, .012, 28), 1.2185, .0205, .166, 0, TAU - .15), eye(rbox(.002, .0075, .0014, .0005, 1), 1.2185, .0278, .166)];
  const shine = [eye(new THREE.TorusGeometry(.0056, .0007, 6, 28), 1.2145, .037, -.122, TAU), eye(new THREE.CylinderGeometry(.0014, .0014, .001, 12), 1.2145, .0366, -.122, 0, TAU), eye(new THREE.CylinderGeometry(.007, .007, .0016, 28), 1.2185, .0265, .166, 0, TAU - .15)]; // カメラのレンズの輪と、鍵
  // 上のブレーキランプ（白っぽいすじ入りレンズ）
  const slot = poly(smoothPoly([[-.3, 1.305], [.134, 1.306, .0108], [.134, 1.284, .0108], [-.3, 1.283]], 8)), ns = 12;
  add('solo2', cut(skin(range(0, .138, .0138), range(1.28, 1.31, .005), (z, y) => [base(z, y) - .0012, y, z]), zy(grow(slot, .0022)), { depth: .004, r: .001 }));
  { const us = [], h = []; for (let i = 0; i <= ns; i++) for (const t of i ? [-.47, 0, .47] : [0, .47]) { us.push((i + t) / ns * .134); h.push(t ? 0 : .0022); } add('stop', cut(skin(us, range(1.284, 1.306, .0044), (z, y) => [base(z, y) - .003 - h[us.indexOf(z)], y, z]), zy(slot), { depth: .003, r: .0008 })); }
  // 文字。あおりのふくらみに沿わせる
  const wrap = (g, z0, y0, off = 0, f = fx) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const z = z0 + p.getX(i), y = y0 + p.getY(i); p.setXYZ(i, f(z, y) - off - p.getZ(i), y, z); } g.computeVertexNormals(); return g; };
  G.badge = [shade(wrap(wide('TRITON', .0262, .0058, .0014), -.618, .9258, -.001), (x, y) => lerp(.34, 1, smooth(.925, .955, y)))]; // めっきの文字は、下ほど地面を映して暗い
  G.badge.push(...shine); G.logoR = [onFace(mark(.0433, .0042, { ridge: .0042 }), fx(0, 1.05) + .0012, 1.0545, 0, -Math.PI / 2)];
  G.badgeGsr = [wrap(word('GSR', .0145, .002, .22, .0004, 1.62, .3), .4965, .9352, .0034, base)]; G.badgePlate = [wrap(extrude(smoothPoly([[0, 0, .002], [.146, 0, .002], [.146, .0225, .002], [0, .0225, .002]]), .0032, { bevel: .0008 }), .474, .931, 0, base)];
  G.load = merge([wrap(new THREE.PlaneGeometry(.087, .019, 6, 1), .5475, .9128, .0008, base)]);
  tailLamp(add);
  rearBumper(add);
  const one = ['logoR', 'badge', 'badgeGsr', 'badgePlate']; for (const k of Object.keys(G)) if (k !== 'load') G[k] = one.includes(k) || k === 'solo' ? merge(G[k]) : pair(merge(G[k]));
  G.gateBlack = merge([G.gateBlack, G.solo, G.solo2]); G.plateR = at(at(new THREE.PlaneGeometry(.33, .165), 0, 0, 0, 0, -Math.PI / 2, 0), -2.68, .685, 0, 0, 0, -PLATE);
  return G;
}
