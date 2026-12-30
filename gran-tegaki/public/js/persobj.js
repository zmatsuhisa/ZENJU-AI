// 斜めの外観のまわりに置く、木・生垣・車・人。場所は平面の位置（gx, gy）で持つので、見る角を変えても同じ所に立っている
import { noise } from './pen.js';
import { SIDE } from './place.js';

const RAD = Math.PI / 180;
export const OUT = { b: [0, 1], t: [0, -1], r: [1, 0], l: [-1, 0] }; // 壁の外向き（平面の x,y）
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];

/** 見る位置から平面の点 (x,y) までの間に、家の壁があるか。skip はその壁だけ除く。past は、点の向こうがわに壁があるか */
export function hidden(H, cam, x, y, skip = null, past = false) {
  const [ex, ey] = cam.E;
  for (const w of H.walls) {
    if (w === skip || w.bot[1] > 900) continue; const [ax, ay] = SIDE[w.s].xy(w.u0, w.d), [bx, by] = SIDE[w.s].xy(w.u1, w.d), rx = x - ex, ry = y - ey, sx = bx - ax, sy = by - ay, c = rx * sy - ry * sx; if (Math.abs(c) < 1e-6) continue;
    const t = ((ax - ex) * sy - (ay - ey) * sx) / c, u = ((ax - ex) * ry - (ay - ey) * rx) / c; if ((past ? t > 1.001 : t > 0.001 && t < 0.999) && u >= 0 && u <= 1) return true;
  }
  return false;
}

/** 絵の上の足もと（x, y）と縮尺 s、家の後ろにあるか（back）を付ける */
export function onPicture(o, H, cam) {
  const [x, y, s] = cam.pj(o.gx, o.gy, 0), v = cam.v, half = (o.t === 'ecar' ? 1700 : o.w || 1900) / 2;
  const back = [-0.8, -0.4, 0, 0.4, 0.8].some((k) => hidden(H, cam, o.gx + v[1] * half * k, o.gy - v[0] * half * k)); return { ...o, x, y, s, back, wall: !back && [-0.5, 0, 0.5].filter((k) => hidden(H, cam, o.gx + v[1] * half * k, o.gy - v[0] * half * k, null, true)).length > 1 };
}
/** 車の4すみ（絵の上） */
export const carFoot = (o, cam) => { const a = ((o.a || 0) + (o.r || 0)) * RAD, k = (o.w || 1700) / 1700; return [[-2000, -850], [2000, -850], [2000, 850], [-2000, 850]].map(([l, q]) => cam.pj(o.gx + (Math.cos(a) * l - Math.sin(a) * q) * k, o.gy + (Math.sin(a) * l + Math.cos(a) * q) * k, 0)); };
/** 木・車・人の場所（絵の上の四角） */
export function persObjBox(o, cam) {
  if (o.t === 'ecar') { const P = carFoot(o, cam), X = P.map((p) => p[0]), Y = P.map((p) => p[1]); return { x0: Math.min(...X), x1: Math.max(...X), y0: Math.min(...Y) - 1500 * (o.w || 1700) / 1700 * o.s, y1: Math.max(...Y) }; }
  const w = (o.t === 'people' ? o.h * 1.13 : o.w) * o.s, h = o.h * o.s; return { x0: o.x - w / 2, x1: o.x + w / 2, y0: o.y - h, y1: o.y };
}

/** 絵の上の点が、ものの見えている所に当たるか。木は、こずえと幹だけ（四角のすみのすき間は入れない）。m は指の太さぶんのゆとり */
export function touches(o, cam, x, y, m = 0) {
  const b = persObjBox(o, cam); if (x < b.x0 - m || x > b.x1 + m || y < b.y0 - m || y > b.y1 + m) return false; if (o.t !== 'etree') return true;
  const w = b.x1 - b.x0, h = b.y1 - b.y0, up = (b.y1 - y) / h; return (up < 0.4 && Math.abs(x - o.x) < w * 0.09 + m) || Math.hypot((x - o.x) / (w * 0.52 + m), (up - 0.65) / (0.39 + m / h)) < 1;
}

const area = (r) => Math.max(0, r.x1 - r.x0) * Math.max(0, r.y1 - r.y0), both = (a, b) => ({ x0: Math.max(a.x0, b.x0), x1: Math.min(a.x1, b.x1), y0: Math.max(a.y0, b.y0), y1: Math.min(a.y1, b.y1) });

