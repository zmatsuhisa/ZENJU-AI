// 読み取った結果から「絵の設計図」を作る：部屋の形・壁の形・窓と建具・設備・線。座標は実寸 mm
import { close } from './grid.js';
import { trace, simplify, square, ringArea, boxOf } from './shape.js';
import { OUTDOOR, DEFAULT_FLOOR } from './dict.js';
import { hit } from './strokes.js';
import { turnPairs } from './plan.js';

export const LIVE = new Set(['ldk', 'ld', 'living', 'dining', 'kitchen']);
export const WET = new Set(['wc', 'bath', 'utility', 'sanitary']);

export function buildModel(m) {
  const { W, H, res } = m;
  const at = (a, x, y) => { const i = Math.floor(x / res), j = Math.floor(y / res); return i >= 0 && j >= 0 && i < W && j < H ? a[j * W + i] : 0; };
  const byId = new Map(m.zones.map((z) => [z.id, z]));
  const kindAt = (x, y) => { const z = byId.get(at(m.map, x, y)); return z ? z.kind : null; };
  const outAt = (x, y) => { if (!at(m.inB, x, y) || at(m.outer, x, y)) return true; const k = kindAt(x, y); return k ? OUTDOOR.has(k) : false; };

  const openings = readOpenings(m, outAt, kindAt);
  const fill = growZones(m, openings, byId);
  const rooms = [];
  for (const z of m.zones) {
    if (z.kind === 'gap') continue;
    const b = { x0: Math.max(0, Math.floor(z.x0 / res) - 16), y0: Math.max(0, Math.floor(z.y0 / res) - 16), x1: Math.min(W - 1, Math.ceil(z.x1 / res) + 16), y1: Math.min(H - 1, Math.ceil(z.y1 / res) + 16) };
    const rings = trace(b, (x, y) => fill[y * W + x] === z.id, res).filter((r) => Math.abs(ringArea(r)) > 9000).map((r) => square(simplify(r, 24)));
    if (!rings.length) continue;
    rooms.push({ id: z.id, kind: z.kind, floor: floorFor(z, byId, m), rings, box: boxOf(rings), area: rings.reduce((a, r) => a + ringArea(r), 0) / 1e6, label: z.label ? { en: z.label.en, ja: z.label.ja, jo: z.label.jo || 0, x: z.label.x, y: z.label.y } : null, hang: !!z.hang });
  }
  // 壁がないのに外と接している所（全面ガラスなど）も窓にする
  for (const r of rooms) {
    if (OUTDOOR.has(r.kind)) continue;
    for (const p of r.rings) for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length, dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], L = Math.hypot(dx, dy);
      if (L < 700 || Math.min(Math.abs(dx), Math.abs(dy)) > 40) continue;
      const nx = dy / L, ny = -dx / L; // 輪郭の外側（右回りなので左手が外）
      let n = 0, k = 0;
      for (let t = 60; t < L - 50; t += 80) { const x = p[i] + dx * t / L, y = p[i + 1] + dy * t / L; n++; if (![40, 90, 140, 190].some((d) => at(m.wall, x + nx * d, y + ny * d)) && outAt(x + nx * 230, y + ny * 230)) k++; }
      if (k < n * 0.7) continue;
      const o = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v', c = o === 'h' ? (p[i + 1] + p[j + 1]) / 2 : (p[i] + p[j]) / 2, a = o === 'h' ? Math.min(p[i], p[j]) : Math.min(p[i + 1], p[j + 1]);
      if (openings.some((q) => q.o === o && Math.abs(q.c - c) < 320 && Math.min(q.b, a + L) - Math.max(q.a, a) > 0.3 * L)) continue;
      openings.push({ t: 'window', o, c, a, b: a + L, T: 100, ext: true, side: (o === 'h' ? ny : nx) > 0 ? 1 : -1, end: false, folds: [], za: 0, zb: 0, lines: 3 });
    }
  }
  // 壁：小さな欠けをふさいでから輪郭にする
  const w1 = close(m.wall, W, H, 2), bb = { x0: Math.floor(m.box.x0 / res) - 2, y0: Math.floor(m.box.y0 / res) - 2, x1: Math.ceil(m.box.x1 / res) + 2, y1: Math.ceil(m.box.y1 / res) + 2 };
  const walls = trace(bb, (x, y) => x >= 0 && y >= 0 && x < W && y < H && w1[y * W + x], res).filter((r) => Math.abs(ringArea(r)) > 4000).map((r) => square(simplify(r, 16), 30));

  const fixtures = noOverlap(fixturesOf(m, { at, kindAt, byId, fill, rooms }));
  for (const r of rooms) {
    // 名前のない小さな区画に洗面器や洗濯機があれば、収納ではなく洗面台・洗濯機置場
    if (r.kind !== 'closet' || r.label) continue;
    if (fixtures.some((f) => (f.t === 'basin' || f.t === 'sink') && hit(f.box, r.box, -60))) { r.kind = 'counter'; r.floor = 'plain'; }
  }
  const counters = kitchenCounters(m, fixtures, rooms, at);
  const idAt = (x, y) => at(fill, x, y);
  const lines = m.keep.filter((s) => {
    if (s.fam || s.inGap || s.b - s.a < 240 || counters.some((c) => hit(rectOf(s), c.box, -30))) return false;
    let n = 0, k = 0;
    for (let t = s.a + 40; t < s.b - 30; t += 50) {
      const p = s.o === 'h' ? idAt(t, s.c - 50) : idAt(s.c - 50, t), q = s.o === 'h' ? idAt(t, s.c + 50) : idAt(s.c + 50, t);
      n++; if (p && q && p !== q) k++;
    }
    return k > n * 0.6 && !fixtures.some((f) => f.t === 'tub' && hit(rectOf(s), f.box, 60));
  }).map((s) => ({ o: s.o, c: s.c, a: s.a, b: s.b }));
  return {
    ok: true, scale: m.scale, res, W, H, box: { ...m.box }, wallT: m.thick, walls, rooms, openings, lines, fixtures, counters,
    doors: m.doors.map((d) => ({ ...d, ext: outAt((d.hx + d.cx) / 2 + 260 * (d.o === 'v' ? 1 : 0), (d.hy + d.cy) / 2 + 260 * (d.o === 'h' ? 1 : 0)) || outAt((d.hx + d.cx) / 2 - 260 * (d.o === 'v' ? 1 : 0), (d.hy + d.cy) / 2 - 260 * (d.o === 'h' ? 1 : 0)) })),
    stairs: linkStairs(m.stairs, m.texts, floorNo(m.texts) > 1), floorNo: floorNo(m.texts), fill, wall: m.wall, inB: m.inB, texts: m.texts,
  };
}

