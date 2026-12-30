// 屋根の高さの地図（solid.js）を、まっすぐな辺の面に直す：屋根の面・鼻隠し・軒天・壁
import { solve, unjog, G, cellOf, depths, posOf, isAlong, med, ORDER } from './solid.js';
import { SIDE } from './place.js';
import { trace, ringArea } from './shape.js';
import { components } from './grid.js';

const at = (p, x, y) => (p.ax === 'x' ? p.a * x : p.a * y) + p.b;
export { at };

/** 高さの地図を、少ない数の平らな面で説明する。L：ますごとの面の番号、P：面の式 */
function label(R) {
  const { W, H, z, x0, y0 } = R, N = W * H, X = (q) => x0 + (q % W + 0.5) * G, Y = (q) => y0 + (Math.floor(q / W) + 0.5) * G, A = [];
  for (const p of [...R.planes, ...Object.values(R.S).flatMap((e) => e.runs.map((r) => r.pl).filter(Boolean))]) if (!A.some((q) => q.ax === p.ax && q.a === p.a && q.b === p.b)) A.push(p);
  // いちばん多くのますに合う面から順に選ぶ。ほとんど同じ面は、先に選んだほうにふくまれる
  const free = new Uint8Array(N), P = [], TOL = 115; let left = 0; for (let q = 0; q < N; q++) if (z[q] > 0) { free[q] = 1; left++; }
  const gain = (p) => { let n = 0, e = 0; for (let y = 0, q = 0; y < H; y++) for (let x = 0; x < W; x++, q++) if (free[q]) { const v = p.ax === 'x' ? X(q) : Y(q); if (p.r0 !== undefined && (v < p.r0 - 700 || v > p.r1 + 700)) continue; const d = Math.abs(p.a * v + p.b - z[q]); if (d < TOL) { n++; e += d; } } return n - e / TOL * 0.6 - (p.made ? n * 0.04 : 0); };
  while (P.length < 24) { let b = null; for (const p of A) { const g = gain(p); if (!b || g > b.g) b = { g, p }; } if (!b || b.g * G * G < (b.p.r0 !== undefined && !b.p.made ? 2e5 : 7e5)) break; P.push({ ax: b.p.ax, a: b.p.a, b: b.p.b, r0: b.p.r0, r1: b.p.r1 }); for (let q = 0; q < N; q++) if (free[q] && Math.abs(at(b.p, X(q), Y(q)) - z[q]) < TOL) { free[q] = 0; left--; } }
  // どの式にも合わない広い所は、そこだけの面を作る
  const rest = components(W, H, (q) => free[q] === 1);
  for (const c of rest.comps) { if (c.area * G * G < 6e5) continue; const Q = []; for (let q = 0; q < N; q++) if (rest.label[q] === c.id) Q.push(q); const s = Q.filter((_, i) => i % Math.max(1, Math.floor(Q.length / 400)) === 0), g = (o) => med(s.filter((q) => rest.label[q + 5 * o] === c.id && rest.label[q - 5 * o] === c.id).map((q) => (z[q + 5 * o] - z[q - 5 * o]) / (10 * G))), gx = g(1), gy = g(W), ax = Math.abs(gx) > Math.abs(gy) ? 'x' : 'y', v = ax === 'x' ? gx : gy, a = Math.abs(v) < 0.03 ? 0 : v; P.push({ ax, a, b: med(s.map((q) => z[q] - a * (ax === 'x' ? X(q) : Y(q)))) }); }
  // ますごとに、いちばん近い面。まわり（片側 200mm）の合いぐあいで決める
  const L = new Int16Array(N).fill(-1), best = new Float32Array(N).fill(-1e9), ok = new Uint8Array(N), r = 5, S = new Float32Array((W + 1) * (H + 1));
  P.forEach((p, i) => { const inside = (q) => { const v = p.ax === 'x' ? X(q) : Y(q); return p.r0 === undefined || (v > p.r0 - 700 && v < p.r1 + 700); };
    for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { const q = y * W + x; ok[q] = z[q] > 0 && inside(q) && Math.abs(at(p, X(q), Y(q)) - z[q]) < TOL ? 1 : 0; row += ok[q]; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + row; } }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const q = y * W + x; if (!ok[q]) continue; const a = Math.max(0, x - r), b = Math.min(W, x + r + 1), c = Math.max(0, y - r), d = Math.min(H, y + r + 1), v = S[d * (W + 1) + b] - S[c * (W + 1) + b] - S[d * (W + 1) + a] + S[c * (W + 1) + a] - Math.abs(at(p, X(q), Y(q)) - z[q]) * 0.8; if (v > best[q]) { best[q] = v; L[q] = i; } }
  });
  for (let k = 0; k < 60; k++) { let n = 0; const M = L.slice(); for (let q = W; q < N - W; q++) { if (z[q] <= 0 || L[q] >= 0) continue; let b = -1, d = 1e9; for (const o of [1, -1, W, -W]) if (L[q + o] >= 0) { const e = Math.abs(at(P[L[q + o]], X(q), Y(q)) - z[q]); if (e < d) { d = e; b = L[q + o]; } } if (b >= 0) { M[q] = b; n++; } } L.set(M); if (!n) break; }
  // たまたま高さが合っただけの小さな所は、全体としていちばん合う面に直す
  const pt = parts(L, W, H); for (const c of pt.comps) { if (c.area * G * G > 2.5e6) continue; const id = pt.label, Q = []; for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) if (id[y * W + x] === c.id) Q.push(y * W + x); const err = (p) => Q.reduce((a, q) => a + Math.abs(at(p, X(q), Y(q)) - z[q]), 0) / Q.length, E = P.map(err), b = E.indexOf(Math.min(...E)); if (E[b] < E[c.l] * 0.6 - 5) for (const q of Q) L[q] = b; }
  // となり合う2つの面の境は、交わる線にそろえる。小さな切れ端・細い筋は、となりの面に合わせる
  crumbs(R, L, P, X, Y); for (let k = 0; k < 3; k++) { border(R, L, P, X, Y); crumbs(R, L, P, X, Y); }
  mend(R, L, P, X, Y); crumbs(R, L, P, X, Y); slim(R, L, P, X, Y); crumbs(R, L, P, X, Y);
  const f = new Float32Array(N); for (let q = 0; q < N; q++) f[q] = L[q] >= 0 ? at(P[L[q]], X(q), Y(q)) : 0;
  return { L, P, f, X, Y };
}
/** 0.3m² より小さい切れ端と、240mm より細い筋を、となりの面にふくめる。高さが合わない軒先の筋は外す */
function crumbs(R, L, P, X, Y) {
  const { W, H, z, C } = R;
  for (let k = 0; k < 5; k++) {
    let n = 0; const c = parts(L, W, H);
    for (const p of c.comps) {
      const each = (f) => { for (let y = p.y0; y <= p.y1; y++) for (let x = p.x0; x <= p.x1; x++) if (c.label[y * W + x] === p.id) f(y * W + x); }, B = {}; let solid = 0, deep = 0;
      each((q) => { if ([3, -3, 3 * W, -3 * W].every((o) => c.label[q + o] === p.id)) deep++; }); if (p.area * G * G > 3e5 && deep > p.area * 0.12) continue;
      each((q) => { if (C.some((a) => a[q] === 1)) solid++; for (const o of [1, -1, W, -W]) { const l = L[q + o]; if (l >= 0 && c.label[q + o] !== p.id) { const e = B[l] || (B[l] = { l, n: 0, d: 0 }); e.n++; e.d += Math.abs(at(P[l], X(q), Y(q)) - z[q]); } } });
      const N = Object.values(B).sort((u, v) => v.n / (1 + v.d / v.n / 120) - u.n / (1 + u.d / u.n / 120)), b = N[0]; if (b && (b.d / b.n < 420 || solid > p.area * 0.5)) { n++; each((q) => { L[q] = b.l; }); } else if (solid < p.area * 0.5) { n++; each((q) => { L[q] = -1; }); }
    }
    if (!n) break;
  }
}
/** 3つの面が集まる所：近くにある面のうち、高さの地図にいちばん合うものにする */
function mend(R, L, P, X, Y) {
  const { W, H, z } = R, M = L.slice(), D = 9;
  for (let y = D; y < H - D; y++) for (let x = D; x < W - D; x++) {
    const q = y * W + x; if (L[q] < 0) continue; const e = Math.abs(at(P[L[q]], X(q), Y(q)) - z[q]); if (e < 40) continue;
    let b = L[q], m = e - 25; for (let v = -D; v <= D; v += 3) for (let u = -D; u <= D; u += 3) { const l = L[q + v * W + u]; if (l < 0 || l === b) continue; const d = Math.abs(at(P[l], X(q), Y(q)) - z[q]); if (d < m) { m = d; b = l; } } M[q] = b;
  }
  L.set(M);
}
/** 280mm の四角が入らない細い所（首でつながった切れ端・軒先の筋）を、高さの合うとなりの面へ移す。合う面がなく、下に壁もなければ外す */
function slim(R, L, P, X, Y) {
  const { W, H, z, C } = R, r = 3, N = W * H, h = new Uint16Array(N), v = new Uint16Array(N), M = new Int16Array(N).fill(-1);
  for (let q = 0; q < N; q++) h[q] = L[q] < 0 ? 0 : q % W && L[q - 1] === L[q] ? h[q - 1] + 1 : 1;
  for (let q = 0; q < N; q++) { const x = q % W, c = L[q] >= 0 && x + r < W && L[q + r] === L[q] && h[q + r] > 2 * r; v[q] = c ? (q >= W && v[q - W] && L[q - W] === L[q] ? v[q - W] + 1 : 1) : 0; }
  for (let q = 0; q < N; q++) if (v[q] > 2 * r) for (let y = 0; y <= 2 * r; y++) for (let x = -r; x <= r; x++) M[q - y * W + x] = L[q];
  for (let y = 6; y < H - 6; y++) for (let x = 6; x < W - 6; x++) { const q = y * W + x; if (L[q] < 0 || M[q] >= 0) continue; let b = -1, m = 420; for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) { const l = M[q + j * W + i]; if (l < 0) continue; const d = Math.abs(at(P[l], X(q), Y(q)) - z[q]) + (Math.abs(i) + Math.abs(j)) * 4; if (d < m) { m = d; b = l; } } if (b >= 0 || !C.some((a) => a[q] === 1)) L[q] = b; }
}
/** 面 a と b が接する所で、境をまっすぐな交わりの線にする（棟なら低いほう、谷なら高いほうの式を取る） */
function border(R, L, P, X, Y) {
  const { W, H } = R, N = W * H, pair = new Map(), D = 11;
  for (let q = W; q < N - W; q++) for (const o of [1, W]) { const a = L[q], b = L[q + o]; if (a < 0 || b < 0 || a === b) continue; const k = Math.min(a, b) * 64 + Math.max(a, b); if (!pair.has(k)) pair.set(k, []); pair.get(k).push(q); }
  for (const [k, Q] of pair) {
    const a = P[k >> 6], b = P[k & 63], ia = k >> 6, ib = k & 63, gap = Q.filter((q) => Math.abs(at(a, X(q), Y(q)) - at(b, X(q), Y(q))) < 130); if (gap.length < 12 || gap.length < Q.length * 0.4) continue;
    // 棟か谷か：境から少し離れたますで、どちらの式が小さいか
    let min = 0, max = 0; for (const q of gap) for (const o of [6, -6, 6 * W, -6 * W]) { const v = L[q + o]; if (v !== ia && v !== ib) continue; const d = at(P[v], X(q + o), Y(q + o)) - at(v === ia ? b : a, X(q + o), Y(q + o)); if (d < -25) min++; else if (d > 25) max++; }
    if (Math.abs(min - max) < (min + max) * 0.3) continue; const low = min > max, near = new Uint8Array(N); for (const q of gap) { const x = q % W, y = (q / W) | 0; for (let v = Math.max(0, y - D); v <= Math.min(H - 1, y + D); v++) for (let u = Math.max(0, x - D); u <= Math.min(W - 1, x + D); u++) near[v * W + u] = 1; }
    for (let q = 0; q < N; q++) if (near[q] && (L[q] === ia || L[q] === ib)) { const va = at(a, X(q), Y(q)), vb = at(b, X(q), Y(q)); if (Math.abs(va - vb) < 330) L[q] = (va < vb) === low ? ia : ib; }
  }
}
/** 同じ番号のますの、つながったかたまり */
function parts(L, W, H) {
  const label = new Int32Array(W * H), comps = [], st = [];
  for (let s = 0; s < W * H; s++) { if (L[s] < 0 || label[s]) continue; const id = comps.length + 1, c = { id, l: L[s], area: 0, x0: W, y0: H, x1: 0, y1: 0 }; st.push(s); label[s] = id; while (st.length) { const q = st.pop(), x = q % W, y = (q / W) | 0; c.area++; c.x0 = Math.min(c.x0, x); c.x1 = Math.max(c.x1, x); c.y0 = Math.min(c.y0, y); c.y1 = Math.max(c.y1, y); for (const o of [x > 0 ? q - 1 : -1, x < W - 1 ? q + 1 : -1, q - W, q + W]) if (o >= 0 && o < W * H && !label[o] && L[o] === c.l) { label[o] = id; st.push(o); } } comps.push(c); }
  return { label, comps };
}

