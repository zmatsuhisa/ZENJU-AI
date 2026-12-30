// 立体の壁に、立面図の外壁・窓・玄関をはる。立面に写らない壁（中庭やデッキの奥）は、平面図の窓と、となりの壁の材料でおぎなう
import { SIDE, openingsOn } from './place.js';
import { G, ORDER, med } from './solid.js';
import { spans, trace, simplify, square } from './shape.js';
import { components } from './grid.js';
import { OUTDOOR } from './dict.js';

/** 折れ線 [u,z,…] の、位置 u での高さ */
export const zAt = (l, u) => { for (let i = 2; i < l.length; i += 2) if (u <= l[i] || i === l.length - 2) { const a = l[i - 2], b = l[i], t = b > a ? Math.max(0, Math.min(1, (u - a) / (b - a))) : 0; return l[i - 1] + (l[i + 1] - l[i - 1]) * t; } return l[1]; };
/** 壁の形の輪（x＝右向き u、y＝−高さ） */
export const wallRing = (w) => { const r = []; for (let i = 0; i < w.top.length; i += 2) r.push(w.top[i], -w.top[i + 1]); for (let i = w.bot.length - 2; i >= 0; i -= 2) r.push(w.bot[i], -w.bot[i + 1]); return r; };
const has = (rings, x, y) => spans(rings, 'v', x).some(([p, q]) => y > p && y < q);
const boxOf4 = (b, dx, dy) => ({ x0: b.x0 + dx, x1: b.x1 + dx, y0: b.y0 + dy, y1: b.y1 + dy });

/**
 * buildHouse() の結果 H に、faces（材料）・lines（張り線）・wins（窓）・slabs（ポーチ・デッキの床）を足す。P は place() の結果
 * 壁の座標は x＝SIDE の u、y＝−高さ（地盤が 0）
 */
