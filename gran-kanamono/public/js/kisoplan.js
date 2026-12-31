// 基礎伏図の形を読む：縮尺・通り芯・立上り（基礎の壁）・外まわり・空きスパン・人通口の開口。
// 画面・pdf.js に依存しない純粋な関数だけ。座標は PDF の座標（左下が原点・単位はポイント）。
// 長さの判定は、図面の縮尺を使って実物の mm で行う（1/50〜1/100 のどの図面でも同じ基準になる）。

import { segIndex } from './shapes.js';

/** 立上りの厚み（mm）。立上りは、この幅で平行に並ぶ2本の実線で描かれる */
export const WALL_MM = 150;

const norm = (s) => s.normalize('NFKC').replace(/\s+/g, '');
const len = (s) => Math.hypot(s[2] - s[0], s[3] - s[1]);
// 横の線・縦の線（長い線は、わずかな傾き＝0.3度までを横・縦とみなす）
const flat = (s) => Math.abs(s[1] - s[3]) < Math.max(0.05, Math.min(0.6, Math.abs(s[0] - s[2]) * 0.005));
const upright = (s) => Math.abs(s[0] - s[2]) < Math.max(0.05, Math.min(0.6, Math.abs(s[1] - s[3]) * 0.005));

// ---------------------------------------------------------------- 縮尺と通り芯

/** 図面に書いてある寸法の数字（910・1,820・232.5 など）を読む。寸法でなければ null */
export function dimNumber(s) {
  const t = norm(s);
  return /^(\d{1,2},\d{3}|\d{2,5})(\.\d)?$/.test(t) ? Number(t.replace(',', '')) : null;
}

/**
 * 通り芯のちょうど真ん中にある寸法の数字から、「数字 ÷ 通り芯の間の長さ」がいちばん多く一致する値（1pt の mm）を求める。
 * 縮小コピーした図面のように、書いてある縮尺と実際の大きさが違うときも正しく出る。
 */
function scaleFromDims(words, grid) {
  const rates = [];
  for (const [coords, horiz] of [[grid.xs, true], [grid.ys, false]]) {
    for (const w of words) {
      if (!!w.vertical === horiz) continue;
      const v = dimNumber(w.s);
      if (!v || v < 200) continue;
      const at = horiz ? w.cx : w.cy;
      const i = coords.findIndex((c) => c > at);
      if (i > 0 && Math.abs((coords[i] + coords[i - 1]) / 2 - at) < 1.2) rates.push(v / (coords[i] - coords[i - 1]));
    }
  }
  let best = null;
  for (const r of rates) {
    const near = rates.filter((q) => Math.abs(q / r - 1) < 0.012);
    if (!best || near.length > best.length) best = near;
  }
  if (!best || best.length < 4 || best.length < rates.length * 0.35) return null;
  best.sort((a, b) => a - b);
  return best[best.length >> 1];
}

/**
 * 図面の縮尺（「1/70」「S:1/70」「S=1:70」などの文字）から、PDF の 1pt が実物の何 mm かを返す。見つからなければ null。
 * 勾配（「水勾配1/100」）は縮尺ではない。通り芯が分かっていれば、寸法の数字とも照らし合わせる。
 */
export function mmPerPt(words, grid = null) {
  const cand = [];
  for (const w of words) {
    const t = norm(w.s);
    if (/勾配/.test(t)) continue;
    const m = t.match(/(?:^|[^0-9.])1[/:]([2-9]\d|1\d\d|200)(?![0-9.])/);
    if (m) cand.push({ mm: (25.4 / 72) * Number(m[1]), sure: /^(縮尺|S|SCALE)?[=:]?1[/:]\d+$/i.test(t) });
  }
  const dims = grid && scaleFromDims(words, grid);
  if (dims) return cand.find((c) => Math.abs(c.mm / dims - 1) < 0.015)?.mm ?? dims;
  return (cand.find((c) => c.sure) || cand[0])?.mm ?? null;
}

/** 点線の線分から通り芯の位置を求める（同じ縦・横の位置に点線が合計 minLen 以上並ぶもの） */
export function gridLines(dashes, minLen = 150) {
  const pick = (vert) => {
    const at = new Map(); // 0.25pt 単位の位置 → [長さの合計, 位置×長さの合計]
    for (const s of dashes) {
      if (!(vert ? upright(s) : flat(s))) continue;
      const c = vert ? (s[0] + s[2]) / 2 : (s[1] + s[3]) / 2, l = len(s), k = Math.round(c * 4);
      const e = at.get(k) || at.set(k, [0, 0]).get(k);
      e[0] += l; e[1] += c * l;
    }
    const out = [];
    for (const k of [...at.keys()].sort((a, b) => a - b)) {
      const [l, sum] = at.get(k), last = out[out.length - 1];
      if (last && k - last.k <= 1) { last.l += l; last.sum += sum; last.k = k; } else out.push({ k, l, sum });
    }
    return out.filter((e) => e.l >= minLen).map((e) => Math.round((e.sum / e.l) * 100) / 100);
  };
  return { xs: pick(true), ys: pick(false) };
}

/**
 * 通り芯の位置を実物の mm にする（寸法線の数字を使う）。
 * となりの通り芯のちょうど真ん中にある数字（横の通り芯の間は横書き、縦は縦書き）をその間の寸法とし、
 * 数字のない間は図面の縮尺から求める。
 * @returns { x, y }：それぞれ (位置) => { mm, exact }（exact＝寸法の数字だけでたどれた通り芯の上の位置。組が違うと group が違う）
 */
export function mmScale(grid, words, mmPt) {
  const nums = words.map((w) => ({ w, v: dimNumber(w.s) })).filter((n) => n.v);
  const chain = (coords, horiz) => {
    const edges = [];
    // 通り芯 i と j（6本先まで）のちょうど真ん中にある数字を、その間の寸法とする（寸法線は何本かの通り芯をまたぐこともある）
    for (let i = 0; i < coords.length; i++) for (let j = i + 1; j < coords.length && j <= i + 6; j++) {
      const mid = (coords[i] + coords[j]) / 2, est = (coords[j] - coords[i]) * mmPt;
      const cnt = new Map();
      for (const { w, v } of nums) {
        if (!!w.vertical === horiz || Math.abs((horiz ? w.cx : w.cy) - mid) > 1.5) continue;
        if (Math.abs(v - est) > Math.max(8, est * 0.012)) continue; // 縮尺と違う数字（高さなど）は使わない
        cnt.set(v, (cnt.get(v) || 0) + 1);
      }
      const best = [...cnt].sort((p, q) => q[1] - p[1])[0];
      if (best) edges.push([i, j, best[0]]);
    }
    const mm = new Array(coords.length).fill(null), group = new Array(coords.length).fill(-1);
    for (let start = 0; start < coords.length; start++) {
      if (mm[start] != null) continue;
      mm[start] = coords[start] * mmPt; group[start] = start;
      const queue = [start];
      while (queue.length) {
        const i = queue.shift();
        for (const [p, q, v] of edges) {
          if (p === i && mm[q] == null) { mm[q] = mm[i] + v; group[q] = start; queue.push(q); }
          else if (q === i && mm[p] == null) { mm[p] = mm[i] - v; group[p] = start; queue.push(p); }
        }
      }
    }
    return (at) => {
      let k = -1;
      for (let i = 0; i < coords.length; i++) if (k < 0 || Math.abs(coords[i] - at) < Math.abs(coords[k] - at)) k = i;
      // 通り芯のすぐそば（14mm まで。厚みの違う立上りは芯が少しずれる）にある立上りは、通り芯の上にあるとみなす
      if (k < 0 || Math.abs(coords[k] - at) * mmPt > 14) return { at, mm: at * mmPt, group: -1 };
      return { at: coords[k], mm: mm[k], group: group[k] };
    };
  };
  const make = (at) => (a, b) => {
    const p = at(a), q = at(b);
    // 両端とも寸法の数字でたどれるときは、その合計をそのまま使う（1593 のような半端もそのまま）
    if (p.group >= 0 && p.group === q.group) return Math.round(Math.abs(q.mm - p.mm));
    // それ以外は縮尺で求める。間取りの割り付け（910 の 4 分の 1 = 227.5 の倍数）にほぼ合えばその値、合わなければ 5mm 単位
    const est = Math.abs(q.at - p.at) * mmPt, unit = Math.round(est / 227.5) * 227.5;
    return Math.abs(est - unit) < 6 ? Math.round(unit) : Math.round(est / 5) * 5;
  };
  return { x: make(chain(grid.xs, true)), y: make(chain(grid.ys, false)) };
}