/** 2つの面の交わる線：[通る点x, 点y, 向きx, 向きy]。平行なら null */
function cross(a, b) {
  const nx = (a.ax === 'x' ? a.a : 0) - (b.ax === 'x' ? b.a : 0), ny = (a.ax === 'y' ? a.a : 0) - (b.ax === 'y' ? b.a : 0), c = b.b - a.b, D = Math.hypot(nx, ny);
  return D < 0.02 ? null : [nx * c / D / D, ny * c / D / D, -ny / D, nx / D];
}
const meet = ([x0, y0, ux, uy], [x1, y1, vx, vy]) => { const d = ux * vy - uy * vx; if (Math.abs(d) < 0.08) return null; const t = ((x1 - x0) * vy - (y1 - y0) * vx) / d; return [x0 + ux * t, y0 + uy * t]; };
const foot = ([x0, y0, ux, uy], [x, y]) => { const t = (x - x0) * ux + (y - y0) * uy; return [x0 + ux * t, y0 + uy * t]; };

/**
 * ますの範囲の輪郭を、となりの種類ごとの線の並びにする。kind(内のます, 外のます) → 名前。line(名前) があれば、その線の上にのせる
 * @returns 輪ごとに [{ k, p:[始まり], q:[終わり] }, …]（たて・よこの辺か、交わりの線）
 */