const mid = (s, d) => (s.o === 'h' ? [(s.a + s.b) / 2, s.c + d] : [s.c + d, (s.a + s.b) / 2]);
const rectOf = (s) => (s.o === 'h' ? { x0: s.a, x1: s.b, y0: s.c, y1: s.c } : { x0: s.c, x1: s.c, y0: s.a, y1: s.b });

/** 「2階平面図」などの字から階を読む */
/** 階段に矢印の向き（up）をつける。折り返し階段は、となりどうしをつなぐ（next：続き、prev：手前） */
export function linkStairs(list, texts, down) {
  const S = list.map((t) => ({ ...t, ...stairWay(t, texts, down) }));
  for (const [i, j] of turnPairs(S)) {
    // 「UP」「DN」の字に近いほうが始まり。字がなければ段の番号で決める
    const t = S[i], u = S[j], first = t.far !== u.far ? t.far < u.far : down ? t.no >= u.no : t.no <= u.no, [p, q] = first ? [t, u] : [u, t];
    p.next = first ? j : i; q.prev = first ? i : j; q.up = -p.up;
  }
  return S;
}

/**
 * 階段の矢印の向き。up … 1：c0 から c1 へ、-1：その逆。「UP」「DN」の字がある側から矢印を出す（far：字までの遠さ）。
 * 字がなければ段の番号（no：平均）で決める。上がる階段は小さい番号から、下りる階段（down）は大きい番号から
 */
