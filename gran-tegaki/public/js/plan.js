// 平面図を読み取って「壁・開口・部屋・設備・棚・建具・階段」に分ける。座標は実寸 mm（用紙の左上が原点）
import { MM, readScale, pickWalls, notWall, findGaps, loneWalls } from './walls.js';
import { components, dilate, close } from './grid.js';
import { toStrokes, arcOf, families, tagBoxes, bboxOf, hit, inside } from './strokes.js';
import { norm, roomName, floorOf, DEFAULT_FLOOR, OUTDOOR } from './dict.js';

const RES = 10; // 1ます = 10mm

/** 文字を実寸の座標にする */
export function placeTexts(texts, mm) {
  return texts.map((t) => {
    const r = t.a * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), w = t.w * mm, h = t.h * mm, x = t.x * mm, y = t.y * mm;
    const xs = [x, x + c * w, x + s * h, x + c * w + s * h], ys = [y, y + s * w, y - c * h, y + s * w - c * h];
    const b = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    return { s: t.s, n: norm(t.s), a: t.a, h, hp: t.h, ...b, cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2 };
  });
}

export function analyzePlan(sh, opt = {}) {
  const scale = opt.scale || readScale(sh.texts) || 50;
  const mm = MM * scale, res = RES, k = mm / res;
  const W = Math.ceil(sh.w * k) + 1, H = Math.ceil(sh.h * k) + 1;
  const f = { W, H, k, res };
  const allTexts = placeTexts(sh.texts, mm);
  // 太い線で描かれた札（文字入りの小さな四角）は壁ではない
  const tagged = (l) => l.closed && l.p.length === 10 && tagBoxes([{ box: bboxOf(l.p.map((v) => v * mm)) }], allTexts, mm).length > 0;
  const B = pickWalls(sh.lines, f, tagged);
  if (!B) return { ok: false, scale, reason: 'nowall' };
  const lone = loneWalls(B, f, allTexts), wall = lone ? lone.wall : B.wall; // 建物につながらない目隠し壁も、壁として描く
  const box = { x0: B.box.x0 * res, y0: B.box.y0 * res, x1: (B.box.x1 + 1) * res, y1: (B.box.y1 + 1) * res };
  if (lone) for (const q of lone.list) { box.x0 = Math.min(box.x0, q.x0); box.y0 = Math.min(box.y0, q.y0); box.x1 = Math.max(box.x1, q.x1); box.y1 = Math.max(box.y1, q.y1); }
  const roi = { x0: box.x0 - 4600, y0: box.y0 - 4600, x1: box.x1 + 4600, y1: box.y1 + 4600 };
  const texts = allTexts.filter((t) => hit(t, roi));
  const G = { W, H, res, wall, box, main: B.wall }; // main：建物本体の壁だけ（家の中と外は、これで分ける）
  G.at = (m, x, y) => { const i = Math.floor(x / res), j = Math.floor(y / res); return i >= 0 && j >= 0 && i < W && j < H ? m[j * W + i] : 0; };

  const pool = collect(sh, B, G, mm, roi);
  const sorted = sortShapes(pool, G, texts, mm);
  G.inB = footprint(G, []);
  const stairs = findStairs(pool, G, mm);
  let clusters = findFixtures(pool, G);
  const st = toStrokes(pool.filter((l) => !l.drop), mm);
  const gaps = findGaps(B.wall, W, H, res, { ends: true }).map((g) => ({ o: g.o, end: !!g.end, x0: g.x0 * res, y0: g.y0 * res, x1: (g.x1 + 1) * res, y1: (g.y1 + 1) * res }));
  const doors = readDoors(sorted.arcs, st, G);
  const { keep, fam } = pickStrokes(st, G, texts, sorted.dots, gaps, mm);
  G.inB = footprint(G, keep.filter((s) => s.onWall && s.b - s.a <= 6600));
  clusters = clusters.filter((c) => G.at(G.inB, (c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2));
  const z = zones(G, gaps, keep, texts, st, doors, clusters, stairs);
  const m = { ok: true, scale, mm, res, W, H, box, wall, lw: B.lw, thick: B.t, texts, gaps, doors, tags: sorted.tags, fam, strokes: st, keep, clusters, stairs, inB: G.inB, ...z };
  classify(m, G, pool);
  return m;
}

// ---------------------------------------------------------------- 線を集める

function collect(sh, B, G, mm, roi) {
  const { W, H, res } = G;
  G.wallD = dilate(G.wall, W, H, 2);
  G.wallN = dilate(G.wall, W, H, 9);
  const pool = [];
  for (const l of sh.lines) {
    if (Math.max(l.c[0], l.c[1], l.c[2]) > 140) continue; // 赤などの色の線＝注記
    if (Math.abs(l.lw - B.lw) < 0.02 && !notWall(l, mm)) continue;
    const p = l.p.map((v) => v * mm), b = bboxOf(p);
    if (!hit(b, roi)) continue;
    const q = { p, box: b, closed: l.closed, i: l.i, n: p.length / 2 };
    // 壁の中の線（柱の×・断熱材の模様）は、塗りつぶすので使わない
    if (mostly(p, (x, y) => G.at(G.wallD, x, y), res) > 0.85) continue;
    pool.push(q);
  }
  return pool;
}

function sortShapes(pool, G, texts, mm) {
  const dots = [], circles = [], rects = [], arcs = [];
  for (const l of pool) {
    const w = l.box.x1 - l.box.x0, h = l.box.y1 - l.box.y0;
    if (l.closed && l.n >= 10 && Math.abs(w - h) < Math.max(4, w * 0.06)) {
      const c = { x: (l.box.x0 + l.box.x1) / 2, y: (l.box.y0 + l.box.y1) / 2, r: w / 2, l };
      if (c.r <= 1.2 * mm) { dots.push(c); l.drop = 'dot'; } else circles.push(c);
    } else if (l.closed && l.n === 5 && w > 1 && h > 1) rects.push(l);
    else if (l.n >= 6 && !l.closed) {
      const a = arcOf(l.p);
      // ドアの開きの円弧：丁番（中心）が壁ぎわにある
      if (a && a.r >= 240 && a.r <= 1400 && Math.abs(a.sweep) > 1.15 && Math.abs(a.sweep) < 1.75 && G.at(G.wallN, a.cx, a.cy)) { arcs.push({ ...a, p: l.p, box: l.box }); l.drop = 'arc'; }
    }
  }
  const tags = tagBoxes([...circles.map((c) => ({ box: c.l.box, circle: true })), ...rects.map((l) => ({ box: l.box }))], texts, mm);
  for (const l of pool) if (!l.drop && tags.some((t) => inside(l.box, t, 6))) l.drop = 'tag';
  return { dots, arcs, tags };
}

/** 建物の中（外から、壁のとぎれと窓の線をふさいでも入れない所） */
function footprint({ main: wall, W, H, res }, lines) {
  const b = wall.slice();
  for (const g of findGaps(wall, W, H, res, { max: 4700, ends: true })) for (let y = g.y0; y <= g.y1; y++) for (let x = g.x0; x <= g.x1; x++) b[y * W + x] = 1;
  for (const s of lines) {
    const c = Math.floor(s.c / res);
    for (let t = Math.max(0, Math.floor(s.a / res) - 1); t <= Math.floor(s.b / res) + 1; t++) { const i = s.o === 'h' ? c * W + t : t * W + c; if (i >= 0 && i < W * H) b[i] = 1; }
  }
  const { label, comps } = components(W, H, (i) => !b[i]);
  const outer = new Set(comps.filter((c) => c.edge).map((c) => c.id));
  const out = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) out[i] = b[i] || !outer.has(label[i]) ? 1 : 0;
  return out;
}

