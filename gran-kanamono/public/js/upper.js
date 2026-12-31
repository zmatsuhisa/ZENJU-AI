// 2階の耐力壁の位置を、1階の柱伏図に落とし込む（2階建て）。
// 2階の柱伏図で見つけた壁の記号（筋かい・面材）を、通り芯の名前（い・ろ・は…、1・2・3…）で 1階の図面の位置に移す。

/** 通り芯の名前らしい字（ひらがな1〜2字・数字1〜2桁・それに a などが付いたもの。寸法の 910 などは除く） */
const LABEL_RE = /^([ぁ-ん]{1,2}|\d{1,2})(\.\d|[a-z])?$/;

/**
 * 図面のページ名（「1階柱伏図」「2階床伏図」など）から、1階・2階の伏図のページを決める。
 * @param pages readGlyphs の結果
 * @returns { first: ページ番号 | null, second: ページ番号 | null }
 */
export function floorPages(pages) {
  const find = (n) => {
    const hit = (re) => pages.findIndex((p) => p.glyphs.some((g) => re.test(g.s.normalize('NFKC').replace(/\s+/g, ''))));
    const i = hit(new RegExp(`${n}階柱伏図`));
    return i >= 0 ? i : (hit(new RegExp(`${n}階(床)?伏図`)) >= 0 ? hit(new RegExp(`${n}階(床)?伏図`)) : null);
  };
  return { first: find(1), second: find(2) };
}

/**
 * 通り芯の線の端にある名前を読む。
 * @param glyphs そのページの字 @param grid { xs, ys }（通り芯）
 * @returns { x: Map(名前 → x), y: Map(名前 → y) }
 */
export function gridLabels(glyphs, grid, tol = 1.5) {
  const out = { x: new Map(), y: new Map() };
  const words = glyphs.filter((g) => LABEL_RE.test(g.s.normalize('NFKC').trim()));
  // 通り芯の名前は図面の外側に一列に並ぶ（い・ろ・は…が同じ高さ、1・2・3…が同じ横位置）。
  // 柱のそばの金物の記号（同じ字がくり返す）と分けるため、5 字以上ほとんど別の字が並ぶ列だけを使う
  const lineUp = (key) => {
    const keep = new Set();
    for (const g of words) {
      const row = words.filter((o) => Math.abs(key(o) - key(g)) < 1.5);
      const names = new Set(row.map((o) => o.s.normalize('NFKC').trim()));
      if (row.length >= 5 && names.size >= row.length * 0.6) for (const o of row) keep.add(o);
    }
    return [...keep];
  };
  const xWords = lineUp((g) => g.cy), yWords = lineUp((g) => g.cx);
  for (const [axis, coords, ws] of [['x', grid.xs, xWords], ['y', grid.ys, yWords]]) {
    for (const c of coords) {
      const near = ws.filter((g) => Math.abs((axis === 'x' ? g.cx : g.cy) - c) <= tol);
      const cnt = new Map();
      for (const g of near) { const t = g.s.normalize('NFKC').trim(); cnt.set(t, (cnt.get(t) || 0) + 1); }
      const best = [...cnt].sort((p, q) => q[1] - p[1])[0];
      if (best && !out[axis].has(best[0])) out[axis].set(best[0], c);
    }
  }
  return out;
}

