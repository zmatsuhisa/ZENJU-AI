// face.js — 前まわり（グリル・灯火・前バンパー）と後ろまわり（あおり・テールランプ・後バンパー）
import * as THREE from '../vendor/three.module.min.js';
import { curve, lerp, clamp, smooth, poly, both, any, not, grow, uv, smoothPoly, insetPoly, outline, band, edges, skin, range, cut, merge, mirror, pair, at, rbox, pillow, box, sweep, tube, extrude, v3, geo, shade } from './mesh.js';
import { shell, SR, tailOut, tailShape, tailX, RBUMP, RBUMP_SIDE, rbump, archF, archSkin, notBand, onBand, edgeY, EDGE, GAP, seamF, sZ, sX, onFaceZ, onFaceX, STRIP, STRIP_P, FACE, LAMP, LAMP_P } from './body.js';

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
export function word(txt, h, depth = .004, gap = .2, bevel = 0) { // 左下が原点、xy平面
  const out = []; let x = 0;
  for (const c of txt) { const [w, p, hole] = LET[c]; const q = extrude(p.map(([a, b]) => [(a + x) * h, b * h]), depth, { bevel, seg: 1, holes: hole ? [hole.map(([a, b]) => [(a + x) * h, b * h])] : [] }); out.push(q); x += w + gap; }
  const g = merge(out); g.userData.w = (x - gap) * h; return g;
}
const onFace = (g, x, y, z, ry, rz = 0) => at(g, x, y, z, 0, ry, rz); // ry: 90°=前向き, -90°=後ろ向き

