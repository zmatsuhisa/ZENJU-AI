// mesh.js — 車体の曲面を作るための道具
// 考え方: 「外皮(skin)」という細かい格子を1枚作り、ドアや窓などの輪郭(符号付き距離)で切り抜いて部品にする。
// 単位はメートル。+X=車の前, +Y=上, +Z=車の右(運転席側)。
import * as THREE from '../vendor/three.module.min.js';

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// 折れ線の補間（単調・はみ出しなしの3次補間）。pts=[[x,y],...] xは昇順
export function curve(pts) {
  const n = pts.length, x = pts.map(p => p[0]), y = pts.map(p => p[1]), d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((y[i + 1] - y[i]) / (x[i + 1] - x[i]));
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return v => {
    if (v <= x[0]) return y[0];
    if (v >= x[n - 1]) return y[n - 1];
    let i = 0; while (v > x[i + 1]) i++;
    const h = x[i + 1] - x[i], t = (v - x[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * y[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

// ---- 2次元の輪郭（符号付き距離。内側がプラス） ----
export function poly(pts, r = 0) {
  const n = pts.length;
  let area = 0;
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const P = area < 0 ? [...pts].reverse() : pts, Q = r ? insetPoly(P, r) : P;
  const X = new Float64Array(n), Y = new Float64Array(n), U = new Float64Array(n), V = new Float64Array(n), K = new Float64Array(n); // 何万回も呼ぶので先に計算しておく
  for (let i = 0; i < n; i++) { const a = Q[i], b = Q[(i + 1) % n]; X[i] = a[0]; Y[i] = a[1]; U[i] = b[0] - a[0]; V[i] = b[1] - a[1]; K[i] = 1 / (U[i] * U[i] + V[i] * V[i] || 1e-12); }
  // 区画に分けて「近くにある辺」と真ん中が内側かどうかを覚えておき、その辺だけを調べる。輪郭から大きく離れた所は、だいたいの距離で足りる
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i < n; i++) { x0 = Math.min(x0, X[i]); x1 = Math.max(x1, X[i]); y0 = Math.min(y0, Y[i]); y1 = Math.max(y1, Y[i]); }
  const FAR = .16, G = 40, u0 = x0 - FAR, v0 = y0 - FAR, gx = (x1 - x0 + FAR * 2) / G, gy = (y1 - y0 + FAR * 2) / G, cells = new Array(G * G), wide = Math.sqrt(gx * gx + gy * gy);
  const to = (i, x, y) => { const wx = x - X[i], wy = y - Y[i], ex = U[i], ey = V[i]; let t = (wx * ex + wy * ey) * K[i]; t = t < 0 ? 0 : t > 1 ? 1 : t; const dx = wx - ex * t, dy = wy - ey * t; return dx * dx + dy * dy; };
  const cell = c => {
    const cx = u0 + (c % G + .5) * gx, cy = v0 + ((c / G | 0) + .5) * gy; let best = 1e9, on = false;
    for (let i = 0; i < n; i++) { const d = to(i, cx, cy), wy = cy - Y[i]; if (d < best) best = d; if (wy < 0 !== wy - V[i] < 0 && cx - X[i] < U[i] * wy / V[i]) on = !on; }
    best = Math.sqrt(best); const L = [], lim = (best + wide * 1.001) ** 2; if (best <= FAR + wide) for (let i = 0; i < n; i++) if (to(i, cx, cy) <= lim) L.push(i);
    return cells[c] = { cx, cy, on, best, L };
  };
  return (x, y) => {
    let best = 1e9, inside = false; const gi = Math.floor((x - u0) / gx), gj = Math.floor((y - v0) / gy);
    if (n > 6) {
      if (!(gi >= 0 && gj >= 0 && gi < G && gj < G)) { const a = Math.max(x0 - x, 0, x - x1), b = Math.max(y0 - y, 0, y - y1); return r - Math.sqrt(a * a + b * b); }
      const c = cells[gj * G + gi] || cell(gj * G + gi), cx = c.cx, cy = c.cy, L = c.L; inside = c.on;
      if (c.best > FAR + wide) { const d = c.best - Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)); return (inside ? d : -d) + r; }
      const ax = cx < x ? cx : x, bx = cx < x ? x : cx, ay = cy < y ? cy : y, by = cy < y ? y : cy;
      for (let k = 0; k < L.length; k++) { // 真ん中から縦→横とたどって、辺をまたいだ回数で内外を決める
        const i = L[k], X0 = X[i], Y0 = Y[i], ex = U[i], ey = V[i], wx = x - X0, wy = y - Y0; let t = (wx * ex + wy * ey) * K[i]; t = t < 0 ? 0 : t > 1 ? 1 : t; const dx = wx - ex * t, dy = wy - ey * t, d = dx * dx + dy * dy; if (d < best) best = d;
        if (X0 <= cx !== X0 + ex <= cx) { const q = Y0 + ey * (cx - X0) / ex; if (q > ay && q <= by) inside = !inside; }
        if (wy < 0 !== wy - ey < 0) { const q = X0 + ex * wy / ey; if (q > ax && q <= bx) inside = !inside; }
      }
      const d = Math.sqrt(best); return (inside ? d : -d) + r;
    }
    for (let i = 0; i < n; i++) {
      const wx = x - X[i], wy = y - Y[i], ex = U[i], ey = V[i]; let t = (wx * ex + wy * ey) * K[i]; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = wx - ex * t, dy = wy - ey * t, d = dx * dx + dy * dy; if (d < best) best = d;
      if (wy < 0 !== wy - ey < 0 && wx < ex * wy / ey) inside = !inside;
    }
    const d = Math.sqrt(best);
    return (inside ? d : -d) + r;
  };
}
export function insetPoly(P, r) { // 反時計回りの多角形を内側へrだけ縮める
  const n = P.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n];
    const u = nrm2(b[0] - a[0], b[1] - a[1]), v = nrm2(c[0] - b[0], c[1] - b[1]);
    const nx = -u[1] - v[1], ny = u[0] + v[0], k = r / Math.max(.25, 1 + u[0] * v[0] + u[1] * v[1]);
    out.push([b[0] + nx * k, b[1] + ny * k]);
  }
  return out;
}
const nrm2 = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
// 中心(cx,cy)から角度aの向きへ、多角形Pの縁までの長さ
export function ray(P, cx, cy, a) { const dx = Math.cos(a), dy = Math.sin(a); let best = 0; for (let i = 0; i < P.length; i++) { const [x1, y1] = P[i], [x2, y2] = P[(i + 1) % P.length], ex = x2 - x1, ey = y2 - y1, d = dx * ey - dy * ex; if (Math.abs(d) < 1e-9) continue; const t = ((x1 - cx) * ey - (y1 - cy) * ex) / d, u = ((x1 - cx) * dy - (y1 - cy) * dx) / d; if (t > 0 && u >= -1e-6 && u <= 1.000001) best = Math.max(best, t); } return best; }
export const circ = (cx, cy, r) => (x, y) => r - Math.hypot(x - cx, y - cy);
// 輪郭の関数は (x,y,z,u,v) を受け取る。u,v は外皮のパラメータ（車体なら道のりと高さ）
export const both = (...f) => (x, y, z, u, v) => { let m = 1e9; for (let i = 0; i < f.length; i++) { const d = f[i](x, y, z, u, v); if (d < m) { m = d; if (d < -.3) return d; } } return m; }; // 大きく外れた点は、残りを調べても外のまま
export const any = (...f) => (x, y, z, u, v) => { let m = -1e9; for (const g of f) { const d = g(x, y, z, u, v); if (d > m) m = d; } return m; };
export const not = f => (x, y, z, u, v) => -f(x, y, z, u, v);
export const grow = (f, d) => (x, y, z, u, v) => f(x, y, z, u, v) + d;
export const uv = f => (x, y, z, u, v) => f(u, v); // 外皮のパラメータ上の輪郭
export const smax = (a, b, k) => -smin(-a, -b, k);
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; }; // 角をなめらかにつなぐ最小値