/** 開き戸：円弧の中心が丁番。閉じた位置（壁の並び）と開いた位置を見分ける */
function readDoors(arcs, st, G) {
  const S = [...st.h, ...st.v];
  return arcs.map((a) => {
    const n = a.p.length, E = [[a.p[0], a.p[1]], [a.p[n - 2], a.p[n - 1]]];
    const sc = E.map(([x, y]) => {
      const ux = (x - a.cx) / a.r, uy = (y - a.cy) / a.r;
      let v = 0;
      const near = (px, py) => [0, -40, 40, -80, 80].some((q) => G.at(G.wall, px - uy * q, py + ux * q));
      for (const d of [40, 80, 120]) if (near(x + ux * d, y + uy * d)) v += 1; // 先に壁（受け側の枠）がある
      for (const d of [40, 80, 120]) if (near(a.cx - ux * d, a.cy - uy * d)) v += 0.6; // 丁番の後ろにも壁が続く
      // 閉じた位置の線の上には壁がない（壁に沿って開いた扉は、すぐ横がずっと壁）
      let side = 0;
      for (const t of [0.25, 0.5, 0.75]) if (near(a.cx + ux * a.r * t, a.cy + uy * a.r * t)) side++;
      v -= side * 0.8;
      const o = Math.abs(ux) > Math.abs(uy) ? 'h' : 'v', c = o === 'h' ? a.cy : a.cx, p = o === 'h' ? Math.min(a.cx, x) : Math.min(a.cy, y), q = p + a.r;
      const leaf = S.filter((s) => s.o === o && Math.abs(s.c - c) < 60 && Math.min(s.b, q) - Math.max(s.a, p) > 0.7 * a.r).length;
      return { v: v - Math.min(3, leaf) * 0.7, x, y, o, leaf };
    });
    const [cl, op] = sc[0].v >= sc[1].v ? sc : [sc[1], sc[0]];
    const d = { hx: a.cx, hy: a.cy, r: a.r, cx: cl.x, cy: cl.y, ox: op.x, oy: op.y, o: cl.o };
    for (const s of S) if (s.o === op.o && Math.abs(s.c - (op.o === 'h' ? a.cy : a.cx)) < 62 && Math.min(s.b, Math.max(op.o === 'h' ? a.cx : a.cy, op.o === 'h' ? op.x : op.y)) - Math.max(s.a, Math.min(op.o === 'h' ? a.cx : a.cy, op.o === 'h' ? op.x : op.y)) > 0.7 * (s.b - s.a) && s.b - s.a > 0.6 * a.r) s.leaf = true;
    return d;
  });
}

/** 階段：長さと端のそろった線が、段の幅（18〜30cm）で4本以上並ぶ所 */
function findStairs(pool, G, mm) {
  const src = pool.filter((l) => !l.drop && l.n <= 5);
  const st = toStrokes(src, mm), out = [];
  for (const o of ['h', 'v']) {
    const S = st[o].filter((s) => s.b - s.a >= 550 && s.b - s.a <= 1250);
    for (const g of families(S, o, { min: 180, max: 300, tol: 6, count: 4 })) {
      const M = [...g.members].sort((p, q) => p.c - q.c);
      // 段の両はし：2本以上がそろう、いちばん外の位置。字の下で切れた線や、床のふちまで伸びた線も仲間に入れる
      const far = (k, d) => M.map((s) => s[k]).sort((p, q) => d * (p - q)).find((v) => M.filter((s) => Math.abs(s[k] - v) < 25).length > 1);
      const a = far('a', 1), b = far('b', -1), same = M.filter((s) => a < b && s.a > a - 160 && s.b < b + 160 && Math.min(s.b, b) - Math.max(s.a, a) > 0.7 * (b - a));
      if (same.length < 4 || same.length < M.length * 0.7) continue;
      const c0 = same[0].c, c1 = same[same.length - 1].c, x = (a + b) / 2, y = (c0 + c1) / 2;
      if (!G.at(G.inB, o === 'h' ? x : y, o === 'h' ? y : x)) continue;
      out.push({ o, c0, c1, a, b, pitch: g.pitch, n: same.length, cs: same.map((s) => s.c) });
      for (const s of same) for (const i of s.src) if (src[i].n === 2) src[i].drop = 'step';
    }
  }
  for (const t of out) t.fan = findWinders(t, src, G);
  return out;
}

/** 折り返し階段：同じ向きの段が、すきまをあけて隣りあう組 [番号, 番号] */
export function turnPairs(S) {
  const out = [], used = new Set();
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
    const t = S[i], u = S[j]; if (t.o !== u.o || used.has(i) || used.has(j)) continue;
    const gap = Math.max(t.a, u.a) - Math.min(t.b, u.b), over = Math.min(t.c1, u.c1) - Math.max(t.c0, u.c0);
    if (gap > -60 && gap < 700 && over > 0.5 * Math.min(t.c1 - t.c0, u.c1 - u.c0)) { out.push([i, j]); used.add(i); used.add(j); }
  }
  return out;
}

