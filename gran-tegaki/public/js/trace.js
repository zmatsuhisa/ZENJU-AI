// どんな図面にも使える「線だけ手書き」：図面の線と字を、そのまま手書きのペンと手書き字でなぞる
// 壁や部屋を見分けられない図面・配置図などのための、もう1つの道
import { Hand, makeTiles } from './pen.js';
import { joinRow } from './elev.js';
import { MM } from './walls.js';

const box4 = (p) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); } return { x0, y0, x1, y1 }; };
const CELL = /^(図面名称|図面名|図名|工事名称|工事名|縮尺|作成日|図面番号|設計者|SCALE|DATE|TITLE)$/i;

/** 表題欄（会社名や工事名のらん）を外した、図の範囲（紙の pt） */
export function drawingArea(sh) {
  const R = joinRow(sh.texts).filter((r) => CELL.test(r.s)), a = { x0: 0, y0: 0, x1: sh.w, y1: sh.h };
  const B = sh.lines.map((l) => box4(l.p));
  const low = R.filter((r) => r.cy > sh.h * 0.8), right = R.filter((r) => r.cx > sh.w * 0.8 && r.cy <= sh.h * 0.8);
  if (low.length) { const y = Math.min(...low.map((r) => r.y0)), c = B.filter((b) => b.y1 - b.y0 < 1 && b.x1 - b.x0 > sh.w * 0.25 && b.y0 < y + 2 && b.y0 > sh.h * 0.7).map((b) => b.y0); a.y1 = (c.length ? Math.max(...c) : y) - 1; }
  if (right.length > 1) { const x = Math.min(...right.map((r) => r.x0)), c = B.filter((b) => b.x1 - b.x0 < 1 && b.y1 - b.y0 > sh.h * 0.4 && b.x0 < x + 2 && b.x0 > sh.w * 0.6).map((b) => b.x0); a.x1 = (c.length ? Math.max(...c) : x) - 1; }
  return a;
}

/** なぞる線と字を集める。座標は実寸 mm */
export function traceModel(sh, scale = 50, region = null) {
  const mm = MM * scale, a = region || drawingArea(sh), lines = [], texts = [], lw = sh.lines.map((l) => l.lw).sort((p, q) => p - q), mid = lw[Math.floor(lw.length * 0.5)] || 0.5;
  const b = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 }, grow = (q) => { b.x0 = Math.min(b.x0, q.x0); b.y0 = Math.min(b.y0, q.y0); b.x1 = Math.max(b.x1, q.x1); b.y1 = Math.max(b.y1, q.y1); };
  for (const l of sh.lines) {
    const q = box4(l.p); if (q.x0 < a.x0 || q.x1 > a.x1 || q.y0 < a.y0 || q.y1 > a.y1) continue;
    if (q.x1 - q.x0 > sh.w * 0.9 || q.y1 - q.y0 > sh.h * 0.86) continue; // 図面の枠
    if (Math.max(q.x1 - q.x0, q.y1 - q.y0) < 0.4) continue;
    grow(q); const light = (l.c[0] + l.c[1] + l.c[2]) / 3; if (light > 235) continue;
    lines.push({ p: l.p.map((v) => v * mm), w: l.lw > mid * 1.7 ? 1.45 : l.lw < mid * 0.6 ? 0.5 : 0.75, a: light > 120 ? 0.55 : 0.95 });
  }
  for (const t of sh.texts) {
    if (t.x < a.x0 || t.x > a.x1 || t.y < a.y0 || t.y > a.y1) continue;
    const r = t.a * Math.PI / 180, cx = t.x + Math.cos(r) * t.w / 2 + Math.sin(r) * t.h * 0.36, cy = t.y + Math.sin(r) * t.w / 2 - Math.cos(r) * t.h * 0.36;
    grow({ x0: cx, x1: cx, y0: cy, y1: cy }); texts.push({ s: t.s.normalize('NFKC'), x: cx * mm, y: cy * mm, h: t.h * mm, w: t.w * mm, a: t.a });
  }
  if (b.x1 < b.x0) return { ok: false };
  return { ok: lines.length > 20, scale, mm, lines, texts, box: { x0: b.x0 * mm, y0: b.y0 * mm, x1: b.x1 * mm, y1: b.y1 * mm } };
}

export const traceBox = (T, m = 600) => ({ x0: T.box.x0 - m, y0: T.box.y0 - m, x1: T.box.x1 + m, y1: T.box.y1 + m });

let TILES = new WeakMap();
export function drawTrace(ctx, T, st, box, k, opt = {}) {
  let tiles = TILES.get(ctx); if (!tiles && opt.create) { tiles = makeTiles(ctx, opt.create); TILES.set(ctx, tiles); }
  const h = new Hand(ctx, { x0: box.x0, y0: box.y0, k, tiles }, 31), z = T.scale / 50, S = T.lines.length > 9000 ? 0.7 : 1; // 縮尺が小さい図はペンも太く見せる
  if (opt.at) { h.ox -= opt.at.x; h.oy -= opt.at.y; }
  h.pen = st.pen * z * 0.8; h.wob = st.wob * z * S;
  if (!opt.over) h.fill([[box.x0 - 99, box.y0 - 99, box.x1 + 99, box.y0 - 99, box.x1 + 99, box.y1 + 99, box.x0 - 99, box.y1 + 99]], st.paper, { rough: 0 });
  for (const a of [0.55, 0.95]) {
    const L = T.lines.filter((l) => l.a === a);
    for (let i = 0; i < L.length; i += 300) h.ink(st.ink, () => { for (const l of L.slice(i, i + 300)) { const n = l.p.length, len = Math.hypot(l.p[n - 2] - l.p[0], l.p[n - 1] - l.p[1]); h.line(l.p, { w: h.pen * l.w, over: n === 4 && len > 500 * z ? 24 * z : 0, tip: 0.7, wob: h.wob * (len < 300 * z ? 0.4 : 1) }); } }, a);
  }
  for (const t of T.texts) {
    const ja = /[^\x00-\x7f]/.test(t.s), n = [...t.s].reduce((s, c) => s + (c.charCodeAt(0) > 255 ? 1 : 0.6), 0) || 1;
    h.text(t.s, t.x, t.y, Math.min(t.h * 1.12, t.w / n * 1.2), { font: ja ? st.font.ja : st.font.en, col: st.ink, rot: t.a + h.rand(-0.8, 0.8) });
  }
  return h;
}
