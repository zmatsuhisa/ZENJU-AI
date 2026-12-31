// 基礎図面（基礎伏図・基礎リスト）の着色のテスト（架空のデータ。お客様の図面は使わない）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toGlyph } from '../public/js/core.js';
import { mergeWords, splitLabels, findKisoLegend, findKisoMarks, findKisoList, kisoRows, buildKisoPaint, kisoKey, fgColor, hdColor, hdWord, defaultSlab, linkOpenings, totalPlace } from '../public/js/kiso.js';

// 横書きの字（1行分）
const H = (str, x, y, size = 6) => toGlyph({ str, transform: [size, 0, 0, size, x, y], width: size * [...str].length * 0.6 });
// 横書きの字。幅を実物に近くしたもの（漢字・かなは字の大きさと同じ幅、英数字はその 0.55 倍）
const HW = (str, x, y, size) => toGlyph({ str, transform: [size, 0, 0, size, x, y], width: size * [...str].reduce((n, ch) => n + (/[ -~]/.test(ch) ? 0.55 : 1), 0) });
// 縦書きの字（1字ずつ、下から上へ）
const V = (str, x, y, size = 4.8) => [...str].map((ch, i) => toGlyph({ str: ch, transform: [0, size, -size, 0, x, y + i * size], width: size }));
const hex = (id) => ({ yellow: '#ff0', brown: '#c85', blue: '#47f', red: '#f00', orange: '#f90', pink: '#f9c', sky: '#3cf', green: '#4c5', lime: '#bf3', purple: '#b7f' }[id] || null);

test('1字ずつの縦書き（開口補強b・W600）を単語にまとめる', () => {
  const words = mergeWords([...V('開口補強b', 100, 200), ...V('W600', 80, 200), H('W600', 300, 300)]);
  const s = words.map((w) => w.s).sort();
  assert.deepEqual(s, ['W600', 'W600', '開口補強b']);
  const v = words.find((w) => w.s === '開口補強b');
  assert.ok(v.vertical && v.box.y1 - v.box.y0 > v.box.x1 - v.box.x0);
});

// 架空の凡例：符号・仕様の表（横線で行を分ける）。20kN の行に斜線、下に「●備考」の表
function legendPage() {
  const X0 = 900, X1 = 1100;
  const g = [H('●凡例', X0, 800, 8), H('符号', X0 + 30, 780, 8), H('仕様', X0 + 120, 780, 8)];
  const segs = [];
  const ys = [790, 770, 750, 730, 710, 690, 650, 630, 610];
  for (const y of ys) segs.push([X0, y, X1, y]);
  const rows = [['', 'アンカーボルトM12'], ['15kN', 'ホールダウン15kN用'], ['20kN', 'ホールダウン20kN用'], ['Hi-28', '高耐力ホールダウンHi'], ['W600', '人通口']];
  rows.forEach(([sym, spec], i) => {
    const cy = (ys[i + 1] + ys[i + 2]) / 2 - 2;
    if (sym) g.push(H(sym, X0 + 32, cy, 6));
    g.push(H(spec, X0 + 110, cy, 8));
  });
  segs.push([X0 + 5, 711, X1 - 5, 729]); // 20kN の行の斜線（ys[3]〜ys[4] の間）
  g.push(H('●備考', X0, 640, 8));
  // 図面の斜めのハッチ線（表の外。斜線と間違えないこと）
  segs.push([100, 700, 300, 760]);
  return { g, segs };
}

test('凡例の表：ホールダウン・人通口の行と、斜線（使わない）を読む。●備考で終わる', () => {
  const { g, segs } = legendPage();
  const lg = findKisoLegend(g, segs, 0);
  assert.ok(lg);
  const kinds = lg.rows.map((r) => `${r.kind}:${r.code}:${r.struck ? 'x' : 'o'}`);
  assert.deepEqual(kinds, ['other::o', 'hd:15kN:o', 'hd:20kN:x', 'hd:Hi28:o', 'w:W:o']);
});