/** 曲がり階段：階段の角のそばから、外がわへ扇のように広がる線 */
function findWinders(t, src, G) {
  for (const [c, d] of [[t.c0, -1], [t.c1, 1]]) for (const v of [t.a, t.b]) {
    const L = [];
    for (const l of src) {
      if (l.drop || l.n !== 2) continue;
      let p = l.p; const cv = (i) => (t.o === 'h' ? [p[i + 1], p[i]] : [p[i], p[i + 1]]), off = (i) => { const [x, y] = cv(i); return Math.hypot(x - c, y - v); };
      if (off(0) > off(2)) p = [p[2], p[3], p[0], p[1]];
      const w = p[2] - p[0], h = p[3] - p[1], len = Math.hypot(w, h);
      if (off(0) > 200 || len < 450 || len > 1500 || (cv(2)[0] - c) * d < 100) continue;
      L.push({ l, p, w, h, len, slant: Math.min(Math.abs(w), Math.abs(h)) > 0.12 * len });
    }
    if (L.filter((q) => q.slant).length < 2) continue;
    return L.map((q) => {
      q.l.drop = 'step';
      for (let s = 10; s <= 170; s += 10) if (G.at(G.wall, q.p[2] + q.w / q.len * s, q.p[3] + q.h / q.len * s)) return [q.p[0], q.p[1], q.p[2] + q.w / q.len * s, q.p[3] + q.h / q.len * s]; // 手すりの手前で止まる線は、壁までのばす
      return q.p;
    });
  }
  return [];
}

// ---------------------------------------------------------------- 設備（浴槽・便器・流し・コンロ）

function findFixtures(pool, G) {
  const seeds = pool.filter((l) => !l.drop && isCurvy(l)).map((l) => ({ ...l.box, lines: [l] }));
  // 細切れの線が端どうしでつながった記号も、ひとつの設備とみなす
  const small = pool.filter((l) => !l.drop && Math.max(l.box.x1 - l.box.x0, l.box.y1 - l.box.y0) <= 900);
  const par = small.map((_, i) => i), find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
  const cell = new Map();
  small.forEach((l, i) => {
    for (const [x, y] of endsOf(l)) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const key = (Math.round(x / 4) + a) * 100003 + Math.round(y / 4) + b;
      if (!a && !b) { const o = cell.get(key); if (o === undefined) cell.set(key, i); else par[find(i)] = find(o); } else { const o = cell.get(key); if (o !== undefined) par[find(i)] = find(o); }
    }
  });
  const grp = new Map();
  small.forEach((l, i) => { const r = find(i); if (!grp.has(r)) grp.set(r, []); grp.get(r).push(l); });
  for (const ls of grp.values()) {
    if (ls.length < 24) continue;
    const b = ls.reduce((a, l) => ({ x0: Math.min(a.x0, l.box.x0), y0: Math.min(a.y0, l.box.y0), x1: Math.max(a.x1, l.box.x1), y1: Math.max(a.y1, l.box.y1) }), { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 });
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    if (Math.max(w, h) >= 120 && Math.max(w, h) <= 1900 && Math.min(w, h) >= 60) seeds.push({ ...b, lines: ls });
  }
  let cs = seeds;
  for (let ch = true; ch;) {
    ch = false;
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
      const a = cs[i], b = cs[j];
      if (!hit(a, b, 22)) continue;
      grow(a, b); a.lines = [...new Set([...a.lines, ...b.lines])]; cs.splice(j, 1); ch = true; j--;
    }
  }
  const huge = (c) => Math.max(c.x1 - c.x0, c.y1 - c.y0) > 1850 || Math.min(c.x1 - c.x0, c.y1 - c.y0) > 1060;
  const again = [];
  for (const c of cs) if (huge(c)) {
    // 階段やユニットバスの枠までつながったもの：曲線だけを取り出す
    c.big = true;
    const cur = c.lines.filter(isCurvy).map((l) => ({ ...l.box, lines: [l], solo: true }));
    for (let ch = true; ch;) { ch = false; for (let i = 0; i < cur.length; i++) for (let j = i + 1; j < cur.length; j++) if (hit(cur[i], cur[j], 5)) { grow(cur[i], cur[j]); cur[i].lines.push(...cur[j].lines); cur.splice(j, 1); ch = true; j--; } }
    again.push(...cur.filter((q) => !huge(q)));
  }
  cs = [...cs.filter((c) => !c.big), ...again];
  for (const c of cs) for (const l of c.lines) l.drop = 'fixture';
  for (const c of cs) {
    for (let ch = !c.solo; ch;) {
      ch = false;
      const E = c.lines.length < 400 ? c.lines.flatMap(endsOf) : [];
      for (const l of pool) {
        if (l.drop) continue;
        const w = l.box.x1 - l.box.x0, h = l.box.y1 - l.box.y0;
        let ok = inside(l.box, c, 14);
        if (!ok && Math.max(w, h) <= 1100 && hit(l.box, c, 6)) {
          const nx = grow({ ...c }, l.box);
          if (Math.max(nx.x1 - nx.x0, nx.y1 - nx.y0) <= 1750 && Math.min(nx.x1 - nx.x0, nx.y1 - nx.y0) <= 1000) ok = endsOf(l).some(([x, y]) => E.some(([u, v]) => Math.abs(u - x) < 4 && Math.abs(v - y) < 4));
        }
        if (!ok) continue;
        l.drop = 'fixture'; c.lines.push(l); grow(c, l.box); ch = true;
      }
    }
  }
  return cs.filter((c) => {
    const w = c.x1 - c.x0, h = c.y1 - c.y0;
    return Math.max(w, h) >= 110 && Math.max(w, h) <= 2100 && Math.min(w, h) >= 40 && G.at(G.inB, (c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2) === 1;
  });
}
const endsOf = (l) => [[l.p[0], l.p[1]], [l.p[l.p.length - 2], l.p[l.p.length - 1]]];
const grow = (a, b) => { a.x0 = Math.min(a.x0, b.x0); a.y0 = Math.min(a.y0, b.y0); a.x1 = Math.max(a.x1, b.x1); a.y1 = Math.max(a.y1, b.y1); return a; };

