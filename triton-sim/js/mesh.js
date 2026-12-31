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
  const P = area < 0 ? [...pts].reverse() : pts;
  const Q = r ? insetPoly(P, r) : P;
  return (x, y) => {
    let best = 1e9, inside = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const [ax, ay] = Q[j], [bx, by] = Q[i], ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay;
      const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey || 1e-12)), dx = wx - ex * t, dy = wy - ey * t;
      best = Math.min(best, dx * dx + dy * dy);
      if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
    }
    const d = Math.sqrt(best);
    return (inside ? d : -d) + r;
  };
}
function insetPoly(P, r) { // 反時計回りの多角形を内側へrだけ縮める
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
export const circ = (cx, cy, r) => (x, y) => r - Math.hypot(x - cx, y - cy);
export const both = (...f) => (x, y, z) => Math.min(...f.map(g => g(x, y, z)));
export const any = (...f) => (x, y, z) => Math.max(...f.map(g => g(x, y, z)));
export const not = f => (x, y, z) => -f(x, y, z);
export const grow = (f, d) => (x, y, z) => f(x, y, z) + d;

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
  return { nu, nv, P, N, flip };
}
export const detail = { q: 1 }; // 1より大きいと粗く軽くなる（スマホ用）
export const range = (a, b, step) => { if (step < .03) step *= detail.q; const n = Math.max(1, Math.round(Math.abs(b - a) / step)); return Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n); };

