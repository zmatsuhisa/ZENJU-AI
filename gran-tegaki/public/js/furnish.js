// 家具・庭木・車・部屋名の置き場所を決める。どれも「飾り」なので、画面で動かしたり消したりできる
import { sumTable } from './grid.js';
import { rng } from './pen.js';
import { viewBox } from './draw.js';

const C = 50; // 置き場所さがしの1ます = 50mm
const LIVING = new Set(['ldk', 'ld', 'living', 'dining']);

/** @returns {{ objs, labels, view }} */
export function decorate(D, { lang = 'en', furniture = true, trees = true, cars = true, road = 'auto', seed = 5 } = {}) {
  const g = makeGrid(D), r = rng(seed + Math.round(D.box.x1 - D.box.x0)), objs = [];
  // 名前（id）は「部屋の番号＋種類＋何個目か」。部屋を1つ直しても、ほかの部屋の家具の名前と形は変わらない
  const name = (list, at) => { const n = {}; for (const o of list) { n[o.t] = (n[o.t] || 0) + 1; o.id = `${at}:${o.t}${n[o.t]}`; } };
  if (furniture) for (const room of [...D.rooms].sort((a, b) => b.area - a.area)) { const n0 = objs.length; furnishRoom(D, g, room, objs, rng(seed * 977 + room.id)); name(objs.slice(n0), room.id); }
  const site = planSite(D, objs, r, { trees, cars, road });
  name(site.objs, 'out'); objs.push(...site.objs);
  const labels = placeLabels(D, g, objs, lang, site); labels.forEach((l, i) => { l.id = `n${l.room || 'out'}:${labels.slice(0, i).filter((q) => q.room === l.room).length}`; });
  return { objs, labels, view: site.view, site };
}

// ---------------------------------------------------------------- 置ける場所のます目

function makeGrid(D) {
  const k = C / D.res, w = Math.ceil(D.W / k), h = Math.ceil(D.H / k), id = new Uint16Array(w * h), wall = new Uint8Array(w * h), ng = new Uint8Array(w * h);
  const at = (a, x, y) => (x >= 0 && y >= 0 && x < D.W && y < D.H ? a[y * D.W + x] : 0);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = i * k, y = j * k, v = at(D.fill, x + 2, y + 2);
    let same = v, n = 0;
    for (const [a, b] of [[0, 0], [4, 0], [0, 4], [4, 4], [2, 2]]) { if (at(D.fill, x + a, y + b) !== v) same = 0; if (at(D.wall, x + a, y + b)) n++; }
    id[j * w + i] = same; wall[j * w + i] = n ? 1 : 0;
  }
  // 上下左右それぞれの向きで、すぐ後ろ（2ます以内）に壁があるか
  const back = [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([dx, dy]) => { const a = new Uint8Array(w * h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) for (let q = 1; q <= 2; q++) { const x = i + dx * q, y = j + dy * q; if (x >= 0 && y >= 0 && x < w && y < h && wall[y * w + x]) a[j * w + i] = 1; } return sumTable(w, h, (i) => a[i]); });
  const g = { w, h, id, wall, ng, back };
  g.block = (x0, y0, x1, y1, v = 1) => { for (let j = Math.max(0, Math.floor(y0 / C)); j < Math.min(h, Math.ceil(y1 / C)); j++) for (let i = Math.max(0, Math.floor(x0 / C)); i < Math.min(w, Math.ceil(x1 / C)); i++) ng[j * w + i] |= v; };
  // 1 = 絶対にあける所（扉が動く所・出入口・設備）、2 = できればあける所（人が通るゆとり）
  for (const d of D.doors) {
    const m = 60;
    g.block(Math.min(d.hx, d.cx, d.ox) - m, Math.min(d.hy, d.cy, d.oy) - m, Math.max(d.hx, d.cx, d.ox) + m, Math.max(d.hy, d.cy, d.oy) + m);
  }
  for (const q of D.openings) for (const v of [1, 2]) {
    if (q.t === 'open' && sameRoom(D, q)) continue; // 同じ部屋の中の、壁の切れ目
    const L = q.b - q.a, e = v === 1 ? (q.t === 'window' ? 0 : 330) : q.t === 'window' ? (L > 1500 ? 200 : 0) : q.t === 'fold' ? 560 : q.t === 'slide' ? 620 : 720;
    if (!e) continue;
    const t = q.T / 2 + e, pad = q.t === 'window' || v === 1 ? 0 : 60;
    if (q.o === 'h') g.block(q.a - pad, q.c - t, q.b + pad, q.c + t, v); else g.block(q.c - t, q.a - pad, q.c + t, q.b + pad, v);
  }
  for (const f of D.fixtures) for (const v of [1, 2]) { const m = v === 1 ? 60 : 350; g.block(f.box.x0 - m, f.box.y0 - m, f.box.x1 + m, f.box.y1 + m, v); }
  for (const c of D.counters) for (const v of [1, 2]) { const b = c.box, s = v === 1 ? 700 : 800, e = v === 1 ? 250 : 550, X = c.o === 'h' ? e : s, Y = c.o === 'h' ? s : e; g.block(b.x0 - X, b.y0 - Y, b.x1 + X, b.y1 + Y, v); }
  for (const t of D.stairs) for (const v of [1, 2]) { const e = v === 1 ? 500 : 750; if (t.o === 'h') g.block(t.a, t.c0 - e, t.b, t.c1 + e, v); else g.block(t.c0 - e, t.a, t.c1 + e, t.b, v); }
  return g;
}

