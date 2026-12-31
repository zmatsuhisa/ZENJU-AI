// 基礎図面（基礎伏図・基礎リスト）の着色。画面・pdf.js に依存しない純粋な関数だけ。
// 座標は PDF の座標（左下が原点・ポイント）。文字は core.js の toGlyph の形（m に pdf.js の transform を持つ）。
//
// 現場での手書きの塗り方に合わせる：
//   ホールダウン（15kN など）… 柱の横の文字に色＋番号、凡例の行に数
//   人通口（W600）… 開口そのものをだいだい / 開口補強 b・c のある開口 … 紫 / 梁符号（FG1 桃・FG2 水色・FG3 黄・FG4 黄緑 …）
//   独立基礎・独立柱 … 赤 / スラブ（S200 以外）… 茶
//   基礎リスト … 使う断面の見出しと鉄筋の本数（2-D13 など）に梁符号と同じ色、使わない断面（×）は塗らない

import { pullColor, tableFrame } from './core.js';
import { spanPaint, crossesBox, longLines } from './kisoplan.js';

const len = (s) => Math.hypot(s[2] - s[0], s[3] - s[1]);
const inBox = (x, y, b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;
const overlaps = (a, b, m = 0) => a.x0 - m <= b.x1 && b.x0 - m <= a.x1 && a.y0 - m <= b.y1 && b.y0 - m <= a.y1;

/** 字の四すみ（横書き・縦書きどちらも）から、字の箱を求める */
function glyphCorners(g) {
  const [a, b, c, d, e, f] = g.m || [g.size, 0, 0, g.size, g.x, g.y];
  const sx = Math.hypot(a, b) || 1;
  const wEm = (g.w || 0) / sx;
  return [[0, -0.12], [wEm, -0.12], [wEm, 0.88], [0, 0.88]].map(([u, v]) => [e + a * u + c * v, f + b * u + d * v]);
}
const boxOfPts = (pts) => ({
  x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])),
  y0: Math.min(...pts.map((p) => p[1])), y1: Math.max(...pts.map((p) => p[1])),
});

// 漢字・かな1字（「基 礎 伏 図」のように、間をあけて書いた題名の字）
const CJK1 = /^[\u3040-\u30ff\u4e00-\u9fff々ー]$/;

// となりどうしに書いてある寸法・記号（「W600 235」「105 350」）が1つの文字のまとまりになっていることがある
const LABEL_RE = /^(W\d{3,4}|\d{1,2},\d{3}|\d{2,5}(\.\d)?|\d+kN|Hi-?\d+)$/i;

/** 「W600 235」のような文字のまとまりを、記号・寸法ごとに分ける（真ん中の位置で、どこの寸法かを決めるため） */
export function splitLabels(glyphs) {
  const parts = (g) => { const t = g.s.split(/\s+/); return t.length > 1 && t.every((x) => LABEL_RE.test(x)) ? t : null; };
  if (!glyphs.some(parts)) return glyphs;
  // 1字の幅：同じ大きさの寸法の字から求める
  const widths = new Map(), id = (g) => g.size.toFixed(1);
  for (const g of glyphs) if (LABEL_RE.test(g.s) && g.w > 0) (widths.get(id(g)) || widths.set(id(g), []).get(id(g))).push(g.w / g.s.length);
  return glyphs.flatMap((g) => {
    const t = parts(g);
    if (!t) return [g];
    const own = g.w / (t.join(' ').length), list = (widths.get(id(g)) || []).sort((a, b) => a - b);
    const one = Math.min(list.length ? list[list.length >> 1] : own, own * 1.15);
    const gap = (g.w - one * t.join('').length) / (t.length - 1);
    const [a, b, c, d] = g.m || [g.size, 0, 0, g.size], n = Math.hypot(a, b) || 1;
    let at = 0;
    return t.map((s) => {
      const w = one * s.length, x = g.x + (a / n) * at, y = g.y + (b / n) * at;
      at += w + gap;
      return { ...g, s, w, x, y, m: [a, b, c, d, x, y], cx: g.cx + (x - g.x) + ((w - g.w) / 2) * (a / n), cy: g.cy + (y - g.y) + ((w - g.w) / 2) * (b / n) };
    });
  });
}

/**
 * 1字ずつばらばらに入っている文字（縦書きの「開口補強b」「W600」など）を、並びどおりにつないで単語にする。
 * 同じ向き・同じ大きさで、前の字のすぐ後ろから始まる字をつなぐ。
 * となりに書いてある別の数字（「W600」と「235」、「455」と「105」）は、字の大きさの 0.15 倍以上あいているのでつながない。
 * @returns [{ s, page, size, box, cx, cy, vertical, dir }]
 */