// 曲線つき輪郭: 'M'なしで点列を与え、[x,y,'c'] の点は曲線の途中点として丸める
export function smoothPoly(pts, seg = 6) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    if (p[2] === undefined) { out.push([p[0], p[1]]); continue; }
    // p[2]=角の丸め半径
    const a = pts[(i + n - 1) % n], c = pts[(i + 1) % n], r = p[2];
    const u = nrm2(a[0] - p[0], a[1] - p[1]), v = nrm2(c[0] - p[0], c[1] - p[1]);
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lc = Math.hypot(c[0] - p[0], c[1] - p[1]);
    const k = Math.min(r, la * .49, lc * .49);
    const s = [p[0] + u[0] * k, p[1] + u[1] * k], e = [p[0] + v[0] * k, p[1] + v[1] * k];
    for (let j = 0; j <= seg; j++) { const t = j / seg, q = 1 - t; out.push([q * q * s[0] + 2 * q * t * p[0] + t * t * e[0], q * q * s[1] + 2 * q * t * p[1] + t * t * e[1]]); }
  }
  return out;
}

// ---- 外皮 ----
// us, vs: パラメータの並び, f(u,v)->[x,y,z], out: 外側の目印になる点を返す関数(省略可)
export function skin(us, vs, f, flip = false) {
  const nu = us.length, nv = vs.length, P = new Float32Array(nu * nv * 3), N = new Float32Array(nu * nv * 3);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const q = f(us[i], vs[j]), k = (i * nv + j) * 3; P[k] = q[0]; P[k + 1] = q[1]; P[k + 2] = q[2]; }
  const s = flip ? -1 : 1;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = (Math.min(nu - 1, i + 1) * nv + j) * 3, b = (Math.max(0, i - 1) * nv + j) * 3, c = (i * nv + Math.min(nv - 1, j + 1)) * 3, d = (i * nv + Math.max(0, j - 1)) * 3;
    const ux = P[a] - P[b], uy = P[a + 1] - P[b + 1], uz = P[a + 2] - P[b + 2], vx = P[c] - P[d], vy = P[c + 1] - P[d + 1], vz = P[c + 2] - P[d + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1, k = (i * nv + j) * 3;
    N[k] = s * nx / l; N[k + 1] = s * ny / l; N[k + 2] = s * nz / l;
  }
  return { nu, nv, P, N, flip, us, vs, f };
}
export const detail = { q: 1 }; // 1より大きいと粗く軽くなる（スマホ用）
export const range = (a, b, step) => { if (step < .03) step *= detail.q; const n = Math.max(1, Math.round(Math.abs(b - a) / step)); return Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n); };

