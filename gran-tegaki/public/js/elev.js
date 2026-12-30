// 立面図を読み取る：「南側 立面図」などの題名ごとに、建物の形・屋根・外壁・窓・玄関ドアを見分ける。座標は実寸 mm
import { MM, readScale } from './walls.js';
import { drawLine, components, dilate, erode } from './grid.js';
import { toStrokes, bboxOf } from './strokes.js';
import { norm } from './dict.js';
import { trace, simplify, square, ringArea } from './shape.js';

const RES = 10;

/** 同じ行に並ぶ字をつなげる（「南　側　立　面　図」のように1字ずつ離れていてもよい） */
export function joinRow(texts, gap = 2.6) {
  const T = texts.filter((t) => t.a === 0).sort((p, q) => p.y - q.y || p.x - q.x), used = new Set(), out = [];
  for (const t of T) {
    if (used.has(t)) continue;
    const row = [t]; used.add(t);
    for (let ch = true; ch;) {
      ch = false; const e = row[row.length - 1];
      const n = T.filter((q) => !used.has(q) && Math.abs(q.y - t.y) < t.h * 0.25 && Math.abs(q.h - t.h) < t.h * 0.25 && q.x >= e.x + e.w * 0.6 && q.x - e.x - e.w < gap * t.h).sort((p, q) => p.x - q.x)[0];
      if (n) { row.push(n); used.add(n); ch = true; }
    }
    const e = row[row.length - 1];
    out.push({ s: norm(row.map((q) => q.s).join('')), x0: t.x, x1: e.x + e.w, y0: t.y - t.h, y1: t.y, h: t.h, cx: (t.x + e.x + e.w) / 2, cy: t.y - t.h / 2 });
  }
  return out;
}

/** 立面図のページなら、題名ごとの範囲（紙の pt）を返す */
export function findViews(sh) {
  const rows = joinRow(sh.texts);
  let T = rows.filter((r) => /立面図?/.test(r.s) && /[東西南北]/.test(r.s) && r.s.length < 26);
  if (!T.length) T = rows.filter((r) => /立面図.*(1[/:]\d+)/.test(r.s) && r.s.length < 26);
  if (!T.length) return [];
  const big = (b) => b.x1 - b.x0 > sh.w * 0.82 || b.y1 - b.y0 > sh.h * 0.6;
  const L = sh.lines.map((l) => ({ l, b: bboxOf(l.p) })).filter((q) => !big(q.b));
  T.sort((a, b) => a.cy - b.cy);
  const lines = [], out = [];
  for (const t of T) { const q = lines.find((r) => Math.abs(r[0].cy - t.cy) < 40); if (q) q.push(t); else lines.push([t]); }
  let top = 0;
  for (const row of lines) {
    const y1 = Math.min(...row.map((t) => t.y0)) - 5, y0 = top;
    top = Math.max(...row.map((t) => t.y1)) + 10;
    // 横に並ぶ図の切れ目：線がまったくない縦のすき間
    const iv = L.filter((q) => q.b.y0 >= y0 && q.b.y1 <= y1).map((q) => [q.b.x0, q.b.x1]).sort((a, b) => a[0] - b[0]);
    const g = [];
    for (const [a, b] of iv) { const e = g[g.length - 1]; if (e && a - e[1] < 2.4) e[1] = Math.max(e[1], b); else g.push([a, b]); }
    // 題名の真上に来るまとまりを、題名に割り当てる（細切れは近いほうへ）
    const own = row.map(() => null);
    for (const e of g.sort((p, q) => q[1] - q[0] - (p[1] - p[0]))) {
      let k = -1, d = 1e9;
      row.forEach((t, i) => { const v = Math.max(0, e[0] - t.cx, t.cx - e[1]); if (v < d) { d = v; k = i; } });
      if (!own[k]) own[k] = [...e]; else if (e[1] > own[k][0] - 12 && e[0] < own[k][1] + 12) { own[k][0] = Math.min(own[k][0], e[0]); own[k][1] = Math.max(own[k][1], e[1]); }
    }
    row.forEach((t, i) => { if (own[i]) out.push({ title: t.s, dir: (t.s.match(/[東西南北]+/) || [''])[0], x0: own[i][0] - 2, x1: own[i][1] + 2, y0, y1, tx: t.cx }); });
  }
  return out;
}

/** opt.frame：読む範囲を枠で指定する {x0,y0,x1,y1,dir}（紙の pt）。枠をまたぐ線は、枠のところで切る */
export function analyzeElevations(sh, opt = {}) {
  const views = opt.frame ? [{ title: '', dir: '', ...opt.frame, tx: (opt.frame.x0 + opt.frame.x1) / 2, clip: true }] : findViews(sh);
  if (!views.length) return { ok: false, reason: 'noview' };
  const scale = opt.scale || titleScale(sh) || readScale(sh.texts) || 100, mm = MM * scale;
  const mats = readMaterials(sh.texts);
  const out = [];
  for (const v of views) { const e = readView(sh, v, mm, mats); if (e) out.push(e); }
  nameWalls(out, mats);
  return { ok: out.length > 0, scale, mm, views: opt.raw ? out : out.map((e) => elevModel(e, mats)), mats };
}
function titleScale(sh) { for (const r of joinRow(sh.texts)) if (/立面/.test(r.s)) { const m = r.s.match(/1[/:](\d{2,3})/); if (m) return +m[1]; } return null; }

/** 仕上げ表の「外壁①:○○」「屋根:○○」などを読む（番号は 1,2,3 にそろえる） */
export function readMaterials(texts) {
  const KEY = /^(外壁[0-9]*|屋根|軒天|軒裏|基礎仕上|破風・鼻隠し|玄関ドア)([::]|$)/, HEAD = /^(外壁|屋根|雪止|軒|縦樋|竪樋|破風|土台|外部|基礎|通気|玄関)/, out = {};
  const T = texts.filter((t) => t.a === 0 && t.s.trim()).map((t) => ({ ...t, n: norm(t.s) })).sort((p, q) => p.y - q.y || p.x - q.x);
  const right = (t, e) => T.filter((q) => q !== t && Math.abs(q.y - t.y) < t.h * 0.3 && q.x >= e - 1 && q.x - e < t.h * 6).sort((p, q) => p.x - q.x)[0];
  for (const t of T) {
    const m = t.n.match(KEY);
    if (!m) continue;
    let v = t.n.slice(m[0].length), e = t.x + t.w;
    for (let q; (q = right(t, e)) && !HEAD.test(q.n);) { v += q.n; e = q.x + q.w; }
    if (!m[2]) { if (!/^[::]/.test(v)) continue; v = v.slice(1); }
    // 折り返した2行目（見出しで始まらず、すぐ下にある）も足す
    const nx = T.find((q) => q.y > t.y + t.h * 0.8 && q.y < t.y + t.h * 2.2 && q.x > t.x + t.h && q.x < t.x + t.h * 14 && !HEAD.test(q.n) && !/^[::]/.test(q.n) && !T.some((u) => u !== q && Math.abs(u.y - q.y) < 2 && u.x >= t.x - 2 && u.x < q.x));
    if (nx && nx.h > t.h * 0.8) v += nx.n;
    if (/告示|^PC0|^QF0|^[^::]{0,3}$/.test(v) && !/無/.test(v)) continue;
    const k = m[1].startsWith('外壁') ? ([...m[1].slice(2)].length ? [...m[1].slice(2)].map((n) => '外壁' + n) : ['外壁']) : [m[1]];
    for (const q of k) if (!out[q]) out[q] = v;
  }
  return out;
}

// ---------------------------------------------------------------- 1つの立面