export function stairWay(t, texts, down) {
  const P = texts.map((q) => ({ n: q.n, c: t.o === 'h' ? q.cy : q.cx, v: t.o === 'h' ? q.cx : q.cy })).filter((q) => q.v > t.a - 500 && q.v < t.b + 500 && q.c > t.c0 - 1500 && q.c < t.c1 + 1500);
  const far = (q) => Math.min(Math.abs(q.c - t.c0), Math.abs(q.c - t.c1)), w = P.filter((q) => /^(UP|DN|DOWN|[上下][るルがり]*)$/i.test(q.n)).sort((p, q) => far(p) - far(q))[0], m = (t.c0 + t.c1) / 2;
  const N = P.filter((q) => /^\d{1,2}$/.test(q.n) && q.v > t.a - 60 && q.v < t.b + 60 && q.c > t.c0 - 250 && q.c < t.c1 + 250), no = N.length ? N.reduce((s, q) => s + +q.n, 0) / N.length : 0;
  if (w && Math.abs(w.c - m) > (t.c1 - t.c0) * 0.15) return { up: w.c > m ? -1 : 1, far: Math.hypot(far(w), Math.max(0, t.a - w.v, w.v - t.b)), no };
  if (N.length < 3) return { up: 1, far: Infinity, no };
  const b = N.reduce((s, q) => s + q.c, 0) / N.length, r = N.reduce((s, q) => s + (q.n - no) * (q.c - b), 0);
  return { up: r > 0 === !down ? 1 : -1, far: Infinity, no };
}

function floorNo(texts) {
  for (const t of texts) { const q = t.n.match(/([1-3])(?:階|F)(?:平面|PLAN)/i); if (q) return +q[1]; }
  return 1;
}

/** 床の材料：図面に書いてあればそれ、「同仕様」や記入なしは種類ごとの標準 */
function floorFor(z) {
  if (z.floor && z.floor !== 'same') return z.floor;
  return DEFAULT_FLOOR[z.kind] || 'plain';
}

// ---------------------------------------------------------------- 窓・建具

