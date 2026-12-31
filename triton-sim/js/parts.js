// parts.js — 追加できる部品と積み荷の形。すべて実物の写真を参考にした簡略形（寸法は目安）
import * as THREE from '../vendor/three.module.min.js';
import { curve, lerp, clamp, smooth, poly, both, any, not, grow, smoothPoly, skin, range, cut, merge, mirror, pair, at, rbox, box, sweep, tube, extrude, lathe, v3, geo } from './mesh.js';
import { shell, bodyZ, railY } from './body.js';
import { BED } from './trim.js';
import { word } from './face.js';

const cyl = (r, h, seg = 20) => new THREE.CylinderGeometry(r, r, h, seg);
const railPath = (x0, x1, dz, dy, st = .06) => range(x0, x1, st).map(x => { const z = bodyZ(x, 1.345); return v3(x, railY(x) + dy, z + dz); });

export const PARTS_GEO = {
  // 純正スタイリングバー＋荷台レールカバー（改良前GSR）
  styling() {
    const G = [], T = [];
    const prof = [[-.012, -.03], [-.02, .012], [-.012, .058], [.004, .072], [.075, .074], [.088, .064], [.09, -.01], [.06, -.012], [.055, .0], [0, .0]];
    const pth = railPath(-1.17, -2.66, .004, 0, .05); G.push(sweep(pth, (i, t) => { const e = 1 - .55 * smooth(.93, 1, t); return prof.map(([a, b]) => [a * 1 - .0, b > 0 ? b * e : b]); }, { soft: false }));
    // 横から見た形を押し出して、断面ごとに内側へ倒す
    const out = smoothPoly([[-1.172, 1.41], [-1.185, 1.74, .02], [-1.24, 1.8, .04], [-1.33, 1.812, .03], [-1.375, 1.79, .03], [-1.50, 1.6], [-1.6, 1.41, .01]]), hole = smoothPoly([[-1.265, 1.5, .012], [-1.27, 1.68, .02], [-1.335, 1.7, .02], [-1.455, 1.5, .012]]);
    const side = extrude(out, .05, { holes: [hole], bevel: .008 }), p = side.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setZ(i, p.getZ(i) + .795 - (y - 1.4) * .4 - (y - 1.4) ** 2 * .22); } side.computeVertexNormals(); G.push(side);
    T.push(at(rbox(.2, .07, .012, .004, 1), -1.4, 1.455, .826, -.42, 0, 0));
    const cross = skin(range(0, .665, .03), range(0, 1, .125), (z, v) => { const a = v * Math.PI * 1.2 - .3; return [-1.275 - .105 * Math.cos(a), 1.776 + .024 * Math.sin(a) - .06 * z * z, z]; }, true); G.push(cut(cross, null, { rim: false }), cut(skin(range(0, .665, .05), [0, 1], (z, v) => [lerp(-1.18, -1.36, v), 1.757 - .06 * z * z, z]), null, { rim: false }));
    return { gloss: pair(merge(G)), titan: pair(merge(T)) };
  },
  // 純正スポーツバー
  sports() {
    const G = [], B = [];
    for (const s of [1]) {
      const legF = [[-1.27, 1.345, .8], [-1.29, 1.6, .73], [-1.33, 1.76, .64], [-1.35, 1.805, .5], [-1.355, 1.82, .25], [-1.355, 1.822, 0]]; G.push(tube(legF, .031, { seg: 46, k: 16 }));
      G.push(tube([[-1.34, 1.785, .6], [-1.5, 1.66, .695], [-1.75, 1.47, .775], [-1.93, 1.35, .805]], .027, { seg: 36, k: 14 }));
      G.push(tube([[-1.3, 1.52, .762], [-1.62, 1.52, .762]], .018, { straight: true }));
      const pl = extrude(smoothPoly([[-1.31, 1.44, .02], [-1.31, 1.63, .02], [-1.49, 1.63, .02], [-1.72, 1.44, .02]]), .008, { bevel: .002, holes: [0, 1, 2].map(i => smoothPoly([[-1.345 - i * .085, 1.48, .008], [-1.345 - i * .085, 1.59 - i * .012, .008], [-1.395 - i * .085, 1.59 - i * .03, .008], [-1.395 - i * .085, 1.48, .008]])) }); const p = pl.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + .755 - (p.getY(i) - 1.45) * .3); pl.computeVertexNormals(); B.push(pl);
      B.push(at(rbox(.85, .022, .085, .008, 2), -1.6, 1.352, .8));
    }
    return { gloss: pair(merge(G)), black: pair(merge(B)) };
  },
  soft() { // ソフトトノカバー
    const S = skin(range(BED.x0 + .005, -2.665, .02), range(0, .815, .02), (x, z) => [x, railY(x) + .016 + .012 * (1 - (z / .82) ** 4) + .0035 * Math.max(0, Math.cos((x - BED.x0) * Math.PI * 2 / .365)) ** 14 - .02 * smooth(.79, .815, z), z]);
    const F = [sweep(railPath(-1.18, -2.665, -.022, .014), () => [[-.03, -.01], [-.03, .008], [.022, .008], [.022, -.01]], { soft: false }), at(rbox(.03, .024, .8, .006, 2), BED.x0 + .005, 1.353, .4), at(rbox(.03, .024, .78, .006, 2), -2.668, 1.375, .39)];
    return { canvas: pair(cut(S, null, { rim: false })), black: pair(merge(F)) };
  },
  hard() { // ハードトノカバー
    const out = poly(smoothPoly([[-1.19, -.4], [-1.19, .835, .04], [-2.69, .806, .05], [-2.7, -.4]]));
    const rec = poly(smoothPoly([[-1.3, -.4], [-1.3, .69, .06], [-2.58, .67, .06], [-2.58, -.4]]));
    const S = skin(range(-1.17, -2.72, .015), range(0, .86, .015), (x, z) => [x, railY(x) + .052 + .022 * (1 - (z / .84) ** 2) + .014 * smooth(-2.45, -2.7, x) + .01 * smooth(0, .03, rec(x, z)), z]);
    return { black: pair(cut(S, (x, y, z) => out(x, z), { depth: .045, r: .012 })), rubber: pair(sweep(railPath(-1.18, -2.67, -.02, .008), () => [[-.02, -.01], [-.02, .012], [.02, .012], [.02, -.01]], { soft: false })), nutG: merge([at(rbox(.012, .03, .12, .005, 2), -2.703, 1.41, 0)]) };
  },
  canopy() { // キャノピー（車体色・窓つき）
    const zs = y => .822 - .3 * (y - 1.38) - .12 * (y - 1.38) ** 2, top = (x, z) => 1.812 + .02 * smooth(-1.2, -1.7, x) - .03 * smooth(-2.2, -2.62, x) - .085 * z * z, xb = y => -2.665 + (y - 1.38) * .3;
    const sec = x => { let z = .66, y = 1.75; for (let i = 0; i < 20; i++) { y = top(x, z); z = zs(y); } const o = [], h = .075, w = .09, yb = railY(x) + .012; const A = [y - h, zs(y - h)], B = [top(x, z - w), z - w]; for (let i = 0; i <= 18; i++) { const q = lerp(yb, y - h, i / 18); o.push([q, zs(q)]); } for (let i = 1; i < 7; i++) { const t = i / 7, k = 1 - t; o.push([k * k * A[0] + 2 * k * t * y + t * t * B[0], k * k * A[1] + 2 * k * t * z + t * t * B[1]]); } for (let i = 0; i <= 16; i++) { const q = (z - w) * (1 - i / 16); o.push([top(x, q), q]); } return o; };
    const us = range(-1.175, -2.665, .02), secs = us.map(sec), n = secs[0].length, sh = (x, y) => x + smooth(-1.9, -2.665, x) * Math.max(0, y - 1.38) * .3;
    const S = skin(us.map((_, i) => i), range(0, n - 1, 1), (i, j) => { const q = secs[i][j]; return [sh(us[i], q[0]), q[0], q[1]]; }, true);
    const win = poly(smoothPoly([[-1.27, 1.46, .035], [-1.275, 1.7, .035], [-2.36, 1.7, .04], [-2.47, 1.46, .035]])), sideOnly = f => (x, y, z) => z > .55 ? f(x, y) : -1;
    const E = secs[secs.length - 1], bk = poly([...E.map(([y, z]) => [z, y]), [-.3, E[n - 1][0]], [-.3, 1.36], [E[0][1], 1.36]]), bw = poly(smoothPoly([[-.3, 1.44], [.7, 1.44, .04], [.6, 1.725, .06], [-.3, 1.745]]));
    const B = skin(range(0, .85, .02), range(1.35, 1.85, .02), (z, y) => [xb(y) - .008 * (1 - (z / .8) ** 2), y, z]), F = skin(range(0, .85, .03), range(1.35, 1.85, .03), (z, y) => [-1.175, y, z], true), E0 = secs[0], fk = poly([...E0.map(([y, z]) => [z, y]), [-.3, E0[n - 1][0]], [-.3, 1.36], [E0[0][1], 1.36]]);
    const rail = pair(sweep([v3(-1.35, 1.795, .53), v3(-1.45, 1.825, .53), v3(-2.3, 1.812, .53), v3(-2.42, 1.765, .53)], () => [[-.014, -.012], [-.014, .012], [.014, .012], [.014, -.012]], { soft: false }));
    return { paint: pair(merge([cut(S, sideOnlyNot(win), { depth: .012 }), cut(B, (x, y, z) => Math.min(bk(z, y), -bw(z, y)), { depth: .012, r: .006 }), cut(F, (x, y, z) => fk(z, y), { rim: false })])), glassDark: pair(merge([cut(S, sideOnly(win), { lift: .003, depth: .004 }), cut(B, (x, y, z) => bw(z, y), { lift: .003, depth: .004 })])), black: merge([rail, pair(merge([sweep(railPath(-1.18, -2.665, -.012, .006), () => [[-.03, -.008], [-.03, .012], [.022, .012], [.022, -.008]], { soft: false })])), at(rbox(.03, .03, .16, .008, 2), -2.68, 1.415, 0)]) };
  },
  bedrack() { // 荷台ラック（板金＋丸穴）
    const G = []; const panel = (x0, x1) => { const holes = []; for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { const cx = lerp(x0 - .09, x1 + .09, i / 5), cy = 1.5 + j * .06; holes.push(Array.from({ length: 10 }, (_, k) => [cx + .02 * Math.cos(k / 10 * 6.28), cy + .02 * Math.sin(k / 10 * 6.28)])); } const g = extrude([[x0, 1.455], [x0, 1.665], [x1, 1.665], [x1, 1.455]], .005, { holes }); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + .8 - (p.getY(i) - 1.38) * .2); g.computeVertexNormals(); return g; };
    for (const x of [-1.33, -1.9, -2.5]) { G.push(sweep([v3(x, 1.36, .802), v3(x, 1.74, .725)], () => [[-.035, -.008], [-.035, .008], [.035, .008], [.035, -.008]], { up: v3(0, 0, 1), soft: false }), at(rbox(.06, .045, .75, .006, 1), x, 1.755, .375), at(rbox(.12, .012, .09, .003, 1), x, 1.356, .795)); }
    G.push(at(rbox(1.3, .05, .035, .006, 1), -1.915, 1.755, .725), panel(-1.36, -1.87), panel(-1.93, -2.47)); for (const x of [-1.6, -2.2]) G.push(at(rbox(.05, .025, .72, .006, 1), x, 1.765, .36));
    return { black: pair(merge(G)) };
  },
  tent() { // ハードシェルのルーフテント（閉じた状態）
    return { black: merge([at(rbox(1.34, .13, 1.26, .045, 4), -1.93, 1.865, 0), at(rbox(1.3, .012, 1.22, .004, 1), -1.93, 1.94, 0)]), sand: merge([at(rbox(1.352, .03, 1.272, .012, 2), -1.93, 1.852, 0)]), steel: merge([at(rbox(.02, .05, .05, .006, 1), -2.61, 1.85, .35), at(rbox(.02, .05, .05, .006, 1), -2.61, 1.85, -.35)]) };
  },
  roofrack() { // 屋根の平ラック
    const G = []; for (const s of [1]) { G.push(at(rbox(1.36, .045, .028, .008, 2), -.33, 1.885, .6)); for (const x of [.12, -.4, -.85]) G.push(at(rbox(.05, .07, .03, .008, 1), x, 1.85, .585)); }
    for (let i = 0; i < 9; i++) G.push(at(rbox(.075, .016, .6, .005, 1), .28 - i * .152, 1.89, .3)); G.push(sweep([v3(.35, 1.905, 0), v3(.35, 1.9, .5), v3(.33, 1.885, .6)], () => [[-.004, -.05], [-.004, .02], [.004, .02], [.004, -.05]], { soft: false }));
    return { black: pair(merge(G)) };
  },
  lightbar() { // LEDライトバー
    const z = .56; return { black: merge([at(rbox(.06, .062, z * 2, .012, 2), .4, 1.885, 0), pair(at(rbox(.05, .11, .012, .004, 1), .39, 1.84, z + .008))]), lampHi: merge(range(-.52, .52, .0742).map(q => at(rbox(.012, .042, .058, .006, 2), .432, 1.885, q))) };
  },
  skidbar() { // フロントスキッドバー（細いパイプ）
    const G = [tube([[1.98, .39, .86], [2.2, .385, .8], [2.42, .385, .62], [2.53, .39, .4], [2.545, .39, 0]], .0255, { seg: 50, k: 16 }), tube([[2.47, .3, .0], [2.46, .3, .4], [2.4, .32, .52], [2.44, .385, .6]], .0215, { seg: 40, k: 14 })]; for (const z of [.36]) G.push(at(rbox(.22, .05, .014, .004, 1), 2.42, .36, z)); return { gloss: pair(merge(G)) };
  },
  bullbar() { // フロントガード（たて枠つき）
    const G = [tube([[2.4, .38, .33], [2.52, .42, .33], [2.545, .6, .33], [2.54, .9, .3], [2.515, 1.02, .24], [2.505, 1.05, .1], [2.503, 1.052, 0]], .027, { seg: 60, k: 16 }), tube([[2.545, .73, .33], [2.55, .73, 0]], .02, { straight: true, k: 14 }), tube([[2.53, .47, .33], [2.5, .47, .6], [2.4, .47, .76], [2.24, .47, .88]], .024, { seg: 36, k: 14 }), at(rbox(.16, .07, .014, .004, 1), 2.44, .4, .33)]; return { gloss: pair(merge(G)) };
  },
  skid() { // スキッドプレート
    const S = skin(range(0, .47, .02), range(0, 1, .05), (z, v) => [lerp(2.41, 1.72, v), lerp(.405, .245, smooth(0, .7, v)) + .012 * smooth(.35, .47, z), z], true); const slots = any(...[0, 1, 2].map(i => poly(smoothPoly([[2.22 - i * .11, -.1], [2.22 - i * .11, .16, .015], [2.18 - i * .11, .16, .015], [2.18 - i * .11, -.1]]))));
    return { silver: pair(cut(S, (x, y, z) => -slots(x, z), { depth: .006 })) };
  },
  doorG() { // サイドドアガーニッシュ
    const f = (P, a, b) => cut(skin(range(a, b, .0125), range(.5, .86, .0118), (s, y) => shell(s, y, .003 + .022 * smooth(0, .03, poly(P)(s, y)))), poly(P), { depth: .02, r: .004 });
    const F = smoothPoly([[.955, .585, .015], [.975, .745, .015], [.9, .765, .01], [.6, .765, .01], [.5, .735, .01], [-.075, .745, .01], [-.09, .56, .015], [.9, .55, .02]]), R = smoothPoly([[-.125, .56, .015], [-.112, .745, .01], [-.2, .745, .01], [-.3, .775, .01], [-.78, .785, .01], [-.915, .775, .015], [-.885, .6, .02], [-.86, .575, .02]]);
    return { black: pair(merge([f(F, -.12, 1.0), f(R, -.95, -.09)])) };
  },
  fuelG() { // 給油口ガーニッシュ（左）
    const r = poly(smoothPoly([[-1.205, 1.245, .025], [-1.195, 1.075, .02], [-1.28, 1.055, .02], [-1.515, 1.078, .02], [-1.525, 1.13, .02], [-1.47, 1.25, .02]]));
    const S = skin(range(-1.16, -1.56, .009), range(1.02, 1.28, .009), (s, y) => shell(s, y, .004 + .012 * smooth(0, .015, r(s, y)) - .004 * Math.max(0, Math.sin(s * 210) * Math.sin(y * 210)) * smooth(.02, .03, r(s, y))), true); return { black: mirror(cut(S, r, { depth: .014, r: .003 })) };
  },
  visor() { // ドアバイザー
    const f = (x0, x1, yf) => { const S = skin(range(x0, x1, .02), range(0, 1, .2), (x, v) => { const y = yf(x) + .012 - v * .062, z = bodyZ(x, 1.32) - .3 * (y - 1.32) - .24 * (y - 1.32) ** 2 + .008 + v * .026; return [x, y, z]; }, true); return cut(S, null, { rim: false }); };
    const yF = curve([[-.12, 1.716], [.197, 1.703], [.356, 1.678], [.494, 1.618], [.613, 1.548], [.74, 1.462], [.83, 1.4]]), yR = curve([[-.95, 1.71], [-.6, 1.722], [-.14, 1.722]]); return { glassDark: pair(merge([f(.82, -.1, yF), f(-.13, -.93, yR)])) };
  },
  flapRed() { return { red: pair(merge([at(rbox(.008, .34, .28, .004, 1), -2.055, .4, .8, 0, 0, .05), at(rbox(.008, .32, .24, .004, 1), 1.05, .42, .82, 0, 0, -.04)])) }; },
  hitch() { return { black: merge([at(rbox(.08, .08, 1.0, .01, 1), -2.68, .45, 0), at(rbox(.22, .07, .07, .008, 1), -2.77, .45, 0), at(rbox(.02, .16, .12, .01, 1), -2.87, .47, 0), at(rbox(.13, .03, .07, .008, 1), -2.93, .43, 0)]), chrome: merge([at(new THREE.SphereGeometry(.0254, 22, 16), -2.96, .492, 0), at(cyl(.014, .05), -2.96, .455, 0)]) }; },
  snorkel() { // シュノーケル（右）
    return { black: merge([sweep([v3(1.36, 1.085, .915), v3(1.1, 1.15, .93), v3(1.0, 1.24, .905), v3(.9, 1.4, .845), v3(.72, 1.585, .755), v3(.6, 1.72, .71), v3(.585, 1.86, .7)], () => { const o = []; for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; o.push([Math.cos(a) * .026, Math.sin(a) * .038]); } return o; }, { up: v3(0, 0, 1) }), at(rbox(.13, .1, .085, .03, 3), .6, 1.9, .7), at(rbox(.26, .1, .02, .01, 2), 1.42, 1.07, .92)]) };
  },
  decal() { // 側面の帯デカール
    const a = poly([[2.02, .99], [1.2, 1.0], [.6, .965], [-.2, 1.0], [-1.06, 1.1], [-1.07, 1.07], [-.2, .955], [.6, .9], [1.0, .9], [1.02, .97]]), b = poly([[.9, .885], [.6, .885], [-.2, .94], [-1.05, 1.055], [-1.05, 1.03], [-.2, .905], [.6, .855], [.82, .855]]);
    const S = skin(range(-1.08, 1.0, .0125), range(.8, 1.12, .01), (s, y) => shell(s, y, .0014)); const gapF = (x) => Math.abs(x + .1) - .006; return { white: pair(cut(S, both(a, gapF), { rim: false })), black: pair(cut(S, both(b, gapF), { rim: false })) };
  },
};