function readView(sh, v, mm, mats) {
  const res = RES, X0 = v.x0 * mm, Y0 = v.y0 * mm, W = Math.ceil((v.x1 - v.x0) * mm / res) + 1, H = Math.ceil((v.y1 - v.y0) * mm / res) + 1;
  const local = (p) => p.map((q, i) => (i % 2 ? q * mm - Y0 : q * mm - X0));
  const big = (b) => b.x1 - b.x0 > sh.w * 0.82 || b.y1 - b.y0 > sh.h * 0.6;
  const lines = [];
  for (const l of sh.lines) {
    const b = bboxOf(l.p), over = b.x0 < v.x0 || b.x1 > v.x1 || b.y0 < v.y0 || b.y1 > v.y1; if ((over && !v.clip) || (!over && big(b)) || Math.max(l.c[0], l.c[1], l.c[2]) > 140) continue;
    for (const q of over ? clipLine(l.p, v) : [l.p]) { const p = local(q); lines.push({ p, lw: l.lw, closed: l.closed && !over, box: bboxOf(p), i: l.i }); }
  }
  const texts = sh.texts.filter((t) => t.x > v.x0 - 5 && t.x < v.x1 + 5 && t.y > v.y0 && t.y < v.y1 + 2).map((t) => ({ s: t.s, n: norm(t.s), a: t.a, x0: t.x * mm - X0, x1: (t.x + t.w) * mm - X0, y0: (t.y - t.h) * mm - Y0, y1: t.y * mm - Y0, h: t.h * mm }));
  const E = { ...v, W, H, res, X0, Y0, texts, mm, lines };
  const tips = dropNotes(E); dropMarks(E);
  const st = toStrokes(E.lines.filter((l) => !l.drop), mm);
  dropDashDot(st, mm);
  Object.assign(E, { st, tips });
  E.gl = groundLine(E);
  if (E.gl === null) return null;
  E.gear = dropGear(E);
  if (!shapeOf(E)) return null;
  E.fills = sh.fills.map((f) => ({ c: f.c, p: local(f.p) })).map((f) => ({ ...f, box: bboxOf(f.p) })).filter((f) => f.box.x1 > 0 && f.box.y1 > 0 && f.box.x0 < W * res && f.box.y0 < H * res && (f.box.x1 - f.box.x0) * (f.box.y1 - f.box.y0) > 30000);
  classify(E, mats);
  return E;
}

/** 折れ線を枠の中だけに切る */
function clipLine(p, r) {
  const out = []; let cur = null;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const [x0, y0, x1, y1] = [p[i], p[i + 1], p[i + 2], p[i + 3]], dx = x1 - x0, dy = y1 - y0; let a = 0, b = 1, ok = true;
    for (const [d, q] of [[-dx, x0 - r.x0], [dx, r.x1 - x0], [-dy, y0 - r.y0], [dy, r.y1 - y0]]) { if (Math.abs(d) < 1e-9) { if (q < 0) ok = false; } else if (d < 0) a = Math.max(a, q / d); else b = Math.min(b, q / d); }
    if (!ok || a >= b) { cur = null; continue; }
    if (!cur || a > 0) out.push(cur = [x0 + dx * a, y0 + dy * a]); cur.push(x0 + dx * b, y0 + dy * b); if (b < 1) cur = null;
  }
  return out;
}

/** 小さな三角の記号（屋根の勾配・断面位置の矢印）と、矢印の柄を外す */
function dropMarks(E) {
  // mm は「紙の1ptが実寸で何mmか」。柄は、同じ所を行って戻る折れ線（つぶれた線）で描かれることもある
  const { lines, mm } = E, seg = lines.filter((l) => !l.drop && (l.p.length === 4 || (l.p.length <= 8 && Math.min(l.box.x1 - l.box.x0, l.box.y1 - l.box.y0) < 2))).map((l) => ({ l, p: l.p.length === 4 ? l.p : [l.box.x0, l.box.y0, l.box.x1, l.box.y1] }));
  for (const l of lines) {
    if (l.drop) continue;
    const P = []; for (let i = 0; i < l.p.length; i += 2) if (!P.some((q) => Math.hypot(q[0] - l.p[i], q[1] - l.p[i + 1]) < 3)) P.push([l.p[i], l.p[i + 1]]);
    if (P.length !== 3 || !(l.closed || Math.hypot(l.p[0] - l.p[l.p.length - 2], l.p[1] - l.p[l.p.length - 1]) < 3)) continue;
    const side = [0, 1, 2].map((i) => Math.hypot(P[i][0] - P[(i + 1) % 3][0], P[i][1] - P[(i + 1) % 3][1])), big = Math.max(...side);
    if (big > 17 * mm) continue;
    l.drop = 'mark';
    if (big > 5.5 * mm) continue;
    // 矢印の柄：先につながるまっすぐな線と、そこから直角に続く切れ切れの線
    const mids = [0, 1, 2].map((i) => [(P[i][0] + P[(i + 1) % 3][0]) / 2, (P[i][1] + P[(i + 1) % 3][1]) / 2]), hit = (x, y) => [...P, ...mids].some((q) => Math.hypot(q[0] - x, q[1] - y) < 12);
    for (const s of seg) {
      if (s.l.drop || Math.hypot(s.p[2] - s.p[0], s.p[3] - s.p[1]) > 16 * mm) continue;
      const e = hit(s.p[0], s.p[1]) ? [s.p[2], s.p[3]] : hit(s.p[2], s.p[3]) ? [s.p[0], s.p[1]] : null; if (!e) continue;
      s.l.drop = 'mark'; const o = Math.abs(s.p[1] - s.p[3]) < 3 ? 0 : 1; // 0:横の柄 → たての線を追う
      for (let ends = [e], n = 0; ends.length && n < 60; n++) { const [x, y] = ends.pop(); for (const t of seg) { if (t.l.drop || Math.abs(t.p[o] - t.p[o + 2]) > 6 || Math.abs(t.p[o] - (o ? y : x)) > 6 || Math.hypot(t.p[2] - t.p[0], t.p[3] - t.p[1]) > 16 * mm) continue; const c = o ? 0 : 1, v = o ? x : y, d = Math.min(Math.abs(t.p[c] - v), Math.abs(t.p[c + 2] - v)); if (d < 2.6 * mm) { t.l.drop = 'mark'; ends.push(Math.abs(t.p[c] - v) > Math.abs(t.p[c + 2] - v) ? [t.p[0], t.p[1]] : [t.p[2], t.p[3]]); } } }
    }
  }
}

/** 地盤の線：長い横線のうち、たて線の足もとが集まる、いちばん下のもの */
function groundLine({ st, W, res }) {
  const cand = [];
  for (const s of st.h) {
    if (s.b - s.a < W * res * 0.4) continue;
    const on = st.v.filter((v) => Math.abs(v.b - s.c) < 45 && v.c > s.a - 50 && v.c < s.b + 50 && v.b - v.a > 250);
    if (on.length < 2) continue;
    // 建物の両角（背の高いたて線）が立っていて、その外まで線が続いているか
    const tall = on.filter((v) => v.b - v.a > 1500).map((v) => v.c), wide = tall.length > 1 && Math.max(...tall) - Math.min(...tall) > 2500 && s.a < Math.min(...tall) - 200 && s.b > Math.max(...tall) + 200;
    cand.push({ n: on.length, c: s.c, wide });
  }
  const m = Math.max(0, ...cand.map((q) => q.n)), ok = cand.filter((q) => q.wide || q.n >= Math.max(4, m * 0.2)).sort((p, q) => q.c - p.c)[0] || cand.sort((p, q) => q.n - p.n)[0];
  return ok ? ok.c : null;
}