test('図面の記号：ホールダウン・人通口・開口補強・梁符号・スラブ（S200 以外）・独立基礎を拾い、凡例の中は拾わない', () => {
  const { g, segs } = legendPage();
  const plan = [H('15kN', 200, 500, 4.7), H('15kN', 260, 400, 4.7), H('20kN', 300, 300, 4.7), H('W600', 220, 450, 5.4), ...V('W600', 150, 300),
    ...V('開口補強b', 180, 320), H('FG1', 400, 600, 5.4), H('FG5', 420, 500, 5.4), H('FG3', 430, 520, 5.4), H('S200', 500, 400, 5.4), H('S150', 520, 380, 5.4),
    H('独立柱所のみGL+280', 600, 300, 7), H('※特記なき基礎はFG3、スラブはS200とする。', 300, 80, 6.5)];
  const words = mergeWords([...g, ...plan]);
  assert.equal(defaultSlab(words), 'S200');
  const lg = findKisoLegend(g, segs, 0);
  const marks = findKisoMarks(words, lg);
  const count = (key) => marks.filter((m) => m.key === key).length;
  assert.equal(count(kisoKey('hd', '15kN')), 2);
  assert.equal(count(kisoKey('hd', '20kN')), 1);
  assert.equal(count(kisoKey('w', 'W')), 2);
  assert.equal(count(kisoKey('kaiko', 'b')), 1);
  assert.equal(count(kisoKey('fg', 'FG1')), 1);
  assert.equal(count(kisoKey('slab', 'S150')), 1);
  assert.equal(count(kisoKey('slab', 'S200')), 0); // ふつうのスラブは塗らない
  assert.equal(count(kisoKey('dok', 'F')), 1);
  assert.ok(marks.every((m) => m.cx < 900)); // 凡例の中の 15kN・W600 は拾わない

  const rows = kisoRows({ legend: lg, marks });
  const r15 = rows.find((r) => r.key === kisoKey('hd', '15kN'));
  assert.equal(r15.n, 2); assert.equal(r15.def, 'green');
  assert.equal(rows.find((r) => r.key === kisoKey('hd', '20kN')).struck, true);
  assert.equal(rows.find((r) => r.key === kisoKey('fg', 'FG3')).def, 'yellow');

  const colors = Object.fromEntries(rows.map((r) => [r.key, r.struck ? 'none' : r.def]));
  const paint = buildKisoPaint({ legend: lg, marks }, colors, hex);
  // ホールダウンに番号 1・2、凡例の行に ×2（15kN）・×0（Hi-28：凡例では使うのに図面にない）・×2（人通口）
  const labels = paint.filter((p) => p.kind === 'label').map((p) => p.text).sort();
  assert.deepEqual(labels, ['1', '2', '×0', '×2', '×2']);
  // 斜線の 20kN が図面にある → 赤い輪
  assert.equal(paint.filter((p) => p.kind === 'warn').length, 1);
});

test('梁符号・ホールダウンのはじめの色（FG1 桃・FG2 水色・FG3 黄・FG4 黄緑、15kN 緑・20kN 黄・Hi 桃）', () => {
  assert.equal(fgColor('FG1'), 'pink');
  assert.equal(fgColor('FG1A'), 'pink');
  assert.equal(fgColor('FG2B'), 'sky');
  assert.equal(fgColor('FG3'), 'yellow');
  assert.equal(fgColor('FG4A'), 'lime');
  assert.equal(hdColor('15kN'), 'green');
  assert.equal(hdColor('20kN'), 'yellow');
  assert.equal(hdColor('Hi28'), 'pink');
});

// 表のます目（横線・縦線）
const grid = (xs, ys, w = 0.48) => [...ys.map((y) => [xs[0], y, xs[xs.length - 1], y, w]), ...xs.map((x) => [x, ys[0], x, ys[ys.length - 1], w])];

