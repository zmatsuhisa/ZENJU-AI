// truck.js — 部品を組み立てて1台の車にする。設定(cfg)を渡すと見た目が切り替わる
import * as THREE from '../vendor/three.module.min.js';
import { merge, pair, at, rbox, lerp, clamp, smooth, shade } from './mesh.js';
import { buildBody, dip } from './body.js';
import { buildFront, buildRear, HINGE } from './face.js';
import { buildTrim, buildBed, buildCabin, mouldings } from './trim.js';
import { TYRES, tyre, wheel, brake, under, axles } from './chassis.js';
import { PARTS_GEO } from './parts.js';

// ---- 材質 ----
export const bounce = { value: new THREE.Color('#888') }; // 背景色の照り返し
export function mat(o, flake = 0) { // glass: 写りこみの強さ。透けていても写りこみだけは別に残す / edge: 斜めから見える縁に出る色（厚みのある色つきレンズ）
  const glass = o.glass, edge = o.edge; if (glass) { o = { ...o, transparent: true, premultipliedAlpha: true }; delete o.glass; delete o.edge; } const phys = o.clearcoat !== undefined || o.sheen !== undefined, m = phys ? new THREE.MeshPhysicalMaterial(o) : new THREE.MeshStandardMaterial(o);
  m.onBeforeCompile = s => {
    s.uniforms.uBounce = bounce;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float ao; varying float vAo; varying vec3 vWp; varying vec3 vWn; varying vec3 vLp;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvAo = ao; vLp = position; vWp = (modelMatrix * vec4(transformed, 1.)).xyz; vWn = normalize(mat3(modelMatrix) * normal);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAo; varying vec3 vWp; varying vec3 vWn; varying vec3 vLp; uniform vec3 uBounce;\nfloat h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }')
      .replace('#include <opaque_fragment>', `{ vec3 wv = normalize(vWp - cameraPosition), wn = normalize(vWn) * (gl_FrontFacing ? 1. : -1.), rr = reflect(wv, wn); // 床の色の写りこみ
        float fl = smoothstep(.04, -.4, rr.y), under = smoothstep(.0, .55, vWp.y); vec3 bs = mix(uBounce, vec3(dot(uBounce, vec3(.3, .59, .11))), .78); outgoingLight += fl * under * (bs * ${phys && !flake && !glass ? '(.04 + .96 * pow(1. - clamp(-dot(wv, wn), 0., 1.), 5.)) * .85' : `material.specularColor * (1. - .55 * roughnessFactor) * ${flake ? '.15' : '.3'}`} + uBounce * diffuseColor.rgb * (1. - metalnessFactor) * ${glass ? '0.' : '.05'}); }
      float gd = 1. - .54 * clamp(-vWn.y + .1, 0., 1.) * (1. - smoothstep(.1, 1.15, vWp.y)); outgoingLight *= clamp(vAo, 0., 1.) * gd;
      ${flake ? `{ float fd = length(vWp - cameraPosition); float cell = max(1., fd * .22); vec3 q = floor(vLp * 1100. / cell); float r = h31(q); float sp = step(.95, r) * h31(q + 7.) ; outgoingLight += diffuseColor.rgb * sp * ${flake.toFixed(2)} * (.08 + 1.5 * metalnessFactor) * clamp(dot(outgoingLight, vec3(.333)) * 2.2, 0., 1.) * (1. - smoothstep(3., 8., fd)); }` : ''}
      ${glass ? `outgoingLight = totalDiffuse * diffuseColor.a + (outgoingLight - totalDiffuse) * ${glass.toFixed(2)};` : ''}${edge ? `{ float eg = smoothstep(.5, .86, 1. - abs(dot(normalize(vWp - cameraPosition), normalize(vWn)))); diffuseColor.a = mix(diffuseColor.a, .97, eg); outgoingLight = outgoingLight * (1. - .4 * eg) + vec3(${edge}) * eg; }` : ''}
      #include <opaque_fragment>`); if (flake) s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90 = .16;'); // 塗装の下地は、浅い角度でも白く光らない（白い照り返しは表面のクリア層だけ）
    if (flake) s.fragmentShader = s.fragmentShader.replace('vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;', `vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;
      { vec3 hue = diffuseColor.rgb / max(max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), .001); float lm = dot(outgoingLight, vec3(.333)) / max(dot(diffuseColor.rgb, vec3(.333)), .001); outgoingLight *= pow(max(hue, vec3(.02)), vec3(metalnessFactor * (.8 * (1. - smoothstep(.1, .9, lm)) - .3 * smoothstep(.75, 1.7, lm)))); }`); // 陰になるほど色が濃く沈む（メタリックの見え方）
    if (flake) s.fragmentShader = s.fragmentShader.replace('outgoingLight = outgoingLight * ( 1.0 - material.clearcoat * Fcc ) + ( clearcoatSpecularDirect + clearcoatSpecularIndirect ) * material.clearcoat;', 'vec3 ccs = ( clearcoatSpecularDirect + clearcoatSpecularIndirect ) * material.clearcoat; outgoingLight = outgoingLight * ( 1.0 - .5 * material.clearcoat * Fcc ) + ccs * mix( .55, 1., smoothstep( .02, .12, dot( ccs, vec3( .333 ) ) ) );'); // うすい白いもやを抑えて、はっきりした照り返しを残す
    if (glass) s.fragmentShader = s.fragmentShader.replace('#include <premultiplied_alpha_fragment>', '');
  };
  m.customProgramCacheKey = () => 'ao' + (phys ? 'c' : '') + (flake ? flake.toFixed(2) : '') + (glass ? 'g' + glass.toFixed(2) : '') + (edge ? 'e' : '');
  return m;
}
const S = {}; // 全車共通の材質
function shared() {
  if (S.black) return S;
  Object.assign(S, {
    black: mat({ color: '#26282a', roughness: .58 }), rubber: mat({ color: '#2b2b2c', roughness: .86 }), dark: mat({ color: '#060708', roughness: .95, side: THREE.DoubleSide }), under: mat({ color: '#101214', roughness: .8, metalness: .2 }),
    gloss: mat({ color: '#0a0b0d', roughness: .18, clearcoat: 1, clearcoatRoughness: .03 }), titan: mat({ color: '#a09b93', metalness: .78, roughness: .4 }), logo: mat({ color: '#f4f6f8', metalness: .42, roughness: .16, clearcoat: 1, clearcoatRoughness: .04 }), satin: mat({ color: '#75787b', metalness: .3, roughness: .5 }), silver: mat({ color: '#c8ccd0', metalness: .95, roughness: .22 }), chrome: mat({ color: '#e6e9ec', metalness: 1, roughness: .06 }), letter: mat({ color: '#e4e7ea', metalness: .5, roughness: .2 }),
    mesh: mat({ color: '#9da2a6', metalness: .8, roughness: .32 }), lens: mat({ color: '#d9dde2', roughness: .02, opacity: .04, depthWrite: false, glass: .42 }), lensT: mat({ color: '#d9dde2', roughness: .02, opacity: .04, depthWrite: false, glass: .42, edge: '.085, .011, .02' }), eye: mat({ color: '#565e66', metalness: .9, roughness: .2 }), clear: mat({ color: '#e4e6e8', roughness: .1, metalness: .15 }), prism: mat({ color: '#eef0f0', roughness: .24, metalness: .3 }), turn: mat({ color: '#d5dade', roughness: .17, metalness: .62 }), lampUp: mat({ color: '#8b9299', roughness: .36, metalness: .45 }), lampGrey: mat({ color: '#6d747b', metalness: .85, roughness: .24 }), amber: mat({ color: '#d0a483', metalness: .5, roughness: .2 }), lampBase: mat({ color: '#121417', metalness: .25, roughness: .3 }),
    tailRed: mat({ color: '#d40c2c', roughness: .27, metalness: .12, emissive: '#5a0010', emissiveIntensity: .42 }), tailDark: mat({ color: '#3f1a24', roughness: .45, side: THREE.DoubleSide }), tailBack: mat({ color: '#5a1220', roughness: .5, side: THREE.BackSide }),
    glass: mat({ color: '#0c1013', roughness: .02, metalness: 0, opacity: .8, clearcoat: .6, glass: .42 }), glassDark: mat({ color: '#07090b', roughness: .02, metalness: 0, opacity: .92, clearcoat: .6, glass: .46 }),
    armor: mat({ color: '#43464a', roughness: .74 }), bolt: mat({ color: '#6a6e72', metalness: .85, roughness: .34 }), resin: mat({ color: '#48494b', roughness: .56, metalness: .05 }), rail: mat({ color: '#141517', roughness: .36 }), seat: mat({ color: '#1d1e20', roughness: .7 }), accent: mat({ color: '#46484b', roughness: .7 }), accent2: mat({ color: '#e0242b', roughness: .35, metalness: .1, emissive: '#7a0c10', emissiveIntensity: .8 }), screen: mat({ color: '#0d1115', roughness: .12 }), brake: mat({ color: '#8c8f92', metalness: .9, roughness: .4 }), cal: mat({ color: '#4b4d50', metalness: .5, roughness: .5 }), nut: mat({ color: '#b4b8bb', metalness: 1, roughness: .24 }),
    liner: mat({ color: '#1b1c1d', roughness: .78 }), lining: mat({ color: '#101113', roughness: .95, side: THREE.DoubleSide }), house: mat({ color: '#15171a', roughness: .8, side: THREE.DoubleSide }), canvas: mat({ color: '#1f2022', roughness: .92 }), white: mat({ color: '#f1f1ee', roughness: .5 }), red: mat({ color: '#b3151c', roughness: .55 }), orange: mat({ color: '#e26a12', roughness: .5 }), frame: mat({ color: '#6d7276', metalness: .4, roughness: .5 }), steel: mat({ color: '#9a9da0', metalness: .85, roughness: .38 }), wood: mat({ color: '#c79a62', roughness: .8 }), sand: mat({ color: '#b7a582', roughness: .85 }),
  });
  return S;
}

