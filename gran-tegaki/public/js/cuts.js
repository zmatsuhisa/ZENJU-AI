// 立面図のどこを切り取るか。枠（r）は紙の pt の四角、立面（V）の中は実寸 mm
import { spans, boxOf, inRings } from './shape.js';
import { joinRow } from './elev.js';

const DIR = /[東西南北]/;
export const DIRS = ['南', '東', '北', '西'];
export const LEAST = 14; // いちばん小さい枠（紙の pt。A3 で約5mm）
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** 見つけた立面の、はじめの枠：建物の外まわりに、少しゆとりをつける */
export function frameOf(V, mm, sh) {
  const m = 550, X = (v) => (v + V.at[0]) / mm, Y = (v) => (v + V.at[1]) / mm, b = V.box;
  return { x0: clamp(X(b.x0 - m), 0, sh.w), x1: clamp(X(b.x1 + m), 0, sh.w), y0: clamp(Y(b.y0 - m), 0, sh.h), y1: clamp(Y(V.gl + m * 0.8), 0, sh.h) };
}

/**
 * 読み取った立面ごとに、枠を1つずつ用意する。
 * 枠：{ id, vi:立面の番号（自分で囲んだ、どの立面でもない枠は -1）, dir:方位, on:使うか, r:直した範囲（なければ null）, home:はじめの範囲, mine:自分で囲んだ枠か, own:読み直した立面, fig:描くもの }
 */
export const firstCuts = (views, sh, on) => views.map(({ V, mm }, i) => ({ id: 'a' + i, vi: i, dir: V.dir, on: i === on, r: null, home: frameOf(V, mm, sh), mine: false, own: null, fig: null }));
/** いまの枠（直していなければ、はじめの枠） */
export const rectOf = (c) => c.r || c.home;

/**
 * 立面 V を枠 r で切り取る。
 * 建物を切っている側は「切れ目」（cut）、建物の外にある側は「外」（木や空の余白をつける）。枠の外にあるものは落とす
 * @returns {null | { V, box, cut:{l,t,r,b} }} null は「切らなくてよい（建物ぜんぶが枠の中）」
 */
export function cutView(V, mm, r) {
  const C = { x0: r.x0 * mm - V.at[0], x1: r.x1 * mm - V.at[0], y0: r.y0 * mm - V.at[1], y1: r.y1 * mm - V.at[1] }, E = 45, inY = ([a, b]) => Math.min(b, C.y1) - Math.max(a, C.y0) > 150, inX = ([a, b]) => Math.min(b, C.x1) - Math.max(a, C.x0) > 150;
  const over = (b) => b.x1 > C.x0 + 20 && b.x0 < C.x1 - 20 && b.y1 > C.y0 + 20 && b.y0 < C.y1 - 20, solid = V.faces.filter((f) => f.kind !== 'step');
  const at = (o, v, ok) => solid.some((f) => spans(f.rings, o, v).some(ok)); // その線の上に、建物があるか
  const cut = { l: at('v', C.x0 + E, inY) && at('v', C.x0 - E, inY), r: at('v', C.x1 - E, inY) && at('v', C.x1 + E, inY), t: at('h', C.y0 + E, inX) && at('h', C.y0 - E, inX), b: C.y1 < V.gl - 60 };
  const keep = V.faces.filter((f) => over(f.box)), all = keep.length === V.faces.length; if (all && !cut.l && !cut.r && !cut.t && !cut.b) return null; if (!keep.length) return { V: { ...V, faces: [], wins: [], shade: [], lines: [] }, box: C, cut, empty: true };
  const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: V.gl }; for (const f of keep) if (f.kind !== 'step' || keep.length < 2) { b.x0 = Math.min(b.x0, f.box.x0); b.x1 = Math.max(b.x1, f.box.x1); b.y0 = Math.min(b.y0, f.box.y0); }
  if (cut.l) b.x0 = C.x0; if (cut.r) b.x1 = C.x1; if (cut.t) b.y0 = C.y0;
  const W = { ...V, faces: keep, wins: V.wins.filter((w) => over(w)), shade: V.shade.filter((s) => over(boxOf(s))), lines: V.lines.filter((l) => over({ x0: Math.min(l.p[0], l.p[2]) - 25, x1: Math.max(l.p[0], l.p[2]) + 25, y0: Math.min(l.p[1], l.p[3]) - 25, y1: Math.max(l.p[1], l.p[3]) + 25 })), box: b };
  return { V: W, box: C, cut };
}
/** 切れ目がなく、まわりの余計なものを落としただけか（そのまま斜めの絵にも使える） */
export const whole = (k) => !k || (!k.empty && !k.cut.l && !k.cut.r && !k.cut.t && !k.cut.b);

const box4 = (p) => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); b = Math.max(b, p[i]); c = Math.min(c, p[i + 1]); d = Math.max(d, p[i + 1]); } return { x0: a, x1: b, y0: c, y1: d }; };
/** 枠 r の中に、読み取りずみの範囲 g からもれた線があるか（あれば、枠に合わせて読み直す） */
export function spills(sh, r, g) {
  let n = 0; for (const l of sh.lines) { const b = box4(l.p); if (b.x1 - b.x0 > sh.w * 0.82 || b.y1 - b.y0 > sh.h * 0.6) continue; const x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2; if (x > r.x0 && x < r.x1 && y > r.y0 && y < Math.min(r.y1, g.y1) && (x < g.x0 || x > g.x1 || y < g.y0)) n++; }
  return n > 5;
}
const union = (a, b) => ({ x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1) });