export function buildFront() {
  const G = {}, add = (k, ...g) => (G[k] ||= []).push(...g), Z = onFaceZ, X = onFaceX, S0 = 1.9, S1 = sZ(.425, .95);
  const zyP = pts => poly(pts.map(([z, y]) => Z(z, y))); // 前から見た形を外皮の上に写す
  const line = (L, off, th = .005) => { const q = L.map(([z, y, w]) => [...Z(z, y), w]), [r, l] = edges(q[0][0] > q.at(-1)[0] ? q.reverse() : q); return band(r, l, shell, off, th); }; // 前から見た折れ線 [z,y,幅] に沿う細い帯
  const sh = (a, b, ds, y0, y1, dy, off = 0) => skin(range(a, b, ds), range(y0, y1, dy), (s, y) => shell(s, y, typeof off === 'function' ? off(s, y) : off));
  const hoodGap = (x, y, z) => edgeY(x, z) - .0045 - y;
  // ---------------- 車体色の角（フェンダーの先からバンパー角まで） ----------------
  const rows = [...range(.385, .56, .0125), ...range(.578, .688, .022), .6965, .7015, .7055, .7105, .716, .7225, .7286, .7345, ...range(.752, .99, .0265), ...range(1.004, 1.17, .0126)];
  const nose = skin(range(S0, sZ(.55, .95), .0135), rows, (s, y) => shell(s, y)), foot = (x, y, z) => y < .52 ? (z - .6622) * .69 - (.474 - y) * .73 : 1; // 角の下側は黒い部分が斜めに回りこむ
  const corner = both(uv((s, y) => -FACE(s, y) - .0022), (x, y) => -seamF(x, y) - GAP, notBand, (x, y) => y - .407, (x, y, z) => y < .7286 ? z - .6622 : 1);
  add('paint', cut(nose, both(corner, foot, hoodGap), { depth: .024, r: .003, hi: 5, join: onBand }), cut(archSkin(true), both((x, y) => -seamF(x, y) - GAP, not(archF), (x, y) => y - .407), { depth: .024, r: .003, step: .006 }));
  { const low = cut(nose, both(corner, (x, y, z) => -foot(x, y, z) - .0022, (x, y) => .5 - y), { depth: .024, r: .003 }); add('gsrGloss', low); add('glsPaint', low); }
  add('dark', cut(sh(1.93, sZ(.6, .95), .06, .42, 1.13, .06, -.034), hoodGap, { rim: false })); // すき間の奥をふさぐ
  add('gsrDark', at(new THREE.TorusGeometry(.0125, .0011, 6, 28), ...shell(sZ(.715, .572), .572, .0004), 0, angle(sZ(.715, .572), .572), 0)); // 超音波センサー（車体色の丸）の縁
  // ---------------- 黒い「C」の字のパネル ----------------
  const FOG_P = outline([Z(.7055, .744, .005), Z(.8255, .746, .005), Z(.8235, .7995, .005), Z(.7075, .798, .005)]), FOG = poly(FOG_P);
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
  add('drl', ...[[[.7947, 1.1154], [.7289, 1.1096], [.7153, 1.1292], [.7375, 1.1312], [.7461, 1.1203], [.7947, 1.1236]], [[.7144, 1.1081], [.6201, 1.0996], [.6026, 1.1229], [.6251, 1.1251], [.6378, 1.1105], [.7085, 1.1165]], [[.6004, 1.0976], [.4907, 1.0878], [.4644, 1.1164], [.4895, 1.1184], [.5108, 1.0992], [.5943, 1.1066]]].map(P => cut(stripS, uv(zyP(P)), { lift: -.0055, depth: .006, r: .0012, step: .004 })));
  add('lampGrey', ...[[[.7935, 1.1262], [.7485, 1.1232], [.7402, 1.1325], [.7925, 1.1385]], [[.7075, 1.1192], [.6402, 1.1132], [.6285, 1.1262], [.7025, 1.1315]], [[.5935, 1.1092], [.5132, 1.1018], [.4935, 1.1192], [.589, 1.1255]]].map(P => cut(stripS, uv(zyP(P)), { lift: -.0085, depth: .003, r: .001 })));
  // ---------------- ヘッドライト ----------------
  const la = sX(2.07, 1.07), lb = sZ(.572, .95), at_ = (d, k = 1) => sh(la, lb, .0125 * k, .9, 1.082, .0115 * k, -d);
  add('lens', cut(at_(0), uv((s, y) => LAMP(s, y) - .0045), { lift: -.0022, rim: false }));
  add('lampBase', frame(LAMP_P, .0052, -.0026, .058), cut(at_(.058, 2.4), uv(LAMP), { rim: false }));
  const upper = zyP([[.57, .9605], [.7165, .9685], [.7385, 1.0165], [.9, 1.0315], [.9, 1.09], [.57, 1.09]]); // 上半分の黒い反射板
  add('lampBase', cut(at_(.026), both(uv((s, y) => LAMP(s, y) - .003), uv(upper)), { depth: .02, r: .002 }));
  add('silverLamp', line([[.587, .9887, .0036], [.697, 1.0012, .004], [.7045, 1.0048, .0085], [.7375, 1.0395, .0105], [.7475, 1.0462, .005], [.79, 1.0545, .0034], [.832, 1.0615, .0024]], -.0195), // 上の線: 途中で太くなって折れ上がる
    line([[.587, .9577, .0036], [.7135, .9655, .0036], [.7282, .9212, .0036], [.834, .9212, .0036]], -.0165, .01), line([[.7208, .9635, .002], [.7338, .9262, .002], [.832, .9262, .002]], -.0175), line([[.7275, .9635, .002], [.7392, .9305, .002]], -.0175), line([[.7342, .9635, .002], [.7445, .9345, .002]], -.0175));
  add('lampGrey', line([[.7035, .9612, .0165], [.7175, .9222, .0165]], -.0205, .012));
  // 方向指示（たてのすじ入り。外側の端だけ橙色）
  { const a = sZ(.692, .93), b = sZ(.5845, .93), n = 21, T = zyP([[.5845, .9135], [.5845, .9485], [.6725, .9525], [.6925, .9135]]), w = (b - a) / n;
    for (const [k, i0, i1] of [['amber', 0, 5], ['turn', 5, n]]) { const us = [], h = []; for (let i = i0; i < i1; i++) for (const t of [.04, .5, .96]) { us.push(a + w * (i + t)); h.push(t === .5 ? .0034 : 0); } add(k, cut(skin(us, range(.908, .956, .012), (s, y) => shell(s, y, -.03 + h[us.indexOf(s)])), uv(T), { rim: false })); } }
  // 投影レンズ（四角い小さな目が3つ。明かりをつけると光る）
  for (const [z, y, q] of [[.7735, 1.0165, 1], [.7735, .9545, 1], [.7, .984, .82]]) for (const [k, w, h, r, d, o, e] of [['lampBase', .034, .0205, .006, .0215, .012, 0], ['eye', .0305, .0172, .005, .0195, .004, 0], ['eyeLens', .0265, .0136, .0045, .0185, .005, .008]]) {
    const u = Z(z, y), W = Z(z + w * q, y)[0] - u[0]; add(k, cut(sh(Math.min(u[0] - W, u[0] + W) - .004, Math.max(u[0] - W, u[0] + W) + .004, e ? .0045 : .008, y - h * q - .004, y + h * q + .004, e ? .0045 : .008, (s, t) => -d + e * Math.max(0, 1 - ((s - u[0]) / W) ** 2) * Math.max(0, 1 - ((t - y) / (h * q)) ** 2)), uv(poly(smoothPoly([[z - w * q, y - h * q, r], [z + w * q, y - h * q, r], [z + w * q, y + h * q, r], [z - w * q, y + h * q, r]].map(([a, c, i]) => [...Z(a, c), i]), 4))), { depth: o, r: .0012 })); }
  // ---------------- フォグ ----------------
  { const f0 = sX(2.195, .77), f1 = sZ(.698, .77), deep = s => -.012 - .034 * smooth(f1 - .015, f0 + .05, s), P = [[.7125, .7493, .0024], [.7625, .7662, .003], [.7668, .7845, .003]].map(([z, y, w]) => [...Z(z, y), w]);
    add('lampBase', cut(sh(f0, f1, .0125, .738, .806, .0085, deep), uv(grow(FOG, .001)), { rim: false }), frame(FOG_P, .0032, -.0024, .05));
    const [r, l] = edges(P.reverse()); add('silverLamp', band(r, l, (s, y, o) => shell(s, y, deep(s) + o), .006, .006));
    add('lampBase', at(rbox(.02, .036, .056, .005, 2), 2.195, .7745, .7925, 0, -.3, 0)); add('fog', at(pillow(.009, .0285, .048), 2.205, .7745, .7957, 0, -.3, 0)); }
  grille(add);
  bumpers(add);
  for (const k of Object.keys(G)) G[k] = pair(merge(G[k]));
  G.plate = at(new THREE.PlaneGeometry(.33, .165), 2.5005, .568, 0, 0, Math.PI / 2, 0);
  G.plateBack = merge([at(rbox(.014, .18, .345, .006, 2), 2.491, .568, 0), at(rbox(.08, .15, .3, .01, 1), 2.45, .568, 0)]);
  return G;
}