export function mergeWords(glyphs) {
  const items = splitLabels(glyphs.filter((g) => g.s)).map((g) => {
    const [a, b] = g.m || [1, 0];
    const n = Math.hypot(a, b) || 1;
    const dir = [a / n, b / n];
    const adv = g.w || 0;
    return { g, dir, start: [g.x, g.y], end: [g.x + dir[0] * adv, g.y + dir[1] * adv], box: boxOfPts(glyphCorners(g)), one: CJK1.test(g.s), used: false };
  });
  // 書き出しの位置の順（横書きは左から、縦書きは下から）に並べてつなぐ
  const order = [...items].sort((p, q) => (p.start[0] * p.dir[0] + p.start[1] * p.dir[1]) - (q.start[0] * q.dir[0] + q.start[1] * q.dir[1]));
  // 書き出しの位置で引ける表（字の多い図面でも時間がかからないように）
  const CELL = 8, cells = new Map();
  const key = (x, y) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
  order.forEach((it, i) => { it.i = i; const k = key(...it.start); (cells.get(k) || cells.set(k, []).get(k)).push(it); });
  const nextOf = (cur) => {
    const { size } = cur.g, [ex, ey] = cur.end, r = size * 0.6;
    let best = null;
    for (let x = Math.floor((ex - r) / CELL); x <= Math.floor((ex + r) / CELL); x++) {
      for (let y = Math.floor((ey - r) / CELL); y <= Math.floor((ey + r) / CELL); y++) {
        for (const o of cells.get(`${x},${y}`) || []) {
          if (o.used || Math.abs(o.g.size - size) > size * 0.15) continue;
          if (Math.abs(o.dir[0] - cur.dir[0]) > 0.05 || Math.abs(o.dir[1] - cur.dir[1]) > 0.05) continue;
          const dx = o.start[0] - ex, dy = o.start[1] - ey;
          const gap = dx * cur.dir[0] + dy * cur.dir[1], off = Math.abs(dx * cur.dir[1] - dy * cur.dir[0]);
          if (off > size * 0.2 || gap < -size * 0.22 || gap > size * (cur.one && o.one ? 0.6 : 0.13)) continue;
          if (!best || Math.abs(gap) < best.gap) best = { o, gap: Math.abs(gap) };
        }
      }
    }
    return best?.o;
  };
  const words = [];
  for (const it of order) {
    if (it.used) continue;
    it.used = true;
    const chain = [it];
    for (let next = nextOf(it); next; next = nextOf(next)) { next.used = true; chain.push(next); }
    const box = {
      x0: Math.min(...chain.map((c) => c.box.x0)), x1: Math.max(...chain.map((c) => c.box.x1)),
      y0: Math.min(...chain.map((c) => c.box.y0)), y1: Math.max(...chain.map((c) => c.box.y1)),
    };
    words.push({
      s: chain.map((c) => c.g.s).join(''), page: it.g.page, size: it.g.size, box,
      cx: (box.x0 + box.x1) / 2, cy: (box.y0 + box.y1) / 2, vertical: Math.abs(it.dir[1]) > 0.7, dir: it.dir,
    });
  }
  return words;
}

// ---------------------------------------------------------------- 記号の見分け
const norm = (s) => s.normalize('NFKC').replace(/\s+/g, '');
export const HD_RE = /^(\d+kN|Hi-?\d+)$/i;
export const hdCode = (s) => norm(s).replace(/^hi-?/i, 'Hi');
/** ホールダウンの字（「15kN」「Hi-28」。「15kN偏芯」のように注記がくっついたものも）から記号だけ取り出す。違えば null */
export const hdWord = (s) => norm(s).match(/^(\d+kN|Hi-?\d+)(?:※?(?:[東西南北]に)?\d*偏[芯心])?$/i)?.[1] ?? null;
const W_RE = /^W\d{3}$/;
const KAIKO_RE = /^開口補強([a-cA-C])?$/;
const FG_RE = /^FG\d+[A-Z]?(-\d+)?$/;
const SLAB_RE = /^S\d{3}$/;
const DOK_RE = /独立(柱|基礎)/;
// 主な鉄筋の本数（2-D13・3-D16 など。細い 1-D10 や、間隔で書く D13@200 は含めない）
const BAR_RE = /(^|[^\d])\d-D(1[3-9]|[2-4]\d)(?![\d@]|-@)|^D(1[3-9]|[2-4]\d)$/;

/**
 * 基礎伏図の「●凡例（符号・仕様）」の表を読む。行は表の横線で分け、斜線の行は使わない。
 * @returns { page, box, rows: [{ kind, code, spec, sym, cy, y0, y1, struck }] } または null
 *   kind: 'hd'（ホールダウン）/ 'w'（人通口）/ 'fg'（梁符号）/ 'slab' / 'dok'（独立基礎）/ 'other'
 */
