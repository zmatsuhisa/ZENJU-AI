// 図面の線から、読み取りの手がかりになる形を見つける：丸（通り芯の名前の丸など）、柱（小さな四角・真ん中に横線のある枠）、
// 字を消している二重線。画面・pdf.js に依存しない純粋な関数だけ。
// 座標は PDF の座標（左下が原点・単位はポイント）。線分は [x0, y0, x1, y1]。

const len = (s) => Math.hypot(s[2] - s[0], s[3] - s[1]);
const flat = (s) => Math.abs(s[1] - s[3]) < 0.05;
const upright = (s) => Math.abs(s[0] - s[2]) < 0.05;

/** 点のまわりの線をすばやく取り出すための表（ます目ごとに線を分けておく） */
export function segIndex(segs, cell = 12) {
  const map = new Map();
  for (const s of segs) {
    const k = Math.floor((s[0] + s[2]) / 2 / cell) + ',' + Math.floor((s[1] + s[3]) / 2 / cell);
    const l = map.get(k);
    if (l) l.push(s); else map.set(k, [s]);
  }
  return (x, y, r) => {
    const out = [];
    for (let i = Math.floor((x - r) / cell); i <= Math.floor((x + r) / cell); i++) {
      for (let j = Math.floor((y - r) / cell); j <= Math.floor((y + r) / cell); j++) {
        const l = map.get(i + ',' + j);
        if (l) for (const s of l) out.push(s);
      }
    }
    return out;
  };
}

/**
 * 字を囲む丸を探す（通り芯の名前「い・ろ・は…」「1・2・3…」は丸の中に書いてある）。
 * 丸は短い線をつないで描かれている。中心を少しずつ動かしながら、「中心からの距離が同じで、向きが丸に沿っている線」が
 * 丸のまわりの 12 の向きのうち 10 以上にある所を丸とみなす。
 * 通し柱の印の大きな丸（字の大きさの 2 倍以上）は、中の字が金物の記号なので数えない。
 * @param near segIndex の結果（短い線だけで作る）
 */
export function circleAround(g, near, { minR = 0.8, maxR = 1.75 } = {}) {
  const lines = near(g.cx, g.cy, g.size * (maxR + 0.6)).map((s) => ({ x: (s[0] + s[2]) / 2, y: (s[1] + s[3]) / 2, ux: (s[2] - s[0]) / (len(s) || 1), uy: (s[3] - s[1]) / (len(s) || 1), l: len(s) }))
    .filter((s) => s.l > 0.05 && s.l < g.size * 1.2 && Math.hypot(s.x - g.cx, s.y - g.cy) > g.size * 0.25);
  if (lines.length < 10) return null;
  let best = null;
  const step = 0.15, reach = 4; // 字の大きさの 0.6 倍まで（「はa」のように2字で丸を分け合うと、字は丸の中心からずれる）
  for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) {
    const x = g.cx + i * step * g.size, y = g.cy + j * step * g.size;
    const hit = [];
    for (const s of lines) {
      const dx = s.x - x, dy = s.y - y, r = Math.hypot(dx, dy);
      if (r < g.size * minR || r > g.size * maxR) continue;
      if (Math.abs(s.ux * dx + s.uy * dy) / r > 0.3) continue; // 丸に沿っていない線
      hit.push([r, Math.floor((Math.atan2(dy, dx) + Math.PI) / (Math.PI / 6)) % 12]);
    }
    if (hit.length < 10) continue;
    hit.sort((p, q) => p[0] - q[0]);
    for (let a = 0, b = 0; a < hit.length; a++) {
      while (b < hit.length && hit[b][0] - hit[a][0] < g.size * 0.14) b++;
      if (b - a < 10) continue;
      let bits = 0;
      for (let k = a; k < b; k++) bits |= 1 << hit[k][1];
      let n = 0;
      for (let v = bits; v; v &= v - 1) n++;
      if (!best || n > best.n) best = { n, cx: x, cy: y, r: hit[(a + b - 1) >> 1][0] };
    }
    if (best?.n === 12) return best;
  }
  return best && best.n >= 10 ? best : null;
}

/**
 * 柱を探す。図面によって2つの描き方がある。
 *  - 小さな四角（3〜7pt の正方形。塗りつぶしの柱）
 *  - 真ん中に横線のある四角い枠（9〜20pt。上の段に柱頭、下の段に柱脚の記号を書く）
 * @returns [{ cx, cy, x0, x1, y0, y1, split }]（split は枠の描き方のとき true）
 */