// ---------------------------------------------------------------- 開口（人通口・点検口）

/** 開口の幅の記号（W600・W740 など）から幅（mm）を読む。違えば null */
export function openingWidth(s) {
  const m = norm(s).match(/^W(\d{3,4})$/);
  return m ? Number(m[1]) : null;
}

/**
 * 人通口・点検口の開口の場所を、幅の記号（W600 など）から求める。
 * 記号は、立上りの横（1つの図面ではほぼ同じ離れ）に、立上りと同じ向きで、開口のほぼ真ん中に書いてある。
 * 開口の両端には、立上りを横切る短い線（小口）がある。片方がほかの立上りにぶつかる開口には、小口は片方だけ。
 * 両方ともぶつかる開口には小口がないので、立上りの面の点線から決める。斜めの立上りの開口も、記号の向きに合わせて同じように読む。
 * @param words mergeWords の結果 @param solid 点線を除いた線 @param dashes 点線
 * @returns { list: [{ word, mm, dir: 'H' | 'V' | 'D', line: [x0, y0, x1, y1], c, a, b }], rest: [{ word, mm }] }
 *   （list＝場所の分かったもの。line＝開口の芯の線。dir が H・V のとき、c は立上りの芯の位置、a〜b は開口の範囲。rest＝分からなかったもの）
 */
export function findOpenings(words, solid, dashes, mmPt) {
  const pt = (mm) => mm / mmPt, T = pt(WALL_MM);
  const labels = words.map((word) => ({ word, mm: openingWidth(word.s) })).filter((l) => l.mm);
  if (!labels.length) return { list: [], rest: [] };
  // 小口になりうる短い線（立上りの厚みの長さ）と、点線
  const cuts = segIndex(solid.filter((s) => { const l = len(s); return l > pt(WALL_MM - 12) && l < pt(WALL_MM + 12); }));
  const dots = segIndex(dashes);
  const found = labels.map((l) => {
    const { cx, cy } = l.word, [ux, uy] = l.word.dir || (l.word.vertical ? [0, 1] : [1, 0]), w = pt(l.mm);
    // 記号の真ん中を原点、記号の向きを横にした座標（u＝立上りに沿った向き、v＝立上りを横切る向き）
    const f = (x, y) => [(x - cx) * ux + (y - cy) * uy, (y - cy) * ux - (x - cx) * uy];
    const local = (s) => [...f(s[0], s[1]), ...f(s[2], s[3])];
    const ends = cuts(cx, cy, w / 2 + pt(650)).map(local).filter((s) => Math.abs(s[0] - s[2]) < 0.35).map((s) => ({ u: (s[0] + s[2]) / 2, v: (s[1] + s[3]) / 2 }))
      .filter((k) => Math.abs(k.v) > pt(95) && Math.abs(k.v) < pt(620) && Math.abs(Math.abs(k.u) - w / 2) < pt(150));
    const faces = dots(cx, cy, w / 2 + pt(700)).map(local).filter((s) => Math.abs(s[1] - s[3]) < 0.35).map((s) => ({ v: (s[1] + s[3]) / 2, a: Math.min(s[0], s[2]), b: Math.max(s[0], s[2]) }));
    // 開口の両側の面が点線で描いてある割合（0〜1。少ないほうの面）
    const dotted = (v, u0, u1) => Math.min(...[-1, 1].map((side) => faces.reduce((n, d) => (Math.abs(d.v - v - (side * T) / 2) < pt(12) ? n + Math.max(0, Math.min(d.b, u1) - Math.max(d.a, u0)) : n), 0) / (u1 - u0)));
    const cand = [];
    const add = (v, u0, u1, n) => cand.push({ v, u0, u1, n, dot: Math.min(1, dotted(v, u0, u1) * 1.6) });
    for (const p of ends) for (const q of ends) if (q.u > p.u && Math.abs(q.v - p.v) <= pt(15) && Math.abs(q.u - p.u - w) <= pt(28)) add((p.v + q.v) / 2, p.u, q.u, 2);
    for (const k of ends) if (Math.abs(k.v) < pt(420)) add(k.v, k.u < 0 ? k.u : k.u - w, k.u < 0 ? k.u + w : k.u, 1);
    // 小口がない：立上りの厚みの間隔で並ぶ2本の点線
    const rows = [...new Set(faces.filter((d) => Math.abs(d.v) < pt(520) && d.b > -w / 2 && d.a < w / 2).map((d) => Math.round(d.v * 4) / 4))];
    for (const p of rows) for (const q of rows) if (q > p && Math.abs(q - p - T) <= pt(12) && Math.abs(p + q) / 2 > pt(95)) add((p + q) / 2, -w / 2, w / 2, 0);
    return { ...l, w, cand: cand.filter((c) => c.n || c.dot > 0.35), at: (u, v) => [cx + u * ux - v * uy, cy + u * uy + v * ux], slant: Math.min(Math.abs(ux), Math.abs(uy)) > 0.05, vertical: Math.abs(uy) > 0.7 };
  });
  // 記号と立上りの芯の、ふつうの離れ（両端の小口が見つかったものから）
  const offs = found.flatMap((f) => f.cand.filter((c) => c.n === 2 && c.dot > 0.35).slice(0, 1).map((c) => Math.abs(c.v))).sort((p, q) => p - q);
  const off = offs.length ? offs[offs.length >> 1] : pt(231);
  const list = [], rest = [];
  for (const f of found) {
    // 離れがほかの記号と同じもの・点線の面があるもの・小口が両方あるものを優先する
    const miss = (c) => Math.abs(Math.abs(c.v) - off) / pt(70), score = (c) => c.n * 0.6 + c.dot * 1.5 - Math.min(1, miss(c)) - Math.abs(c.u0 + c.u1) / 2 / pt(250);
    const best = f.cand.filter((c) => c.n === 2 || c.dot > 0.35 || miss(c) < 0.4).sort((p, q) => score(q) - score(p))[0];
    if (!best) { rest.push({ word: f.word, mm: f.mm }); continue; }
    const p = f.at(best.u0, best.v), q = f.at(best.u1, best.v), o = { word: f.word, mm: f.mm, line: [...p, ...q] };
    if (f.slant) list.push({ ...o, dir: 'D' });
    else if (f.vertical) list.push({ ...o, dir: 'V', c: (p[0] + q[0]) / 2, a: Math.min(p[1], q[1]), b: Math.max(p[1], q[1]) });
    else list.push({ ...o, dir: 'H', c: (p[1] + q[1]) / 2, a: Math.min(p[0], q[0]), b: Math.max(p[0], q[0]) });
  }
  return { list, rest };
}

// ---------------------------------------------------------------- 立上り（基礎の壁）