export function findKisoLegend(glyphs, segs, page = 0) {
  for (const title of glyphs.filter((g) => /^●?凡例$/.test(g.s))) {
    const head = glyphs.find((g) => g.s === '符号' && g.y < title.y && title.y - g.y < 40 && Math.abs(g.x - title.x) < 200);
    const spec = head && glyphs.find((g) => g.s === '仕様' && Math.abs(g.y - head.y) < 3 && g.x > head.x);
    if (!head || !spec) continue;
    const horiz = segs.filter((s) => Math.abs(s[1] - s[3]) < 0.3 && len(s) > 60 && s[1] < title.y && s[1] > title.y - 700
      && Math.min(s[0], s[2]) < title.x + 20 && Math.min(s[0], s[2]) > title.x - 40);
    if (horiz.length < 3) continue;
    const tx0 = Math.min(...horiz.map((s) => Math.min(s[0], s[2])));
    const tx1 = Math.max(...horiz.map((s) => Math.max(s[0], s[2])));
    const width = tx1 - tx0;
    const ys = [...new Set(horiz.filter((s) => len(s) > width * 0.85).map((s) => Math.round(s[1] * 2) / 2))].sort((a, b) => b - a);
    const lines = [];
    for (const y of ys) {
      if (!lines.length) { if (title.y - y > 40) break; lines.push(y); continue; }
      if (lines[lines.length - 1] - y > 120) break;
      lines.push(y);
    }
    const symRight = head.x + head.w + 15; // 符号の列の字は「符号」の見出しの下に収まる
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      const y1 = lines[i - 1], y0 = lines[i];
      if (y1 - y0 < 6) continue;
      const texts = glyphs.filter((g) => g.cy < y1 && g.cy > y0 && g.cx > tx0 && g.cx < tx1);
      if (texts.some((g) => g === head)) continue;
      if (texts.some((g) => /^●/.test(g.s))) break; // 次の表（●備考 など）で終わり
      const symT = texts.filter((g) => g.x + g.w <= symRight).map((g) => g.s);
      const specS = texts.filter((g) => g.x + g.w > symRight).sort((p, q) => q.cy - p.cy || p.x - q.x).map((g) => g.s).join(' ');
      const cy = (y0 + y1) / 2, h = y1 - y0;
      // 斜線＝行の横幅の3割以上を横切る斜めの線（表の外枠の縦線は含めない）
      const struck = segs.some((s) => Math.abs(s[2] - s[0]) > width * 0.3 && Math.abs(s[3] - s[1]) > 1 && Math.abs(s[3] - s[1]) < h * 1.6
        && Math.min(s[1], s[3]) < cy && Math.max(s[1], s[3]) > cy && Math.min(s[0], s[2]) >= tx0 - 8 && Math.max(s[0], s[2]) <= tx1 + 8);
      const hd = symT.find((t) => HD_RE.test(norm(t)));
      let kind = 'other', code = '';
      if (hd) { kind = 'hd'; code = hdCode(hd); }
      else if (/人通口/.test(specS)) { kind = 'w'; code = 'W'; }
      else if (/梁符号/.test(specS)) { kind = 'fg'; code = 'FG'; }
      else if (/ｽﾗﾌﾞ|スラブ/.test(specS.normalize('NFKC'))) { kind = 'slab'; code = 'S'; }
      else if (/独立基礎/.test(specS)) { kind = 'dok'; code = 'F'; }
      rows.push({ kind, code, spec: specS.normalize('NFKC'), sym: symT.join(' '), cy, y0, y1, struck });
    }
    if (rows.length < 3) continue;
    // 帯を塗る幅は、表の枠の左右のはし（列ごとに分けて引いた線・表の外へはみ出した斜線や引き出し線に左右されない）
    const frame = tableFrame(segs.filter((s) => Math.abs(s[2] - s[0]) < width + 80), { x0: head.x, x1: spec.x + spec.w, y0: lines[lines.length - 1], y1: title.y }, 0);
    const x0 = frame?.x0 ?? tx0, x1 = frame?.x1 ?? tx1;
    return { page, title: title.s, box: { x0: Math.min(x0, title.x), x1, y0: lines[lines.length - 1], y1: title.y + title.size + 2 }, frame: { x0, x1 }, rows };
  }
  return null;
}

/** 図面の注記「スラブはS200とする」から、ふつうのスラブの符号を読む（なければ S200） */
export function defaultSlab(words) {
  for (const w of words) {
    const m = norm(w.s).match(/スラブ(?:は)?(S\d{3})/);
    if (m) return m[1];
  }
  return 'S200';
}

/**
 * 基礎伏図の上の記号を拾う。
 * @param words mergeWords の結果（基礎伏図のページ）
 * @param legend findKisoLegend の結果（同じページ）
 * @param exclude 探さない範囲 [box]
 * @returns marks: [{ key, kind, code, s, page, box, cx, cy }]
 */
export function findKisoMarks(words, legend, exclude = []) {
  const ex = [legend?.box, ...exclude].filter(Boolean);
  const slab0 = defaultSlab(words);
  const marks = [];
  for (const w of words) {
    if (ex.some((b) => overlaps(w.box, b))) continue;
    const s = norm(w.s);
    let kind = null, code = '';
    if (hdWord(s)) { kind = 'hd'; code = hdCode(hdWord(s)); }
    else if (W_RE.test(s)) { kind = 'w'; code = 'W'; }
    else if (KAIKO_RE.test(s)) { kind = 'kaiko'; code = (s.match(KAIKO_RE)[1] || '').toLowerCase(); }
    else if (FG_RE.test(s)) { kind = 'fg'; code = s; }
    else if (SLAB_RE.test(s) && s !== slab0) { kind = 'slab'; code = s; }
    else if (DOK_RE.test(s)) { kind = 'dok'; code = 'F'; }
    if (!kind) continue;
    marks.push({ key: kisoKey(kind, code), kind, code, s: w.s, page: w.page, box: w.box, cx: w.cx, cy: w.cy });
  }
  return marks;
}