function readOpenings(m, outAt, kindAt) {
  const out = [], kinds = new Map(m.zones.map((z) => [z.id, z.kind]));
  const store = (id) => ['shelf', 'counter', 'gap'].includes(kinds.get(id));
  const list = [...m.gaps].sort((a, b) => (a.end ? 1 : 0) - (b.end ? 1 : 0));
  for (const g of list) {
    const L = g.o === 'h' ? g.x1 - g.x0 : g.y1 - g.y0, T = g.o === 'h' ? g.y1 - g.y0 : g.x1 - g.x0, c = g.o === 'h' ? (g.y0 + g.y1) / 2 : (g.x0 + g.x1) / 2;
    const s = [-1, 1].map((d) => [0.2, 0.5, 0.8].filter((k) => (g.o === 'h' ? outAt(g.x0 + L * k, c + d * (T / 2 + 170)) : outAt(c + d * (T / 2 + 170), g.y0 + L * k))).length >= 2);
    const ext = s[0] !== s[1];
    let t = 'open';
    if (s[0] && s[1]) continue;
    if (g.doors.length) t = 'door';
    else if (g.fold) t = 'fold';
    else if (g.end) t = g.kind === 'track' && g.za !== g.zb && L < 2900 && (kinds.get(g.za) === 'closet') !== (kinds.get(g.zb) === 'closet') && !store(g.za) && !store(g.zb) ? 'slide' : null;
    else if (ext) t = g.lines >= 1 ? 'window' : 'open';
    else if (g.kind === 'track' && g.za !== g.zb && !store(g.za) && !store(g.zb)) t = 'slide';
    if (!t || (g.end && t !== 'fold' && t !== 'slide')) continue;
    if (t === 'open' && !ext && g.za === g.zb) continue; // 同じ部屋の中の壁の切れ目
    if (out.some((q) => q.o === g.o && (q.t !== 'open' || t === 'open') && Math.abs(q.c - c) < 230 && Math.min(q.b, g.o === 'h' ? g.x1 : g.y1) - Math.max(q.a, g.o === 'h' ? g.x0 : g.y0) > 0.5 * Math.min(L, q.b - q.a))) continue;
    const a = g.o === 'h' ? g.x0 : g.y0;
    out.push({ t, o: g.o, c, a, b: a + L, T, ext, side: s[0] ? -1 : 1, end: g.end, folds: g.folds || [], za: g.za, zb: g.zb, lines: g.lines });
  }
  // 壁の開口として見つからなかった窓（出窓や角の窓）：細い線が3本以上並ぶ所
  const wins = m.keep.filter((s) => s.win && !s.fam && s.b - s.a >= 500).sort((p, q) => q.b - q.a - (p.b - p.a));
  for (const s of wins) {
    const grp = wins.filter((t) => t.o === s.o && Math.abs(t.c - s.c) < 135 && Math.min(t.b, s.b) - Math.max(t.a, s.a) > 0.8 * (s.b - s.a));
    if (grp.length < 3) continue;
    const c0 = Math.min(...grp.map((t) => t.c)), c1 = Math.max(...grp.map((t) => t.c)), c = (c0 + c1) / 2;
    if (out.some((q) => q.o === s.o && Math.abs(q.c - c) < 300 && Math.min(q.b, s.b) - Math.max(q.a, s.a) > 0.3 * (s.b - s.a))) continue;
    const side = [-1, 1].map((d) => [0.2, 0.5, 0.8].filter((k) => { const v = s.a + (s.b - s.a) * k, u = c + d * ((c1 - c0) / 2 + 200); return s.o === 'h' ? outAt(v, u) : outAt(u, v); }).length >= 2);
    if (side[0] === side[1] || kindAt(...(s.o === 'h' ? [(s.a + s.b) / 2, c + (side[0] ? 200 : -200)] : [c + (side[0] ? 200 : -200), (s.a + s.b) / 2])) === 'bath') continue;
    out.push({ t: 'window', o: s.o, c, a: s.a, b: s.b, T: c1 - c0, ext: true, side: side[0] ? -1 : 1, end: false, folds: [], za: 0, zb: 0, lines: grp.length });
  }
  return out;
}

// ---------------------------------------------------------------- 塗る範囲を壁ぎわまで広げる

function growZones(m, openings, byId) {
  const { W, H, res, wall, inB } = m;
  const fill = m.map.slice(), block = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) { const z = fill[i] && byId.get(fill[i]); if (z && z.kind === 'gap') fill[i] = 0; }
  // 外に面した窓・玄関の開口は塗らない（白く抜ける）
  for (const q of openings) {
    if (!q.ext || q.end) continue;
    const [x0, y0, x1, y1] = q.o === 'h' ? [q.a, q.c - q.T / 2, q.b, q.c + q.T / 2] : [q.c - q.T / 2, q.a, q.c + q.T / 2, q.b];
    for (let y = Math.floor(y0 / res); y < y1 / res; y++) for (let x = Math.floor(x0 / res); x < x1 / res; x++) if (x >= 0 && y >= 0 && x < W && y < H) { block[y * W + x] = 1; fill[y * W + x] = 0; }
  }
  let front = [];
  for (let i = 0; i < W * H; i++) if (fill[i]) front.push(i);
  for (let r = 0; r < 15 && front.length; r++) {
    const next = [];
    for (const i of front) for (const j of [i - 1, i + 1, i - W, i + W]) {
      if (j < 0 || j >= W * H || fill[j] || wall[j] || block[j] || !inB[j]) continue;
      fill[j] = fill[i]; next.push(j);
    }
    front = next;
  }
  return fill;
}

// ---------------------------------------------------------------- 設備（かたまりの種類を決めて、手書きの記号に置きかえる）