const roomNo = (D, x, y) => { const i = Math.floor(x / D.res), j = Math.floor(y / D.res); return i >= 0 && j >= 0 && i < D.W && j < D.H ? D.fill[j * D.W + i] : 0; };
function sameRoom(D, q) {
  const e = q.T / 2 + 120;
  return [0.15, 0.5, 0.85].every((t) => { const v = q.a + (q.b - q.a) * t, a = q.o === 'h' ? roomNo(D, v, q.c - e) : roomNo(D, q.c - e, v), b = q.o === 'h' ? roomNo(D, v, q.c + e) : roomNo(D, q.c + e, v); return a && a === b; });
}

/** 部屋の中で w×d の四角を置ける所をすべて見て、点数のいちばん高い所を返す。rot は背中の向き。ゆとりが取れないときは、ゆとりなしでもう一度さがす */
function best(g, room, w, d, score, opt = {}) { return find(g, room, w, d, score, { ...opt, mask: 3 }) || (opt.strict ? null : find(g, room, w, d, score, { ...opt, mask: 1 })); }

function find(g, room, w, d, score, { rots = [0, 90, 180, 270], contact = 0, cw = w, step = 2, mask = 3 }) {
  const id = room.id, ok = sumTable(g.w, g.h, (i) => (g.id[i] === id && !(g.ng[i] & mask) ? 1 : 0));
  const b = room.box, i0 = Math.max(0, Math.floor(b.x0 / C)), i1 = Math.min(g.w, Math.ceil(b.x1 / C)), j0 = Math.max(0, Math.floor(b.y0 / C)), j1 = Math.min(g.h, Math.ceil(b.y1 / C));
  let top = null;
  for (const rot of rots) {
    const s = rot % 180 === 0, W = Math.round((s ? w : d) / C), H = Math.round((s ? d : w) / C), cc = Math.round((w - cw) / 2 / C), k = contact ? 1 : step;
    for (let j = j0; j + H <= j1; j += k) for (let i = i0; i + W <= i1; i += k) {
      if (ok(i, j, i + W, j + H) < W * H) continue;
      const up = g.back[0](i + (s ? cc : 0), j, i + W - (s ? cc : 0), j + 1), dn = g.back[2](i + (s ? cc : 0), j + H - 1, i + W - (s ? cc : 0), j + H);
      const rt = g.back[1](i + W - 1, j + (s ? 0 : cc), i + W, j + H - (s ? 0 : cc)), lt = g.back[3](i, j + (s ? 0 : cc), i + 1, j + H - (s ? 0 : cc));
      const lx = s ? W - 2 * cc : W, ly = s ? H : H - 2 * cc, e = [up / lx, rt / ly, dn / lx, lt / ly], t = e[rot / 90];
      if (t < contact) continue;
      const wallN = e[0] + e[1] + e[2] + e[3] - (contact ? t : 0); // ほかの辺が壁に付くほど大きい
      const x = (i + W / 2) * C, y = (j + H / 2) * C, v = score({ x, y, rot, t, wallN });
      if (v !== null && (!top || v > top.v)) top = { x, y, rot, v, soft: mask === 1 };
    }
  }
  return top;
}
/** 向き rot の四角の中の点 (u,v)（中心からのずれ。v は背中→前）を紙の座標に */
const local = (p, u, v) => { const a = p.rot * Math.PI / 180; return [p.x + u * Math.cos(a) - v * Math.sin(a), p.y + u * Math.sin(a) + v * Math.cos(a)]; };
const put = (objs, p, t, u, v, w, d, r = 0, more) => { const [x, y] = local(p, u, v), o = { t, x, y, w, d, r: (p.rot + r) % 360, ...more }; objs.push(o); return o; };
const mark = (g, p, w, d, pad = 150) => { const s = p.rot % 180 === 0, W = (s ? w : d) / 2 + pad, H = (s ? d : w) / 2 + pad; g.block(p.x - W, p.y - H, p.x + W, p.y + H); };