/** 縦・横の実線を、同じ位置・同じ太さで続くものどうしつないで長い線にする（{ h, v }。c＝位置、a〜b＝範囲、w＝太さ） */
export function longLines(segs, skip = null) {
  const map = { h: new Map(), v: new Map() };
  for (const s of segs) {
    if (len(s) < 0.3) continue;
    const h = flat(s);
    if (h === upright(s) || skip?.(s)) continue;
    const c = h ? (s[1] + s[3]) / 2 : (s[0] + s[2]) / 2;
    const a = h ? Math.min(s[0], s[2]) : Math.min(s[1], s[3]), b = h ? Math.max(s[0], s[2]) : Math.max(s[1], s[3]);
    const m = h ? map.h : map.v, k = `${Math.round(c * 10)}|${(s[4] || 0).toFixed(2)}`;
    (m.get(k) || m.set(k, []).get(k)).push({ c, a, b, w: s[4] || 0 });
  }
  const join = (m) => {
    const out = [];
    for (const list of m.values()) {
      list.sort((p, q) => p.a - q.a);
      let cur = null;
      for (const l of list) if (cur && l.a <= cur.b + 0.12) cur.b = Math.max(cur.b, l.b); else out.push(cur = { ...l });
    }
    return out.sort((p, q) => p.c - q.c);
  };
  return { h: join(map.h), v: join(map.v) };
}

/** 斜めの立上り（斜めの2本の平行線） */
function slantWalls(segs, mmPt, skip) {
  const T = WALL_MM / mmPt, min = 300 / mmPt, out = [];
  const list = segs.filter((s) => len(s) > min && !flat(s) && !upright(s) && !skip?.(s));
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const p = list[i], q = list[j], lp = len(p), lq = len(q);
    if (Math.abs((p[4] || 0) - (q[4] || 0)) > 0.03) continue;
    const ux = (p[2] - p[0]) / lp, uy = (p[3] - p[1]) / lp;
    if (Math.abs(ux * (q[3] - q[1]) - uy * (q[2] - q[0])) / lq > 0.01) continue;
    const dist = (q[0] - p[0]) * uy - (q[1] - p[1]) * ux;
    if (Math.abs(Math.abs(dist) - T) > 8 / mmPt) continue;
    const t = [(q[0] - p[0]) * ux + (q[1] - p[1]) * uy, (q[2] - p[0]) * ux + (q[3] - p[1]) * uy].sort((a, b) => a - b);
    if (Math.min(lp, t[1]) - Math.max(0, t[0]) < min) continue;
    const a = Math.min(0, t[0]), b = Math.max(lp, t[1]), ox = (uy * dist) / 2, oy = (-ux * dist) / 2;
    out.push({ w: p[4] || 0, s: [p[0] + ux * a + ox, p[1] + uy * a + oy, p[0] + ux * b + ox, p[1] + uy * b + oy] });
  }
  return out;
}

/** 斜めの立上りの、同じ線の上の切れ目（人通口・柱）をつなぎ、端をぶつかる立上りまで延ばす */
function joinSlant(list, H, V, T, pt, gapMm) {
  const out = [];
  for (const s of [...list].sort((p, q) => len(q) - len(p))) {
    const l = len(s), ux = (s[2] - s[0]) / l, uy = (s[3] - s[1]) / l;
    const hit = out.find((o) => {
      const at = (x, y) => [(x - o.x) * o.ux + (y - o.y) * o.uy, Math.abs((x - o.x) * o.uy - (y - o.y) * o.ux)];
      const [a, d1] = at(s[0], s[1]), [b, d2] = at(s[2], s[3]);
      if (Math.abs(ux * o.uy - uy * o.ux) > 0.02 || Math.max(d1, d2) > pt(40) || Math.min(a, b) > o.b + pt(gapMm) || Math.max(a, b) < o.a - pt(gapMm)) return false;
      o.a = Math.min(o.a, a, b); o.b = Math.max(o.b, a, b);
      return true;
    });
    if (!hit) out.push({ x: s[0], y: s[1], ux, uy, a: 0, b: l });
  }
  for (const o of out) for (const dir of [1, -1]) {
    // 端の先にある、いちばん近い立上りの芯との交点（人通口1つ分まで）
    const at = dir > 0 ? o.b : o.a, x = o.x + o.ux * at, y = o.y + o.uy * at;
    let best = null;
    for (const [walls, i] of [[V, 0], [H, 1]]) for (const w of walls) {
      const u = i ? o.uy : o.ux;
      if (Math.abs(u) < 0.05) continue;
      const t = ((w.c - (i ? y : x)) / u) * dir, c = i ? x + o.ux * t * dir : y + o.uy * t * dir;
      if (t > -T && t <= pt(gapMm) && c >= w.a - T && c <= w.b + T && (best == null || t < best)) best = t;
    }
    if (best != null) { if (dir > 0) o.b += best; else o.a -= best; }
  }
  return out.map((o) => [o.x + o.ux * o.a, o.y + o.uy * o.a, o.x + o.ux * o.b, o.y + o.uy * o.b]);
}

/**
 * 基礎の立上りを読む。平行な2本の実線（間隔が立上りの厚み・同じ太さの線）の真ん中を、立上りの芯とする。
 * 同じ芯の上の切れ目は、柱や直交する立上りの分（joinMm）・人通口（openings）・面が点線で続いている所（gapMm まで）だけをつなぐ。
 * それより広い切れ目は廊下や部屋なのでつながない。
 * @param solid 点線を除いた線
 * @param dashes 点線（なくてもよい） @param openings findOpenings の結果（なくてもよい） @param skip 見ない線（表の中など）を選ぶ関数
 * @returns { H: [{ c, a, b, parts }], V: [...], D: [[x0, y0, x1, y1]], slants, thick }（H＝横の立上り：y が c で x が a〜b。D＝斜めの立上り。thick は pt）
 */