/** 同じ所に2つ重なって読めた設備は、確かなほうだけ残す */
function noOverlap(F) {
  const rank = { toilet: 0, tub: 0, stove: 1, sink: 1, washer: 2, fridge: 2, basin: 3 }, A = (b) => (b.x1 - b.x0) * (b.y1 - b.y0), out = [];
  for (const f of [...F].sort((a, b) => (rank[a.t] ?? 4) - (rank[b.t] ?? 4))) {
    const over = out.some((q) => { const w = Math.min(f.box.x1, q.box.x1) - Math.max(f.box.x0, q.box.x0), h = Math.min(f.box.y1, q.box.y1) - Math.max(f.box.y0, q.box.y0); return w > 0 && h > 0 && w * h > 0.35 * Math.min(A(f.box), A(q.box)); });
    if (!over) out.push(f);
  }
  return out;
}

function fixturesOf(m, { at, kindAt, byId, rooms }) {
  const out = [];
  const wallAt = (x, y) => at(m.wall, x, y);
  const near = (c, set, r = 1300) => { let n = 0; for (let a = 0; a < 24; a++) for (const d of [300, 700, r]) { const k = kindAt((c.x0 + c.x1) / 2 + Math.cos(a * 0.2618) * d, (c.y0 + c.y1) / 2 + Math.sin(a * 0.2618) * d); if (k && set.has(k)) n++; } return n; };
  // すぐ近くの小さなかたまり（水栓・取っ手など）はひとつにまとめる
  const cs = m.clusters.map((c) => ({ x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1, lines: [...c.lines] }));
  for (let ch = true; ch;) {
    ch = false;
    for (let i = 0; i < cs.length && !ch; i++) for (let j = i + 1; j < cs.length && !ch; j++) {
      if (!hit(cs[i], cs[j], 70)) continue;
      const u = { x0: Math.min(cs[i].x0, cs[j].x0), y0: Math.min(cs[i].y0, cs[j].y0), x1: Math.max(cs[i].x1, cs[j].x1), y1: Math.max(cs[i].y1, cs[j].y1) };
      if (Math.max(u.x1 - u.x0, u.y1 - u.y0) > 1050 || Math.min(u.x1 - u.x0, u.y1 - u.y0) > 760) continue;
      Object.assign(cs[i], u); cs[i].lines.push(...cs[j].lines); cs.splice(j, 1); ch = true;
    }
  }
  const push = (t, b, r = 0) => { const q = { t, box: { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 }, r }; out.push(q); return q; };
  const bathOf = (c) => rooms.find((r) => r.kind === 'bath' && hit(r.box, c, 60));
  const tubs = new Map();
  for (const c of cs) {
    const w = c.x1 - c.x0, h = c.y1 - c.y0, lo = Math.max(w, h), sh = Math.min(w, h), k = kindAt((c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2);
    const bath = bathOf(c);
    if (bath) {
      const L = c.lines.filter((l) => l.n >= 6 && Math.max(l.box.x1 - l.box.x0, l.box.y1 - l.box.y0) >= 850 && Math.min(l.box.x1 - l.box.x0, l.box.y1 - l.box.y0) >= 380 && Math.min(l.box.x1 - l.box.x0, l.box.y1 - l.box.y0) <= 900);
      if (L.length) { const o = tubs.get(bath) || { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 }; for (const l of L) { o.x0 = Math.min(o.x0, l.box.x0); o.y0 = Math.min(o.y0, l.box.y0); o.x1 = Math.max(o.x1, l.box.x1); o.y1 = Math.max(o.y1, l.box.y1); } tubs.set(bath, o); }
      continue;
    }
    if (k === 'wc' || (!k && near(c, new Set(['wc']), 700) > 8)) { if (sh >= 260 && lo >= 420 && lo <= 1000 && !out.some((q) => q.t === 'toilet' && hit(q.box, c, 300))) toilet(c); continue; }
    const rings = circles(c.lines);
    const kitchen = near(c, LIVE), wet = near(c, WET);
    const fire = rings.some((p, i) => rings.some((q, j) => j > i && Math.max(p.r, q.r) < 1.7 * Math.min(p.r, q.r) && Math.hypot(p.x - q.x, p.y - q.y) > 170));
    if (fire && lo >= 420 && lo <= 900 && lo / sh < 1.55 && kitchen >= wet) push('stove', c, backOf(c, wallAt));
    else if (kitchen > wet && sh >= 330 && lo >= 450 && lo <= 1100) push('sink', c, backOf(c, wallAt));
    else if (sh >= 240 && lo >= 330 && lo <= 1000 && wet + near(c, new Set(['hall', 'corridor', 'entrance'])) > 0) push('basin', c, backOf(c, wallAt));
  }
  function toilet(c) {
    const w = c.x1 - c.x0, h = c.y1 - c.y0;
    const d = (dx, dy) => { const x = dx < 0 ? c.x0 : dx > 0 ? c.x1 : (c.x0 + c.x1) / 2, y = dy < 0 ? c.y0 : dy > 0 ? c.y1 : (c.y0 + c.y1) / 2; for (let r = 0; r < 900; r += 20) if (wallAt(x + dx * r, y + dy * r)) return r; return 900; };
    const r = w > h ? (d(-1, 0) <= d(1, 0) ? 270 : 90) : (d(0, -1) <= d(0, 1) ? 0 : 180);
    push('toilet', c, r);
  }
  for (const r of rooms) {
    if (r.kind === 'bath') {
      const b = r.box, w = b.x1 - b.x0, h = b.y1 - b.y0;
      let t = tubs.get(r);
      if (!t) {
        // 浴槽の線が見つからないときは、長い辺に沿って、ドアから遠い側に置く
        const door = m.doors.find((d) => hit({ x0: d.hx, y0: d.hy, x1: d.hx, y1: d.hy }, b, 200));
        const dx = door ? (door.hx + door.cx) / 2 : b.x1, dy = door ? (door.hy + door.cy) / 2 : b.y1, d = Math.min(760, Math.min(w, h) * 0.48);
        const sides = [['l', dx - b.x0], ['r', b.x1 - dx], ['t', dy - b.y0], ['b', b.y1 - dy]].filter(([s]) => (s === 'l' || s === 'r' ? h >= w * 0.9 : w >= h * 0.9)).sort((p, q) => q[1] - p[1]);
        const s = sides[0][0];
        t = s === 'l' ? { x0: b.x0 + 40, x1: b.x0 + d, y0: b.y0 + 50, y1: b.y1 - 50 } : s === 'r' ? { x0: b.x1 - d, x1: b.x1 - 40, y0: b.y0 + 50, y1: b.y1 - 50 } : s === 't' ? { y0: b.y0 + 40, y1: b.y0 + d, x0: b.x0 + 50, x1: b.x1 - 50 } : { y0: b.y1 - d, y1: b.y1 - 40, x0: b.x0 + 50, x1: b.x1 - 50 };
      }
      push('tub', t);
    }
    if (r.kind === 'wc' && !out.some((q) => q.t === 'toilet' && hit(q.box, r.box, -60))) {
      const b = r.box, w = b.x1 - b.x0, h = b.y1 - b.y0, door = m.doors.concat(m.gaps.filter((g) => !g.end).map((g) => ({ hx: g.x0, cx: g.x1, hy: g.y0, cy: g.y1 }))).filter((d) => hit({ x0: Math.min(d.hx, d.cx), x1: Math.max(d.hx, d.cx), y0: Math.min(d.hy, d.cy), y1: Math.max(d.hy, d.cy) }, b, 160))[0];
      const dx = door ? (door.hx + door.cx) / 2 : b.x1, dy = door ? (door.hy + door.cy) / 2 : b.y1, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
      if (w >= h) push('toilet', dx > cx ? { x0: b.x0 + 60, x1: b.x0 + 780, y0: cy - 200, y1: cy + 200 } : { x0: b.x1 - 780, x1: b.x1 - 60, y0: cy - 200, y1: cy + 200 }, dx > cx ? 270 : 90);
      else push('toilet', dy > cy ? { y0: b.y0 + 60, y1: b.y0 + 780, x0: cx - 200, x1: cx + 200 } : { y0: b.y1 - 780, y1: b.y1 - 60, x0: cx - 200, x1: cx + 200 }, dy > cy ? 0 : 180);
    }
  }
  // 冷蔵庫・洗濯機は字で書かれていることが多い
  for (const t of m.texts) {
    const f = /^(冷蔵庫|冷凍冷蔵庫|冷)$/.test(t.n) || /^冷蔵庫/.test(t.n), w = /^(洗濯機|洗濯パン|洗濯機パン|洗)$/.test(t.n) || /^洗濯機/.test(t.n);
    if (!f && !w) continue;
    const z = byId.get(at(m.map, t.cx, t.cy));
    if (!z || (f && !(LIVE.has(z.kind) || ['counter', 'pantry', 'shelf', 'closet'].includes(z.kind))) || out.some((q) => q.t === (f ? 'fridge' : 'washer') && hit(q.box, t, 900))) continue;
    push(f ? 'fridge' : 'washer', nudge(t.cx, t.cy, f ? 660 : 620, f ? 680 : 600, m, at));
  }
  // 洗濯機置場の破線の四角
  const D = m.strokes.dashed.filter((s) => s.b - s.a > 520 && s.b - s.a < 720 && s.o === 'h');
  for (const p of D) for (const q of D) if (q.c - p.c > 520 && q.c - p.c < 720 && Math.abs(p.a - q.a) < 40 && Math.abs(p.b - q.b) < 40) {
    const b = { x0: p.a, x1: p.b, y0: p.c, y1: q.c }, k = kindAt((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
    if ((k === 'utility' || k === 'sanitary') && !out.some((o) => hit(o.box, b, -40))) push('washer', b);
  }
  return out;
}

/** 台所の台：流しやコンロを囲む、いちばん近い線（または壁）の四角 */
function kitchenCounters(m, fixtures, rooms, at) {
  const F = fixtures.filter((f) => f.t === 'stove' || f.t === 'sink'), out = [];
  const S = m.keep.filter((s) => !s.fam);
  const groups = [];
  for (const f of F) {
    const c = [(f.box.x0 + f.box.x1) / 2, (f.box.y0 + f.box.y1) / 2];
    const g = groups.find((q) => q.some((p) => { const d = [(p.box.x0 + p.box.x1) / 2, (p.box.y0 + p.box.y1) / 2]; return (Math.abs(c[0] - d[0]) < 200 && Math.abs(c[1] - d[1]) < 2600) || (Math.abs(c[1] - d[1]) < 200 && Math.abs(c[0] - d[0]) < 2600); }));
    if (g) g.push(f); else groups.push([f]);
  }
  for (const g of groups) {
    const b = g.reduce((a, f) => ({ x0: Math.min(a.x0, f.box.x0), y0: Math.min(a.y0, f.box.y0), x1: Math.max(a.x1, f.box.x1), y1: Math.max(a.y1, f.box.y1) }), { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 });
    const find = (o, dir, from, a0, a1, max) => { // 線か壁までの位置
      let best = null;
      for (const s of S) if (s.o === o && (s.c - from) * dir > -190 && (s.c - from) * dir < max && Math.min(s.b, a1) - Math.max(s.a, a0) > 0.55 * (a1 - a0)) if (best === null || (s.c - best) * dir < 0) best = s.c;
      for (let r = 0; r < max; r += 10) { const u = from + dir * r, v = (a0 + a1) / 2; if (o === 'h' ? at(m.wall, v, u) : at(m.wall, u, v)) { if (best === null || (u - best) * dir < 0) best = u; break; } }
      return best;
    };
    const hor = b.x1 - b.x0 >= b.y1 - b.y0;
    let y0, y1, x0, x1;
    if (hor) { y0 = find('h', -1, b.y0, b.x0, b.x1, 420); y1 = find('h', 1, b.y1, b.x0, b.x1, 420); if (y0 === null || y1 === null) continue; x0 = find('v', -1, b.x0, y0, y1, 1300); x1 = find('v', 1, b.x1, y0, y1, 1300); if (x0 === null || x1 === null) continue; } else { x0 = find('v', -1, b.x0, b.y0, b.y1, 420); x1 = find('v', 1, b.x1, b.y0, b.y1, 420); if (x0 === null || x1 === null) continue; y0 = find('h', -1, b.y0, x0, x1, 1300); y1 = find('h', 1, b.y1, x0, x1, 1300); if (y0 === null || y1 === null) continue; }
    const w = x1 - x0, h = y1 - y0;
    if (Math.min(w, h) < 480 || Math.min(w, h) > 1250 || Math.max(w, h) > 4500) continue;
    out.push({ box: { x0, y0, x1, y1 }, o: hor ? 'h' : 'v' });
    for (const f of g) { const c = hor ? (f.box.y0 + f.box.y1) / 2 : (f.box.x0 + f.box.x1) / 2, m0 = hor ? (y0 + y1) / 2 : (x0 + x1) / 2; f.r = hor ? (c <= m0 ? 180 : 0) : (c <= m0 ? 90 : 270); }
  }
  return out;
}

/** 円の記号（コンロの火口など）。同じ中心のものは1つに数える */
function circles(lines) {
  const out = [];
  for (const l of lines) {
    const w = l.box.x1 - l.box.x0, h = l.box.y1 - l.box.y0;
    if (l.n < 8 || Math.abs(w - h) > 0.12 * Math.max(w, h) || w < 70 || w > 300) continue;
    const x = (l.box.x0 + l.box.x1) / 2, y = (l.box.y0 + l.box.y1) / 2;
    if (!out.some((c) => Math.hypot(c.x - x, c.y - y) < 60)) out.push({ x, y, r: w / 2 });
  }
  return out;
}

/** 設備の背中（壁に近い長い辺）の向き。0=上, 90=右, 180=下, 270=左 */
function backOf(c, wallAt) {
  const w = c.x1 - c.x0, h = c.y1 - c.y0, cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2;
  const d = (dx, dy, x, y) => { for (let r = 0; r < 1500; r += 20) if (wallAt(x + dx * r, y + dy * r)) return r; return 1500; };
  return w >= h ? (d(0, -1, cx, c.y0) <= d(0, 1, cx, c.y1) ? 0 : 180) : (d(-1, 0, c.x0, cy) <= d(1, 0, c.x1, cy) ? 270 : 90);
}

/** 四角を、壁や棚の線に重ならない位置へ少しずらす */
function nudge(cx, cy, w, h, m, at) {
  let best = null;
  for (let dy = -500; dy <= 500; dy += 50) for (let dx = -500; dx <= 500; dx += 50) {
    const x0 = cx + dx - w / 2, y0 = cy + dy - h / 2;
    let bad = 0, touch = 0;
    for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) if (at(m.wall, x0 + w * i / 6, y0 + h * j / 6) || !at(m.map, x0 + w * i / 6, y0 + h * j / 6)) bad++;
    if (bad > 2) continue;
    for (let i = 1; i < 6; i++) { if (at(m.wall, x0 + w * i / 6, y0 - 90)) touch++; if (at(m.wall, x0 + w * i / 6, y0 + h + 90)) touch++; if (at(m.wall, x0 - 90, y0 + h * i / 6)) touch++; if (at(m.wall, x0 + w + 90, y0 + h * i / 6)) touch++; }
    const s = touch * 90 - Math.hypot(dx, dy) - bad * 60;
    if (!best || s > best.s) best = { s, x0, y0 };
  }
  const x0 = best ? best.x0 : cx - w / 2, y0 = best ? best.y0 : cy - h / 2;
  return { x0, y0, x1: x0 + w, y1: y0 + h };
}