function edgesOf(R, box, test, kind, line) {
  const { W, x0, y0 } = R, P = (c) => [x0 + c[0] * G, y0 + c[1] * G], out = [];
  for (const ring of trace(box, test, 1)) {
    if (Math.abs(ringArea(ring)) < 30) continue; const U = [], n = ring.length; // 1ますずつの歩み
    for (let i = 0; i < n; i += 2) { let [x, y] = [ring[i], ring[i + 1]]; const ex = ring[(i + 2) % n], ey = ring[(i + 3) % n], dx = Math.sign(ex - x), dy = Math.sign(ey - y); while (x !== ex || y !== ey) { const a = dx > 0 ? [x, y] : dx < 0 ? [x - 1, y - 1] : dy > 0 ? [x - 1, y] : [x, y - 1], b = dx > 0 ? [x, y - 1] : dx < 0 ? [x - 1, y] : dy > 0 ? [x, y] : [x - 1, y - 1]; U.push({ x, y, h: dx ? 1 : 0, k: kind(a[1] * W + a[0], b[1] * W + b[0]) }); x += dx; y += dy; } }
    // 同じ相手の歩みをまとめる。4ますまでの切れ端は、となりに入れる
    let S = []; for (const u of U) { const l = S[S.length - 1]; if (l && l.k === u.k) l.u.push(u); else S.push({ k: u.k, u: [u] }); }
    const join = () => { for (let ch = true; ch && S.length > 1;) { ch = false; if (S[0].k === S[S.length - 1].k) { S[0].u.unshift(...S.pop().u); ch = true; continue; } for (let i = 1; i < S.length; i++) if (S[i].k === S[i - 1].k) { S[i - 1].u.push(...S[i].u); S.splice(i, 1); ch = true; break; } } };
    join(); for (;;) { if (S.length < 3) break; let i = 0; S.forEach((g, j) => { if (g.u.length < S[i].u.length) i = j; }); if (S[i].u.length > 4) break; const m = S.length, a = S[(i + m - 1) % m], b = S[(i + 1) % m]; if (a.u.length >= b.u.length) a.u.push(...S[i].u); else b.u.unshift(...S[i].u); S.splice(i, 1); join(); }
    // それぞれを、たて・よこの折れ線（浅い段はならす）か、交わりの線にする
    for (const g of S) { g.ln = line(g.k); if (g.ln && !near(g, g.ln, P)) g.ln = null; if (!g.ln) g.c = chain(g.u); }
    // 続きの辺が少しだけずれているときは、長いほうにそろえる
    const m = S.length; for (let r = 0; r < 2 && m > 1; r++) S.forEach((g, i) => { const f = S[(i + m - 1) % m]; if (g.ln || f.ln) return; const a = f.c[f.c.length - 1], b = g.c[0]; if (a.h === b.h && a.v !== b.v && Math.abs(a.v - b.v) < 5) { if (a.n >= b.n) b.v = a.v; else a.v = b.v; } });
    if (m === 1 && !S[0].ln) { const p = unjog(ring, 190 / G), e = []; for (let i = 0; i < p.length; i += 2) e.push({ k: S[0].k, p: P([p[i], p[i + 1]]), q: P([p[(i + 2) % p.length], p[(i + 3) % p.length]]) }); out.push(e); continue; }
    const J = S.map((g, i) => { // g の始まりの点
      const f = S[(i + m - 1) % m], o = P([g.u[0].x, g.u[0].y]), la = f.ln || seg(f.c[f.c.length - 1], P), lb = g.ln || seg(g.c[0], P); let v = meet(la, lb);
      if (v && Math.hypot(v[0] - o[0], v[1] - o[1]) < 620) return [v, v]; if (g.ln || f.ln) { v = foot(g.ln || f.ln, g.ln && !f.ln ? foot(la, o) : o); return [v, v]; } return [foot(la, o), foot(lb, o)];
    });
    const e = []; S.forEach((g, i) => { const a = J[i][1], b = J[(i + 1) % m][0]; if (J[i][0] !== a) e.push({ k: g.k, p: J[i][0], q: a }); if (g.ln) { e.push({ k: g.k, p: a, q: b, ln: true }); return; } let p = a; for (let j = 1; j < g.c.length; j++) { const v = meet(seg(g.c[j - 1], P), seg(g.c[j], P)); if (v) { e.push({ k: g.k, p, q: v }); p = v; } } e.push({ k: g.k, p, q: b }); });
    out.push(e.filter((v) => Math.hypot(v.p[0] - v.q[0], v.p[1] - v.q[1]) > 1));
  }
  return out;
}
const near = (g, ln, P) => { let far = 0; for (const u of g.u) { const p = P([u.x, u.y]), f = foot(ln, p); far += Math.hypot(p[0] - f[0], p[1] - f[1]); } return far / g.u.length < 260; };
const seg = (c, P) => { const p = P(c.h ? [0, c.v] : [c.v, 0]); return c.h ? [0, p[1], 1, 0] : [p[0], 0, 0, 1]; };
/** たて・よこの歩みの並びを、辺の並び {h:よこか, v:位置, n:長さ} にして、浅い段をならす */
function chain(U) {
  let C = []; for (const u of U) { const l = C[C.length - 1]; if (l && l.h === u.h && l.v === (u.h ? u.y : u.x)) l.n++; else C.push({ h: u.h, v: u.h ? u.y : u.x, n: 1 }); }
  for (;;) { let i = -1; C.forEach((c, j) => { if (c.n < 5 && C.length > 1 && (i < 0 || c.n < C[i].n)) i = j; }); if (i < 0) break; const a = C[i - 1], b = C[i + 1]; if (a && b) { const l = a.n >= b.n ? a : b; l.n = a.n + b.n; C.splice(i - 1, 3, l); } else C.splice(i, 1); }
  return C;
}
export { label, parts, edgesOf, cross };

