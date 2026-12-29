// 壁を見つける：太い線（壁の仕上げ線・柱）の二重線のあいだを塗りつぶす
import { drawLine, fillGaps, open, components } from './grid.js';

export const MM = 25.4 / 72; // 1pt = 0.3528mm（紙の上）
const WALL_MAX = 178;        // 壁の厚み（mm）の上限。これより広いすき間は部屋とみなす
const dark = (c) => Math.max(c[0], c[1], c[2]) < 70;

/** 図面の縮尺（1/50 なら 50）。表題欄や図面名の「1/50」「S:1/100」から読む */
export function readScale(texts) {
  const cnt = new Map();
  for (const t of texts) {
    const s = t.s.normalize('NFKC').replace(/\s+/g, '');
    const m = s.match(/(?:^|[^0-9])1[/:](\d{2,4})(?![\d.])/);
    if (!m) continue;
    const n = +m[1];
    if (n < 10 || n > 1000) continue;
    // 表題欄の「1/50」だけの字を優先する
    cnt.set(n, (cnt.get(n) || 0) + (/^1[/:]\d+$/.test(s) ? 3 : 1) * t.h);
  }
  return [...cnt].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** 線の太さごとにまとめる（太い順）。色の付いた線は注記なので使わない */
export function byWidth(lines) {
  const m = new Map();
  for (const l of lines) {
    if (!dark(l.c)) continue;
    const k = Math.round(l.lw * 50) / 50;
    let o = m.get(k);
    if (!o) m.set(k, o = { lw: k, lines: [], len: 0 });
    o.lines.push(l);
    for (let i = 2; i < l.p.length; i += 2) o.len += Math.hypot(l.p[i] - l.p[i - 2], l.p[i + 1] - l.p[i - 1]);
  }
  return [...m.values()].sort((a, b) => b.lw - a.lw);
}

/**
 * 壁のます目を作る
 * @param f { W, H, k } … k は 1pt あたりのます数（原点は用紙の左上）
 */
export function wallMask(lines, f, res) {
  const { W, H, k } = f;
  const a = new Uint8Array(W * H);
  for (const l of lines) {
    const p = l.p;
    if (notWall(l, k * res)) continue;
    for (let i = 2; i < p.length; i += 2) {
      const dx = Math.abs(p[i] - p[i - 2]), dy = Math.abs(p[i + 1] - p[i - 1]);
      // 斜めの短い線（柱の×・断熱材の模様）は壁の線ではない
      if (Math.min(dx, dy) > 0.4 && Math.hypot(dx, dy) * k * res < 400) continue;
      drawLine(a, W, H, p[i - 2] * k, p[i - 1] * k, p[i] * k, p[i + 1] * k);
    }
  }
  const T = Math.round(WALL_MAX / res);
  const out = new Uint8Array(W * H);
  fillGaps(a, W, H, T, true, out);
  fillGaps(a, W, H, T, false, out);
  return { ink: a, wall: open(out, W, H, 1) };
}

/** 太い線でも壁ではないもの：小さな丸や曲線（換気扇・丸い洗面器の記号）、たて樋などの小さな四角。大きな曲線は丸い壁として残す */
export function notWall(l, mm) {
  const p = l.p, n = p.length / 2;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, slant = 0;
  for (let i = 0; i < p.length; i += 2) {
    x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]);
    if (i && Math.min(Math.abs(p[i] - p[i - 2]), Math.abs(p[i + 1] - p[i - 1])) > 0.02) slant++;
  }
  const w = (x1 - x0) * mm, h = (y1 - y0) * mm;
  if (n >= 9 && slant >= (n - 1) * 0.5) return Math.max(w, h) <= 330 || (l.closed && Math.max(w, h) <= 750);
  return l.closed && w <= 85 && h <= 85;
}

/** 壁のとぎれ（窓・ドア・出入口）を四角で集める。o は壁の向き */
export function findGaps(wall, W, H, res, { min = 240, max = 4300, tMin = 50, tMax = 260, ends = false } = {}) {
  const out = [];
  for (const o of ['h', 'v']) {
    const N = o === 'h' ? H : W, M = o === 'h' ? W : H;
    const at = o === 'h' ? (i, j) => i * W + j : (i, j) => j * W + i;
    let act = [];
    for (let i = 0; i <= N; i++) {
      const now = [];
      if (i < N) {
        let end = -1;
        for (let j = 0; j < M; j++) {
          if (!wall[at(i, j)]) continue;
          if (end >= 0) { const L = (j - end - 1) * res; if (L >= min && L <= max) now.push([end + 1, j - 1]); }
          end = j;
        }
      }
      const next = [];
      for (const g of now) {
        const k = act.findIndex((a) => Math.abs(a.a - g[0]) <= 5 && Math.abs(a.b - g[1]) <= 5);
        if (k >= 0) { const a = act.splice(k, 1)[0]; a.i1 = i; a.a = Math.min(a.a, g[0]); a.b = Math.max(a.b, g[1]); next.push(a); }
        else next.push({ i0: i, i1: i, a: g[0], b: g[1] });
      }
      for (const a of act) {
        const t = (a.i1 - a.i0 + 1) * res;
        const rect = (p, q) => (o === 'h' ? { o, x0: a.a, x1: a.b, y0: p, y1: q } : { o, x0: p, x1: q, y0: a.a, y1: a.b });
        if (t >= tMin && t <= tMax) out.push(rect(a.i0, a.i1));
        else if (t > tMax && ends) {
          // 向かい合う壁の片方が終わる所（押入の間口など）。その先が壁でふさがれていなければ、終わりの位置を開口とみなす
          const T = Math.round(100 / res);
          const open = (i) => { if (i < 0 || i >= N) return false; let n = 0; for (let j = a.a; j <= a.b; j++) if (wall[at(i, j)]) n++; return n < (a.b - a.a + 1) * 0.12; };
          if (open(a.i0 - 2) && open(a.i0 - 5)) out.push({ ...rect(a.i0, a.i0 + T), end: true });
          if (open(a.i1 + 2) && open(a.i1 + 5)) out.push({ ...rect(a.i1 - T, a.i1), end: true });
        }
      }
      act = next;
    }
  }
  return out;
}