// ---------------------------------------------------------------- 部屋ごとの家具

function furnishRoom(D, g, room, objs, r) {
  const k = room.kind, A = room.area;
  const doorPts = [...D.doors.map((d) => [(d.hx + d.cx) / 2, (d.hy + d.cy) / 2]), ...D.openings.filter((q) => !q.ext && (q.t === 'slide' || (q.t === 'open' && !sameRoom(D, q)))).map((q) => (q.o === 'h' ? [(q.a + q.b) / 2, q.c] : [q.c, (q.a + q.b) / 2]))].filter(([x, y]) => x > room.box.x0 - 250 && x < room.box.x1 + 250 && y > room.box.y0 - 250 && y < room.box.y1 + 250);
  const far = (p) => (doorPts.length ? Math.min(...doorPts.map(([x, y]) => Math.hypot(p.x - x, p.y - y))) : 0);
  if (LIVING.has(k) && A > 9) {
    // 食卓：台所の近く
    const cn = [...D.counters.map((c) => c.box), ...D.rooms.filter((q) => q.kind === 'counter' && D.fixtures.some((f) => (f.t === 'sink' || f.t === 'stove') && f.box.x0 > q.box.x0 - 90 && f.box.x1 < q.box.x1 + 90 && f.box.y0 > q.box.y0 - 90 && f.box.y1 < q.box.y1 + 90)).map((q) => q.box)][0];
    const kc = cn ? [(cn.x0 + cn.x1) / 2, (cn.y0 + cn.y1) / 2] : null;
    const kd = (p) => (kc ? Math.hypot(p.x - kc[0], p.y - kc[1]) : 0);
    // 居間のセット：テレビ台・低い机・ソファ
    const living = () => {
      for (const [w, d] of A > 17 ? [[2300, 3300], [2100, 3000], [1900, 2700], [1700, 2500]] : [[1900, 2700], [1700, 2500]]) {
        const p = best(g, room, w, d, (q) => q.t * 2 + kd(q) / 2600 + far(q) / 4000, { contact: 0.92, cw: 1600 });
        if (!p) continue;
        const sf = d - 450 - 60, so = Math.min(2100, w);
        put(objs, p, 'rug', 0, d * 0.09, Math.min(so + 100, w), d * 0.5);
        put(objs, p, 'tv', 0, -d / 2 + 210, 1600, 400);
        put(objs, p, 'low', 0, d * 0.06, 1050, 520);
        put(objs, p, 'sofa', 0, d / 2 - 430, so, 850, 180);
        mark(g, p, w, d, 200); p.v0 = 0.3; return p;
      }
      const p = best(g, room, 1900, 1600, (q) => q.t * 2 + kd(q) / 3000 + far(q) / 5000, { contact: 0.92 });
      if (p) { put(objs, p, 'sofa', 0, -800 + 425, 1900, 850); put(objs, p, 'low', 0, 500, 950, 480); mark(g, p, 1900, 1600); }
      return p;
    };
    const dining = () => {
      for (const [w, n] of A > 17 ? [[1800, 2], [1600, 2], [1400, 2], [1200, 2]] : [[1400, 2], [1200, 2], [800, 1]]) {
        const W = w + 120, H = 800 + 2 * 470, p = best(g, room, W, H, (q) => -kd(q) / 1000 - (kc && Math.min(Math.abs(q.x - kc[0]), Math.abs(q.y - kc[1])) > 300 ? 0.35 : 0) - q.wallN * 0.25, { rots: [0, 90] });
        if (!p) continue;
        for (const s of [-1, 1]) for (let i = 0; i < n; i++) put(objs, p, 'chair', (i - (n - 1) / 2) * w / n, s * (400 + 130 + r() * 50), 430, 440, s < 0 ? 0 : 180);
        put(objs, p, 'table', 0, 0, w, 800); mark(g, p, W, H, 200); room.dining = p; return p;
      }
      return null;
    };
    const keep = g.ng.slice(), n0 = objs.length, tryIt = (order) => { g.ng.set(keep); objs.length = n0; room.living = room.dining = null; for (const f of order) { const p = f(); if (f === living) room.living = p; else room.dining = p; } return (room.living ? 2 + (room.living.v0 || 0) : 0) + (room.dining ? 2 : 0) - (room.living && room.living.soft ? 0.5 : 0) - (room.dining && room.dining.soft ? 0.5 : 0); };
    const a = tryIt([dining, living]); if (a < 4 && tryIt([living, dining]) <= a) tryIt([dining, living]);
    const pl = best(g, room, 590, 590, (q) => q.wallN + r() * 0.2, { rots: [0], strict: true });
    if (pl && pl.v > 1.5) put(objs, pl, 'plant', 0, 0, 560, 560);
  } else if (k === 'bed') {
    const p = best(g, room, 1500, 2050, (q) => q.t * 3 + far(q) / 2500 + q.wallN * 0.2, { contact: 0.95 }) || best(g, room, 1200, 2000, (q) => q.t * 3 + far(q) / 2500, { contact: 0.9 });
    if (p) { put(objs, p, 'bed', 0, 0, p.v && room.area > 8.5 ? 1500 : 1400, 2000); mark(g, p, 1500, 2050); }
    const pl = best(g, room, 530, 530, (q) => q.wallN, { rots: [0], strict: true });
    if (pl && pl.v > 1.6 && room.area > 9) put(objs, pl, 'plant', 0, 0, 500, 500);
  } else if (k === 'kids' || k === 'room') {
    const p = best(g, room, 1000, 2000, (q) => q.t * 2 + q.wallN * 2 + far(q) / 3500, { contact: 0.95 });
    if (p) { put(objs, p, 'bed', 0, 0, 980, 2000); mark(g, p, 1000, 2000, 60); }
    desk(g, room, objs, far);
  } else if (k === 'study' || k === 'nook') desk(g, room, objs, far, [1500, 1300, 1100, 900]);
  else if (k === 'tatami' && A > 4) {
    const p = best(g, room, 1900, 1700, (q) => -Math.hypot(q.x - (room.box.x0 + room.box.x1) / 2, q.y - (room.box.y0 + room.box.y1) / 2), { rots: [0] });
    if (p) { for (const s of [-1, 1]) for (const u of [-300, 300]) put(objs, p, 'zabuton', u, s * 600, 430, 430); put(objs, p, 'table', 0, 0, 1300, 750); }
  } else if ((k === 'deck' || k === 'terrace' || k === 'sunroom' || k === 'balcony') && A > 3.4) {
    const p = best(g, room, 1900, 1000, (q) => -Math.abs(q.wallN - 0.4) + far(q) / 9000 - Math.hypot(q.x - (room.box.x0 + room.box.x1) / 2, q.y - (room.box.y0 + room.box.y1) / 2) / 3000, { rots: [0, 90] }) || best(g, room, 1700, 800, () => 0, { rots: [0, 90] });
    if (p) { put(objs, p, 'chair', -660, 30, 470, 480, 280); put(objs, p, 'chair', 650, -40, 470, 480, 75); put(objs, p, 'round', 0, 0, 720, 720); mark(g, p, 1900, 1000); }
  }
}

