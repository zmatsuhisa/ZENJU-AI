// face.js — 前まわり（グリル・灯火・前バンパー）と後ろまわり（あおり・テールランプ・後バンパー）
import * as THREE from '../vendor/three.module.min.js';
import { curve, lerp, clamp, smooth, poly, both, any, not, grow, smoothPoly, skin, range, cut, merge, mirror, pair, at, rbox, box, sweep, extrude, v3, geo, shade } from './mesh.js';
import { shell, hoodY, HE, SF, SR, tailOut, archF, archR, railY } from './body.js';

const zy = f => (x, y, z) => f(z, y);
// 前向きの面: X=fx(z,y) を格子で作る
const frontSkin = (z0, z1, y0, y1, st, fx) => skin(range(z0, z1, st), range(y0, y1, st), (z, y) => [fx(z, y), y, z], true);
const rearSkin = (z0, z1, y0, y1, st, fx) => skin(range(z0, z1, st), range(y0, y1, st), (z, y) => [fx(z, y), y, z]);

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
export function word(txt, h, depth = .004, gap = .2) { // 左下が原点、xy平面
  const out = []; let x = 0;
  for (const c of txt) { const [w, p, hole] = LET[c]; const q = extrude(p.map(([a, b]) => [(a + x) * h, b * h]), depth, { holes: hole ? [hole.map(([a, b]) => [(a + x) * h, b * h])] : [] }); out.push(q); x += w + gap; }
  const g = merge(out); g.userData.w = (x - gap) * h; return g;
}
const onFace = (g, x, y, z, ry, rz = 0) => at(g, x, y, z, 0, ry, rz); // ry: 90°=前向き, -90°=後ろ向き