test('基礎リスト：ます目の斜線（1本でも2本でも）の断面は使わない。並べた見出しは、線で消していない名前だけを塗る', () => {
  // 3つのます目が2段。上：FG1・FG1B（FG1B は横線で消してある）／FG2（斜線2本）／FG4（斜線1本）、下：S200／FG5(立上部)／独立基礎詳細図
  const g = [H('基礎部材リスト', 50, 820, 8), H('FG1・FG1B', 130, 782, 11), H('FG2', 390, 782, 11), H('FG4', 650, 782, 11),
    H('S200', 140, 532, 11), H('FG5(立上部)', 380, 532, 11), H('独立基礎詳細図', 620, 532, 11),
    H('上端筋 2-D13', 120, 700, 8), H('1-D10', 125, 680, 8), H('D13@200', 200, 660, 8), H('下端筋 2-D13', 400, 640, 8), H('2-D16', 660, 640, 8), H('D13', 400, 400, 8), H('3-D16', 660, 400, 8)];
  const segs = [...grid([50, 310, 570, 830], [300, 550, 800]), [310, 550, 570, 770, 0.24], [570, 550, 310, 770, 0.24], [570, 550, 830, 770, 0.24]];
  const words = mergeWords(g), t = words.find((w) => w.s === 'FG1・FG1B');
  segs.push([t.box.x0 + (t.box.x1 - t.box.x0) * 0.52, t.cy, t.box.x1 + 2, t.cy, 0.48]); // 「FG1B」の上の横線
  const list = findKisoList(words, segs, 0);
  assert.ok(list);
  assert.deepEqual(list.panels.map((p) => `${p.parts.map((k) => (k.struck ? `~${k.code}~` : k.code)).join('・')}${p.unused ? '×' : ''}`).sort(), ['F', 'FG1・~FG1B~', 'FG2×', 'FG4×', 'FG5', 'S200'].sort());
  // 鉄筋は同じます目の見出しのもの。細い 1-D10 や、間隔で書く D13@200 は拾わない
  assert.deepEqual(list.rebars.map((r) => `${r.s.replace(/\s/g, '')}→${r.code}`).sort(), ['2-D16→FG4', '3-D16→F', 'D13→FG5', '上端筋2-D13→FG1', '下端筋2-D13→FG2'].sort());

  const rows = kisoRows({ lists: [list] }), by = (c) => rows.find((r) => r.key === kisoKey('fg', c));
  assert.equal(by('FG2').struck, true);
  assert.equal(by('FG1B').struck, true);
  assert.equal(by('FG1').def, 'pink');
  const colors = Object.fromEntries(rows.map((r) => [r.key, r.struck ? 'none' : r.def]));
  const cells = buildKisoPaint({ marks: [], lists: [list] }, colors, hex).filter((p) => p.kind === 'cell');
  // FG1 の見出しと鉄筋＝桃、FG5 の見出しと鉄筋＝青。×の断面・図面にない独立基礎・ふつうのスラブ S200 は塗らない
  assert.deepEqual(cells.map((p) => p.hex).sort(), ['#47f', '#47f', '#f9c', '#f9c']);
  const head = cells.find((p) => p.hex === '#f9c' && p.y1 - p.y0 > 10);
  assert.ok(head.x1 < t.box.x0 + (t.box.x1 - t.box.x0) * 0.5, '消してある FG1B には色が付かない');
});

test('基礎リスト：人通口の補強の詳細（開口補強 a・b・c）は、×のものと図面にない種類を塗らない', () => {
  const g = [HW('基礎リスト', 50, 820, 8), HW('FG1', 100, 782, 11), HW('※開口補強', 600, 520, 8), HW('a(', 646, 520, 8), HW('一般部', 656, 520, 8), HW(')', 681, 520, 8), HW('補強筋 1-D13', 640, 440, 6),
    HW('※開口補強', 600, 380, 8), HW('b(特記ある部分)', 646, 380, 8), HW('補強筋', 640, 300, 6), HW('2-D16', 662, 300, 6), HW('※開口補強', 600, 240, 8), HW('c(特記ある部分)', 646, 240, 8), HW('補強筋 3-D16', 640, 180, 6)];
  const segs = [[600, 120, 800, 232], [800, 120, 600, 232]]; // c の図に×
  const list = findKisoList(mergeWords(g), segs, 2);
  assert.deepEqual(list.kaiko.map((k) => `${k.code}${k.unused ? '×' : ''}${k.bars.length}`), ['a1', 'b1', 'c×0']);
  assert.ok(list.kaiko[0].box.x1 > 684, '「a(」「一般部」「)」と分かれていても、かっこの終わりまで');
  const mark = (kind, code) => ({ key: kisoKey(kind, code), kind, code, s: '', page: 0, box: { x0: 0, x1: 10, y0: 0, y1: 5 }, cx: 5, cy: 2 });
  const colors = { [kisoKey('w', 'W')]: 'orange', [kisoKey('kaiko', 'b')]: 'purple', [kisoKey('kaiko', 'c')]: 'purple' };
  const cells = (marks) => buildKisoPaint({ marks, lists: [list] }, colors, hex).filter((p) => p.kind === 'cell' && p.page === 2).map((p) => p.hex).sort();
  assert.deepEqual(cells([mark('w', 'W'), mark('kaiko', 'b'), mark('kaiko', 'c')]), ['#b7f', '#b7f', '#f90', '#f90']);
  assert.deepEqual(cells([mark('w', 'W')]), ['#f90', '#f90']); // 図面に b がなければ b は塗らない
});