// 外皮を輪郭 sd(x,y,z)>=0 で切り抜く。 r: 縁の丸み, depth: 縁の折り返しの深さ, lift: 法線方向への持ち上げ
export function cut(S, sd, { r = .002, depth = .018, lift = 0, rim = true } = {}) {
  const { nu, nv, P, N, flip } = S, M = nu * nv, D = new Float32Array(M);
  for (let k = 0; k < M; k++) D[k] = sd ? sd(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]) : 1;
  const pos = [], nor = [], idx = [], ao = [], vmap = new Int32Array(M).fill(-1), emap = new Map(), edge = [];
  const V = k => {
    if (vmap[k] < 0) { vmap[k] = pos.length / 3; const a = k * 3; pos.push(P[a] + N[a] * lift, P[a + 1] + N[a + 1] * lift, P[a + 2] + N[a + 2] * lift); nor.push(N[a], N[a + 1], N[a + 2]); }
    return vmap[k];
  };
  const E = (a, b) => {
    const key = a < b ? a * M + b : b * M + a; let e = emap.get(key);
    if (e === undefined) {
      const t = D[a] / (D[a] - D[b]), i = a * 3, j = b * 3;
      let nx = lerp(N[i], N[j], t), ny = lerp(N[i + 1], N[j + 1], t), nz = lerp(N[i + 2], N[j + 2], t); const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      e = pos.length / 3; pos.push(lerp(P[i], P[j], t) + nx * lift, lerp(P[i + 1], P[j + 1], t) + ny * lift, lerp(P[i + 2], P[j + 2], t) + nz * lift); nor.push(nx, ny, nz); emap.set(key, e);
    }
    return e;
  };
  const tri = (a, b, c) => {
    const s = [a, b, c], q = []; let cutE = [];
    for (let i = 0; i < 3; i++) {
      const p = s[i], n = s[(i + 1) % 3], ip = D[p] >= 0, inn = D[n] >= 0;
      if (ip) q.push(V(p));
      if (ip !== inn) { const e = E(p, n); q.push(e); cutE.push([e, ip]); }
    }
    if (q.length < 3) return;
    for (let i = 1; i + 1 < q.length; i++) idx.push(q[0], q[i], q[i + 1]);
    if (cutE.length === 2) { const [x, y] = cutE; edge.push(x[1] ? [x[0], y[0]] : [y[0], x[0]]); } // 切り口の線分（内側が左）
  };
  for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) {
    const a = i * nv + j, b = a + nv, c = b + 1, d = a + 1;
    if (D[a] < 0 && D[b] < 0 && D[c] < 0 && D[d] < 0) continue;
    if (flip) { tri(a, c, b); tri(a, d, c); } else { tri(a, b, c); tri(a, c, d); }
  }
  if (rim && edge.length) { // 縁の折り返し
    const T = new Map(), acc = (v, x, y, z) => { const t = T.get(v) || [0, 0, 0]; t[0] += x; t[1] += y; t[2] += z; T.set(v, t); };
    for (const [a, b] of edge) {
      const i = a * 3, j = b * 3, ex = pos[j] - pos[i], ey = pos[j + 1] - pos[i + 1], ez = pos[j + 2] - pos[i + 2];
      const nx = nor[i], ny = nor[i + 1], nz = nor[i + 2], tx = ey * nz - ez * ny, ty = ez * nx - ex * nz, tz = ex * ny - ey * nx;
      acc(a, tx, ty, tz); acc(b, tx, ty, tz);
    }
    const ring = new Map();
    for (const [v, t] of T) {
      const l = Math.hypot(...t) || 1, tx = t[0] / l, ty = t[1] / l, tz = t[2] / l, i = v * 3, px = pos[i], py = pos[i + 1], pz = pos[i + 2], nx = nor[i], ny = nor[i + 1], nz = nor[i + 2], b = pos.length / 3, h = Math.SQRT1_2;
      pos.push(px + tx * r * .7 - nx * r * .3, py + ty * r * .7 - ny * r * .3, pz + tz * r * .7 - nz * r * .3); nor.push((nx + tx) * h, (ny + ty) * h, (nz + tz) * h);
      pos.push(px + tx * r - nx * r, py + ty * r - ny * r, pz + tz * r - nz * r); nor.push(tx, ty, tz); ao.push([b, .8], [b + 1, .4], [b + 2, .02]);
      pos.push(px + tx * r - nx * depth, py + ty * r - ny * depth, pz + tz * r - nz * depth); nor.push(tx, ty, tz);
      ring.set(v, b);
    }
    for (const [a, b] of edge) {
      const A = [a, ring.get(a), ring.get(a) + 1, ring.get(a) + 2], B = [b, ring.get(b), ring.get(b) + 1, ring.get(b) + 2];
      for (let k = 0; k < 3; k++) idx.push(A[k], A[k + 1], B[k + 1], A[k], B[k + 1], B[k]);
    }
  }
  const g = geo(pos, nor, idx), A = g.attributes.ao.array; for (const [i, a] of ao) A[i] = a;
  return g;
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
export const ring = (r, k = 10) => Array.from({ length: k }, (_, i) => [Math.cos(i / k * 6.28318) * r, Math.sin(i / k * 6.28318) * r]);
export const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
export function tube(pts, r, { seg = 40, k = 12, closed = false, tension = .5, straight = false } = {}) {
  let path; if (straight) path = pts.map(p => v3(...p)); else { const c = new THREE.CatmullRomCurve3(pts.map(p => v3(...p)), closed, 'catmullrom', tension); path = c.getPoints(seg); if (closed) path.pop(); }
  return sweep(path, () => ring(r, k), { closed, up: refUp(path) });
}
function refUp(path) { const d = new THREE.Vector3().subVectors(path[path.length - 1], path[0]).normalize(); return Math.abs(d.y) > .8 ? v3(1, 0, 0) : v3(0, 1, 0); }

// 2次元の形を押し出す。shape: [[x,y],...], holes: 同じ形の配列
export function extrude(pts, depth, { bevel = 0, holes = [], seg = 2 } = {}) {
  const S = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
  for (const h of holes) S.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1]))));
  return new THREE.ExtrudeGeometry(S, { depth: Math.max(1e-4, depth - bevel * 2), bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: seg, curveSegments: 8 }).translate(0, 0, bevel);
}
export const lathe = (pts, seg = 64) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg);