export function buildFront() {
  const G = {};
  // ---------------- 角のボディ色パネル（ヘッドライト周りとバンパー角） ----------------
  const nose = skin(range(1.86, SF - .3, .0125), range(.36, 1.18, .0115), (s, y) => shell(s, y));
  const fine = skin(range(1.88, SF - .4, .0072), range(1.06, 1.18, .0046), (s, y) => shell(s, y)), lampS = skin(range(1.98, SF - .52, .0068), range(.89, 1.09, .0066), (s, y) => shell(s, y)), fogS = skin(range(2.0, SF - .42, .0068), range(.735, .82, .0053), (s, y) => shell(s, y)); // 灯火まわりは細かい格子で
  const BP = poly([[.3, 1.076], [.475, 1.08], [.806, 1.107], [.829, 1.118], [.829, 1.04], [.605, 1.052], [.586, 1.043], [.579, 1.025], [.579, .828], [.591, .816], [.845, .815], [.856, .803], [.856, .737], [.3, .737]]);
  const HL = poly(smoothPoly([[.579, .905, .012], [.829, .905, .012], [.824, 1.046], [.808, 1.078, .01], [.605, 1.052, .02], [.579, 1.03, .02]]));
  const DR = poly([[.3, 1.108], [.437, 1.121], [.768, 1.139], [.817, 1.149], [.85, 1.169], [.829, 1.118], [.806, 1.107], [.475, 1.08], [.3, 1.076]]);
  const seam = poly([[2.0, .2], [2.0, .95], [1.988, 1.05], [1.925, 1.13], [1.9, 1.4], [3, 1.4], [3, .2]]);
  const low = poly([[.664, .737], [.659, .685], [.666, .405], [.795, .405], [.835, .425], [.878, .505], [.898, .579], [.95, .6], [.95, 1.3], [.5, 1.3], [.5, .737]]);
  const under = (x, y) => y - lerp(.405, .5, smooth(2.09, 1.99, x));
  G.paint = [cut(nose, both((x, y) => seam(x, y) - .0036, not(archF), under, zy(grow(low, -.001)), (x, y, z) => y > .737 ? Math.min(-BP(z, y) - .002, -HL(z, y) - .002, -DR(z, y) - .002) : 1, (x, y, z) => (z > .8 ? Math.max(hoodY(x, z), HE(x) + .003) : hoodY(x, z)) - .006 - y, (x, y, z) => y > .737 ? z - .578 : 1), { depth: .025 })];
  // 黒いパネル（顔の「C」の字の部分）
  const blackR = both(zy(BP), (x, y, z) => -HL(z, y) - .001, (x, y, z) => z - .44);
  G.gloss = [cut(nose, blackR, { depth: .02, lift: -.002 })];
  // ---------------- デイライト（上の細い灯火） ----------------
  G.lampBase = [cut(fine, both(zy(grow(DR, -.001)), (x, y, z) => z - .42, x => x - 1.985), { lift: -.004, depth: .02 })];
  const seg = (z0, z1, sl) => poly([[z0, drY(z0) - .026 + sl], [z1 - .012, drY(z1) - .026], [z1, drY(z1) - .009], [z0 + .012, drY(z0) - .009 + sl]]);
  const drY = z => curve([[.4, 1.119], [.768, 1.139], [.817, 1.148], [.862, 1.17]])(z);
  G.drl = [seg(.475, .585, 0), seg(.6, .71, 0), seg(.725, .835, 0)].map(f => cut(fine, zy(f), { lift: -.001, depth: .006 }));
  G.lens = [cut(fine, both(zy(grow(DR, -.002)), (x, y, z) => z - .43, x => x - 1.986), { lift: .001, rim: false })];
  // ---------------- ヘッドライト ----------------
  G.lens.push(cut(lampS, zy(grow(HL, -.0015)), { lift: 0, depth: .004 }));
  const pit = skin(range(1.95, SF - .4, .02), range(.88, 1.1, .02), (s, y) => shell(s, y, -.062));
  G.lampBase.push(cut(pit, zy(grow(HL, .02)), { rim: false }));
  G.lampBase.push(cut(lampS, both(zy(grow(HL, .001)), (x, y, z) => .011 - HL(z, y)), { lift: -.003, depth: .058 }));
  const place = (g, z, y, off) => { const t = sAt(z), p = shell(t, y, off), q = shell(t, y, off + 1); return at(g, p[0], y, p[2], 0, Math.atan2(q[0] - p[0], q[2] - p[2]), 0); }; // 外向きに置く（ローカル+Zが外）
  const mod = (z, y, w, h) => { // 投影レンズ
    G.lampBase.push(place(rbox(w + .014, h + .014, .05, .006, 1), z, y, -.052)); (G.eye ||= []).push(place(rbox(w, h, .02, .007, 2), z, y, -.03));
    (G.eyeLens ||= []).push(place(at(new THREE.SphereGeometry(1, 20, 8, 0, 6.2832, 0, 1.57), 0, 0, 0, Math.PI / 2, 0, 0, [w * .4, .016, h * .42]), z, y, -.0205));
  };
  mod(.775, 1.008, .05, .04); mod(.695, 1.0, .05, .04); mod(.775, .95, .05, .04);
  // 内側の飾り（銀のL字）と方向指示
  const chromeL = poly([[.585, .967], [.7, .972], [.722, .925], [.826, .925], [.826, .917], [.716, .915], [.694, .96], [.585, .957]]);
  G.silverLamp = [cut(skin(range(1.95, SF - .4, .008), range(.9, 1.05, .008), (s, y) => shell(s, y, -.018)), zy(chromeL), { depth: .014 })];
  const turn = poly([[.588, .915], [.588, .95], [.682, .953], [.7, .915]]);
  G.turn = [cut(skin(range(1.95, SF - .4, .012), range(.9, 1.0, .012), (s, y) => shell(s, y, -.03)), zy(turn), { depth: .01 })];
  // ---------------- フォグ ----------------
  const fogR = poly(smoothPoly([[.712, .752, .006], [.838, .755, .006], [.834, .803, .006], [.708, .8, .006]]));
  G.fogBezel = [cut(fogS, both(zy(fogR), (x, y, z) => .008 - fogR(z, y)), { lift: .003, depth: .02 })];
  G.lampBase.push(cut(skin(range(2.0, SF - .4, .012), range(.74, .82, .008), (s, y) => shell(s, y, -.02)), zy(grow(fogR, -.004)), { rim: false }));
  G.fog = [place(at(new THREE.SphereGeometry(1, 18, 8, 0, 6.2832, 0, 1.57), 0, 0, 0, Math.PI / 2, 0, 0, [.017, .012, .015]), .795, .778, -.016)]; G.lampBase.push(place(rbox(.046, .038, .02, .006, 2), .795, .778, -.027));
  // ---------------- グリル ----------------
  const gx = (z, y) => 2.432 - .17 * z * z - .9 * smooth(1.082, 1.16, y) * .075 - Math.max(0, y - 1.09) * 1.1 - .012 * smooth(.78, .71, y);
    const outer = poly(smoothPoly([[-.3, 1.132], [.418, 1.132, .02], [.474, 1.075, .03], [.474, .735, .02], [.42, .716, .02], [-.3, .716]]));
  const row = (a, b) => poly(smoothPoly([[-.3, a], [.383, a, .012], [.417, a + .024, .012], [.417, b - .038, .012], [.381, b, .012], [-.3, b]]));
  const rows = [[.7425, .8475], [.8625, .9675], [.98, 1.076]], R = rows.map(r => row(...r));
  const inFrame = poly(smoothPoly([[-.3, 1.089], [.392, 1.089, .012], [.4345, 1.048, .012], [.4345, .76, .012], [.4, .7275, .012], [-.3, .7275]]));
  const step = skin(range(0, .5, .0112), range(.7, 1.14, .0104), (z, y) => [gx(z, y) - .008 * smooth(0, .006, inFrame(z, y)), y, z], true);
  G.grille = [cut(step, both(zy(outer), ...R.map(r => zy(not(r)))), { depth: .05, r: .003 })];
  // 蜂の巣の網
  const bars = [], thick = .0052, dx = .0775;
  for (const [a, b] of rows) {
    const h = b - a, y1 = a + h * .26, y2 = a + h * .74, ym = a + h * .5, clip = row(a - .002, b + .002);
    const L = []; for (let i = -1; i < 6; i++) { const z = i * dx * 2 + (0);
      L.push([z + dx * .32, ym, z + dx * 1.68, ym]);
      L.push([z + dx * .32, ym, z - dx * .0, y1 - .001], [z + dx * 1.68, ym, z + dx * 2, y2 + .001], [z + dx * .32, ym, z, y2 + .001], [z + dx * 1.68, ym, z + dx * 2, y1 - .001]);
      L.push([z - dx * .3, a, z, y1], [z + dx * .3, a, z, y1], [z - dx * .3, b, z, y2], [z + dx * .3, b, z, y2]);
      L.push([z, y1, z, y1], [z - dx * .32, ym, z, y1], [z - dx * .32, ym, z, y2]);
    }
    for (const [z0, ya, z1, yb] of L) { const len = Math.hypot(z1 - z0, yb - ya); if (len < .004) continue; const zm = (z0 + z1) / 2, yy = (ya + yb) / 2; if (zm < -.02 || clip(zm, yy) < .004) continue; const g = box(.022, thick, len + .003); at(g, 0, 0, 0, -Math.atan2(yb - ya, z1 - z0), 0, 0); at(g, gx(zm, yy) - .04, yy, zm); bars.push(g); }
  }
  G.mesh = bars;
  G.dark = [cut(frontSkin(0, .46, .72, 1.1, .05, (z, y) => gx(z, y) - .085), null, { rim: false })];
  G.fins = []; for (let y = .745; y < 1.075; y += .0165) G.fins.push(at(box(.004, .003, .41), 2.352, y, .205));
  // 中央の三角プレートとレーダー窓
  const tri = [[0, 1.092], [.099, .918], [-.099, .918]], tri2 = [[0, 1.074], [.083, .927], [-.083, .927]];
  const T1 = extrude(smoothPoly(tri.map(p => [...p, .02])), .03, { bevel: .005 }), T2 = extrude(smoothPoly(tri2.map(p => [...p, .014])), .006, { bevel: .002 });
  G.centerGloss = [onFace(T1, 2.415, 0, 0, Math.PI / 2)]; G.centerSilver = [onFace(T2, 2.4435, 0, 0, Math.PI / 2)];
  const T3 = extrude(smoothPoly([[0, 1.056], [.066, .938], [-.066, .938]].map(p => [...p, .01])), .006, { bevel: .002 }); G.centerGloss.push(onFace(T3, 2.447, 0, 0, Math.PI / 2));
  G.centerBlack = [at(rbox(.04, .104, .14, .006, 2), 2.402, .795, 0)];

  // ---------------- 前バンパー: GSR（黒＋ダークチタン） ----------------
  const bx = curve([[-.3, 2.462], [0, 2.466], [.3, 2.455], [.48, 2.432], [.58, 2.4], [.64, 2.362], [.67, 2.332], [.74, 2.28]]);
  const bk = curve([[.36, -.16], [.4, -.11], [.45, -.055], [.5, -.02], [.6, 0], [.69, 0], [.715, -.012], [.732, -.05], [.745, -.09]]);
  const bump = frontSkin(0, .7, .36, .745, .0125, (z, y) => bx(z) + bk(y));
  const bz = poly([[-.3, .733], [.655, .733], [.668, .715], [.664, .4], [.63, .372], [-.3, .372]]);
  const tx = (z, y) => 2.496 - .12 * z * z - .16 * smooth(.5, .63, z) * smooth(.4, .7, z) - (y < .49 ? (.49 - y) * .95 : 0) - .02 * smooth(.63, .655, y);
  const tit = frontSkin(0, .63, .37, .66, .0112, tx);
  const tz = poly(smoothPoly([[-.3, .452], [.2, .452, .02], [.216, .648, .02], [.572, .65, .03], [.612, .6, .03], [.618, .41, .03], [.585, .377, .02], [-.3, .377]]));
  const op = poly(smoothPoly([[.238, .492, .012], [.535, .492, .012], [.535, .6, .02], [.515, .618, .02], [.25, .618, .02], [.238, .6, .01]]));
  G.gsrTitan = [cut(tit, both(zy(tz), zy(not(op))), { depth: .07, r: .004 })];
  G.gsrTitan.push(at(rbox(.03, .03, .29, .008, 2), 2.44, .51, .387));
  G.gsrGloss = [cut(bump, both(zy(bz), (x, y, z) => -Math.min(tz(z, y) - .02, 1)), { depth: .05, r: .004 })];
  G.gsrDark = [at(rbox(.02, .16, .34, .004, 1), 2.392, .555, .387)];
  G.sensor = [.3, .3].slice(0, 1).map(z => at(rbox(.02, .028, .046, .006, 2), 2.455, .688, .335));
  // ---------------- 前バンパー: GLS / BLACK Edition（車体色） ----------------
  const cx = curve([[-.3, 2.436], [0, 2.44], [.3, 2.428], [.5, 2.398], [.6, 2.364], [.66, 2.334], [.7, 2.311], [.74, 2.284]]);
  const ck = (z, y) => curve([[.36, -.12], [.4, -.075], [.44, -.035], [.5, -.004], [.56, .004], [.66, .006], [.7, .002], [.722, -.012], [.74, -.05]])(y) + .022 * smooth(.575, .545, y) * smooth(.4, .43, y) * smooth(.54, .46, z);
  const gl = frontSkin(0, .7, .37, .742, .0118, (z, y) => { const c = shell(sAt(Math.max(.5, z)), y)[0]; return lerp(cx(z) + ck(z, y), Math.min(cx(z) + ck(z, y), c), smooth(.6, .66, z)); });
  const gz = poly([[-.3, .734], [.6615, .734], [.657, .685], [.664, .405], [.6, .384], [.52, .384], [.46, .4], [-.3, .4]]);
  const slot = poly(smoothPoly([[.212, .588, .01], [.5, .588, .01], [.54, .612, .01], [.525, .636, .01], [.212, .636, .01]]));
  const slot2 = poly(smoothPoly([[.13, .43, .008], [.2, .43, .008], [.235, .49, .01], [.2, .5, .008], [.17, .47, .008], [.13, .47, .008]]));
  G.glsPaint = [cut(gl, both(zy(gz), zy(not(slot)), zy(not(slot2))), { depth: .045, r: .004 })];
  G.glsDark = [at(rbox(.02, .08, .36, .004, 1), 2.375, .612, .37), at(rbox(.02, .12, .2, .004, 1), 2.375, .46, .18), at(rbox(.02, .2, .22, .004, 1), 2.37, .56, 0)];
  // ---------------- 下まわり ----------------
  const cs = extrude([[2.405, .4], [2.372, .325], [2.24, .285], [1.86, .262], [1.8, .3], [1.8, .43], [2.3, .43]], .5, { bevel: .006 }); // 下の樹脂カバー
  G.chin = [cs, at(rbox(.36, .012, .3, .004, 1), 2.04, .455, .6), at(rbox(.012, .02, .42, .004, 1), 2.4, .372, .23), at(rbox(.012, .012, .42, .004, 1), 2.385, .345, .23)];
  G.gsrDark.push(at(rbox(.02, .24, .3, .004, 1), 2.39, .56, .0));
  for (const k of Object.keys(G)) G[k] = pair(merge(G[k]));
  G.plate = at(new THREE.PlaneGeometry(.33, .165), 2.4985, .566, 0, 0, Math.PI / 2, 0);
  G.plateBack = merge([at(rbox(.018, .185, .35, .006, 2), 2.487, .566, 0), at(rbox(.1, .16, .3, .01, 1), 2.43, .56, 0)]);
  return G;
}
const ZT = (() => { const t = []; for (let i = 0; i <= 400; i++) { const s = 1.8 + (SF - 1.8) * i / 400; t.push([s, shell(s, .9)[2]]); } return t; })();
export const sAt = z => { for (let i = 1; i < ZT.length; i++) if (ZT[i][1] <= z) { const a = ZT[i - 1], b = ZT[i]; return lerp(a[0], b[0], (a[1] - z) / (a[1] - b[1] || 1)); } return SF; };