export function findColumns(segs) {
  const Q = 5; // 0.2pt 単位で同じ位置とみなす
  const q = (v) => Math.round(v * Q);
  const H = new Map(), V = new Map();
  for (const s of segs) {
    const l = len(s);
    if (l < 2.8 || l > 20.5) continue;
    if (flat(s)) {
      const a = Math.min(s[0], s[2]), b = Math.max(s[0], s[2]), k = q(a) + ',' + q(b);
      (H.get(k) || H.set(k, []).get(k)).push({ a, b, y: (s[1] + s[3]) / 2 });
    } else if (upright(s)) {
      const k = q((s[0] + s[2]) / 2);
      (V.get(k) || V.set(k, []).get(k)).push([Math.min(s[1], s[3]), Math.max(s[1], s[3])]);
    }
  }
  // x の位置に、y0 から y1 まで（ほぼ全部）縦の線があるか。真ん中で2本に分かれていてもよい
  const side = (x, y0, y1) => {
    const parts = [];
    for (let i = -1; i <= 1; i++) for (const [a, b] of V.get(q(x) + i) || []) {
      const lo = Math.max(a, y0), hi = Math.min(b, y1);
      if (hi > lo && a > y0 - 0.6 && b < y1 + 0.6) parts.push([lo, hi]);
    }
    parts.sort((m, n) => m[0] - n[0]);
    let end = y0, sum = 0;
    for (const [lo, hi] of parts) { if (hi <= end) continue; sum += hi - Math.max(lo, end); end = hi; }
    return sum > (y1 - y0) * 0.9;
  };
  const found = [];
  const seen = new Set();
  for (const [k, own] of H) {
    if (seen.has(k)) continue;
    seen.add(k);
    // 左右の端がほぼ同じ横線をまとめる（0.2pt のます目の境目で分かれたものも）
    const [ka, kb] = k.split(',').map(Number);
    const list = [...own];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (i || j) for (const o of H.get(`${ka + i},${kb + j}`) || []) list.push(o);
    const w = own[0].b - own[0].a, { a, b } = own[0];
    const ys = [];
    for (const o of list.sort((m, n) => m.y - n.y)) if (!ys.length || o.y - ys[ys.length - 1] > 0.3) ys.push(o.y);
    for (let i = 0; i < ys.length; i++) for (let j = i + 1; j < ys.length; j++) {
      const y0 = ys[i], y1 = ys[j], h = y1 - y0;
      if (h > w * 1.25 + 0.5) break;
      if (Math.abs(h - w) > Math.max(0.8, w * 0.06)) continue;
      if (w <= 7) { if (w >= 3 && side(a, y0, y1) && side(b, y0, y1)) found.push({ x0: a, x1: b, y0, y1, split: false }); }
      else if (w >= 9) {
        const mid = ys.slice(i + 1, j).find((y) => Math.abs(y - (y0 + y1) / 2) < h * 0.12);
        if (mid != null && side(a, y0, y1) && side(b, y0, y1)) found.push({ x0: a, x1: b, y0, y1, mid, split: true });
      }
    }
  }
  found.push(...tiltedSquares(segs));
  const out = [];
  for (const c of found) {
    c.cx = (c.x0 + c.x1) / 2; c.cy = c.split ? c.mid : (c.y0 + c.y1) / 2;
    if (!out.some((o) => o.split === c.split && Math.hypot(o.cx - c.cx, o.cy - c.cy) < 1)) out.push(c);
  }
  return out;
}

/** 斜めの壁に合わせて回して描いた柱（3〜7pt の正方形）を探す */
function tiltedSquares(segs) {
  const key = (x, y) => Math.round(x * 5) + ',' + Math.round(y * 5);
  const ends = new Map();
  const list = segs.filter((s) => { const l = len(s); return l >= 3 && l <= 7 && !flat(s) && !upright(s); });
  for (const s of list) for (const [x, y, u, v] of [[s[0], s[1], s[2], s[3]], [s[2], s[3], s[0], s[1]]]) {
    const k = key(x, y);
    (ends.get(k) || ends.set(k, []).get(k)).push([u, v]);
  }
  const from = (x, y) => {
    const out = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of ends.get((Math.round(x * 5) + i) + ',' + (Math.round(y * 5) + j)) || []) out.push(p);
    return out;
  };
  const out = [];
  for (const [ax, ay, bx, by] of list) {
    const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy);
    // 直角に曲がった先（c）、その先（d）、元の点（a）まで、同じ長さの線でつながっているか
    for (const t of [1, -1]) {
      const cx = bx - dy * t, cy = by + dx * t, ex = ax - dy * t, ey = ay + dx * t;
      const link = (x, y, u, v) => from(x, y).some(([p, q]) => Math.hypot(p - u, q - v) < l * 0.12);
      if (!link(bx, by, cx, cy) || !link(cx, cy, ex, ey) || !link(ex, ey, ax, ay)) continue;
      const mx = (ax + cx) / 2, my = (ay + cy) / 2;
      if (!out.some((o) => Math.hypot((o.x0 + o.x1) / 2 - mx, (o.y0 + o.y1) / 2 - my) < 1)) out.push({ x0: mx - l / 2, x1: mx + l / 2, y0: my - l / 2, y1: my + l / 2, split: false, tilted: true });
    }
  }
  return out;
}

/**
 * 字の上に引かれた短い二重線（取り消し線）があるか。「へ」を二重線で消して、横に「と」と書き直してあることがある。
 * @param near segIndex の結果（点線を除いた短い線で作る）
 */
export function isCrossedOut(g, near) {
  const hit = near(g.cx, g.cy, g.size).filter((s) => {
    const l = len(s);
    if (l < g.size * 0.7 || l > g.size * 3.2) return false;
    const off = Math.abs((s[2] - s[0]) * (g.cy - s[1]) - (s[3] - s[1]) * (g.cx - s[0])) / l;
    return off < g.size * 0.4 && Math.hypot((s[0] + s[2]) / 2 - g.cx, (s[1] + s[3]) / 2 - g.cy) < g.size * 0.5;
  });
  // 同じ向き・同じ長さの2本が、少しだけ離れて並んでいる
  for (let i = 0; i < hit.length; i++) for (let j = i + 1; j < hit.length; j++) {
    const [p, q] = [hit[i], hit[j]], lp = len(p), lq = len(q);
    if (Math.abs(lp - lq) > g.size * 0.3) continue;
    const cross = Math.abs((p[2] - p[0]) * (q[3] - q[1]) - (p[3] - p[1]) * (q[2] - q[0])) / (lp * lq);
    if (cross > 0.1) continue;
    const gap = Math.abs((p[2] - p[0]) * ((q[1] + q[3]) / 2 - p[1]) - (p[3] - p[1]) * ((q[0] + q[2]) / 2 - p[0])) / lp;
    if (gap > g.size * 0.08 && gap < g.size * 0.45) return true;
  }
  return false;
}