function desk(g, room, objs, far, ws = [1100, 900]) {
  for (const w of ws) {
    const p = best(g, room, w, 1000, (q) => q.t * 2 + q.wallN + far(q) / 6000, { contact: 0.9 });
    if (!p) continue;
    put(objs, p, 'chair', w * 0.04, 240, 430, 430, 176); put(objs, p, 'desk', 0, -500 + 250, w, 500); mark(g, p, w, 1000, 60);
    return;
  }
}

// ---------------------------------------------------------------- 外まわり

function planSite(D, inner, r, { trees, cars, road: road0 }) {
  const objs = [], base = viewBox(D, 0), bw = base.x1 - base.x0, bh = base.y1 - base.y0;
  // 玄関の外側（ポーチがあれば、ポーチの開いている側）を道路側とみなす
  const at = (a, x, y) => { const i = Math.floor(x / D.res), j = Math.floor(y / D.res); return i >= 0 && j >= 0 && i < D.W && j < D.H ? a[j * D.W + i] : 0; };
  const kind = new Map(D.rooms.map((q) => [q.id, q])), roomAt = (x, y) => kind.get(at(D.fill, x, y)), OUT = new Set(['porch', 'terrace', 'deck', 'garden', 'garage', 'balcony']);
  const ent = D.doors.filter((d) => d.ext).map((d) => ({ d, x: (d.hx + d.cx) / 2, y: (d.hy + d.cy) / 2 }))[0];
  let auto = 'b', es0 = null;
  if (ent) {
    const N = [['t', 0, -1], ['b', 0, 1], ['l', -1, 0], ['r', 1, 0]], near = N.filter((n) => (ent.d.o === 'h' ? n[2] : n[1])).map((n) => [n[0], roomAt(ent.x + n[1] * 480, ent.y + n[2] * 480)]);
    const o = near.find(([, q]) => !q) || near.find(([, q]) => OUT.has(q.kind)) || near[0], porch = o[1];
    auto = o[0]; es0 = [ent.x, ent.y];
    if (porch) {
      const b = porch.box, open = (s) => { let n = 0, m = 0; const h = s === 't' || s === 'b', c = { t: b.y0 - 60, b: b.y1 + 60, l: b.x0 - 60, r: b.x1 + 60 }[s]; for (let v = h ? b.x0 : b.y0; v < (h ? b.x1 : b.y1); v += 60) { m++; let free = 1; for (const e of [0, 90, 180, 700]) { const q = c + (s === 't' || s === 'l' ? -e : e), x = h ? v : q, y = h ? q : v; if (at(D.wall, x, y) || (roomAt(x, y) && !OUT.has(roomAt(x, y).kind))) free = 0; } n += free; } return n / Math.max(1, m); };
      const list = ['b', 't', 'l', 'r'].map((s) => [s, open(s) + (s === auto ? 0.25 : 0)]).sort((p, q) => q[1] - p[1]);
      if (list[0][1] > 0.3) { auto = list[0][0]; if (auto !== o[0]) es0 = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; else es0 = [ent.x, ent.y]; }
    }
  }
  const side = road0 && 'tblr'.includes(road0) ? road0 : auto;
  const M = trees && D.floorNo === 1 ? 2300 : cars && D.floorNo === 1 ? 1500 : 1000, road = cars && D.floorNo === 1 ? 6700 : M, view = { x0: base.x0 - (side === 'l' ? road : M), y0: base.y0 - (side === 't' ? road : M), x1: base.x1 + (side === 'r' ? road : M), y1: base.y1 + (side === 'b' ? road : M) };
  const out = { objs, view, side, labels: [] };
  if (D.floorNo !== 1) return out;
  const hor = side === 'b' || side === 't';
  // (s:道路に沿う位置, t:建物から道路へ向かう深さ) で考える
  const edge = { b: base.y1, t: base.y0, r: base.x1, l: base.x0 }[side], dir = side === 'b' || side === 'r' ? 1 : -1;
  const P = (s, t) => (hor ? [s, edge + dir * t] : [edge + dir * t, s]);
  const s0 = hor ? view.x0 : view.y0, s1 = hor ? view.x1 : view.y1, b0 = hor ? base.x0 : base.y0, b1 = hor ? base.x1 : base.y1;
  const es = es0 ? (hor ? es0[0] : es0[1]) : (b0 + b1) / 2;
  const boxes = []; // 木を置かない所
  const no = (a, b, c, d) => { const p = P(a, c), q = P(b, d); boxes.push({ x0: Math.min(p[0], q[0]), y0: Math.min(p[1], q[1]), x1: Math.max(p[0], q[0]), y1: Math.max(p[1], q[1]) }); };
  if (cars) {
    const T = road - 820; // 道路の位置
    objs.push({ t: 'road', l: [...P(s0 + 150, T), ...P(s1 - 150, T)] });
    out.labels.push({ en: 'Road', ja: '道路', p: P(s0 + 1300, T + 440) });
    // 玄関から道路への通り道
    const pw = 620; no(es - pw, es + pw, -4000, T + 200);
    const sw = ent && Math.hypot(ent.x - es0[0], ent.y - es0[1]) < 1 && !roomAt(ent.x + (hor ? 0 : dir * 480), ent.y + (hor ? dir * 480 : 0)) ? ent.d.r + 60 : 0, n = Math.max(3, Math.round((T - 500 - sw) / 720));
    for (let i = 0; i < n; i++) { const [x, y] = P(es + (i % 2 ? 1 : -1) * 90 + (r() - 0.5) * 60, 420 + sw + i * (T - 600 - sw) / n); objs.push({ t: 'stone', x, y, w: 640 + r() * 90, d: 500, r: 0 }); }
    // 駐車場：広く空いている側に2台
    const right = b1 + M - es > es - (b0 - M), room = right ? s1 - 500 - (es + pw + 300) : es - pw - 300 - (s0 + 500), nc = room > 5700 ? 2 : room > 2700 ? 1 : 0;
    { const e = (right ? -1 : 1) * (hor ? 1080 : 560), w = hor ? 760 : 260; no(es + e - w, es + e + w, T * 0.62 - (hor ? 260 : 800), T * 0.62 + (hor ? 260 : 800)); }
    out.labels.push({ en: 'Approach', ja: 'アプローチ', p: P(es + (right ? -1 : 1) * (hor ? 1080 : 560), T * 0.62) });
    if (nc) {
      const c0 = right ? es + pw + 350 : es - pw - 350 - nc * 2700, c1 = c0 + nc * 2700, t0 = 560, t1 = T - 60;
      const lines = []; for (let i = 0; i <= nc; i++) lines.push([...P(c0 + i * 2700, t0), ...P(c0 + i * 2700, t1)]); lines.push([...P(c0, (t0 + t1) / 2), ...P(c1, (t0 + t1) / 2)]);
      objs.push({ t: 'joint', lines }); no(c0 - 250, c1 + 250, t0 - 200, T + 300);
      for (let i = 0; i < nc; i++) { const [x, y] = P(c0 + 1350 + 2700 * i + (r() - 0.5) * 160, t0 + 130 + 2225 + r() * 160); objs.push({ t: 'car', x, y, w: 1760, d: 4450, r: { b: 180, t: 0, r: 90, l: 270 }[side] + (r() - 0.5) * 5, c: i }); }
      out.labels.push({ en: 'Parking', ja: '駐車場', p: hor ? P(c0 + 1350, t1 - 230) : P(c0 + 225, t0 + 900) });
    }
  } else if (ent) no(es - 700, es + 700, -4000, 9000);
  if (!trees) return out;
  // 生垣：道路と反対側・両わき
  const H = 620, seg = (a, b, c, d) => objs.push({ t: 'hedge', l: [a, b, c, d], w: 560 + r() * 160 });
  const V = view;
  if (side !== 'l') { seg(V.x0 + H, V.y0 + 900 + r() * 900, V.x0 + H, V.y0 + (V.y1 - V.y0) * (0.42 + r() * 0.12)); boxes.push({ x0: V.x0, x1: V.x0 + H * 2, y0: V.y0, y1: V.y1 * 0.5 + V.y0 * 0.5 }); }
  if (side !== 'r') { seg(V.x1 - H, V.y0 + (V.y1 - V.y0) * (0.3 + r() * 0.1), V.x1 - H, V.y0 + (V.y1 - V.y0) * (0.72 + r() * 0.1)); boxes.push({ x0: V.x1 - H * 2, x1: V.x1, y0: V.y0 + (V.y1 - V.y0) * 0.3, y1: V.y0 + (V.y1 - V.y0) * 0.8 }); }
  if (side !== 't') { seg(V.x0 + (V.x1 - V.x0) * (0.24 + r() * 0.1), V.y0 + H, V.x0 + (V.x1 - V.x0) * (0.62 + r() * 0.1), V.y0 + H); boxes.push({ x0: V.x0 + (V.x1 - V.x0) * 0.2, x1: V.x0 + (V.x1 - V.x0) * 0.76, y0: V.y0, y1: V.y0 + H * 2 }); }
  // 木：建物に近い空き地に、大中小の3本を1組で
  const solid = (x, y, q) => { // 半径 q の丸が建物・部屋に当たるか
    for (let a = 0; a < 12; a++) for (const m of [0.5, 1]) { const i = Math.floor((x + Math.cos(a * 0.5236) * q * m) / D.res), j = Math.floor((y + Math.sin(a * 0.5236) * q * m) / D.res); if (i >= 0 && j >= 0 && i < D.W && j < D.H && (D.wall[j * D.W + i] || D.fill[j * D.W + i])) return true; }
    return false;
  };
  const T = [], e = (k) => (cars && side === k ? 960 : 60), free = (x, y, q, pad = 60) => x - q > V.x0 + e('l') && x + q < V.x1 - e('r') && y - q > V.y0 + e('t') && y + q < V.y1 - e('b') && !solid(x, y, q + 160) && !boxes.some((b) => x + q > b.x0 && x - q < b.x1 && y + q > b.y0 && y - q < b.y1) && !T.some((t) => Math.hypot(t.x - x, t.y - y) < t.q + q - pad);
  const want = D.rooms.filter((q) => ['deck', 'terrace', 'porch', 'ldk', 'ld', 'living', 'sunroom'].includes(q.kind)).map((q) => q.box);
  const near = (x, y) => Math.min(9000, ...want.map((b) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - y, 0, y - b.y1))));
  // 三方を家に囲まれた中庭には、まず1本
  const hitAt = (x, y) => at(D.wall, x, y) || at(D.fill, x, y), walled = (x, y) => [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => { for (let t = 200; t < 4600; t += 100) if (hitAt(x + a * t, y + b * t)) return true; return false; }).length;
  let yard = null;
  for (let y = D.box.y0; y < D.box.y1; y += 140) for (let x = D.box.x0; x < D.box.x1; x += 140) for (let q = yard ? yard.q + 40 : 520; q <= 960 && free(x, y, q); q += 40) { if (walled(x, y) < 3) break; yard = { x, y, q }; }
  if (yard) { T.push(yard); for (let i = 0, k = 0; i < 24 && k < 2; i++) { const q = 400 - k * 70, a = 1.1 + i * 0.7, x = yard.x + Math.cos(a) * (yard.q + q - 70), y = yard.y + Math.sin(a) * (yard.q + q - 70); if (free(x, y, q, 90)) { T.push({ x, y, q }); k++; } } }
  for (let c = 0; c < 6; c++) {
    let top = null;
    for (let i = 0; i < 260; i++) {
      const q = 620 + r() * 460, x = V.x0 + r() * (V.x1 - V.x0), y = V.y0 + r() * (V.y1 - V.y0);
      if (!free(x, y, q)) continue;
      const crowd = T.length ? Math.min(...T.map((t) => Math.hypot(t.x - x, t.y - y))) : 9000;
      if (crowd < 3200) continue;
      const v = q / 260 - near(x, y) / 1500 + Math.min(crowd, 8000) / 3500 + r();
      if (!top || v > top.v) top = { x, y, q, v };
    }
    if (!top) break;
    T.push(top); const a0 = r() * 6.28;
    let k = 0;
    for (let i = 0; i < 40 && k < 2; i++) { const q = k ? 330 + r() * 160 : 480 + r() * 200, a = a0 + i * 0.7, x = top.x + Math.cos(a) * (top.q + q - 70), y = top.y + Math.sin(a) * (top.q + q - 70); if (free(x, y, q, 90)) { T.push({ x, y, q }); k++; } }
  }
  for (const t of T.sort((a, b) => a.q - b.q)) objs.push({ t: 'tree', x: t.x, y: t.y, w: t.q * 2, d: t.q * 2, r: 0 });
  return out;
}