/** 折れ線 [u,z,…] から、ずれ eps までの点を間引く */
function tidy(p, eps = 34) { const q = []; for (let i = 0; i < p.length; i += 2) q.push([p[i], p[i + 1]]); if (q[0][0] > q[q.length - 1][0]) q.reverse(); const o = [q[0]]; let k = 0; while (k < q.length - 1) { let m = k + 1; for (let t = q.length - 1; t > k + 1; t--) { const [ax, ay] = q[k], [bx, by] = q[t]; let bad = false; for (let i = k + 1; i < t; i++) if (Math.abs(ay + (by - ay) * (q[i][0] - ax) / (bx - ax || 1) - q[i][1]) > eps) { bad = true; break; } if (!bad) { m = t; break; } } o.push(q[m]); k = m; } return o.flat(); }

/** 同じ平らな面で横につながる壁を、1枚にまとめる（上や下の高さが変わる所は、段にする） */
function joinWalls(walls) {
  const L = [...walls].sort((a, b) => (a.s < b.s ? -1 : a.s > b.s ? 1 : a.d - b.d || a.u0 - b.u0)), O = [];
  for (const w of L) {
    const o = O.find((o) => o.s === w.s && Math.abs(o.d - w.d) < 2 && Math.abs(o.u1 - w.u0) < 30 && Math.min(o.top[o.top.length - 1], w.top[1]) - Math.max(o.bot[o.bot.length - 1], w.bot[1]) > 300);
    if (!o) { O.push(w); continue; } const step = (a, b) => (Math.abs(a[a.length - 1] - b[1]) < 6 ? [...a, ...b.slice(2)] : [...a, a[a.length - 2], b[1], ...b.slice(2)]); o.top = step(o.top, w.top); o.bot = step(o.bot, w.bot); o.u1 = w.u1;
  }
  return O;
}
/** 1ます（40mm）だけずれた壁を、長いほうの線にそろえる */
function align(walls) {
  for (const ax of [0, 1]) { // 0：x の位置、1：y の位置
    const V = new Map(), put = (v, n) => V.set(Math.round(v), (V.get(Math.round(v)) || 0) + n), pos = (w, u, d) => SIDE[w.s].xy(u, d)[ax]; for (const w of walls) { const flat = (SIDE[w.s].o === 'h') === (ax === 1); if (flat) put(pos(w, w.u0, w.d), w.u1 - w.u0); else { put(pos(w, w.u0, w.d), 1); put(pos(w, w.u1, w.d), 1); } }
    const L = [...V].sort((a, b) => a[0] - b[0]), to = new Map(); for (let i = 0; i < L.length;) { let j = i; while (j + 1 < L.length && L[j + 1][0] - L[j][0] < 60 && L[j + 1][0] - L[i][0] < 100) j++; const b = L.slice(i, j + 1).sort((a, c) => c[1] - a[1])[0][0]; for (let k = i; k <= j; k++) to.set(L[k][0], b); i = j + 1; }
    for (const w of walls) { const S = SIDE[w.s], mv = (u, d) => { const p = S.xy(u, d); p[ax] = to.get(Math.round(p[ax])) ?? p[ax]; return p; }; if ((S.o === 'h') === (ax === 1)) w.d = S.d(...mv(w.u0, w.d)); else { const a = S.u(...mv(w.u0, w.d)), b = S.u(...mv(w.u1, w.d)); w.top[0] = w.bot[0] = w.u0 = a; w.top[w.top.length - 2] = w.bot[w.bot.length - 2] = w.u1 = b; } }
  }
}