function loadMat() { // 後ろの「最大積載量」の表示
  if (S.load) return S.load; const c = document.createElement('canvas'); c.width = 512; c.height = 86; const g = c.getContext('2d'); g.fillStyle = '#17181a'; g.fillRect(0, 0, 512, 86); g.fillStyle = '#e9eaeb'; g.font = '700 54px "Zen Kaku Gothic New", sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText('最大積載量 500kg', 256, 46); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return S.load = mat({ map: t, roughness: .5 });
}
export const material = k => shared()[k] || shared().black;

// ---- 形の置き場（2台で共有） ----
let LIB = null;
export function library() {
  if (LIB) return LIB;
  const cache = {}, lazy = (k, f) => cache[k] ||= f();
  const sink = G => { for (const k in G) G[k].attributes ? dip(G[k]) : sink(G[k]); return G; }; // 前まわりを横の図の高さに合わせる
  LIB = { body: sink(buildBody()), front: sink(buildFront()), rear: buildRear(), trim: sink(buildTrim()), bed: buildBed(), cabin: buildCabin(), under: under(), brake: brake(),
    tyre: k => lazy('t' + k, () => tyre(TYRES[k])), wheel: (d, r) => lazy('w' + d + r, () => wheel(d, r)), axles: u => lazy('a' + u.toFixed(3), () => axles(u)), mould: w => lazy('m' + w, () => { const m = mouldings(w); dip(m.body); if (m.bolts) dip(m.bolts); return m; }), part: k => lazy('p' + k, () => sink(PARTS_GEO[k]())) };
  return LIB;
}

