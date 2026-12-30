// 平面図と立面図の向き・位置を合わせる。平面の四方（b 下・r 右・t 上・l 左）と、東西南北の立面図の組を決める
import { OUTDOOR } from './dict.js';
import { spans } from './shape.js';

/** その方角から家を正面に見たときの座標。u：右向き、d：奥向き（どちらも平面の mm） */
export const SIDE = {
  b: { u: (x, y) => x, d: (x, y) => -y, xy: (u, d) => [u, -d], o: 'h', out: 1 },
  r: { u: (x, y) => -y, d: (x, y) => -x, xy: (u, d) => [-d, -u], o: 'v', out: 1 },
  t: { u: (x, y) => -x, d: (x, y) => y, xy: (u, d) => [-u, d], o: 'h', out: -1 },
  l: { u: (x, y) => y, d: (x, y) => x, xy: (u, d) => [d, u], o: 'v', out: -1 },
};
export const ORDER = ['t', 'r', 'b', 'l']; // 上から時計回り
const DIRS = ['北', '東', '南', '西'];
export const CELL = 20;

/** 家の外形（室内＋壁）を、CELL mm のます目にする。{ x0, y0, W, H, a } a：1＝家の中・壁、2＝屋根のある外（ポーチなど） */
export function footOf(D) {
  const { res, box } = D, x0 = Math.floor(box.x0 / CELL) * CELL - 400, y0 = Math.floor(box.y0 / CELL) * CELL - 400, W = Math.ceil((box.x1 + 400 - x0) / CELL), H = Math.ceil((box.y1 + 400 - y0) / CELL), a = new Uint8Array(W * H), kind = new Map(D.rooms.map((r) => [r.id, r.kind]));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = Math.floor((x0 + (x + 0.5) * CELL) / res), j = Math.floor((y0 + (y + 0.5) * CELL) / res); if (i < 0 || j < 0 || i >= D.W || j >= D.H) continue;
    const q = j * D.W + i, f = D.fill[q]; a[y * W + x] = D.wall[q] ? 1 : f ? (OUTDOOR.has(kind.get(f)) ? 2 : 1) : 0;
  }
  const put = (r, v) => { for (let y = Math.max(0, Math.floor((r.y0 - y0) / CELL)); y < Math.min(H, (r.y1 - y0) / CELL); y++) for (let x = Math.max(0, Math.floor((r.x0 - x0) / CELL)); x < Math.min(W, (r.x1 - x0) / CELL); x++) if (!a[y * W + x]) a[y * W + x] = v; };
  for (const o of D.openings) if (o.ext) put(o.o === 'h' ? { x0: o.a, x1: o.b, y0: o.c - o.T / 2 - 10, y1: o.c + o.T / 2 + 10 } : { y0: o.a, y1: o.b, x0: o.c - o.T / 2 - 10, x1: o.c + o.T / 2 + 10 }, 1);
  const F = { x0, y0, W, H, a }; solidify(F); return F;
}
/** 家の中の小さな穴（白く抜けた収納など）をうめ、壁から飛び出した細かい切れ端を取る */
function solidify(F) {
  const { W, H, a } = F, out = new Uint8Array(W * H), q = [];
  for (let x = 0; x < W; x++) q.push(x, (H - 1) * W + x); for (let y = 0; y < H; y++) q.push(y * W, y * W + W - 1);
  for (const i of q) out[i] = 1;
  while (q.length) { const i = q.pop(), x = i % W; if (a[i] === 1) continue; for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < W * H && !out[j] && a[j] !== 1) { out[j] = 1; q.push(j); } }
  // 外から届かない所は家の中。ただし「屋根のある外」や、広い中庭は残す
  const seen = new Uint8Array(W * H);
  for (let s = 0; s < W * H; s++) { if (a[s] || out[s] || seen[s]) continue; const c = [s], st = [s]; seen[s] = 1; while (st.length) { const i = st.pop(); for (const j of [i - 1, i + 1, i - W, i + W]) if (!a[j] && !out[j] && !seen[j]) { seen[j] = 1; c.push(j); st.push(j); } } if (c.length * CELL * CELL < 3e6) for (const i of c) a[i] = 1; }
  // 壁の外へ突き出た、幅 60mm 以下の点（記号の切れ端）
  for (let r = 0; r < 2; r++) { const b = a.slice(); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (b[i] !== 1) continue; const h = (b[i - 1] === 1) + (b[i + 1] === 1), v = (b[i - W] === 1) + (b[i + W] === 1); if (h + v <= 1) a[i] = b[i - 1] === 2 || b[i + 1] === 2 ? 2 : 0; } }
}

