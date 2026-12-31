// 金物着色の中心になる処理（画面・pdf.js・pdf-lib に依存しない。テストしやすいように純粋な関数だけ）
//
// 座標はすべて PDF の座標（左下が原点・単位はポイント）。
// 文字は pdf.js の getTextContent() が返す { str, transform, width } をそのまま受け取る。
import { segIndex, circleAround, findColumns, isCrossedOut } from './shapes.js';

/** 色の候補。蛍光ペンに近い、重ねて黒い線が読める色 */
export const PALETTE = [
  { id: 'yellow', name: '黄', hex: '#FFE100' },
  { id: 'sky', name: '水色', hex: '#3CC8F4' },
  { id: 'green', name: '緑', hex: '#46CF5C' },
  { id: 'orange', name: 'だいだい', hex: '#FF9822' },
  { id: 'purple', name: '紫', hex: '#B67CF0' },
  { id: 'red', name: '赤', hex: '#F4475B' },
  { id: 'pink', name: '桃', hex: '#FF86CF' },
  { id: 'blue', name: '青', hex: '#4D7BFF' },
  { id: 'deepsky', name: '濃い水色', hex: '#0A8FD8' },
  { id: 'lime', name: '黄緑', hex: '#B9E62A' },
  { id: 'brown', name: '茶', hex: '#C08A52' },
  { id: 'gray', name: '灰', hex: '#A0A0A0' },
];
export const NONE = 'none';
export const colorHex = (id) => PALETTE.find((p) => p.id === id)?.hex || null;

// 記号として扱う字：ひらがな・カタカナ・英数字の1〜2字（「-」は「金物なし」なので除く）
const SYMBOL_RE = /^[ぁ-ゖァ-ヺA-Za-z0-9]{1,2}$/;
const KANA_RE = /^[ぁ-ゖ]$/;
const NUM_RE = /^-?\d+(\.\d+)?$/;
const TITLE_RE = /金物(リスト|一覧|表)|接合部凡例/;
/** 字の書き方をそろえる：前後の空白・全角半角・記号を囲む括弧（「(ろ)」）を取る */
const symbolOf = (s) => String(s).normalize('NFKC').trim().replace(/^[(（]\s*(.{1,2}?)\s*[)）]$/, '$1');

/**
 * pdf.js の文字1つ（1行分のこともある）を、扱いやすい形にする。
 * cx, cy は字の中心。size は字の高さ。
 */
export function toGlyph(item, page = 0) {
  const [a, b, c, d, e, f] = item.transform;
  const sx = Math.hypot(a, b) || 1;
  const size = Math.hypot(c, d);
  const wEm = (item.width || 0) / sx; // 字の幅（字の大きさを1としたとき）
  // 字の中心：横は幅の半分、縦は下の線から字の高さの 0.38（和文の書体はおよそ -0.12〜0.88）
  const u = wEm / 2, v = 0.38;
  return {
    s: String(item.str).trim(), page, size,
    x: e, y: f, w: item.width || 0, m: item.transform,
    cx: e + a * u + c * v, cy: f + b * u + d * v,
  };
}

const median = (xs) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((p, q) => p - q);
  return s[Math.floor(s.length / 2)];
};

/**
 * 金物リスト（柱脚柱頭金物リスト・接合部凡例）を探して読む。
 * @param glyphs 1ページ分の toGlyph の結果
 * @param segs そのページの線分 [[x0,y0,x1,y1], ...]（斜線＝使わない金物の見分けに使う。なくてもよい）
 * @returns { title, page, rows: [{ s, name, notes, kn, no, struck, cx, cy, cells }], box: {x0,y0,x1,y1}, rowH, unit } または null
 *   cells は同じ記号の行の位置（同じ記号が2行以上に分かれて書いてある表がある）
 */
export function findLegend(glyphs, segs = []) {
  const titles = glyphs.filter((g) => TITLE_RE.test(g.s));
  for (const title of titles.sort((p, q) => score(q) - score(p))) {
    const legend = readLegendUnder(title, glyphs, segs);
    if (legend) return legend;
  }
  return null;
  function score(g) { return (/柱脚柱頭|柱頭柱脚/.test(g.s) ? 2 : 0) + (/リスト|接合部凡例/.test(g.s) ? 1 : 0) - (/^[*＊※]/.test(g.s) ? 2 : 0); }
}

const isDash = (s) => /^[-－ー―‐]$/.test(s);

/** 「記号」の見出しの下にある、記号の列の字（上から順） */
function symbolColumn(head, glyphs, limitY) {
  const under = glyphs.filter((g) => g.cy < head.y - 2 && g.cy > limitY && (SYMBOL_RE.test(symbolOf(g.s)) || isDash(g.s)));
  const strict = under.filter((g) => g.cx >= head.x - 6 && g.cx <= head.x + head.w + 6);
  if (strict.length >= 2) return strict.sort((p, q) => q.cy - p.cy);
  // 見出しの幅の中に列がなければ、少し広げて、かなの記号がいちばん多い列を使う（「(ろ)｜N」のように2列に分かれた表）
  const mid = head.x + head.w / 2;
  let best = [];
  for (const g of under) {
    if (Math.abs(g.cx - mid) > head.w / 2 + 18) continue;
    const col = under.filter((o) => Math.abs(o.cx - g.cx) < 3);
    const kana = (l) => l.filter((o) => KANA_RE.test(symbolOf(o.s))).length;
    if (kana(col) >= 2 && kana(col) > kana(best)) best = col;
  }
  return best.sort((p, q) => q.cy - p.cy);
}