const WHEEL_COL = { black: ['#0c0d0f', .25, .2], gun: ['#4a4f54', .8, .3], bronze: ['#7a5230', .8, .34], silver: ['#c3c7cb', .9, .26], white: ['#eceded', 0, .3], machined: ['#8e9399', .92, .26] };

export class Truck {
  constructor(plates) {
    const L = library(), s = shared(); this.L = L; this.root = new THREE.Group(); this.car = new THREE.Group(); this.root.add(this.car); this.m = {}; this.parts = {};
    this.paint = mat({ color: '#c9590c', metalness: .5, roughness: .4, clearcoat: 1, clearcoatRoughness: .03 }, .3); this.wheelMat = mat({ color: '#0c0d0f', metalness: .3, roughness: .22, clearcoat: .6, clearcoatRoughness: .08 });
    this.drl = mat({ color: '#ffffff', emissive: '#e8f0ff', emissiveIntensity: .55, roughness: .3 }); this.lampM = mat({ color: '#eef1f4', emissive: '#fff6e4', emissiveIntensity: .1, roughness: .15 }); this.head = mat({ color: '#0f1418', metalness: .35, roughness: .05, clearcoat: 1, clearcoatRoughness: .02, emissive: '#f3f6ff', emissiveIntensity: 0 }); this.fog = mat({ color: '#a9afb4', metalness: .8, roughness: .2, emissive: '#f3f6ff', emissiveIntensity: 0 }); this.stopM = mat({ color: '#cfc4c2', roughness: .22, metalness: .2, emissive: '#ff1020', emissiveIntensity: 0 }); this.tail = s.tailRed.clone(); this.tail.onBeforeCompile = s.tailRed.onBeforeCompile; this.tail.customProgramCacheKey = s.tailRed.customProgramCacheKey;
    this.gate = new THREE.Group(); this.gate.position.set(HINGE[0], HINGE[1], 0); this.gateIn = new THREE.Group(); this.gateIn.position.set(-HINGE[0], -HINGE[1], 0); this.gate.add(this.gateIn); this.car.add(this.gate);
    const add = (k, g, m, par = this.car) => { const o = new THREE.Mesh(g, m); o.castShadow = true; par.add(o); return this.m[k] = o; }, P = this.paint;
    // 外板
    add('panels', merge([L.body.doorF, L.body.doorR, L.body.cab, L.body.cabBack, L.body.cup]), P); add('panelF', merge([L.body.fender, L.body.hood, L.front.paint]), P); add('panelR', merge([L.body.bedSide, L.body.bedRail, L.body.fuel.lid]), P); // 前・中・後ろに分け、画面に写らない側は描かない
    add('lining', L.body.lining, s.lining).castShadow = false;
    add('bodyDark', merge([L.body.innerShell, L.body.fuel.seam, L.front.dark, L.rear.rbDark]), s.dark).castShadow = false; add('house', merge([L.trim.house, L.trim.stepSlot]), s.house).castShadow = false;
    add('bodyBlack', merge([L.body.pillarTrim, L.body.wsFrame, L.body.beltTrim, L.front.centerBlack, L.front.chin, L.front.fins, L.trim.mirrorBase, L.trim.under, L.trim.cowl, L.trim.solo, L.rear.rbBlack, L.trim.flap, L.bed.hook]), s.black);
    add('faceGloss', merge([L.front.gloss, L.front.centerGloss, L.trim.handleBase]), s.gloss); add('lampB', L.front.lampBase, s.lampBase);
    add('fogP', L.front.fogPanel, s.gloss); add('grille', L.front.grille, P); add('mesh', L.front.mesh, s.mesh); add('meshW', L.front.meshWall, s.under); add('sensR', merge([L.front.sensorRing, L.rear.rbSensor]), s.lampGrey); add('tri', L.front.centerSilver, s.logo); add('word', L.front.word, P).castShadow = false;
    add('drlM', L.front.drl, this.drl); add('eye', L.front.eye, s.eye); add('eyeLens', L.front.eyeLens, this.head); add('fog', L.front.fog, this.fog); add('lampSil', L.front.silverLamp, s.silver); add('turn', L.front.turn, s.turn); add('lampG', L.front.lampGrey, s.lampGrey); add('lampU', L.front.lampUp, s.lampUp); add('amber', L.front.amber, s.amber); for (const k of ['lampB', 'drlM', 'eye', 'eyeLens', 'fog', 'lampSil', 'turn', 'lampG', 'lampU', 'amber']) { this.m[k].castShadow = false; this.m[k].userData.noShadow = true; } // 灯火の中は、影を落とさず受けない
    add('gsrTitan', L.front.gsrTitan, s.titan); add('gsrGloss', merge([L.front.gsrGloss, L.front.sensor]), s.gloss); add('gsrDark', L.front.gsrDark, s.dark); add('glsPaint', L.front.glsPaint, P); add('glsDark', L.front.glsDark, s.dark);
    // 後ろ
    add('gatePaint', merge([L.rear.gatePaint, L.rear.gateIn]), P, this.gateIn); add('gateLiner', L.rear.gateLiner, s.liner, this.gateIn); add('gateBk', L.rear.gateBlack, s.black, this.gateIn); add('gateHandle', L.rear.handle, s.gloss, this.gateIn); add('stop', L.rear.stop, this.stopM, this.gateIn); add('load', L.rear.load, loadMat(), this.gateIn).castShadow = false; add('badge', L.rear.badge, s.letter, this.gateIn); add('logoR', L.rear.logoR, s.logo, this.gateIn); add('badgeG', L.rear.badgeGsr, s.silver, this.gateIn); add('badgeP', L.rear.badgePlate, s.gloss, this.gateIn);
    add('tail', shade(merge([L.rear.tailRed, shade(L.rear.tailSide, () => .74)]), (x, y) => lerp(.72, 1, smooth(.868, .95, y)) * lerp(1, .9, smooth(1.2, 1.26, y))), this.tail); add('tailG', L.rear.tailGrey, s.lampGrey); add('tailI', L.rear.tailLens, s.tailBack).castShadow = false; // レンズの内側。角ごしに向こうの景色が抜けて見えないように
    add('tailD', L.rear.tailDark, s.tailDark); add('tailC', L.rear.tailClear, s.prism); add('rbCorner', L.rear.rbGloss, s.gloss); add('rbTitan', L.rear.rbTitan, s.titan);
    // 小物
    add('mirror', L.trim.mirror, s.gloss); add('mirrorG', L.trim.mirrorGlass, s.silver); add('mirrorT', L.trim.mirrorTurn, s.clear); add('handle', L.trim.handle, s.gloss); add('stepA', L.trim.stepAccent, s.titan); add('step', L.trim.step, s.resin); add('chinS', L.front.chinS, s.black); add('chinG', L.front.chinG, s.black); add('chinSF', L.front.chinSF, s.resin); add('chinGF', L.front.chinGF, s.resin); add('rails', L.trim.rails, s.rail);
    add('mould', L.mould(false).body, s.gloss); add('mouldW', L.mould(false).body, s.armor).visible = false; add('mouldB', new THREE.BufferGeometry(), s.bolt).visible = false;
    // 荷台・室内・床下
    add('bed', merge([L.bed.rim, L.bed.post]), P); add('bedIn', L.bed.body, P); add('liner', L.bed.liner, s.liner);
    add('cabD', L.cabin.dark, s.black); add('cabS', L.cabin.seat, s.seat); add('cabA', L.cabin.accent, s.accent); add('cabM', L.cabin.screen, s.screen); add('underB', L.under.black, s.under); add('underS', L.under.metal, s.steel); add('floor', L.under.floor, s.under); add('damper', L.under.damper, s.accent2).visible = false;
    // ガラス（最後に描く）
    for (const [k, g, m] of [['gF', merge([L.body.glassF, L.body.windshield]), s.glass], ['gR', merge([L.body.glassR, L.body.glassBack]), s.glassDark], ['lens', L.front.lens, s.lens], ['tailL', L.rear.tailLens, s.lensT]]) { const o = add(k, g, m); o.castShadow = false; o.renderOrder = 3; }
    // ナンバープレート
    this.plates = plates; if (plates) { const pm = this.plateMat = mat({ map: plates.after, roughness: .5 }); for (const [k, g] of [['plateF', L.front.plate], ['plateR', L.rear.plateR]]) add(k, merge([g]), pm); } add('plateB', L.front.plateBack, s.black);
    // 車輪
    this.axle = new THREE.Group(); this.root.add(this.axle); this.ax = {}; for (const [k, m] of [['black', s.under], ['spring', s.under], ['shock', s.cal]]) { const o = new THREE.Mesh(new THREE.BufferGeometry(), m); this.axle.add(o); this.ax[k] = o; }
    this.springMat = mat({ color: '#c01a1f', roughness: .4, metalness: .2 });
    this.wheels = []; for (const [x, z] of [[1.565, 1], [1.565, -1], [-1.565, 1], [-1.565, -1]]) { const g = new THREE.Group(), turn = new THREE.Group(), spin = new THREE.Group(); g.add(turn); turn.add(spin); if (z < 0) spin.rotation.y = Math.PI; g.position.set(x, .3875, z); this.root.add(g); const w = { g, turn, spin, x, z }; const M = (m, sh = true) => { const o = new THREE.Mesh(new THREE.BufferGeometry(), m); o.castShadow = sh; spin.add(o); return o; }; w.tyre = M(s.rubber); w.text = M(this.sideText(), false); w.paint = M(this.wheelMat); w.metal = M(s.nut, false); w.dark = M(s.dark, false); const bd = new THREE.Mesh(L.brake.disc, s.brake), bc = new THREE.Mesh(L.brake.cal, s.cal); const bg = new THREE.Group(); if (z < 0) bg.rotation.y = Math.PI; bg.add(bd, bc); turn.add(bg); this.wheels.push(w); }
  }
  sideText() { // タイヤ側面の浮き文字
    if (this.textM) return this.textM; const c = document.createElement('canvas'); c.width = 4096; c.height = 128; const t = this.textT = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return this.textM = mat({ map: t, roughness: .84 });
  }
  drawText(txt, ratio) {
    if (this.textNow === txt) return; this.textNow = txt; const c = this.textT.image, g = c.getContext('2d'), W = c.width, H = c.height, k = W / (H * ratio); g.fillStyle = '#2b2b2c'; g.fillRect(0, 0, W, H); g.save(); g.scale(k, 1); g.textBaseline = 'middle'; g.textAlign = 'center'; const w = W / k;
    for (const o of [.25, .75]) { g.font = '800 74px "Zen Kaku Gothic New", "Arial", sans-serif'; g.fillStyle = '#48484a'; g.fillText(txt, w * o, H * .54); g.font = '700 26px "Zen Kaku Gothic New", "Arial", sans-serif'; g.fillStyle = '#3d3d3f'; g.fillText('RADIAL  TUBELESS', w * (o + .17), H * .4); g.fillText('OUTSIDE', w * (o - .16), H * .62); } g.restore(); this.textT.needsUpdate = true;
  }
  setPart(k, on, matFor) { // 追加部品
    let o = this.parts[k]; if (!on) { if (o) o.visible = false; return; }
    if (!o) { o = new THREE.Group(); const s = shared(), G = this.L.part(k); for (const [mk, g] of Object.entries(G)) { const me = new THREE.Mesh(g, mk === 'paint' ? this.paint : mk === 'lampHi' ? this.lampM : s[mk] || s.black); me.castShadow = true; if (mk === 'glassDark' || mk === 'lens') { me.renderOrder = 3; me.castShadow = false; } o.add(me); } this.parts[k] = o; this.car.add(o); }
    o.visible = true;
  }
  ready(k) { if (this.parts[k] || !PARTS_GEO[k]) return; this.setPart(k, true); this.parts[k].visible = false; } // 見えないまま作っておく
  apply(c) {
    const s = shared(), m = this.m, L = this.L, gsr = c.grade === 'GSR', gls = c.grade === 'GLS', blk = c.grade === 'BLACK', p = c.parts || new Set(), has = k => p.has(k);
    this.cfg = c; if (this.plates) this.plateMat.map = this.plates[c.year] || this.plates.after; const col = c.color; if (!this.isX) this.tone(col);
    m.grille.material = gsr ? this.paint : s.gloss; m.gsrTitan.visible = m.gsrGloss.visible = m.gsrDark.visible = m.sensR.visible = gsr; m.glsPaint.visible = m.glsDark.visible = m.chinS.visible = m.chinSF.visible = !gsr; m.chinG.visible = m.chinGF.visible = gsr;
    m.mirror.material = gls ? s.chrome : s.gloss; m.handle.material = gls ? s.chrome : s.gloss; m.gateHandle.material = gls ? s.chrome : s.gloss; m.rbCorner.material = gls ? s.silver : s.gloss; m.rbTitan.material = gsr ? s.titan : s.black; m.stepA.material = gsr ? s.titan : gls ? s.silver : s.black; m.badgeG.visible = m.badgeP.visible = gsr;
    m.fogP.material = gls ? s.silver : s.gloss; m.plateB.position.x = gsr ? 0 : -.022; m.plateB.position.y = gsr ? 0 : .008; if (m.plateF) m.plateF.position.copy(m.plateB.position); m.rails.visible = !gls;
    const wide = has('archWide'); m.mould.visible = gsr && !wide; m.mouldW.visible = m.mouldB.visible = wide; if (wide) { m.mouldW.geometry = L.mould(true).body; m.mouldB.geometry = L.mould(true).bolts; }
    const liner = gsr || has('liner'); m.liner.visible = m.gateLiner.visible = liner; m.bedIn.visible = !liner;
    // タイヤ・ホイール・車高
    const T = TYRES[c.tyre], stock = c.wheel === 'stock', tg = L.tyre(c.tyre), wg = L.wheel(c.wheel, T.rim), lf = c.liftF || 0, lr = c.liftR || 0, wc = WHEEL_COL[c.wheelColor] || WHEEL_COL.black, off = stock ? 0 : .01;
    this.wheelMat.color.set(wc[0]); this.wheelMat.metalness = wc[1]; this.wheelMat.roughness = wc[2];
    this.drawText(T.size, tg.text.userData.ratio); for (const w of this.wheels) { w.tyre.geometry = tg.rubber; w.text.geometry = tg.text; w.paint.geometry = wg.paint; w.metal.geometry = wg.metal; w.dark.geometry = wg.dark; w.g.position.set(w.x, T.R, w.z * ((w.x > 0 ? .785 : .7825) + off)); }
    const dR = T.R - .3875, yF = dR + lf, yR = dR + lr; this.car.position.y = (yF + yR) / 2; this.car.rotation.z = Math.atan2(yF - yR, 3.13); this.rise = [yF, yR];
    const ax = L.axles(Math.round((lf + lr) / 2 * 1000) / 1000); this.axle.position.y = T.R; for (const k in this.ax) this.ax[k].geometry = ax[k]; this.ax.spring.material = lf ? this.springMat : s.under; this.ax.shock.material = lf ? this.springMat : s.cal;
    // 追加部品
    for (const k of Object.keys(PARTS_GEO)) this.setPart(k, has(k) || (k === 'styling' && c.styling));
    if (this.isX) this.mark();
  }
  tone(c) { this.paint.color.set(c.paint || c.hex); this.paint.metalness = c.metal; this.paint.roughness = c.rough; }
  steer(a) { for (const w of this.wheels) if (w.x > 0) w.turn.rotation.y = a; }
  openGate(t) { this.gate.rotation.z = t * Math.PI / 2 * .985; } // 1で水平
  xray(on) { // 車体を透かして足まわりを見せる
    this.isX = on; const P = this.paint; this.tone(on ? { hex: '#ffffff', metal: 0, rough: .5 } : this.cfg.color); P.transparent = on; P.opacity = on ? .3 : 1; P.depthWrite = !on; P.needsUpdate = true; for (const k of ['bodyDark', 'house', 'lining', 'cabD', 'cabS', 'cabA', 'cabM', 'liner', 'gateLiner', 'mould', 'mouldW', 'bodyBlack', 'floor', 'bed', 'bedIn', 'gatePaint', 'gateHandle', 'logoR', 'badge', 'badgeG', 'badgeP', 'handle', 'gR', 'gF', 'tail', 'tailD', 'tailC', 'tailG', 'tailL', 'tailI', 'stop', 'gateBk', 'load', 'rails', 'mirror', 'mirrorG', 'mirrorT', 'stepA', 'rbTitan']) this.m[k].layers.set(on ? 5 : 0);
    this.m.damper.visible = false; this.ax.shock.material = this.cfg.liftF ? this.springMat : S.cal; if (on) this.mark(); this.ax.black.material = this.m.underB.material = on ? S.frame : S.under;
  }
  mark() { const a = this.cfg.year === 'after'; this.m.damper.visible = a; this.ax.shock.material = a ? S.accent2 : S.cal; } // 改良で変わった部品を赤くする
  lights(on) { this.drl.emissiveIntensity = on ? 3.2 : .55; this.head.emissiveIntensity = on ? 4.5 : 0; this.fog.emissiveIntensity = on ? 2.4 : 0; this.lampM.emissiveIntensity = on ? 3.5 : .1; this.tail.emissive.set(on ? '#ff1020' : '#5a0010'); this.tail.emissiveIntensity = on ? 1.5 : .42; this.stopM.emissiveIntensity = on ? 1.4 : 0; }
}