/** 室外機・給湯器などを外す：地面（や屋根）に置いた、上がふさがった箱。切れていた横線はつなぐ */
function dropGear(E) {
  const { st, gl } = E, out = [];
  const V = st.v.filter((v) => v.b - v.a > 380 && v.b - v.a < 2350);
  for (const p of V) for (const q of V) {
    const w = q.c - p.c, h = p.b - p.a;
    if (w < 190 || w > 900 || Math.abs(p.a - q.a) > 35 || Math.abs(p.b - q.b) > 60) continue;
    const small = h >= 480 && h <= 760, tall = h >= 1000 && h <= 2300 && w >= 330 && w <= 780;
    if (!(small || tall)) continue;
    const foot = Math.abs(p.b - gl) < 170, lid = st.h.some((s) => Math.abs(s.c - p.a) < 35 && s.a < p.c + 40 && s.b > q.c - 40 && s.b - s.a < w + 160);
    if (!lid || (!foot && !small)) continue;
    // 中に細かい線があるか、足もとが地面で小さい箱
    const b = { x0: p.c - 25, y0: p.a - 45, x1: q.c + 25, y1: p.b + 40 };
    const within = [...st.h, ...st.v].filter((s) => { const r = rect(s); return r.x0 > b.x0 + 20 && r.x1 < b.x1 - 20 && r.y0 > b.y0 + 50 && r.y1 < b.y1 - 20; }), inn = within.length;
    const slits = within.filter((s) => s.o === 'h' && s.b - s.a > 110 && s.b - s.a < w * 0.55).length; // 室外機の吹き出し口の横線
    if (!foot && slits < 3) continue;
    if (tall && inn < 2) continue;
    if (out.some((o) => o.x0 < b.x1 && o.x1 > b.x0 && o.y0 < b.y1 && o.y1 > b.y0 && (o.x1 - o.x0) * (o.y1 - o.y0) >= (b.x1 - b.x0) * (b.y1 - b.y0))) continue;
    out.push(b);
  }
  for (const b of out) {
    b.x1 += 75; b.x0 -= 15; // 配管のふくらみ
    const inB = (r) => r.x0 >= b.x0 && r.x1 <= b.x1 && r.y0 >= b.y0 && r.y1 <= b.y1 + 130;
    for (const o of ['h', 'v']) st[o] = st[o].filter((s) => !inB(rect(s)) || Math.abs(s.c - gl) < 5);
    st.slant = st.slant.filter((s) => !inB({ x0: Math.min(s.x0, s.x1), x1: Math.max(s.x0, s.x1), y0: Math.min(s.y0, s.y1), y1: Math.max(s.y0, s.y1) }));
  }
  // 並んだ機器はひとまとめにして、切れていた横線をつなぐ
  const U = out.map((b) => ({ ...b }));
  for (let ch = true; ch;) { ch = false; for (let i = 0; i < U.length && !ch; i++) for (let j = i + 1; j < U.length && !ch; j++) { const p = U[i], q = U[j]; if (Math.max(p.x0 - q.x1, q.x0 - p.x1) < 420 && Math.max(p.y0 - q.y1, q.y0 - p.y1) < 0) { U[i] = { x0: Math.min(p.x0, q.x0), y0: Math.min(p.y0, q.y0), x1: Math.max(p.x1, q.x1), y1: Math.max(p.y1, q.y1) }; U.splice(j, 1); ch = true; } } }
  const cover = (x0, x1, y) => { let n = 0, m = 0; for (let x = x0 + 5; x < x1; x += 10) { n++; if (out.some((b) => x > b.x0 - 50 && x < b.x1 + 50 && y > b.y0 && y < b.y1 + 60)) m++; } return n ? m / n : 1; };
  for (const b of U) {
    const L = st.h.filter((s) => s.c > b.y0 && s.c < b.y1 + 60 && Math.abs(s.c - gl) > 5 && s.b > b.x0 - 60 && s.a < b.x1 + 60).sort((p, q) => p.c - q.c || p.a - q.a), used = new Set();
    for (const s of L) {
      if (used.has(s)) continue;
      const row = L.filter((t) => !used.has(t) && Math.abs(t.c - s.c) < 4).sort((p, q) => p.a - q.a); for (const t of row) used.add(t);
      for (let i = 1, p = row[0]; i < row.length; i++) { const t = row[i]; if (t.a <= p.b + 1 || cover(p.b, t.a, s.c) > 0.8) { p.b = Math.max(p.b, t.b); t.b = t.a; } else p = t; }
      // 角が機器にかくれている：建物の角のたて線までのばす
      const live = row.filter((t) => t.b > t.a), lo = live[0], hi = live[live.length - 1], corner = st.v.filter((v) => v.c > b.x0 - 80 && v.c < b.x1 + 80 && v.a < b.y0 - 700 && v.b > b.y0 - 120);
      const cl = corner.filter((v) => v.c < lo.a - 20 && cover(v.c, lo.a, s.c) > 0.7).sort((p, q) => p.c - q.c)[0], cr = corner.filter((v) => v.c > hi.b + 20 && cover(hi.b, v.c, s.c) > 0.7).sort((p, q) => q.c - p.c)[0];
      if (cl) lo.a = cl.c; if (cr) hi.b = cr.c;
    }
    st.h = st.h.filter((s) => s.b > s.a);
  }
  return out;
}
const rect = (s) => (s.o === 'h' ? { x0: s.a, x1: s.b, y0: s.c, y1: s.c } : { x0: s.c, x1: s.c, y0: s.a, y1: s.b });

/** 建物の横に立つ機器（横から見た室外機・給湯器）を消す：地面から立ち上がるが、軒まで届かない細い所 */
function dropSide(body, W, G, x0, x1, res) {
  const run = new Float32Array(W);
  for (let x = x0; x <= x1; x++) { let y = G - 1; while (y >= 0 && !body[y * W + x] && G - y < 16) y--; const b = y; while (y >= 0 && body[y * W + x]) y--; run[x] = (b - y) * res; }
  let L = x0, R = x1; while (L < R && run[L] < 2400) L++; while (R > L && run[R] < 2400) R--;
  for (const [a, b] of [[x0, L - 1], [R + 1, x1]]) for (let x = a; x <= b;) {
    if (run[x] < 480) { x++; continue; }
    let e = x; while (e + 1 <= b && (run[e + 1] >= 480 || run[Math.min(b, e + 3)] >= 480)) e++;
    if ((e - x + 1) * res <= 1400) for (let u = Math.max(a, x - 1); u <= Math.min(b, e + 1); u++) for (let y = G - 1, n = 0; y >= 0 && n < 245; y--, n++) { if (G - y > 16 && !body[y * W + u]) break; body[y * W + u] = 0; }
    x = e + 1;
  }
}

/** 線で囲まれた所から建物の形を取り出し、線で区切られたます（面）に分ける */
function shapeOf(E) {
  const { st, W, H, res, gl } = E, ink = new Uint8Array(W * H), k = 1 / res;
  for (const s of st.h) if (s.c < gl + 25 && s.b - s.a > 15) drawLine(ink, W, H, s.a * k, s.c * k, s.b * k, s.c * k);
  for (const s of st.v) if (s.a < gl && s.b - s.a > 15) drawLine(ink, W, H, s.c * k, s.a * k, s.c * k, Math.min(s.b, gl) * k);
  for (const s of st.slant) if (Math.max(s.y0, s.y1) < gl + 25) drawLine(ink, W, H, s.x0 * k, s.y0 * k, s.x1 * k, s.y1 * k);
  const G = Math.round(gl * k); for (let x = 0; x < W; x++) if (G < H) ink[G * W + x] = 1;
  const fat = dilate(ink, W, H, 1), out = components(W, H, (i) => !fat[i]);
  const air = new Set(out.comps.filter((c) => c.edge || c.y0 > G - 2).map((c) => c.id)), E1 = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) E1[i] = i < G * W && !air.has(out.label[i]) ? 1 : 0;
  // 線だけの所（寸法線など）を落とす
  const core = dilate(erode(E1, W, H, 4), W, H, 4), c2 = components(W, H, (i) => core[i], true);
  if (!c2.comps.length) return false;
  const main = [...c2.comps].sort((a, b) => b.area - a.area)[0], keep = new Set([main.id]);
  for (const c of c2.comps) if (c.area > 2500 && c.x0 <= main.x1 + 15 && c.x1 >= main.x0 - 15 && c.y0 >= main.y0 - 60) keep.add(c.id);
  const body = new Uint8Array(W * H); let x0 = W, x1 = 0, y0 = H;
  for (let i = 0; i < W * H; i++) if (keep.has(c2.label[i])) { body[i] = 1; const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; }
  dropSide(body, W, G, x0, x1, res);
  x0 = W; x1 = 0; for (let i = 0; i < G * W; i++) if (body[i]) { const x = i % W; if (x < x0) x0 = x; if (x > x1) x1 = x; }
  E.box = { x0: x0 * res, x1: (x1 + 1) * res, y0: y0 * res, y1: gl };
  E.body = body; E.ink = ink;
  E.cells = components(W, H, (i) => body[i] && !ink[i]);
  return true;
}