test('基礎リストの鉄筋：1つのます目に断面がいくつもあるときは、説明まで含めた見出しの真ん中に近い断面のもの', () => {
  const g = [HW('基礎部材リスト', 40, 820, 8), HW('外周部立上がり断面詳細図', 60, 780, 11), HW('FG6A', 200, 780, 11), HW('外周部立上がり断面詳細図', 400, 780, 11), HW('FG8', 540, 780, 11), HW('2-D13', 370, 600, 7), HW('2-D16', 180, 600, 7)];
  const list = findKisoList(mergeWords(g), grid([30, 1100], [90, 800]), 1);
  assert.deepEqual(list.rebars.map((r) => `${r.s}→${r.code}`).sort(), ['2-D13→FG8', '2-D16→FG6A']);
});

test('ホールダウンの字：注記が続いていても読む。寸法や高さは読まない', () => {
  assert.equal(hdWord('15kN'), '15kN');
  assert.equal(hdWord('１５ｋＮ'), '15kN');
  assert.equal(hdWord('15kN偏芯'), '15kN');
  assert.equal(hdWord('Hi-28'), 'Hi-28');
  assert.equal(hdWord('20kN/m2'), null);
  assert.equal(hdWord('910'), null);
});

test('1つのまとまりで入っている「W600 235」は、記号と寸法に分ける。となりに書いてある数字はつながない', () => {
  const list = splitLabels([toGlyph({ str: 'W600 235', transform: [6, 0, 0, 6, 100, 200], width: 8 * 3.6 })]);
  assert.deepEqual(list.map((g) => g.s), ['W600', '235']);
  assert.ok(list[1].cx > list[0].cx + 10);
  assert.deepEqual(splitLabels([H('外周部 詳細', 0, 0)]).length, 1);
  assert.deepEqual(mergeWords([H('455', 100, 200), H('105', 100 + 6 * 3 * 0.6 + 1, 200)]).map((w) => w.s).sort(), ['105', '455']);
});

test('人通口は開口そのものを塗る。「開口補強」の字は、いちばん近い開口の補強とみなす', () => {
  const words = mergeWords([H('W600', 100, 210, 5), H('W600', 300, 210, 5), H('開口補強b', 100, 180, 5), H('開口補強c', 600, 500, 5)]);
  const marks = findKisoMarks(words, null), w = marks.filter((m) => m.kind === 'w');
  // 立上り y=200 に、幅 600mm（1pt = 25mm → 24pt）の開口が2つ
  const openings = w.map((m) => ({ word: words.find((k) => k.cx === m.cx && k.cy === m.cy), mm: 600, dir: 'H', line: [m.cx - 12, 200, m.cx + 12, 200] }));
  linkOpenings(marks, openings, 6, 25);
  assert.equal(w[0].kaiko, kisoKey('kaiko', 'b'));
  assert.equal(w[1].kaiko, undefined);
  assert.equal(w[0].hole.length, 4);
  assert.deepEqual([Math.min(...w[0].hole.map((p) => p[1])), Math.max(...w[0].hole.map((p) => p[1]))], [197, 203]);
  const paint = buildKisoPaint({ marks }, { [kisoKey('w', 'W')]: 'orange', [kisoKey('kaiko', 'b')]: 'purple', [kisoKey('kaiko', 'c')]: 'purple' }, hex);
  assert.deepEqual(paint.filter((p) => p.kind === 'area').map((p) => p.hex).sort(), ['#b7f', '#f90']);
  assert.equal(paint.filter((p) => p.kind === 'mark').length, 1); // 近くに開口のない「開口補強c」の字だけは、そのまま塗る
});

test('ホールダウンの合計は、図面の中の題名「基礎伏図」（表題欄でないほう）のそばの、字と重ならない所に書く', () => {
  const words = mergeWords([H('基礎伏図', 700, 40, 11), H('基 礎 伏 図', 500, 120, 11), H('縮尺 1/70', 560, 118, 8)]);
  const at = totalPlace(words, [[480, 114, 600, 114]]);
  assert.ok(at.y > 80, '表題欄ではなく図面の題名のそば');
  const box = { x0: at.x, x1: at.x + at.size * 3, y0: at.y, y1: at.y + at.size * 0.75 };
  assert.ok(words.every((w) => w.box.x1 < box.x0 || w.box.x0 > box.x1 || w.box.y1 < box.y0 || w.box.y0 > box.y1));
  assert.equal(totalPlace(mergeWords([H('2階柱伏図', 500, 120, 11)]), []), null);
});