/** 壁のかたまりのうち、建物（開口でつながるいちばん大きいまとまり）だけを残す */
export function mainBuilding(wall, W, H, res) {
  const { label, comps } = components(W, H, (i) => wall[i], true);
  if (!comps.length) return null;
  const parent = comps.map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const frame = (c) => c.x1 - c.x0 > W * 0.85 && c.y1 - c.y0 > H * 0.8; // 用紙の枠は建物ではない
  const solid = (c) => (c.x1 - c.x0 + 1) * (c.y1 - c.y0 + 1) * 0.6 <= c.area;
  const weak = [];
  for (const g of findGaps(wall, W, H, res)) {
    // 開口の両端の壁と、開口の向きに続く壁の長さ
    const ends = [];
    const mid = g.o === 'h' ? (g.y0 + g.y1) >> 1 : (g.x0 + g.x1) >> 1;
    for (const d of [-1, 1]) {
      let q = (d < 0 ? (g.o === 'h' ? g.x0 : g.y0) : (g.o === 'h' ? g.x1 : g.y1)) + d, id = 0, run = 0, miss = 0;
      const lim = g.o === 'h' ? W : H;
      for (; q >= 0 && q < lim; q += d) {
        const i = g.o === 'h' ? mid * W + q : q * W + mid;
        if (wall[i]) { run++; id = id || label[i]; } else if (!id && ++miss <= 6) continue; else break;
      }
      ends.push({ id, run: run * res });
    }
    const [a, b] = ends;
    if (!a.id || !b.id || a.id === b.id) continue;
    if (frame(comps[a.id - 1]) || frame(comps[b.id - 1])) continue;
    if (Math.max(a.run, b.run) >= 330) parent[find(a.id - 1)] = find(b.id - 1); else weak.push([a.id - 1, b.id - 1]);
  }
  const group = () => {
    const sum = new Map();
    comps.forEach((c, i) => { if (frame(c)) return; const r = find(i); sum.set(r, (sum.get(r) || 0) + c.area); });
    const top = [...sum].sort((p, q) => q[1] - p[1])[0];
    if (!top) return null;
    const b = { x0: W, y0: H, x1: 0, y1: 0 }, ids = [];
    comps.forEach((c, i) => {
      if (frame(c) || find(i) !== top[0]) return;
      ids.push(i); b.x0 = Math.min(b.x0, c.x0); b.y0 = Math.min(b.y0, c.y0); b.x1 = Math.max(b.x1, c.x1); b.y1 = Math.max(b.y1, c.y1);
    });
    return { b, ids };
  };
  let g = group();
  if (!g) return null;
  // 弱いつながり（壁の横っぱらと向き合うだけの柱など）は、建物の範囲の中にあるものだけ入れる
  for (let ch = true; ch;) {
    ch = false;
    const set = new Set(g.ids);
    for (const [p, q] of weak) {
      if (set.has(p) === set.has(q)) continue;
      const c = comps[set.has(p) ? q : p], w = (c.x1 - c.x0 + 1) * res, h = (c.y1 - c.y0 + 1) * res, m = 30;
      const within = c.x0 >= g.b.x0 - m && c.x1 <= g.b.x1 + m && c.y0 >= g.b.y0 - m && c.y1 <= g.b.y1 + m;
      if (!within || Math.max(w, h) < 80 || (Math.min(w, h) < 45) || (!solid(c) && Math.max(w, h) < 400)) continue;
      parent[find(p)] = find(q); g = group(); ch = true; break;
    }
  }
  const out = new Uint8Array(W * H), keep = new Set(g.ids.map((i) => i + 1));
  let area = 0;
  for (let i = 0; i < W * H; i++) if (label[i] && keep.has(label[i])) { out[i] = 1; area++; }
  return { wall: out, box: g.b, area, parts: g.ids.map((i) => comps[i]) };
}

