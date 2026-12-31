// sim.js — 駐車・積み荷・登り角度の確認（3Dの重ね描きと計算）
import * as THREE from '../vendor/three.module.min.js';
import { clamp, smooth } from './mesh.js';
import { CARGO_GEO } from './parts.js';
import { material } from './truck.js';
import { BED } from './trim.js';
import { CARGO, LOAD, SIZE, TYRE, LIFT } from './data.js';

const flat = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, toneMapped: false, depthWrite: opacity >= 1, side: THREE.DoubleSide });
const bar = (w, h, d, x, y, z, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; };

export const MIRROR = 2.17; // ミラーを含む幅(m)。外観図から読み取った目安
export const NOSE = 2.6, TAIL = -2.76; // 公表の全長に合わせた前後端

// ---- 駐車スペース ----
export function garage({ w, d, h }) {
  const g = new THREE.Group(), back = TAIL - .1, front = back + d, ink = flat('#17130c'), over = front < NOSE, wall = flat('#17130c', .1), t = .05;
  g.add(bar(d, .012, t, back + d / 2, .008, w / 2, ink), bar(d, .012, t, back + d / 2, .008, -w / 2, ink), bar(t, .012, w + t, back, .008, 0, ink)); // 白線
  const fl = bar(t, .012, w + t, front, .008, 0, over ? flat('#c4161c') : ink); g.add(fl);
  if (h) { const m = 1.0; g.add(bar(d, h, .03, back + d / 2, h / 2, w / 2 + .02, wall), bar(d, h, .03, back + d / 2, h / 2, -w / 2 - .02, wall)); const top = flat('#17130c', .13); g.add(bar(d, .03, w, back + d / 2, h + .015, 0, top)); for (const x of [front, back]) { g.add(bar(.05, .05, w + .1, x, h, 0, ink)); for (const z of [w / 2, -w / 2]) g.add(bar(.05, h, .05, x, h / 2, z, ink)); } for (const z of [w / 2, -w / 2]) g.add(bar(d, .05, .05, back + d / 2, h, z, ink)); }
  if (over) { const r = flat('#c4161c', .5); g.add(bar(NOSE - front, .014, 1.95, (NOSE + front) / 2, .012, 0, r)); }
  g.userData.box = [Math.min(back, TAIL), Math.max(front, 2.47), 0, Math.max(h || 0, 1.86), Math.max(w / 2, 1.0)]; return g;
}
export function garageCheck({ w, d, h, line }, model, rise) {
  const S = SIZE[model], L = S.l / 1000, W = S.w / 1000, H = S.h / 1000 + rise, side = (w - W) / 2, dl = d - L; const r = [];
  r.push({ k: '長さ', ok: dl >= .1 ? 2 : dl >= 0 ? 1 : 0, v: dl >= 0 ? `${cm(dl)}余る` : `${cm(-dl)}はみ出す` });
  if (line && side > 0) r.push({ k: '幅', ok: side >= .4 ? 2 : side >= .15 ? 1 : 0, v: `線まで左右${cm(side)}ずつ。降りやすさは隣の車しだい` }); else r.push({ k: '幅', ok: side >= .6 ? 2 : side >= .35 ? 1 : 0, v: side > 0 ? `左右${cm(side)}ずつ${side >= .6 ? '。ドアを開けて降りられる' : side >= .35 ? '。体を細くして降りる幅' : '。降りるのは難しい'}` : `${cm(-side * 2)}足りない` });
  if (h) r.push({ k: '高さ', ok: h - H >= .1 ? 2 : h - H >= .03 ? 1 : 0, v: h > H ? `${cm(h - H)}余る` : `${cm(H - h)}足りない` });
  return r;
}
const cm = v => `${Math.round(v * 100)}cm`;

