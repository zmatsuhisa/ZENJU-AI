import test from 'node:test';
import assert from 'node:assert/strict';
import { markNumbers, noteText, circled, plansWithPins, fitView, zoomAt, clampView, toPlan, toDisp, fromDisp, rotFor } from '../public/js/plans.js';
import { DEFAULT_TRADES, resolveMark, cloneDefaults, normalizeSettings, notesOf, parseNotes } from '../public/js/trades.js';
const S = cloneDefaults();
const res = (m) => resolveMark(m, S);

const P = (id, extra = {}) => ({ id, marks: [{ id: 'cross' }], decided: true, excluded: false, pin: null, ...extra });

test('番付は業者さんごとに1から。2つ選んだ写真は業者さんごとに番号。入れない・まだは数えない', () => {
  const photos = [
    P(1), P(2, { marks: [{ id: 'denki' }] }), P(3, { marks: [{ id: 'cross' }, { id: 'clean' }] }),
    P(4, { excluded: true }), P(5, { decided: false }), P(6, { marks: [{ name: '外構屋さん', color: '#123456' }] }),
    P(7, { marks: [{ id: 'clean' }] }),
  ];
  const n = markNumbers(photos, S.trades, res);
  assert.deepEqual([...n], [[1, [1]], [2, [1]], [3, [2, 1]], [6, [1]], [7, [2]]]);
});

test('補足を1行に', () => {
  assert.equal(noteText({ tags: ['はがれ', '浮き'], text: ' ドア上 ' }), 'はがれ・浮き／ドア上');
  assert.equal(noteText({ tags: [], text: '' }), '');
  assert.equal(noteText(null), '');
});

test('補足の言葉：業者さんごと・設定で変えられる・前の設定にも入る', () => {
  assert.ok(notesOf(S.trades[0]).includes('はがれ'));
  assert.deepEqual(parseNotes('はがれ、浮き, すき間  はがれ'), ['はがれ', '浮き', 'すき間']);
  const old = normalizeSettings({ trades: [{ id: 'cross', name: 'クロス屋さん', color: '#3a62b0' }, { id: 'x1', name: '外構屋さん', color: '#123456' }] });
  assert.ok(old.trades[0].notes.includes('浮き'));
  assert.deepEqual(old.trades[1].notes, ['キズ', '汚れ', 'すき間', '調整', '交換']);
  assert.equal(old.notesAfter, true);
});

test('丸数字', () => {
  assert.equal(circled(1), '①'); assert.equal(circled(20), '⑳');
  assert.equal(circled(21), '㉑'); assert.equal(circled(35), '㉟');
  assert.equal(circled(36), '㊱'); assert.equal(circled(50), '㊿');
  assert.equal(circled(51), '(51)');
});

test('図面ごとの印は、渡した写真のうち場所のあるものだけ。印のない図面は外す', () => {
  const plans = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const photos = [P(1, { pin: { plan: 'a', x: 0.1, y: 0.2 } }), P(2, { pin: { plan: 'b', x: 0.3, y: 0.4 } }), P(3, { pin: { plan: 'a', x: 0.5, y: 0.6 } }), P(4)];
  const nums = markNumbers(photos, S.trades, res);
  const info = (p) => ({ no: nums.get(p.id)[0], colors: ['#3a62b0'] });
  const all = plansWithPins(plans, photos, info);
  assert.deepEqual(all.map((x) => [x.plan.id, x.pins.map((p) => p.no)]), [['a', [1, 3]], ['b', [2]]]);
  const one = plansWithPins(plans, [photos[1]], info);
  assert.deepEqual(one.map((x) => [x.plan.id, x.pins.map((p) => p.no)]), [['b', [2]]]);
});

test('図面の拡大と移動', () => {
  const v = fitView(400, 300, 800, 400); // 横長の図面
  assert.deepEqual(v, { k: 0.5, tx: 0, ty: 50 });
  // 窓のまん中で2倍にしても、まん中の点は動かない
  const z = zoomAt(v, 1, 200, 150);
  assert.deepEqual(toPlan(z, 200, 150, 800, 400), toPlan(v, 200, 150, 800, 400));
  // 外へ逃げない・倍率は全体〜8倍
  const c = clampView({ k: 1, tx: 500, ty: 500 }, 400, 300, 800, 400);
  assert.equal(c.tx, 0); assert.equal(c.ty, 0);
  assert.equal(clampView({ k: 100, tx: 0, ty: 0 }, 400, 300, 800, 400).k, 4);
  assert.equal(clampView({ k: 0.01, tx: 0, ty: 0 }, 400, 300, 800, 400).k, 0.5);
  // 図面の外は null
  assert.equal(toPlan(v, 200, 10, 800, 400), null);
  assert.deepEqual(toPlan(v, 400, 250, 800, 400), { x: 1, y: 1 });
});

test('図面を回して見せても、場所は元の図面の位置に戻る', () => {
  for (const rot of ['cw', 'ccw', '']) {
    for (const [x, y] of [[0.1, 0.2], [0.9, 0.3], [0.5, 0.5]]) {
      const d = toDisp(x, y, rot), o = fromDisp(d.x, d.y, rot);
      assert.ok(Math.abs(o.x - x) < 1e-9 && Math.abs(o.y - y) < 1e-9, rot);
    }
  }
  assert.deepEqual(toDisp(0, 0, 'cw'), { x: 1, y: 0 }); // 左上 → 右上
  assert.deepEqual(toDisp(1, 0, 'cw'), { x: 1, y: 1 }); // 右上 → 右下
  assert.equal(rotFor(3000, 2000, 'cw'), 'cw');
  assert.equal(rotFor(2000, 3000, 'cw'), ''); // 縦長の図面は回さない
  assert.equal(rotFor(3000, 2000, ''), '');
});
