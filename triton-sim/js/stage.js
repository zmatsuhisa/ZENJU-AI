// stage.js — 舞台（背景・照明・カメラ・見比べの分割表示）。必要なときだけ描き直す
import * as THREE from '../vendor/three.module.min.js';
import { Truck, bounce } from './truck.js';
import { clamp, lerp, smooth } from './mesh.js';

const RAD = Math.PI / 180;
const HULL = [[2.47, .3, .6], [2.4, .95, .6], [2.2, 1.16, .8], [2.0, 0, .95], [.75, 1.45, 1.1], [.3, 1.86, .62], [-1.05, 1.86, .62], [-1.5, 1.84, .7], [-2.66, 1.4, .85], [-2.76, .6, .85], [-2.75, .38, .6], [-1.95, 0, .95]]; // 車の外形の代表点
export const VIEWS = { // 方位(0=正面, 90=右横, 180=後ろ), 仰角, 見る点, 映す範囲
  front34: { az: 36, el: 7, tall: { az: 24, el: 12 } }, front: { az: 0, el: 4 }, side: { az: 90, el: 3 }, rear34: { az: 146, el: 10, tall: { az: 156, el: 15 } }, left: { az: -112, el: 7 }, rear: { az: 180, el: 5 }, top: { az: 90, el: 78 },
  bed: { az: 158, el: 34, t: [-1.9, 1.0, 0], box: [-2.75, -1.0, .5, 1.75, .95] }, face: { az: 24, el: 4, t: [2.1, .8, 0], box: [1.5, 2.45, .3, 1.35, .98] }, wheel: { az: 78, el: 4, t: [1.565, .5, .8], box: [1.0, 2.15, 0, 1.15, .95] },
  under: { az: 56, el: 20 }, bar: { az: 132, el: 15, t: [-1.6, 1.4, 0], box: [-2.4, -.7, 1.1, 1.85, .95] }, cab: { az: 58, el: 12, t: [.2, 1.3, 0], box: [-1.1, 1.3, .9, 1.85, .95] },
};