// ---- 積み荷 ----
export function cargo(id, n) {
  const g = new THREE.Group(); if (!CARGO_GEO[id]) return g; const G = CARGO_GEO[id](n);
  for (const [k, geo] of Object.entries(G)) { const m = new THREE.Mesh(geo, material(k)); m.castShadow = m.receiveShadow = true; g.add(m); } return g;
}
export function cargoCheck(id, n, people = 2) {
  const c = CARGO.find(x => x.id === id); if (!c || id === 'none') return null; const kg = c.kg * n, r = [], over = c.l - LOAD.bed, carL = 5360, ext = Math.max(0, c.l - LOAD.bed) - (Math.abs(TAIL - BED.x1) * 1000), rule = carL * .1; // 荷台の後端から車体の後端まで約10cm
  r.push({ k: '重さ', ok: kg <= LOAD.max * .8 ? 2 : kg <= LOAD.max ? 1 : 0, v: `${kg.toLocaleString()}kg／最大500kg` });
  r.push({ k: '長さ', ok: over <= 0 ? 2 : ext <= rule ? 1 : 0, v: over <= 0 ? '扉を閉めて積める' : ext <= rule ? `荷台より${Math.round(over / 10)}cm長い。扉を開けて積む` : `車体の後ろへ約${Math.round(ext / 10)}cm出る。斜めに積むなどの工夫が必要` });
  if (over > 0) r.push({ k: '決まり', ok: ext <= rule ? 2 : 0, v: `後ろへのはみ出しは車の長さの1割（約${Math.round(rule / 10)}cm）まで` });
  return { kg, open: over > 0, r, note: c.note };
}

// ---- 登り・降りの角度（公表値を基準に、車高とタイヤの変化分を足した目安） ----
const BASE = { GSR: [29.0, 22.8], GLS: [30.4, 22.8], BLACK: [30.4, 22.8] };
const tangent = (dx, y, R) => { const a = Math.atan2(y - R, dx), d = Math.hypot(dx, y - R); return (a + Math.acos(clamp(R / d))) - Math.PI / 2 ; }; // タイヤに接して角をかすめる線の傾き
export function angles(model, tyre, lift) {
  const T = TYRE.find(t => t.id === tyre), L = LIFT.find(l => l.id === lift), dR = T.dia / 2000, R0 = .3875, R = R0 + dR, calc = (base, dx, r, up) => { let y = .3; for (let i = 0; i < 40; i++) { const e = base * Math.PI / 180 - line(dx, y, r); y += e * dx; } return y; };
  const line = (dx, y, r) => { let lo = -.5, hi = 1.4; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2, dist = -(dx * Math.sin(m)) + (y - r) * Math.cos(m); if (dist > -r) lo = m; else hi = m; } return (lo + hi) / 2; };
  const out = [0, 1].map(i => { const dx = i ? 1.19 : .9, y0 = calc(BASE[model][i], dx, R0), a = line(dx, y0 + dR + (i ? L.r : L.f), R) * 180 / Math.PI; return { deg: Math.round(a * 10) / 10, base: BASE[model][i], dx, y: y0 + dR + (i ? L.r : L.f), R }; });
  return { front: out[0], rear: out[1], ground: 220 + T.dia / 2 };
}
export function angleLines(A) {
  const g = new THREE.Group(), ink = flat('#17130c');
  for (const [s, o] of [[1, A.front], [-1, A.rear]]) { const a = o.deg * Math.PI / 180, x0 = s * 1.565 + s * o.R * Math.tan(a / 2), len = 1.55; for (const z of [1.02]) { const m = bar(len, .022, .022, 0, 0, z, ink), p = new THREE.Group(); m.position.x = len / 2 * s; p.position.set(x0, .012, 0); p.rotation.z = s * a; p.add(m); g.add(p); const base = bar(len, .016, .016, x0 + s * len / 2, .012, z, ink); g.add(base);
    const N = 24, pts = []; for (let i = 0; i <= N; i++) { const q = a * i / N; pts.push(new THREE.Vector3(x0 + s * Math.cos(q) * .95, .012 + Math.sin(q) * .95, z)); } const sh = new THREE.Shape([new THREE.Vector2(0, 0), ...pts.map(p => new THREE.Vector2(p.x - x0, p.y - .012))]); const f = new THREE.Mesh(new THREE.ShapeGeometry(sh), flat('#17130c', .16)); f.position.set(x0, .012, z); g.add(f); } }
  return g;
}