export function dress(H, P) {
  const W = H.walls, by = {}; W.forEach((w, i) => { w.id = i; w.faces = []; w.joints = []; w.mat = null; }); for (const s of ORDER) by[s] = W.filter((w) => w.s === s).sort((a, b) => a.d - b.d);
  const inside = (w, u, z, m = 0) => u > w.u0 - m && u < w.u1 + m && z > zAt(w.bot, u) - m && z < zAt(w.top, u) + m, front = (s, u, z) => by[s].find((w) => inside(w, u, z));
  H.wins = []; const base = [];
  for (const s of ORDER) {
    const q = P.sides[s]; if (!q) continue; const { V, off } = q, F = V.faces.filter((f) => f.kind !== 'roof');
    for (const f of F) if (f.kind === 'base' && f.area) base.push([f.area / (f.box.x1 - f.box.x0), f.box.x1 - f.box.x0]);
    for (const w of by[s]) {
      // 見えている所だけで、どの面がこの壁のものかを数える
      const n = Math.max(3, Math.round((w.u1 - w.u0) / 120)), cols = [], hit = new Map(); let all = 0, see = 0;
      for (let i = 0; i < n; i++) { const u = w.u0 + (w.u1 - w.u0) * (i + 0.5) / n, a = zAt(w.bot, u), b = zAt(w.top, u), m = Math.max(3, Math.round((b - a) / 150)); let v = 0; for (let j = 0; j < m; j++) { const z = a + (b - a) * (j + 0.5) / m; all++; if (front(s, u, z) !== w) continue; v++; see++; const x = u - off, y = V.gl - z, f = F.find((f) => f.kind !== 'base' && f.kind !== 'step' && x > f.box.x0 && x < f.box.x1 && y > f.box.y0 && y < f.box.y1 && has(f.rings, x, y)); if (f) hit.set(f, (hit.get(f) || 0) + 1); } cols.push(v > m * 0.5); }
      w.seen = all ? see / all : 0; const L = [...hit].sort((p, q) => q[1] - p[1]), main = L.find(([f]) => f.kind === 'wall' || f.kind === 'recess') || L.find(([f]) => f.kind === 'wood');
      if (main) w.mat = { kind: 'wall', name: main[0].name, tone: main[0].tone, tex: main[0].tex === 'p' ? null : main[0].tex, pat: main[0].pat };
      if (main && main[0].tex === 'p') { const o = F.find((f) => f.kind === 'wall' && f.name === main[0].name && f.tex !== 'p'); if (o) w.mat.tex = o.tex; }
      if (w.seen < 0.97) { w.clip = []; let a = -1; for (let i = 0; i <= n; i++) if (i < n && cols[i]) { if (a < 0) a = i; } else if (a >= 0) { w.clip.push([w.u0 + (w.u1 - w.u0) * a / n, w.u0 + (w.u1 - w.u0) * i / n]); a = -1; } }
      for (const [f, c] of L) {
        if (c < 3 || (main && f.name === main[0].name && f.kind !== 'wood' && f.kind !== 'band')) continue; const top = V.gl - f.box.y0, h = f.box.y1 - f.box.y0; if (f.kind === 'band' && (h < 90 || top > zAt(w.top, (f.box.x0 + f.box.x1) / 2 + off) - 300)) continue;
        w.faces.push({ kind: f.kind === 'recess' ? 'wall' : f.kind, name: f.name, tone: f.tone, tex: f.tex === 'p' ? (w.mat && w.mat.tex) : f.tex, pat: f.pat, area: f.area, rings: f.rings.map((r) => r.map((v, i) => (i % 2 ? v - V.gl : v + off))), box: boxOf4(f.box, off, -V.gl) });
      }
    }
    // 張り線・材料の境目：点ごとに、いちばん手前の壁へ分ける
    for (const l of V.lines) {
      if (l.k === 'out' || l.tone === 'roof') continue; const [x0, y0, x1, y1] = [l.p[0] + off, l.p[1] - V.gl, l.p[2] + off, l.p[3] - V.gl], L = Math.hypot(x1 - x0, y1 - y0), n = Math.max(2, Math.ceil(L / 90)); let cur = null, a = 0;
      const put = (b) => { if (cur && (b - a) * L > 70) { const P0 = [x0 + (x1 - x0) * a, y0 + (y1 - y0) * a, x0 + (x1 - x0) * b, y0 + (y1 - y0) * b], mx = (P0[0] + P0[2]) / 2, mz = -(P0[1] + P0[3]) / 2; const rim = mx < cur.u0 + 70 || mx > cur.u1 - 70 || mz < zAt(cur.bot, mx) + 70 || mz > zAt(cur.top, mx) - 90; if (!rim) cur.joints.push({ k: l.k, tone: l.tone, p: P0 }); } };
      for (let i = 0; i <= n; i++) { const t = i / n, w = i < n ? front(s, x0 + (x1 - x0) * (t + 0.5 / n), -(y0 + (y1 - y0) * (t + 0.5 / n))) || null : undefined; if (w !== cur) { put(t); cur = w; a = t; } }
    }
  }
  // 立面に写らない壁は、角でつながる壁の材料にする
  const ends = (w) => [w.u0, w.u1].map((u) => SIDE[w.s].xy(u, w.d)), touch = (a, b) => ends(a).some((p) => ends(b).some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 130));
  const count = {}; for (const w of W) if (w.mat) { const k = w.mat.name; (count[k] || (count[k] = { m: w.mat, n: 0 })).n += w.u1 - w.u0; } const usual = Object.values(count).sort((p, q) => q.n - p.n)[0];
  for (let k = 0; k < 4; k++) for (const w of W) if (!w.mat) { const o = W.filter((v) => v !== w && v.mat && touch(v, w)).sort((p, q) => q.u1 - q.u0 - p.u1 + p.u0)[0]; if (o) w.mat = { ...o.mat }; } for (const w of W) if (!w.mat) w.mat = usual ? { ...usual.m } : { kind: 'wall', name: '外壁', tone: 'white', tex: null };
  { base.sort((p, q) => p[0] - q[0]); const t = base.reduce((a, v) => a + v[1], 0); let a = 0, h = 0; for (const [v, n] of base) { a += n; if (!h && a >= t / 2) h = v; } H.base = base.length ? Math.max(200, Math.min(520, h)) : 0; }

  windows(H, P, by, inside, front); floors(H, P);
  return H;
}