/**
 * はじめに置くものを決める。窓と玄関をふさがない所を、絵の上で確かめながら選ぶ
 * park：平面図に置いた車の位置（あれば、できるだけ同じ所に）[{x,y,r}]
 */
export function decoratePers(H, cam, { trees = true, cars = true, people = true, seed = 5, park = [] } = {}) {
  const L = [], b = H.box, r = (i) => 0.5 + 0.5 * noise(seed * 17.3 + i * 7.31), v = cam.v, tall = Math.min(6200, Math.max(3900, b.z * 0.95)), rect = (o) => persObjBox(onPicture(o, H, cam), cam);
  const C = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].map(([x, y]) => ({ x, y, d: x * v[0] + y * v[1], p: cam.pj(x, y, 0) })), left = [...C].sort((p, q) => p.p[0] - q.p[0])[0], right = [...C].sort((p, q) => q.p[0] - p.p[0])[0];
  const away = (c, m, k) => { const dx = c.x - cam.mid[0], dy = c.y - cam.mid[1], l = Math.hypot(dx, dy) || 1; return { gx: c.x + dx / l * m + v[0] * k, gy: c.y + dy / l * m + v[1] * k }; };
  // 見えている窓と玄関の、絵の上の四角
  const see = []; for (const w of H.wins) { const n = OUT[w.s], S = SIDE[w.s], c = S.xy((w.x0 + w.x1) / 2, w.d - 60); if (dot(n, v) < 0.08 || (dot(n, cam.E) <= dot(n, c)) || hidden(H, cam, c[0], c[1])) continue; const P = [[w.x0, w.y0], [w.x1, w.y0], [w.x1, w.y1], [w.x0, w.y1]].map(([u, y]) => cam.pj(...S.xy(u, w.d), -y)); see.push({ x0: Math.min(...P.map((p) => p[0])), x1: Math.max(...P.map((p) => p[0])), y0: Math.min(...P.map((p) => p[1])), y1: Math.max(...P.map((p) => p[1])), door: w.door, w, f: dot(n, v), c }); }
  const door = see.filter((q) => q.door).sort((p, q) => q.f - p.f)[0], hide = (q, d = 8, g = 3) => { let c = 0; for (const s of see) { const a = area(s); if (a > 0) c += (s.door ? d : g) * area(both(q, s)) / a; } return c; }, hit = (q, k = 1) => L.reduce((c, o) => { const p = rect(o); return c + (o.t === 'ehedge' ? 0.15 : k) * area(both(q, p)) / Math.min(area(q), area(p)); }, 0);
  const floor = (x, y, m) => (H.slabs || []).some((q) => q.rings.some((p) => near(p, x, y, m))), put = (o) => { L.push(o); return o; }, best = (list, cost, most = 1e9) => { let m = null; for (const o of list) { const c = cost(o); if (c < most && (!m || c < m.c)) m = { o, c }; } return m && m.o; };
  // 見えている、地面に立つ壁の前の場所
  const spots = []; for (const w of H.walls) { const n = OUT[w.s], S = SIDE[w.s]; if (dot(n, v) < 0.12 || w.bot[1] > 50 || w.u1 - w.u0 < 900) continue; for (let u = w.u0 + 300; u <= w.u1 - 300; u += 200) { const [x, y] = S.xy(u, w.d - 750); if (hidden(H, cam, x, y) || floor(x, y, 350)) continue; spots.push({ w, u, x, y, s: w.s }); } }

  if (cars) { // 車：平面図と同じ所か、正面の壁の前のわき。窓と玄関をふさがない所へ
    const c = []; for (const p of park) c.push({ gx: p.x, gy: p.y, a: (p.r || 0) - 90, k: -0.7 });
    for (const s of Object.keys(OUT)) { const f = dot(OUT[s], v); if (f < 0.3) continue; const S = SIDE[s], us = C.map((q) => S.u(q.x, q.y)), u0 = Math.min(...us), u1 = Math.max(...us), dn = Math.min(...C.map((q) => S.d(q.x, q.y))), a = Math.round(Math.atan2(OUT[s][1], OUT[s][0]) / RAD); for (const u of [u0 - 2400, u0 - 1400, u0 - 500, u0 + 800, u1 - 800, u1 + 500, u1 + 1400, u1 + 2400]) for (const e of [600, 1700, 2900]) { const [x, y] = S.xy(u, dn - e - 700); c.push({ gx: x, gy: y, a, k: 0.35 * (1 - f) + Math.abs(e - 1700) / 9000 }); } }
    const front = { x0: left.p[0], x1: right.p[0], y0: Math.min(...C.map((q) => cam.pj(q.x, q.y, b.z)[1])), y1: Math.max(...C.map((q) => q.p[1])) }; // 家の正面。できれば、家の横に置く
    const w = (o) => { const q = onPicture({ t: 'ecar', w: 1700, h: 1500, ...o }, H, cam), p = persObjBox(q, cam); return o.k + hide(p, 10, 3.5) + (q.back ? 4 : 0) + (floor(o.gx, o.gy, 1000) ? 3 : 0) + Math.max(0, q.s - 1.1) * 5 + Math.max(0, 0.55 - q.s) * 4 + (door ? 0.8 * Math.max(0, 1 - Math.abs((p.x0 + p.x1) / 2 - (door.x0 + door.x1) / 2) / 3200) : 0) + Math.max(0, Math.max(left.p[0] - p.x0, p.x1 - right.p[0]) - 4200) / 2500 + 0.95 * area(both(p, front)) / area(p); };
    const o = best(c, w, 6); if (o) put({ id: 'xc', t: 'ecar', gx: o.gx, gy: o.gy, a: o.a, w: 1700, h: 1500 });
  }
  if (trees) {
    put({ id: 'xt1', t: 'etree', ...away(left, 2300, -1800), h: tall * (1.02 + r(1) * 0.2), w: tall * 0.5 }); put({ id: 'xt2', t: 'etree', ...away(right, 2100, -1500), h: tall * 0.95, w: tall * 0.46 });
    // 壁の前の低い木と植え込み
    const low = (q) => ({ t: 'etree', c: 2, gx: q.x, gy: q.y, h: Math.min(3000, tall * 0.6), w: 1300 }), A = best(spots, (q) => hide(rect(low(q))) + hit(rect(low(q))) * 1.5 + 0.4 * (1 - dot(OUT[q.s], v)), 0.55); if (A) put({ id: 'xt3', ...low(A) });
    const slim = (q) => 0.38 + 0.62 * dot(OUT[q.s], v), bush = (q, i) => ({ t: 'ehedge', gx: q.x, gy: q.y, w: (1050 + r(i + 3) * 260) * slim(q), h: 370 + r(i + 9) * 130 }), used = []; let k = 0;
    const row = (q) => { for (const du of [0, -780, 760]) { const p = spots.find((s) => s.w === q.w && Math.abs(s.u - q.u - du) < 101); if (p && !used.some((s) => Math.hypot(s.x - p.x, s.y - p.y) < 600) && hide(rect(bush(p, k)), 6, 1.2) < 0.35) { used.push(p); put({ id: 'xh' + k, ...bush(p, k) }); k++; } } };
    if (A) row(A); const B = best(spots.filter((q) => !A || Math.hypot(q.x - A.x, q.y - A.y) > 3000), (q) => hide(rect(bush(q, 5)), 6, 1.2) + (1 - dot(OUT[q.s], v)) * 0.5 + r(Math.round(q.u / 400)) * 0.3, 0.8); if (B) row(B);
  }
  if (people) { // 人：玄関の近く。玄関と窓をふさがない所へ
    const c = [], n = door ? OUT[door.w.s] : v, o0 = door ? door.c : [cam.mid[0] + v[0] * 6000, cam.mid[1] + v[1] * 6000]; for (let e = 1800; e <= 5200; e += 400) for (let u = -5200; u <= 5200; u += 400) c.push({ gx: o0[0] + n[0] * e - n[1] * u, gy: o0[1] + n[1] * e + n[0] * u, k: (Math.abs(u) + Math.abs(e - 2600)) / 9000 });
    const o = best(c, (q) => { const p = onPicture({ t: 'people', h: 1680, ...q }, H, cam); if (p.back || p.s < 0.4 || floor(q.gx, q.gy, 350)) return 1e9; const s = persObjBox(p, cam); return q.k + Math.max(0, p.s - 1) * 6 + hide(s, 6, 1.5) + hit(s, 1.6); }); if (o) put({ id: 'xp', t: 'people', gx: o.gx, gy: o.gy, w: 1900, h: 1680, n: 3 });
  }
  return L;
}
/** 点が輪の中か、輪から m 以内か */
function near(p, x, y, m) { let c = false; for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) { const ax = p[j], ay = p[j + 1], bx = p[i], by = p[i + 1]; if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) c = !c; const l = (bx - ax) ** 2 + (by - ay) ** 2, t = l ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l)) : 0; if (Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t) < m) return true; } return c; }