export function foundationWalls(solid, mmPt, { dashes = [], openings = null, skip = null, joinMm = 330, gapMm = 900 } = {}) {
  const pt = (mm) => mm / mmPt, T = pt(WALL_MM), tol = Math.max(pt(7), 0.1);
  const lines = longLines(solid, skip);
  // 平行な2本の線の組（間隔が lo〜hi）
  const pair = (list, lo, hi) => {
    const L = list.filter((l) => l.b - l.a >= pt(75)), out = [];
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length && L[j].c - L[i].c <= hi; j++) {
      const t = L[j].c - L[i].c, a = Math.max(L[i].a, L[j].a), b = Math.min(L[i].b, L[j].b);
      if (t < lo || Math.abs(L[i].w - L[j].w) > 0.03 || b - a < pt(75)) continue;
      out.push({ c: (L[i].c + L[j].c) / 2, a, b, w: L[i].w, t, lo: L[i], hi: L[j] });
    }
    // 1本の線は、1つの立上りの片側にしかならない。壁の外側の線と、壁の外にある記号の線がたまたま同じ間隔になったものを除く（長い組を残す）
    return out.filter((p) => !out.some((q) => q !== p && (q.lo === p.hi || q.hi === p.lo) && q.b - q.a > p.b - p.a && Math.min(p.b, q.b) - Math.max(p.a, q.a) > (p.b - p.a) * 0.3));
  };
  const H0 = pair(lines.h, T - tol, T + tol), V0 = pair(lines.v, T - tol, T + tol);
  // 立上りの線の太さ：いちばん長く使われている太さを立上りの線とする
  const total = new Map();
  for (const p of [...H0, ...V0]) if (p.b - p.a >= pt(300)) total.set(p.w.toFixed(2), (total.get(p.w.toFixed(2)) || 0) + p.b - p.a);
  const pen = [...total].sort((p, q) => q[1] - p[1])[0]?.[0];
  const main = (p) => p.w.toFixed(2) === pen;
  let H = H0.filter(main), V = V0.filter(main);
  if (!H.length || !V.length) return { H: [], V: [], D: [], slants: [], thick: T };
  // ほかの太さの線の組や、薄い立上り（125・135mm。断熱材を入れた所・ガレージの入口など）は、見つけた立上りに続いているものだけを足す
  // （寸法線・表の線・通り芯がたまたま同じ間隔で並んだものを除く。太さの違う線は、立上りで囲まれた範囲の中だけ）
  const box = { h: [Math.min(...H.map((p) => p.c)) - T, Math.max(...H.map((p) => p.c)) + T], v: [Math.min(...V.map((p) => p.c)) - T, Math.max(...V.map((p) => p.c)) + T] };
  const more = (list, same, cross, along, across) => list.filter((p) => p.b - p.a >= pt(p.t > T * 0.95 ? 200 : 400)
    && (main(p) || (p.c > across[0] && p.c < across[1] && p.a > along[0] && p.b < along[1]))
    && !same.some((q) => Math.abs(q.c - p.c) < T * 0.9 && Math.min(q.b, p.b) - Math.max(q.a, p.a) > (p.b - p.a) * 0.3)
    && (same.some((q) => Math.abs(q.c - p.c) <= pt(20) && q.a <= p.b + pt(200) && q.b >= p.a - pt(200))
      || [p.a, p.b].some((at) => cross.some((q) => Math.abs(q.c - at) <= pt(200) && q.a - T <= p.c && q.b + T >= p.c))));
  const thin = [pt(121), T - tol];
  const [H1, V1] = [[...H0.filter((p) => !main(p)), ...pair(lines.h, ...thin)], [...V0.filter((p) => !main(p)), ...pair(lines.v, ...thin)]];
  const [addH, addV] = [more(H1, H, V, box.v, box.h), more(V1, V, H, box.h, box.v)];
  H = [...H, ...addH]; V = [...V, ...addV];
  // 開口も立上りの一部（下に基礎の梁が続く）
  for (const o of openings?.list || []) if (o.dir !== 'D') (o.dir === 'H' ? H : V).push({ c: o.c, a: o.a, b: o.b, t: T, open: true });
  // 面の線が点線で続いているか（記号のない開口）
  const dash = longDashes(dashes);
  const dashed = (list, c, a, b) => [-1, 1].every((side) => {
    let sum = 0;
    for (const l of list) if (Math.abs(l.c - c - (side * T) / 2) < pt(12)) sum += Math.max(0, Math.min(l.b, b) - Math.max(l.a, a));
    return sum > (b - a) * 0.4;
  });
  const join = (list, dashLines) => {
    const out = [];
    for (const p of [...list].sort((x, y) => x.a - y.a)) {
      const w = out.filter((o) => Math.abs(o.c - p.c) <= pt(20) && (p.a <= o.b + pt(joinMm) || (p.a <= o.b + pt(gapMm) && dashed(dashLines, o.c, o.b, p.a)))).sort((x, y) => y.b - x.b)[0];
      if (!w) { out.push({ c: p.c, a: p.a, b: p.b, t: p.t, parts: p.open ? [] : [[p.a, p.b]], main: !p.open && main(p), sure: !p.open && p.t > T * 0.95 }); continue; }
      w.b = Math.max(w.b, p.b);
      if (p.open) continue;
      w.parts.push([p.a, p.b]); w.main ||= main(p);
      if (!w.sure && p.t > T * 0.95) Object.assign(w, { c: p.c, t: p.t, sure: true });
    }
    return out;
  };
  H = join(H, dash.h); V = join(V, dash.v);
  // 端を、ぶつかる壁の芯まで延ばす（角では内側の線が厚みの分だけ短い）
  const near = (cross, at, c) => cross.filter((k) => Math.abs(k.c - at) <= pt(190) && k.a - pt(100) <= c && k.b + pt(100) >= c).map((k) => k.c).sort((p, q) => Math.abs(p - at) - Math.abs(q - at))[0];
  const reach = (list, cross) => list.map((w) => {
    const a = near(cross, w.a, w.c), b = near(cross, w.b, w.c);
    return { ...w, a: Math.min(w.a, a ?? w.a), b: Math.max(w.b, b ?? w.b), ends: (a != null) + (b != null) };
  });
  [H, V] = [reach(H, V), reach(V, H)];
  // 片側の線だけが続く広い開口（ガレージの入口など。下に基礎の梁が続く）をつなぐ
  const bridge = (list, faces) => {
    const out = [];
    for (const w of [...list].sort((p, q) => p.a - q.a)) {
      const l = out.filter((k) => Math.abs(k.c - w.c) <= pt(20)).sort((p, q) => q.b - p.b)[0];
      if (l && w.a > l.b && w.a - l.b <= pt(7000) && faces.some((f) => f.w.toFixed(2) === pen && Math.abs(Math.abs(f.c - w.c) - w.t / 2) < pt(10) && f.a <= l.b + pt(100) && f.b >= w.a - pt(100))) { l.b = w.b; l.parts = [...l.parts, ...w.parts]; l.ends = 2; }
      else out.push(w);
    }
    return out;
  };
  H = bridge(H, lines.h); V = bridge(V, lines.v);
  // 短い組は、両端がほかの立上りにつながるときだけ残す（字の枠・記号の線がたまたま同じ間隔になったものを除く）
  const solidLen = (w) => w.parts.reduce((s, [a, b]) => s + b - a, 0);
  const keep = (w) => solidLen(w) >= pt(300) || (w.ends === 2 && w.b - w.a >= pt(400)) || (w.main && w.ends && solidLen(w) >= pt(160));
  H = H.filter(keep); V = V.filter(keep);
  const D = joinSlant(slantWalls(solid, mmPt, skip).filter((d) => d.w.toFixed(2) === pen).map((d) => d.s), H, V, T, pt, gapMm);
  // 片面だけの斜めの線（立上りのとなりを三角に打ち増した所など）。寸法はここもまたがない。
  // スラブの範囲を示す斜めの線は、立上りより細い線で描いてある（同じ太さで何十本もあるときは、その線なので使わない）
  const slants = solid.filter((s) => (s[4] || 0).toFixed(2) === pen && len(s) > pt(500) && !flat(s) && !upright(s) && !skip?.(s));
  return { ...network(H, V, D, T, pt), slants: slants.length <= 40 ? slants : [], thick: T };
}

/** 縦・横の点線の線分（面の線が点線で続いているかを見る） */
function longDashes(dashes) {
  const h = [], v = [];
  for (const s of dashes) {
    if (flat(s)) h.push({ c: (s[1] + s[3]) / 2, a: Math.min(s[0], s[2]), b: Math.max(s[0], s[2]) });
    else if (upright(s)) v.push({ c: (s[0] + s[2]) / 2, a: Math.min(s[1], s[3]), b: Math.max(s[1], s[3]) });
  }
  return { h, v };
}

