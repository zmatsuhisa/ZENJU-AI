// ます目の範囲を、線でつないだ形（輪郭）にする。輪郭は [x0,y0,x1,y1,…] の並び（mm・閉じた形）

/** test(x, y) が真のますの輪郭を集める。外まわりも、中の穴も1つずつの輪になる */
export function trace(b, test, res) {
  const W1 = b.x1 - b.x0 + 3, at = (x, y) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && test(x, y);
  const next = new Map(); // 出発点 → 行き先（1〜2個）
  const key = (x, y) => (y - b.y0 + 1) * W1 + (x - b.x0 + 1);
  const add = (x0, y0, x1, y1) => { const k = key(x0, y0), v = [x1, y1]; const o = next.get(k); if (o) o.push(v); else next.set(k, [v]); };
  for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) {
    if (!at(x, y)) continue;
    if (!at(x, y - 1)) add(x, y, x + 1, y);
    if (!at(x + 1, y)) add(x + 1, y, x + 1, y + 1);
    if (!at(x, y + 1)) add(x + 1, y + 1, x, y + 1);
    if (!at(x - 1, y)) add(x, y + 1, x, y);
  }
  const rings = [];
  for (const [k0, v0] of next) {
    while (v0.length) {
      const sx = (k0 % W1) + b.x0 - 1, sy = Math.floor(k0 / W1) + b.y0 - 1;
      const pts = [sx, sy];
      let [x, y] = v0.pop(), dx = Math.sign(x - sx), dy = Math.sign(y - sy);
      for (let guard = 0; guard < 400000 && !(x === sx && y === sy); guard++) {
        const o = next.get(key(x, y));
        if (!o || !o.length) break;
        // 角が2つ重なる所では、右へ曲がるほうを選ぶ（形がくっつかない）
        let i = 0;
        if (o.length > 1) { const r = o.findIndex(([u, v]) => Math.sign(u - x) === -dy && Math.sign(v - y) === dx); if (r >= 0) i = r; }
        const [nx, ny] = o.splice(i, 1)[0], ex = Math.sign(nx - x), ey = Math.sign(ny - y);
        if (ex !== dx || ey !== dy) pts.push(x, y);
        x = nx; y = ny; dx = ex; dy = ey;
      }
      if (pts.length >= 6) rings.push(pts.map((v) => v * res));
    }
  }
  return rings;
}

/** 点をへらす（ずれが eps mm までの細かい段は、まっすぐにする） */
export function simplify(p, eps) {
  const n = p.length / 2;
  if (n <= 4) return p.slice();
  // いちばん離れた2点で分けて、それぞれを間引く
  let far = 0, fd = -1;
  for (let i = 1; i < n; i++) { const d = Math.hypot(p[2 * i] - p[0], p[2 * i + 1] - p[1]); if (d > fd) { fd = d; far = i; } }
  const keep = new Uint8Array(n + 1); keep[0] = keep[far] = keep[n] = 1;
  const X = (i) => p[2 * (i % n)], Y = (i) => p[2 * (i % n) + 1];
  const stack = [[0, far], [far, n]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const ax = X(a), ay = Y(a), dx = X(b) - ax, dy = Y(b) - ay, L = Math.hypot(dx, dy) || 1;
    let m = -1, md = eps;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((X(i) - ax) * dy - (Y(i) - ay) * dx) / L; if (d > md) { md = d; m = i; } }
    if (m > 0) { keep[m] = 1; stack.push([a, m], [m, b]); }
  }
  const q = [];
  for (let i = 0; i < n; i++) if (keep[i]) q.push(p[2 * i], p[2 * i + 1]);
  // 出発点がまっすぐの途中なら取る
  if (q.length >= 8) {
    const m = q.length, d = Math.abs((q[0] - q[m - 2]) * (q[3] - q[m - 1]) - (q[1] - q[m - 1]) * (q[2] - q[m - 2])) / (Math.hypot(q[2] - q[m - 2], q[3] - q[m - 1]) || 1);
    if (d < eps) q.splice(0, 2);
  }
  return q;
}

/** ほぼ水平・垂直の辺を、まっすぐにそろえる */
export function square(p, tol = 40) {
  const n = p.length, q = p.slice();
  for (const [k, l] of [[1, 0], [0, 1]]) for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n, d = Math.abs(p[i + k] - p[j + k]), L = Math.abs(p[i + l] - p[j + l]);
    if (d > 0 && d < tol && L > d * 5) { const v = (q[i + k] + q[j + k]) / 2; q[i + k] = v; q[j + k] = v; }
  }
  return q;
}

export function ringArea(p) { let a = 0; for (let i = 0, n = p.length; i < n; i += 2) { const j = (i + 2) % n; a += p[i] * p[j + 1] - p[j] * p[i + 1]; } return a / 2; }

/** 直線 y=c（または x=c）が形の中を通る区間 [[a,b],…] */
export function spans(rings, o, c) {
  const xs = [];
  for (const p of rings) for (let i = 0, n = p.length; i < n; i += 2) {
    const j = (i + 2) % n;
    const u0 = o === 'h' ? p[i + 1] : p[i], u1 = o === 'h' ? p[j + 1] : p[j];
    if ((u0 <= c) === (u1 <= c)) continue;
    const v0 = o === 'h' ? p[i] : p[i + 1], v1 = o === 'h' ? p[j] : p[j + 1];
    xs.push(v0 + (v1 - v0) * (c - u0) / (u1 - u0));
  }
  xs.sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > 1) out.push([xs[i], xs[i + 1]]);
  return out;
}

export function inRings(rings, x, y) {
  let c = false;
  for (const p of rings) for (let i = 0, n = p.length; i < n; i += 2) {
    const j = (i + 2) % n;
    if ((p[i + 1] > y) !== (p[j + 1] > y) && x < (p[j] - p[i]) * (y - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
  }
  return c;
}

export function boxOf(rings) {
  const b = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
  for (const p of rings) for (let i = 0; i < p.length; i += 2) { b.x0 = Math.min(b.x0, p[i]); b.x1 = Math.max(b.x1, p[i]); b.y0 = Math.min(b.y0, p[i + 1]); b.y1 = Math.max(b.y1, p[i + 1]); }
  return b;
}
