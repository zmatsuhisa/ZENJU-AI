// 手書きの線と塗り。座標は実寸 mm で受け取り、k（1mm が何画素か）を掛けて描く
import { spans, boxOf } from './shape.js';

/** 決まった種から、毎回同じ並びの乱数を出す（描き直しても線が変わらない） */
export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** 名前 → 乱数の種。同じ名前なら、いつ描いても同じ線になる（1つ動かしても、ほかの線が変わらない） */
export const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 16777619); return (h ^ (h >>> 13)) >>> 0; };

const TAB = (() => { const r = rng(20240607), a = new Float32Array(2048); for (let i = 0; i < a.length; i++) a[i] = r() * 2 - 1; return a; })();
/** なめらかに変わる乱れ（-1〜1） */
export const noise = (t) => { const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); return TAB[i & 2047] * (1 - u) + TAB[(i + 1) & 2047] * u; };

export class Hand {
  constructor(ctx, view, seed = 7) {
    this.c = ctx; this.k = view.k; this.ox = view.x0; this.oy = view.y0; this.r = rng(seed);
    this.wob = 1; this.pen = 22; this.tiles = view.tiles || {}; this.map = null; this.ws = 1; // map：斜めの面に描くときの写し方、ws：遠くの線を細くする割合
  }
  seed(name) { this.r = rng(hash(name)); return this; }
  X(v) { return (v - this.ox) * this.k; }
  Y(v) { return (v - this.oy) * this.k; }
  /** 位置 → 画素。map があれば、面の上の位置を絵の上の位置に写してから */
  at(x, y) { if (this.map) [x, y] = this.map(x, y); return [(x - this.ox) * this.k, (y - this.oy) * this.k]; }
  /** 斜めの面の上に描く。map(x,y) → 絵の上の [x,y]、ws は線の太さの割合 */
  onto(map, ws, fn) { const m = this.map, w = this.ws; this.map = map; this.ws = ws; fn(this); this.map = m; this.ws = w; }
  rand(a, b) { return a + (b - a) * this.r(); }
  pick(a) { return a[Math.floor(this.r() * a.length) % a.length]; }

  /** まとめて塗る：fn の中で線や形を足すと、最後に1回で塗る */
  ink(col, fn, a = 1, op = 'source-over', rule = 'nonzero') {
    const c = this.c;
    c.save(); c.globalAlpha *= a; c.globalCompositeOperation = op; c.fillStyle = col; c.beginPath(); fn(this); c.fill(rule); c.restore();
  }