export const kisoKey = (kind, code) => `f:${kind}:${code}`;

/**
 * ホールダウンの合計（HD: 12）を書く場所：図面の中の題名「基礎伏図」（右下の表題欄のものではないほう）のそばで、
 * 字や線と重ならない所。
 * @returns { x, y, size } または null
 */
export function totalPlace(words, segs, { size = 13 } = {}) {
  const title = words.filter((w) => norm(w.s) === '基礎伏図' && !w.vertical).sort((p, q) => q.cy - p.cy)[0];
  if (!title) return null;
  const { x0, x1, y0, y1 } = title.box, w = size * 3.2, h = size * 0.75, near = segs.filter((s) => Math.min(s[0], s[2]) < x1 + 260 && Math.max(s[0], s[2]) > x0 - 260 && Math.min(s[1], s[3]) < y1 + 120 && Math.max(s[1], s[3]) > y0 - 120);
  let best = null;
  for (let dy = -70; dy <= 70; dy += 7) for (let dx = -200; dx <= 200; dx += 10) {
    const x = title.cx + dx - w / 2, y = title.cy + dy - h / 2, b = { x0: x - 3, x1: x + w + 3, y0: y - 3, y1: y + h + 3 };
    const text = words.filter((o) => overlaps(o.box, b)).length, line = near.filter((s) => crossesBox(s, b)).length;
    const cost = text * 60 + line * 12 + Math.hypot(dx, dy * 1.6) / 10;
    if (!best || cost < best.cost) best = { cost, x, y, size };
  }
  return best.cost < 60 ? { x: best.x, y: best.y, size } : null;
}

/**
 * 人通口の字（W600 など）に、図面から読んだ開口の場所を結び付ける。
 * 「開口補強」の字は、いちばん近い開口（1つの字に1つ）の補強とみなす。
 * @param marks findKisoMarks の結果（書きかえる：w に hole・kaiko、kaiko に on が付く）
 * @param openings kisoplan.js の openings @param thick 立上りの厚み（pt）
 */
export function linkOpenings(marks, openings, thick, mmPt) {
  const holes = [];
  for (const o of openings) {
    const m = marks.find((k) => k.kind === 'w' && !k.hole && Math.abs(k.cx - o.word.cx) < 0.01 && Math.abs(k.cy - o.word.cy) < 0.01);
    if (!m) continue;
    const [x0, y0, x1, y1] = o.line, l = Math.hypot(x1 - x0, y1 - y0) || 1, nx = (-(y1 - y0) / l) * (thick / 2), ny = ((x1 - x0) / l) * (thick / 2);
    m.hole = [[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]];
    holes.push({ m, x: (x0 + x1) / 2, y: (y0 + y1) / 2 });
  }
  const pairs = marks.filter((k) => k.kind === 'kaiko').flatMap((k) => holes.map((h) => ({ k, h, d: Math.hypot(h.x - k.cx, h.y - k.cy) * mmPt }))).filter((p) => p.d < 900).sort((p, q) => p.d - q.d);
  for (const { k, h } of pairs) if (!k.on && !h.m.kaiko) { k.on = true; h.m.kaiko = k.key; }
}

/** 梁符号のはじめの色（現場の手書きに合わせる：FG1＝桃、FG2＝水色、FG3＝黄、FG4＝黄緑） */
export function fgColor(code) {
  const c = code.toUpperCase();
  if (/^FG1/.test(c)) return 'pink';
  if (/^FG2/.test(c)) return 'sky';
  if (/^FG3/.test(c)) return 'yellow';
  if (/^FG4/.test(c)) return 'lime';
  if (/^FG5/.test(c)) return 'blue';
  if (/^FG7/.test(c)) return 'brown';
  if (/^FG8/.test(c)) return 'deepsky';
  return 'gray';
}

/** ホールダウンのはじめの色（柱伏図の金物と同じ色：15kN＝緑、20kN＝黄、25kN・Hi-28＝桃、30kN・Hi-43＝紫、ほか＝赤） */
export function hdColor(code = '') {
  const c = code.normalize('NFKC').toUpperCase();
  const kn = c.match(/^(\d+)KN/), hi = c.match(/HI-?(\d+)/);
  if (kn) return pullColor(Number(kn[1]));
  if (hi) return pullColor(Number(hi[1]));
  return /HI/.test(c) ? 'pink' : 'red';
}

/**
 * 画面に出す行（色を決める単位）と、はじめの色。
 * 凡例のホールダウンの行（斜線は「使わない」）、人通口、開口補強、図面にある梁符号・スラブ・独立基礎。
 */