// ================= 後ろまわり =================
export const HINGE = [-2.722, .803]; // あおりの回転中心
export function buildRear() {
  const G = {};
  const px = curve([[.79, -2.742], [.81, -2.744], [.853, -2.74], [.899, -2.748], [.969, -2.752], [1.249, -2.745], [1.29, -2.734], [1.345, -2.706], [1.366, -2.688]]);
  const field = poly(smoothPoly([[-.3, 1.226], [.585, 1.226, .03], [.6, .925, .03], [.42, .866, .03], [-.3, .866]]));
  const hz = poly(smoothPoly([[-.3, 1.183], [.075, 1.183, .02], [.105, 1.21, .02], [.105, 1.26], [-.3, 1.26]]));
  const fx = (z, y) => px(y) + .006 * z * z + .011 * smooth(-.002, .02, field(z, y)) + .03 * smooth(0, .02, hz(z, y));
  const gate = rearSkin(0, .7, .795, 1.362, .0125, fx);
  const gOut = poly(smoothPoly([[-.3, 1.3585], [.6965, 1.3585, .008], [.6965, .803, .008], [-.3, .803]]));
  G.gatePaint = [cut(gate, zy(gOut), { depth: .03 })];
  // 上面と内側
  const top = skin(range(0, .696, .03), range(0, 1, .25), (z, v) => [lerp(-2.69, -2.625, v), 1.3585 + .004 * Math.sin(v * Math.PI), z], true);
  G.gatePaint.push(cut(top, null, { rim: false }));
  const inn = skin(range(0, .69, .02), range(.805, 1.358, .02), (z, y) => [-2.64 - .012 * smooth(0, .02, poly([[-1, .9], [.6, .9], [.6, 1.29], [-1, 1.29]])(z, y)) * (.5 + .5 * Math.cos(z * 60)), y, z], true);
  G.gateIn = [cut(inn, null, { rim: false }), at(rbox(.11, .55, .012, .004, 1), -2.685, 1.08, .69)];
  G.gateLiner = [cut(skin(range(0, .66, .012), range(.825, 1.335, .1), (z, y) => [-2.622 + .008 * smooth(-.3, .3, Math.cos(z * 62)), y, z], true), null, { rim: false }), at(rbox(.02, .018, .67, .005, 1), -2.623, 1.336, .33), at(rbox(.02, .52, .016, .005, 1), -2.623, 1.08, .662)];
  G.handle = [merge([at(rbox(.045, .068, .43, .014, 3), -2.752, 1.229, 0), at(rbox(.03, .022, .17, .008, 2), -2.768, 1.207, 0)])];
  G.stop = [at(rbox(.012, .017, .25, .004, 2), -2.7365, 1.294, 0)];
  // 文字
  const w = word('TRITON', .037, .005, .2), W = w.userData.w; G.badge = [onFace(w, fxAt(fx, .4, .985) - .001, .955, -.6, -Math.PI / 2)];
  G.badge[0].userData = {}; const g2 = word('GSR', .017, .003, .24); G.badgeGsr = [onFace(at(g2, 0, 0, .004), fxAt(fx, .5, 1.05) - .001, 1.04, .46, -Math.PI / 2)]; G.badgePlate = [onFace(rboxAt(.09, .026, .005, .043, .0085), fxAt(fx, .5, 1.05) - .0015, 1.04, .457, -Math.PI / 2)];
  // ---- テールランプ（後ろ面から側面へ回り込む） ----
  const tailS = skin(range(-2.42, SR + .66, .0115), range(.835, 1.285, .0112), (s, y) => shell(s, y), true);
  const W_ = f => (x, y, z) => f((z - .7) + (x + 2.767), y); // 回り込みに沿った横位置
  const O = grow(tailOut, -.0025);
  const blk = poly(smoothPoly([[.02, .885, .01], [.185, .885, .02], [.2, 1.0], [.17, 1.09, .02], [.165, 1.255, .01], [.02, 1.255, .01]]));
  const redSq = poly(smoothPoly([[.05, 1.155, .012], [.135, 1.155, .012], [.135, 1.235, .012], [.05, 1.235, .012]]));
  const clr1 = poly(smoothPoly([[.05, .985, .012], [.15, .985, .012], [.15, 1.05, .012], [.05, 1.05, .012]])), clr2 = poly(smoothPoly([[.05, .9, .012], [.155, .9, .012], [.155, .968, .012], [.05, .968, .012]]));
  const line = (x, y, z) => { const u = (z - .7) + (x + 2.767); return Math.min(.0045 - Math.abs(y - 1.112), .33 - u); };
  G.tailRed = [cut(tailS, both(O, not(W_(blk)), not(line)), { depth: .03, r: .003, lift: .003 }), cut(tailS, both(O, W_(redSq)), { depth: .008, r: .003, lift: .001 })];
  G.tailDark = [cut(tailS, both(O, any(W_(grow(blk, .002)), line)), { lift: -.003, depth: .02 })];
  G.tailClear = [cut(tailS, both(O, any(W_(clr1), W_(clr2))), { lift: .001, depth: .008 })];
  // ---- 後バンパー ----
  const RBk = curve([[.49, -.05], [.53, -.012], [.58, .004], [.7, .006], [.77, .002], [.79, -.012]]);
  const rb = skin(range(-2.34, SR, .014), range(.49, .795, .0125), (s, y) => shell(s, y, .016 + .064 * smooth(-2.5, -2.85, s) + RBk(y)), true);
  const cornerZ = poly(smoothPoly([[.655, .79, .02], [1, .79], [1, .49], [.6, .49], [.655, .6, .03]]));
  const sideCut = poly([[-2.415, .5], [-2.43, .545], [-2.56, .79], [-3.2, .8], [-3.2, .49]]);
  G.rbGloss = [cut(rb, both(zy(cornerZ), (x, y) => sideCut(x, y)), { depth: .05, r: .004 })];
  const capS = skin(range(-2.55, SR + .72, .02), range(0, 1, .2), (s, v) => { const q = shell(s, .787, .006 + .064 * smooth(-2.5, -2.85, s) - v * .09); return [q[0], .789 - .002 * v, q[2]]; });
  G.rbBlack = [cut(capS, null, { rim: false })];
  G.rbGloss.push(at(rbox(.03, .105, .33, .01, 2), -2.822, .7, .492));
  G.rbBlack.push(at(rbox(.11, .022, .34, .006, 2), -2.79, .762, .49)); for (let i = 0; i < 6; i++) G.rbBlack.push(at(rbox(.008, .006, .3, .002, 1), -2.755 - i * .014, .775, .49));
  G.rbBlack.push(at(rbox(.02, .2, .66, .006, 1), -2.755, .69, .32), at(rbox(.11, .024, .335, .006, 2), -2.815, .602, .165)); for (let i = 0; i < 6; i++) G.rbBlack.push(at(rbox(.008, .006, .31, .002, 1), -2.775 - i * .015, .616, .16));
  G.rbBlack.push(at(extrude([[-2.76, .5], [-2.76, .78], [-2.835, .765], [-2.868, .6], [-2.85, .5]], .014, {}), 0, 0, .325));
  const strip = sweep([v3(-2.842, .552, 0), v3(-2.842, .552, .3), v3(-2.838, .575, .37), v3(-2.832, .592, .44), v3(-2.82, .592, .6), v3(-2.79, .588, .76), v3(-2.74, .582, .85)], () => [[-.024, -.034], [-.03, .024], [-.018, .034], [.02, .036], [.03, .02], [.018, -.03]], { up: v3(0, 1, 0), soft: false });
  G.rbTitan = [strip];
  G.rbDark = [at(rbox(.36, .02, .7, .004, 1), -2.62, .535, .35), at(box(.02, .34, .8), -2.675, .665, .4), at(box(.1, .02, .8), -2.72, .775, .4)];
  G.rbSensor = [at(rbox(.006, .024, .024, .01, 2), -2.838, .69, .38), at(rbox(.006, .024, .024, .01, 2), -2.838, .69, .62)];
  for (const k of Object.keys(G)) if (!['badge', 'badgeGsr', 'badgePlate', 'handle', 'stop'].includes(k)) G[k] = pair(merge(G[k])); else G[k] = merge(G[k]);
  G.plateR = at(new THREE.PlaneGeometry(.33, .165), -2.772, .692, 0, 0, -Math.PI / 2, 0);
  return G;
}
const fxAt = (f, z, y) => f(z, y);
const rboxAt = (w, h, d, x, y) => at(rbox(w, h, d, .002, 1), x, y, 0);