/** 注記の線（字の下線・引出線・矢印）を外す。矢印の先が指す所を覚えておく */
function dropNotes(E) {
  const { lines, texts } = E, tips = [], pt = E.mm;
  const segs = lines.flatMap((l) => { const o = []; for (let i = 2; i < l.p.length; i += 2) o.push({ l, x0: l.p[i - 2], y0: l.p[i - 1], x1: l.p[i], y1: l.p[i + 1] }); return o; });
  for (const t of texts) {
    if (t.a !== 0 || !/[^\d,.()（）]/.test(t.n)) continue;
    const under = segs.filter((s) => !s.l.drop && Math.abs(s.y0 - s.y1) < 2 && Math.min(s.x0, s.x1) < t.x0 + t.h * 1.2 && Math.max(s.x0, s.x1) > t.x1 - t.h * 1.2 && Math.abs(s.x1 - s.x0) < t.x1 - t.x0 + t.h * 5 && s.y0 > t.y1 - t.h * 0.35 && s.y0 < t.y1 + t.h * 1.6).sort((p, q) => Math.abs(p.y0 - t.y1) - Math.abs(q.y0 - t.y1));
    // 下線の端から出る斜めの線（同じ折れ線の続きのこともある）
    let u = null, tip = null, lead = null;
    for (const v of under) {
      const ends = [[v.x0, v.y0], [v.x1, v.y1]];
      for (const s of segs) {
        if (s === v || s.l.drop) continue;
        const L = Math.hypot(s.x1 - s.x0, s.y1 - s.y0);
        if (L < 60 || Math.abs(s.y1 - s.y0) < 25 || (s.l !== v.l && Math.abs(s.x1 - s.x0) < 8)) continue;
        for (const e of ends) for (const [p, q] of [[[s.x0, s.y0], [s.x1, s.y1]], [[s.x1, s.y1], [s.x0, s.y0]]]) if (Math.hypot(p[0] - e[0], p[1] - e[1]) < 12 && (!lead || L < lead.L)) { tip = q; lead = { s, L }; u = v; }
      }
      if (lead) break;
    }
    if (!lead) continue;
    u.l.drop = 'note'; lead.s.l.drop = 'note';
    for (const s of segs) if (!s.l.drop && Math.hypot(s.x1 - s.x0, s.y1 - s.y0) < 7 * pt && Math.min(Math.hypot(s.x0 - tip[0], s.y0 - tip[1]), Math.hypot(s.x1 - tip[0], s.y1 - tip[1])) < 0.8 * pt && Math.abs(s.x0 - s.x1) > 3 && Math.abs(s.y0 - s.y1) > 3) s.l.drop = 'arrow';
    tips.push({ n: t.n, x: tip[0], y: tip[1] });
    // 2段に書いた注記（軒天／軒天水切）の上の段も同じ所を指す
    const up = texts.find((q) => q !== t && q.a === 0 && Math.abs(q.x0 - t.x0) < t.h && q.y1 < t.y1 && t.y1 - q.y1 < t.h * 1.7);
    if (up) tips.push({ n: up.n, x: tip[0], y: tip[1] });
  }
  return tips;
}

/** 一点鎖線（高さの基準線など）を外す */
function dropDashDot(st, mm) {
  st.dashdot = [];
  for (const o of ['h', 'v']) {
    const S = st[o].sort((p, q) => p.c - q.c || p.a - q.a), keep = [];
    for (let i = 0; i < S.length;) {
      let j = i + 1; while (j < S.length && Math.abs(S[j].c - S[i].c) < 1.2) j++;
      const row = S.slice(i, j).sort((p, q) => p.a - q.a); i = j;
      for (let k = 0; k < row.length;) {
        let e = k; while (e + 1 < row.length && row[e + 1].a - row[e].b < 2.4 * mm && row[e + 1].a - row[e].b > 0.2 * mm) e++;
        const part = row.slice(k, e + 1), short = part.filter((q) => q.b - q.a < 1.6 * mm).length;
        if (part.length >= 4 && short >= part.length * 0.3) st.dashdot.push({ o, c: part[0].c, a: part[0].a, b: part[part.length - 1].b, n: part.length }); else keep.push(...part);
        k = e + 1;
      }
    }
    st[o] = keep;
  }
}

// ---------------------------------------------------------------- 面の種類を決める