/** 窓と玄関：立面の窓を、平面で同じ所にある壁へ。立面で手前にかくれている窓は、平面の幅とふつうの高さで */
function windows(H, P, by, inside, front) {
  const OP = {}; for (const s of ORDER) OP[s] = P.floors.flatMap((f, i) => openingsOn(f.D, s).filter((o) => o.t !== 'open').map((o) => ({ ...o, f: i, z: f.z, u0: o.u0 + SIDE[s].u(f.dx, f.dy), u1: o.u1 + SIDE[s].u(f.dx, f.dy), d: o.d + SIDE[s].d(f.dx, f.dy) })));
  const put = (w, o) => { // 壁からはみ出す分は、ずらして入れる
    const W0 = w.u1 - w.u0; let { x0, x1 } = o; if (x1 - x0 > W0 - 40) { if (x1 - x0 > W0 * 1.5) return; const k = (W0 - 40) / (x1 - x0), c = (w.u0 + w.u1) / 2, m = (x0 + x1) / 2; o.panes = o.panes.map((p) => ({ ...p, x0: c + (p.x0 - m) * k, x1: c + (p.x1 - m) * k })); x0 = c + (x0 - m) * k; x1 = c + (x1 - m) * k; }
    else { const d = Math.max(0, w.u0 + 20 - x0) - Math.max(0, x1 - w.u1 + 20); if (d) { x0 += d; x1 += d; o.panes = o.panes.map((p) => ({ ...p, x0: p.x0 + d, x1: p.x1 + d })); } }
    const y0 = Math.max(o.y0, -Math.min(zAt(w.top, x0), zAt(w.top, x1)) + 20); if (o.y1 - y0 < 150) return; if (y0 > o.y0) o.panes = o.panes.map((p) => ({ ...p, y0: Math.max(p.y0, y0 + 20) })); H.wins.push({ ...o, x0, x1, y0, wall: w.id, s: w.s, d: w.d });
  };
  for (const s of ORDER) {
    const q = P.sides[s]; if (!q) continue; const { V, off } = q;
    for (const v of V.wins) {
      const x0 = v.x0 + off, x1 = v.x1 + off, y0 = v.y0 - V.gl, y1 = v.y1 - V.gl, uc = (x0 + x1) / 2, zc = -(y0 + y1) / 2, o = OP[s].filter((o) => Math.abs(o.u0 - x0) + Math.abs(o.u1 - x1) < 480 && (P.floors.length < 2 || Math.abs(zc - 1500 - o.z) < 1700)).sort((a, b) => Math.abs(a.u0 - x0) + Math.abs(a.u1 - x1) - Math.abs(b.u0 - x0) - Math.abs(b.u1 - x1))[0];
      let w = o && by[s].filter((w) => Math.abs(w.d - o.d) < 260 && inside(w, uc, zc, 60)).sort((a, b) => Math.abs(a.d - o.d) - Math.abs(b.d - o.d))[0]; if (o && w) o.used = true;
      if (!w) { const n = new Map(); for (let i = 1; i < 6; i++) for (let j = 1; j < 6; j++) { const c = front(s, x0 + (x1 - x0) * i / 6, -(y0 + (y1 - y0) * j / 6)); if (c) n.set(c, (n.get(c) || 0) + 1); } const b = [...n].sort((p, q) => q[1] - p[1])[0]; if (b && b[1] >= 9) w = b[0]; }
      if (w) put(w, { x0, x1, y0, y1, door: v.door, hinge: v.hinge, panes: v.panes.map((p) => ({ x0: p.x0 + off, x1: p.x1 + off, y0: p.y0 - V.gl, y1: p.y1 - V.gl })) });
    }
  }
  // 同じ壁で重なる窓は、大きいほうだけ
  const A = (v) => (v.x1 - v.x0) * (v.y1 - v.y0), same = () => { H.wins = H.wins.filter((v) => !H.wins.some((o) => o !== v && o.wall === v.wall && (A(o) > A(v) || (A(o) === A(v) && H.wins.indexOf(o) < H.wins.indexOf(v))) && Math.max(0, Math.min(o.x1, v.x1) - Math.max(o.x0, v.x0)) * Math.max(0, Math.min(o.y1, v.y1) - Math.max(o.y0, v.y0)) > A(v) * 0.4)); }; same();
  const tops = H.wins.filter((v) => !v.door && v.y1 > -900 && v.y1 - v.y0 > 1500), sill = tops.length ? med(tops.map((v) => v.y1)) : -480, head = tops.length ? med(tops.map((v) => v.y0)) : -2480;
  for (const s of ORDER) for (const o of OP[s]) {
    if (o.used) continue; const uc = (o.u0 + o.u1) / 2, z = o.z + 1500, w = by[s].filter((w) => Math.abs(w.d - o.d) < 260 && inside(w, uc, z)).sort((a, b) => Math.abs(a.d - o.d) - Math.abs(b.d - o.d))[0]; if (!w || (P.sides[s] && front(s, uc, z) === w)) continue;
    const L = o.u1 - o.u0, door = o.t === 'door', tall = door || (L > 1450 && o.f === 0), y1 = -o.z + (tall ? sill : -1000), y0 = -o.z + (tall ? head : -2050), n = door || L < 900 ? 1 : 2; if (L < 250) continue;
    put(w, { x0: o.u0, x1: o.u1, y0, y1, door, hinge: 'l', panes: Array.from({ length: n }, (_, i) => ({ x0: o.u0 + 50 + (L - 100) * i / n + (i ? 20 : 0), x1: o.u0 + 50 + (L - 100) * (i + 1) / n - (i + 1 < n ? 20 : 0), y0: y0 + 50, y1: y1 - 50 })) });
  }
  same();
}