/** 同じ名前の通り芯の組から、2階の位置 → 1階の位置の式（v1 = a·v2 + b）を求める。2組未満なら null */
export function fitAxis(from, to) {
  const pairs = [...from].filter(([k]) => to.has(k)).map(([k, v]) => [v, to.get(k)]);
  if (pairs.length < 2) return null;
  // 読み違えた名前が少し混ざってもよいように、いちばん多くの組が乗る式を探してから、その組だけで求め直す
  let best = null;
  for (let i = 0; i < pairs.length; i++) for (let j = i + 1; j < pairs.length; j++) {
    const [[u1, v1], [u2, v2]] = [pairs[i], pairs[j]];
    if (Math.abs(u2 - u1) < 20) continue;
    const a = (v2 - v1) / (u2 - u1), b = v1 - a * u1;
    if (a < 0.5 || a > 2) continue;
    const ins = pairs.filter(([u, v]) => Math.abs(a * u + b - v) < 3);
    if (!best || ins.length > best.length) best = ins;
  }
  if (!best || best.length < 2 || best.length < pairs.length * 0.5) return null;
  const n = best.length, sx = best.reduce((t, p) => t + p[0], 0), sy = best.reduce((t, p) => t + p[1], 0);
  const sxx = best.reduce((t, p) => t + p[0] * p[0], 0), sxy = best.reduce((t, p) => t + p[0] * p[1], 0);
  const d = n * sxx - sx * sx;
  if (Math.abs(d) < 1e-9) return null;
  const a = (n * sxy - sx * sy) / d, b = (sy - a * sx) / n;
  return { a, b, n };
}

/**
 * 壁の記号1つが、どの柱からどの柱までの壁（パネル1枚）のものかを決める。
 * 記号は壁のすぐ横（パネルの真ん中）に書いてあるので、記号の近くを通る「柱の列」のうち、記号の両どなりの柱の間に
 * 壁の線が引いてある、いちばん近い列を使う。
 * @param m 壁の記号 { cx, cy, box } @param columns findColumns の結果 @param solid 実線 @param dir 壁の向きが分かっていれば 'h' | 'v'
 * @returns { points: [[x, y], [x, y]]（柱の芯から柱の芯）, side: 記号のある側（1 = 上・右 / -1 = 下・左） } または null
 */
export function panelOf(m, columns, solid, dir = null, reach = 26) {
  let best = null;
  for (const d of dir ? [dir] : ['h', 'v']) {
    const [al, ac] = d === 'h' ? [0, 1] : [1, 0];
    const at = [m.cx, m.cy], pos = columns.map((c) => [c.cx, c.cy]);
    const done = [];
    for (const p of pos) {
      const line = p[ac], off = Math.abs(line - at[ac]);
      if (off > reach || done.some((v) => Math.abs(v - line) < 1) || (best && off >= best.off)) continue;
      done.push(line);
      const row = pos.filter((q) => Math.abs(q[ac] - line) < 2).map((q) => q[al]);
      const lo = Math.max(...row.filter((v) => v < at[al] - 0.5)), hi = Math.min(...row.filter((v) => v > at[al] + 0.5));
      if (!Number.isFinite(lo) || !Number.isFinite(hi)) continue;
      // 柱の間に壁の線があるか（壁は1本の太い線か、厚み分はなれた2本の線）
      const parts = [];
      for (const s of solid) {
        if (Math.abs(s[ac] - s[ac + 2]) > 0.3 || Math.abs((s[ac] + s[ac + 2]) / 2 - line) > 7) continue;
        const x0 = Math.max(lo, Math.min(s[al], s[al + 2])), x1 = Math.min(hi, Math.max(s[al], s[al + 2]));
        if (x1 > x0) parts.push([x0, x1]);
      }
      let sum = 0, end = lo;
      for (const [x0, x1] of parts.sort((p1, p2) => p1[0] - p2[0])) if (x1 > end) { sum += x1 - Math.max(x0, end); end = x1; }
      if (sum < (hi - lo) * 0.55) continue;
      const pt = (v) => (d === 'h' ? [v, line] : [line, v]);
      best = { off, points: [pt(lo), pt(hi)], side: at[ac] >= line ? 1 : -1 };
    }
  }
  return best && { points: best.points, side: best.side };
}

/** 記号の形から分かる壁の向き：番号（12-1 など）と筋かいの三角は、長い方が壁と平行 */
const wallDir = (m, row) => {
  const w = m.box ? m.box.x1 - m.box.x0 : 0, h = m.box ? m.box.y1 - m.box.y0 : 0;
  if (!row || !(row.code || /筋かい/.test(row.label || '')) || Math.max(w, h) < Math.min(w, h) * 1.25) return null;
  return w > h ? 'h' : 'v';
};

