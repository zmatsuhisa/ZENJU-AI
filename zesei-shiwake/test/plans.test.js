import test from 'node:test';
import assert from 'node:assert/strict';
import { pinNumbers, circled, plansWithPins, fitView, zoomAt, clampView, toPlan } from '../public/js/plans.js';

const P = (id, extra = {}) => ({ id, marks: [{ id: 'cross' }], decided: true, excluded: false, pin: null, ...extra });

test('場所を付けた写真に、取り込んだ順で番号を振る（入れない・まだは数えない）', () => {
  const photos = [
    P(1, { pin: { plan: 'a', x: 0.1, y: 0.1 } }), P(2), P(3, { pin: { plan: 'a', x: 0.5, y: 0.5 }, excluded: true }),
    P(4, { pin: { plan: 'b', x: 0.2, y: 0.3 } }), P(5, { pin: { plan: 'a', x: 0.9, y: 0.9 }, decided: false }),
  ];
  assert.deepEqual([...pinNumbers(photos)], [[1, 1], [4, 2]]);
});

test('丸数字', () => {
  assert.equal(circled(1), '①'); assert.equal(circled(20), '⑳');
  assert.equal(circled(21), '㉑'); assert.equal(circled(35), '㉟');
  assert.equal(circled(36), '㊱'); assert.equal(circled(50), '㊿');
  assert.equal(circled(51), '(51)');
});

test('図面ごとの印は、渡した写真の分だけ。印のない図面は外す', () => {
  const plans = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const photos = [P(1, { pin: { plan: 'a', x: 0.1, y: 0.2 } }), P(2, { pin: { plan: 'b', x: 0.3, y: 0.4 } }), P(3, { pin: { plan: 'a', x: 0.5, y: 0.6 } })];
  const nums = pinNumbers(photos);
  const all = plansWithPins(plans, photos, nums);
  assert.deepEqual(all.map((x) => [x.plan.id, x.pins.map((p) => p.no)]), [['a', [1, 3]], ['b', [2]]]);
  // 業者さんごとのPDF：写真2だけ → 図面 b だけ。番号は全体と同じ
  const one = plansWithPins(plans, [photos[1]], nums);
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