/**
 * 平面と立面から、家の立体を作る
 * @returns {{ roofs:[{pl,rings}], edges:[{s,d,p,t}], soffits:[{pl,t,rings}], walls:[{s,d,u0,u1,top,bot}], lines:[{k,p}], box }} 面は平面の mm。s は向き（b/r/t/l）、u・d は SIDE の座標
 */
export function buildHouse(P, opt) {
  const R = solve(P, opt); if (!R) return null; const { W, H, x0, y0, C } = R, N = W * H, { L, P: PL, f: z, X, Y } = label(R), up = C[1] || null, solid = (q) => z[q] > 0 && (C[0][q] === 1 || (up && up[q] === 1));
  // 屋根の厚み（端の板の高さ）：立面の、軒・けらばの帯から
  const thick = {}; for (const s of ORDER) { const e = R.S[s], v = []; if (e) e.seg.forEach((l) => l.forEach((g, n) => { if (g.k === 'b' && n && g.b > 2200 && l[n - 1].k === 'w' && (n === l.length - 1 || l[n + 1].k === 'r') && g.b - g.a < 520) v.push(g.b - g.a); })); thick[s] = v.length > 8 ? Math.max(110, Math.min(330, med(v))) : 0; }
  const mid = med(Object.values(thick).filter(Boolean)) || 170; for (const s of ORDER) if (!thick[s]) thick[s] = mid; const tk = Math.min(...Object.values(thick));
  // 軒の下・ポーチの上（over）と、上の屋根の下へもぐる低い屋根（low）
  const over = new Uint8Array(N), low = new Int16Array(N).fill(-1); for (let q = 0; q < N; q++) if (z[q] > 0 && (up && R.E[1][q] && z[q] > R.zf - 400 ? up[q] !== 1 : !solid(q))) over[q] = 1;
  for (const s of ORDER) {
    const M = depths(s, R), c = cellOf(s, R), n = isAlong(s) ? W : H, o = R.E[0].o[s];
    for (let i = 0; i < n; i++) for (let j = 1; j < M; j++) { const q = c(i, j), r = c(i, j - 1); if (!(z[q] > 0 && z[r] > 0 && z[q] - z[r] > 180)) continue; const lift = up && z[q] > R.zf - 400, deep = lift ? (up[q] === 1 ? 0 : 60) : o; for (let k = 0; k < deep && j + k < M; k++) { const v = c(i, j + k); if (Math.abs(z[v] - z[q]) > 900 || (lift && up[v] === 1)) break; const h = at(PL[L[r]], X(v), Y(v)); if (h > z[v] - 120) break; over[v] = 1; if (low[v] < 0 && (C[0][v] || R.B[0][v] || R.E[0][v])) low[v] = L[r]; } }
  }
  const house = { roofs: [], edges: [], soffits: [], walls: [], lines: [], thick, tk };

  // 屋根の面と、その端の板・棟の線
  const seen = new Set();
  for (let l = 0; l < PL.length; l++) {
    const { label: id, comps } = components(W, H, (q) => L[q] === l || low[q] === l);
    for (const c of comps) {
      if (c.area < 20) continue; const pl = PL[l], h = (p) => at(pl, p[0], p[1]);
      const kind = (a, b) => { const v = h([X(a), Y(a)]); if (z[b] <= 0) return 'out'; if (low[a] === l && L[a] !== l) return over[b] ? 'down' : 'up'; const d = z[b] - v; return d > 110 ? 'up' : d < -110 ? 'down' : 'p' + L[b]; };
      const E = edgesOf(R, c, (x, y) => id[y * W + x] === c.id, kind, (k) => (k[0] === 'p' ? cross(pl, PL[+k.slice(1)]) : null)); if (!E.length) continue;
      house.roofs.push({ l, pl, rings: E.map((e) => e.flatMap((v) => v.p)), area: c.area * G * G });
      for (const e of E.flat()) {
        if (e.ln) { const m = +e.k.slice(1), k = [l, m].sort().join() + Math.round((e.p[0] + e.q[0]) / 900) + ',' + Math.round((e.p[1] + e.q[1]) / 900); if (!seen.has(k) && Math.hypot(e.p[0] - e.q[0], e.p[1] - e.q[1]) > 250) { seen.add(k); house.lines.push({ k: 'ridge', p: [...e.p, h(e.p), ...e.q, h(e.q)] }); } continue; }
        if (e.k !== 'out' && e.k !== 'down') continue; const hor = Math.abs(e.p[1] - e.q[1]) < Math.abs(e.p[0] - e.q[0]), s = hor ? (e.q[0] > e.p[0] ? 't' : 'b') : e.q[1] > e.p[1] ? 'r' : 'l', S = SIDE[s], a = [S.u(...e.p), h(e.p)], b = [S.u(...e.q), h(e.q)]; if (Math.abs(a[0] - b[0]) < 60) continue;
        house.edges.push({ s, d: S.d(...e.p), p: a[0] < b[0] ? [...a, ...b] : [...b, ...a], t: thick[s], l });
      }
    }
  }
  // 軒天・ポーチの天井
  for (let l = 0; l < PL.length; l++) { const { label: id, comps } = components(W, H, (q) => over[q] === 1 && L[q] === l); for (const c of comps) { if (c.area < 12) continue; const E = edgesOf(R, c, (x, y) => id[y * W + x] === c.id, (a, b) => (L[b] >= 0 && L[b] !== l && over[b] && Math.abs(z[b] - z[a]) < 110 ? 'p' + L[b] : 'x'), (k) => (k[0] === 'p' ? cross(PL[l], PL[+k.slice(1)]) : null)); if (E.length) house.soffits.push({ pl: PL[l], t: tk, rings: E.map((e) => e.flatMap((v) => v.p)) }); } }

  // 壁：ますごとの「壁のある高さ」を、手前のますとくらべて、見えている分だけを面にする
  const Y2 = R.two ? R.zf - 1500 : 0, roofAt = (q) => { if (up && up[q] === 1) return L[q]; if (C[0][q] !== 1) return -1; return over[q] ? low[q] : L[q]; }; // その柱の上の屋根
  const rise = (q) => (z[q] <= 0 || !solid(q) ? null : { b: C[0][q] === 1 ? 0 : Y2 - 250, l: roofAt(q) });
  for (const s of ORDER) {
    const S = SIDE[s], hor = isAlong(s), M = depths(s, R), c = cellOf(s, R), n = hor ? W : H, pos = posOf(s, R), U = (i) => (hor ? S.u(x0 + i * G, 0) : S.u(0, y0 + i * G));
    for (let j = 0; j < M; j++) {
      const w = pos(j * G), d = hor ? S.d(0, w) : S.d(w, 0), live = [null, null], end = (k) => { if (live[k]) house.walls.push(live[k]); live[k] = null; };
      for (let i = 0; i <= n; i++) {
        const q = i < n ? c(i, j) : -1, r = q >= 0 && j ? c(i, j - 1) : -1, a = q >= 0 ? rise(q) : null, b = r >= 0 ? rise(r) : null, T = [null, null], h = (l, k) => (l < 0 ? Y2 + 250 : at(PL[l], hor ? x0 + k * G : w, hor ? w : y0 + k * G));
        if (a) { const t = [h(a.l, i) - tk, h(a.l, i + 1) - tk]; if (!b) T[0] = { t, b: [a.b, a.b] }; else { if (b.b > a.b + 60) T[0] = { t: [b.b, b.b], b: [a.b, a.b] }; const f = [h(b.l, i), h(b.l, i + 1)]; if (t[0] - f[0] > 60 && a.l !== b.l) T[1] = { t, b: f }; } }
        T.forEach((v, k) => { if (!v) return end(k); let o = live[k]; if (!o || Math.abs(o.zt - v.t[0]) > 150 || Math.abs(o.zb - v.b[0]) > 150) { end(k); o = live[k] = { s, d, top: [U(i), v.t[0]], bot: [U(i), v.b[0]] }; } o.top.push(U(i + 1), v.t[1]); o.bot.push(U(i + 1), v.b[1]); o.zt = v.t[1]; o.zb = v.b[1]; });
      }
    }
  }
  for (const a of house.walls) { a.top = tidy(a.top); a.bot = tidy(a.bot); a.u0 = a.top[0]; a.u1 = a.top[a.top.length - 2]; delete a.zt; delete a.zb; } house.walls = house.walls.filter((a) => a.u1 - a.u0 > 50);
  align(house.walls); house.walls = joinWalls(house.walls);
  // 屋根・軒先の色と、ふき方（立面でいちばん広いもの）
  const most = (kind, f) => { const n = {}; for (const q of Object.values(P.sides)) for (const v of q.V.faces) if (v.kind === kind) n[v[f]] = (n[v[f]] || 0) + (v.area || 1); return (Object.entries(n).sort((a, c) => c[1] - a[1])[0] || [])[0]; };
  house.look = { roof: { kind: 'roof', name: '屋根', tone: most('roof', 'tone') || most('band', 'tone') || 'dark', pat: most('roof', 'pat') || 'v' }, band: { kind: 'band', name: '帯', tone: most('band', 'tone') || most('roof', 'tone') || 'dark' }, soffit: 'white' };
  const b = house.box = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9, z: 0 }; for (let q = 0; q < N; q++) if (z[q] > 0) { b.x0 = Math.min(b.x0, X(q) - G / 2); b.x1 = Math.max(b.x1, X(q) + G / 2); b.y0 = Math.min(b.y0, Y(q) - G / 2); b.y1 = Math.max(b.y1, Y(q) + G / 2); b.z = Math.max(b.z, z[q]); }
  return Object.assign(house, { score: R.score, R, z, L, over, low, planes: PL });
}