// 外皮を輪郭 sd(x,y,z)>=0 で切り抜く。境目のます目だけ細かく割るので、角や斜めの縁もなめらかに出る。
// dir: 縁を折り返す向き（省略すると面の裏側へ）, r: 縁の丸み, depth: 縁の折り返しの深さ, lift: 法線方向への持ち上げ, step: 角の細かさ(m), tol: 直線からのずれの許し(m), hi: 面の向きがこの角度(度。場所の関数でもよい)より変わるます目は式で細かく割り直す, join: 真を返す所は折り返しなし(部品のつなぎ目)
export function cut(S, sd, { r = .002, depth = .018, lift = 0, rim = true, step = .005, tol = .0003, hi = 0, join = null, dir = null } = {}) {
  const { nu, nv, P, N, flip, us, vs } = S, D = new Float32Array(nu * nv);
  const gap = (a, b) => { const x = P[a * 3] - P[b * 3], y = P[a * 3 + 1] - P[b * 3 + 1], z = P[a * 3 + 2] - P[b * 3 + 2]; return Math.sqrt(x * x + y * y + z * z); };
  if (!sd) D.fill(1); else { // 距離は「1m動けば1mまでしか変わらない」ので、4×4ますの真ん中が輪郭から遠ければ、残りの点は調べなくてよい
    const node = (i, j) => { const k = i * nv + j; return D[k] = sd(P[k * 3], P[k * 3 + 1], P[k * 3 + 2], us[i], vs[j]); }, near = [];
    for (let i = 0; i < nu; i += 4) for (let j = 0; j < nv; j += 4) {
      const i1 = Math.min(nu - 1, i + 4), j1 = Math.min(nv - 1, j + 4), ci = (i + i1) >> 1, cj = (j + j1) >> 1, c = ci * nv + cj, d = node(ci, cj); let r = 0;
      for (const a of [i, ci, i1]) for (const b of [j, cj, j1]) r = Math.max(r, gap(c, a * nv + b));
      if (Math.abs(d) > r * 1.5 + .004) for (let a = i; a <= i1; a++) D.fill(d, a * nv + j, a * nv + j1 + 1); else near.push([i, i1, j, j1]);
    }
    for (const [i, i1, j, j1] of near) for (let a = i; a <= i1; a++) for (let b = j; b <= j1; b++) node(a, b);
  }
  // 列・行ごとの大きさと分割数
  const fine = step * detail.q, div = l => sd || hi ? clamp(Math.ceil(l / fine - .15), 1, 7) : 1;
  const lu = [], lv = [], ku = [], kv = [], U = [0], W = [0];
  for (let i = 0; i < nu - 1; i++) { let m = 0; for (let j = 0; j < nv; j += Math.max(1, nv >> 3)) m = Math.max(m, gap(i * nv + j, i * nv + nv + j)); lu.push(m); ku.push(div(m)); U.push(U[i] + ku[i]); }
  for (let j = 0; j < nv - 1; j++) { let m = 0; for (let i = 0; i < nu; i += Math.max(1, nu >> 3)) m = Math.max(m, gap(i * nv + j, i * nv + j + 1)); lv.push(m); kv.push(div(m)); W.push(W[j] + kv[j]); }
  const MV = W[nv - 1] + 1, pts = new Int32Array((U[nu - 1] + 1) * MV), made = []; let inside = false;
  const pt = (i, j, a, b) => { // 細かい格子の点（ます目の中は双線形で補う）
    const key = (U[i] + a) * MV + W[j] + b, had = pts[key]; if (had) return made[had - 1];
    const s = a / ku[i], t = b / kv[j], A = (i * nv + j) * 3, B = A + nv * 3, C = B + 3, E = A + 3, w = (1 - s) * (1 - t), x = s * (1 - t), y = s * t, z = (1 - s) * t;
    const nx = w * N[A] + x * N[B] + y * N[C] + z * N[E], ny = w * N[A + 1] + x * N[B + 1] + y * N[C + 1] + z * N[E + 1], nz = w * N[A + 2] + x * N[B + 2] + y * N[C + 2] + z * N[E + 2], l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    const p = { x: w * P[A] + x * P[B] + y * P[C] + z * P[E], y: w * P[A + 1] + x * P[B + 1] + y * P[C + 1] + z * P[E + 1], z: w * P[A + 2] + x * P[B + 2] + y * P[C + 2] + z * P[E + 2], nx: nx / l, ny: ny / l, nz: nz / l, n: made.length, v: -1, d: 0, s: lerp(us[i], us[i + 1], s), t: lerp(vs[j], vs[j + 1], t) };
    p.d = !sd || inside ? 1 : w === 1 ? D[A / 3] : x === 1 ? D[B / 3] : y === 1 ? D[C / 3] : z === 1 ? D[E / 3] : sd(p.x, p.y, p.z, p.s, p.t); made.push(p); pts[key] = made.length; return p;
  };
  const pos = [], nor = [], idx = [], ao = [], emap = new Map(), edge = [], put = p => { pos.push(p.x + p.nx * lift, p.y + p.ny * lift, p.z + p.nz * lift); nor.push(p.nx, p.ny, p.nz); return pos.length / 3 - 1; }, V = p => p.v < 0 ? p.v = put(p) : p.v;
  const at_ = (p, q, t) => sd(lerp(p.x, q.x, t), lerp(p.y, q.y, t), lerp(p.z, q.z, t), lerp(p.s, q.s, t), lerp(p.t, q.t, t));
  const mid = (p, q, t) => { const nx = lerp(p.nx, q.nx, t), ny = lerp(p.ny, q.ny, t), nz = lerp(p.nz, q.nz, t), l = Math.hypot(nx, ny, nz) || 1; return { x: lerp(p.x, q.x, t), y: lerp(p.y, q.y, t), z: lerp(p.z, q.z, t), nx: nx / l, ny: ny / l, nz: nz / l }; };
  const E = (p, q) => { // 輪郭と交わる点（はさみうちで正確に求める）
    if (p.n > q.n) [p, q] = [q, p]; const key = p.n * 67108864 + q.n; let e = emap.get(key); if (e !== undefined) return e;
    let a = 0, b = 1, da = p.d, db = q.d, t = da / (da - db); for (let k = 0; k < 3; k++) { const d = at_(p, q, t); if (Math.abs(d) < 1e-5) break; if (d >= 0 === da >= 0) { a = t; da = d; } else { b = t; db = d; } t = a + (b - a) * clamp(da / (da - db), .04, .96); }
    e = put(mid(p, q, t)); emap.set(key, e); return e;
  };
  const tri = (a, b, c) => {
    const s = [a, b, c], q = [], ce = [];
    for (let i = 0; i < 3; i++) { const p = s[i], n = s[(i + 1) % 3], ip = p.d >= 0; if (ip) q.push(V(p)); if (ip !== n.d >= 0) { const e = E(p, n); q.push(e); ce.push([e, ip]); } }
    if (q.length < 3) return; for (let i = 1; i + 1 < q.length; i++) idx.push(q[0], q[i], q[i + 1]);
    if (ce.length === 2) edge.push(ce[0][1] ? [ce[0][0], ce[1][0]] : [ce[1][0], ce[0][0]]); // 切り口の線分（内側が左）
  };
  // ます目の仕分け 0:外 1:全部 2:細かく割る 3:まっすぐ1本で切れる
  const kind = new Uint8Array((nu - 1) * (nv - 1)), K = (i, j) => i < 0 || j < 0 || i >= nu - 1 || j >= nv - 1 ? 0 : kind[i * (nv - 1) + j];
  const val = (i, j, s, t) => { const A = (i * nv + j) * 3, B = A + nv * 3, w = (1 - s) * (1 - t), x = s * (1 - t), y = s * t, z = (1 - s) * t, f = k => w * P[A + k] + x * P[B + k] + y * P[B + 3 + k] + z * P[A + 3 + k]; return sd(f(0), f(1), f(2), lerp(us[i], us[i + 1], s), lerp(vs[j], vs[j + 1], t)); };
  const far = (i, j, s, t, h, m) => { // 境目が通らないことを、真ん中の距離で確かめる（だめなら四つに割って2回まで）。 1:全部内 0:全部外 -1:わからない
    const d = val(i, j, s, t); if (d >= m) return 1; if (d <= -m) return 0; if (h < .2) return -1; h /= 2; m /= 2;
    const r = far(i, j, s - h, t - h, h, m); return r >= 0 && far(i, j, s + h, t - h, h, m) === r && far(i, j, s + h, t + h, h, m) === r && far(i, j, s - h, t + h, h, m) === r ? r : -1;
  };
  const straight = (i, j) => { // 境目がまっすぐ1本で横切るだけか
    const n = ku[i], m = kv[j], c = [pt(i, j, 0, 0), pt(i, j, n, 0), pt(i, j, n, m), pt(i, j, 0, m)], e = [];
    for (let k = 0; k < 4; k++) { const p = c[k], q = c[(k + 1) % 4]; if (p.d >= 0 !== q.d >= 0) { let a = 0, b = 1, da = p.d, db = q.d, t = da / (da - db); for (let h = 0; h < 2; h++) { const d = at_(p, q, t); if (d >= 0 === da >= 0) { a = t; da = d; } else { b = t; db = d; } t = a + (b - a) * clamp(da / (da - db), .04, .96); } e.push({ x: lerp(p.x, q.x, t), y: lerp(p.y, q.y, t), z: lerp(p.z, q.z, t), s: lerp(p.s, q.s, t), t: lerp(p.t, q.t, t) }); } }
    if (e.length !== 2) return false; for (const t of [.25, .5, .75]) if (Math.abs(at_(e[0], e[1], t)) > tol) return false; // 直線からのずれ
    for (const [x, y] of [[0, 1], [1, 2], [3, 2], [0, 3]]) {
      const p = c[x], r = c[y], on = p.d >= 0, g = x === 0 && y === 1 || x === 3 ? n : m; if (on === r.d >= 0 && Math.min(Math.abs(p.d), Math.abs(r.d)) > .75 * Math.max(lu[i] * (g === n), lv[j] * (g === m))) continue;
      let f = 0, last = on; for (let k = 1; k <= g; k++) { const q = x === 0 && y === 1 ? pt(i, j, k, 0) : x === 3 ? pt(i, j, k, m) : x === 1 ? pt(i, j, n, k) : pt(i, j, 0, k), h = q.d >= 0; if (h !== last) f++; last = h; } if (f > 1) return false;
    }
    return true;
  };
  const sort = (i, j) => {
    const a = i * nv + j, b = a + nv, m = .75 * Math.sqrt(lu[i] * lu[i] + lv[j] * lv[j]), lo = Math.min(D[a], D[b], D[b + 1], D[a + 1]), up = Math.max(D[a], D[b], D[b + 1], D[a + 1]); if (lo >= m) return 1; if (up <= -m) return 0;
    if (lo < 0 && up >= 0) { if (straight(i, j)) return 3; } else { const k = far(i, j, .5, .5, .5, m); if (k >= 0) return k; }
    let some = false, all = true; for (let p = 0; p <= ku[i]; p++) for (let q = 0; q <= kv[j]; q++) if (pt(i, j, p, q).d >= 0) some = true; else all = false; return all ? 1 : some ? 2 : 0;
  };
  for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) kind[i * (nv - 1) + j] = sort(i, j);
  if (hi) { // 折れ線の通るます目は、式から点と面の向きを求め直す
    const lim = (i, j) => Math.cos((typeof hi === 'function' ? hi((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2) : hi) * Math.PI / 180), sg = flip ? -1 : 1, dot = (a, b) => N[a * 3] * N[b * 3] + N[a * 3 + 1] * N[b * 3 + 1] + N[a * 3 + 2] * N[b * 3 + 2], done = new Set(), re = [];
    for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) { const k = i * (nv - 1) + j, a = i * nv + j, b = a + nv; if (!kind[k] || ku[i] * kv[j] < 2) continue; if (Math.min(dot(a, b), dot(a + 1, b + 1), dot(a, a + 1), dot(b, b + 1), dot(a, b + 1), dot(b, a + 1)) < lim(i, j) && S.f((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2)) { re.push([i, j, kind[k]]); kind[k] = 2; } }
    re.sort((a, b) => b[2] - a[2]); // 切り口のかかるます目から先に。丸ごと内側のます目(1)の点は距離を調べなくてよい
    for (const [i, j, was] of re) { inside = was === 1; const du = (us[i + 1] - us[i]) / ku[i] * .5, dv = (vs[j + 1] - vs[j]) / kv[j] * .5, half = []; for (let a = 0; a <= ku[i]; a++) for (let b = 0, below = null; b <= kv[j]; b++) {
      const q = pt(i, j, a, b); if (done.has(q)) { half[b] = below = null; continue; } done.add(q); const o = S.f(q.s, q.t), A = S.f(q.s + du, q.t), B = half[b] || S.f(q.s - du, q.t), C = S.f(q.s, q.t + dv), E = below || S.f(q.s, q.t - dv); half[b] = A; below = C; // 隣の点と共通の「半歩先」は使い回す
      if (!C || !E) continue; const ux = A[0] - B[0], uy = A[1] - B[1], uz = A[2] - B[2], vx = C[0] - E[0], vy = C[1] - E[1], vz = C[2] - E[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = sg * Math.hypot(nx, ny, nz); if (!l) continue; q.x = o[0]; q.y = o[1]; q.z = o[2]; q.nx = nx / l; q.ny = ny / l; q.nz = nz / l; } }
  }
  inside = true;
  for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) {
    const c = K(i, j), n = ku[i], m = kv[j]; if (!c) continue;
    if (c === 2) { for (let a = 0; a < n; a++) for (let b = 0; b < m; b++) { const p = pt(i, j, a, b), q = pt(i, j, a + 1, b), s = pt(i, j, a + 1, b + 1), t = pt(i, j, a, b + 1); if (flip) { tri(p, s, q); tri(p, t, s); } else { tri(p, q, s); tri(p, s, t); } } continue; }
    const L = [], side = (on, k, f) => { for (let a = 0; a < (on && k > 1 ? k : 1); a++) L.push(f(a)); }; // 隣が細かい辺は点を合わせてすき間を防ぐ
    side(K(i, j - 1) === 2, n, a => pt(i, j, a, 0)); side(K(i + 1, j) === 2, m, a => pt(i, j, n, a)); side(K(i, j + 1) === 2, n, a => pt(i, j, n - a, m)); side(K(i - 1, j) === 2, m, a => pt(i, j, 0, m - a)); if (flip) L.reverse();
    if (c === 1) { if (L.length === 4) { const [p, q, s, t] = L.map(V); if (flip) idx.push(q, s, t, q, t, p); else idx.push(p, q, s, p, s, t); continue; } const o = put(mid(mid(pt(i, j, 0, 0), pt(i, j, n, 0), .5), mid(pt(i, j, 0, m), pt(i, j, n, m), .5), .5)); for (let k = 0; k < L.length; k++) idx.push(o, V(L[k]), V(L[(k + 1) % L.length])); continue; }
    const q = [], ce = []; for (let k = 0; k < L.length; k++) { const p = L[k], r = L[(k + 1) % L.length], ip = p.d >= 0; if (ip) q.push(V(p)); if (ip !== r.d >= 0) { const e = E(p, r); ce.push([e, ip, q.length]); q.push(e); } }
    if (ce.length !== 2) continue; const h = ce[0][2]; for (let k = 1; k + 1 < q.length; k++) idx.push(q[h], q[(h + k) % q.length], q[(h + k + 1) % q.length]); edge.push(ce[0][1] ? [ce[0][0], ce[1][0]] : [ce[1][0], ce[0][0]]);
  }
  if (rim && edge.length) { // 縁の折り返し
    const T = new Map(), acc = (v, x, y, z) => { const t = T.get(v) || [0, 0, 0]; t[0] += x; t[1] += y; t[2] += z; T.set(v, t); };
    const list = join ? edge.filter(e => !e.every(v => join(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]))) : edge;
    for (const [a, b] of list) { // 折り返さない縁(join)の向きは混ぜない
      const i = a * 3, j = b * 3, ex = pos[j] - pos[i], ey = pos[j + 1] - pos[i + 1], ez = pos[j + 2] - pos[i + 2];
      const nx = nor[i], ny = nor[i + 1], nz = nor[i + 2], tx = ey * nz - ez * ny, ty = ez * nx - ex * nz, tz = ex * ny - ey * nx;
      acc(a, tx, ty, tz); acc(b, tx, ty, tz);
    }
    const ring = new Map(), few = detail.q > 1, get = v => { // few: スマホでは角の丸みの1段を省く（1ドットより小さい）
      if (ring.has(v)) return ring.get(v);
      const t = T.get(v), l = Math.hypot(...t) || 1, tx = t[0] / l, ty = t[1] / l, tz = t[2] / l, i = v * 3, px = pos[i], py = pos[i + 1], pz = pos[i + 2], nx = nor[i], ny = nor[i + 1], nz = nor[i + 2], b = pos.length / 3, h = Math.SQRT1_2;
      if (!few) { pos.push(px + tx * r * .7 - nx * r * .3, py + ty * r * .7 - ny * r * .3, pz + tz * r * .7 - nz * r * .3); nor.push((nx + tx) * h, (ny + ty) * h, (nz + tz) * h); ao.push([b, .8]); }
      const e = few ? b : b + 1; pos.push(px + tx * r - nx * r, py + ty * r - ny * r, pz + tz * r - nz * r); nor.push(tx, ty, tz); ao.push([e, .4], [e + 1, .02]);
      if (dir) pos.push(px + tx * r + dir[0] * depth, py + ty * r + dir[1] * depth, pz + tz * r + dir[2] * depth); else pos.push(px + tx * r - nx * depth, py + ty * r - ny * depth, pz + tz * r - nz * depth); nor.push(tx, ty, tz);
      ring.set(v, b); return b;
    };
    for (const [a, b] of list) {
      const p = get(a), q = get(b), A = [a, p, p + 1, p + 2], B = [b, q, q + 1, q + 2];
      for (let k = 0; k < (few ? 2 : 3); k++) idx.push(A[k], A[k + 1], B[k + 1], A[k], B[k + 1], B[k]);
    }
  }
  const g = geo(pos, nor, idx), A = g.attributes.ao.array; for (const [i, a] of ao) A[i] = a;
  return g;
}

