// できあがりの絵を、拡大・移動しながら見る。指1本＝移動（全体表示のときはページを送る）、指2本＝拡大、さわる＝選ぶ、選んだものは引いて動かす

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** 半分の大きさの絵。大きな絵をそのまま縮めて見せると、ブラウザは画素を飛ばして読むので、細い線や字が欠ける。そこで半分ずつ縮めた絵を用意する */
function half(a) { const b = document.createElement('canvas'); b.width = Math.ceil(a.width / 2); b.height = Math.ceil(a.height / 2); const x = b.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(a, 0, 0, a.width / 2, a.height / 2); return b; }
/** 小さな見本の絵を、見せる幅 w（px）に合わせて縮める */
export function shrink(c, w) { while (c.width / 2 >= w * (devicePixelRatio || 1)) { const b = half(c); c.width = c.height = 0; c = b; } return c; }

export class Viewer {
  /** on: { tap(x,y,tol), grab(x,y,tol)→選んだものの上か, drag(dx,dy), drop(dx,dy), view() } 位置はどれも紙の mm */
  constructor(stage, on) {
    this.el = stage; this.on = on; this.z = 1; this.x = 0; this.y = 0; this.k = 1; this.w = 1; this.h = 1; this.canvas = null; this.top = null; this.pt = new Map(); this.fitZ = 1; this.mark = null;
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); this.svg.setAttribute('class', 'mark'); this.svg.setAttribute('aria-hidden', 'true');
    this.poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon'); this.svg.append(this.poly); stage.append(this.svg);
    stage.addEventListener('pointerdown', (e) => this.down(e)); stage.addEventListener('pointermove', (e) => this.move(e));
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(t, (e) => this.up(e, t));
    stage.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    stage.addEventListener('keydown', (e) => this.key(e));
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(stage);
  }

  /** 見せる画像（canvas）を差し替える。size は紙の大きさ mm、k は 1mm の画素数 */
  show(canvas, size, k, keep = true) {
    const same = keep && this.canvas && Math.abs(this.sw - size.w) < 1 && Math.abs(this.sh - size.h) < 1, at = same ? this.z * this.k : 0, wasFit = !this.canvas || this.isFit();
    if (this.canvas && this.canvas !== canvas) this.off(this.canvas);
    this.canvas = canvas; canvas.classList.add('sheet'); if (!canvas.isConnected) this.el.prepend(canvas); this.halves(canvas);
    this.w = canvas.width; this.h = canvas.height; this.sw = size.w; this.sh = size.h; this.k = k;
    this.measure(); if (same && !wasFit) { this.z = at / k; this.apply(); } else this.fit();
  }
  /** 上に重ねる絵（元の図面）。null で外す */
  cover(canvas) { if (this.top) { this.off(this.top); this.top.width = this.top.height = 0; } this.top = canvas; if (canvas) { canvas.classList.add('over'); this.el.append(canvas); this.halves(canvas); this.apply(); } }
  /** 絵の一部を描き直したあとに呼ぶ */
  redone() { this.halves(this.canvas); this.apply(); }
  halves(c) { this.off(c, true); c.small = []; for (let a = c; Math.min(a.width, a.height) > 300 && c.small.length < 4;) { const b = half(a); b.className = c.className; a.after(b); c.small.push(b); a = b; } }
  off(c, only) { for (const q of c.small || []) { q.remove(); q.width = q.height = 0; } c.small = []; if (!only) c.remove(); }
  measure() { const r = this.el.getBoundingClientRect(); this.vw = r.width; this.vh = r.height; this.fitZ = Math.min(this.vw / this.w, this.vh / this.h) || 1; }
  resize() { if (!this.canvas) return; const f = this.isFit(); this.measure(); if (f) this.fit(); else this.apply(); }
  isFit() { return this.z <= this.fitZ * 1.02; }
  fit() { this.measure(); this.z = this.fitZ; this.x = (this.vw - this.w * this.z) / 2; this.y = (this.vh - this.h * this.z) / 2; this.apply(); }
  zoom(f, cx = this.vw / 2, cy = this.vh / 2) { const z = clamp(this.z * f, this.fitZ, this.fitZ * 9), q = z / this.z; this.x = cx - (cx - this.x) * q; this.y = cy - (cy - this.y) * q; this.z = z; this.apply(); }
  /** 四角 r（紙の mm）が、まわりに少しゆとりをもって入る大きさで見せる */
  zoomTo(r, m = 0.76) { this.measure(); this.z = clamp(Math.min(this.vw * m / (r.x1 - r.x0), this.vh * m / (r.y1 - r.y0)) / this.k, this.fitZ, this.fitZ * 9); this.x = this.vw / 2 - (r.x0 + r.x1) / 2 * this.k * this.z; this.y = this.vh / 2 - (r.y0 + r.y1) / 2 * this.k * this.z; this.apply(); }

  apply() {
    const W = this.w * this.z, H = this.h * this.z, m = 40;
    this.x = W <= this.vw ? (this.vw - W) / 2 : clamp(this.x, this.vw - W - m, m); this.y = H <= this.vh ? (this.vh - H) / 2 : clamp(this.y, this.vh - H - m, m);
    const n = Math.max(0, Math.floor(-Math.log2(this.z * (devicePixelRatio || 1)) + 0.01)); // 画面の画素より細かい絵は、縮めておいたものに替える
    for (const c of [this.canvas, this.top]) if (c) [c, ...c.small].forEach((q, i, a) => { const on = i === Math.min(n, a.length - 1); q.style.display = on ? '' : 'none'; if (on) q.style.transform = `translate(${this.x}px,${this.y}px) scale(${this.z * 2 ** i})`; });
    this.el.classList.toggle('zoomed', !this.isFit()); this.drawMark(); this.on.view && this.on.view();
  }
  toMm(cx, cy) { const r = this.el.getBoundingClientRect(); return [(cx - r.left - this.x) / this.z / this.k, (cy - r.top - this.y) / this.z / this.k]; }
  toPx(mx, my) { return [mx * this.k * this.z + this.x, my * this.k * this.z + this.y]; }
  /** 画面の px が、紙の何 mm か */
  mmPer(px) { return px / this.z / this.k; }

  /** 選んだものの囲み。f={cx,cy,w,h,r}（紙の mm）、dx,dy は動かしている間のずれ */
  setMark(f, d = [0, 0]) { this.mark = f; this.md = d; this.el.classList.toggle('picked', !!(f && f.move)); this.drawMark(); }
  drawMark() {
    const f = this.mark; if (!f) { this.poly.setAttribute('points', ''); return; }
    const p = this.mmPer(7), a = (f.r || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const P = f.rings ? f.rings.map(([x, y]) => this.toPx(x, y)) : [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const x = u * (f.w / 2 + p), y = v * (f.h / 2 + p); return this.toPx(f.cx + x * c - y * s + this.md[0], f.cy + x * s + y * c + this.md[1]); });
    this.poly.setAttribute('points', P.map((q) => q.map((v) => v.toFixed(1)).join(',')).join(' '));
  }

  down(e) {
    if (e.button > 0 || !this.canvas) return;
    this.pt.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
    if (this.pt.size === 1) {
      const [x, y] = this.toMm(e.clientX, e.clientY); this.g = { mode: this.on.grab(x, y, this.mmPer(12)) ? 'drag' : 'pan', x, y, t: e.timeStamp, far: 0, ox: this.x, oy: this.y };
      if (this.g.mode === 'drag' || !this.isFit() || e.pointerType === 'mouse') { try { this.el.setPointerCapture(e.pointerId); } catch { /* 途中で指が離れた */ } }
    } else if (this.pt.size === 2) {
      if (this.g && this.g.mode === 'drag' && this.g.far > 6) return;
      const [a, b] = [...this.pt.values()], r = this.el.getBoundingClientRect(); this.g = { mode: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: this.z, mx: (a.x + b.x) / 2 - r.left, my: (a.y + b.y) / 2 - r.top, ox: this.x, oy: this.y, far: 99 };
    }
  }
  move(e) {
    const p = this.pt.get(e.pointerId); if (!p || !this.g) return; p.x = e.clientX; p.y = e.clientY; const g = this.g;
    if (g.mode === 'pinch') {
      const [a, b] = [...this.pt.values()]; if (!b) return; const r = this.el.getBoundingClientRect(), z = clamp(g.z * Math.hypot(a.x - b.x, a.y - b.y) / g.d, this.fitZ, this.fitZ * 9), q = z / g.z, mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
      this.z = z; this.x = mx - (g.mx - g.ox) * q; this.y = my - (g.my - g.oy) * q; this.apply(); return;
    }
    const dx = p.x - p.sx, dy = p.y - p.sy; g.far = Math.max(g.far, Math.hypot(dx, dy)); if (g.far < 6) return;
    if (g.mode === 'drag') { this.on.drag(this.mmPer(dx), this.mmPer(dy)); g.moved = [this.mmPer(dx), this.mmPer(dy)]; } else if (!this.isFit()) { this.x = g.ox + dx; this.y = g.oy + dy; this.apply(); }
  }
  up(e, type) {
    const p = this.pt.get(e.pointerId); if (!p) return; this.pt.delete(e.pointerId); const g = this.g;
    if (!g) return;
    if (g.mode === 'pinch') { if (!this.pt.size) this.g = null; return; }
    this.g = null;
    if (g.mode === 'drag' && g.moved) { this.on.drop(...(type === 'pointercancel' ? [0, 0] : g.moved)); return; }
    if (type !== 'pointerup' || g.far > 8) return;
    const now = e.timeStamp, r = this.el.getBoundingClientRect();
    if (this.last && now - this.last.t < 300 && Math.hypot(p.x - this.last.x, p.y - this.last.y) < 24) { this.last = null; if (this.isFit()) this.zoom(2.4, p.x - r.left, p.y - r.top); else this.fit(); return; }
    this.last = { t: now, x: p.x, y: p.y }; this.on.tap(g.x, g.y, this.mmPer(e.pointerType === 'mouse' ? 5 : 12));
  }
  wheel(e) {
    if (!this.canvas) return; const r = this.el.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0035)), e.clientX - r.left, e.clientY - r.top); } else if (!this.isFit()) { e.preventDefault(); this.x -= e.deltaX; this.y -= e.deltaY; this.apply(); }
  }
  key(e) {
    const s = 40, m = { ArrowLeft: [s, 0], ArrowRight: [-s, 0], ArrowUp: [0, s], ArrowDown: [0, -s] }[e.key];
    if (this.on.key && this.on.key(e)) { e.preventDefault(); return; }
    if (m && !this.isFit()) { e.preventDefault(); this.x += m[0]; this.y += m[1]; this.apply(); } else if (e.key === '+' || e.key === ';') this.zoom(1.4); else if (e.key === '-') this.zoom(1 / 1.4); else if (e.key === '0') this.fit();
  }
}