// ---- グリル: 車体色の枠・蜂の巣の網・中央の飾り ----
const XT = curve([[.7, 0], [.955, 0], [1, .0017], [1.03, .0047], [1.06, .0092], [1.0878, .0166], [1.1, .0208], [1.1275, .0318]]), X0 = (z, y) => 2.434 - .12 * z * z - XT(y); // 枠の前面
const ROW = [[.7405, .8405, .025, .04], [.8595, .9595, .025, .04], [.9765, 1.0745, .056, .051]]; // 開口の下端・上端・上の角の落とし（たて・よこ）
function clip(P, Q) { // 凸多角形Pを凸多角形Q(反時計回り)の内側だけ残す
  for (let i = 0; i < Q.length && P.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length], s = p => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]), O = []; for (let k = 0; k < P.length; k++) { const p = P[k], q = P[(k + 1) % P.length], sp = s(p), sq = s(q); if (sp >= 0) O.push(p); if (sp >= 0 !== sq >= 0) { const t = sp / (sp - sq); O.push([lerp(p[0], q[0], t), lerp(p[1], q[1], t)]); } } P = O; }
  return P;
}
const areaOf = P => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
function grille(add) {
  const hole = ([a, b, c, w], g = 0) => { const L = -.45, k = g * .45; return smoothPoly([[L, a - g], [.377 + k, a - g, .016], [.417 + g, a + .025 - k, .012], [.417 + g, b - c + k, .013], [.417 - w + k, b + g, .02], [L, b + g]], 7); };
  const holes = ROW.map(r => poly(hole(r, .006)));
  // 前面（平ら）
  const inPts = [[0, 1.0878], [.3725, 1.0878, .022], [.4355, 1.0245, .022], [.4355, .76, .02], [.402, .7275, .018], [0, .7275]], outPts = [[0, 1.1275], [.4225, 1.1275, .012], [.4715, 1.0745, .014], [.4715, .7305, .008], [.4139, .7155, .01], [0, .7155]];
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
  // 網: 横長の六角形が互い違いに並ぶ板。A列(幅広)とB列(幅せま)
  const HA = [.0745, .0476, .0191], HB = [.0539, .0257, .0191], bar = .0021, pitch = .2032;
  const hex = (cz, cy, [t, h, v]) => { const L = [[t, 0], [h, v], [-h, v], [-t, 0], [-h, -v], [h, -v]], k = (v - bar) / v; const e = bar * (Math.hypot(v, t - h) / v); return L.map(([a, b]) => [cz + (b ? Math.sign(a) * (h - bar * .55) : Math.sign(a) * (t - e)), cy + b * k]); };
  ROW.forEach((r, ri) => {
    const yc = (r[0] + r[1]) / 2, O = hole(r, .002).map(p => [Math.max(-.02, p[0]), p[1]]), Q = (() => { const q = hole(r, -.0016).map(p => [Math.max(-.018, p[0]), p[1]]); return areaOf(q) < 0 ? q.reverse() : q; })(), H = [];
    for (let i = -1; i < 3; i++) for (const k of [-3, -1, 1, 3]) H.push(hex((i + .5) * pitch, yc + k * .0191, HA));
    const ramp = i => i === 1 || (i === 0 && ri < 2); for (let i = 0; i < 3; i++) for (const k of [-2, 0, 2]) if (k > -2 || !ramp(i)) H.push(hex(i * pitch, yc + k * .0191, HB));
    const cells = H.map(h => clip(areaOf(h) < 0 ? h.reverse() : h, Q)).filter(h => h.length > 2 && areaOf(h) > 2.5e-5);
    const g = extrude(O, .022, { holes: cells, bevel: .0011, seg: 1 }), p = g.attributes.position; // (z,y)平面→前向き
    for (let i = 0; i < p.count; i++) { const z = p.getX(i), y = p.getY(i), d = p.getZ(i); p.setXYZ(i, X0(z, y) - .056 + d, y, z); } flipIdx(g); g.computeVertexNormals(); add('mesh', g);
    // 枠の下側から網へのぼる、台形の斜面（車体色）
    for (const i of [0, 1]) if (ramp(i)) { const zc = i * pitch, a = r[0], P = [[.054, a - .0015, .0045], [.0272, a + .0308, .024]], f = [], e = [], v = (sz, k, back) => { const z = zc + sz * P[k][0], y = P[k][1]; return [X0(z, y) - (back ? .05 : P[k][2]), y, z]; }; const A = v(1, 0), B = v(-1, 0), C = v(-1, 1), D = v(1, 1), A2 = v(1, 0, 1), B2 = v(-1, 0, 1), C2 = v(-1, 1, 1), D2 = v(1, 1, 1); for (const q of [[A, B, C], [A, C, D]]) f.push(...q.flat()); for (const q of [[D, C, C2], [D, C2, D2], [A, D, D2], [A, D2, A2], [B, B2, C2], [B, C2, C]]) e.push(...q.flat()); for (const [k, l] of [['grille', f], ['mesh', e]]) { const w = geo(l, null, null); if (zc === 0) { const m = w.attributes.position; for (let i = 0; i < m.count; i++) m.setZ(i, Math.max(0, m.getZ(i))); w.computeVertexNormals(); } add(k, w); } }
  });
  add('dark', cut(frontSkin(0, .46, .72, 1.1, .05, (z, y) => X0(z, y) - .105), null, { rim: false }));
  for (let y = .7465; y < 1.075; y += .0165) add('fins', at(box(.03, .0035, .42), 2.345, y, .21, 0, 0, .35));
  // 中央の三角プレートとレーダー窓
  const T = (k, r) => smoothPoly([[0, 1.0945], [.101, .9155], [-.101, .9155]].map(([a, b]) => [a * k, 1.004 - .029 + (b - .975) * k, r]), 5), F = (g, x) => onFace(g, x, 0, 0, Math.PI / 2);
  add('centerGloss', F(extrude(T(1, .02), .034, { bevel: .006, seg: 3 }), 2.4135), F(extrude(T(.6, .008), .0055, { bevel: .002 }), 2.4482)); add('centerSilver', F(extrude(T(.82, .013), .0075, { bevel: .0026, seg: 3 }), 2.4445));
  add('centerBlack', at(rbox(.04, .1005, .139, .005, 2), 2.4045, .7905, 0));
}
const hoodEdgeX = z => { for (let i = EDGE.length - 1; i > 0; i--) if (EDGE[i - 1][1] >= z) { const a = EDGE[i - 1], b = EDGE[i]; return lerp(a[0], b[0], clamp((a[1] - z) / (a[1] - b[1]))); } return EDGE[0][0]; };
const flipIdx = g => { if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; } } else { const p = g.attributes.position; for (let i = 0; i < p.count; i += 3) for (let k = 0; k < 3; k++) { const a = p.array, u = i * 3 + k, w = u + 3, t = a[u]; a[u] = a[w]; a[w] = t; } } };