/** 建物につながっていない小さなかたまり（独立基礎の四角・図面の記号など）を除く。いちばん大きなつながりと、900mm 以上の壁を含むつながりを残す */
function network(H, V, D, T, pt) {
  const all = [...H.map((w) => ({ w, k: 'H', s: [w.a, w.c, w.b, w.c] })), ...V.map((w) => ({ w, k: 'V', s: [w.c, w.a, w.c, w.b] })), ...D.map((s) => ({ s, k: 'D' }))];
  const id = all.map((_, i) => i), root = (i) => { while (id[i] !== i) i = id[i] = id[id[i]]; return i; };
  const m = T * 0.8;
  const touch = (p, q) => {
    // 同じ芯の上で、玄関の開口1つ分だけ離れている組は、同じ立上りの続き
    if (p.k !== 'D' && p.k === q.k) return Math.abs(p.w.c - q.w.c) <= pt(20) && Math.max(p.w.a, q.w.a) - Math.min(p.w.b, q.w.b) <= pt(1300);
    const box = (s) => [Math.min(s[0], s[2]) - m, Math.min(s[1], s[3]) - m, Math.max(s[0], s[2]) + m, Math.max(s[1], s[3]) + m];
    const [a, b] = [box(p.s), box(q.s)];
    if (a[0] > b[2] || b[0] > a[2] || a[1] > b[3] || b[1] > a[3]) return false;
    if (p.k !== 'D' && q.k !== 'D') return true;
    // 斜めの壁は、端がもう一方の壁に近いか
    const dist = ([x, y], s) => { const l = len(s) || 1, t = Math.max(0, Math.min(1, ((x - s[0]) * (s[2] - s[0]) + (y - s[1]) * (s[3] - s[1])) / (l * l))); return Math.hypot(x - s[0] - t * (s[2] - s[0]), y - s[1] - t * (s[3] - s[1])); };
    return Math.min(dist([p.s[0], p.s[1]], q.s), dist([p.s[2], p.s[3]], q.s), dist([q.s[0], q.s[1]], p.s), dist([q.s[2], q.s[3]], p.s)) < T * 1.6;
  };
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (touch(all[i], all[j])) id[root(i)] = root(j);
  const size = new Map(), longest = new Map();
  all.forEach((e, i) => { const r = root(i); size.set(r, (size.get(r) || 0) + len(e.s)); longest.set(r, Math.max(longest.get(r) || 0, len(e.s))); });
  const most = Math.max(0, ...size.values());
  const ok = all.filter((_, i) => { const r = root(i); return size.get(r) === most || longest.get(r) >= pt(900); });
  return { H: ok.filter((e) => e.k === 'H').map((e) => e.w), V: ok.filter((e) => e.k === 'V').map((e) => e.w), D: ok.filter((e) => e.k === 'D').map((e) => e.s) };
}

// ---------------------------------------------------------------- 建物の内と外・外まわりの線

/**
 * 立上りの内側と外側を分け、外まわりの立上りの芯を角だけの多角形で求める。
 * 1) 立上りをます目に描く。玄関などの開口（同じ芯の上は 1300mm、直交する壁までは 1700mm まで）はふさぐ
 * 2) 外から塗りつぶし、塗れなかったいちばん大きなかたまりを建物とする
 * 3) 建物の縁をたどり、縁のそばにある立上りの芯に置きかえる（袖壁など細い出っ張りは削る）
 * @returns { inside(x, y), corners: [[x, y]...] } または null
 */
export function footprint(walls, mmPt, { openMm = 1300, reachMm = 1700, cellMm = 30 } = {}) {
  const pt = (mm) => mm / mmPt, T = walls.thick, cell = pt(cellMm);
  if (walls.H.length < 2 || walls.V.length < 2) return null;
  const close = (list, cross) => {
    // 同じ芯の上の開口をふさぐ
    const out = [];
    for (const w of [...list].sort((p, q) => p.a - q.a)) {
      const l = out.filter((k) => Math.abs(k.c - w.c) <= pt(15) && w.a - k.b <= pt(openMm)).sort((p, q) => q.b - p.b)[0];
      if (l) l.b = Math.max(l.b, w.b); else out.push({ c: w.c, a: w.a, b: w.b });
    }
    // 端の先 reachMm 以内に直交する壁があれば、そこまで延ばす
    for (const w of out) {
      const hit = (at, dir) => cross.filter((k) => k.a - T <= w.c && k.b + T >= w.c && (k.c - at) * dir > -pt(20) && (k.c - at) * dir <= pt(reachMm)).map((k) => k.c).sort((p, q) => (p - q) * dir)[0];
      w.b = Math.max(w.b, hit(w.b, 1) ?? w.b); w.a = Math.min(w.a, hit(w.a, -1) ?? w.a);
    }
    return out;
  };
  const H = close(walls.H, walls.V), V = close(walls.V, walls.H), D = walls.D;
  const xs = [...H.flatMap((w) => [w.a, w.b]), ...V.map((w) => w.c)], ys = [...V.flatMap((w) => [w.a, w.b]), ...H.map((w) => w.c)];
  const m = pt(900), x0 = Math.min(...xs) - m, y0 = Math.min(...ys) - m;
  const nx = Math.ceil((Math.max(...xs) + m - x0) / cell), ny = Math.ceil((Math.max(...ys) + m - y0) / cell);
  if (nx * ny > 4e6) return null;
  const grid = new Uint8Array(nx * ny);
  const fill = (ax, ay, bx, by) => {
    for (let y = Math.max(0, Math.round((ay - y0) / cell)); y < Math.min(ny, Math.round((by - y0) / cell)); y++) {
      for (let x = Math.max(0, Math.round((ax - x0) / cell)); x < Math.min(nx, Math.round((bx - x0) / cell)); x++) grid[y * nx + x] = 1;
    }
  };
  const e = T / 2;
  for (const w of H) fill(w.a - e, w.c - e, w.b + e, w.c + e);
  for (const w of V) fill(w.c - e, w.a - e, w.c + e, w.b + e);
  for (const s of D) {
    const n = Math.ceil((len(s) / cell) * 2);
    for (let k = 0; k <= n; k++) { const x = s[0] + ((s[2] - s[0]) * k) / n, y = s[1] + ((s[3] - s[1]) * k) / n; fill(x - e, y - e, x + e, y + e); }
  }
  const outer = flood(grid, nx, ny);
  let mask = new Uint8Array(nx * ny);
  for (let i = 0; i < mask.length; i++) mask[i] = outer[i] ? 0 : 1;
  // 細い出っ張り（袖壁・飛び出した壁）を削る
  const r = Math.round(pt(260) / 2 / cell) + 1;
  mask = largest(dilate(erode(mask, nx, ny, r), nx, ny, r), nx, ny);
  if (!mask) return null;
  const at = (x, y) => { const i = Math.floor((x - x0) / cell), j = Math.floor((y - y0) / cell); return i >= 0 && j >= 0 && i < nx && j < ny && !!mask[j * nx + i]; };
  const loop = trace(mask, nx, ny).map(([x, y]) => [x0 + x * cell, y0 + y * cell]);
  const corners = onWalls(loop, { H, V, D }, T, cell, pt);
  let area = 0;
  for (let i = 0; i < corners.length; i++) { const [ax, ay] = corners[i], [bx, by] = corners[(i + 1) % corners.length]; area += (ax * by - bx * ay) / 2; }
  // 小さすぎるかたまり（物置の凡例の図など）は建物とみなさない
  if (corners.length < 4 || Math.abs(area) * mmPt * mmPt < 12e6) return null;
  return { inside: at, corners };
}

/** ます目の外側（ふちからたどれる空いた所） */
function flood(wall, nx, ny) {
  const out = new Uint8Array(nx * ny), q = new Int32Array(nx * ny);
  let h = 0, t = 0;
  const push = (i) => { if (!out[i] && !wall[i]) { out[i] = 1; q[t++] = i; } };
  for (let x = 0; x < nx; x++) { push(x); push((ny - 1) * nx + x); }
  for (let y = 0; y < ny; y++) { push(y * nx); push(y * nx + nx - 1); }
  while (h < t) {
    const i = q[h++], x = i % nx, y = (i - x) / nx;
    if (x > 0) push(i - 1); if (x < nx - 1) push(i + 1);
    if (y > 0) push(i - nx); if (y < ny - 1) push(i + nx);
  }
  return out;
}

/** たて・よこ r ますの四角で、削る（erode）・広げる（dilate） */
const slide = (m, nx, ny, r, keepAll) => {
  const pass = (src, n1, n2, idx) => {
    const o = new Uint8Array(src.length);
    for (let j = 0; j < n2; j++) {
      let cnt = 0;
      const v = (i) => (i >= 0 && i < n1 ? src[idx(i, j)] : 0);
      for (let i = -r; i <= r; i++) cnt += v(i);
      for (let i = 0; i < n1; i++) { o[idx(i, j)] = keepAll ? (cnt === 2 * r + 1 ? 1 : 0) : (cnt > 0 ? 1 : 0); cnt += v(i + r + 1) - v(i - r); }
    }
    return o;
  };
  return pass(pass(m, nx, ny, (i, j) => j * nx + i), ny, nx, (i, j) => i * nx + j);
};
const erode = (m, nx, ny, r) => slide(m, nx, ny, r, true);
const dilate = (m, nx, ny, r) => slide(m, nx, ny, r, false);