/** 四方それぞれの、いちばん手前の面までの奥行き。[{u, d}]（家のない列は d=null） */
export function profile(F, s, hit = (v) => v === 1) {
  const S = SIDE[s], { W, H, a, x0, y0 } = F, hor = S.o === 'h', n = hor ? W : H, m = hor ? H : W, out = [];
  for (let i = 0; i < n; i++) {
    const k = s === 'b' || s === 'l' ? i : n - 1 - i; let d = null; // u が小さいほうから
    for (let j = 0; j < m && d === null; j++) { const e = s === 'b' || s === 'r' ? m - 1 - j : j, x = hor ? k : e, y = hor ? e : k; if (hit(a[y * W + x])) d = hor ? S.d(0, y0 + (e + (s === 'b' ? 1 : 0)) * CELL) : S.d(x0 + (e + (s === 'r' ? 1 : 0)) * CELL, 0); }
    out.push({ u: hor ? S.u(x0 + (k + 0.5) * CELL, 0) : S.u(0, y0 + (k + 0.5) * CELL), d });
  }
  return out;
}

/** 平面の外部の窓・戸を、その面の u で並べる */
export function openingsOn(D, s) {
  const S = SIDE[s]; return D.openings.filter((o) => o.ext && o.o === S.o && o.side === S.out).map((o) => { const p = S.o === 'h' ? [S.u(o.a, 0), S.u(o.b, 0)] : [S.u(0, o.a), S.u(0, o.b)]; return { t: o.t, u0: Math.min(...p), u1: Math.max(...p), d: S.o === 'h' ? S.d(0, o.c + S.out * o.T / 2) : S.d(o.c + S.out * o.T / 2, 0) }; });
}

/** 立面図の、高さ z（地盤から mm）での壁の左右の端 */
export function wallSpan(V, z) {
  const y = V.gl - z, R = V.faces.filter((f) => !['roof', 'band', 'step'].includes(f.kind)).flatMap((f) => f.rings), L = [...spans(R, 'h', y), ...V.wins.filter((w) => w.y0 < y && w.y1 > y).map((w) => [w.x0, w.x1])];
  return L.length ? [Math.min(...L.map((q) => q[0])), Math.max(...L.map((q) => q[1]))] : null;
}

/** 立面 V を平面のある面に当てたときの、ずれ（u = x + off）と、合いぐあい */
function fitOne(V, ops, ext, z) {
  const wins = V.wins.filter((w) => { const c = V.gl - (w.y0 + w.y1) / 2; return c > z - 1700 && c < z + 1500; }), e = wallSpan(V, z) || wallSpan(V, z - 700), cand = [];
  if (e && ext) cand.push(ext[0] - e[0], ext[1] - e[1]);
  for (const w of wins) for (const o of ops) if (Math.abs(w.x1 - w.x0 - (o.u1 - o.u0)) < 160) cand.push((o.u0 + o.u1 - w.x0 - w.x1) / 2);
  let best = { score: -1, off: 0, n: 0 };
  for (const c of cand) {
    const D = []; let s = 0;
    for (const w of wins) { const o = ops.map((q) => ({ q, a: q.u0 - w.x0 - c, b: q.u1 - w.x1 - c })).filter((q) => Math.abs(q.a) < 110 && Math.abs(q.b) < 110).sort((p, q) => Math.abs(p.a + p.b) - Math.abs(q.a + q.b))[0]; if (o) { D.push(c + (o.a + o.b) / 2); s += 1 - (Math.abs(o.a) + Math.abs(o.b)) / 400; } }
    const m = D.length; s -= 0.25 * (wins.length - m) + 0.15 * Math.max(0, ops.filter((o) => o.t !== 'open').length - m);
    if (e && ext) { const a = Math.abs(ext[0] - e[0] - c), b = Math.abs(ext[1] - e[1] - c); s += (a < 220 ? 0.8 - a / 400 : 0) + (b < 220 ? 0.8 - b / 400 : 0); }
    if (s > best.score) { D.sort((p, q) => p - q); best = { score: s, off: m ? D[m >> 1] : c, n: m }; }
  }
  return best;
}