// ---- 積み荷 ----
export const CARGO_GEO = {
  ply(n = 10) { // 合板 1820×910×12mm
    const G = [], E = []; for (let i = 0; i < n; i++) G.push(at(rbox(1.82, .0112, .91, .0015, 1), BED.x0 - .03 - .91, BED.y + .018 + i * .012, (i % 2 ? .003 : -.002))); return { wood: merge(G) };
  },
  cement(n = 8) { const G = []; for (let i = 0; i < n; i++) { const l = Math.floor(i / 4), k = i % 4; G.push(at(rbox(.6, .1, .4, .04, 3), -1.62 - (k % 2) * .63, BED.y + .06 + l * .098, (k < 2 ? -.24 : .24), 0, (i * 7 % 5 - 2) * .012, 0)); } return { sand: merge(G) }; },
  boxes(n = 6) { const G = [], B = []; for (let i = 0; i < n; i++) { const l = Math.floor(i / 6), k = i % 6, x = -1.5 - (k % 3) * .4, z = k < 3 ? -.285 : .285, y = BED.y + .175 + l * .33; G.push(at(rbox(.37, .3, .53, .025, 2), x, y, z)); B.push(at(rbox(.385, .03, .545, .012, 2), x, y + .15, z)); } return { sand: merge(G), black: merge(B) }; },
  ladder() { const G = []; for (const z of [-.24, .24]) for (const y of [0, .075]) G.push(at(rbox(1.75, .055, .024, .004, 1), -2.12, BED.y + .06 + y, z * (y ? .92 : 1), 0, 0, 0)); for (let i = 0; i < 6; i++) for (const y of [0, .075]) G.push(at(rbox(.04, .024, .47, .004, 1), -1.35 - i * .3, BED.y + .06 + y, 0)); return { steel: merge(G) }; },
  barrow() { const G = [], B = [], T = []; const tray = skin(range(-1, 1, .1), range(-1, 1, .1), (u, v) => { const r = Math.max(Math.abs(u), Math.abs(v)); return [-1.72 - u * (.4 + .06 * r), BED.y + .36 + .24 * smooth(.45, 1, r), v * (.27 + .07 * r)]; }); G.push(cut(tray, null, { rim: false }), cut(skin(range(-1, 1, .1), range(-1, 1, .1), (u, v) => { const r = Math.max(Math.abs(u), Math.abs(v)); return [-1.72 - u * (.4 + .06 * r), BED.y + .355 + .24 * smooth(.45, 1, r), v * (.27 + .07 * r)]; }, true), null, { rim: false })); for (const s of [1, -1]) B.push(tube([[-1.3, BED.y + .19, s * .06], [-1.6, BED.y + .33, s * .2], [-2.2, BED.y + .42, s * .27], [-2.62, BED.y + .52, s * .29]], .016, { k: 10 }), tube([[-2.05, BED.y + .36, s * .24], [-2.12, BED.y + .03, s * .22], [-1.98, BED.y + .03, s * .22], [-1.9, BED.y + .34, s * .23]], .012, { k: 8 })); T.push(at(new THREE.TorusGeometry(.145, .045, 12, 32), -1.42, BED.y + .19, 0)); return { orange: merge(G), black: merge(B), rubber: merge(T) }; },
  bike() { // オフロードバイク（250cc級の大きさ）。u=後輪の軸からの前後位置
    const R = [], B = [], O = [], S = [], W = [], Q = [], rx = -3.02, y0 = BED.y + .012, F = 1.42;
    const pl = (pts, w, bevel = .02) => at(extrude(smoothPoly(pts, 5), w, { bevel, seg: 3 }), 0, 0, -w / 2), tb = (p, r, o = {}) => tube(p, r, { k: 10, seg: 26, ...o });
    for (const [u, r, t, y] of [[F, .292, .043, .335], [0, .262, .058, .32]]) { // 車輪
      R.push(at(new THREE.TorusGeometry(r, t, 12, 48), u, y, 0)); for (let i = 0; i < 38; i++) { const a = i / 38 * 6.2832; for (const z of i % 2 ? [-.032, .032] : [-.012, .012]) R.push(at(at(box(.018, .024, .02), r + t - .002, 0, z), u, y, 0, 0, 0, a)); }
      S.push(at(cyl(.034, .13), u, y, 0, Math.PI / 2), at(new THREE.TorusGeometry(r - t + .008, .009, 8, 44), u, y, 0), at(cyl(.115, .004, 30), u, y, .062, Math.PI / 2)); for (let i = 0; i < 24; i++) S.push(at(at(cyl(.0016, r - t, 5), 0, (r - t) / 2, 0), u, y, 0, 0, 0, i / 24 * 6.2832)); }
    for (const s of [1, -1]) {
      B.push(tb([[F, .335, s * .095], [F - .125, .61, s * .095]], .028, { straight: true }), at(rbox(.6, .058, .028, .01, 2), .29, .365, s * .1, 0, 0, .16), tb([[.02, .9, s * .06], [.72, .83, s * .08]], .012, { straight: true })); S.push(tb([[F - .11, .575, s * .095], [F - .325, 1.05, s * .095]], .023, { straight: true }), tb([[1.08, .91, s * .05], [.9, .8, s * .115], [.68, .62, s * .125], [.55, .42, s * .115]], .024));
      B.push(tb([[1.03, 1.17, s * .4], [1.05, 1.165, s * .24], [1.1, 1.09, s * .09], [1.1, 1.085, 0]], .012), tb([[1.028, 1.171, s * .41], [1.036, 1.17, s * .28]], .02, { straight: true })); Q.push(tb([[1.06, 1.13, s * .16], [1.76, .1, s * .69]], .0065, { straight: true, seg: 2 }), tb([[.34, .84, s * .1], [.5, .09, s * .7]], .0065, { straight: true, seg: 2 }));
    }
    B.push(at(rbox(.075, .03, .25, .01, 2), 1.165, .91, 0, 0, 0, .43), at(rbox(.075, .03, .25, .01, 2), 1.115, 1.03, 0, 0, 0, .43), at(rbox(.36, .26, .25, .06, 3), .76, .41, 0), at(cyl(.1, .3, 28), .7, .4, 0, Math.PI / 2), tb([[1.1, .84, 0], [1.03, .5, 0], [.95, .28, 0], [.62, .25, 0]], .021), pl([[.98, 1.0, .02], [.8, .968, .06], [.55, .948, .1], [.28, .955, .06], [.05, .99, .02], [.03, .95, .02], [.3, .885], [.56, .87], [.8, .885], [.96, .94]], .19, .03));
    S.push(at(rbox(.16, .28, .17, .02, 2), .85, .63, 0, 0, 0, -.22), tb([[.93, .68, .05], [1.02, .52, .12], [.92, .37, .16], [.68, .42, .16], [.46, .61, .15]], .02), tb([[.47, .615, .152], [-.03, .8, .165]], .043, { straight: true }));
    O.push(pl([[1.05, .935, .03], [1.17, .81, .03], [1.13, .67, .03], [.98, .55, .03], [.87, .6, .03], [.74, .8, .03], [.72, .92, .03], [.84, .99, .04], [1.0, .985, .03]], .29, .035), pl([[.36, .905, .02], [.1, .955, .05], [-.12, .998, .05], [-.42, 1.02, .01], [-.42, 1.0, .01], [-.14, .955, .05], [.06, .875, .04], [.3, .81, .02]], .16, .012), pl([[1.79, .7, .01], [1.655, .803, .06], [1.45, .85, .08], [1.24, .835, .06], [1.02, .745, .01], [1.02, .727, .01], [1.24, .815, .06], [1.45, .83, .08], [1.65, .783, .06], [1.78, .688, .01]], .15, .006));
    W.push(pl([[.62, .872, .03], [.3, .888, .03], [.13, .9, .02], [.12, .85, .02], [.27, .67, .03], [.58, .63, .03], [.7, .73, .03]], .23, .02), at(rbox(.018, .23, .19, .008, 2), 1.215, .97, 0, 0, 0, .43));
    const put = L => at(merge(L), rx, y0, 0); return { rubber: put(R), black: put(B), orange: put(O), steel: put(S), white: put(W), red: put(Q) };
  },
};
const sideOnlyNot = f => (x, y, z) => z > .55 ? -f(x, y) : 1;