/** いちばん大きなかたまりだけを残す */
function largest(m, nx, ny) {
  const comp = new Int32Array(m.length).fill(-1), q = new Int32Array(m.length);
  let best = -1, size = 0;
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || comp[s] >= 0) continue;
    let h = 0, t = 0;
    comp[s] = s; q[t++] = s;
    while (h < t) {
      const i = q[h++], x = i % nx;
      for (const j of [x > 0 ? i - 1 : -1, x < nx - 1 ? i + 1 : -1, i - nx, i + nx]) if (j >= 0 && j < m.length && m[j] && comp[j] < 0) { comp[j] = s; q[t++] = j; }
    }
    if (t > size) { size = t; best = s; }
  }
  if (best < 0) return null;
  const o = new Uint8Array(m.length);
  for (let i = 0; i < m.length; i++) if (comp[i] === best) o[i] = 1;
  return o;
}

/** かたまりの外の縁を、ますの角を1つずつたどった点の列にする（左回り。いちばん長い輪） */
function trace(m, nx, ny) {
  const on = (x, y) => x >= 0 && y >= 0 && x < nx && y < ny && m[y * nx + x];
  const W = nx + 1, next = new Map();
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    if (!on(x, y)) continue;
    if (!on(x, y - 1)) next.set(y * W + x, y * W + x + 1);
    if (!on(x + 1, y)) next.set(y * W + x + 1, (y + 1) * W + x + 1);
    if (!on(x, y + 1)) next.set((y + 1) * W + x + 1, (y + 1) * W + x);
    if (!on(x - 1, y)) next.set((y + 1) * W + x, y * W + x);
  }
  const seen = new Set();
  let best = [];
  for (const k0 of next.keys()) {
    if (seen.has(k0)) continue;
    const loop = [];
    for (let k = k0; k !== undefined && !seen.has(k); k = next.get(k)) { seen.add(k); loop.push([k % W, Math.floor(k / W)]); }
    if (loop.length > best.length) best = loop;
  }
  return best;
}

/** 縁をたどった点の列を、そばにある立上りの芯に置きかえて、角だけの多角形にする */
function onWalls(loop, { H, V, D }, T, cell, pt) {
  const n = loop.length, near = 1.6 * cell, runs = [];
  const label = (p, q) => {
    const x = (p[0] + q[0]) / 2, y = (p[1] + q[1]) / 2, vert = p[0] === q[0];
    const list = vert ? V : H, c = vert ? x : y, t = vert ? y : x;
    let best = null;
    list.forEach((w, i) => {
      const off = Math.abs(Math.abs(c - w.c) - T / 2);
      if (off <= near && t >= w.a - T / 2 - near && t <= w.b + T / 2 + near && (!best || off < best.off)) best = { off, id: (vert ? 'V' : 'H') + i };
    });
    if (best) return best.id;
    for (let i = 0; i < D.length; i++) {
      const s = D[i], l = len(s), ux = (s[2] - s[0]) / l, uy = (s[3] - s[1]) / l;
      const u = (x - s[0]) * ux + (y - s[1]) * uy, off = Math.abs((x - s[0]) * uy - (y - s[1]) * ux);
      if (u >= -T && u <= l + T && off <= T + near) return 'D' + i;
    }
    return null;
  };
  for (let i = 0; i < n; i++) {
    const p = loop[i], q = loop[(i + 1) % n], id = label(p, q), last = runs[runs.length - 1];
    if (last && last.id === id) { last.n++; last.end = q; } else runs.push({ id, n: 1, start: p, end: q });
  }
  // 短い所（角・壁の切れ目の継ぎ目）を除き、同じ壁が続く所は1つにまとめる
  let list = runs.filter((r) => r.id && r.n * cell >= pt(r.id[0] === 'D' ? 100 : 200));
  for (let changed = true; changed && list.length > 1;) {
    changed = false;
    for (let i = 0; i < list.length; i++) {
      const j = (i + 1) % list.length;
      if (i !== j && list[i].id === list[j].id) { list[i].end = list[j].end; list.splice(j, 1); changed = true; break; }
    }
  }
  const lineOf = (id) => {
    const i = Number(id.slice(1));
    if (id[0] === 'H') return [0, 1, H[i].c];
    if (id[0] === 'V') return [1, 0, V[i].c];
    const s = D[i], l = len(s), a = (s[3] - s[1]) / l, b = -(s[2] - s[0]) / l;
    return [a, b, a * s[0] + b * s[1]];
  };
  const pts = [];
  for (let i = 0; i < list.length; i++) {
    const p = list[i], q = list[(i + 1) % list.length], [a, b, c] = lineOf(p.id), [d, e, f] = lineOf(q.id), det = a * e - b * d;
    if (Math.abs(det) > 0.2) { pts.push([(c * e - b * f) / det, (a * f - c * d) / det]); continue; }
    // 平行な壁へ移る所（小さな食い違い）：移る位置で直角に曲げる
    const mid = [(p.end[0] + q.start[0]) / 2, (p.end[1] + q.start[1]) / 2];
    if (p.id[0] === 'H') pts.push([mid[0], H[Number(p.id.slice(1))].c], [mid[0], q.id[0] === 'H' ? H[Number(q.id.slice(1))].c : mid[1]]);
    else if (p.id[0] === 'V') pts.push([V[Number(p.id.slice(1))].c, mid[1]], [q.id[0] === 'V' ? V[Number(q.id.slice(1))].c : mid[0], mid[1]]);
    else pts.push(mid);
  }
  // 重なった点・一直線上の点を除く
  for (let changed = true; changed && pts.length > 4;) {
    changed = false;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i - 1 + pts.length) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
      const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < pt(20) || Math.abs(cross) < 0.05 * Math.hypot(c[0] - a[0], c[1] - a[1])) { pts.splice(i, 1); changed = true; break; }
    }
  }
  return pts;
}

/**
 * 外まわりの立上りの、玄関などの広い開口（openMm まで）をつないだ立上りを返す。
 * 外まわりでは開口の下にも基礎の梁が続くが、部屋の中の広い切れ目は廊下なのでつながない。
 */
export function closeOuter(walls, corners, mmPt, { openMm = 1300 } = {}) {
  const near = walls.thick * 0.5, gap = openMm / mmPt;
  const H = walls.H.map((w) => ({ ...w })), V = walls.V.map((w) => ({ ...w }));
  corners.forEach((p, i) => {
    const q = corners[(i + 1) % corners.length], h = Math.abs(p[1] - q[1]) < 0.5;
    if (!h && Math.abs(p[0] - q[0]) >= 0.5) return; // 斜めの辺
    const list = h ? H : V, k = h ? 0 : 1, c = (p[1 - k] + q[1 - k]) / 2, a = Math.min(p[k], q[k]), b = Math.max(p[k], q[k]);
    // この辺の上にある立上りを、辺のはしからはしまで順にたどり、狭い切れ目をつなぐ
    const on = list.filter((w) => Math.abs(w.c - c) <= near && w.b > a - near && w.a < b + near).sort((x, y) => x.a - y.a);
    if (!on.length) return;
    let cur = on[0];
    if (cur.a > a && cur.a - a <= gap) cur.a = a;
    for (const w of on.slice(1)) {
      if (w.a - cur.b > gap) { cur = w; continue; }
      cur.b = Math.max(cur.b, w.b); cur.parts = [...cur.parts, ...w.parts]; list.splice(list.indexOf(w), 1);
    }
    if (cur.b < b && b - cur.b <= gap) cur.b = b;
  });
  return { ...walls, H, V };
}

