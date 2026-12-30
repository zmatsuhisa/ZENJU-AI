// 塗り方の指示（重ねる順の配列）を実行する。作風ごとの色や塗り方は styles.js にデータで書く
import { boxOf } from './shape.js';

/**
 * spec: [{ t:'fill'|'bands'|'hatch'|'blots'|'dots'|'grid'|'grain'|'light'|'edge'|'gleam'|'streak', … }]
 * o: 木目・板の向き（'h' 横 / 'v' 縦）
 */
export function paint(h, rings, spec, { o = 'h' } = {}) {
  if (!spec) return;
  const b = boxOf(rings), A = (b.x1 - b.x0) * (b.y1 - b.y0) / 1e6;
  for (const s of spec) {
    const d = s.o === 'x' ? (o === 'h' ? 'v' : 'h') : s.o || o;
    switch (s.t) {
      case 'fill': h.fill(rings, s.col, { a: s.a ?? 1, rough: s.rough ?? 9, op: s.op, out: s.out || 0 }); break;
      case 'bands': h.within(rings, () => h.bands(rings, { ...s, o: d }), 5); break;
      case 'hatch': h.ink(s.col, () => h.hatch(rings, { ...s, o: d }), s.a ?? 1); break;
      case 'blots': h.blots(rings, { ...s, n: Math.max(1, Math.round(A * (s.k ?? 1.4))) }); break;
      case 'dots': h.ink(s.col, () => h.dots(rings, { n: Math.round(A * (s.k ?? 6)), r: s.r }), s.a ?? 1); break;
      case 'grid': h.ink(s.col, () => { for (const q of ['h', 'v']) h.hatch(rings, { ...s, o: q, base: q === 'h' ? b.y0 : b.x0, jit: 0.02 }); }, s.a ?? 1); break;
      case 'grain': h.grain(rings, s.kind, s.a ?? 0.5); break;
      case 'light': h.within(rings, () => { for (let i = 0, n = Math.max(1, Math.round(A * (s.k ?? 0.35))); i < n; i++) h.light(h.rand(b.x0, b.x1), h.rand(b.y0, b.y1), h.rand(...(s.r || [500, 1100])), s.a ?? 0.6); }); break;
      case 'edge': // 縁が濃くたまる（水彩）
        h.within(rings, () => { const c = h.c; c.save(); c.globalAlpha *= s.a ?? 0.3; c.strokeStyle = s.col; c.lineJoin = 'round'; for (const w of [1, 0.55, 0.25]) { c.lineWidth = (s.w || 60) * h.k * 2 * w; c.beginPath(); h.area(rings, { rough: 10 }); c.stroke(); } c.restore(); }, 9); break;
      case 'gleam': h.within(rings, () => h.ink(s.col || '#fff', () => { const L = b.x1 - b.x0 + b.y1 - b.y0, w = s.w || 90; for (let c = b.x0 - (b.y1 - b.y0) + L * h.rand(0.1, 0.3); c < b.x1; c += L * h.rand(0.24, 0.45)) h.swipe(c, b.y1 + 40, c + (b.y1 - b.y0) + 80, b.y0 - 40, w * h.rand(0.35, 1)); }, s.a ?? 0.6)); break;
      case 'streak': // 短い濃淡の筋
        h.within(rings, () => h.ink(s.col, () => { const n = Math.max(1, Math.round(A * (s.k ?? 6))), [w0, w1] = s.w || [12, 40], [l0, l1] = s.len || [200, 700]; for (let i = 0; i < n; i++) { const x = h.rand(b.x0, b.x1), y = h.rand(b.y0, b.y1), L = h.rand(l0, l1) / 2, w = h.rand(w0, w1); if (d === 'h') h.swipe(x - L, y, x + L, y, w); else h.swipe(x, y - L, x, y + L, w); } }, s.a ?? 0.5)); break;
      default:
    }
  }
}