// なめらかな輪郭: [x,y]は曲線が通る点、[x,y,r]は半径rの角（0なら尖ったまま）。閉じた点列を返す
export function outline(pts, seg = 7) {
  const s = pts.findIndex(p => p[2] !== undefined), cr = (q, closed) => { const c = new THREE.CatmullRomCurve3(q.map(p => v3(p[0], p[1], 0)), closed, 'centripetal').getPoints((q.length - (closed ? 0 : 1)) * seg).map(p => [p.x, p.y]); if (closed) c.pop(); return c; };
  if (s < 0) return cr(pts, true);
  const R = [...pts.slice(s), ...pts.slice(0, s), pts[s]], runs = []; let run = [R[0]]; for (let i = 1; i < R.length; i++) { run.push(R[i]); if (R[i][2] !== undefined) { runs.push(run); run = [R[i]]; } }
  const L = runs.map(q => q.length === 2 ? q.map(p => [p[0], p[1]]) : cr(q, false)), size = q => { let l = 0; for (let i = 1; i < q.length; i++) l += Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]); return l; }, len = L.map(size);
  const trim = (q, k) => { const o = [...q]; while (o.length > 1 && k > 0) { const a = o[o.length - 1], b = o[o.length - 2], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d > k) { o[o.length - 1] = [lerp(a[0], b[0], k / d), lerp(a[1], b[1], k / d)]; break; } o.pop(); k -= d; } return o; }; // 終わりからkだけ短くする
  const cor = runs.map((q, i) => { const r = q[q.length - 1][2], j = (i + 1) % L.length; return Math.min(r, len[i] * .48, len[j] * .48); }), out = [];
  for (let i = 0; i < L.length; i++) {
    const k0 = cor[(i + L.length - 1) % L.length], k1 = cor[i]; let q = L[i]; if (k0) q = trim([...q].reverse(), k0).reverse(); if (k1) q = trim(q, k1); out.push(...(k1 ? q : q.slice(0, -1)));
    if (k1) { const c = L[i][L[i].length - 1], nx = L[(i + 1) % L.length], a = q[q.length - 1], b = trim([...nx].reverse(), k1).pop(); for (let t = 1; t < 6; t++) { const u = t / 6, w = 1 - u; out.push([w * w * a[0] + 2 * w * u * c[0] + u * u * b[0], w * w * a[1] + 2 * w * u * c[1] + u * u * b[1]]); } }
  }
  return out;
}