// ---------------------------------------------------------------- 空きスパン

/**
 * 空きスパン：部屋をはさんで向かい合う立上りの間の寸法（芯から芯）。
 * あいだにほかの立上りがなく、minFace 以上の幅で向かい合っている組を1つのスパンとする。同じ2本の壁の組は1回だけ。
 * @param inside 建物の中かどうか @param size mmScale の結果
 * @returns [{ dir: 'x' | 'y', a, b, mm, runs: [[t0, t1]...] }]（dir 'x'＝横向きの寸法：x が a〜b の間。runs は向かい合っている範囲＝y の範囲）
 */
export function freeSpans(walls, inside, size, mmPt, { minMm = 300, minFace = 250 } = {}) {
  const out = [];
  const scan = (list, dir) => {
    const [u, v] = dir === 'x' ? [0, 1] : [1, 0]; // 寸法の向きと、壁の向き
    const slants = [...walls.D, ...(walls.slants || [])];
    const cuts = [...new Set([...list.flatMap((w) => [w.a, w.b]), ...slants.flatMap((s) => [s[v], s[v + 2]])])].sort((p, q) => p - q);
    // 向かい合う2本の間を、斜めの壁が横切っているか
    const slanted = (p, q, t) => slants.some((s) => {
      const [t0, t1] = [s[v], s[v + 2]];
      if (Math.abs(t1 - t0) < 0.1 || t < Math.min(t0, t1) || t > Math.max(t0, t1)) return false;
      const at = s[u] + ((s[u + 2] - s[u]) * (t - t0)) / (t1 - t0);
      return at > p + 0.5 && at < q - 0.5;
    });
    const pairs = new Map();
    for (let i = 1; i < cuts.length; i++) {
      const m = (cuts[i] + cuts[i - 1]) / 2;
      if (cuts[i] - cuts[i - 1] < 0.05) continue;
      const act = list.filter((w) => w.a <= m && w.b >= m).sort((p, q) => p.c - q.c);
      for (let k = 1; k < act.length; k++) {
        const p = act[k - 1], q = act[k], c = (p.c + q.c) / 2;
        if (slanted(p.c, q.c, m)) continue;
        // 建物の外（L 字の外側・中庭）をはさむ組は数えない。真ん中が壁の上に来ることもあるので3か所で見る
        if ([0.5, 0.35, 0.65].filter((f) => { const v = p.c + (q.c - p.c) * f; return dir === 'x' ? inside(v, m) : inside(m, v); }).length < 2) continue;
        const key = `${Math.round(p.c * 2)}|${Math.round(q.c * 2)}`;
        const e = pairs.get(key) || pairs.set(key, { a: p.c, b: q.c, runs: [] }).get(key);
        const last = e.runs[e.runs.length - 1];
        if (last && cuts[i - 1] - last[1] < 0.05) last[1] = cuts[i]; else e.runs.push([cuts[i - 1], cuts[i]]);
      }
    }
    for (const e of pairs.values()) {
      const runs = e.runs.filter(([p, q]) => (q - p) * mmPt >= minFace), mm = size[dir](e.a, e.b);
      if (runs.length && mm >= minMm) out.push({ dir, a: e.a, b: e.b, mm, runs });
    }
  };
  scan(walls.V, 'x'); scan(walls.H, 'y');
  return out;
}

// ---------------------------------------------------------------- 寸法線の置き場所

/** 寸法線の字の大きさ・線からのすき間（pt） */
export const SPAN_TEXT = 7.5;
const DIGIT = 0.56; // 数字1字の幅（字の大きさに対する割合。Helvetica Bold）

/**
 * 空きスパンの寸法線を引く場所を決める。現場の手書きと同じ並べ方にする：
 *   1) 外まわりの立上りに沿って見える間隔は、建物の外側に一列に並べる（上・下・左・右）
 *   2) そこに出てこない間隔は、その部屋の中に引く
 * どちらも、図面の字・もとの寸法線・先に置いた寸法線と、できるだけ重ならない所を選ぶ。
 * @param spans freeSpans の結果 @param corners 外まわりの角 @param words 図面の字（mergeWords） @param solid 点線を除いた線
 * @returns [{ dir, a, b, mm, at, label: { x, y, turn } }]（at＝線を引く位置：dir 'x' なら y、'y' なら x。turn＝数字を縦向きに書く）
 */