function readLegendUnder(title, glyphs, segs) {
  // 見出しのすぐ下にある「記号」の列
  const heads = glyphs.filter((g) => g.s === '記号' && g.y < title.y && title.y - g.y < 120 && Math.abs(g.x - title.x) < 260);
  if (!heads.length) return null;
  const head = heads.sort((p, q) => (title.y - p.y) - (title.y - q.y))[0];
  // 表の下の終わり：見出しより下にある「●」「※」で始まる字のうち、いちばん上のもの
  // 行の中の注記（名称の欄の「※床板上は…」など。記号の列より右から始まる）は表の終わりにしない
  const enders = glyphs.filter((g) => /^[●※]/.test(g.s) && g.y < head.y - 4 && Math.abs(g.x - title.x) < 260 && g.x < head.x);
  const limitY = enders.length ? Math.max(...enders.map((g) => g.y)) : -Infinity;
  const syms = symbolColumn(head, glyphs, limitY);
  if (syms.length < 2) return null;
  // 行の間隔。間があきすぎたところで表が終わったとみなす
  const gaps = syms.slice(1).map((g, i) => syms[i].cy - g.cy);
  const rowH = median(gaps);
  const rowsG = [syms[0]];
  for (let i = 1; i < syms.length; i++) {
    if (syms[i - 1].cy - syms[i].cy > rowH * 2.5) break;
    rowsG.push(syms[i]);
  }
  const rows = [];
  let x1 = head.x + head.w, x0 = Math.min(head.x, title.x);
  // 表の左右の端：左は見出し（●柱脚柱頭金物リスト）の左端、右は見出し行の字（番号・記号・名称・引張・せん断）の右端。
  // これより外の字は、同じ高さにあっても図面の字なので表に入れない
  const headRow = glyphs.filter((o) => o.cy < title.cy - 2 && o.cy > head.cy - rowH * 0.5 && o.x >= title.x - 12 && o.x < title.x + 400);
  const tableL = Math.min(title.x, head.x) - 12;
  const tableR = Math.max(head.x + head.w, ...headRow.map((o) => o.x + o.w)) + 12;
  // 引張（または N値）の列の見出し。この真下の数字を読む
  const pullHead = headRow.find((o) => /^引張/.test(o.s)) || headRow.find((o) => /^N(値)?$/.test(symbolOf(o.s)) && o.x > head.x + head.w);
  const unit = pullHead && !/^引張/.test(pullHead.s) ? 'N値' : 'kN';
  for (const g of rowsG) {
    const same = glyphs.filter((o) => o !== g && Math.abs(o.cy - g.cy) < rowH * 0.42 && o.cy > limitY && o.x >= tableL && o.x + o.w <= tableR);
    // 表の中の字だけ：記号から左右へ、間が大きくあく（＝表の外の図面に出る）までの字
    const reach = Math.max(rowH * 4, 70);
    const right = chain(same.filter((o) => o.x > g.x + g.w - 1).sort((p, q) => p.x - q.x), g.x + g.w, reach, 1);
    const left = chain(same.filter((o) => o.x + o.w < g.x + 1).sort((p, q) => q.x - p.x), g.x, reach, -1);
    for (const o of [...right, ...left]) { x1 = Math.max(x1, o.x + o.w); x0 = Math.min(x0, o.x); }
    if (isDash(g.s)) continue; // 金物を使わない行（短ほぞ差し など）
    // 引張の列の数字は、名称の欄の注記と同じ高さに並ぶことがあるので、字をつなぐ前に列の位置で分けておく
    const inPull = (o) => pullHead && (o.x > pullHead.x - 4 || (NUM_RE.test(o.s) && Math.abs(o.cx - pullHead.cx) < Math.max(pullHead.w / 2, 13)));
    // 1行ずつ字をつないで読む（1つの言葉がいくつもの字に分かれている図面がある）
    const cells = textLines(right.filter((o) => !inPull(o)));
    const nums = (pullHead ? textLines(right.filter(inPull)) : cells).filter((c) => NUM_RE.test(c.s));
    const kn = pullHead ? nums.find((c) => Math.abs(c.cx - pullHead.cx) < Math.max(pullHead.w / 2, 13)) : nums[0];
    const inName = (c) => !NUM_RE.test(c.s) && !isDash(c.s) && !(c.s.length <= 2 && /^[A-Za-z]+$/.test(c.s));
    const words = cells.filter(inName);
    // 名称の欄の注記（※床板上は… ※1階柱脚は…）は名前と分けておく
    const main = [...new Set(words.filter((c) => !/^※/.test(c.s)).map((c) => c.s))];
    const notes = [...new Set(words.filter((c) => /^※/.test(c.s)).map((c) => c.s))];
    const name = (main.length ? main : notes).join(' ').trim();
    const nameX = words.length ? Math.min(...words.map((c) => c.x)) : null;
    rows.push({ s: symbolOf(g.s), name, notes, kn: kn ? Number(kn.s) : null, cx: g.cx, cy: g.cy, no: left.find((o) => NUM_RE.test(o.s))?.s || '', nameX });
  }
  if (!rows.length) return null;
  const last = rowsG[rowsG.length - 1];
  const box = { x0: x0 - 4, x1: x1 + 4, y0: last.cy - rowH * 0.6, y1: title.y + title.size + 2 };
  // 表の枠線があれば、左右の端と行の上下を枠に合わせる（色の帯が枠からはみ出したり、足りなかったりしないように）
  const frame = tableFrame(segs, box, rowH);
  if (frame) { box.x0 = Math.min(box.x0, frame.x0); box.x1 = Math.max(box.x1, frame.x1); }
  for (const r of rows) {
    const up = frame?.ys.filter((y) => y > r.cy && y - r.cy < rowH).pop(), down = frame?.ys.find((y) => y < r.cy && r.cy - y < rowH);
    r.band = { x0: frame ? frame.x0 : box.x0 + 1, x1: frame ? frame.x1 : box.x1 - 1, y0: down ?? r.cy - rowH / 2, y1: up ?? r.cy + rowH / 2 };
  }
  // 斜線（行の左下から右上へ引いた線）がある行は「使わない金物」
  for (const r of rows) {
    r.struck = segs.some(([sx0, sy0, sx1, sy1]) => {
      const dx = Math.abs(sx1 - sx0), dy = Math.abs(sy1 - sy0);
      if (dx < (box.x1 - box.x0) * 0.3 || dy < rowH * 0.3 || dy > rowH * 1.6) return false;
      if (Math.min(sx0, sx1) < box.x0 - 8 || Math.max(sx0, sx1) > box.x1 + 8) return false;
      return Math.min(sy0, sy1) < r.cy && Math.max(sy0, sy1) > r.cy;
    });
  }
  // 同じ記号が2行以上あれば1つにまとめる（どの行にも色をつけるので、行の位置は全部とっておく）
  const uniq = [];
  for (const r of rows) {
    const cell = { cx: r.cx, cy: r.cy, struck: r.struck, nameX: r.nameX, band: r.band };
    const o = uniq.find((q) => q.s === r.s);
    if (!o) { uniq.push({ ...r, cells: [cell] }); continue; }
    o.cells.push(cell);
    o.struck = o.struck && r.struck;
    o.kn ??= r.kn;
    if (!o.name) o.name = r.name;
  }
  return { title: title.s, page: title.page, rows: uniq, box, rowH, unit };
}