// ---- 前バンパー ----
function bumpers(add) {
  // GSR: 黒い棚＋ダークチタンの輪が左右に1つずつ、下でつながる
  const bz = curve([[0, 2.478], [.2, 2.476], [.4, 2.467], [.54, 2.453], [.572, 2.447], [.588, 2.437], [.66, 2.386], [.68, 2.372]]);
  const bk = curve([[.36, -.25], [.405, -.187], [.45, -.127], [.48, -.087], [.515, -.043], [.54, -.02], [.565, -.008], [.6, -.003], [.65, 0], [.694, 0], [.6985, -.0025], [.702, -.0085], [.7095, -.037], [.7155, -.065], [.722, -.09], [.7275, -.112], [.74, -.16]]);
  const bump = skin([...range(0, .54, .06), .558, .572, .579, .585, .592, .602, .62, .64, .655, .665], [...range(.395, .565, .0114), .59, .62, .65, .675, .688, .693, .6955, .698, .7005, .7035, .7085, .714, .7205, .727, .7335], (z, y) => [bz(z) + bk(y), y, z], true);
  const tz = poly(outline([[-.3, .4735, 0], [.197, .4735, .006], [.2085, .488, .008], [.2095, .6476, .014], [.5746, .6476, .016], [.5816, .47], [.5816, .3764, .006], [-.3, .3764, 0]])), op = poly(outline([[.2335, .5525, .008], [.539, .5525, .01], [.541, .6, .02], [.528, .6215, .014], [.2335, .6215, .01]]));
  add('gsrGloss', cut(bump, both(zy(poly([[-.3, .731], [.6595, .731], [.6585, .4], [.55, .385], [-.3, .385]])), (x, y, z) => .012 - tz(z, y)), { depth: .04, r: .003 }));
  const tk = curve([[.36, -.3], [.382, -.255], [.387, -.24], [.437, -.142], [.47, -.09], [.488, -.058], [.496, -.041], [.503, -.029], [.514, -.0225], [.54, -.012], [.6, -.001], [.63, 0], [.638, -.003], [.6435, -.0095], [.6465, -.024], [.65, -.06]]);
  const tit = skin(range(0, .588, .021), [...range(.372, .48, .0154), .488, .4935, .498, .503, .509, .518, .535, .555, .58, .605, .625, .632, .637, .641, .6445, .6475, .65], (z, y) => [2.498 - .06 * z * z + tk(y), y, z], true);
  add('gsrTitan', cut(tit, both(zy(tz), zy(not(op))), { depth: .06, r: .005 }));
  add('gsrDark', at(rbox(.01, .1, .34, .002, 1), 2.4, .585, .386), at(rbox(.02, .2, .3, .004, 1), 2.43, .56, 0));
  add('sensor', at(rbox(.012, .032, .056, .004, 2), 2.4725, .672, .3415), at(new THREE.CylinderGeometry(.0085, .0095, .008, 18), 2.479, .672, .33, 0, 0, Math.PI / 2));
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
    add('dark', cut(skin(range(0, .41, .04), [.318, .405], (z, y) => [lx(z, y) - .034, y, z], true), null, { rim: false }));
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

export function buildRear() {
  const G = {}, add = (k, ...g) => (G[k] ||= []).push(...g);
  // ---------------- あおり ----------------
  const bulge = curve([[.795, .006], [.805, .0075], [.84, .0215], [.9, .022], [1, .0205], [1.2, .0195], [1.27, .02], [1.29, .0185], [1.36, .0105]]); // 中央のふくらみ
  const field = poly(smoothPoly([[-.3, 1.2745], [.578, 1.2745, .05], [.578, .893], [.564, .893], [.31, .8036], [-.3, .8036]], 8)), low = poly([[1, .893], [.564, .893], [.31, .8036], [.31, .7], [1, .7]]), hz = poly(smoothPoly([[-.3, 1.158], [.078, 1.158, .026], [.113, 1.2, .012], [.113, 1.262, .01], [-.3, 1.262]]));
  const fx = (z, y) => { z = Math.abs(z); return tailX(y) - bulge(y) * (1 - (z / .7) ** 2) + .0065 * smooth(-.009, .009, field(z, y)) * (1 - smooth(.42, .3, z) * smooth(.98, .85, y)) - .0065 * smooth(-.009, .009, low(z, y)) * smooth(.8, .85, y) * smooth(.36, .57, z) + .03 * smooth(0, .017, hz(z, y)); };
  const zs = [...range(0, .06, .02), ...range(.07, .12, .0072), ...range(.14, .34, .04), ...range(.354, .54, .0145), ...range(.5535, .603, .0055), .62, .65, .68, .7], ys = [.796, .803, .812, .823, .836, .85, .862, .872, .88, .888, .896, .905, .92, .95, 1, 1.05, 1.1, 1.135, 1.15, 1.156, 1.162, 1.168, 1.175, 1.186, 1.2, 1.23, 1.25, 1.262, 1.268, 1.2735, 1.279, 1.285, 1.293, 1.305, 1.32, 1.34, 1.362];
  const gate = skin(zs, ys, (z, y) => [fx(z, y), y, z]), gOut = poly(smoothPoly([[-.3, 1.3575], [.6965, 1.3575, .008], [.6965, .803, .008], [-.3, .803]]));
  add('gatePaint', cut(gate, zy(gOut), { depth: .012, r: .004 }));
  const xi = y => -2.664 - .024 * (y - .83) / .525; // 内側の面
  add('gatePaint', cut(skin(range(.806, 1.355, .04), [0, 1], (y, v) => [lerp(fx(.6965, y) + .008, xi(y), v), y, .6965], true), null, { rim: false }), cut(skin(range(0, .69, .06), [0, 1], (z, v) => [lerp(fx(z, .805) + .01, -2.662, v), .8045, z], true), null, { rim: false })); // 横と下の面
  add('gateBlack', cut(skin(range(0, .692, .05), [0, 1, 2, 3, 4, 5, 6], (z, i) => { const o = fx(z, 1.3575), q = [[o + .004, 1.355], [o + .0045, 1.3595], [o + .009, 1.3615], [-2.672, 1.3615], [-2.664, 1.3595], [-2.6625, 1.355], [-2.6625, 1.33]][i]; return [q[0], q[1], z]; }), null, { rim: false })); // 上のふちの樹脂カバー
  const pan = poly([[-1, .88], [.6, .88], [.6, 1.29], [-1, 1.29]]);
  add('gateIn', cut(skin(range(0, .6965, .02), range(.805, 1.357, .02), (z, y) => [xi(y) - .012 * smooth(0, .02, pan(z, y)) * (.5 + .5 * Math.cos(z * 60)), y, z], true), null, { rim: false }));
  add('gateLiner', cut(skin(range(0, .66, .012), range(.825, 1.335, .1), (z, y) => [xi(y) + .012 + .008 * smooth(-.3, .3, Math.cos(z * 62)), y, z], true), null, { rim: false }), at(rbox(.02, .018, .67, .005, 1), xi(1.336) + .012, 1.336, .33), at(rbox(.02, .52, .016, .005, 1), xi(1.08) + .012, 1.08, .662, 0, 0, .0457));
  // 取っ手（段つきの黒い帯。まん中が引き手）と後方カメラ
  const hh = curve([[1.194, .004], [1.2005, .0125], [1.206, .016], [1.216, .018], [1.2255, .0265], [1.2305, .0265], [1.239, .0185], [1.246, .0172], [1.268, .0162], [1.2735, .0125], [1.279, .004]]), base = (z, y) => tailX(y) - bulge(y) * (1 - (z / .7) ** 2);
  const hs = (z0, z1, k = 0) => skin([...range(z0, z1, .03)], [1.194, 1.1975, 1.2005, 1.203, 1.206, 1.211, 1.216, 1.2205, 1.224, 1.2265, 1.229, 1.232, 1.2355, 1.239, 1.246, 1.257, 1.266, 1.27, 1.2735, 1.2765, 1.279], (z, y) => [base(z, y) - hh(y) - k, y, z]);
  const hO = poly(smoothPoly([[-.3, 1.2755], [.2165, 1.2755, .007], [.2165, 1.2185, .009], [.186, 1.198, .009], [-.3, 1.198]])), grip = poly(smoothPoly([[-.3, 1.2342], [.0715, 1.2342, .004], [.0715, 1.19, .001], [-.3, 1.19]]));
  add('handle', cut(hs(0, .225), both(zy(hO), zy(not(grip))), { depth: .02, r: .002, dir: [1, 0, 0] }), cut(hs(0, .08, .0012), both(zy(hO), (x, y, z) => grip(z, y) - .0022), { depth: .02, r: .0015, dir: [1, 0, 0] }));
  G.solo = [at(new THREE.CylinderGeometry(.0105, .012, .014, 20), base(.1, 1.206) - .016, 1.2065, -.1, 0, 0, Math.PI / 2 - .25)];
  // 上のブレーキランプ（白っぽいすじ入りレンズ）
  const slot = poly(smoothPoly([[-.3, 1.305], [.131, 1.305, .0108], [.131, 1.283, .0108], [-.3, 1.283]], 8)), ns = 12;
  add('solo2', cut(skin(range(0, .135, .0135), range(1.279, 1.309, .005), (z, y) => [base(z, y) - .0012, y, z]), zy(grow(slot, .0022)), { depth: .004, r: .001 }));
  { const us = [], h = []; for (let i = 0; i <= ns; i++) for (const t of i ? [-.47, 0, .47] : [0, .47]) { us.push((i + t) / ns * .131); h.push(t ? 0 : .0022); } add('stop', cut(skin(us, range(1.283, 1.305, .0044), (z, y) => [base(z, y) - .003 - h[us.indexOf(z)], y, z]), zy(slot), { depth: .003, r: .0008 })); }
  // 文字。あおりのふくらみに沿わせる
  const wrap = (g, z0, y0, off = 0, f = fx) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const z = z0 + p.getX(i), y = y0 + p.getY(i); p.setXYZ(i, f(z, y) - off - p.getZ(i), y, z); } g.computeVertexNormals(); return g; };
  G.badge = [wrap(word('TRITON', .0365, .0062, .2, .0012), -.592, .932, -.001)]; G.badgeGsr = [wrap(word('GSR', .0165, .0022, .24, .0004), .5535, .9385, .0036, base)]; G.badgePlate = [wrap(extrude(smoothPoly([[0, 0, .004], [.098, 0, .004], [.098, .026, .004], [0, .026, .004]]), .004, { bevel: .001 }), .5365, .9335, 0, base)];
  G.load = merge([wrap(new THREE.PlaneGeometry(.098, .0165, 6, 1), .5855, .9165, .0008, base)]);
  // ---------------- テールランプ（後ろから側面へ回り込む） ----------------
  const B = (z, y, r) => r === undefined ? [sB(z, y), y] : [sB(z, y), y, r], tail = (off, k = 1) => skin(range(-2.44, SR + .69, .0115 * k), range(.842, 1.287, .0112 * k), (s, y) => shell(s, y, off, true), true), O = grow(tailOut, -.0025);
  add('tailLens', cut(tail(0), O, { rim: false })); add('tailDark', cut(tail(-.017, 1.6), O, { rim: false }));
  for (const f of [false, true]) add('tailDark', cut(skin(range(.857, 1.276, .03), [0, 1], (y, v) => shell(sB(.7035, y), y, -.0012 - .03 * v, true), f), null, { rim: false })); // あおり側の端の壁
  const c0 = sB(.827, 1), c1 = c0 + .047, T = (P, o = {}) => cut(tail(-.0065), uv(poly(P)), { depth: .0105, r: .0022, ...o }); // c0-c1: たての光る帯
  const e = (y, d = 0) => sB(.7215 + d, y);
  add('tailRed', T(smoothPoly([[e(1.111), 1.1115, .003], [c1, 1.1115, .002], [c1, 1.243, .004], [c0 + .012, 1.243, .006], [c0, 1.232, .006], [c0, 1.143, .003], [e(1.143), 1.143, .004]])), T(smoothPoly([[e(1.068), 1.068, .004], [c0, 1.068, .003], [c0, .88, .006], [c0 + .008, .869, .006], [c1, .869, .002], [c1, 1.0985, .002], [e(1.0985), 1.0985, .003]])));
  add('tailRed', T(smoothPoly([B(.7235, 1.1605, .012), B(.7905, 1.1605, .012), B(.7905, 1.2395, .012), B(.7235, 1.2395, .012)])), T(smoothPoly([B(.7165, .8705, .005), B(.812, .8705, .005), B(.812, .8945, .005), B(.7165, .8945, .005)])));
  { const us = [], h = [], w = .0082, n = Math.round((-2.47 - c1) / w); for (let i = 0; i < n; i++) for (const t of [.04, .5, .96]) { us.push(c1 + .0012 + w * (i + t)); h.push(t === .5 ? .0026 : 0); } // 側面はたてのすじ入り
    add('tailSide', cut(skin(us, range(.862, 1.25, .0125), (s, y) => shell(s, y, -.0105 + h[us.indexOf(s)], true)), (x, y, z, s) => Math.min(tailShape(x, y) - .0125, 1.243 - y, y - .869, s - c1 - .0012), { depth: .006, r: .0012 })); }
  for (const [a, b] of [[.9875, 1.0535], [.908, .977]]) { // 透明レンズ2つ
    const P = smoothPoly([B(.7275, a, .007), B(.783, a, .003), B(.7915, a + .011, .003), B(.7915, b - .009, .003), B(.784, b, .003), B(.7275, b, .007)], 3), s0 = P.reduce((m, p) => Math.min(m, p[0]), 1), s1 = P.reduce((m, p) => Math.max(m, p[0]), -9), us = [], h = [], n = 9; for (let i = 0; i < n; i++) for (const t of [.06, .5, .94]) { us.push(lerp(s0 - .001, s1 + .001, (i + t) / n)); h.push(t === .5 ? .0014 : 0); }
    add('tailClear', cut(skin(us, range(a - .002, b + .002, .0115), (s, y) => shell(s, y, -.008 + h[us.indexOf(s)], true)), uv(poly(P)), { depth: .008, r: .0012 }));
    const c = areaOf(P) > 0 ? P : [...P].reverse(); add('tailGrey', band(insetPoly(c, -.0058), insetPoly(c, -.0012), (s, y, o) => shell(s, y, o, true), -.0085, .008, { closed: true, deep: .3 })); }
  { const [r, l] = edges([[...B(.7125, 1.064), .0028], [...B(.7125, 1.148), .0028], [...B(.722, 1.1535), .0022], [...B(.8, 1.1535), .0016]]); add('tailGrey', band(r, l, (s, y, o) => shell(s, y, o, true), -.0095, .007, { deep: .3 })); }
  // ---------------- 後バンパー ----------------
  const zf = .385, zEnd = y => zf - .032 * smooth(.638, .57, y);
  // 角（艶のある黒。GLSはめっき）
  const crease = curve([[-2.826, .647], [-2.812, .612], [-2.795, .584], [-2.773, .568], [-2.745, .56], [-2.6, .5395], [-2.5, .5255]]), corner = skin(range(.27, RBUMP.len - .70, .0098), [...range(.495, .66, .0092), ...range(.68, .76, .02), .771, .7765, .7795, .7825, .786, .79, .7945, .799, .8025], (s, y) => { const q = rbump(s, y), d = clamp(RBUMP_SIDE(q[0], Math.min(y, .802)) / .0225); return rbump(s, y, -.0135 * (1 - d) - .8 * over(crease(q[0]) - y, .004)); }, true), cz = poly(smoothPoly([[.7165, .802, .004], [1.2, .802], [1.2, .4], [.7165, .4]]));
  add('rbGloss', cut(corner, both((x, y) => RBUMP_SIDE(x, y), zy(cz), (x, y, z) => y - lerp(.5145, .536, smooth(-2.66, -2.8, x))), { depth: .035, r: .0035 }));
  add('rbBlack', cut(skin(range(RBUMP.len - 1.0, RBUMP.len - .7165, .02), [0, .5, 1], (s, v) => { const q = rbump(s, .798, -.018 - .1 * v); return [q[0], .7975 - .0015 * v, q[2]]; }, true), (x, y, z) => Math.min(z - .7165, -2.632 - x), { rim: false }));
  // 上の段（左右）と、その下の面
  add('rbBlack', ledge([[-2.766, .7985], [-2.815, .7968], [-2.8225, .7958], [-2.8262, .7935], [-2.8276, .79], [-2.8305, .771], [-2.8335, .7515], [-2.8328, .7482], [-2.8295, .7468], [-2.8285, .74], [-2.8285, .728]], .316, .714));
  add('rbBlack', flat([[-2.766, .7985, .316], [-2.8245, .7955, .316], [-2.833, .748, .316], [-2.766, .7465, .316]]), flat([[-2.766, .7465, .316], [-2.833, .747, .316], [-2.833, .747, .714], [-2.766, .7465, .714]]));
  add('rbGloss', ledge([[-2.8285, .7315], [-2.8362, .731], [-2.8386, .7298], [-2.8395, .727], [-2.8395, .69], [-2.8393, .65], [-2.838, .625], [-2.834, .6]], (x, y) => zEnd(y), .7135));
  { const E1 = y => [-2.8392, y, zEnd(y)], E2 = y => [-2.79, y, y > .64 ? lerp(.316, .3215, (y - .64) / .09) : lerp(.269, .316, (y - .585) / .055)]; add('rbBlack', flat([E1(.7295), E1(.638), E2(.64), E2(.7295)], [E1(.638), E1(.604), E2(.612), E2(.64)], [E1(.604), E1(.572), E2(.585), E2(.612)])); } // 斜めの壁
  // まん中: 奥の壁と下の段
  add('rbBlack', ledge([[-2.766, .7905], [-2.785, .79], [-2.7888, .7885], [-2.79, .785], [-2.7915, .65], [-2.792, .586]], 0, .3225), ledge([[-2.79, .5865], [-2.834, .5803], [-2.8392, .5792], [-2.8415, .5768], [-2.8422, .573], [-2.8424, .5655]], (x) => lerp(.269, .3535, clamp((-2.79 - x) / .05)), 0));
  for (const z of [.366, .43, .4965, .5605, .6275, .69]) for (let i = 0; i < 4; i++) add('rbBlack', at(rbox(.0052, .0042, z === .366 ? .05 : .046, .0016, 1), -2.7785 - i * .0118, .7995 - i * .0005, z)); // すべり止め
  for (const z of [.028, .0775, .1525, .2025, .272]) for (let i = 0; i < 4; i++) if (z < .27 || i > 1) add('rbBlack', at(rbox(.0048, .004, z > .26 ? .036 : .039, .0016, 1), -2.7985 - i * .0105, .587 - i * .0015, z));
  // 下のダークチタンの帯。左右は太く、まん中は細い
  { const top = z => z < .7265 ? lerp(.5675, .6035, smooth(.352, .388, z)) : lerp(.6035, .539, (z - .7265) / .0445), S = [[.0305, .013], [.0045, .002], [.001, .0008], [0, -.0028], [.0008, -.016]], L = [[.0032, .5595], [.0095, .5445], [.019, .5355], [.032, .5305], [.06, .5245], [.095, .519]], us = [...range(0, .34, .034), .352, .361, .37, .379, .388, ...range(.42, .7, .04), .7265, .741, .756, .7705], X = -2.8465;
    const sec = z => { const t = top(z), P = S.map(([a, b], i) => [X + a + (i ? 0 : .05 * smooth(.69, .73, z)), t + b]); for (const [a, y] of L) P.push([X + a, Math.min(y, t - .017 - (.5595 - y) * .3)]); return P; }, c = us.map(sec);
    add('rbTitan', cut(skin(us.map((_, i) => i), range(0, 10, 1), (i, j) => { const z = us[i], k = smooth(.7265, .7705, z); return [c[i][j][0] + .02 * k * k, Math.max(c[i][j][1], lerp(.5, .5385, k)), z]; }, true), null, { rim: false })); }
  add('rbDark', at(box(.05, .06, .16), -2.765, .56, .73), at(box(.02, .27, .82), -2.72, .665, .41), at(box(.1, .012, .7), -2.725, .782, .35), at(box(.14, .012, .74), -2.7, .5405, .37)); // 奥の暗い面
  for (const z of [.462, .676]) add('rbSensor', at(new THREE.CylinderGeometry(.0112, .012, .006, 24), -2.8405, .673, z, 0, 0, Math.PI / 2), at(new THREE.TorusGeometry(.0126, .0011, 6, 26), -2.8402, .673, z, 0, Math.PI / 2, 0));
  const one = ['badge', 'badgeGsr', 'badgePlate']; for (const k of Object.keys(G)) if (k !== 'load') G[k] = one.includes(k) || k === 'solo' ? merge(G[k]) : pair(merge(G[k]));
  G.gateBlack = merge([G.gateBlack, G.solo, G.solo2]); G.plateR = at(new THREE.PlaneGeometry(.33, .165), -2.7985, .6765, 0, 0, -Math.PI / 2, 0);
  return G;
}