function isCurvy(l) {
  const p = l.p;
  if (l.n < 5) return false;
  let sl = 0, dir = 0, prev = null, turn = 0;
  for (let i = 2; i < p.length; i += 2) {
    const dx = p[i] - p[i - 2], dy = p[i + 1] - p[i - 1];
    if (Math.min(Math.abs(dx), Math.abs(dy)) > 0.4) sl++;
    const a = Math.atan2(dy, dx);
    if (prev !== null) { let t = a - prev; if (t > Math.PI) t -= 2 * Math.PI; if (t < -Math.PI) t += 2 * Math.PI; turn += Math.abs(t); if (Math.abs(t) < 0.9) dir++; }
    prev = a;
  }
  return sl >= 3 && dir >= 3 && turn > 0.6;
}

/** 線の長さのうち、条件に合う所を通る割合 */
function mostly(p, test, step) {
  let n = 0, a = 0;
  for (let i = 2; i < p.length; i += 2) {
    const L = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]), m = Math.max(1, Math.ceil(L / step));
    for (let q = 0; q <= m; q++) { const t = q / m; n++; if (test(p[i - 2] + (p[i] - p[i - 2]) * t, p[i - 1] + (p[i + 1] - p[i - 1]) * t)) a++; }
  }
  return n ? a / n : 0;
}

// ---------------------------------------------------------------- 残す線（棚・台・段差・建具のみぞ）を選ぶ

function pickStrokes(st, G, texts, dots, gaps, mm) {
  const { W, H, res, wall } = G;
  const all = [...st.h, ...st.v];
  const inWall = (s) => {
    let n = 0, m = 0;
    for (let t = s.a; t <= s.b; t += res) { m++; if (s.o === 'h' ? G.at(G.wallD, t, s.c) : G.at(G.wallD, s.c, t)) n++; }
    return n / Math.max(1, m) > 0.8;
  };
  for (const s of all) {
    s.k = '';
    if (s.b - s.a < 60) { s.k = 'tiny'; continue; }
    if (inWall(s)) { s.k = 'wall'; continue; }
    if (s.leaf) { s.k = 'leaf'; continue; }
    const ends = s.o === 'h' ? [[s.a, s.c], [s.b, s.c]] : [[s.c, s.a], [s.c, s.b]];
    if (ends.some(([x, y]) => dots.some((d) => Math.hypot(d.x - x, d.y - y) < d.r + 0.25 * mm))) { s.k = 'dim'; continue; }
    if (s.o === 'h' && texts.some((t) => t.a === 0 && s.c - t.y1 > -0.25 * t.h && s.c - t.y1 < 0.55 * t.h && Math.min(t.x1, s.b) - Math.max(t.x0, s.a) > 0.6 * (s.b - s.a))) s.k = 'under';
  }
  // 同じ間隔で並ぶ線（目地・板・段・張り方向の印）
  const fam = [];
  for (const o of ['h', 'v']) {
    for (const g of families(all.filter((s) => s.o === o && s.k === ''), o)) {
      if (g.maxLen < 760 && g.pitch < 150) g.type = 'mark';
      else if (g.pitch >= 185 && g.pitch <= 290 && g.maxLen <= 1300 && g.maxLen >= 500) g.type = 'step';
      else if (g.pitch < 185 && g.maxLen > 1200) g.type = 'board';
      else g.type = 'tile';
      for (const s of g.members) { if (g.type === 'mark') s.k = 'mark'; s.fam = g; }
      fam.push(g);
    }
  }
  // 両端が壁・開口・ほかの残る線に付いている線だけを残す（引出線や印は端が浮いている）
  const bar = wall.slice();
  for (const g of gaps) for (let y = g.y0; y < g.y1; y += res) for (let x = g.x0; x < g.x1; x += res) bar[(y / res) * W + x / res] = 1;
  const near = dilate(bar, W, H, 3);
  const cand = all.filter((s) => s.k === '' && s.b - s.a >= 110);
  const V = cand.filter((s) => s.o === 'v'), Hh = cand.filter((s) => s.o === 'h'), T = 14;
  const anchored = (s, e) => {
    const x = s.o === 'h' ? e : s.c, y = s.o === 'h' ? s.c : e;
    if (G.at(near, x, y)) return true;
    const q = s.o === 'h' ? V : Hh, c = s.o === 'h' ? x : y, along = s.o === 'h' ? y : x;
    return q.some((t) => t.k === '' && Math.abs(t.c - c) <= T && along >= t.a - T && along <= t.b + T);
  };
  for (let ch = true; ch;) {
    ch = false;
    for (const s of cand) if (s.k === '' && !(anchored(s, s.a) && anchored(s, s.b))) { s.k = 'loose'; ch = true; }
  }
  const keep = cand.filter((s) => s.k === '');
  for (const s of keep) {
    const e = s.o === 'h' ? [[s.a, s.c], [s.b, s.c]] : [[s.c, s.a], [s.c, s.b]];
    s.onWall = e.every(([x, y]) => G.at(near, x, y));
    // 開口の中を通る線（窓・引き戸・框）
    const twins = keep.filter((t) => t !== s && t.o === s.o && Math.abs(t.c - s.c) < 135 && Math.abs(t.c - s.c) > 4 && Math.min(t.b, s.b) - Math.max(t.a, s.a) > 0.8 * (s.b - s.a));
    s.win = twins.length >= 2 && s.b - s.a >= 350; // 細い線が3本以上並ぶ＝窓
    s.inGap = s.win || gaps.some((g) => !g.end && g.o === s.o && s.c > (s.o === 'h' ? g.y0 : g.x0) - 45 && s.c < (s.o === 'h' ? g.y1 : g.x1) + 45 && Math.min(s.b, s.o === 'h' ? g.x1 : g.y1) - Math.max(s.a, s.o === 'h' ? g.x0 : g.y0) > 0.5 * (s.b - s.a));
  }
  return { keep, fam };
}

// ---------------------------------------------------------------- 部屋に分ける

const SHELF = /棚|パイプ|ハンガー|中段|ポール/, HANG = /パイプ|ハンガー|枕棚|HP|ポール/, COUNTER = /カウンタ|CB|カップボード|キッチン収納|家電|デスク|洗面台|食器/;

const LIV = new Set(['ldk', 'ld', 'living', 'dining']), BIG = new Set([...LIV, 'hall', 'corridor']), SMALL = new Set(['pantry', 'closet', 'wic', 'wc', 'bath', 'void', 'stairs']);

