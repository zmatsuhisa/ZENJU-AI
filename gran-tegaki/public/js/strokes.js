// 細い線の仕分け：図面の「描く線（設備・建具・棚・階段）」と「注記の線（引出線・寸法・破線・印）」を分ける
// ここでの座標はすべて実寸 mm（用紙の左上が原点）

const DASH_MAX = 3.3, GAP_MIN = 0.35, GAP_MAX = 2.0; // 破線：線とすき間の長さ（紙の上の pt）

export const bboxOf = (p) => {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let i = 0; i < p.length; i += 2) {
    if (p[i] < x0) x0 = p[i]; if (p[i] > x1) x1 = p[i];
    if (p[i + 1] < y0) y0 = p[i + 1]; if (p[i + 1] > y1) y1 = p[i + 1];
  }
  return { x0, y0, x1, y1 };
};
export const lenOf = (p) => { let L = 0; for (let i = 2; i < p.length; i += 2) L += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return L; };
export const hit = (a, b, m = 0) => a.x0 - m <= b.x1 && a.x1 + m >= b.x0 && a.y0 - m <= b.y1 && a.y1 + m >= b.y0;
export const inside = (a, b, m = 0) => a.x0 >= b.x0 - m && a.x1 <= b.x1 + m && a.y0 >= b.y0 - m && a.y1 <= b.y1 + m;

/** 折れ線を横・縦・斜めの線分に分け、同じ直線上でつながるものは1本にまとめる。破線は別にする */
export function toStrokes(lines, mm) {
  const H = [], V = [], S = [];
  lines.forEach((l, li) => {
    const p = l.p;
    for (let i = 2; i < p.length; i += 2) {
      const x0 = p[i - 2], y0 = p[i - 1], x1 = p[i], y1 = p[i + 1];
      const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
      if (dx < 1e-4 && dy < 1e-4) continue;
      if (dy <= 0.6 && dx > dy * 20 || dy < 0.3 && dx >= dy) H.push({ c: (y0 + y1) / 2, a: Math.min(x0, x1), b: Math.max(x0, x1), li });
      else if (dx <= 0.6 && dy > dx * 20 || dx < 0.3 && dy > dx) V.push({ c: (x0 + x1) / 2, a: Math.min(y0, y1), b: Math.max(y0, y1), li });
      else S.push({ x0, y0, x1, y1, len: Math.hypot(dx, dy), li });
    }
  });
  const pt = mm; // 1pt = mm ミリ
  const out = { h: [], v: [], dashed: [], slant: S };
  for (const [arr, o] of [[H, 'h'], [V, 'v']]) {
    arr.sort((p, q) => p.c - q.c || p.a - q.a);
    // ほぼ同じ位置（0.7mm 以内）を1つの直線として扱う
    for (let i = 0; i < arr.length;) {
      let j = i + 1;
      while (j < arr.length && arr[j].c - arr[j - 1].c < 0.7 && arr[j].c - arr[i].c < 2.5) j++;
      const row = arr.slice(i, j).sort((p, q) => p.a - q.a);
      i = j;
      // つながる・重なるものをまとめる
      const merged = [];
      for (const s of row) {
        const q = merged[merged.length - 1];
        if (q && s.a - q.b <= 2.5) { q.b = Math.max(q.b, s.b); q.src.push(s.li); }
        else merged.push({ o, c: s.c, a: s.a, b: s.b, src: [s.li] });
      }
      // 破線：短い線が決まったすき間で3つ以上並ぶ
      for (let k = 0; k < merged.length;) {
        let e = k;
        const short = (m) => (m.b - m.a) <= DASH_MAX * pt;
        while (e + 1 < merged.length && short(merged[e]) && short(merged[e + 1])
          && merged[e + 1].a - merged[e].b >= GAP_MIN * pt && merged[e + 1].a - merged[e].b <= GAP_MAX * pt) e++;
        if (e - k >= 2) { out.dashed.push({ o, c: merged[k].c, a: merged[k].a, b: merged[e].b, n: e - k + 1 }); k = e + 1; } else { out[o].push(merged[k]); k++; }
      }
    }
  }
  return out;
}