/** cells（線で区切られた面）→ kind: 'base'基礎 / 'step'段 / 'win'窓 / 'door'玄関 / 'band'横の帯（樋・水切り・破風）/ 'pipe'たての細い帯 / 'roof' / 'wood' / 'wall' */
function classify(E, mats) {
  const { W, H, res, gl, body, ink, cells, st, tips } = E, { label, comps } = cells, at = (x, y) => { const i = Math.floor(x / res), j = Math.floor(y / res); return i >= 0 && j >= 0 && i < W && j < H ? label[j * W + i] : 0; };
  for (const c of comps) { Object.assign(c, { X0: c.x0 * res, Y0: c.y0 * res, X1: (c.x1 + 1) * res, Y1: (c.y1 + 1) * res, kind: null, wall: null }); c.w = c.X1 - c.X0; c.h = c.Y1 - c.Y0; c.A = c.area * res * res; c.t = c.A / Math.hypot(c.w, c.h); }
  E.wins = findWindows(E);
  for (const c of comps) for (const w of E.wins) if (c.X0 >= w.x0 - 15 && c.X1 <= w.x1 + 15 && c.Y0 >= w.y0 - 15 && c.Y1 <= w.y1 + 15) { c.kind = w.door ? 'door' : 'win'; c.win = w; }
  // 図面に色が塗ってある面
  for (const f of E.fills) { f.wood = f.c[0] > 150 && f.c[0] - f.c[2] > 35 && f.c[1] > f.c[2]; f.gray = Math.max(...f.c) - Math.min(...f.c) < 14 && f.c[0] > 90 && f.c[0] < 235; }
  const inPoly = (p, x, y) => { let c = false; for (let i = 0, n = p.length; i < n; i += 2) { const j = (i + 2) % n; if ((p[i + 1] > y) !== (p[j + 1] > y) && x < (p[j] - p[i]) * (y - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; } return c; };
  const inner = (c) => { for (const [u, v] of [[0.5, 0.5], [0.3, 0.3], [0.7, 0.7], [0.3, 0.7], [0.7, 0.3], [0.5, 0.15], [0.15, 0.5], [0.85, 0.5], [0.5, 0.85], [0.08, 0.5], [0.92, 0.5], [0.5, 0.06]]) { const x = c.X0 + c.w * u, y = c.Y0 + c.h * v; if (at(x, y) === c.id) return [x, y]; } return null; };
  for (const c of comps) {
    if (c.kind) continue;
    const q = inner(c); if (q) for (const f of E.fills) if (inPoly(f.p, q[0], q[1])) c.fill = f;
    if (c.fill && c.fill.wood) c.kind = 'wood';
    else if (c.Y1 >= gl - 60 && c.h <= 660) c.kind = c.w <= 640 && c.h <= 260 ? 'step' : 'base';
    else if (c.h <= 240 && c.w <= 640 && c.Y1 >= gl - 470 && c.t > 60) c.kind = 'step';
  }
  for (const c of comps) if (!c.kind && c.w > 900 && c.h > 160 && c.t < 300 && c.A < c.w * c.h * 0.6 && slantBand(E, c)) c.kind = 'band'; // 斜めの破風板
  roofs(E, tips, at);
  // 軒先の帯（鼻隠し）：屋根のすぐ下で、下の外壁より横に張り出している細長い四角
  for (const c of comps) {
    if (c.kind || c.h < 90 || c.h > 330 || c.w < 1500 || c.A < c.w * c.h * 0.9) continue;
    const over = (d) => Math.min(d.X1, c.X1) - Math.max(d.X0, c.X0), up = comps.filter((d) => d.kind === 'roof' && Math.abs(d.Y1 - c.Y0) < 40).reduce((a, d) => a + Math.max(0, over(d)), 0), lo = comps.filter((d) => d.kind !== 'roof' && d !== c && d.w > 200 && d.Y0 > c.Y1 - 20 && d.Y0 < c.Y1 + 60 && over(d) > 200);
    if (up > c.w * 0.6 && lo.length && (Math.min(...lo.map((d) => d.X0)) > c.X0 + 150 || Math.max(...lo.map((d) => d.X1)) < c.X1 - 150)) c.kind = 'band';
  }
  for (const c of comps) if (!c.kind && c.t < 135 && c.w > 450 && c.h > 110 && c.h < 560 && c.A < c.w * c.h * 0.8 && c.A > 25000 && !slantBand(E, c)) c.scrap = true;
  for (const c of comps) if (!c.kind && !c.scrap && c.t < 135) c.kind = c.h > c.w * 1.6 ? 'pipe' : 'band';
  walls(E, tips, at, mats);
}

/** 斜めに同じ太さで続く帯か（L字の面や三角とは分ける） */
function slantBand({ W, res, cells: { label } }, c) {
  const T = [], top = [];
  for (let i = 1; i < 20; i++) { const x = Math.round(c.x0 + (c.x1 - c.x0) * i / 20); let n = 0, t = -1; for (let y = c.y0; y <= c.y1; y++) if (label[y * W + x] === c.id) { n++; if (t < 0) t = y; } if (n) { T.push(n * res); top.push(t); } }
  if (T.length < 12) return false;
  const S = [...T].sort((a, b) => a - b), m = S[S.length >> 1];
  return m < 330 && S[S.length - 2] < m * 1.6 && (Math.max(...top) - Math.min(...top)) * res > 140;
}

/** 窓：四方を細い枠（15〜110mm）で囲まれた面を集める。となり合うものは1つの窓 */
function findWindows(E) {
  const { W, H, res, st, body, gl } = E, ink = new Uint8Array(W * H), k = 1 / res;
  for (const s of st.h) if (s.b - s.a > 15) drawLine(ink, W, H, s.a * k, s.c * k, s.b * k, s.c * k);
  for (const s of st.v) if (s.b - s.a > 15) drawLine(ink, W, H, s.c * k, s.a * k, s.c * k, s.b * k);
  const { label, comps } = components(W, H, (i) => body[i] && !ink[i]);
  /** 面のふちから外へ進み、線→すき間→次の線 までのすき間（mm） */
  const gap = (x, y, dx, dy, id) => { let i = x, j = y, n = 0; while (i >= 0 && j >= 0 && i < W && j < H && label[j * W + i] === id) { i += dx; j += dy; } while (i >= 0 && j >= 0 && i < W && j < H && ink[j * W + i] && n < 4) { i += dx; j += dy; n++; } n = 0; while (i >= 0 && j >= 0 && i < W && j < H && !ink[j * W + i] && n <= 12) { i += dx; j += dy; n++; } return n > 12 ? 1e9 : n * res; };
  const panes = [];
  for (const c of comps) {
    const w = (c.x1 - c.x0 + 1) * res, h = (c.y1 - c.y0 + 1) * res;
    if (w < 130 || h < 130 || w > 3200 || h > 2900 || c.area < (c.x1 - c.x0 + 1) * (c.y1 - c.y0 + 1) * 0.86) continue;
    if ((c.y1 + 1) * res > gl - 130) continue;
    const xm = (t) => Math.round(c.x0 + (c.x1 - c.x0) * t), ym = (t) => Math.round(c.y0 + (c.y1 - c.y0) * t), T = [0.15, 0.32, 0.5, 0.68, 0.85];
    const side = (f) => T.filter((t) => { const g = f(t); return g >= 10 && g <= 110; }).length;
    const n = [side((t) => gap(xm(t), c.y0, 0, -1, c.id)), side((t) => gap(xm(t), c.y1, 0, 1, c.id)), side((t) => gap(c.x0, ym(t), -1, 0, c.id)), side((t) => gap(c.x1, ym(t), 1, 0, c.id))];
    if (Math.min(...n) < 3) {
      // 片側が壁の角で切れている窓：残り3方の枠の太さがそろっていれば窓とみなす
      const g = [gap(xm(0.5), c.y0, 0, -1, c.id), gap(xm(0.5), c.y1, 0, 1, c.id), gap(c.x0, ym(0.5), -1, 0, c.id), gap(c.x1, ym(0.5), 1, 0, c.id)].filter((q, i) => n[i] >= 4 && q >= 20 && q <= 80);
      if (g.length !== 3 || Math.max(...g) - Math.min(...g) > 25 || n[0] < 4 || n[1] < 4 || w < 300 || h < 300) continue;
    }
    panes.push({ x0: c.x0 * res, y0: c.y0 * res, x1: (c.x1 + 1) * res, y1: (c.y1 + 1) * res });
  }
  const near = (a, b) => { const gx = Math.max(a.x0 - b.x1, b.x0 - a.x1), gy = Math.max(a.y0 - b.y1, b.y0 - a.y1), ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0); return (gx <= 135 && oy > 0.7 * Math.min(a.y1 - a.y0, b.y1 - b.y0)) || (gy <= 135 && ox > 0.7 * Math.min(a.x1 - a.x0, b.x1 - b.x0)); };
  const G = panes.map((p) => [p]);
  for (let ch = true; ch;) { ch = false; for (let i = 0; i < G.length && !ch; i++) for (let j = i + 1; j < G.length && !ch; j++) if (G[i].some((a) => G[j].some((b) => near(a, b)))) { G[i].push(...G[j]); G.splice(j, 1); ch = true; } }
  const out = [];
  for (const g of G) {
    const b = { x0: Math.min(...g.map((p) => p.x0)), y0: Math.min(...g.map((p) => p.y0)), x1: Math.max(...g.map((p) => p.x1)), y1: Math.max(...g.map((p) => p.y1)) };
    const p = g[0], o = { ...b };
    // 枠の外まわりまで広げる（細いすき間を2回まで越える）
    const grow = (key, dx, dy) => { let x = Math.round((dx < 0 ? b.x0 : dx > 0 ? b.x1 - res : (p.x0 + p.x1) / 2) / res), y = Math.round((dy < 0 ? b.y0 : dy > 0 ? b.y1 - res : (p.y0 + p.y1) / 2) / res), last = null; for (let step = 0; step < 3; step++) { let n = 0; while (!ink[y * W + x] && n <= 12) { x += dx; y += dy; n++; if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) return; } if (n > 12) break; last = [x, y]; n = 0; while (ink[y * W + x] && n < 4) { x += dx; y += dy; n++; } } if (last) o[key] = (key[0] === 'x' ? last[0] : last[1]) * res + (key[1] === '1' ? res : 0); };
    grow('x0', -1, 0); grow('x1', 1, 0); grow('y0', 0, -1); grow('y1', 0, 1);
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    // 玄関ドア：1枚で背が高く、取っ手の細かい線か、開く向きの三角がある
    const inn = (r) => r.x0 > b.x0 + 10 && r.x1 < b.x1 - 5 && r.y0 > b.y0 + 60 && r.y1 < b.y1 - 60;
    const small = [...st.h, ...st.v].filter((s) => s.b - s.a < 700 && inn(rect(s))), tri = st.slant.filter((s) => s.len > 350 && Math.min(s.x0, s.x1) >= b.x0 - 20 && Math.max(s.x0, s.x1) <= b.x1 + 20 && Math.min(s.y0, s.y1) >= b.y0 - 20 && Math.max(s.y0, s.y1) <= b.y1 + 20);
    const door = g.length === 1 && w >= 620 && w <= 1500 && h >= 1800 && (small.length >= 4 || tri.length >= 2);
    let hinge = 'r'; if (door) { const hx = small.length ? small.reduce((a, s) => a + (s.o === 'h' ? (s.a + s.b) / 2 : s.c), 0) / small.length : b.x0; hinge = hx < (b.x0 + b.x1) / 2 ? 'r' : 'l'; }
    out.push({ ...o, panes: g, door, hinge });
  }
  return out;
}