export function kisoRows({ legend = null, marks = [], lists = null, outer = null, spans = null, slab = 'S200' }) {
  const rows = [];
  if (outer?.length) rows.push({ key: kisoKey('outer', ''), kind: 'outer', text: '外周', name: `外周の基礎（外まわりの立上り・角 ${outer.reduce((a, o) => a + o.corners.length, 0)} か所）`, struck: false, n: outer.length, def: 'sky' });
  if (spans?.length) rows.push({ key: kisoKey('span', ''), kind: 'span', text: '寸法', name: '空きスパン（立上りと立上りの間の寸法・芯から芯）', struck: false, n: spans.length, def: 'red' });
  const cnt = (key) => marks.filter((m) => m.key === key).length;
  const seen = new Set();
  for (const r of legend?.rows || []) {
    if (r.kind !== 'hd' && r.kind !== 'w') continue;
    const key = r.kind === 'hd' ? kisoKey('hd', r.code) : kisoKey('w', 'W');
    if (seen.has(key)) {
      // 同じ記号の行が2つ（15kN用 と 15kN用(2個使い) など）：使う行のほうを残す
      const prev = rows.find((x) => x.key === key);
      if (prev && prev.struck && !r.struck) Object.assign(prev, { name: r.spec, struck: false, legendRow: r });
      continue;
    }
    seen.add(key);
    rows.push({ key, kind: r.kind, text: r.kind === 'hd' ? r.code : 'W600', name: r.spec || (r.kind === 'w' ? '人通口' : ''), struck: r.struck, n: cnt(key), legendRow: r, def: r.struck ? 'none' : (r.kind === 'hd' ? hdColor(r.code) : 'orange') });
  }
  if (!seen.has(kisoKey('w', 'W')) && cnt(kisoKey('w', 'W'))) rows.push({ key: kisoKey('w', 'W'), kind: 'w', text: 'W600', name: '人通口', struck: false, n: cnt(kisoKey('w', 'W')), def: 'orange' });
  // 図面にだけあるもの
  const extra = new Map();
  for (const m of marks) if (!rows.some((r) => r.key === m.key) && !extra.has(m.key)) extra.set(m.key, m);
  const order = { hd: 0, kaiko: 1, fg: 2, slab: 3, dok: 4 };
  const panels = (lists || []).flatMap((l) => l.panels);
  for (const m of [...extra.values()].sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9) || a.code.localeCompare(b.code, 'ja', { numeric: true }))) {
    const def = m.kind === 'hd' ? hdColor(m.code) : m.kind === 'kaiko' ? 'purple' : m.kind === 'fg' ? fgColor(m.code) : m.kind === 'slab' ? 'brown' : 'red';
    const name = m.kind === 'hd' ? 'ホールダウン（凡例にない記号）'
      : m.kind === 'kaiko' ? `開口補強 ${m.code}`
      : m.kind === 'fg' ? `梁 ${m.code}`
      : m.kind === 'slab' ? `スラブ ${m.code}` : '独立基礎・独立柱';
    rows.push({ key: m.key, kind: m.kind, text: m.kind === 'fg' || m.kind === 'slab' ? m.code : m.kind === 'kaiko' ? `補強${m.code}` : m.kind === 'dok' ? '独立' : m.code, name, struck: false, n: cnt(m.key), def });
  }
  // 基礎リストにだけある梁符号・スラブ（図面に符号の字がない FG3・S200 など）
  const listed = new Map(); // 符号ごとに、使う断面が1つでもあれば使う
  for (const p of panels) if (p.kind !== 'dok') for (const k of p.parts) {
    const key = kisoKey(p.kind, k.code), off = p.unused || k.struck, e = listed.get(key);
    if (!e) listed.set(key, { kind: p.kind, code: k.code, off }); else e.off &&= off;
  }
  for (const [key, e] of listed) {
    const has = rows.find((r) => r.key === key);
    if (has) { if (e.off) { has.name += '（基礎リストでは×）'; has.crossed = true; } continue; }
    // 一覧だけにあるスラブ（ふつうのスラブ S200 など）は、手書きでは塗らない
    rows.push({ key, kind: e.kind, text: e.code, name: `${e.kind === 'slab' ? 'スラブ' : '梁'} ${e.code}（基礎リストのみ${e.off ? '・×' : ''}）`, struck: e.off, n: 0, def: e.off || e.kind === 'slab' ? 'none' : fgColor(e.code) });
  }
  return rows;
}

/** 「FG5(立上部)」「FG5・FG5A」などから梁符号だけ取り出す（はじめの1つ） */
export const baseFg = (s) => (norm(s).match(/FG\d+[A-Z]?(-\d+)?/) || [''])[0];

const PANEL_RE = /^FG\d+[A-Z]?(-\d+)?(・FG\d+[A-Z]?(-\d+)?)*(\([^)]*\))?$|^S\d{3}$/;
const DOKPANEL_RE = /^(独立基礎(詳細図)?|柱脚金物部基礎)$/;