// ---- 反射に写りこむ部屋（写真スタジオ） ----
// カメラと一緒に回る（車を回転台に載せて撮るのと同じ）。+x がカメラの方向。tint: 背景色を壁に tk の割合で混ぜる
function makeEnv(renderer, night, tint = '#fff', tk = 0) {
  const es = new THREE.Scene(), dome = new THREE.Mesh(new THREE.SphereGeometry(30, 64, 48), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { k: { value: night ? .1 : 1 }, tint: { value: (c => c.lerp(new THREE.Color().setScalar(c.r * .3 + c.g * .59 + c.b * .11), .22))(new THREE.Color(tint)) }, tk: { value: tk } }, vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 p; uniform float k, tk; uniform vec3 tint; void main(){ vec3 d = normalize(p); float y = d.y, a = abs(atan(d.z, d.x)); // a: カメラの方向からの角度
      float back = smoothstep(2.2, 2.85, a), s0 = mix(.085, .46, back), on = smoothstep(s0 - .012, s0 + .012, y); // 面光源の下端。車の向こう側では高くする
      float lit = mix(.34, 1.02, smoothstep(s0, s0 + .3, y)) + .95 * smoothstep(s0 + .14, s0 + .32, y) * (1. - smoothstep(s0 + .36, s0 + .6, y)); lit = mix(lit, .8, smoothstep(.72, .97, y));
      float bar = (smoothstep(.17, .02, abs(a - 1.12)) + smoothstep(.17, .02, abs(a - 2.05))) * smoothstep(.0, .06, y) * smoothstep(.6, .4, y); // 縦長の照明
      vec3 dark = mix(vec3(.1, .101, .104), vec3(.045), back); dark = mix(dark, dark * tint * 1.6, tk); vec3 wall = mix(dark, vec3(lit), on) + vec3(.8) * bar;
      vec3 low = mix(vec3(.23, .228, .224), vec3(.075, .074, .073), smoothstep(-.01, -.45, y)); low = mix(low, low * tint * 1.4, tk); gl_FragColor = vec4(mix(low, wall, smoothstep(-.015, .015, y)) * k, 1.); }` })); es.add(dome);
  const pm = new THREE.PMREMGenerator(renderer), t = pm.fromScene(es, .006).texture; pm.dispose(); return t;
}
// ---- 接地影（計算で作る絵） ----
function shadowTex() {
  const W = 384, H = 192, d = new Uint8Array(W * H * 4), sx = 7.2, sz = 3.6; const box = (x, z, a, b, r) => { const p = Math.max(Math.abs(x) - a + r, 0), q = Math.max(Math.abs(z) - b + r, 0); return Math.hypot(p, q) - r + Math.min(Math.max(Math.abs(x) - a + r, Math.abs(z) - b + r), 0); };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = ((i + .5) / W - .5) * sx, z = ((j + .5) / H - .5) * sz; let v = .62 * (1 - smooth(-.42, .52, box(x, z, 2.6, .92, .35))) + .2 * (1 - smooth(-.2, .16, box(x, z, 2.5, .84, .3)));
    for (const wx of [1.565, -1.565]) for (const wz of [.785, -.785]) v = Math.max(v, .94 * (1 - smooth(-.02, .13, box(x - wx, z - wz, .13, .115, .05)))); const k = (j * W + i) * 4; d[k + 3] = clamp(v) * 255; }
  const t = new THREE.DataTexture(d, W, H); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
// ---- ライトの光だまりとにじみ ----
function glowTex(f, W = 128, H = 128) { const d = new Uint8Array(W * H * 4); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const v = clamp(f((i + .5) / W * 2 - 1, (j + .5) / H * 2 - 1)), k = (j * W + i) * 4; d[k] = d[k + 1] = d[k + 2] = 255; d[k + 3] = v * 255; } const t = new THREE.DataTexture(d, W, H); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }
function plateTex(text) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.userData.draw = () => { drawPlate(c, text); t.needsUpdate = true; }; drawPlate(c, text); return t;
}
function drawPlate(c, text) {
  const g = c.getContext('2d'); g.fillStyle = '#f4f5f1'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#17503a'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '700 50px "Zen Kaku Gothic New", sans-serif'; g.fillText('トライトン', 256, 58); g.font = '700 118px "Zen Kaku Gothic New", sans-serif'; g.fillText(text, 256, 158);
  for (const x of [93, 419]) for (const [r, c] of [[11, '#8d9296'], [8.5, '#d3d6d8'], [3.5, '#7b8084']]) { g.fillStyle = c; g.beginPath(); g.arc(x, 32, r, 0, 7); g.fill(); } // 取り付けねじ
}

const EL = [-12, 85], ZL = [Math.log(.6), Math.log(3.6)], FOLLOW = .026, GLIDE = 3; // 傾きと拡大の限界・指を追う速さ(秒)・離した後の止まりやすさ
const soft = (v, a, b, k) => v > b ? b + k * (1 - Math.exp((b - v) / k)) : v < a ? a - k * (1 - Math.exp((v - a) / k)) : v; // 限界の先は、だんだん重くなる
const ROT = az => -az; // 部屋の+xをカメラの方向へ向ける
export class Stage {
  constructor(canvas, { coarse = false, still = false } = {}) {
    this.cv = canvas; this.still = still; this.tick = this.tick.bind(this); this.running = false; const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false }); r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false; this.dpr = Math.min(coarse ? 1.75 : 2, Math.max(window.devicePixelRatio || 1, coarse ? 1 : 2)); this.slow = 0; r.autoClear = false;
    this.envs = new Map(); this.envNight = makeEnv(r, true); this.shTex = shadowTex(); this.spotTex = glowTex((x, y) => Math.pow(clamp(1 - Math.hypot(x, y)), 2.6)); this.poolTex = glowTex((x, y) => { const u = (x + 1) / 2, w = .22 + u * .75; return Math.pow(clamp(1 - Math.abs(y) / w), 1.4) * smooth(0, .12, u) * Math.pow(1 - u, .9); });
    this.cam = new THREE.PerspectiveCamera(26, 1, .1, 90); this.o = { az: 36, el: 7, d: 10, tx: 0, ty: .86, tz: 0, zoom: 1, px: 0, py: 0 }; this.spin = this.spinE = 0; this.tau = FOLLOW; this.aim = null; this.view = 'front34'; this.pad = { t: 70, b: 70, l: 10, r: 10 };
    this.plates = { before: plateTex('改良前'), after: plateTex('改良後') }; this.overlay = new THREE.Group(); this.load = new THREE.Group(); this.labels = [];
    this.side = [0, 1].map(() => { const sc = new THREE.Scene(); const T = new Truck(this.plates); sc.add(T.root); const sun = new THREE.DirectionalLight('#fff6ea', 1.5); sun.position.set(2.6, 7, 3.4); sun.castShadow = true; sun.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048); Object.assign(sun.shadow.camera, { left: -3.3, right: 3.3, top: 2.7, bottom: -2.7, near: 2, far: 13 }); sun.shadow.bias = -.0005; sun.shadow.normalBias = .018; sun.shadow.radius = 3; sc.add(sun); const fill = new THREE.HemisphereLight('#ffffff', '#c9c4be', .75); sc.add(fill); // 横や下側がつぶれないための、やわらかい補助光
      T.root.traverse(m => { if (m.isMesh) m.receiveShadow = !m.userData.noShadow; });
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 3.6), new THREE.MeshBasicMaterial({ map: this.shTex, color: '#000000', transparent: true, opacity: .62, depthWrite: false, toneMapped: false })); fl.rotation.x = -Math.PI / 2; fl.position.y = .004; fl.renderOrder = -1; sc.add(fl);
      const extra = new THREE.Group(); sc.add(extra);
      const add = (map, color, w, h, o) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); m.userData.o = o; m.renderOrder = 4; return m; }, glow = [];
      const pool = add(this.poolTex, '#ffe9c4', 9, 6.4, .5); pool.rotation.x = -Math.PI / 2; pool.position.set(6.4, .012, 0); pool.renderOrder = 0; glow.push(pool); sc.add(pool); const back = add(this.spotTex, '#ff2a1c', 3.4, 3, .34); back.rotation.x = -Math.PI / 2; back.position.set(-3.5, .012, 0); back.renderOrder = 0; glow.push(back); sc.add(back);
      const lamp = (x, y, z, size, color, o, n) => { const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.spotTex, color, transparent: true, opacity: 0, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); g.scale.setScalar(size); g.position.set(x, y, z); g.renderOrder = 5; g.userData = { o, n: n * RAD }; glow.push(g); T.car.add(g); }; // n: 灯火が向いている方位
      for (const k of [1, -1]) { lamp(2.225, .985, .69 * k, .8, '#fff3dc', .75, 30 * k); lamp(-2.69, 1.0, .77 * k, .6, '#ff2a1c', .42, 152 * k); }
      return { sc, T, sun, fill, fl, extra, glow, bg: new THREE.Color('#ddd'), bounce: new THREE.Color('#ddd') }; });
    this.split = 0; this.dirty = 2; this.anim = []; this.onframe = []; this.night = 0; this.lightsOn = false; this.gate = 0;
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas.parentElement); this.controls(); this.resize(); this.invalidate();
  }
  // ---- 描画 ----
  invalidate(sh = false) { if (sh) this.r.shadowMap.needsUpdate = true; this.dirty = Math.max(this.dirty, 1); if (!this.running) { this.running = true; this.last = 0; requestAnimationFrame(this.tick); } }
  tick(t) {
    const gap = this.last ? t - this.last : 0, dt = gap ? Math.min(.25, gap / 1000) : .016; this.last = t; let more = false;
    if (gap > 42) { this.slow += gap > 110 ? 2.5 : 1; if (this.slow > 6 && this.dpr > .8) { this.slow = 0; this.dpr = Math.max(.8, this.dpr - (gap > 110 ? .7 : .35)); this.sharp(); this.dirty = 1; } } else if (gap && this.slow > 0) this.slow -= .5; // 重い端末では少し粗くする
    for (const a of [...this.anim]) { a.t += dt / a.dur; const k = clamp(a.t); a.f(a.ease ? a.ease(k) : k * k * (3 - 2 * k), k); if (a.t >= 1) { this.anim.splice(this.anim.indexOf(a), 1); a.done?.(); } else more = true; this.dirty = 1; }
    const az0 = this.azp ?? this.o.az; if (this.follow(dt)) more = true; this.speed = dt ? (this.o.az - az0) / dt : 0; this.azp = this.o.az;
    if (this.dirty) { this.dirty = 0; this.draw(); }
    if (more || this.dirty) requestAnimationFrame(this.tick); else this.running = false;
  }
  animate(dur, f, { ease, key, done } = {}) { if (key) this.anim = this.anim.filter(a => a.key !== key); if (this.still) { f(1); done?.(); this.invalidate(); return; } this.anim.push({ t: 0, dur, f, ease, key, done }); this.invalidate(); }
  resize() { const p = this.cv.parentElement, w = p.clientWidth, h = p.clientHeight; if (w < 20 || h < 20) return; /* 隠れている間 */ if (w === this.w && h === this.h) return; this.w = w; this.h = h; this.sharp(); this.fit(); this.invalidate(); }
  sharp() { this.r.setPixelRatio(Math.min(this.dpr, Math.max(.8, Math.sqrt(5.2e6 / (this.w * this.h))))); this.r.setSize(this.w, this.h, false); } // 大画面では画素数に上限
  draw() {
    const { r, w, h, cam, o } = this; const el = o.el * RAD, az = o.az * RAD, d = o.d / o.zoom;
    cam.position.set(o.tx + d * Math.cos(el) * Math.cos(az), o.ty + d * Math.sin(el), o.tz + d * Math.cos(el) * Math.sin(az)); cam.up.set(0, 1, 0); cam.lookAt(o.tx, o.ty, o.tz); cam.aspect = w / h; const P = this.pad, X = (P.r - P.l) / 2 - o.px, Y = (P.b - P.t) / 2 - o.py, pr = r.getPixelRatio(); cam.updateMatrixWorld();
    const x = Math.round(this.split * w * pr) / pr, needSh = r.shadowMap.needsUpdate; r.setScissorTest(true);
    const pass = (s, a, b) => { if (b - a < 1) return; for (const g of s.glow) if (g.userData.n !== undefined && g.visible) g.material.opacity = g.userData.o * g.userData.k * smooth(-.08, .5, Math.cos(el) * Math.cos(az - g.userData.n)); // にじみは、灯火がこちらを向いているときだけ
      cam.setViewOffset(w, h, X + a, Y, b - a, h); r.setViewport(a, 0, b - a, h); r.setScissor(a, 0, b - a, h); /* 自分の側に写る部品だけを描く */ r.setClearColor(s.bg, 1); r.clear(); bounce.value.copy(s.bounce); s.sc.environmentRotation.y = ROT(az); s.extra.add(this.overlay); s.T.car.add(this.load); if (needSh) r.shadowMap.needsUpdate = true; r.render(s.sc, cam); };
    pass(this.side[0], 0, x); pass(this.side[1], x, w); r.setScissorTest(false); cam.setViewOffset(w, h, X, Y, w, h); for (const f of this.onframe) f(this);
  }
  // 3D→画面の位置
  project(p) { const v = new THREE.Vector3(...p).project(this.cam); return { x: (v.x * .5 + .5) * this.w, y: (-v.y * .5 + .5) * this.h, z: v.z }; }
  // ---- 画面に収まる距離 ----
  look(v) { const V = VIEWS[v] || VIEWS.front34; return V.tall && this.h > this.w * 1.15 ? { ...V, ...V.tall } : V; } // 縦長の画面では、車が大きく写る角度にする
  setPad(p, now = false) { // ボタンや引き出しで隠れる幅。変わったら、車の位置をなめらかに移す
    const k = JSON.stringify(p), a = this.pad, first = !this.padKey; if (k === this.padKey && !now) { this.refit(); return; } this.padKey = k;
    if (now || first || this.still) { this.anim = this.anim.filter(q => q.key !== 'pad'); this.pad = p; this.fit(); this.invalidate(); return; }
    this.animate(.3, t => { this.pad = { far: p.far, t: lerp(a.t, p.t, t), b: lerp(a.b, p.b, t), l: lerp(a.l, p.l, t), r: lerp(a.r, p.r, t) }; this.fit(); }, { key: 'pad' });
  }
  refit() { const o = this.o, a = { ...o }, cam = this.anim.some(q => q.key === 'cam'); this.fit(); if (!cam && !this.still && Math.abs(o.d - a.d) + Math.abs(o.tx - a.tx) + Math.abs(o.ty - a.ty) > .002) { Object.assign(o, a); this.ease(.35); } this.invalidate(); } // 車高や荷物で大きさが変わったときも、急に動かさない
  fit(v = this.view, az = null, el = null) {
    const V = this.look(v), rise = Math.max(...this.side.map(s => Math.max(0, ...(s.T.rise || [0])))), t = V.t || [-.12 - (this.tail ? (this.tail - 2.76) / 2 : 0), .84 + rise / 2 + (this.extraTop || 0) * .4, 0], A = (az ?? (v === this.view ? this.az0 : null) ?? V.az) * RAD, E = (el ?? V.el) * RAD;
    const dist = (A, E, tall) => { // tall: 高さの制限を見ない
    const f = new THREE.Vector3(-Math.cos(E) * Math.cos(A), -Math.sin(E), -Math.cos(E) * Math.sin(A)), rt = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0)).normalize(), up = new THREE.Vector3().crossVectors(rt, f); const th = Math.tan(this.cam.fov * RAD / 2), P = this.pad, hw = Math.max(.3, 1 - (P.l + P.r) / this.w) * th * this.w / this.h, hh = tall ? 1e9 : Math.max(.3, 1 - (P.t + P.b) / this.h) * th;
    let D = 1; const q = new THREE.Vector3(), test = (X, Y, Z) => { q.set(X - t[0], Y - t[1], Z - t[2]); const dz = q.dot(f); D = Math.max(D, Math.abs(q.dot(rt)) / hw - dz, Math.abs(q.dot(up)) / hh - dz); };
    const g = V.box ? V.box : this.garageBox; if (g) { for (const X of [g[0], g[1]]) for (const Y of [g[2], g[3]]) for (const Z of [-g[4], g[4]]) test(X, Y, Z); }
    if (!V.box) for (const [X, Y, Z] of HULL) for (const s of [1, -1]) test(X, Y + (Y > .25 ? rise : 0) + (Y > 1.7 ? this.extraTop || 0 : 0), Z * s);
    if (this.tail && !V.box) for (const s of [1, -1]) { test(-this.tail, .8, .72 * s); if (this.tail > 3.3) test(-this.tail, 1.7, .4 * s); }
    return D * 1.03; };
    const near = dist(A, E), far = this.pad.far, all = !V.box && !this.garageBox; // far: スマホの初期サイズ。車全体を見る向きでは、どれも同じ距離にそろえる
    this.goal = { d: far && all ? Math.max(near, dist(24 * RAD, 12 * RAD, true) / far) : near, t }; if (az === null && this.anim.every(a => a.key !== 'cam')) { this.o.d = this.goal.d; [this.o.tx, this.o.ty, this.o.tz] = t; } return this.goal;
  }
  goto(v, { dur = .9, flip = false } = {}) { // flip: 後ろからの向きを左右逆にする
    const V = this.look(v), to = flip && Math.abs(V.az) > 90 ? -V.az : V.az; this.view = v; this.az0 = to; const v0 = this.running && !this.still ? clamp(this.speed || 0, -300, 300) * dur : 0; this.spin = this.spinE = 0; this.aim = null; this.fit(v, to, V.el); const o = this.o, a = { ...o, d: o.d / o.zoom }; o.zoom = 1; let az = to; while (az - a.az > 180) az -= 360; while (az - a.az < -180) az += 360;
    this.animate(dur, (k, u = 1) => { const g = this.goal; o.az = lerp(a.az, az, k) + v0 * u * (1 - u) * (1 - u); o.px = lerp(a.px, 0, k); o.py = lerp(a.py, 0, k); // 回っている途中なら、その勢いからつなぐ。 行き先は、途中で車庫や部品が変わっても最新のものを使う
      o.el = lerp(a.el, V.el, k); o.d = lerp(a.d, g.d, k); o.tx = lerp(a.tx, g.t[0], k); o.ty = lerp(a.ty, g.t[1], k); o.tz = lerp(a.tz, g.t[2], k); }, { key: 'cam' }); this.onview?.(v);
  }
  // ---- 指・マウス・キーボードで回す ----
  // 指は「目標(aim)」だけを動かし、車(o)は毎コマその目標をなめらかに追う。離した後は、直前の速さのまま目標が流れて止まる
  halt() { this.spin = this.spinE = 0; const o = this.o; this.aim = { az: o.az, el: o.el, lz: Math.log(o.zoom), px: o.px, py: o.py }; if (this.anim.some(a => a.key === 'cam')) this.ease(.4); }
  ease(dur) { const o = this.o, a = { ...o }; this.animate(dur, k => { const g = this.goal; o.d = lerp(a.d, g.d, k); o.tx = lerp(a.tx, g.t[0], k); o.ty = lerp(a.ty, g.t[1], k); o.tz = lerp(a.tz, g.t[2], k); }, { key: 'cam' }); } // 距離と見る点だけを合わせる
  follow(dt) { // 戻り値: まだ動いているか
    const a = this.aim, o = this.o; if (!a) return false; let go = false;
    if (!this.drag && (this.spin || this.spinE)) { const f = Math.exp(-dt * GLIDE), m = (1 - f) / GLIDE; a.az += this.spin * m; a.el = clamp(a.el + this.spinE * m, EL[0], EL[1]); this.spin *= f; this.spinE *= f; if (Math.hypot(this.spin, this.spinE) < 1) this.spin = this.spinE = 0; else go = true; }
    const k = this.still ? 1 : 1 - Math.exp(-dt / this.tau), z = Math.log(o.zoom), dz = a.lz - z, d = [a.az - o.az, a.el - o.el, a.px - o.px, a.py - o.py];
    if (!go && Math.abs(d[0]) + Math.abs(d[1]) < .03 && Math.abs(dz) < .0006 && Math.abs(d[2]) + Math.abs(d[3]) < .2) { o.az = a.az; o.el = a.el; o.zoom = Math.exp(a.lz); o.px = a.px; o.py = a.py; if (!this.drag) this.aim = null; this.dirty = 1; return false; }
    o.az += d[0] * k; o.el += d[1] * k; o.px += d[2] * k; o.py += d[3] * k; o.zoom = Math.exp(z + dz * k); this.dirty = 1; return true;
  }
  grip(f, x, y, lx = 0, ly = 0) { // f倍する。画面の(x, y)にある所は、そこから動かさない
    const a = this.aim, P = this.pad, lz = soft(a.lz + Math.log(f), ZL[0], ZL[1], .16), S = this.o.d * .15, D = l => this.o.d / Math.exp(l) - S, r = D(a.lz) / D(lz), /* S: つまむのは車の中心でなく、手前の面 */ cx = this.w / 2 - (P.r - P.l) / 2 + a.px, cy = this.h / 2 - (P.b - P.t) / 2 + a.py; a.px += (x - cx) * (1 - r) + lx; a.py += (y - cy) * (1 - r) + ly; a.lz = lz; this.hold();
  }
  hold() { const a = this.aim, q = Math.max(0, Math.exp(a.lz) - 1), X = q * this.w * .42, Y = q * this.h * .24; a.px = clamp(a.px, -X, X); a.py = clamp(a.py, -Y, Y); } // 元の大きさでは必ず中央
  free(on) { this.cv.style.touchAction = on ? 'none' : 'pan-y'; } // on: どの向きになぞっても車だけが動く / off: 縦はページが動く
  controls() {
    const c = this.cv, pts = new Map(); let box = null, pinch = null, trail = [], far = 0, sx = 0, sy = 0, rawE = 0; this.free(false);
    const mid = () => { const [a, b] = [...pts.values()]; return [Math.hypot(a[0] - b[0], a[1] - b[1]), (a[0] + b[0]) / 2 - box.left, (a[1] + b[1]) / 2 - box.top]; };
    c.addEventListener('pointerdown', e => { if (e.button > 0 || pts.size > 1) return; pts.set(e.pointerId, [e.clientX, e.clientY]); try { c.setPointerCapture(e.pointerId); } catch {} box = c.getBoundingClientRect(); this.drag = true; this.tau = FOLLOW; this.halt(); rawE = this.o.el; if (pts.size === 1) { far = sx = sy = 0; } pinch = pts.size === 2 ? mid() : null; trail = [[e.timeStamp, this.aim.az, rawE]]; c.classList.add('grab'); });
    c.addEventListener('pointermove', e => { const p = pts.get(e.pointerId); if (!p || !this.aim) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; if (!dx && !dy) return; p[0] = e.clientX; p[1] = e.clientY; const a = this.aim;
      if (pts.size === 2) { const m = mid(); if (pinch && pinch[0] > 8 && m[0] > 8) this.grip(m[0] / pinch[0], m[1], m[2], m[1] - pinch[1], m[2] - pinch[2]); pinch = m; trail = []; }
      else { const s = 210 / Math.max(320, this.w) / Math.pow(Math.max(1, this.o.zoom), .7); sx = sx * .85 + Math.abs(dx); sy = sy * .85 + Math.abs(dy); // 拡大中は、そのぶんゆっくり回す
        a.az += dx * s; /* 車の手前側が指についてくる向き */ rawE += dy * .28 * Math.min(1, s / .5) * smooth(.12, .5, sy / (sx + .01)); a.el = soft(rawE, EL[0], EL[1], 3); // 横に回すときの、わずかな縦ぶれは無視する
        trail.push([e.timeStamp, a.az, rawE]); while (trail.length > 2 && e.timeStamp - trail[0][0] > 80) trail.shift(); }
      if (far <= 3 && (far += Math.hypot(dx, dy)) > 3) this.onview?.(null); this.invalidate(); });
    const up = e => { if (!pts.delete(e.pointerId)) return; pinch = null; const a = this.aim; if (pts.size) { trail = []; rawE = a ? a.el : this.o.el; return; } this.drag = false; c.classList.remove('grab'); if (!a) return;
      const q = trail[trail.length - 1], f = trail[0]; if (!this.still && trail.length > 1 && e.timeStamp - q[0] < 70) { const t = Math.max(.016, (q[0] - f[0]) / 1000), v = clamp((q[1] - f[1]) / t, -420, 420), u = clamp((q[2] - f[2]) / t, -160, 160); if (Math.abs(v) > 10) this.spin = v; if (Math.abs(u) > 14) this.spinE = u; } // 止めてから離したら回さない
      const el = clamp(a.el, EL[0], EL[1]), lz = clamp(a.lz, ZL[0], ZL[1]); if (el !== a.el || lz !== a.lz) { a.el = el; a.lz = lz; this.spinE = 0; this.tau = .09; this.hold(); } trail = []; this.invalidate(); };
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) c.addEventListener(n, up);
    c.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey && !this.wheelZoom) return; e.preventDefault(); const b = c.getBoundingClientRect(); this.push(() => { this.grip(Math.exp(-clamp(e.deltaY * (e.deltaMode ? 18 : 1), -120, 120) * (e.ctrlKey ? .006 : .0016)), e.clientX - b.left, e.clientY - b.top); this.aim.lz = clamp(this.aim.lz, ZL[0], ZL[1]); }); }, { passive: false });
    c.addEventListener('keydown', e => { const k = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[e.key]; if (k) { e.preventDefault(); this.push(a => { a.az += k[0]; a.el = clamp(a.el + k[1], EL[0], EL[1]); }); this.onview?.(null); } else if (e.key === '+' || e.key === '=') this.zoom(1.15); else if (e.key === '-') this.zoom(1 / 1.15); });
  }
  push(f) { if (!this.aim || this.spin || this.spinE) this.halt(); this.tau = .065; f(this.aim); if (this.still) this.follow(0); this.invalidate(); } // ボタンやキー。続けて押すと目標に足していく
  zoom(f) { this.push(a => { const lz = clamp(a.lz + Math.log(f), ZL[0], ZL[1]), r = Math.exp(lz - a.lz); a.px *= r; a.py *= r; a.lz = lz; this.hold(); }); }
  // ---- 状態 ----
  warm(ids) { // 手が止まっている間に、まだ使っていない部品とその描き方を用意しておく（初めて付けたときに引っかからないように）
    const jobs = ids.flatMap(id => this.side.map(s => () => s.T.ready(id))); let calm = 0;
    const step = () => { if (this.running || this.drag || document.hidden) calm = 0; else if (++calm > 2) { jobs.shift()?.(); if (!jobs.length) { for (const s of this.side) this.r.compileAsync?.(s.sc, this.cam).catch(() => {}); return; } } setTimeout(step, 90); }; step();
  }
  setTruck(i, cfg) { const s = this.side[i]; s.T.apply(cfg); s.T.root.traverse(m => { if (m.isMesh) m.receiveShadow = !m.userData.noShadow; }); this.side[i].tk = cfg.color.tk ?? .35; this.paintBg(i, cfg.color.bg); this.invalidate(true); }
  envDay(hex, tk) { // 背景色ごとの写りこみ。使っていない古いものは捨てる
    let e = this.envs.get(hex); if (!e) { e = makeEnv(this.r, false, hex, tk); this.envs.set(hex, e); if (this.envs.size > 4) for (const [k, t] of this.envs) if (k !== hex && this.side.every(s => s.day !== k)) { t.dispose(); this.envs.delete(k); break; } } return e;
  }
  paintBg(i, hex) { const s = this.side[i]; if (s.day !== hex || !s.sc.environment) { s.day = hex; s.sc.environment = this.night > .5 ? this.envNight : this.envDay(hex, s.tk); } s.bg.set(hex); if (this.night) s.bg.lerp(new THREE.Color('#0d0e10'), this.night * .9); s.bounce.copy(s.bg).multiplyScalar(1 - this.night * .5); }
  setNight(on) { const a = this.night, b = on ? 1 : 0; this.animate(.5, k => { this.night = lerp(a, b, k); this.side.forEach((s, i) => { this.paintBg(i, s.day || '#ddd'); this.glows(s); s.sun.intensity = lerp(1.5, .05, this.night); s.fill.intensity = lerp(.75, .05, this.night); s.sc.environment = this.night > .5 ? this.envNight : this.envDay(s.day, s.tk); s.sc.environmentIntensity = this.night > .5 ? 1.2 : lerp(1, .4, this.night * 2); }); }, { key: 'night' }); }
  setLights(on) { this.lightsOn = on; for (const s of this.side) { s.T.lights(on); this.glows(s); } this.invalidate(); }
  glows(s) { const k = this.lightsOn ? lerp(.22, 1, this.night) : 0; for (const g of s.glow) { g.userData.k = k; g.material.opacity = g.userData.o * k; g.visible = k > .01; } }
  setGate(on) { const a = this.gate, b = on ? 1 : 0; this.animate(.8, k => { this.gate = lerp(a, b, k); for (const s of this.side) s.T.openGate(this.gate); }, { key: 'gate', done: () => this.invalidate(true) }); }
  setXray(on) { for (const s of this.side) s.T.xray(on); this.invalidate(true); }
  setSplit(v) { this.split = clamp(v); this.invalidate(); }
  wipe(to, dur = .75) { const a = this.split; if (Math.abs(a - to) < .001) { this.setSplit(to); return; } this.animate(dur, k => { this.split = lerp(a, to, k); }, { key: 'wipe' }); }
  redrawPlates() { for (const k in this.plates) this.plates[k].userData.draw(); this.invalidate(); }
  setOverlay(g) { this.overlay.clear(); this.garageBox = null; if (g) { this.overlay.add(g); this.garageBox = g.userData.box || null; } this.invalidate(true); }
  setLoad(g) { this.load.clear(); if (g) this.load.add(g); this.invalidate(true); }
}