/** 屋根：細かい間隔（縦は480mm以下、横は330mm以下）でそろって並ぶ面。いちばん下が地面近くまで来るものは外壁 */
function roofs(E, tips, at) {
  const { cells: { comps }, gl } = E, free = comps.filter((c) => !c.kind);
  const wallTip = new Set(tips.filter((t) => /^外壁/.test(t.n)).map((t) => at(t.x, t.y)).filter(Boolean));
  const link = (list, ok) => { const G = list.map((c) => [c]); const idx = new Map(list.map((c, i) => [c, i])), par = list.map((_, i) => i), find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }; for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (ok(list[i], list[j])) par[find(i)] = find(j); const m = new Map(); list.forEach((c, i) => { const r = find(i); if (!m.has(r)) m.set(r, []); m.get(r).push(c); }); return [...m.values()]; };
  const ov = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);
  const V = free.filter((c) => c.w <= 480 && c.w >= 60 && c.h >= 120 && c.t > 40), hOK = free.filter((c) => c.h <= 330 && c.h >= 60 && c.w >= 400);
  const fam = [...link(V, (a, b) => Math.max(a.X0 - b.X1, b.X0 - a.X1) <= 60 && ov(a.Y0, a.Y1, b.Y0, b.Y1) > 0.5 * Math.min(a.h, b.h) && Math.abs(a.Y1 - b.Y1) < 90 + Math.max(a.w, b.w) * 0.7), ...link(hOK, (a, b) => Math.max(a.Y0 - b.Y1, b.Y0 - a.Y1) <= 40 && ov(a.X0, a.X1, b.X0, b.X1) > 0.5 * Math.min(a.w, b.w) && Math.abs(a.h - b.h) < 0.45 * Math.max(a.h, b.h))];
  for (const g of fam) {
    if (g.length < 4 || Math.max(...g.map((c) => c.Y1)) > gl - 900 || g.some((c) => wallTip.has(c.id))) continue;
    const vert = V.includes(g[0]) && g[0].h > g[0].w * 0.6 || g.every((c) => c.w <= 480);
    // たて張りの外壁と区別：屋根のすぐ下には軒の帯がある／上に外壁が続かない
    for (const c of g) { c.kind = 'roof'; c.dir = vert ? 'v' : 'h'; }
  }
  // 屋根のすき間（谷・棟ぎわの三角）も屋根にする
  for (let r = 0; r < 4; r++) for (const c of comps) {
    if (c.kind) continue;
    const nb = comps.filter((d) => d.kind === 'roof' && d.X0 <= c.X1 + 25 && d.X1 >= c.X0 - 25 && d.Y0 <= c.Y1 + 25 && d.Y1 >= c.Y0 - 25);
    if (nb.length >= 2 && c.Y1 <= Math.max(...nb.map((d) => d.Y1)) + 30 && c.A < 1.2e6 && !(c.h > 420 && c.w > 1500)) { c.kind = 'roof'; c.dir = nb[0].dir; }
  }
}

/** 外壁：線の並び方（横張り・縦張り・線なし）と図面の塗り色で分け、「外壁①」の矢印から種類を決める */
function walls(E, tips, at, mats) {
  const { W, H, res, cells: { comps, label } } = E, WL = comps.filter((c) => !c.kind);
  for (const c of WL) c.kind = 'wall';
  const like = (a, b) => Math.abs(a - b) < 40;
  for (const c of WL) {
    const f = c.fill ? c.fill.c.join(',') : '';
    const hrow = c.h >= 380 && c.h <= 520 && c.w > 300 && WL.some((d) => d !== c && like(d.h, c.h) && Math.min(d.X1, c.X1) - Math.max(d.X0, c.X0) > 200 && Math.min(Math.abs(d.Y0 - c.Y1), Math.abs(d.Y1 - c.Y0)) < 30);
    const vrow = c.w <= 960 && c.h > c.w * 1.3 && WL.filter((d) => d !== c && like(d.w, c.w) && Math.min(Math.abs(d.X0 - c.X1), Math.abs(d.X1 - c.X0)) < 30 && Math.min(d.Y1, c.Y1) - Math.max(d.Y0, c.Y0) > 400).length >= 1 && WL.filter((d) => like(d.w, c.w) && d.h > d.w).length >= 5;
    c.sig = (hrow ? 'h' : vrow ? 'v' : c.A > 1.0e6 && c.h > 900 ? 'p' : '?') + f; c.f = f; c.pat = hrow ? 'h' : vrow ? 'v' : 'p';
  }
  // となり合う面（線1本、または細い帯をはさむ）
  const nb = new Map(WL.map((c) => [c.id, new Map()])), link = (a, b, n) => { if (!a || !b || a === b || !nb.has(a) || !nb.has(b)) return; nb.get(a).set(b, (nb.get(a).get(b) || 0) + n); nb.get(b).set(a, (nb.get(b).get(a) || 0) + n); };
  const thin = (id) => { const c = comps[id - 1]; return c.kind === 'pipe' || c.kind === 'band'; };
  for (let y = 0; y < H; y += 2) { let last = 0, g = 0; for (let x = 0; x < W; x++) { const v = label[y * W + x]; if (!v) { g++; continue; } if (thin(v)) { g++; continue; } if (v !== last) { if (last && g <= 14) link(last, v, 1); last = v; } g = 0; } }
  for (let x = 0; x < W; x += 2) { let last = 0, g = 0; for (let y = 0; y < H; y++) { const v = label[y * W + x]; if (!v) { g++; continue; } if (thin(v)) { g += 3; continue; } if (v !== last) { if (last && g <= 4) link(last, v, 1); last = v; } g = 0; } }
  // 機器やといで線が切れて、2〜3段がつながってしまった面：まわりの張り方に合わせる
  for (const c of WL) if (c.sig[0] === 'p') {
    const sum = { h: 0, v: 0 }; for (const [id, n] of nb.get(c.id)) { const d = comps[id - 1]; if ('hv'.includes(d.sig[0]) && d.f === c.f) sum[d.sig[0]] += n; }
    const k = sum.h >= sum.v ? 'h' : 'v', L = k === 'h' ? c.w : c.h, unit = c.A / L / 455, dim = L / (res * 2);
    if (sum[k] > dim * (unit < 3.4 ? 0.35 : 1) && (unit < 3.4 || c.A < 7e6)) { c.sig = k + c.f; c.pat = k; }
  }
  for (let r = 0; r < 12; r++) { let ch = 0; for (const c of WL) if (c.sig[0] === '?') { const q = [...nb.get(c.id)].map(([id, n]) => [comps[id - 1], n]).filter(([d]) => d.sig[0] !== '?' && d.f === c.f).sort((a, b) => b[1] - a[1])[0]; if (q) { c.sig = q[0].sig; c.pat = q[0].pat; ch++; } } if (!ch) break; }
  // 玄関ポーチなどの凹み：線のない壁の中の、戸口の大きさの四角
  for (const c of WL) {
    // 奥に玄関ドアや窓が見えているときは、その分の広さも足して四角かどうかを見る
    const inn = E.wins.reduce((a, w) => (w.x0 > c.X0 - 20 && w.x1 < c.X1 + 20 && w.y0 > c.Y0 - 20 && w.y1 < c.Y1 + 20 ? a + (w.x1 - w.x0) * (w.y1 - w.y0) : a), 0);
    if (c.pat !== 'p' || c.w < 700 || c.w > 2900 || c.h < 1750 || c.h > 2750 || c.A + inn < c.w * c.h * 0.88 || c.Y1 < E.gl - 800) continue;
    const x = (c.X0 + c.X1) / 2; let y = Math.floor(c.Y0 / res) - 1, up = 0;
    for (let n = 0; n < 22 && y > 0; n++, y--) { const v = label[y * W + Math.floor(x / res)]; if (v && comps[v - 1].kind === 'wall') { up = v; break; } }
    if (up && comps[up - 1].Y0 < c.Y0 - 250) c.recess = true;
  }
  // 同じ張り方がつながる範囲を1つの外壁とする
  const seen = new Set(), groups = [];
  for (const c of WL) { if (seen.has(c)) continue; const g = [c], q = [c]; seen.add(c); while (q.length) { const a = q.pop(); for (const [id] of nb.get(a.id)) { const d = comps[id - 1]; if (!seen.has(d) && d.sig === c.sig) { seen.add(d); g.push(d); q.push(d); } } } groups.push({ sig: c.sig, pat: c.pat, cells: g, vote: new Map() }); }
  for (const t of tips) { const m = t.n.match(/^(外壁[0-9]*)/); if (!m) continue; let id = 0; for (let r = 0; r < 12 && !id; r++) for (const [dx, dy] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r]]) { const v = at(t.x + dx * res, t.y + dy * res); if (v && comps[v - 1].kind === 'wall') { id = v; break; } } const g = groups.find((q) => q.cells.some((c) => c.id === id)); if (g) g.vote.set(m[1], (g.vote.get(m[1]) || 0) + 1); }
  for (const g of groups) g.name = [...g.vote].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  E.groups = groups;
}