/**
 * 表の枠線：表の幅いっぱいに引いた横線から、左右の端と、行の境目の高さを読む。
 * @returns { x0, x1, ys（上から順）} または null（枠線がない・途切れている表）
 */
export function tableFrame(segs, box, rowH) {
  const rows = new Map(); // 高さ → 線の左右のはし
  for (const s of segs) {
    if (Math.abs(s[1] - s[3]) > 0.3 || s[1] < box.y0 - rowH || s[1] > box.y1) continue;
    const a = Math.min(s[0], s[2]), b = Math.max(s[0], s[2]);
    if (b < box.x0 - 20 || a > box.x1 + 60 || b - a < 4) continue;
    const y = Math.round(s[1] * 2) / 2;
    (rows.get(y) || rows.set(y, []).get(y)).push([a, b]);
  }
  const full = [];
  for (const [y, l] of rows) {
    // 列ごとに分けて引いた線は、つないで1本とみる
    const joined = [];
    for (const [a, b] of l.sort((p, q) => p[0] - q[0])) {
      const t = joined[joined.length - 1];
      if (t && a - t[1] < 2) t[1] = Math.max(t[1], b); else joined.push([a, b]);
    }
    const best = joined.sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]))[0];
    if (best[0] <= box.x0 + 14 && best[1] >= box.x1 - 14) full.push({ y, x0: best[0], x1: best[1] });
  }
  if (full.length < 3) return null;
  return { x0: median(full.map((f) => f.x0)), x1: median(full.map((f) => f.x1)), ys: full.map((f) => f.y).sort((p, q) => q - p) };
}

/** 同じ高さに並ぶ字を、間が広くあくところで区切ってつなぐ（上の行から。{ s, x, w, cx, cy }） */
function textLines(glyphs) {
  const lines = [];
  for (const g of [...glyphs].sort((p, q) => q.cy - p.cy)) {
    const l = lines.find((k) => Math.abs(k.cy - g.cy) < g.size * 0.4);
    if (l) l.items.push(g); else lines.push({ cy: g.cy, items: [g] });
  }
  const out = [];
  for (const l of lines) {
    let cur = null;
    for (const g of l.items.sort((p, q) => p.x - q.x)) {
      const gap = cur ? g.x - (cur.x + cur.w) : 0;
      if (cur && gap < g.size * 1.2 && !/^※/.test(g.s)) {
        cur.s += (gap > g.size * 0.25 ? ' ' : '') + g.s;
        cur.w = Math.max(cur.w, g.x + g.w - cur.x);
      } else { if (cur) out.push(cur); cur = { s: g.s, x: g.x, w: g.w, cy: g.cy }; }
    }
    if (cur) out.push(cur);
  }
  for (const c of out) c.cx = c.x + c.w / 2;
  return out;
}

/**
 * ページごとの金物リストを1つにまとめる（色の設定は記号ごとに1つ）。
 * 1階と2階の柱伏図のそれぞれにリストがあり、使わない行（斜線）はページで違う。どのページでも斜線の行だけを「使わない」とする。
 * ページごとのリストは tables に残し、斜線の見分けと表の色つけにはそのページのリストを使う。
 */