/** 家の外形の左右の端（u） */
const extent = (F, s) => { const P = profile(F, s).filter((q) => q.d !== null); return P.length ? [P[0].u - CELL / 2, P[P.length - 1].u + CELL / 2] : null; };

/**
 * 平面（1階・2階…）と立面を合わせる
 * @returns {{ ok, turn, floors:[{D,F,dx,dy,z}], sides:{b:{V,off,score},…}, extra:[{V,s,off}] }}
 */
export function place(plans, views) {
  const P = plans.map((D, i) => ({ D, F: footOf(D), no: D.floorNo || i + 1 })).sort((a, b) => a.no - b.no); if (!P.length || !views.length) return { ok: false, reason: P.length ? 'noview' : 'noplan' };
  const base = P[0], ext = {}, ops = {}, T = {}; for (const s of ORDER) { ext[s] = extent(base.F, s); ops[s] = openingsOn(base.D, s); }
  const Z1 = 1500, fit = (i, s) => (T[`${i}${s}`] ??= fitOne(views[i], ops[s], ext[s], Z1));
  // 東西南北の名前がそろっていれば、4通りの回し方から選ぶ。名前がなければ、いちばん合う組にする
  let best = null;
  const named = views.every((v) => DIRS.includes(v.dir)) && new Set(views.map((v) => v.dir)).size === Math.min(4, new Set(views.map((v) => v.dir)).size);
  if (named) for (let r = 0; r < 4; r++) {
    const S = {}; let sum = 0; DIRS.forEach((d, i) => { const s = ORDER[(i + r) % 4], c = views.map((v, k) => (v.dir === d ? { k, ...fit(k, s) } : null)).filter(Boolean).sort((a, b) => b.score - a.score)[0]; if (c) { S[s] = c; sum += c.score; } });
    if (!best || sum > best.sum) best = { sum, S, turn: r };
  } else {
    const L = []; views.forEach((v, k) => ORDER.forEach((s) => L.push({ k, s, ...fit(k, s) }))); L.sort((a, b) => b.score - a.score); const S = {}, used = new Set(); let sum = 0;
    for (const q of L) if (!S[q.s] && !used.has(q.k) && q.score > 0.6) { S[q.s] = q; used.add(q.k); sum += q.score; } best = { sum, S, turn: 0 };
  }
  const sides = {}, extra = []; for (const [s, c] of Object.entries(best.S)) sides[s] = { V: views[c.k], off: c.off, score: c.score, n: c.n };
  views.forEach((V, k) => { if (Object.values(best.S).some((c) => c.k === k)) return; const i = DIRS.indexOf(V.dir), s = named ? ORDER[(i + best.turn) % 4] : null; if (s) extra.push({ V, s, off: fit(k, s).off, score: fit(k, s).score }); });
  // 上の階は、窓と壁の端で横・たての位置を合わせる
  const floors = P.map((p, i) => {
    if (!i) return { ...p, dx: 0, dy: 0, z: 0 };
    const z = 1500 + 2950 * (p.no - base.no), X = [], Y = [];
    for (const [s, q] of Object.entries(sides)) { const f = fitOne(q.V, openingsOn(p.D, s), extent(p.F, s), z); if (f.score < 0.5) continue; const du = q.off - f.off, S = SIDE[s]; if (S.o === 'h') X.push([S.xy(du, 0)[0], f.score]); else Y.push([S.xy(0, 0)[1] + (s === 'l' ? du : -du), f.score]); }
    const mean = (L) => { if (!L.length) return null; const m = L.sort((a, b) => b[1] - a[1])[0][0], N = L.filter((q) => Math.abs(q[0] - m) < 120); return N.reduce((a, q) => a + q[0] * q[1], 0) / N.reduce((a, q) => a + q[1], 0); };
    return { ...p, dx: mean(X) ?? base.D.box.x0 - p.D.box.x0, dy: mean(Y) ?? base.D.box.y0 - p.D.box.y0, z: 2950 * (p.no - base.no), sure: X.length && Y.length ? 1 : 0 };
  });
  return { ok: Object.keys(sides).length >= 2 && best.sum > 1.5, turn: best.turn, sum: best.sum, floors, sides, extra };
}