/**
 * 2階の壁の記号を、壁の線（柱から柱まで。パネル1枚に1本）にして 1階の位置に移す。
 * @param marks 2階のページの壁の記号（findWallMarks の結果のうち、そのページのもの）
 * @param grid2 2階の通り芯 @param fx, fy fitAxis の結果
 * @param solid 2階のページの実線（あれば壁の線に寄せる） @param columns 2階のページの柱（あれば柱から柱までにする）
 * @param rowOf 記号 → 壁の表の行（筋かいか面材かの見分けに使う）
 * @returns [{ key, kind: 'men'（面材）| 'suji'（筋かい）, points: [[x, y], [x, y]], side }]（1階の図面の座標）
 */
export function upperWalls(marks, grid2, fx, fy, { tol = 14, solid = null, columns = [], rowOf = () => null } = {}) {
  const out = [];
  const nearest = (cs, v) => cs.reduce((best, c) => (Math.abs(c - v) < Math.abs(best - v) ? c : best), Infinity);
  const around = (cs, v) => {
    const lo = cs.filter((c) => c <= v).pop(), hi = cs.find((c) => c > v);
    return lo != null && hi != null ? [lo, hi] : null;
  };
  const xs = [...grid2.xs].sort((p, q) => p - q), ys = [...grid2.ys].sort((p, q) => p - q);
  // 壁の線（実線の長い横・縦の線）。記号は壁の横に書かれるので、いちばん近い壁の線に寄せる
  const H = [], V = [];
  for (const s of solid || []) {
    if (Math.abs(s[1] - s[3]) < 0.05 && Math.abs(s[2] - s[0]) > 20) H.push({ c: s[1], a: Math.min(s[0], s[2]), b: Math.max(s[0], s[2]) });
    else if (Math.abs(s[0] - s[2]) < 0.05 && Math.abs(s[3] - s[1]) > 20) V.push({ c: s[0], a: Math.min(s[1], s[3]), b: Math.max(s[1], s[3]) });
  }
  const wallNear = (list, along, across) => {
    let best = null;
    for (const w of list) if (along >= w.a && along <= w.b && Math.abs(w.c - across) <= tol && (!best || Math.abs(w.c - across) < Math.abs(best.c - across))) best = w;
    return best;
  };
  for (const m of marks) {
    const row = rowOf(m.key);
    let seg = null, side = 1;
    const panel = columns.length ? panelOf(m, columns, solid || [], wallDir(m, row)) : null;
    if (panel) ({ points: seg, side } = panel);
    else if (solid) {
      const h = wallNear(H, m.cx, m.cy), v = wallNear(V, m.cy, m.cx);
      const useH = h && (!v || Math.abs(h.c - m.cy) <= Math.abs(v.c - m.cx));
      // 柱が読めないとき：壁は2本線（厚み 6〜9pt）のことがあるので、通り芯から 10pt 以内の線なら、その通り芯の上の壁とする。
      // 長さは壁の線そのもの
      if (useH) { const gy = nearest(ys, h.c); if (Math.abs(gy - h.c) < 10) { seg = [[h.a, gy], [h.b, gy]]; side = m.cy >= gy ? 1 : -1; } }
      else if (v) { const gx = nearest(xs, v.c); if (Math.abs(gx - v.c) < 10) { seg = [[gx, v.a], [gx, v.b]]; side = m.cx >= gx ? 1 : -1; } }
    } else {
      const gx = nearest(xs, m.cx), gy = nearest(ys, m.cy);
      const dx = Math.abs(gx - m.cx), dy = Math.abs(gy - m.cy);
      if (dy <= dx && dy <= tol) { const r = around(xs, m.cx); if (r) { seg = [[r[0], gy], [r[1], gy]]; side = m.cy >= gy ? 1 : -1; } }
      else if (dx <= tol) { const r = around(ys, m.cy); if (r) { seg = [[gx, r[0]], [gx, r[1]]]; side = m.cx >= gx ? 1 : -1; } }
    }
    if (!seg) continue;
    out.push({ key: m.key, kind: /筋かい/.test(row?.label || '') ? 'suji' : 'men', side, points: seg.map(([x, y]) => [fx.a * x + fx.b, fy.a * y + fy.b]) });
  }
  // 同じ壁に同じ種類の記号が2つあれば1本にする
  const seen = new Set();
  return out.filter((w) => { const k = w.kind + w.points.flat().map((v) => Math.round(v)).join(','); if (seen.has(k)) return false; seen.add(k); return true; });
}