// 外皮の上に置く細い帯（灯火の線や縁取り）。R,L=進む向きの右と左の縁(同じ数の点), f(u,v,off)->点, top=表面の高さ, th=厚み
export function band(R, L, f, top, th, { closed = false, seg = .014, deep = .5 } = {}) {
  const U = [], n = R.length, H = [-th, 0, 0, 0, 0, -th];
  for (let i = 0; i < (closed ? n : n - 1); i++) { const a = R[i], b = R[(i + 1) % n], c = L[i], d = L[(i + 1) % n], k = Math.max(1, Math.ceil(Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(d[0] - c[0], d[1] - c[1])) / seg)); for (let j = 0; j < k; j++) { const t = j / k; U.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(c[0], d[0], t), lerp(c[1], d[1], t)]); } }
  const e = closed ? 0 : n - 1; U.push([R[e][0], R[e][1], L[e][0], L[e][1]]);
  const S = skin(U.map((_, i) => i), [0, 1, 2, 3, 4, 5], (i, j) => f(U[i][j < 3 ? 0 : 2], U[i][j < 3 ? 1 : 3], top + H[j])), idx = []; for (let i = 0; i < S.nu - 1; i++) for (const j of [0, 2, 4]) { const a = i * 6 + j, b = a + 6; idx.push(a, b, b + 1, a, b + 1, a + 1); }
  const g = geo(S.P, S.N, idx), A = g.attributes.ao; for (let i = 0; i < A.count; i++) if (i % 6 === 0 || i % 6 === 5) A.setX(i, deep); return g;
}
// 折れ線[u,v,幅]の左右の縁を求める（角は留め継ぎ）
export function edges(L) {
  const R = [], Q = []; L.forEach(([x, y, w], i) => { const a = L[Math.max(0, i - 1)], c = L[Math.min(L.length - 1, i + 1)], p = i ? nrm2(x - a[0], y - a[1]) : nrm2(c[0] - x, c[1] - y), q = i < L.length - 1 ? nrm2(c[0] - x, c[1] - y) : p, m = nrm2(-p[1] - q[1], p[0] + q[0]), k = w / 2 / Math.max(.4, -m[0] * p[1] + m[1] * p[0]); Q.push([x + m[0] * k, y + m[1] * k]); R.push([x - m[0] * k, y - m[1] * k]); }); return [R, Q];
}