  /** 1本の線を今のまとまりに足す。p は [x,y,…]。over=端のはみ出し, wob=揺れ, tip=終わりの細り */
  line(p, { w = this.pen, over = 0, wob = this.wob, tip = 0.45, dry = 0 } = {}) {
    const n = p.length / 2;
    if (n < 2) return;
    if (this.map) { const q = []; for (let i = 0; i < p.length; i += 2) { const v = this.map(p[i], p[i + 1]); q.push(v[0], v[1]); } p = q; w *= this.ws; } // 線の太さと揺れは、絵の上でそろえる
    // 端をはみ出させる
    if (over) {
      p = p.slice();
      const e = (i, j) => { const dx = p[2 * i] - p[2 * j], dy = p[2 * i + 1] - p[2 * j + 1], L = Math.hypot(dx, dy) || 1, v = over * (0.25 + 0.75 * this.r()); p[2 * i] += dx / L * v; p[2 * i + 1] += dy / L * v; };
      e(0, 1); e(n - 1, n - 2);
    }
    let L = 0; const seg = [0];
    for (let i = 1; i < n; i++) { L += Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]); seg.push(L); }
    if (L < 1) return;
    const step = Math.max(36, 5 / this.k), m = Math.max(2, Math.ceil(L / step)), t0 = this.r() * 1800, t1 = this.r() * 1800;
    const amp = wob * Math.min(11, 2.5 + L * 0.0045), lx = [], ly = [], rx = [], ry = [];
    let k = 1;
    for (let q = 0; q <= m; q++) {
      const s = L * q / m;
      while (k < n - 1 && seg[k] < s) k++;
      const a = seg[k - 1], b = seg[k], u = b > a ? (s - a) / (b - a) : 0;
      const dx = p[2 * k] - p[2 * k - 2], dy = p[2 * k + 1] - p[2 * k - 1], D = Math.hypot(dx, dy) || 1, nx = -dy / D, ny = dx / D;
      const off = amp * (noise(t0 + s / 520) + 0.32 * noise(t1 + s / 110));
      const x = p[2 * k - 2] + dx * u + nx * off, y = p[2 * k - 1] + dy * u + ny * off;
      let hw = w * 0.5 * (0.9 + 0.3 * noise(t1 + 300 + s / 190));
      const e = L - s;
      if (s < 40) hw *= 0.75 + 0.25 * s / 40;
      if (e < 160) hw *= tip + (1 - tip) * e / 160;
      if (dry && noise(t0 + 900 + s / 90) > 1 - dry) hw *= 0.25;
      lx.push(this.X(x + nx * hw)); ly.push(this.Y(y + ny * hw)); rx.push(this.X(x - nx * hw)); ry.push(this.Y(y - ny * hw));
    }
    const c = this.c;
    c.moveTo(lx[0], ly[0]);
    for (let i = 1; i < lx.length; i++) c.lineTo(lx[i], ly[i]);
    for (let i = rx.length - 1; i >= 0; i--) c.lineTo(rx[i], ry[i]);
    c.closePath();
  }

  seg(x0, y0, x1, y1, o) { this.line([x0, y0, x1, y1], o); }

  /** 角のある形の輪郭（1辺ずつ引いて、角で線が少し突き抜ける） */
  poly(p, { over = 26, close = true, ...o } = {}) {
    const n = p.length;
    for (let i = 0; i < n - (close ? 0 : 2); i += 2) { const j = (i + 2) % n; if (Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]) > 3) this.line([p[i], p[i + 1], p[j], p[j + 1]], { over, ...o }); }
  }
  rect(x0, y0, x1, y1, o) { this.poly([x0, y0, x1, y0, x1, y1, x0, y1], o); }

  /** 円（書き始めと書き終わりが少しずれて重なる） */
  circle(x, y, r, { turn = 1.06, ry = r, a0 = this.r() * 6.28, ...o } = {}) {
    const p = [], n = Math.max(14, Math.ceil(r / 18)), dr = this.rand(-0.03, 0.03) * r;
    for (let i = 0; i <= n * turn; i++) { const t = a0 + i / n * Math.PI * 2, q = 1 + dr / r * (i / n); p.push(x + Math.cos(t) * r * q, y + Math.sin(t) * ry * q); }
    this.line(p, { wob: 0.8, ...o });
  }
  arc(x, y, r, a0, a1, o) { const p = [], n = Math.max(6, Math.ceil(Math.abs(a1 - a0) * r / 60)); for (let i = 0; i <= n; i++) { const t = a0 + (a1 - a0) * i / n; p.push(x + Math.cos(t) * r, y + Math.sin(t) * r); } this.line(p, o); }

  /** 塗る形を今のまとまりに足す。rough=縁の荒れ(mm) */
  area(rings, { rough = 7, out = 0 } = {}) {
    const c = this.c;
    for (const p0 of rings) {
      const p = out ? offset(p0, out) : p0, n = p.length, t = this.r() * 1800;
      let s = 0, first = true;
      for (let i = 0; i < n; i += 2) {
        const j = (i + 2) % n, dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], L = Math.hypot(dx, dy);
        if (L < 0.5) continue;
        const m = Math.max(1, Math.ceil(L / Math.max(70, 9 / this.k))), nx = -dy / L, ny = dx / L;
        for (let q = 0; q < m; q++) {
          const u = q / m, off = rough * (noise(t + (s + L * u) / 230) + 0.5 * noise(t + 500 + (s + L * u) / 60));
          const [x, y] = this.at(p[i] + dx * u + nx * off, p[i + 1] + dy * u + ny * off);
          if (first) { c.moveTo(x, y); first = false; } else c.lineTo(x, y);
        }
        s += L;
      }
      c.closePath();
    }
  }
  /** 形の中だけに描く */
  within(rings, fn, rough = 0) { const c = this.c; c.save(); c.beginPath(); this.area(rings, { rough }); c.clip('evenodd'); fn(this); c.restore(); }

  /** べた塗り */
  fill(rings, col, { a = 1, rough = 7, op = 'source-over', out = 0 } = {}) { this.ink(col, () => this.area(rings, { rough, out }), a, op, 'evenodd'); }

  /** 幅のあるひと塗り（マーカーの1本）。両端は少しふぞろい */
  swipe(x0, y0, x1, y1, w) {
    const L = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / L, uy = (y1 - y0) / L, nx = -uy * w / 2, ny = ux * w / 2, t = this.r() * 1800, c = this.c;
    const m = Math.max(1, Math.ceil(L / 260)), A = [], B = [];
    for (let i = 0; i <= m; i++) { const s = L * i / m, o = 5 * noise(t + s / 400), v = 1 + 0.07 * noise(t + 200 + s / 300); A.push([x0 + ux * s + nx * v - uy * o, y0 + uy * s + ny * v + ux * o]); B.push([x0 + ux * s - nx * v - uy * o, y0 + uy * s - ny * v + ux * o]); }
    const j = () => this.rand(-0.16, 0.16) * w;
    A[0][0] += ux * j(); A[0][1] += uy * j(); A[m][0] += ux * j(); A[m][1] += uy * j();
    c.moveTo(...this.at(A[0][0], A[0][1]));
    for (let i = 1; i <= m; i++) c.lineTo(...this.at(A[i][0], A[i][1]));
    for (let i = m; i >= 0; i--) c.lineTo(...this.at(B[i][0], B[i][1]));
    c.closePath();
  }

  /** 平行な塗りの帯で形を埋める。o=帯の向き, gap=すき間, cols=色をまぜる, a=濃さ */
  bands(rings, { o = 'v', w = 150, gap = 0, cols, a = 0.9, skip = 0, op = 'source-over', end = 14, base = 0 } = {}) {
    const b = boxOf(rings), lo = o === 'v' ? b.x0 : b.y0, hi = o === 'v' ? b.x1 : b.y1, sets = cols.map(() => []);
    const c0 = base ? Math.floor((lo - base) / w) * w + base : lo;
    for (let c = c0; c < hi; c += w) {
      const m0 = Math.max(lo + 1, c + gap / 2), m1 = Math.min(hi - 1, c + w - gap / 2), m = (m0 + m1) / 2;
      if (m1 - m0 < 8) continue;
      for (const [p, q] of spans(rings, o, m)) { if (this.r() < skip) continue; sets[Math.floor(this.r() * cols.length) % cols.length].push([p + this.rand(-end * 0.2, end), q - this.rand(-end * 0.2, end), m, m1 - m0]); }
    }
    sets.forEach((s, i) => { if (s.length) this.ink(cols[i], () => { for (const [p, q, m, v] of s) if (o === 'v') this.swipe(m, p, m, q, v); else this.swipe(p, m, q, m, v); }, a, op); });
  }

  /** 平行な細い線で埋める。brk=とぎれる割合 */
  hatch(rings, { o = 'h', pitch = 90, w = 10, brk = 0.2, base = 0, jit = 0.08, ins = 10, over = 0, wob = 0.7, min = 60 } = {}) {
    const b = boxOf(rings), lo = o === 'v' ? b.x0 : b.y0, hi = o === 'v' ? b.x1 : b.y1;
    for (let c = Math.ceil((lo - base + 12) / pitch) * pitch + base; c < hi - 12; c += pitch) {
      const m = c + this.rand(-jit, jit) * pitch;
      for (const [p, q] of spans(rings, o, m)) {
        let s = p + this.rand(0, ins * 2);
        const e = q - this.rand(0, ins * 2);
        while (s < e - min) {
          let L = brk ? this.rand(500, 2600) * (1.15 - brk) : e - s;
          if (s + L > e - min) L = e - s;
          const u = s + L;
          if (o === 'v') this.line([m, s, m, u], { w, wob, over, tip: 0.6 }); else this.line([s, m, u, m], { w, wob, over, tip: 0.6 });
          s = u + (brk ? this.rand(25, 60 + 900 * brk * this.r()) : 1);
        }
      }
    }
  }

  /** むら：ゆがんだ丸を散らして塗る（水彩・薄いマーカー） */
  blots(rings, { cols, n, r = [250, 700], a = 0.3, op = 'source-over', flat = 0.7 } = {}) {
    const b = boxOf(rings), A = (b.x1 - b.x0) * (b.y1 - b.y0) / 1e6;
    this.within(rings, () => {
      for (let i = 0; i < (n ?? Math.ceil(A * 1.4)); i++) this.ink(this.pick(cols), () => this.blob(this.rand(b.x0, b.x1), this.rand(b.y0, b.y1), this.rand(...r), { flat }), a * this.rand(0.5, 1), op);
    });
  }
  blob(x, y, r, { flat = 1, bump = 0.22, n = 18, a0 = 0 } = {}) {
    const t = this.r() * 1800, c = this.c, p = [];
    for (let i = 0; i < n; i++) { const g = i / n * Math.PI * 2, q = r * (1 + bump * noise(t + 3 + Math.cos(g) * 1.6) + bump * 0.7 * noise(t + 60 + Math.sin(g) * 2.2)), u = Math.cos(g) * q, v = Math.sin(g) * q * flat; p.push(this.at(x + u * Math.cos(a0) - v * Math.sin(a0), y + u * Math.sin(a0) + v * Math.cos(a0))); }
    const mid = (i) => [(p[i % n][0] + p[(i + 1) % n][0]) / 2, (p[i % n][1] + p[(i + 1) % n][1]) / 2];
    c.moveTo(...mid(0));
    for (let i = 1; i <= n; i++) c.quadraticCurveTo(p[i % n][0], p[i % n][1], ...mid(i));
    c.closePath();
  }
  /** 点々 */
  dots(rings, { n, r = [5, 12] } = {}) {
    const b = boxOf(rings), A = (b.x1 - b.x0) * (b.y1 - b.y0) / 1e6, k = n ?? Math.ceil(A * 6);
    for (let i = 0; i < k; i++) { const x = this.rand(b.x0, b.x1), y = this.rand(b.y0, b.y1); if (spans(rings, 'h', y).some(([p, q]) => x > p + 30 && x < q - 30)) this.dot(x, y, this.rand(...r)); }
  }
  dot(x, y, r) { const c = this.c, [u, v] = this.at(x, y), q = r * this.k * this.ws; c.moveTo(u + q, v); c.arc(u, v, q, 0, 6.2832); }

  /** 紙の目（色えんぴつ・水彩のかすれ）を、塗った所に白く重ねる */
  grain(rings, kind = 'pencil', a = 0.5) {
    const t = this.tiles[kind], c = this.c;
    if (!t) return;
    c.save(); c.globalAlpha *= a; c.beginPath(); this.area(rings, { rough: 0 }); c.fillStyle = t; c.fill('evenodd'); c.restore();
  }
  /** やわらかく白く抜く（塗り残し） */
  light(x, y, r, a = 0.6) {
    const c = this.c, [u, v] = this.at(x, y), q = r * this.k * this.ws, g = c.createRadialGradient(u, v, 0, u, v, q);
    g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(0.55, `rgba(255,255,255,${a * 0.6})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.save(); c.fillStyle = g; c.fillRect(u - q, v - q, q * 2, q * 2); c.restore();
  }
  text(s, x, y, h, { font = 'sans-serif', col = '#333', a = 1, rot = 0, align = 'center', weight = '', halo = null } = {}) {
    const c = this.c; c.save(); c.globalAlpha *= a; c.fillStyle = col; c.font = `${weight} ${h * this.k}px ${font}`; c.textAlign = align; c.textBaseline = 'middle'; c.translate(...this.at(x, y)); c.rotate(rot * Math.PI / 180); if (halo) { c.strokeStyle = halo; c.lineWidth = h * this.k * 0.34; c.lineJoin = 'round'; c.strokeText(s, 0, 0); } c.fillText(s, 0, 0); c.restore();
  }
}

/** 輪郭を外側（＋）・内側（−）へずらす。角ばった形むけ */
export function offset(p, d) {
  const n = p.length, q = [];
  for (let i = 0; i < n; i += 2) {
    const a = (i - 2 + n) % n, b = (i + 2) % n;
    const e = (u, v) => { const dx = p[v] - p[u], dy = p[v + 1] - p[u + 1], L = Math.hypot(dx, dy) || 1; return [dy / L, -dx / L]; };
    const [ax, ay] = e(a, i), [bx, by] = e(i, b), k = 1 + ax * bx + ay * by, f = k > 0.3 ? 1 / k : 1;
    q.push(p[i] + (ax + bx) * d * f, p[i + 1] + (ay + by) * d * f);
  }
  return q;
}

/** 紙の目の模様を作る。create(w,h) は canvas を作る関数 */
export function makeTiles(ctx, create) {
  const S = 256, make = (f) => { const c = create(S, S), x = c.getContext('2d'), im = x.createImageData(S, S); for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const q = 4 * (j * S + i), v = f(i, j); im.data[q] = im.data[q + 1] = im.data[q + 2] = 255; im.data[q + 3] = Math.max(0, Math.min(255, v * 255)); } x.putImageData(im, 0, 0); return ctx.createPattern(c, 'repeat'); };
  const r = rng(99), a = new Float32Array(S * S); for (let i = 0; i < a.length; i++) a[i] = r();
  const at = (i, j) => a[((j + S) % S) * S + ((i + S) % S)];
  const soft = (i, j) => (at(i, j) * 2 + at(i + 1, j) + at(i - 1, j) + at(i, j + 1) + at(i, j - 1)) / 6;
  const big = (i, j, m) => { const u = i / m, v = j / m, x = Math.floor(u), y = Math.floor(v), f = u - x, g = v - y, M = S / m, p = (X, Y) => a[((Y + M) % M) * 7 % S * S + ((X + M) % M) * 13 % S], s = (t) => t * t * (3 - 2 * t); return (p(x, y) * (1 - s(f)) + p(x + 1, y) * s(f)) * (1 - s(g)) + (p(x, y + 1) * (1 - s(f)) + p(x + 1, y + 1) * s(f)) * s(g); };
  return {
    pencil: make((i, j) => Math.max(0, soft(i, j) - 0.5) * 3.2),
    marker: make((i, j) => Math.max(0, big(i, j, 32) - 0.45) * 0.5 + (soft(i, j) - 0.4) * 0.25),
    water: make((i, j) => Math.max(0, big(i, j, 64) - 0.3) * 0.7 + Math.max(0, big(i, j, 16) - 0.55) * 0.35),
  };
}