function zones(G, gaps, keep, texts, st, doors, clusters, stairs) {
  const { W, H, res, wall } = G;
  const bar = close(wall, W, H, 2); // 壁のわずかなすき間はふさぐ
  const cellLine = (o, c, a, b, v) => { const i = Math.floor(c / res); for (let t = Math.floor(a / res); t <= Math.floor(b / res); t++) { const q = o === 'h' ? i * W + t : t * W + i; if (q >= 0 && q < W * H && !bar[q]) bar[q] = v; } };
  for (const g of gaps) { if (g.o === 'h') cellLine('h', (g.y0 + g.y1) / 2, g.x0, g.x1 - 1, 2); else cellLine('v', (g.x0 + g.x1) / 2, g.y0, g.y1 - 1, 2); }
  for (const d of doors) {
    const c = d.o === 'h' ? d.hy : d.hx, a = d.o === 'h' ? Math.min(d.hx, d.cx) : Math.min(d.hy, d.cy);
    cellLine(d.o, c, a - 60, a + d.r + 60, 4);
    d.a = a; d.c = c;
  }
  const inStairs = (s) => stairs.some((t) => { const x = (s.a + s.b) / 2, [u, v] = s.o === t.o ? [x, s.c] : [s.c, x]; return u > t.a + 30 && u < t.b - 30 && v > t.c0 + 30 && v < t.c1 - 30; });
  for (const s of keep) if ((!s.fam || s.fam.type === 'step') && s.b - s.a >= 240 && !inStairs(s)) cellLine(s.o, s.c, s.a - 45, s.b + 45, 3);
  for (const t of stairs) for (const c of [t.c0, t.c1]) cellLine(t.o, c, t.a - 40, t.b + 40, 3);
  for (const t of stairs) for (const e of [t.a, t.b]) cellLine(t.o === 'h' ? 'v' : 'h', e, t.c0 - 15, t.c1 + 15, 3);
  // 折り返し階段の、上下の段のすきまを閉じる（曲がり角がわだけは、あけておく）
  const turns = turnPairs(stairs).map(([i, j]) => { const t = stairs[i], u = stairs[j], f = [...t.fan, ...u.fan][0]; return { t, u, side: f ? ((t.o === 'h' ? f[3] : f[2]) < (t.c0 + t.c1) / 2 ? -1 : 1) : 0 }; });
  for (const { t, u, side } of turns) for (const d of [-1, 1]) if (d !== side) cellLine(t.o, d < 0 ? Math.max(t.c0, u.c0) : Math.min(t.c1, u.c1), Math.min(t.b, u.b) - 40, Math.max(t.a, u.a) + 40, 3);
  const { label, comps } = components(W, H, (i) => !bar[i]);
  const inn = new Int32Array(comps.length + 1);
  for (let i = 0; i < W * H; i++) if (label[i] && G.inB[i]) inn[label[i]]++;
  const Z = comps.map((c) => ({ id: c.id, area: c.area * res * res / 1e6, edge: c.edge || inn[c.id] < c.area * 0.5, open: c.edge, x0: c.x0 * res, y0: c.y0 * res, x1: (c.x1 + 1) * res, y1: (c.y1 + 1) * res, labels: [], notes: [], to: c.id }));
  const z = (id) => { while (Z[id - 1].to !== id) id = Z[id - 1].to; return Z[id - 1]; };
  const idAt = (x, y) => {
    for (let r = 0; r <= 6; r++) for (const [a, b] of r ? [[0, r], [0, -r], [r, 0], [-r, 0]] : [[0, 0]]) { const v = G.at(label, x + a * res, y + b * res); if (v) return v; }
    return 0;
  };
  // 部屋名をさがす（注記より大きい字で、名前の辞書に合うもの）
  const hs = texts.map((t) => t.hp).sort((a, b) => a - b), med = hs[hs.length >> 1] || 5;
  const labels = [];
  for (const t of joined(texts)) {
    const r = roomName(t.s);
    if (!r || t.hp < med * 1.08) continue;
    const id = idAt(t.cx, t.cy);
    if (!id) continue;
    if (Z[id - 1].edge && !OUTDOOR.has(r.kind)) continue;
    const L = { ...r, x: t.cx, y: t.cy, h: t.h, hp: t.hp, zone: id, text: t.s, floor: null };
    // 名前の下に続く「床:○○」「(16.3帖)」を読む
    let y = t.y1;
    const below = texts.filter((q) => q !== t && q.a === 0 && q.y0 > t.cy && q.y0 < t.y1 + 9 * t.h && Math.abs(q.cx - t.cx) < Math.max(t.x1 - t.x0, q.x1 - q.x0) * 0.5 + 2.5 * t.h).sort((a, b) => a.y0 - b.y0);
    for (const q of below) {
      if (q.y0 - y > 1.6 * t.h) break;
      if (roomName(q.s) && q.hp > med * 1.08) break;
      y = q.y1;
      const jo = q.n.match(/(\d+(?:\.\d+)?)(?:帖|畳|J)/); if (jo && !L.jo) L.jo = +jo[1];
      if (/^(床|土間|フロア)[:：]?/.test(q.n) && !L.floor) L.floor = floorOf(q.n.replace(/^(床|土間|フロア)[:：]?/, '')) || null;
    }
    labels.push(L);
  }
  for (const L of labels) Z[L.zone - 1].labels.push(L);
  for (const t of texts) { const v = idAt(t.cx, t.cy); if (v) Z[v - 1].notes.push(t); }

  // となり合う部分のつながり（あいた開口・線・建具）
  const adj = new Map();
  const link = (a, b, k, w) => { if (!a || !b || a === b) return; const key = a < b ? a * 65536 + b : b * 65536 + a; const o = adj.get(key) || { a: Math.min(a, b), b: Math.max(a, b), open: 0, line: 0, door: 0 }; o[k] += w; adj.set(key, o); };
  const long = [...st.h, ...st.v].filter((s) => s.b - s.a >= 200 && !['dim', 'under', 'mark', 'leaf', 'wall'].includes(s.k));
  // 折戸の斜めの線（同じ長さの2本が山形に向き合う）
  const folds = st.slant.filter((s) => s.len >= 180 && s.len <= 520 && Math.abs(s.x1 - s.x0) > 25 && Math.abs(s.y1 - s.y0) > 25);
  const side = (x, y, dx, dy, skip) => { for (let r = 1; r <= 22; r++) { const v = G.at(label, x + dx * r * res, y + dy * r * res); if (v && !(skip && skip(v))) return v; if (G.at(wall, x + dx * r * res, y + dy * r * res)) return 0; } return 0; };
  // 建具の線と線のあいだにできた細いすき間
  const sliver = (v) => { const q = Z[v - 1]; return q.area < 0.35 && Math.min(q.x1 - q.x0, q.y1 - q.y0) <= 110 && !q.labels.length; };
  for (const g of gaps) {
    const L = g.o === 'h' ? g.x1 - g.x0 : g.y1 - g.y0, mid = g.o === 'h' ? (g.y0 + g.y1) / 2 : (g.x0 + g.x1) / 2;
    // 開口の中に、壁と同じ向きの線がどれだけあるか（窓・引き戸・框）
    const cov = (s) => Math.max(0, Math.min(s.b, g.o === 'h' ? g.x1 : g.y1) - Math.max(s.a, g.o === 'h' ? g.x0 : g.y0)) / L;
    const inl = long.filter((s) => s.o === g.o && !s.fam && s.c > (g.o === 'h' ? g.y0 : g.x0) - 45 && s.c < (g.o === 'h' ? g.y1 : g.x1) + 45 && cov(s) > 0.35);
    g.lines = inl.length; g.full = inl.filter((s) => cov(s) > 0.8).length;
    const g0 = g.o === 'h' ? g.x0 : g.y0, g1 = g.o === 'h' ? g.x1 : g.y1;
    // 片側の壁だけが終わる所は、扉の幅と合うときだけ扉の開口とみなす
    g.doors = doors.filter((d) => d.o === g.o && Math.abs(d.c - mid) < 150 && Math.min(g1, d.a + d.r) - Math.max(g0, d.a) > 0.6 * d.r && !(g.end && L > d.r + 800));
    const touch = (x, y) => x > g.x0 - 60 && x < g.x1 + 60 && y > g.y0 - 60 && y < g.y1 + 60;
    const hands = g.doors.length || L > 2900 ? [] : folds.map((s) => {
      const p = touch(s.x0, s.y0), q = touch(s.x1, s.y1);
      if (p === q) return null;
      const [bx, by, tx, ty] = p ? [s.x0, s.y0, s.x1, s.y1] : [s.x1, s.y1, s.x0, s.y0];
      return g.o === 'h' ? { b: bx, t: tx, d: ty - by, len: s.len } : { b: by, t: ty, d: tx - bx, len: s.len };
    }).filter(Boolean);
    g.folds = [];
    for (let i = 0; i < hands.length; i++) for (let j = 0; j < hands.length; j++) {
      const p = hands[i], q = hands[j];
      if (p.b < q.b && p.t > p.b && q.t < q.b && Math.abs(p.d) > 1.8 * (p.t - p.b) && Math.abs(q.d) > 1.8 * (q.b - q.t) && q.t - p.t < 95 && q.t - p.t > -20 && Math.abs(p.len - q.len) < p.len * 0.03 && Math.sign(p.d) === Math.sign(q.d) && !g.folds.some((f) => Math.abs(f.a - p.b) < 90)) g.folds.push({ a: p.b, b: q.b, d: p.d });
    }
    g.fold = g.folds.length > 0;
    g.kind = g.doors.length ? 'door' : (g.end ? g.full : g.lines) >= 1 || g.fold ? 'track' : 'open';
    const seen = new Map();
    for (let t = res * 2; t < L - res; t += res * 2) {
      const x = g.o === 'h' ? g.x0 + t : mid, y = g.o === 'h' ? mid : g.y0 + t;
      const a = g.o === 'h' ? side(x, y, 0, -1) : side(x, y, -1, 0), b = g.o === 'h' ? side(x, y, 0, 1) : side(x, y, 1, 0);
      const at = (g.o === 'h' ? g.x0 : g.y0) + t;
      const only = g.fold && !(g.end ? g.full : g.lines);
      link(a, b, g.kind === 'open' || (only && !g.folds.some((f) => at > f.a - 90 && at < f.b + 90) && !(at > g.folds[0].a && at < g.folds[g.folds.length - 1].b)) ? 'open' : 'door', res * 2);
      const key = a + '|' + b; seen.set(key, (seen.get(key) || 0) + 1);
    }
    const top = [...seen].sort((p, q) => q[1] - p[1])[0];
    if (top) [g.za, g.zb] = top[0].split('|').map(Number);
    if (g.kind === 'track' && !g.end && ((g.za && sliver(g.za)) || (g.zb && sliver(g.zb)))) { // 線の多い引き戸：すき間を通りこして、本当の両側を見る
      const x = g.o === 'h' ? (g.x0 + g.x1) / 2 : mid, y = g.o === 'h' ? mid : (g.y0 + g.y1) / 2;
      g.za = g.o === 'h' ? side(x, y, 0, -1, sliver) : side(x, y, -1, 0, sliver); g.zb = g.o === 'h' ? side(x, y, 0, 1, sliver) : side(x, y, 1, 0, sliver);
    }
  }
  for (const d of doors) for (let t = d.a + res * 2; t < d.a + d.r; t += res * 2) {
    if (d.o === 'h') link(side(t, d.c, 0, -1), side(t, d.c, 0, 1), 'door', res * 2); else link(side(d.c, t, -1, 0), side(d.c, t, 1, 0), 'door', res * 2);
  }
  for (const s of keep) if (!s.inGap) for (let t = s.a + res; t < s.b; t += res * 2) {
    if (s.o === 'h') link(side(t, s.c, 0, -1), side(t, s.c, 0, 1), 'line', res * 2); else link(side(s.c, t, -1, 0), side(s.c, t, 1, 0), 'line', res * 2);
  }

  // 種類を決める
  const PRI = ['ldk', 'ld', 'living', 'dining', 'kitchen'];
  const rank = (k) => (k === 'closet' ? 20 : PRI.indexOf(k) + 1 || 9);
  // 「収納」の字が間口の外（部屋側）にはみ出しているときは、となりの小さな区画の名前とみなす
  for (const q of Z) for (const L of [...q.labels]) {
    if (L.kind !== 'closet' || (q.area < 3.5 && q.labels.length === 1)) continue;
    const c = Z.filter((r) => r !== q && !r.edge && r.area < 2.6 && r.area > 0.15 && !r.labels.length && r.x0 - 420 < L.x && r.x1 + 420 > L.x && r.y0 - 420 < L.y && r.y1 + 420 > L.y).sort((a, b) => b.area - a.area)[0];
    q.labels = q.labels.filter((l) => l !== L);
    if (c) { c.labels.push(L); L.zone = c.id; }
  }
  for (const t of stairs) {
    const id = idAt(t.o === 'h' ? (t.a + t.b) / 2 : (t.c0 + t.c1) / 2, t.o === 'h' ? (t.c0 + t.c1) / 2 : (t.a + t.b) / 2), q = id && Z[id - 1];
    if (!q || q.edge || q.area > 6 || q.labels.some((l) => l.kind !== 'stairs')) continue;
    // 曲がり角の所も階段。「階段」の字がそこにあれば、そのままにする
    const near = t.fan.map((f) => idAt((f[0] + f[2]) / 2, (f[1] + f[3]) / 2)), k = turns.find((q) => q.t === t || q.u === t);
    if (k && !k.side) { // 平らな踊り場：段の先にあって、階段と同じ幅の区画
      const lo = Math.min(k.t.a, k.u.a) - 300, hi = Math.max(k.t.b, k.u.b) + 300, v = (lo + hi) / 2, h = t.o === 'h';
      for (const c of [Math.min(k.t.c0, k.u.c0) - 300, Math.max(k.t.c1, k.u.c1) + 300]) { const n = h ? idAt(v, c) : idAt(c, v), r = n && Z[n - 1]; if (r && (h ? r.x0 : r.y0) > lo && (h ? r.x1 : r.y1) < hi) near.push(n); }
    }
    const T = [...new Set(near)].map((v) => v && Z[v - 1]).filter((v) => v && !v.edge && v.area < 4 && v.labels.every((l) => l.kind === 'stairs'));
    for (const v of T) v.kind = 'stairs';
    if (!q.labels.length && !T.some((v) => v.labels.length)) { const L = labels.find((l) => l.kind === 'stairs' && Z[l.zone - 1].kind !== 'stairs' && Math.hypot(l.x - (q.x0 + q.x1) / 2, l.y - (q.y0 + q.y1) / 2) < 2600); if (L) { Z[L.zone - 1].labels = Z[L.zone - 1].labels.filter((l) => l !== L); q.labels.push(L); L.zone = q.id; } }
    q.kind = 'stairs';
  }
  const nb = new Map();
  for (const e of adj.values()) for (const [u, v] of [[e.a, e.b], [e.b, e.a]]) { const o = nb.get(u) || { open: 0, line: 0, door: 0, outLine: 0 }; o.open += e.open; o.line += e.line; o.door += e.door; if (Z[v - 1].edge) o.outLine += e.line; nb.set(u, o); }
  for (const q of Z) {
    if (q.kind === 'stairs' && !q.labels.length) continue;
    if (q.edge) {
      // 建物の外に線で囲んで描かれたデッキ・テラスなど
      const L = !q.open && q.area > 0.8 && q.area < 45 && q.labels.filter((l) => OUTDOOR.has(l.kind)).sort((a, b) => b.hp - a.hp)[0];
      if (L) { q.kind = L.kind; q.label = L; q.floor = L.floor; continue; }
      q.kind = 'out'; q.outLabels = q.labels; q.labels = []; continue;
    }
    const w = q.x1 - q.x0, h = q.y1 - q.y0, thin = Math.min(w, h), n = nb.get(q.id) || { open: 0, line: 0, door: 0, outLine: 0 };
    const has = (re) => q.notes.some((t) => re.test(t.n) && t.hp <= med * 1.3);
    if (q.notes.some((t) => /^(冷蔵庫|冷凍庫)/.test(t.n))) q.fridge = true;
    const cl = clusters.filter((c) => { const v = idAt((c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2); return v === q.id; });
    if (q.labels.length) {
      const L = [...q.labels].sort((a, b) => rank(a.kind) - rank(b.kind) || b.hp - a.hp)[0];
      q.kind = L.kind; q.label = L; q.floor = L.floor;
      if (['ld', 'living', 'dining'].includes(L.kind) && q.labels.some((l) => l.kind === 'kitchen')) q.kind = 'ldk';
    } else if (q.area < 4.2 && thin < 1000 && has(SHELF)) { q.kind = 'shelf'; q.hang = has(HANG); } else if (q.area < 3 && thin < 1050 && has(COUNTER)) q.kind = 'counter';
    else if (q.area < 3.6 && q.area > 0.2 && thin < 1300 && n.open < 250 && cl.some((c) => Math.min(c.x1 - c.x0, c.y1 - c.y0) > 260 && c.x0 > q.x0 - 60 && c.x1 < q.x1 + 60 && c.y0 > q.y0 - 60 && c.y1 < q.y1 + 60)) q.kind = 'counter';
    else if (q.area < 3 && q.area > 0.12 && thin >= 200 && thin <= 760 && n.line >= Math.max(w, h) * 0.6 && n.open < 60 && n.door < 60 && n.outLine < 100) q.kind = 'counter';
  }
  // 浴室とトイレは、壁と建具で囲まれた範囲をまるごと1つの部屋にする（浴槽のふちの線などでは分けない）
  {
    const b2 = close(wall, W, H, 2);
    const seal = (x0, y0, x1, y1) => { for (let y = Math.floor(y0 / res); y < Math.ceil(y1 / res); y++) for (let x = Math.floor(x0 / res); x < Math.ceil(x1 / res); x++) if (x >= 0 && y >= 0 && x < W && y < H) b2[y * W + x] = 1; };
    for (const g of gaps) if (!g.end) seal(g.x0, g.y0, g.x1, g.y1);
    for (const d of doors) if (d.o === 'h') seal(d.a - 60, d.c, d.a + d.r + 60, d.c + 1); else seal(d.c, d.a - 60, d.c + 1, d.a + d.r + 60);
    const hard = components(W, H, (i) => !b2[i]);
    for (const q of Z) {
      if (q.kind !== 'bath' && q.kind !== 'wc') continue;
      const id = G.at(hard.label, q.label.x, q.label.y), c = id && hard.comps[id - 1];
      if (!c || c.edge || c.area * res * res / 1e6 > (q.kind === 'bath' ? 6 : 3.2)) continue;
      const ins = new Set();
      for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) if (hard.label[y * W + x] === id && label[y * W + x]) ins.add(label[y * W + x]);
      if ([...ins].some((v) => v !== q.id && Z[v - 1].labels.length)) continue;
      for (const v of ins) if (v !== q.id && Z[v - 1].to === v && Z[v - 1].kind !== 'shelf') { const U = Z[v - 1]; U.to = q.id; U.kind = undefined; q.area += U.area; q.notes.push(...U.notes); grow(q, U); }
    }
  }
  // 名前のない部分は、つながっている部屋に合わせる
  const groupOf = (id) => z(id).id;
  for (let guard = 0, phase = 1; guard < 3000; guard++) {
    const sum = new Map();
    for (const e of adj.values()) {
      const a = groupOf(e.a), b = groupOf(e.b);
      if (a === b) continue;
      const key = a < b ? `${a}|${b}` : `${b}|${a}`, o = sum.get(key) || { a: Math.min(a, b), b: Math.max(a, b), open: 0, line: 0, door: 0 };
      o.open += e.open; o.line += e.line; o.door += e.door; sum.set(key, o);
    }
    let best = null;
    for (const o of sum.values()) for (const [u, v] of [[o.a, o.b], [o.b, o.a]]) {
      const U = Z[u - 1], V2 = Z[v - 1];
      if (U.kind || U.to !== U.id || V2.kind === 'out') continue;
      if (V2.kind === 'counter') continue;
      if (phase === 1 && (V2.kind === 'shelf' || (U.area < 1.5 && o.open < 200))) continue;
      if (V2.kind === 'shelf' && (U.area > 1.2 || o.open < 200)) continue;
      if (V2.kind && SMALL.has(V2.kind) && U.area > 1 && V2.area + U.area > (V2.kind === 'closet' ? 3.4 : 7.5)) continue;
      const w = o.open + o.line * 0.35 + (U.area < 0.6 ? o.door * 0.12 : 0);
      if (w < 60) continue;
      let s = w * (!V2.kind ? 1 : LIV.has(V2.kind) ? 3 : SMALL.has(V2.kind) ? 1.2 : 2) / Math.sqrt(U.area + 0.2);
      if (V2.label) { const d = Math.hypot((U.x0 + U.x1) / 2 - V2.label.x, (U.y0 + U.y1) / 2 - V2.label.y) / 2500; s /= 1 + d * d; } else if (V2.kind) s *= 0.5; else s *= 0.4;
      if (!best || s > best.s) best = { u, v, s };
    }
    if (!best) { if (phase === 1) { phase = 2; continue; } break; }
    const U = Z[best.u - 1], V2 = Z[best.v - 1];
    U.to = V2.id; V2.area += U.area; V2.notes.push(...U.notes); grow(V2, U);
  }
  // 名前もなく、線や建具だけで仕切られた広い部分は、いちばん広く接する居間・廊下の続きとみなす
  for (const q of Z) {
    if (q.kind || q.to !== q.id || q.area < 3.4) continue;
    const t = new Map();
    for (const e of adj.values()) for (const [u, v] of [[e.a, e.b], [e.b, e.a]]) if (groupOf(u) === q.id) { const V2 = z(v); if (V2.id !== q.id && (BIG.has(V2.kind) || V2.kind === 'hall' || V2.kind === 'corridor')) t.set(V2.id, (t.get(V2.id) || 0) + (e.open + e.line + e.door) * (['ld', 'ldk', 'living'].includes(V2.kind) ? 2 : 1)); }
    const b = [...t].sort((x, y) => y[1] - x[1])[0];
    if (b && b[1] > 600) { const V2 = Z[b[0] - 1]; q.to = V2.id; V2.area += q.area; V2.notes.push(...q.notes); grow(V2, q); }
  }
  // 外とつながったままの部分・名前のない小部屋
  const roots = Z.filter((q) => q.to === q.id);
  for (const q of roots) {
    if (q.kind) continue;
    const out = (nb.get(q.id)?.outLine || 0) > 500 || [...adj.values()].some((e) => (e.open > 400) && ((groupOf(e.a) === q.id && z(e.b).kind === 'out') || (groupOf(e.b) === q.id && z(e.a).kind === 'out')));
    const note = q.notes.map((t) => t.n).join(' ');
    const doorsTo = new Set();
    for (const g of gaps) {
      if ((g.o === 'h' ? g.x1 - g.x0 : g.y1 - g.y0) < 550 || !g.za || !g.zb) continue;
      const a = groupOf(g.za), b = groupOf(g.zb);
      if (a !== b && (a === q.id || b === q.id)) doorsTo.add(a === q.id ? b : a);
    }
    q.kind = out ? 'out' : q.area < 0.35 ? 'gap' : q.area < 3.4 ? (doorsTo.size >= 2 && !/収納|棚|パイプ|物入/.test(note) ? 'corridor' : 'closet') : 'room';
    if (/デッキ/.test(note)) q.kind = /タイルデッキ/.test(note) ? 'terrace' : 'deck';
    else if (/テラス(?!戸)/.test(note) && out) q.kind = 'terrace';
  }
  const map = new Uint16Array(W * H);
  const outIds = new Set(roots.filter((q) => q.kind === 'out').map((q) => q.id));
  const outer = new Uint8Array(W * H); // 屋外（中庭など、壁で囲まれていても外の所）
  for (let i = 0; i < W * H; i++) if (label[i]) { const v = z(label[i]).id; if (!outIds.has(v)) map[i] = v; else outer[i] = 1; }
  for (const g of gaps) {
    g.za = g.za ? groupOf(g.za) : 0; g.zb = g.zb ? groupOf(g.zb) : 0;
    if (outIds.has(g.za)) g.za = 0; if (outIds.has(g.zb)) g.zb = 0;
  }
  return { map, bar, outer, zones: roots.filter((q) => q.kind !== 'out'), labels, allZones: Z };
}

/** 縦書きなどで1字ずつに分かれた文字・2つに割れた部屋名をつなぐ */
function joined(texts) {
  const out = [...texts];
  for (const t of texts) {
    if (t.a !== 0 || t.s.length > 6) continue;
    // 「上部」「吹抜」のように2行に分かれた名前
    const b = texts.find((q) => q !== t && q.a === 0 && Math.abs(q.cx - t.cx) < t.h && q.y0 - t.y1 > -0.3 * t.h && q.y0 - t.y1 < 0.6 * t.h && Math.abs(q.h - t.h) < 0.1 * t.h);
    if (b && roomName(t.s + b.s) && !roomName(t.s) && !roomName(b.s)) out.push({ ...t, s: t.s + b.s, n: t.n + b.n, y1: b.y1, cy: (t.y0 + b.y1) / 2 });
  }
  return out;
}

function classify(m) { return m; }