export function mergeLegends(tables) {
  if (!tables.length) return null;
  if (tables.length === 1) return { ...tables[0], tables };
  const rows = [];
  for (const t of tables) for (const r of t.rows) {
    const o = rows.find((q) => q.s === r.s);
    if (!o) { rows.push({ ...r }); continue; }
    if (o.struck && !r.struck) { o.name = r.name || o.name; o.notes = r.notes; o.kn = r.kn ?? o.kn; }
    o.struck = o.struck && r.struck;
  }
  return { ...tables[0], rows, tables };
}

/** そのページの金物リスト（なければ、いちばん近い前のページのリスト） */
export const legendOn = (legend, page) => {
  const tables = legend.tables || [legend];
  return tables.find((t) => t.page === page) || [...tables].reverse().find((t) => t.page < page) || tables[0];
};

/** 並べた字を、間が reach より大きくあくところまでつないで返す（dir=1 右へ / -1 左へ） */
function chain(sorted, from, reach, dir) {
  const out = [];
  let edge = from;
  for (const o of sorted) {
    const gap = dir > 0 ? o.x - edge : edge - (o.x + o.w);
    if (gap > reach) break;
    out.push(o);
    edge = dir > 0 ? Math.max(edge, o.x + o.w) : Math.min(edge, o.x);
  }
  return out;
}

const inBox = (g, b) => g.cx >= b.x0 && g.cx <= b.x1 && g.cy >= b.y0 && g.cy <= b.y1;
const roundSize = (s) => Math.round(s * 10) / 10;

/**
 * 図面全体から、リストと同じ記号を探す。
 *  - 「いちばん多く使われている字の大きさ」のものだけを金物の記号とみなす（表の中の字・注記の字を除く）
 *  - 丸で囲んだ字は通り芯の名前（い・ろ・は…）なので除く。丸が読めないページは、いろは順に一列に並ぶ字を除く
 *  - 言葉の一部の字（「ボルト向き」の「き」など）は除く
 *  - 二重線で消した字は数えない（横に書き直した字だけを数える）
 *  - それぞれの記号が、どの柱の柱頭（上）・柱脚（下）かを決める（role: 'head' | 'foot'、col: 柱）
 * @param pages [{ glyphs }]（ページ順。探さないページは glyphs を空にして渡す）
 * @param legend findLegend・mergeLegends の結果
 * @param segs ページごとの線分（なくてもよい。丸・取り消し線・柱の見分けに使う）
 * @returns { marks, size, otherSize: 大きさが違うので塗らなかった字の数, gridLabels, unknown: リストにない記号, cancelled: 二重線で消した記号 }
 */
export function findMarks(pages, legend, { tolerance = 0.12, exclude = {}, segs = [] } = {}) {
  const tables = legend.tables || [legend];
  const symbols = new Set(tables.flatMap((t) => t.rows.map((r) => r.s)));
  const inTable = (g, i) => tables.some((t) => t.page === i && inBox(g, t.box)) || (exclude[i] || []).some((z) => inBox(g, z));
  // 記号と、リストにないかな1字（書き間違い・リストの載せ忘れの確認用）
  const cands = [];
  pages.forEach((p, i) => {
    for (const o of p.glyphs) {
      const s = symbolOf(o.s);
      if ((symbols.has(s) || KANA_RE.test(s)) && !inTable(o, i)) cands.push({ ...o, s, page: i, known: symbols.has(s), src: o });
    }
  });
  const known = cands.filter((g) => g.known);
  if (!known.length) return { marks: [], size: 0, otherSize: 0, gridLabels: 0, unknown: [], cancelled: [] };
  const hist = new Map();
  for (const g of known) hist.set(roundSize(g.size), (hist.get(roundSize(g.size)) || 0) + 1);
  const size = [...hist.entries()].sort((p, q) => q[1] - p[1] || p[0] - q[0])[0][0];
  const okSize = (g) => Math.abs(g.size - size) <= size * tolerance;
  const marks = [], unknown = [], cancelled = [];
  let gridLabels = 0;
  pages.forEach((p, i) => {
    let rest = cands.filter((g) => g.page === i && okSize(g));
    if (!rest.length) return;
    const lines = segs[i] || [];
    const near = segIndex(lines.filter((s) => Math.hypot(s[2] - s[0], s[3] - s[1]) < size * 3.3));
    const before = rest.length;
    // 丸の中の字は、かなの記号のほか「はa」のように字が続くものもある。丸が1つもないページは並び方で見分ける
    const free = rest.filter((g) => !circleAround(g, near));
    if (before - free.length >= 5) rest = free;
    else { const row = gridRow(rest); rest = rest.filter((g) => !row.has(g)); }
    gridLabels += before - rest.length;
    const words = new Set(rest.filter((g) => inWord(g, p.glyphs, symbols)));
    rest = rest.filter((g) => !words.has(g));
    const gone = new Set(lines.length ? rest.filter((g) => isCrossedOut(g, near)) : []);
    for (const g of rest) {
      delete g.src;
      if (gone.has(g)) cancelled.push(g); else if (g.known) marks.push(g); else unknown.push(g);
    }
    assignColumns([...rest].filter((g) => !gone.has(g)), findColumns(lines), i);
  });
  return { marks, size, otherSize: known.filter((g) => !okSize(g)).length, gridLabels, unknown, cancelled };
}