/** 壁の厚み（mm）の目安：塗りつぶした壁の、横・縦の連なりの短いほうの長さで一番多いもの */
export function wallThickness(wall, W, H, res) {
  const hist = new Float64Array(80);
  for (let y = 0; y < H; y++) for (let x = 0, r = 0; x <= W; x++) {
    if (x < W && wall[y * W + x]) r++;
    else { if (r > 2 && r < 40) hist[r] += r; r = 0; }
  }
  for (let x = 0; x < W; x++) for (let y = 0, r = 0; y <= H; y++) {
    if (y < H && wall[y * W + x]) r++;
    else { if (r > 2 && r < 40) hist[r] += r; r = 0; }
  }
  let b = 0;
  for (let i = 3; i < 40; i++) if (hist[i] > hist[b]) b = i;
  return b * res;
}

/** 壁のうち、長さ60cm以上のまっすぐな帯になっている割合（壁なら高く、模様や表なら低い） */
function barRatio(wall, W, H, res) {
  const L = Math.round(600 / res), seen = new Uint8Array(W * H);
  let n = 0, a = 0;
  for (let y = 0; y < H; y++) for (let x = 0, r = 0; x <= W; x++) {
    if (x < W && wall[y * W + x]) r++;
    else { if (r >= L) seen.fill(1, y * W + x - r, y * W + x); r = 0; }
  }
  for (let x = 0; x < W; x++) for (let y = 0, r = 0; y <= H; y++) {
    if (y < H && wall[y * W + x]) r++;
    else { if (r >= L) for (let q = y - r; q < y; q++) seen[q * W + x] = 1; r = 0; }
  }
  for (let i = 0; i < W * H; i++) if (wall[i]) { n++; a += seen[i]; }
  return n ? a / n : 0;
}

/** 壁に使われている線の太さを選ぶ。太いほうから壁を作ってみて、最初に「家の壁らしい」ものにする */
export function pickWalls(lines, f, skip = () => false) {
  const { W, H, res } = f;
  let spare = null;
  for (const c of byWidth(lines)) {
    const { wall } = wallMask(c.lines.filter((l) => !skip(l)), f, res);
    const b = mainBuilding(wall, W, H, res);
    if (!b) continue;
    const bw = (b.box.x1 - b.box.x0 + 1) * res, bh = (b.box.y1 - b.box.y0 + 1) * res;
    if (bw < 2700 || bh < 2700) continue;
    const m2 = b.area * res * res / 1e6, t = wallThickness(b.wall, W, H, res), bar = barRatio(b.wall, W, H, res);
    const ratio = b.area * res * res / (bw * bh);
    const r = { ...b, lw: c.lw, t, bar, all: wall };
    if (m2 >= 2.2 && bar >= 0.76 && t >= 70 && t <= 220 && ratio > 0.02 && ratio < 0.35) return r;
    const score = m2 * bar * bar * (t >= 70 && t <= 220 ? 1 : 0.4) * (ratio > 0.02 && ratio < 0.35 ? 1 : 0.4);
    if (!spare || score > spare.score) spare = { ...r, score };
  }
  return spare;
}

/**
 * 建物につながらない壁（玄関の目隠し壁・袖壁など）。建物の近くにあって、壁と同じくらいの厚みのまっすぐな帯だけ。
 * 字の入った帯（図面名の枠・表の1行）は壁ではない。texts は実寸 mm
 */
export function loneWalls(B, { W, H, res }, texts) {
  const { label, comps } = components(W, H, (i) => B.all[i] && !B.wall[i], true), out = [];
  for (const c of comps) {
    const w = (c.x1 - c.x0 + 1) * res, h = (c.y1 - c.y0 + 1) * res, L = Math.max(w, h), t = Math.min(w, h), b = { x0: c.x0 * res, y0: c.y0 * res, x1: (c.x1 + 1) * res, y1: (c.y1 + 1) * res };
    if (L < 1200 || t < B.t - 50 || t > B.t + 70 || c.area * res * res < w * h * 0.92) continue;
    const X0 = B.box.x0 * res, Y0 = B.box.y0 * res, X1 = (B.box.x1 + 1) * res, Y1 = (B.box.y1 + 1) * res;
    const dx = Math.max(0, X0 - b.x1, b.x0 - X1), dy = Math.max(0, Y0 - b.y1, b.y0 - Y1), over = w >= h ? Math.min(b.x1, X1) - Math.max(b.x0, X0) : Math.min(b.y1, Y1) - Math.max(b.y0, Y0);
    if (Math.max(dx, dy) > 3000 || over < L * 0.6 || texts.some((q) => q.cx > b.x0 && q.cx < b.x1 && q.cy > b.y0 && q.cy < b.y1)) continue;
    out.push({ ...b, id: c.id });
  }
  if (!out.length) return null;
  const ids = new Set(out.map((q) => q.id)), wall = B.wall.slice(); for (let i = 0; i < W * H; i++) if (ids.has(label[i])) wall[i] = 1;
  return { wall, list: out };
}