/**
 * 基礎リスト（断面の一覧。「基礎リスト1」「基礎リスト2」と何ページかに分かれていることもある）の1ページを読む。
 * 断面は表のます目に1つずつあり、上に見出し（FG1、FG2・FG2B、FG5(立上部)、S200、独立基礎詳細図 など）が書いてある。
 *  - ます目いっぱいに斜線（1本でも2本でも）が引かれた断面は使わない
 *  - 「FG1・FG1B」のように並べた見出しは、線で消してある名前だけを除く
 *  - 人通口の補強（開口補強 a・b・c）の詳細も、種類ごとに読む
 * @returns { page, panels: [{ code, kind, title, parts: [{ code, box, struck }], box, cx, cy, cell, unused }], rebars: [{ s, box, cx, cy, panel, code }],
 *   kaiko: [{ code, box, unused, bars: [box] }] } または null
 */
export function findKisoList(words, segs, page = 0) {
  if (!words.some((w) => /基礎(部材)?リスト/.test(norm(w.s)))) return null;
  // 使わない断面の斜線：断面のます目いっぱいの長い線（断面の絵の中の斜めの線は、これよりずっと短い）
  const strikes = segs.filter((s) => Math.abs(s[2] - s[0]) >= 110 && Math.abs(s[3] - s[1]) >= 60)
    .map((s) => ({ x0: Math.min(s[0], s[2]), x1: Math.max(s[0], s[2]), y0: Math.min(s[1], s[3]), y1: Math.max(s[1], s[3]) }));
  // 見出しは斜線のすぐ上に書いてあることもある（up）
  const crossed = (x, y, up = 0) => strikes.some((b) => x > b.x0 - 4 && x < b.x1 + 4 && y > b.y0 - 4 && y < b.y1 + 4 + up);
  const lines = longLines(segs);
  const cellOf = (t) => {
    const v = lines.v.filter((l) => l.a <= t.cy - 40 && l.b >= t.cy - 3).map((l) => l.c);
    const x0 = Math.max(...v.filter((c) => c < t.box.x0)), x1 = Math.min(...v.filter((c) => c > t.box.x1));
    if (!Number.isFinite(x0) || !Number.isFinite(x1)) return null;
    const y0 = Math.max(...lines.h.filter((l) => l.c < t.cy - 60 && l.a <= x0 + 6 && l.b >= x1 - 6).map((l) => l.c));
    return Number.isFinite(y0) ? { x0, x1, y0, y1: t.box.y1 + 6 } : null;
  };
  const flats = segs.filter((s) => Math.abs(s[1] - s[3]) < 0.3 && len(s) > 6);
  const panels = [];
  for (const t of words) {
    const s = norm(t.s), dok = DOKPANEL_RE.test(s);
    if (t.size < 8 || t.vertical || !(dok || PANEL_RE.test(s))) continue;
    // 並べた見出しを1つずつに分け、名前の上に横線が引いてあるものは消してあるとみなす
    const names = dok ? [{ 0: s, index: 0 }] : [...s.matchAll(/FG\d+[A-Z]?(-\d+)?|^S\d{3}/g)], parts = [];
    // 字の幅：漢字・かなは英数字の2倍
    const wide = (str) => [...str].reduce((n, ch) => n + (/[\u3040-\u9fff]/.test(ch) ? 2 : 1), 0), one = (t.box.x1 - t.box.x0) / wide(s);
    for (const m of names) {
      const from = wide(s.slice(0, m.index)), box = names.length === 1 ? t.box : { x0: t.box.x0 + one * from, x1: t.box.x0 + one * (from + wide(m[0])), y0: t.box.y0, y1: t.box.y1 };
      const struck = flats.some((l) => Math.abs((l[1] + l[3]) / 2 - t.cy) < t.size * 0.3 && Math.min(Math.max(l[0], l[2]), box.x1) - Math.max(Math.min(l[0], l[2]), box.x0) > (box.x1 - box.x0) * 0.6);
      parts.push({ code: dok ? 'F' : m[0], box, struck });
    }
    const unused = crossed(t.cx, t.cy, 26) || parts.every((p) => p.struck);
    // 見出しの前に「外周部立上がり断面詳細図」のような説明が付いているときは、それも合わせた真ん中を断面の真ん中とみなす（cx）
    const lead = words.filter((o) => o !== t && Math.abs(o.cy - t.cy) < 1.5 && Math.abs(o.size - t.size) < 1 && o.box.x1 < t.box.x0 + 2 && o.box.x1 > t.box.x0 - t.size * 2);
    const cx = (Math.min(t.box.x0, ...lead.map((o) => o.box.x0)) + t.box.x1) / 2;
    panels.push({ code: (parts.find((p) => !p.struck) || parts[0]).code, kind: dok ? 'dok' : s[0] === 'S' ? 'slab' : 'fg', title: t.s, parts, box: t.box, cx, cy: t.cy, cell: cellOf(t), unused });
  }
  const around = (p, q) => ({ x0: Math.min(p.x0, q.x0), x1: Math.max(p.x1, q.x1), y0: Math.min(p.y0, q.y0), y1: Math.max(p.y1, q.y1) });
  // 人通口の補強の詳細：「※開口補強 b(特記ある部分)」（種類の字は別の字として入っていることもある）
  const kaiko = [];
  for (const w of words) {
    const m = norm(w.s).match(/^※?開口補強([a-cA-C])?/);
    if (!m || w.vertical || w.size < 7) continue;
    let code = m[1], box = w.box;
    if (!code) {
      const next = words.find((o) => o !== w && Math.abs(o.cy - w.cy) < 1.5 && o.box.x0 > w.box.x1 - 2 && o.box.x0 < w.box.x1 + 15 && /^[a-cA-C](\(|$)/.test(norm(o.s)));
      if (!next) continue;
      code = norm(next.s)[0]; box = around(w.box, next.box);
      // 「a(」「一般部」「)」のように分かれている字を、かっこが閉じる所までつなぐ
      for (let end = next, k = 0; k < 6 && !/\)$/.test(norm(end.s)); k++) {
        end = words.find((o) => o !== end && Math.abs(o.cy - w.cy) < 1.5 && o.box.x0 > end.box.x1 - 2 && o.box.x0 < end.box.x1 + 8);
        if (!end) break;
        box = around(box, end.box);
      }
    }
    const cx = (box.x0 + box.x1) / 2;
    kaiko.push({ code: code.toLowerCase(), box, cx, cy: w.cy, unused: crossed(cx, w.cy, 26), bars: [] });
  }
  const rebars = [];
  for (const w0 of words) {
    let w = w0, s = norm(w.s);
    if (s === '補強筋') { // 「補強筋」と「1-D13」が別々の字のとき
      const next = words.find((o) => o !== w0 && Math.abs(o.cy - w0.cy) < 1.5 && o.box.x0 > w0.box.x1 - 2 && o.box.x0 < w0.box.x1 + 10 && BAR_RE.test(norm(o.s)));
      if (!next) continue;
      s += norm(next.s); const box = around(w0.box, next.box); w = { ...w0, s, box, cx: (box.x0 + box.x1) / 2 };
    }
    if (!BAR_RE.test(s) || panels.some((p) => p.box === w.box)) continue;
    if (/^補強筋/.test(s)) {
      const near = kaiko.map((k) => ({ k, dx: Math.abs(k.cx - w.cx), dy: k.cy - w.cy })).filter((q) => q.dy > 0 && q.dy < 130 && q.dx < 160).sort((p, q) => p.dy + p.dx / 2 - (q.dy + q.dx / 2))[0];
      if (near && !crossed(w.cx, w.cy)) near.k.bars.push(w.box);
      continue;
    }
    // どの断面の鉄筋か：同じます目の中にある見出し。1つのます目に断面がいくつもあるとき・ます目が分からないときは、上にあるいちばん近い見出し
    const own = baseFg(w.s), far = (p) => Math.abs(p.cx - w.cx) + (p.cy - w.cy) * 0.3;
    const inCell = panels.filter((p) => p.cell && inBox(w.cx, w.cy, p.cell)), cand = inCell.length ? inCell : panels.filter((p) => !p.cell && p.cy - w.cy < 330 && Math.abs(p.cx - w.cx) < 150);
    const panel = cand.length === 1 ? cand[0] : cand.filter((p) => p.cy > w.cy).sort((p, q) => far(p) - far(q))[0];
    if (!panel) continue;
    rebars.push({ s: w.s, box: w.box, cx: w.cx, cy: w.cy, panel, code: panel.parts.some((p) => p.code === own) ? own : panel.code });
  }
  return panels.length || kaiko.length ? { page, panels, rebars, kaiko } : null;
}