export function placeSpans(spans, corners, words, solid, mmPt, { size = SPAN_TEXT } = {}) {
  const pt = (mm) => mm / mmPt, out = [], boxes = words.map((w) => w.box), taken = [];
  // 数字の後ろにある線の数（記号や引き出し線と重なると読みにくい）
  const near = segIndex(solid), behind = (b) => { const r = Math.max(b.x1 - b.x0, b.y1 - b.y0) / 2; return near((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, r).filter((s) => crossesBox(s, b)).length; };
  const hits = (list, b, m = 0) => list.reduce((n, o) => n + (o.x0 - m < b.x1 && o.x1 + m > b.x0 && o.y0 - m < b.y1 && o.y1 + m > b.y0 ? 1 : 0), 0);
  // もとの寸法線など、長い縦・横の線（重ねて引くと見分けられない）
  const lines = { x: [], y: [] };
  for (const s of solid) {
    if (flat(s)) lines.x.push([(s[1] + s[3]) / 2, Math.min(s[0], s[2]), Math.max(s[0], s[2])]);
    else if (upright(s)) lines.y.push([(s[0] + s[2]) / 2, Math.min(s[1], s[3]), Math.max(s[1], s[3])]);
  }
  for (const d of ['x', 'y']) lines[d] = lines[d].filter((l) => l[2] - l[1] > pt(200)).sort((p, q) => p[0] - q[0]);
  const along = (dir, at, a, b) => lines[dir].reduce((n, [c, p, q]) => (Math.abs(c - at) < 1.6 ? n + Math.max(0, Math.min(q, b) - Math.max(p, a)) : n), 0) / (b - a);
  // 数字の置き方：線のまん中（だめなら左右にずらす）で、横の寸法は線の上・縦の寸法は線の左
  const box = (dir, u0, u1, v0, v1) => (dir === 'x' ? { x0: u0, x1: u1, y0: v0, y1: v1 } : { x0: v0, x1: v1, y0: u0, y1: u1 });
  const labels = (s, at) => {
    const w = String(s.mm).length * size * DIGIT, l = s.b - s.a, m = (s.a + s.b) / 2, res = [];
    for (const shift of l > w * 2 ? [0, 0.22, -0.22, 0.34, -0.34] : [0]) for (const side of [1, -1]) {
      const u = m + shift * l - w / 2;
      // 縦の寸法は、数字を左に90度回して書く（字の上が左）
      const v = s.dir === 'x' ? (side > 0 ? [at + 1.2, at + 1.2 + size * 0.75] : [at - 1.2 - size * 0.75, at - 1.2]) : (side > 0 ? [at - 1.2 - size * 0.75, at - 1.2] : [at + 1.2, at + 1.2 + size * 0.75]);
      const b = box(s.dir, u, u + w, v[0], v[1]);
      res.push({ b, cost: hits(boxes, b, 0.4) * 5 + hits(taken, b, 0.8) * 8 + Math.min(4, behind(b) * 0.3) + Math.abs(shift) * 1.2 + (side > 0 ? 0 : 0.6),
        label: s.dir === 'x' ? { x: u, y: v[0], turn: false } : { x: v[1], y: u, turn: true } });
    }
    return res.sort((p, q) => p.cost - q.cost)[0];
  };
  const best = (s, ats) => {
    let win = null;
    for (const { at, cost } of ats) {
      const l = labels(s, at), line = box(s.dir, s.a, s.b, at - 0.8, at + 0.8);
      const c = cost + l.cost + hits(boxes, line, 0.3) * 1.1 + hits(taken, line, 0.8) * 3 + along(s.dir, at, s.a, s.b) * 6;
      if (!win || c < win.c) win = { c, at, l, line };
    }
    return win;
  };
  const put = (s, w) => {
    taken.push(w.line, w.l.b);
    out.push({ dir: s.dir, a: s.a, b: s.b, mm: s.mm, at: w.at, label: w.l.label });
  };
  // 1) 外まわり。その側から見える外まわりの線（それより外に建物がない所）に、向かい合っている範囲の端が届いている組
  const xs = corners.map((p) => p[0]), ys = corners.map((p) => p[1]);
  const T = pt(WALL_MM), used = new Set();
  for (const [dir, sign] of [['x', 1], ['x', -1], ['y', -1], ['y', 1]]) {
    const v = dir === 'x' ? 1 : 0, u = 1 - v, far = sign > 0 ? Math.max(...(v ? ys : xs)) : Math.min(...(v ? ys : xs));
    const edges = corners.map((p, i) => [p, corners[(i + 1) % corners.length]]).filter(([p, q]) => Math.abs(p[v] - q[v]) < 0.5).map(([p, q]) => ({ c: (p[v] + q[v]) / 2, a: Math.min(p[u], q[u]), b: Math.max(p[u], q[u]) }));
    const seen = (e, m) => !edges.some((o) => o !== e && (o.c - e.c) * sign > 0.5 && o.a < m && o.b > m);
    const side = [];
    for (const e of edges) for (const s of spans) {
      const m = (s.a + s.b) / 2;
      if (s.dir !== dir || s.a < e.a - T || s.b > e.b + T || !seen(e, m)) continue;
      if (s.runs.some((r) => Math.abs((sign > 0 ? r[1] : r[0]) - e.c) < T)) side.push({ s, e });
    }
    // 同じ側の寸法は、できるだけ1本の線に並べる（建物の凹みが深い所は、その壁の近くに引く）
    const rows = new Map();
    for (const k of side.sort((p, q) => p.s.a - q.s.a)) {
      const deep = Math.abs(far - k.e.c) > pt(1400) ? k.e.c : far;
      (rows.get(deep) || rows.set(deep, []).get(deep)).push(k.s);
    }
    for (const [c, list] of rows) {
      let win = null;
      for (let d = 260; d <= 1500; d += 40) {
        const at = c + sign * pt(d);
        const cost = list.reduce((n, s) => n + best(s, [{ at, cost: 0 }]).c, 0) + (d / 1000) * list.length * 0.8;
        if (!win || cost < win.cost) win = { at, cost };
      }
      for (const s of list) { put(s, best(s, [{ at: win.at, cost: 0 }])); used.add(s); }
    }
  }
  // 2) 部屋の中。向かい合っている範囲の、立上りから少し離れた所
  for (const s of [...spans].filter((k) => !used.has(k)).sort((p, q) => q.b - q.a - (p.b - p.a))) {
    const ats = [];
    for (const [t0, t1] of s.runs) {
      const l = t1 - t0, m = Math.min(l * 0.3, pt(330));
      for (let k = 0; k <= 24; k++) {
        const at = t0 + m + ((l - 2 * m) * k) / 24;
        // となりの寸法とつながる所を選ぶ
        const chain = out.some((o) => o.dir === s.dir && Math.abs(o.at - at) < 0.8 && (Math.abs(o.a - s.b) < 1 || Math.abs(o.b - s.a) < 1));
        ats.push({ at, cost: (chain ? -0.8 : 0) + Math.abs(k - 12) / 40 - Math.min(1, l / pt(1500)) * 0.5 });
      }
      for (const o of out) if (o.dir === s.dir && o.at > t0 + m && o.at < t1 - m && (Math.abs(o.a - s.b) < 1 || Math.abs(o.b - s.a) < 1)) ats.push({ at: o.at, cost: -0.8 });
    }
    const w = best(s, ats);
    if (w) put(s, w);
  }
  return out;
}

/** 線分が箱の中を通るか */
export function crossesBox([ax, ay, bx, by], b) {
  let t0 = 0, t1 = 1;
  for (const [p, q, lo, hi] of [[ax, bx - ax, b.x0, b.x1], [ay, by - ay, b.y0, b.y1]]) {
    if (Math.abs(q) < 1e-9) { if (p < lo || p > hi) return false; continue; }
    const u = (lo - p) / q, v = (hi - p) / q;
    t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
  }
  return t0 <= t1;
}

/** 寸法線を塗るものにする（線・両はしの短い線・数字） */
export function spanPaint(spans, hex, { tick = 2.5, size = SPAN_TEXT } = {}) {
  const out = [];
  for (const { page, dir, a, b, mm, at, label } of spans) {
    const p = (u, v) => (dir === 'x' ? [u, v] : [v, u]), dim = (points) => out.push({ kind: 'dim', page, hex, width: 0.7, points });
    dim([p(a, at), p(b, at)]);
    for (const u of [a, b]) dim([p(u, at - tick), p(u, at + tick)]);
    out.push({ kind: 'label', page, hex, x: label.x, y: label.y, text: String(mm), size, turn: label.turn });
  }
  return out;
}

// ---------------------------------------------------------------- 1ページ分をまとめて読む

/**
 * 基礎伏図1ページの形を読む。
 * @param words mergeWords の結果 @param solid 点線を除いた線 @param dashes 点線 @param grid 通り芯 { xs, ys } @param exclude 見ない範囲（凡例の表など）
 * @returns { mmPt, thick, openings, corners, spans } または null（縮尺が分からない・立上りが読めない図面）
 *   corners は外まわりが確かに読めたときだけ。spans は寸法線の置き場所まで決めたもの
 */
export function readPlanShape({ words, solid, dashes, grid, exclude = [] }) {
  const mmPt = mmPerPt(words, grid);
  if (!mmPt) return null;
  const out = (w) => !exclude.some((b) => w.cx > b.x0 && w.cx < b.x1 && w.cy > b.y0 && w.cy < b.y1);
  const skip = (s) => exclude.some((b) => Math.min(s[0], s[2]) >= b.x0 - 3 && Math.max(s[0], s[2]) <= b.x1 + 3 && Math.min(s[1], s[3]) >= b.y0 - 3 && Math.max(s[1], s[3]) <= b.y1 + 3);
  const drawn = words.filter(out), found = findOpenings(drawn, solid, dashes, mmPt);
  const walls = foundationWalls(solid, mmPt, { dashes, openings: found, skip }), fp = footprint(walls, mmPt);
  const res = { mmPt, thick: walls.thick, openings: found.list, corners: null, spans: [] };
  if (!fp) return res;
  // 人通口はほとんどが建物の中にある。そうでなければ外まわりを読みまちがえているので、外まわりと寸法は出さない
  const inside = found.list.filter((o) => { const x = (o.line[0] + o.line[2]) / 2, y = (o.line[1] + o.line[3]) / 2, m = walls.thick; return [[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]].some(([dx, dy]) => fp.inside(x + dx, y + dy)); });
  if (inside.length < found.list.length * 0.6) return res;
  res.corners = fp.corners;
  const spans = freeSpans(closeOuter(walls, fp.corners, mmPt), fp.inside, mmScale(grid, words, mmPt), mmPt);
  // 数字を置くじゃまになるもの：図面の字と、色を塗る開口
  const holes = found.list.map((o) => ({ box: { x0: Math.min(o.line[0], o.line[2]) - walls.thick / 2, x1: Math.max(o.line[0], o.line[2]) + walls.thick / 2, y0: Math.min(o.line[1], o.line[3]) - walls.thick / 2, y1: Math.max(o.line[1], o.line[3]) + walls.thick / 2 } }));
  res.spans = placeSpans(spans, fp.corners, [...drawn, ...holes], solid, mmPt);
  return res;
}