export function geo(pos, nor, idx, uv) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('ao', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3).fill(1), 1));
  if (idx) g.setIndex(idx);
  if (!nor) g.computeVertexNormals();
  return g;
}

// 明るさの手付け: f(x,y,z)->0..1 を頂点の明るさに掛ける
export function shade(g, f) {
  if (!g.attributes.ao) g = merge([g]);
  const p = g.attributes.position, a = g.attributes.ao; for (let i = 0; i < p.count; i++) a.setX(i, a.getX(i) * f(p.getX(i), p.getY(i), p.getZ(i))); return g;
}

// 部品をまとめる（描画回数を減らす）
export function merge(list) {
  list = list.flat(9).filter(Boolean); let nv = 0, ni = 0;
  for (const g of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const p = new Float32Array(nv * 3), n = new Float32Array(nv * 3), t = new Float32Array(nv * 2), q = new Float32Array(nv).fill(1), ix = new Uint32Array(ni); let v = 0, i = 0;
  for (const g of list) {
    const c = g.attributes.position.count; if (!g.attributes.normal) g.computeVertexNormals();
    p.set(g.attributes.position.array, v * 3); n.set(g.attributes.normal.array, v * 3); if (g.attributes.uv) t.set(g.attributes.uv.array, v * 2); if (g.attributes.ao) q.set(g.attributes.ao.array, v);
    if (g.index) for (let k = 0; k < g.index.count; k++) ix[i++] = g.index.getX(k) + v; else for (let k = 0; k < c; k++) ix[i++] = k + v;
    v += c;
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.BufferAttribute(p, 3)); o.setAttribute('normal', new THREE.BufferAttribute(n, 3)); o.setAttribute('uv', new THREE.BufferAttribute(t, 2)); o.setAttribute('ao', new THREE.BufferAttribute(q, 1)); o.setIndex(new THREE.BufferAttribute(ix, 1));
  return o;
}
export function mirror(g) { // 左右反転したコピー
  const o = g.clone(), p = o.attributes.position, n = o.attributes.normal;
  for (let i = 0; i < p.count; i++) { p.setZ(i, -p.getZ(i)); n.setZ(i, -n.getZ(i)); }
  if (o.index) { const a = o.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; } }
  else for (const k of ['position', 'normal', 'uv', 'ao']) { const at = o.attributes[k]; if (!at) continue; const s = at.itemSize, a = at.array; for (let i = 0; i < at.count; i += 3) for (let q = 0; q < s; q++) { const t = a[i * s + q]; a[i * s + q] = a[(i + 1) * s + q]; a[(i + 1) * s + q] = t; } }
  return o;
}
export const pair = g => merge([g, mirror(g)]);
export const at = (g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(...(Array.isArray(s) ? s : [s, s, s]))));