const IROHA = 'いろはにほへとちりぬるをわかよたれそつねならむうゐのおくやまけふこえてあさきゆめみしゑひもせす';

/**
 * 通り芯の名前の列（丸が読めないときの見分け方）：同じ高さに 6 字以上、ほとんど別の字が「いろは」の順
 * （または逆の順）に並んでいるもの。柱の横の記号は同じ字がくり返し、順番もそろわない。
 */
function gridRow(glyphs) {
  const out = new Set();
  const rows = [];
  for (const g of glyphs) {
    if (!KANA_RE.test(g.s)) continue;
    const r = rows.find((k) => Math.abs(k[0].cy - g.cy) < 1.5);
    if (r) r.push(g); else rows.push([g]);
  }
  for (const r of rows) {
    if (r.length < 6 || new Set(r.map((g) => g.s)).size < r.length * 0.8) continue;
    const at = r.sort((p, q) => p.cx - q.cx).map((g) => IROHA.indexOf(g.s));
    let up = 0, down = 0;
    for (let i = 1; i < at.length; i++) { if (at[i] > at[i - 1]) up++; if (at[i] < at[i - 1]) down++; }
    if (Math.max(up, down) >= (at.length - 1) * 0.8) for (const g of r) out.add(g);
  }
  return out;
}

/** 字の並ぶ向きに、記号ではない字（漢字・カタカナなど）がくっついていて、言葉の一部になっている字か */
function inWord(g, glyphs, symbols) {
  const [a, b] = g.m || [1, 0], l = Math.hypot(a, b) || 1, ux = a / l, uy = b / l;
  return glyphs.some((o) => {
    if (o === g.src || Math.abs(o.size - g.size) > g.size * 0.1) return false;
    const dx = o.cx - g.cx, dy = o.cy - g.cy;
    if (Math.abs(dx) > 60 || Math.abs(dy) > 60) return false;
    const along = Math.abs(dx * ux + dy * uy), across = Math.abs(dy * ux - dx * uy);
    if (across > g.size * 0.15 || along - (g.w + o.w) / 2 > g.size * 0.7 || along < g.size * 0.3) return false;
    return !symbols.has(symbolOf(o.s)) && /[\u3041-\u30fc\u4e00-\u9fff\uff66-\uff9d]/.test(o.s);
  });
}

/**
 * 金物の記号が、どの柱の柱頭・柱脚かを決める（記号に col・role を書き込む）。
 *  - 真ん中に横線のある枠の図面：枠の上の段が柱頭、下の段が柱脚
 *  - 小さな四角の図面：柱の横の、上側に柱頭・下側に柱脚を書く（横に字 1.5 つ分、上下に字 1 つ分ずらす決まった位置）
 * 1本の柱の柱頭・柱脚はそれぞれ1つ。柱が近くに並ぶ所では1つの字がどちらの柱の記号とも読めるので、
 * 柱頭と柱脚がそろう組を先に決め、残り（通し柱は 1階なら柱脚だけ・2階なら柱頭だけ）を決まった位置に近い順に決める。
 */
export function assignColumns(marks, columns, page = 0) {
  const pairs = [];
  for (const g of marks) for (let k = 0; k < columns.length; k++) {
    const c = columns[k];
    if (c.split) {
      if (g.cx < c.x0 - 1 || g.cx > c.x1 + 1 || g.cy < c.y0 - 1 || g.cy > c.y1 + 1) continue;
      const up = g.cy > c.mid;
      pairs.push({ g, k, role: up ? 'head' : 'foot', d: Math.hypot(g.cx - c.cx, g.cy - (up ? (c.mid + c.y1) / 2 : (c.mid + c.y0) / 2)) / g.size });
    } else {
      const dx = Math.abs(g.cx - c.cx) / g.size, dy = (g.cy - c.cy) / g.size;
      if (dx > 2.4 || Math.abs(dy) > 2.2) continue;
      for (const role of ['head', 'foot']) {
        const d = Math.min(Math.abs(dx - 1.55), Math.abs(dx - 1.25) + 0.1, dx + 0.5) + Math.abs((role === 'head' ? dy : -dy) - 1.05);
        if (d < 1.9) pairs.push({ g, k, role, d });
      }
    }
  }
  const done = new Set(), used = new Set();
  const set = (q) => {
    done.add(q.g); used.add(q.k + q.role);
    q.g.col = `${page}:${q.k}`; q.g.role = q.role;
    const c = columns[q.k];
    // 枠の図面は、枠の上の段・下の段をそのまま塗る
    if (c.split) q.g.cell = { x0: c.x0, x1: c.x1, y0: q.role === 'head' ? c.mid : c.y0, y1: q.role === 'head' ? c.y1 : c.mid };
  };
  const byCol = new Map();
  for (const q of pairs) (byCol.get(q.k) || byCol.set(q.k, []).get(q.k)).push(q);
  const both = [];
  for (const l of byCol.values()) for (const h of l) for (const f of l) {
    if (h.role === 'head' && f.role === 'foot' && h.g !== f.g && h.g.cy > f.g.cy) both.push({ h, f, d: h.d + f.d });
  }
  for (const { h, f } of both.sort((p, r) => p.d - r.d)) {
    if (done.has(h.g) || done.has(f.g) || used.has(h.k + 'head') || used.has(h.k + 'foot')) continue;
    set(h); set(f);
  }
  for (const q of pairs.sort((p, r) => p.d - r.d)) if (!done.has(q.g) && !used.has(q.k + q.role)) set(q);
}