/**
 * 2階の耐力壁の線を引く場所を決める：壁の外側（2階の図面で記号が書いてある側）に少しはなして、
 * 1階の図面の記号（boxes）との重なりがいちばん短くなる所に引く。まっすぐ続くパネルは、そろえて同じ所に引く。
 * w.off に壁の芯からの距離を入れる。
 */
export function placeUpper(walls, boxes) {
  const info = walls.map((w) => {
    const [[x0, y0], [x1, y1]] = w.points, flat = Math.abs(y1 - y0) < Math.abs(x1 - x0);
    return { w, flat, line: flat ? y0 : x0, a: Math.min(flat ? x0 : y0, flat ? x1 : y1), b: Math.max(flat ? x0 : y0, flat ? x1 : y1) };
  });
  // まっすぐ続くパネル（同じ壁の線・同じ側・同じ種類で、はしとはしがつながる）をまとめる
  const groups = [];
  for (const i of [...info].sort((p, q) => p.a - q.a)) {
    const g = groups.find((o) => o[0].flat === i.flat && o[0].w.side === i.w.side && o[0].w.kind === i.w.kind
      && Math.abs(o[0].line - i.line) < 1 && Math.abs(o[o.length - 1].b - i.a) < 2);
    if (g) g.push(i); else groups.push([i]);
  }
  const placed = [];
  const boxAt = (i, off) => {
    const c = i.line + off * i.w.side;
    return i.flat ? { x0: i.a + 3.5, x1: i.b - 3.5, y0: c - 2.2, y1: c + 2.2 } : { x0: c - 2.2, x1: c + 2.2, y0: i.a + 3.5, y1: i.b - 3.5 };
  };
  const overlap = (b, flat) => {
    let sum = 0;
    for (const q of [...boxes, ...placed]) {
      const w = Math.min(q.x1, b.x1) - Math.max(q.x0, b.x0), h = Math.min(q.y1, b.y1) - Math.max(q.y0, b.y0);
      if (w > 0 && h > 0) sum += flat ? w : h;
    }
    return sum;
  };
  for (const g of groups) {
    let best = null;
    // 近いほどよい（はなれるほど少しずつ不利にする）
    for (let off = 15; off <= 36; off += 1.5) {
      const n = g.reduce((t, i) => t + overlap(boxAt(i, off), i.flat), 0) + (off - 15) * 0.15 * g.length;
      if (!best || n < best.n - 1e-6) best = { off, n };
    }
    for (const i of g) { i.w.off = best.off; placed.push(boxAt(i, best.off)); }
  }
  return walls;
}

/**
 * 塗るもの：2階の耐力壁の線（パネル1枚に1本。壁の外側に、となりのパネルと少しあけて引く）
 * @param hexOf 種類（'men' | 'suji'）→ 色（塗らないときは null）
 */
export function upperPaint(upper, hexOf) {
  const out = [];
  for (const w of upper?.walls || []) {
    const hex = hexOf(w.kind);
    if (!hex) continue;
    const [[x0, y0], [x1, y1]] = w.points, l = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / l, uy = (y1 - y0) / l;
    // 記号のある側（上・右）へずらす
    const flat = Math.abs(ux) >= Math.abs(uy), o = (w.off || 0) * w.side, cut = Math.min(3.5, l * 0.1);
    const at = (x, y, t) => [x + ux * t + (flat ? 0 : o), y + uy * t + (flat ? o : 0)];
    out.push({ kind: 'outline', open: true, page: upper.page, hex, points: [at(x0, y0, cut), at(x1, y1, -cut)], width: 3 });
  }
  return out;
}