// 角の丸い箱。中心が原点
export function rbox(w, h, d, r = .01, seg = 2) {
  r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  const g = new THREE.BoxGeometry(1, 1, 1, seg * 2 + 1, seg * 2 + 1, seg * 2 + 1), p = g.attributes.position, n = g.attributes.normal, S = [w, h, d], q = 2 * seg + 1;
  for (let i = 0; i < p.count; i++) {
    const a = [p.getX(i), p.getY(i), p.getZ(i)], c = [], o = [];
    for (let k = 0; k < 3; k++) { const j = Math.round((a[k] + .5) * q), s = j <= seg ? -1 : 1, m = s < 0 ? 1 - j / seg : (j - seg - 1) / seg; c[k] = s * (S[k] / 2 - r); o[k] = s * Math.tan(m * Math.PI / 4); }
    const l = Math.hypot(...o) || 1; for (let k = 0; k < 3; k++) o[k] /= l;
    // 平らな面では面の向きを保つ
    p.setXYZ(i, c[0] + o[0] * r, c[1] + o[1] * r, c[2] + o[2] * r); n.setXYZ(i, o[0], o[1], o[2]);
  }
  return g;
}

// ふっくらしたレンズ形（x向きに出っぱる）
export function pillow(w, h, d, e = .42) { const g = new THREE.SphereGeometry(1, 28, 9, 0, Math.PI * 2, 0, Math.PI / 2).rotateZ(-Math.PI / 2), p = g.attributes.position, q = v => Math.sign(v) * Math.abs(v) ** e; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * w, q(p.getY(i)) * h / 2, q(p.getZ(i)) * d / 2); g.computeVertexNormals(); return g; }
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d); // 小さな部品用（12面）