/** 矢印のない外壁は、ほかの面・ほかの立面の同じ張り方から決める */
export function nameWalls(views, mats) {
  const bySig = new Map(), names = Object.keys(mats).filter((k) => /^外壁/.test(k));
  for (const v of views) for (const g of v.groups) if (g.name) { const m = bySig.get(g.sig) || bySig.set(g.sig, new Map()).get(g.sig); m.set(g.name, (m.get(g.name) || 0) + g.cells.reduce((a, c) => a + c.A, 0)); }
  const top = (m) => m && [...m].sort((a, b) => b[1] - a[1])[0][0];
  for (const v of views) for (const g of v.groups) {
    if (!g.name) { const here = v.groups.filter((q) => q !== g && q.name && q.sig === g.sig)[0]; g.name = (here && here.name) || top(bySig.get(g.sig)) || (names.length === 1 ? names[0] : null) || top([...bySig].filter(([s]) => s[0] === g.sig[0]).map(([, m]) => m)[0]) || names[0] || '外壁'; }
    for (const c of g.cells) c.wall = g.name;
  }
}

// ---------------------------------------------------------------- 描くためのデータにまとめる

/** 仕上げの言葉から色あいを決める */
export function toneOf(s) {
  if (!s) return null;
  const t = s.replace(/木質系/g, '');
  if (/ブラック|チャコール|墨|黒|ギングロ|ダークグレー/.test(t)) return 'dark';
  if (/杉|桧|檜|ヒノキ|シダー|ティンバー|ウッド|オーク|ウォルナット|チーク|木目|羽目板|ヒバ|松/.test(t)) return 'wood';
  if (/ブラウン|こげ茶|焦茶|茶/.test(t)) return 'brown';
  if (/ネイビー|紺|ブルー/.test(t)) return 'navy';
  if (/グリーン|モスグリーン|緑/.test(t)) return 'green';
  if (/ベージュ|クリーム|サンド|アイボリー|イエロー/.test(t)) return 'beige';
  if (/グレー|グレイ|灰|シルバー|いぶし銀|銀/.test(t)) return 'gray';
  if (/ホワイト|しろ|白/.test(t)) return 'white';
  return null;
}
const texOf = (s, pat) => (/縦平葺|縦張|たて張|縦貼/.test(s || '') ? 'v' : /横張|横貼/.test(s || '') ? 'h' : /ジョリパット|塗り?仕上|吹付|左官|塗り壁/.test(s || '') ? 'p' : pat);

/** 立面1つぶんの絵の設計図：{ title, dir, box, gl, faces, wins, shade, lines } */
export function elevModel(E, mats) {
  const { W, H, res, gl, body, cells: { comps, label }, wins, st } = E, N = W * H, G = Math.min(H, Math.round(gl / res));
  // 面ごとの名札
  const keys = [null], idOf = new Map(), cellKey = new Int32Array(comps.length + 1);
  const key = (k, d) => { if (!idOf.has(k)) { idOf.set(k, keys.length); keys.push(d); } return idOf.get(k); };
  const wallKey = (n, pat) => key('wall|' + n, { kind: 'wall', name: n, pat });
  for (const c of comps) {
    if (c.kind === 'wall') cellKey[c.id] = c.recess ? key('recess|' + c.wall, { kind: 'recess', name: c.wall, pat: 'p' }) : wallKey(c.wall, c.pat);
    else if (c.kind === 'win' || c.kind === 'door') cellKey[c.id] = key('open', { kind: 'open' });
    else if (c.kind === 'roof') cellKey[c.id] = key('roof|' + c.dir, { kind: 'roof', name: '屋根', pat: c.dir });
    else if (c.kind === 'wood') cellKey[c.id] = key('wood', { kind: 'wood', name: '木部', pat: c.w > c.h ? 'h' : 'v' });
    else if (c.kind === 'pipe') cellKey[c.id] = -1; // といは、となりの壁の色にする
    else cellKey[c.id] = key(c.kind, { kind: c.kind, name: c.kind === 'base' ? '基礎' : c.kind === 'step' ? '段' : '帯', pat: 'h' });
  }
  // 線の上のますも、近くの面にふくめる（幅の順に広げる）
  const K = new Int32Array(N), q = new Int32Array(N); let head = 0, tail = 0;
  for (let i = 0; i < N; i++) if (body[i] && label[i] && cellKey[label[i]] > 0 && keys[cellKey[label[i]]].kind !== 'open') { K[i] = cellKey[label[i]]; q[tail++] = i; }
  while (head < tail) { const i = q[head++], x = i % W; for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < N && !K[j] && body[j]) { K[j] = K[i]; q[tail++] = j; } }
  for (const w of wins) { const k = key('open', { kind: 'open' }); for (let y = Math.max(0, Math.round(w.y0 / res)); y < Math.min(H, w.y1 / res); y++) for (let x = Math.max(0, Math.round(w.x0 / res)); x < Math.min(W, w.x1 / res); x++) if (body[y * W + x]) K[y * W + x] = k; }

  const faces = [];
  const ringsOf = (test, minA, eps = 16) => { const { label: L, comps: C } = components(W, H, test), out = []; for (const c of C) { if (c.area * res * res < minA) continue; const r = trace(c, (x, y) => L[y * W + x] === c.id, res).map((p) => square(simplify(p, eps), 26)).filter((p) => p.length >= 6 && Math.abs(ringArea(p)) > 5000); if (r.length) out.push({ rings: r, box: { x0: c.x0 * res, y0: c.y0 * res, x1: (c.x1 + 1) * res, y1: (c.y1 + 1) * res }, area: c.area * res * res }); } return out; };
  keys.forEach((d, i) => {
    if (!d || d.kind === 'open') return;
    for (const r of ringsOf((j) => K[j] === i, d.kind === 'band' ? 3000 : 9000)) faces.push({ ...d, ...r, tone: toneFor(d, mats, E), tex: d.kind === 'wall' ? texOf(mats[d.name], d.pat) : d.pat });
  });

  // 軒の影：屋根や、いちばん上の帯のすぐ下
  const kind = (i) => (K[i] ? keys[K[i]].kind : null), cap = new Uint8Array(N), cc = components(W, H, (i) => kind(i) === 'roof' || kind(i) === 'band', true);
  const capOK = new Set();
  for (const c of cc.comps) { let roof = 0, free = 0, wide = 0; for (let x = c.x0; x <= c.x1; x++) { let y = c.y0; while (y <= c.y1 && cc.label[y * W + x] !== c.id) y++; if (y > c.y1) continue; wide++; if (kind(y * W + x) === 'roof') roof++; if (y === 0 || !K[(y - 1) * W + x]) free++; } if (roof > wide * 0.2 || free > wide * 0.5) capOK.add(c.id); }
  for (let i = 0; i < N; i++) cap[i] = capOK.has(cc.label[i]) ? 1 : 0;
  const shadeM = new Uint8Array(N), DEP = Math.round(330 / res), wallish = (k) => k === 'wall' || k === 'open' || k === 'wood' || k === 'recess';
  for (let x = 0; x < W; x++) for (let y = 1; y < G; y++) if (cap[(y - 1) * W + x] && wallish(kind(y * W + x))) { const slope = capSlope(cap, W, x, y); const d = Math.round(DEP * slope); for (let n = 0; n < d && y + n < G && wallish(kind((y + n) * W + x)); n++) shadeM[(y + n) * W + x] = 1; }
  const shade = ringsOf((i) => shadeM[i], 30000, 22).map((r) => r.rings);

  // 窓のわきの壁の色（窓の下じき）
  const W2 = wins.map((w) => ({ x0: w.x0, y0: w.y0, x1: w.x1, y1: w.y1, door: w.door, hinge: w.hinge, panes: w.panes.map((p) => ({ ...p })), deep: faces.some((f) => f.kind === 'recess' && w.x0 < f.box.x1 + 200 && w.x1 > f.box.x0 - 200 && w.y0 < f.box.y1 && w.y1 > f.box.y0) }));
  return { title: E.title, dir: E.dir, at: [E.X0, E.Y0], region: { x0: E.x0, x1: E.x1, y0: E.y0, y1: E.y1 }, box: E.box, gl, faces, wins: W2, shade, lines: penLines(E, K, keys), roofEdge: null };
}