/** 記号ごとの数 */
export function countBySymbol(marks) {
  const m = new Map();
  for (const g of marks) m.set(g.s, (m.get(g.s) || 0) + 1);
  return m;
}

const plain = (t) => String(t || '').normalize('NFKC').replace(/\s+/g, '');
const isHd28 = (r) => /(Hi|HD)-?28/i.test(plain(r.name));
const isOmega = (r) => /オメガ/.test(plain(r.name));

/**
 * 現場で決めている色（名前で決める）。当てはまらないものは null（上の行から順に色を配る）。
 *   金物：フックコーナー・コンパクトコーナー＝青、シナコーナー＝だいだい、オメガ15kN＝緑、オメガ20kN＝黄、
 *         ホールダウン Hi-28＝桃、Hi-43＝紫
 *         ほかの名前の金物を使う図面も、同じ強さなら同じ色にする（L字型・V字型＝青、羽子板ボルト・10kN 引き寄せ＝だいだい、
 *         15kN 引き寄せ＝緑、20kN＝黄、25kN＝桃、30kN より上＝紫）。短ほぞ・かすがいだけの所は塗らない
 *   壁：構造用面材（EXハイパー）＝水色、室内の耐力面材（ハイパーハード）＝濃い水色、片筋かい＝紫、たすき掛＝黄緑
 */
export function ruleColor(text = '', kn = null) {
  const t = plain(text);
  if (/フック|コンパクト|[LV]字型?金物/i.test(t)) return 'blue';
  if (/シナ|羽子板/.test(t)) return 'orange';
  if (/オメガ.*15/.test(t)) return 'green';
  if (/オメガ.*20/.test(t)) return 'yellow';
  if (/(Hi|HD)-?28/i.test(t)) return 'pink';
  if (/(Hi|HD)-?43/i.test(t)) return 'purple';
  if (/短ほぞ|かすがい/.test(t)) return NONE; // 金物を使わない所
  const pull = t.match(/(\d+)kN用?(引き?寄せ|ホールダウン)/i);
  if (pull) return pullColor(Number(pull[1]));
  if (/ホールダウン|引き?寄せ/.test(t) && kn >= 7) return pullColor(kn);
  if (/ハイパーハード/.test(t)) return 'deepsky';
  if (/構造用面材|EXハイパー/.test(t)) return 'sky';
  if (/片筋かい/.test(t)) return 'purple';
  if (/たすき/.test(t)) return 'lime';
  return null;
}

/** 引き寄せ金物・ホールダウンの強さ（kN）→ 色（リストの と＝15kN・ち＝20kN・り＝25kN・ぬ＝30kN と同じ色。50kN 以上は赤） */
export const pullColor = (kn) => (kn < 15 ? 'orange' : kn < 20 ? 'green' : kn < 25 ? 'yellow' : kn < 30 ? 'pink' : kn < 50 ? 'purple' : 'red');

/** 同じ色にまとめる名前（半角・全角や空白の違いは同じとみなす）。名前のない行は記号ごと */
export const colorGroup = (r) => (r.name ? 'n:' + r.name.normalize('NFKC').replace(/\s+/g, '') : 'k:' + (r.key ?? r.s));

/**
 * はじめの色分け。保存してある色（記号→色）を優先し、ないものは上の行から順に色を配る。
 * 同じ名前の行は同じ色。斜線の行（使わない金物）は「塗らない」。
 */
export function defaultColors(rows, saved = {}, order = PALETTE.map((p) => p.id), taken = []) {
  const out = {};
  const keyOf = (r) => r.key ?? r.s;
  const byGroup = new Map(); // 同じ名前の金物（フックコーナー・シナコーナーなど）は同じ色
  const used = new Set([...taken, ...rows.map((r) => saved[keyOf(r)]).filter(Boolean), ...rows.map((r) => ruleColor(r.name ?? r.label, r.kn)).filter(Boolean)]);
  let k = 0;
  const next = () => {
    for (let n = 0; n < order.length; n++) {
      const id = order[(k + n) % order.length];
      if (!used.has(id)) { k = (k + n + 1) % order.length; used.add(id); return id; }
    }
    return order[k++ % order.length];
  };
  for (const r of rows) {
    const key = keyOf(r), grp = colorGroup(r);
    if (saved[key] && (saved[key] === NONE || colorHex(saved[key]))) out[key] = saved[key];
    else if (r.struck) out[key] = NONE;
    else out[key] = ruleColor(r.name ?? r.label, r.kn) ?? byGroup.get(grp) ?? next();
    if (!r.struck && out[key] !== NONE && !byGroup.has(grp)) byGroup.set(grp, out[key]);
  }
  return out;
}

/** 壁の記号のはじめの色の順番（金物とできるだけ違う色から使う） */
export const WALL_ORDER = ['brown', 'pink', 'lime', 'blue', 'sky', 'orange', 'green', 'purple', 'yellow', 'red', 'gray'];