// 断面を道筋に沿って伸ばす。 path: Vector3[], sect(i,t)->[[a,b],...] a=横, b=上。 up: 断面の「上」
export function sweep(path, sect, { up = new THREE.Vector3(0, 1, 0), closed = false, caps = true, soft = true } = {}) {
  const n = path.length, pos = [], idx = []; let m = 0;
  for (let i = 0; i < n; i++) {
    const a = path[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const T = new THREE.Vector3().subVectors(b, a).normalize(), U = typeof up === 'function' ? up(i, i / (n - 1)) : up, S = new THREE.Vector3().crossVectors(T, U).normalize(), W = new THREE.Vector3().crossVectors(S, T).normalize();
    const s = sect(i, i / (n - 1)); m = s.length;
    for (const [x, y] of s) pos.push(path[i].x + S.x * x + W.x * y, path[i].y + S.y * x + W.y * y, path[i].z + S.z * x + W.z * y);
  }
  const L = closed ? n : n - 1;
  for (let i = 0; i < L; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m, c = ((i + 1) % n) * m + (j + 1) % m, d = ((i + 1) % n) * m + j; idx.push(a, d, c, a, c, b); }
  if (caps && !closed) for (const e of [0, n - 1]) { let cx = 0, cy = 0, cz = 0; for (let j = 0; j < m; j++) { cx += pos[(e * m + j) * 3]; cy += pos[(e * m + j) * 3 + 1]; cz += pos[(e * m + j) * 3 + 2]; } const c = pos.length / 3; pos.push(cx / m, cy / m, cz / m); for (let j = 0; j < m; j++) { const a = e * m + j, b = e * m + (j + 1) % m; e ? idx.push(c, b, a) : idx.push(c, a, b); } }
  let g = geo(pos, null, idx); if (!soft) { g = g.toNonIndexed(); g.computeVertexNormals(); } return g;
}
// 断面(点の数は一定・閉じた輪)を並べて立体にする。両端はふさぐ
export function loft(secs, { caps = true } = {}) {
  const n = secs.length, m = secs[0].length, c = secs.map(q => { const o = [0, 0, 0]; for (const p of q) for (let k = 0; k < 3; k++) o[k] += p[k] / m; return o; }), mk = flip => skin(Array.from({ length: n }, (_, i) => i), Array.from({ length: m + 1 }, (_, i) => i), (i, j) => secs[i][j % m], flip);
  let S = mk(false), d = 0; const h = n >> 1; for (let j = 0; j < m; j++) { const k = (h * (m + 1) + j) * 3; for (let a = 0; a < 3; a++) d += S.N[k + a] * (S.P[k + a] - c[h][a]); } if (d < 0) S = mk(true);
  for (let i = 0; i < n; i++) { const a = (i * (m + 1)) * 3, b = a + m * 3; for (let k = 0; k < 3; k++) S.N[a + k] = S.N[b + k] = (S.N[a + k] + S.N[b + k]) / 2; } // つなぎ目の向きをそろえる
  const g = [cut(S, null, { rim: false })]; if (caps) for (const i of [0, n - 1]) { const q = secs[i], o = c[i], w = c[i ? n - 2 : 1], out = [o[0] - w[0], o[1] - w[1], o[2] - w[2]], pos = [...o], idx = []; for (const p of q) pos.push(...p); for (let j = 0; j < m; j++) idx.push(0, j + 1, (j + 1) % m + 1); const e = geo(pos, null, idx), N = e.attributes.normal; if (N.getX(0) * out[0] + N.getY(0) * out[1] + N.getZ(0) * out[2] < 0) { const a = e.index.array; for (let k = 0; k < a.length; k += 3) { const t = a[k]; a[k] = a[k + 1]; a[k + 1] = t; } e.computeVertexNormals(); } g.push(e); }
  return merge(g);
}
export const ring = (r, k = 10) => Array.from({ length: k }, (_, i) => [Math.cos(i / k * 6.28318) * r, Math.sin(i / k * 6.28318) * r]);
export const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
export function tube(pts, r, { seg = 40, k = 12, closed = false, tension = .5, straight = false } = {}) {
  let path; if (straight) path = pts.map(p => v3(...p)); else { const c = new THREE.CatmullRomCurve3(pts.map(p => v3(...p)), closed, 'catmullrom', tension); path = c.getPoints(seg); if (closed) path.pop(); }
  return sweep(path, () => ring(r, k), { closed, up: closed ? refUp(path) : carry(path) });
}
function carry(path) { // ねじれも細りも出ないよう、断面の向きを順に送る
  const n = path.length, U = []; let u = null; for (let i = 0; i < n; i++) { const t = new THREE.Vector3().subVectors(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]).normalize(); if (!u) u = Math.abs(t.y) < .8 ? v3(0, 1, 0) : v3(1, 0, 0); u = u.clone().addScaledVector(t, -u.dot(t)).normalize(); U.push(u); } return i => U[i];
}
function refUp(path) { const d = new THREE.Vector3().subVectors(path[path.length - 1], path[0]).normalize(); return Math.abs(d.y) > .8 ? v3(1, 0, 0) : v3(0, 1, 0); }

// 2次元の形を押し出す。shape: [[x,y],...], holes: 同じ形の配列
export function extrude(pts, depth, { bevel = 0, holes = [], seg = 2 } = {}) {
  const S = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
  for (const h of holes) S.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1]))));
  return new THREE.ExtrudeGeometry(S, { depth: Math.max(1e-4, depth - bevel * 2), bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: seg, curveSegments: 8 }).translate(0, 0, bevel);
}
// 車に付いているマーク: ひし形3つ。原点=3つが集まる所, s=一辺。ridge: 長い対角線を峰にして左右へ傾ける（後ろの立体マーク）
export function mark(s, depth, { bevel = 0, ridge = 0, gap = .012 } = {}) {
  return merge([90, 210, 330].map(d => { const p = (r, a) => [Math.cos((d + a) * Math.PI / 180) * r + Math.cos(d * Math.PI / 180) * gap * s, Math.sin((d + a) * Math.PI / 180) * r + Math.sin(d * Math.PI / 180) * gap * s], P = [p(0, 0), p(s, -30), p(s * 1.732, 0), p(s, 30)];
    if (!ridge) return extrude(P, depth, { bevel, seg: 2 }); const h = [depth + ridge, depth, depth + ridge, depth], f = [], t = i => [...P[i], h[i]], b = i => [...P[i], 0]; f.push(...t(0), ...t(1), ...t(2), ...t(0), ...t(2), ...t(3)); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; f.push(...b(i), ...b(j), ...t(j), ...b(i), ...t(j), ...t(i)); } return geo(f, null, null); }));
}
export const lathe = (pts, seg = 64) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg);