/**
 * 塗るもの（core.js の buildPaint と同じ形）。
 * ホールダウンには番号（左上から右下の順）を付け、凡例の行にも同じ色を付ける。
 */
export function buildKisoPaint({ legend, marks, lists, outer, spans, totals }, colors, colorHex) {
  const out = [];
  const spanHex = colorHex(colors[kisoKey('span', '')]);
  if (spanHex) out.push(...spanPaint(spans || [], spanHex));
  const outerHex = colorHex(colors[kisoKey('outer', '')]);
  // 外周：外まわりの立上りの芯に、立上りの厚みの太さで引く
  if (outerHex) for (const o of outer || []) out.push({ kind: 'outline', page: o.page, hex: outerHex, points: o.corners, width: o.thick });
  const pad = 2.2;
  const rowsByKey = new Map();
  if (legend) {
    for (const r of legend.rows) {
      const key = r.kind === 'hd' ? kisoKey('hd', r.code) : r.kind === 'w' ? kisoKey('w', 'W') : null;
      if (!key || r.struck) continue;
      const hex = colorHex(colors[key]);
      if (!hex) continue;
      out.push({ kind: 'band', page: legend.page, hex, x0: (legend.frame || legend.box).x0 + 1, x1: (legend.frame || legend.box).x1 - 1, y0: r.y0 + 0.8, y1: r.y1 - 0.8 });
      rowsByKey.set(key, r);
    }
  }
  const struckHd = new Set((legend?.rows || []).filter((r) => r.kind === 'hd' && r.struck).map((r) => kisoKey('hd', r.code)));
  const usedHd = new Set((legend?.rows || []).filter((r) => r.kind === 'hd' && !r.struck).map((r) => kisoKey('hd', r.code)));
  const numbers = new Map();
  const sorted = [...marks].sort((a, b) => a.page - b.page || b.cy - a.cy || a.cx - b.cx);
  for (const m of sorted) {
    // 人通口は開口そのもの（立上りの切れている所）を塗る。補強のある開口は補強の色にし、「開口補強」の字は塗らない
    if (m.hole) {
      const hole = colorHex(colors[m.kaiko]) || colorHex(colors[m.key]);
      if (hole) out.push({ kind: 'area', page: m.page, hex: hole, points: m.hole });
      continue;
    }
    if (m.on) continue;
    const hex = colorHex(colors[m.key]);
    const rx = (m.box.x1 - m.box.x0) / 2 + pad, ry = (m.box.y1 - m.box.y0) / 2 + pad;
    if (hex) out.push({ kind: 'mark', page: m.page, hex, cx: m.cx, cy: m.cy, rx: Math.max(rx, 4), ry: Math.max(ry, 4) });
    if (m.kind === 'hd') {
      // 凡例で斜線の金物が図面にある（または凡例にない）ときは赤い輪
      if (struckHd.has(m.key) && !usedHd.has(m.key)) out.push({ kind: 'warn', page: m.page, hex: '#E0001B', cx: m.cx, cy: m.cy, rx: rx + 3, ry: ry + 3 });
      if (hex) {
        const n = (numbers.get(m.key) || 0) + 1;
        numbers.set(m.key, n);
        out.push({ kind: 'label', page: m.page, hex: '#C8102E', x: m.box.x1 + 1.5, y: m.box.y1 + 0.5, text: String(n), size: 6 });
      }
    }
  }
  // 題名「基礎伏図」のそばに、塗ったホールダウンの合計（手書きの「HD: 12」と同じ）
  for (const t of totals || []) {
    const n = marks.filter((m) => m.kind === 'hd' && m.page === t.page && colorHex(colors[m.key])).length;
    if (n) out.push({ kind: 'label', page: t.page, hex: '#C8102E', x: t.x, y: t.y, text: `HD: ${n}`, size: t.size });
  }
  // 凡例の行に、図面で見つけた数
  for (const [key, r] of rowsByKey) {
    const n = marks.filter((m) => m.key === key).length;
    out.push({ kind: 'label', page: legend.page, hex: '#C8102E', x: legend.box.x1 - 6 - 5 * String(n).length - 6, y: r.y1 - 9, text: `\u00d7${n}`, size: 7 });
  }
  // 基礎リスト：使う断面の見出しと鉄筋の本数に、梁符号と同じ色。人通口の補強の詳細に、開口と同じ色
  const rebarHex = colorHex(colors[kisoKey('rebar', '')]), hasDok = marks.some((m) => m.kind === 'dok'), types = new Set(marks.filter((m) => m.kind === 'kaiko').map((m) => m.code));
  for (const list of lists || []) {
    const hexOf = (p, code) => (p.kind === 'dok' ? hasDok && colorHex(colors[kisoKey('dok', 'F')]) : colorHex(colors[kisoKey(p.kind, code)]));
    const fill = (box, hex, dx = 3, dy = 1.5) => out.push({ kind: 'cell', page: list.page, hex, x0: box.x0 - dx, x1: box.x1 + dx, y0: box.y0 - dy, y1: box.y1 + dy });
    for (const p of list.panels) {
      if (p.unused) continue;
      for (const k of p.parts) { const hex = !k.struck && hexOf(p, k.code); if (hex) fill(k.box, hex); }
    }
    for (const r of list.rebars) {
      if (r.panel.unused) continue;
      const hex = hexOf(r.panel, r.code);
      if (hex) fill(r.box, hex, 1.5, 1);
      if (rebarHex) out.push({ kind: 'ring', page: list.page, hex: rebarHex, cx: r.cx, cy: r.cy, rx: (r.box.x1 - r.box.x0) / 2 + 3, ry: (r.box.y1 - r.box.y0) / 2 + 3 });
    }
    for (const k of list.kaiko) {
      if (k.unused) continue;
      // a は一般の開口（だいだい）。b・c は図面にその補強があるときだけ
      const hex = k.code === 'a' ? marks.some((m) => m.kind === 'w') && colorHex(colors[kisoKey('w', 'W')]) : types.has(k.code) && colorHex(colors[kisoKey('kaiko', k.code)]);
      if (!hex) continue;
      fill(k.box, hex);
      for (const b of k.bars) fill(b, hex, 1.5, 1);
    }
  }
  return out;
}
