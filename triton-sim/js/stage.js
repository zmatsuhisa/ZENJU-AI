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

const ROT = az => -az; // 部屋の+xをカメラの方向へ向ける
export class Stage {
  constructor(canvas, { coarse = false, still = false } = {}) {
    this.cv = canvas; this.still = still; this.tick = this.tick.bind(this); this.running = false; const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false }); r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false; this.dpr = Math.min(coarse ? 1.75 : 2, Math.max(window.devicePixelRatio || 1, coarse ? 1 : 2)); this.slow = 0; r.autoClear = false;
    this.envs = new Map(); this.envNight = makeEnv(r, true); this.shTex = shadowTex(); this.spotTex = glowTex((x, y) => Math.pow(clamp(1 - Math.hypot(x, y)), 2.6)); this.poolTex = glowTex((x, y) => { const u = (x + 1) / 2, w = .22 + u * .75; return Math.pow(clamp(1 - Math.abs(y) / w), 1.4) * smooth(0, .12, u) * Math.pow(1 - u, .9); });
    this.cam = new THREE.PerspectiveCamera(26, 1, .1, 90); this.o = { az: 36, el: 7, d: 10, tx: 0, ty: .86, tz: 0, zoom: 1 }; this.view = 'front34'; this.pad = { t: 70, b: 70, l: 10, r: 10 };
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
    for (const a of [...this.anim]) { a.t += dt / a.dur; const k = clamp(a.t); a.f(a.ease ? a.ease(k) : k * k * (3 - 2 * k)); if (a.t >= 1) { this.anim.splice(this.anim.indexOf(a), 1); a.done?.(); } else more = true; this.dirty = 1; }
    if (this.spin && !this.drag) { this.o.az += this.spin * dt; this.spin *= Math.exp(-dt * 4.2); if (Math.abs(this.spin) < .6) this.spin = 0; else more = true; this.dirty = 1; }
    if (this.dirty) { this.dirty = 0; this.draw(); }
    if (more || this.dirty) requestAnimationFrame(this.tick); else this.running = false;
  }
  animate(dur, f, { ease, key, done } = {}) { if (key) this.anim = this.anim.filter(a => a.key !== key); if (this.still) { f(1); done?.(); this.invalidate(); return; } this.anim.push({ t: 0, dur, f, ease, key, done }); this.invalidate(); }
  resize() { const p = this.cv.parentElement, w = Math.max(50, p.clientWidth), h = Math.max(50, p.clientHeight); if (w === this.w && h === this.h) return; this.w = w; this.h = h; this.sharp(); this.fit(); this.invalidate(); }
  sharp() { this.r.setPixelRatio(Math.min(this.dpr, Math.max(.8, Math.sqrt(5.2e6 / (this.w * this.h))))); this.r.setSize(this.w, this.h, false); } // 大画面では画素数に上限
  draw() {
    const { r, w, h, cam, o } = this; const el = o.el * RAD, az = o.az * RAD, d = o.d / o.zoom;
    cam.position.set(o.tx + d * Math.cos(el) * Math.cos(az), o.ty + d * Math.sin(el), o.tz + d * Math.cos(el) * Math.sin(az)); cam.up.set(0, 1, 0); cam.lookAt(o.tx, o.ty, o.tz); cam.aspect = w / h; const P = this.pad; cam.setViewOffset(w, h, (P.r - P.l) / 2, (P.b - P.t) / 2, w, h); cam.updateMatrixWorld();
    const x = Math.round(this.split * w), needSh = r.shadowMap.needsUpdate; r.setViewport(0, 0, w, h); r.setScissorTest(true);
    const pass = (s, a, b) => { if (b - a < 1) return; for (const g of s.glow) if (g.userData.n !== undefined && g.visible) g.material.opacity = g.userData.o * g.userData.k * smooth(-.08, .5, Math.cos(el) * Math.cos(az - g.userData.n)); // にじみは、灯火がこちらを向いているときだけ
      r.setScissor(a, 0, b - a, h); r.setClearColor(s.bg, 1); r.clear(); bounce.value.copy(s.bounce); s.sc.environmentRotation.y = ROT(az); s.extra.add(this.overlay); s.T.car.add(this.load); if (needSh) r.shadowMap.needsUpdate = true; r.render(s.sc, cam); };
    pass(this.side[0], 0, x); pass(this.side[1], x, w); r.setScissorTest(false); for (const f of this.onframe) f(this);
  }
  // 3D→画面の位置
  project(p) { const v = new THREE.Vector3(...p).project(this.cam); return { x: (v.x * .5 + .5) * this.w, y: (-v.y * .5 + .5) * this.h, z: v.z }; }
  // ---- 画面に収まる距離 ----
  look(v) { const V = VIEWS[v] || VIEWS.front34; return V.tall && this.h > this.w * 1.15 ? { ...V, ...V.tall } : V; } // 縦長の画面では、車が大きく写る角度にする
  setPad(p, now = false) { // ボタンや引き出しで隠れる幅。変わったら、車の位置をなめらかに移す
    const k = JSON.stringify(p), a = this.pad, first = !this.padKey; if (k === this.padKey && !now) { this.fit(); this.invalidate(); return; } this.padKey = k;
    if (now || first || this.still) { this.anim = this.anim.filter(q => q.key !== 'pad'); this.pad = p; this.fit(); this.invalidate(); return; }
    this.animate(.3, t => { this.pad = { far: p.far, t: lerp(a.t, p.t, t), b: lerp(a.b, p.b, t), l: lerp(a.l, p.l, t), r: lerp(a.r, p.r, t) }; this.fit(); }, { key: 'pad' });
  }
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
    const V = this.look(v), to = flip && Math.abs(V.az) > 90 ? -V.az : V.az; this.view = v; this.az0 = to; this.spin = 0; this.fit(v, to, V.el); const o = this.o, a = { ...o, d: o.d / o.zoom }; o.zoom = 1; let az = to; while (az - a.az > 180) az -= 360; while (az - a.az < -180) az += 360;
    this.animate(dur, k => { const g = this.goal; o.az = lerp(a.az, az, k); // 行き先は、途中で車庫や部品が変わっても最新のものを使う
      o.el = lerp(a.el, V.el, k); o.d = lerp(a.d, g.d, k); o.tx = lerp(a.tx, g.t[0], k); o.ty = lerp(a.ty, g.t[1], k); o.tz = lerp(a.tz, g.t[2], k); }, { key: 'cam' }); this.onview?.(v);
  }
  // ---- 指・マウス・キーボードで回す ----
  controls() {
    const c = this.cv, pts = new Map(), halt = () => { this.spin = 0; if (this.anim.some(a => a.key === 'cam')) { const o = this.o, a = { ...o }; this.animate(.4, k => { const g = this.goal; o.d = lerp(a.d, g.d, k); o.tx = lerp(a.tx, g.t[0], k); o.ty = lerp(a.ty, g.t[1], k); o.tz = lerp(a.tz, g.t[2], k); }, { key: 'cam' }); } }; let pinch = 0, moved = 0; c.style.touchAction = 'pan-y'; // halt: 惰性の回転と向きの移動を止める。距離だけは最後まで合わせる
    c.addEventListener('pointerdown', e => { pts.set(e.pointerId, [e.clientX, e.clientY]); try { c.setPointerCapture(e.pointerId); } catch {} this.drag = true; pinch = 0; halt(); });
    c.addEventListener('pointermove', e => { const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; pts.set(e.pointerId, [e.clientX, e.clientY]); const o = this.o;
      if (pts.size === 2) { const [a, b] = [...pts.values()], D = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) o.zoom = clamp(o.zoom * D / pinch, .6, 3.6); pinch = D; }
      else { const s = 210 / Math.max(320, this.w); o.az += dx * s; o.el = clamp(o.el + dy * .28, -12, 85); this.spin = dx * s * 34; /* 車の手前側が指についてくる向き */ moved = e.timeStamp; this.onview?.(null); } this.invalidate(); });
    const up = e => { pts.delete(e.pointerId); pinch = 0; if (!pts.size) { this.drag = false; if (this.still || Math.abs(this.spin) < 12 || e.timeStamp - moved > 90) this.spin = 0; // 止めてから離したら回さない
      this.spin = clamp(this.spin || 0, -220, 220); this.invalidate(); } }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey && !this.wheelZoom) return; e.preventDefault(); this.o.zoom = clamp(this.o.zoom * Math.exp(-e.deltaY * .0016), .6, 3.6); this.invalidate(); }, { passive: false });
    c.addEventListener('keydown', e => { const k = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[e.key]; if (k) { e.preventDefault(); halt(); this.o.az += k[0]; this.o.el = clamp(this.o.el + k[1], -12, 85); this.onview?.(null); this.invalidate(); } else if (e.key === '+' || e.key === '=') this.zoom(1.15); else if (e.key === '-') this.zoom(1 / 1.15); });
  }
  zoom(f) { const o = this.o, a = o.zoom, b = this.zt = clamp((this.anim.some(q => q.key === 'zoom') ? this.zt : a) * f, .6, 3.6); this.animate(.25, k => { o.zoom = lerp(a, b, k); }, { key: 'zoom' }); }
  // ---- 状態 ----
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