/** 床の輪が、平面図のどのデッキ・ポーチに当たるか。デッキは木の色にし、ます目の外まで出ているものは、平面図の所まで延ばす */
function deckOf(ring, D) {
  const X = ring.filter((_, i) => i % 2 === 0), Y = ring.filter((_, i) => i % 2), b = { x0: Math.min(...X), x1: Math.max(...X), y0: Math.min(...Y), y1: Math.max(...Y) }, r = D.rooms.find(({ kind, box: q }) => OUTDOOR.has(kind) && Math.max(0, Math.min(q.x1, b.x1) - Math.max(q.x0, b.x0)) * Math.max(0, Math.min(q.y1, b.y1) - Math.max(q.y0, b.y0)) > 0.6 * (b.x1 - b.x0) * (b.y1 - b.y0));
  if (!r) return { ring, deck: false }; const q = r.box, B = D.box, to = { x0: b.x0 < B.x0 - 250 ? Math.max(q.x0, B.x0 - 4000) : b.x0, x1: b.x1 > B.x1 + 250 ? Math.min(q.x1, B.x1 + 4000) : b.x1, y0: b.y0 < B.y0 - 250 ? Math.max(q.y0, B.y0 - 4000) : b.y0, y1: b.y1 > B.y1 + 250 ? Math.min(q.y1, B.y1 + 4000) : b.y1 };
  return { deck: r.floor === 'deck', ring: ring.map((v, i) => { const [lo, hi] = i % 2 ? ['y0', 'y1'] : ['x0', 'x1']; return Math.abs(v - b[lo]) < 60 ? Math.min(v, to[lo]) : Math.abs(v - b[hi]) < 60 ? Math.max(v, to[hi]) : v; }) };
}

/** ポーチ・デッキの床：囲まれた外の範囲を、立面で見える段の高さまで持ち上げる */
function floors(H, P) {
  const { W, H: HH, x0, y0, pk } = H.R; H.slabs = [];
  for (const cells of pk[0] || []) {
    const set = new Uint8Array(W * HH); let a = W, b = 0, c = HH, d = 0; for (const q of cells) { set[q] = 1; const x = q % W, y = (q / W) | 0; a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); }
    const X0 = x0 + a * G, X1 = x0 + (b + 1) * G, Y0 = y0 + c * G, Y1 = y0 + (d + 1) * G, hs = [];
    for (const s of ORDER) {
      const q = P.sides[s]; if (!q) continue; const S = SIDE[s], us = [S.u(X0, Y0), S.u(X1, Y1)].sort((p, r) => p - r), dn = Math.min(S.d(X0, Y0), S.d(X1, Y1)), open = !H.walls.some((w) => w.s === s && w.d < dn + 60 && w.u0 < us[0] + 300 && w.u1 > us[1] - 300); if (!open) continue;
      const low = q.V.faces.filter((f) => ['step', 'base', 'band'].includes(f.kind)), v = []; for (let i = 1; i < 8; i++) { const x = us[0] + (us[1] - us[0]) * i / 8 - q.off; let z = 0; for (const f of low) for (const [p, r] of spans(f.rings, 'v', x)) { const lo = q.V.gl - r, hi = q.V.gl - p; if (lo < z + 60 && hi > z && hi < 800) z = hi; } v.push(z); } hs.push(med(v));
    }
    const door = H.wins.filter((w) => w.door).map((w) => ({ p: SIDE[w.s].xy((w.x0 + w.x1) / 2, w.d - 200), z: -w.y1 })).find((w) => w.p[0] > X0 - 100 && w.p[0] < X1 + 100 && w.p[1] > Y0 - 100 && w.p[1] < Y1 + 100), h = door && door.z > 60 && door.z < 800 ? door.z : hs.length ? Math.max(...hs) : 0; if (h < 60) continue;
    const { label, comps } = components(W, HH, (q) => set[q] === 1); for (const k of comps) if (k.area * G * G > 5e5) { const rings = trace(k, (x, y) => label[y * W + x] === k.id, 1).map((p) => square(simplify(p, 3), 5).map((v, i) => (i % 2 ? y0 : x0) + v * G)), { ring, deck } = deckOf(rings[0], P.floors[0].D); H.slabs.push({ z: h, rings: [ring, ...rings.slice(1)], porch: !!door, deck }); }
  }
}