/** けらば（斜めの屋根の端）の下は影を細くする */
function capSlope(cap, W, x, y) { const at = (d) => { let v = y - 1, n = 0; while (n < 40 && !cap[v * W + x + d] && v > 0) { v--; n++; } if (n) return v; while (cap[(v + 1) * W + x + d] && n < 40) { v++; n++; } return v; }; if (x < 13 || x > W - 14) return 1; const dy = Math.abs(at(12) - at(-12)); return dy > 1 && dy < 24 ? 0.45 : 1; }

function toneFor(d, mats, E) {
  if (d.kind === 'wood') return 'wood';
  if (d.kind === 'base' || d.kind === 'step') return 'base';
  if (d.kind === 'roof' || d.kind === 'band') return toneOf(mats[d.kind === 'band' ? '破風・鼻隠し' : '屋根']) || toneOf(mats['屋根']) || 'dark';
  const t = toneOf(mats[d.name]); if (t) return t;
  const f = E.cells.comps.find((c) => c.wall === d.name && c.fill && c.fill.gray); if (f) return f.fill.c[0] > 215 ? 'white' : f.fill.c[0] > 120 ? 'light' : 'dark';
  return mats[d.name] ? 'white' : 'gray';
}

/** 元の図の線を、描く太さごとに分ける：out=外まわり, edge=材料の境目, joint=張り線・屋根の筋 */
function penLines(E, K, keys) {
  const { W, H, res, gl, wins, st } = E, out = [], done = { h: [], v: [], s: [] };
  const kAt = (x, y) => { const i = Math.round(x / res), j = Math.round(y / res); return i >= 0 && j >= 0 && i < W && j < H && y < gl ? K[j * W + i] : 0; };
  const inWin = (x, y) => wins.some((w) => x > w.x0 - 12 && x < w.x1 + 12 && y > w.y0 - 12 && y < w.y1 + 12);
  const put = (p, side) => {
    // 20mm ごとに両側の面を見て、同じ種類の区間をつなぐ
    const L = Math.hypot(p[2] - p[0], p[3] - p[1]); if (L < 60) return;
    const ux = (p[2] - p[0]) / L, uy = (p[3] - p[1]) / L, m = Math.max(2, Math.round(L / 30)); let run = null;
    const flush = () => { if (run && run.n * L / m > 45) out.push({ k: run.k, tone: run.tone, p: [p[0] + ux * L * run.a / m, p[1] + uy * L * run.a / m, p[0] + ux * L * run.b / m, p[1] + uy * L * run.b / m] }); run = null; };
    for (let i = 0; i < m; i++) {
      const t = (i + 0.5) / m * L, x = p[0] + ux * t, y = p[1] + uy * t; let k = null, tone = null;
      if (y < gl - 8) {
        const a = kAt(x - uy * 26, y + ux * 26), b = kAt(x + uy * 26, y - ux * 26);
        if (!a && !b) k = null;
        else if (inWin(x, y)) k = null;
        else if (!a || !b) k = 'out';
        else if (a === b) { const d = keys[a]; k = d.kind === 'open' ? null : d.kind === 'band' ? 'fine' : 'joint'; tone = a; } else k = 'edge';
      }
      if (run && (run.k !== k || run.tone !== tone)) flush();
      if (k && !run) run = { k, tone, a: i, b: i + 1, n: 1 }; else if (run) { run.b = i + 1; run.n++; }
    }
    flush();
  };
  // となり合う2本線は1本にする
  for (const o of ['h', 'v']) for (const s of [...st[o]].sort((a, b) => b.b - b.a - a.b + a.a)) {
    let parts = [[s.a, s.b]];
    for (const d of done[o]) if (Math.abs(d.c - s.c) < 42) parts = parts.flatMap(([a, b]) => { const r = []; if (d.a > a + 1) r.push([a, Math.min(b, d.a)]); if (d.b < b - 1) r.push([Math.max(a, d.b), b]); return d.a >= b || d.b <= a ? [[a, b]] : r; });
    for (const [a, b] of parts) if (b - a > 60) { done[o].push({ c: s.c, a, b }); put(o === 'h' ? [a, s.c, b, s.c] : [s.c, a, s.c, b]); }
  }
  const D = done.s;
  for (const s of [...st.slant].sort((a, b) => b.len - a.len)) {
    if (s.len < 90) continue;
    const ux = (s.x1 - s.x0) / s.len, uy = (s.y1 - s.y0) / s.len;
    if (D.some((d) => { const near = (x, y) => { const t = (x - d.x0) * d.ux + (y - d.y0) * d.uy; return t > -30 && t < d.len + 30 && Math.abs((x - d.x0) * d.uy - (y - d.y0) * d.ux) < 42; }; return Math.abs(ux * d.uy - uy * d.ux) < 0.08 && near(s.x0, s.y0) && near(s.x1, s.y1); })) continue;
    D.push({ ...s, ux, uy }); put([s.x0, s.y0, s.x1, s.y1]);
  }
  // 線のない（塗り壁の）面に残った短い線は、注記の切れ端なので外す
  for (let i = out.length - 1; i >= 0; i--) { const l = out[i], d = l.k === 'joint' && keys[l.tone]; if (d && d.kind === 'wall' && d.pat === 'p' && Math.hypot(l.p[2] - l.p[0], l.p[3] - l.p[1]) < 1300) out.splice(i, 1); }
  for (const l of out) if (l.tone) { const d = keys[l.tone]; l.tone = d.kind === 'wall' || d.kind === 'recess' ? d.name : d.kind; }
  return out;
}