/**
 * 塗るものの一覧（PDF の座標）。画面の下書き表示と PDF への書き込みの両方がこれを使う。
 * kind: 'mark'（図面の記号を囲む丸）/ 'cell'（柱の枠の上の段・下の段）/ 'legend'（リストの記号）/ 'band'（リストの行の帯）
 *       'patch'（リストのオメガの行の左に小さくつける、足元の色）/ 'warn'（斜線の金物が図面にある＝赤い輪）
 * @param legend findLegend・mergeLegends の結果（ページごとのリストが tables にあれば、そのページのリストに合わせて塗る）
 * @param firstFloor 1階の柱伏図のページ番号の配列
 */
export function buildPaint(legend, marks, colors, { firstFloor = [] } = {}) {
  const out = [];
  const feet = omegaFeet(legend, marks, firstFloor);
  // 1階のオメガの足元は Hi-28（ホールダウン）を入れるので、Hi-28 の色（なければ桃）
  const hdRow = legend.rows.find(isHd28);
  const footHex = colorHex(hdRow && colors[hdRow.s] !== NONE ? colors[hdRow.s] : 'pink') || colorHex('pink');
  const paintedFeet = new Set([...feet].filter((g) => colors[g.s] !== NONE).map((g) => g.s));
  for (const t of legend.tables || [legend]) for (const r of t.rows) {
    const hex = colorHex(colors[r.s]);
    if (!hex) continue;
    // 斜線の行は塗らない（どのページでも斜線の金物に、あえて色を選んだときだけ塗る）
    const never = legend.rows.find((q) => q.s === r.s)?.struck;
    for (const c of r.cells || [r]) {
      if (c.struck && !never) continue;
      const b = c.band || { x0: t.box.x0 + 1, x1: t.box.x1 - 1, y0: c.cy - t.rowH / 2, y1: c.cy + t.rowH / 2 };
      const band = { kind: 'band', page: t.page, hex, x0: b.x0 + 0.8, x1: b.x1 - 0.8, y0: b.y0 + 0.8, y1: b.y1 - 0.8 };
      out.push({ kind: 'legend', page: t.page, hex, cx: c.cx, cy: c.cy, r: Math.min(t.rowH, b.y1 - b.y0) * 0.44 });
      // 1階のリストのオメガの行には、足元の色も小さくつける（帯の色と重ねて濁らないように、そこだけ帯をあける）
      if (isOmega(r) && c.nameX != null && firstFloor.includes(t.page) && paintedFeet.has(r.s)) {
        const x0 = Math.max(c.cx + t.rowH * 0.5, c.nameX - 11), x1 = x0 + 9;
        out.push({ ...band, x1: x0 }, { ...band, x0: x1 }, { ...band, kind: 'patch', hex: footHex, x0, x1 });
      } else out.push(band);
    }
  }
  const cells = [], groups = [];
  for (const g of marks) {
    const none = colors[g.s] === NONE;
    const hex = feet.has(g) && !none ? footHex : colorHex(colors[g.s]);
    // 斜線の見分けは、その記号があるページのリストで行う（1階と2階で使わない金物が違う）
    if (legendOn(legend, g.page).rows.find((r) => r.s === g.s)?.struck) out.push({ kind: 'warn', page: g.page, hex: '#E0001B', cx: g.cx, cy: g.cy, r: g.size * MARK_SCALE + 1.6 });
    if (!hex) continue;
    if (g.cell) { cells.push({ kind: 'cell', page: g.page, hex, ...g.cell }); continue; }
    // 記号の丸（ひとまわり大きく）。1本の柱の柱頭・柱脚が同じ色のときは、重なって色が濃くならないように1つの丸にまとめる
    const near = groups.find((k) => k.page === g.page && k.hex === hex && k.items.length < 2
      && (g.col != null && k.items[0].col != null ? k.items[0].col === g.col : Math.hypot(k.items[0].cx - g.cx, k.items[0].cy - g.cy) < g.size * MARK_SCALE * 2));
    if (near) near.items.push(g); else groups.push({ page: g.page, hex, items: [g] });
  }
  out.push(...trimCells(cells));
  // となりの記号の丸と重なるところは、間の真ん中までにする
  for (const k of groups) {
    const xs = k.items.map((g) => g.cx), ys = k.items.map((g) => g.cy), size = k.items[0].size;
    Object.assign(k, { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), size, px: size * MARK_SCALE, py: size * MARK_SCALE });
  }
  for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
    const a = groups[i], b = groups[j];
    if (a.page !== b.page) continue;
    const gx = Math.max(a.x0 - b.x1, b.x0 - a.x1), gy = Math.max(a.y0 - b.y1, b.y0 - a.y1), R = (a.size + b.size) * MARK_SCALE;
    if (gx >= R || gy >= R) continue;
    for (const k of [a, b]) {
      if (gy >= gx) k.py = Math.min(k.py, Math.max(gy / 2, k.size * 0.75)); else k.px = Math.min(k.px, Math.max(gx / 2, k.size * 0.75));
    }
  }
  for (const k of groups) out.push({ kind: 'mark', page: k.page, hex: k.hex, cx: (k.x0 + k.x1) / 2, cy: (k.y0 + k.y1) / 2, rx: k.px + (k.x1 - k.x0) / 2, ry: k.py + (k.y1 - k.y0) / 2 });
  return out;
}