/** 枠をまたぐ線がなくなるまで、枠を広げる（囲んだ所をふくむ図ぜんたいを読むため）。広がりすぎるときは、もとの枠のまま */
export function grow(sh, r) {
  const g = { ...r }, L = sh.lines.map((l) => box4(l.p)).filter((b) => b.x1 - b.x0 < sh.w * 0.6 && b.y1 - b.y0 < sh.h * 0.6);
  for (let n = 0, more = true; more && n < 80; n++) { more = false; for (const b of L) if (b.x1 > g.x0 && b.x0 < g.x1 && b.y1 > g.y0 && b.y0 < g.y1 && (b.x0 < g.x0 || b.x1 > g.x1 || b.y0 < g.y0 || b.y1 > g.y1)) { g.x0 = Math.min(g.x0, b.x0 - 1); g.x1 = Math.max(g.x1, b.x1 + 1); g.y0 = Math.min(g.y0, b.y0 - 1); g.y1 = Math.max(g.y1, b.y1 + 1); more = true; } }
  return (g.x1 - g.x0) * (g.y1 - g.y0) < sh.w * sh.h * 0.6 ? g : { ...r };
}

/** 読み直した立面 V の外壁の名前と色あいを、はじめに読んだ立面 B の同じ所にそろえる */
function follow(V, B) {
  const votes = new Map(), wall = (f) => f.kind === 'wall' || f.kind === 'recess', dx = V.at[0] - B.at[0], dy = V.at[1] - B.at[1];
  for (const f of V.faces) if (wall(f)) { const b = f.box, m = votes.get(f.name) || votes.set(f.name, new Map()).get(f.name); for (const u of [0.2, 0.5, 0.8]) for (const v of [0.2, 0.5, 0.8]) { const x = b.x0 + (b.x1 - b.x0) * u, y = b.y0 + (b.y1 - b.y0) * v; if (!inRings(f.rings, x, y)) continue; const o = B.faces.find((q) => wall(q) && inRings(q.rings, x + dx, y + dy)); if (o) m.set(o, (m.get(o) || 0) + f.area); } }
  const to = new Map([...votes].map(([n, m]) => [n, [...m].sort((a, b) => b[1] - a[1])[0]]).filter(([, q]) => q).map(([n, q]) => [n, q[0]]));
  return { ...V, faces: V.faces.map((f) => (wall(f) && to.has(f.name) ? { ...f, name: to.get(f.name).name, tone: to.get(f.name).tone } : f)), lines: V.lines.map((l) => (to.has(l.tone) ? { ...l, tone: to.get(l.tone).name } : l)) };
}

/** 枠 c の、描く立面を作る：{ V, mm, cut }。cut は建物を途中で切っているときだけ */
function figOf(c, views) {
  const q = c.own || views[c.vi]; if (!q) return null; const V = q.V.dir === c.dir ? q.V : { ...q.V, dir: c.dir }, k = c.r ? cutView(V, q.mm, c.r) : null; if (k && k.empty) return null;
  return !k ? { V, mm: q.mm, cut: null } : whole(k) ? { V: k.V, mm: q.mm, cut: null } : { V, mm: q.mm, cut: k };
}
/**
 * 枠に合わせて、描く立面（c.fig）を用意する。読み取りずみの範囲からはみ出す枠と、自分で囲んだ枠は読み直す
 * @param read (範囲 {x0,y0,x1,y1,dir}) → Promise<{ V, mm } | null>
 * @returns 描けないときの理由（'read' 読み取れない / 'empty' 枠の中に建物がない）。描けるときは ''
 */
export async function settle(c, views, sh, read) {
  const base = c.own || views[c.vi], r = rectOf(c); c.fig = null;
  if (!base) { const g = grow(sh, r); c.own = (await read({ ...g, dir: c.dir })) || (g.x1 - g.x0 > r.x1 - r.x0 + 1 || g.y1 - g.y0 > r.y1 - r.y0 + 1 ? await read({ ...r, dir: c.dir }) : null); c.r ??= { ...r }; } else if (c.r && base.V.region && spills(sh, c.r, base.V.region)) { const q = await read({ ...union(c.r, base.V.region), dir: c.dir }); if (q) c.own = { ...q, V: follow(q.V, base.V) }; }
  if (!c.own && !views[c.vi]) return 'read'; c.fig = figOf(c, views); return c.fig ? '' : 'empty';
}
/** 斜めの外観づくりに使う立面。立面の一部を囲んだだけの枠は使わない。自分で囲んだ立面を先に */
export const forHouse = (cuts) => cuts.filter((c) => c.fig && !(c.mine && c.vi >= 0)).sort((a, b) => b.mine - a.mine).map((c) => ({ V: c.fig.V, mm: c.fig.mm }));

/** 自分で囲んだ枠が、どの立面の一部か（半分以上が、その立面の範囲に入っている）。なければ -1 */
export function belongs(r, views) {
  let k = -1, m = 0.5; const A = (r.x1 - r.x0) * (r.y1 - r.y0); views.forEach(({ V }, i) => { const g = V.region; if (!g) return; const v = Math.max(0, Math.min(r.x1, g.x1) - Math.max(r.x0, g.x0)) * Math.max(0, Math.min(r.y1, g.y1) - Math.max(r.y0, g.y0)) / A; if (v > m) { m = v; k = i; } }); return k;
}
/** 自分で囲んだ枠の方位：枠の中か、すぐ下にある「○側立面図」の字から */
export function dirNear(sh, r) {
  const T = joinRow(sh.texts).filter((t) => /立面/.test(t.s) && DIR.test(t.s) && t.s.length < 26 && t.cx > r.x0 - 20 && t.cx < r.x1 + 20 && t.cy > r.y0 && t.cy < r.y1 + 90).sort((a, b) => Math.abs(a.cy - r.y1) - Math.abs(b.cy - r.y1))[0]; return T ? T.s.match(/[東西南北]+/)[0] : '';
}