/** 折れ線が円弧かどうか。円弧なら中心・半径・角度を返す */
export function arcOf(p) {
  const n = p.length / 2;
  if (n < 6) return null;
  const ax = p[0], ay = p[1], bx = p[2 * (n >> 1)], by = p[2 * (n >> 1) + 1], cx = p[2 * n - 2], cy = p[2 * n - 1];
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-3) return null;
  const a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
  const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d, uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
  const r = Math.hypot(ax - ux, ay - uy);
  for (let i = 0; i < p.length; i += 2) if (Math.abs(Math.hypot(p[i] - ux, p[i + 1] - uy) - r) > Math.max(2.5, r * 0.012)) return null;
  let sweep = 0;
  for (let i = 2; i < p.length; i += 2) {
    let t = Math.atan2(p[i + 1] - uy, p[i] - ux) - Math.atan2(p[i - 1] - uy, p[i - 2] - ux);
    if (t > Math.PI) t -= 2 * Math.PI; if (t < -Math.PI) t += 2 * Math.PI;
    sweep += t;
  }
  return { cx: ux, cy: uy, r, a0: Math.atan2(ay - uy, ax - ux), sweep };
}

/**
 * 同じ間隔で並ぶ平行線の組（タイルの目地・デッキの板・階段の段・床の張り方向の印）
 * @returns [{ o, pitch, c0, n, a, b, members:Set, maxLen }]
 */
export function families(strokes, o, { min = 60, max = 700, tol = 5, count = 4 } = {}) {
  const S = strokes.filter((s) => s.b - s.a >= 90).sort((p, q) => p.c - q.c);
  const used = new Set(), out = [];
  const ov = (p, q) => Math.min(p.b, q.b) - Math.max(p.a, q.a);
  const cand = [];
  for (let i = 0; i < S.length; i++) {
    for (let j = i + 1; j < S.length; j++) {
      const p = S[j].c - S[i].c;
      if (p > max) break;
      if (p < min || ov(S[i], S[j]) < 0.55 * Math.min(S[i].b - S[i].a, S[j].b - S[j].a)) continue;
      const chain = [S[i], S[j]];
      let a = Math.min(S[i].a, S[j].a), b = Math.max(S[i].b, S[j].b);
      for (let c = S[j].c + p, k = j + 1; k < S.length;) {
        while (k < S.length && S[k].c < c - tol) k++;
        let best = null;
        for (let m = k; m < S.length && S[m].c <= c + tol; m++) if (ov(S[m], { a, b }) > 0.5 * (S[m].b - S[m].a) && (!best || S[m].b - S[m].a > best.b - best.a)) best = S[m];
        if (!best) break;
        chain.push(best); a = Math.min(a, best.a); b = Math.max(b, best.b);
        c = best.c + p;
      }
      if (chain.length >= count) cand.push({ p, chain, a, b });
    }
  }
  // 長い組から順に採用する
  cand.sort((p, q) => q.chain.length * Math.sqrt(q.b - q.a) - p.chain.length * Math.sqrt(p.b - p.a));
  for (const c of cand) {
    const fresh = c.chain.filter((s) => !used.has(s));
    if (fresh.length < c.chain.length * 0.7 || fresh.length < count) continue;
    const members = new Set(c.chain);
    const lv = c.chain.map((s) => s.c);
    for (const s of S) if (ov(s, c) > 0.6 * (s.b - s.a) && lv.some((v) => Math.abs(v - s.c) <= 1.5)) members.add(s);
    for (const s of members) used.add(s);
    out.push({ o, pitch: (lv[lv.length - 1] - lv[0]) / (lv.length - 1), c0: lv[0], c1: lv[lv.length - 1], n: c.chain.length, a: c.a, b: c.b, members, maxLen: Math.max(...c.chain.map((s) => s.b - s.a)) });
  }
  return out;
}

/** 文字を囲む四角・丸（建具番号の札、窓の種類の丸） */
export function tagBoxes(shapes, texts, mm) {
  const out = [];
  for (const s of shapes) {
    const b = s.box, w = (b.x1 - b.x0) / mm, h = (b.y1 - b.y0) / mm; // pt
    if (s.circle ? (w < 6 || w > 40) : (w > 60 || h > 26 || w < 5 || h < 4)) continue;
    const inn = texts.filter((t) => t.cx > b.x0 && t.cx < b.x1 && t.cy > b.y0 && t.cy < b.y1);
    if (!inn.length) continue;
    const chars = inn.reduce((a, t) => a + t.s.length, 0);
    if (s.circle || (chars >= 1 && inn[0].h * 3.2 > b.y1 - b.y0)) out.push(b);
  }
  return out;
}