/** 近くの柱どうしで枠が重なっているところは、色が濃くならないように、重なりの真ん中で分ける */
function trimCells(cells) {
  const out = cells.map((c) => ({ ...c }));
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
    const a = out[i], b = out[j];
    if (a.page !== b.page) continue;
    const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    if (ox <= 0.05 || oy <= 0.05) continue;
    const [lo, hi, from, to] = ox < oy ? [a.x0 < b.x0 ? a : b, a.x0 < b.x0 ? b : a, 'x0', 'x1'] : [a.y0 < b.y0 ? a : b, a.y0 < b.y0 ? b : a, 'y0', 'y1'];
    const mid = (lo[to] + hi[from]) / 2;
    lo[to] = mid; hi[from] = mid;
  }
  return out;
}

/**
 * 1階の柱伏図で、オメガコーナー（15kN・20kN）の足元（柱脚）の記号を返す。
 * 柱脚の見分け（role）は findMarks で決めたもの。柱が読めなかったページは、上下に並ぶ2つの記号の下側を足元とみなす。
 * @param firstFloor 1階の伏図のページ番号の配列
 */
export function omegaFeet(legend, marks, firstFloor = []) {
  const omega = new Set(legend.rows.filter(isOmega).map((r) => r.s));
  const pages = new Set(firstFloor);
  const out = new Set();
  for (const g of marks) {
    if (!omega.has(g.s) || !pages.has(g.page)) continue;
    if (g.role) { if (g.role === 'foot') out.add(g); continue; }
    // 同じ柱の上側の記号（真上、字の高さの 3 倍以内）があれば、g は足元
    const above = marks.some((o) => o !== g && o.page === g.page && Math.abs(o.cx - g.cx) < g.size * 1.2 && o.cy > g.cy && o.cy - g.cy < g.size * 3);
    if (above) out.add(g);
  }
  return out;
}

/** 記号の丸の大きさ（字の大きさの何倍か） */
export const MARK_SCALE = 1.4;

/** 塗りの強さ（画面と PDF で同じ見え方にする） */
export const ALPHA = { band: 0.3, outer: 0.55, outline: 0.55, legend: 0.75, patch: 0.9, mark: 0.7, cell: 0.7, area: 0.7, warn: 1, ring: 1, dim: 1, label: 1 };

/** 塗る順番（後のものほど上。画面と PDF で同じ順にする） */
export const ORDER = { band: 0, outer: 0, outline: 0, legend: 1, patch: 1, mark: 2, cell: 2, area: 2, ring: 3, warn: 3, dim: 4, label: 4 };

/** 四角で塗るもの */
export const RECTS = new Set(['band', 'outer', 'patch', 'cell']);

/**
 * ページを「正しい向き」で見たときの座標（左下が原点・y が上向き）への変換。
 * 図面を横向きに置いて /Rotate 90 で回して見せている PDF でも、字や線を正しい向きで読めるようにする。
 * pdf.js の PageViewport（scale 1）と同じ計算をして、上下を反転する。
 * @param rotate ページの回転（0・90・180・270） @param view [x0, y0, x1, y1]（ページの範囲）
 * @returns [a, b, c, d, e, f]（PDF の座標 → 正しい向きの座標）
 */
export function uprightMatrix(rotate = 0, view = [0, 0, 0, 0]) {
  const r = ((rotate % 360) + 360) % 360;
  const [x0, y0, x1, y1] = view;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const [A, B, C, D] = r === 90 ? [0, 1, 1, 0] : r === 180 ? [-1, 0, 0, 1] : r === 270 ? [0, -1, -1, 0] : [1, 0, 0, -1];
  const side = r === 90 || r === 270;
  const W = side ? y1 - y0 : x1 - x0, H = side ? x1 - x0 : y1 - y0;
  const t = [A, B, C, D, W / 2 - A * cx - C * cy, H / 2 - B * cx - D * cy]; // 画面の向き（y が下向き）
  return [t[0], -t[1], t[2], -t[3], t[4], H - t[5]];
}

/** 変換の掛け算（m の後に n） */
export const mulMatrix = (n, m) => [n[0] * m[0] + n[2] * m[1], n[1] * m[0] + n[3] * m[1], n[0] * m[2] + n[2] * m[3], n[1] * m[2] + n[3] * m[3], n[0] * m[4] + n[2] * m[5] + n[4], n[1] * m[4] + n[3] * m[5] + n[5]];

/** 逆の変換 */
export function invMatrix([a, b, c, d, e, f]) {
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

export const applyMatrix = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/**
 * 同じ表（金物リスト・壁の表）がほかのページにも書いてあるとき、その範囲を返す（表の中の字を図面の記号として数えない）。
 * 見出しの字（表の title）を各ページで探し、見つけた表と同じ位置関係の箱にする。
 * @returns { ページ番号: [{ x0, x1, y0, y1 }] }
 */
export function tableCopies(pages, table) {
  const out = {};
  if (!table) return out;
  const own = (pages[table.page]?.glyphs || []).filter((g) => g.s === table.title)
    .sort((p, q) => Math.hypot(p.cx - table.box.x0, p.cy - table.box.y1) - Math.hypot(q.cx - table.box.x0, q.cy - table.box.y1))[0];
  if (!own) return out;
  pages.forEach((p, i) => {
    if (i === table.page) return;
    for (const g of p.glyphs) {
      if (g.s !== table.title) continue;
      const dx = g.x - own.x, dy = g.y - own.y;
      (out[i] ??= []).push({ x0: table.box.x0 + dx - 2, x1: table.box.x1 + dx + 2, y0: table.box.y0 + dy - 2, y1: table.box.y1 + dy + 2 });
    }
  });
  return out;
}