// ---------------------------------------------------------------- 部屋名

const EN = { ldk: 'LDK', ld: 'LD', living: 'Liv', dining: 'Din', kitchen: 'Kit' };

function placeLabels(D, g, objs, lang, site) {
  const occ = new Uint8Array(g.w * g.h), out = [];
  const cover = (x0, y0, x1, y1) => { for (let j = Math.max(0, Math.floor(y0 / C)); j < Math.min(g.h, Math.ceil(y1 / C)); j++) for (let i = Math.max(0, Math.floor(x0 / C)); i < Math.min(g.w, Math.ceil(x1 / C)); i++) occ[j * g.w + i] = 1; };
  for (const o of objs) if (o.w && !['rug', 'tree', 'car', 'stone'].includes(o.t)) { const s = Math.abs(Math.cos((o.r || 0) * Math.PI / 180)) > 0.7, w = (s ? o.w : o.d) / 2, d = (s ? o.d : o.w) / 2; cover(o.x - w, o.y - d, o.x + w, o.y + d); }
  for (const f of D.fixtures) cover(f.box.x0 - 30, f.box.y0 - 30, f.box.x1 + 30, f.box.y1 + 30);
  for (const c of D.counters) cover(c.box.x0, c.box.y0, c.box.x1, c.box.y1);
  for (const d of D.doors) cover(Math.min(d.hx, d.ox) - 40, Math.min(d.hy, d.oy) - 40, Math.max(d.hx, d.ox) + 40, Math.max(d.hy, d.oy) + 40);
  for (const t of D.stairs) { if (t.o === 'h') cover(t.a, t.c0 - 40, t.b, t.c1 + 40); else cover(t.c0 - 40, t.a, t.c1 + 40, t.b); }
  const width = (s, h) => Math.max(...s.split('\n').map((q) => [...q].reduce((a, c) => a + (c.charCodeAt(0) > 255 ? 1 : 0.62), 0))) * h;
  const place = (room, s, x, y, pull = 1) => {
    const id = room.id, sum = sumTable(g.w, g.h, (i) => (g.id[i] === id && !occ[i] ? 1 : 0)), lines = s.split('\n').length;
    for (const h of [290, 250, 215, 180, 150]) {
      const w = Math.ceil((width(s, h) + 60) / C), H = Math.ceil((h * lines * 1.12 + 40) / C), b = room.box;
      let top = null;
      for (let j = Math.floor(b.y0 / C); j + H <= b.y1 / C + 1; j++) for (let i = Math.floor(b.x0 / C); i + w <= b.x1 / C + 1; i++) {
        if (sum(i, j, i + w, j + H) < w * H) continue;
        const cx = (i + w / 2) * C, cy = (j + H / 2) * C, v = Math.hypot(cx - x, cy - y) * pull;
        if (!top || v < top.v) top = { v, cx, cy };
      }
      if (top) { cover(top.cx - w * C / 2, top.cy - H * C / 2, top.cx + w * C / 2, top.cy + H * C / 2); out.push({ s, x: top.cx, y: top.cy, h, room: id, halo: room.kind === 'closet' || room.kind === 'void' }); return true; }
    }
    return false;
  };
  /** 階段の「UP」「DN」：矢印の出る側のすぐ外に書く。空いていなければ、1段目の上に書く */
  const step = (r, t, s) => {
    const h = 200, w = width(s, h) + 40, m = (t.a + t.b) / 2, e = t.up === -1 ? 1 : -1, from = t.up === -1 ? t.c1 : t.c0, half = t.o === 'h' ? h / 2 : w / 2, at = (c, v) => (t.o === 'h' ? [v, c] : [c, v]);
    const free = ([x, y]) => { for (let j = Math.floor((y - h / 2) / C); j <= (y + h / 2) / C; j++) for (let i = Math.floor((x - w / 2) / C); i <= (x + w / 2) / C; i++) { const k = j * g.w + i; if (g.wall[k] || occ[k]) return false; } return true; };
    const p = [0, -0.25, 0.25].map((q) => at(from + e * (half + 90), m + q * (t.b - t.a))).find(free), [x, y] = p || at(from - e * (half + 40), t.a + (t.b - t.a) * 0.22);
    cover(x - w / 2, y - h / 2, x + w / 2, y + h / 2); out.push({ s, x, y, h, room: r.id, halo: !p });
  };
  for (const r of [...D.rooms].sort((a, b) => a.area - b.area)) {
    if (!r.label && !['deck', 'terrace'].includes(r.kind)) continue;
    if (r.kind === 'stairs') {
      // いちばん近い段をさがす（「階段」の字が踊り場にあることもある）。折り返しなら、始まりの段に書く
      const gap = (q) => { const [x0, x1, y0, y1] = q.o === 'h' ? [q.a, q.b, q.c0, q.c1] : [q.c0, q.c1, q.a, q.b]; return Math.hypot(Math.max(0, x0 - r.box.x1, r.box.x0 - x1), Math.max(0, y0 - r.box.y1, r.box.y0 - y1)); };
      let t = [...D.stairs].sort((p, q) => gap(p) - gap(q))[0]; if (t && gap(t) > 400) t = null; if (t && t.prev !== undefined) t = D.stairs[t.prev];
      const s = D.floorNo === 1 ? 'UP' : 'DN'; if (t) step(r, t, s); else place(r, s, (r.box.x0 + r.box.x1) / 2, (r.box.y0 + r.box.y1) / 2); continue;
    }
    const cx = r.label ? r.label.x : (r.box.x0 + r.box.x1) / 2, cy = r.label ? r.label.y : (r.box.y0 + r.box.y1) / 2;
    if (lang === 'en') {
      if (LIVING.has(r.kind)) {
        // 食卓と居間のそばに、それぞれの名前を書く
        if (r.living) place(r, 'Liv', r.living.x, r.living.y); if (r.dining) place(r, 'Din', r.dining.x, r.dining.y);
        if (r.kind === 'ldk' && D.counters[0]) { const b = D.counters[0].box; place(r, 'Kit', (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2); }
        if (!r.living && !r.dining) place(r, EN[r.kind], cx, cy);
        continue;
      }
      const s = r.label ? (r.label.en || '').replace(/\s*[①-⑳]$/, '') : r.kind === 'deck' ? 'DECK' : 'TERRACE';
      if (s) place(r, s, cx, cy);
    } else {
      let s = r.label ? r.label.ja.replace(/^(\D+?)\d+$/, '$1') : r.kind === 'deck' ? 'デッキ' : 'テラス';
      if (r.label && r.label.jo && r.area > 4) s += `\n${r.label.jo}帖`;
      place(r, s, cx, cy);
    }
  }
  if (site) for (const l of site.labels) out.push({ s: lang === 'en' ? l.en : l.ja, x: l.p[0], y: l.p[1], h: 290 });
  return out;
}
