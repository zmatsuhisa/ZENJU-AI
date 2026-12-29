// 平面図の読み取りと、家具・外まわりの置き方（架空の平屋の図面だけを使う）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decorate } from '../public/js/furnish.js';
import { inRings } from '../public/js/shape.js';
import { run } from '../public/js/worker.js';
import { samplePlan, sheets } from './helper.js';

const { scale, D } = samplePlan(), room = (ja) => D.rooms.find((r) => r.label && r.label.ja === ja);
const deco = (o = {}) => decorate(D, { lang: 'ja', furniture: true, trees: true, cars: true, road: 'auto', ...o });

test('縮尺と、建物の大きさ・壁の厚みを読む', () => {
  assert.equal(scale, 50); assert.ok(Math.abs(D.box.x1 - D.box.x0 - (13 * 910 + 165)) < 25); assert.ok(Math.abs(D.box.y1 - D.box.y0 - (8 * 910 + 165)) < 25); assert.ok(D.wallT > 150 && D.wallT < 190);
});

test('部屋と名前・広さ・床を読む', () => {
  // [名前, 種類, 床, 設計上の内のり㎡]
  const M = 0.91 * 0.91;
  for (const [ja, kind, floor, area] of [['LDK', 'ldk', 'wood', 32.7], ['主寝室', 'bed', 'wood', 10.6], ['子供室', 'kids', 'wood', 6.9], ['浴室', 'bath', 'bath', 2.9], ['洗面脱衣', 'sanitary', 'vinyl', 2.9], ['トイレ', 'wc', 'vinyl', 1.4], ['玄関', 'entrance', 'tile', 2.2], ['ホール', 'hall', 'wood', 8.9], ['WIC', 'wic', 'wood', 2.1], ['ポーチ', 'porch', 'tile', 1.5], ['ウッドデッキ', 'deck', 'deck', 8.3], ['収納', 'closet', 'plain', 1.0], ['パントリー', 'pantry', 'wood', 1.1]]) {
    const r = room(ja); assert.ok(r, ja + ' がある'); assert.deepEqual([r.kind, r.floor], [kind, floor], ja); assert.ok(Math.abs(r.area - area) < Math.max(0.15, area * 0.03), `${ja} ${r.area}㎡`);
  }
  assert.equal(room('主寝室').label.jo, 8.6); assert.ok(D.rooms.filter((r) => r.label).length === 13);
  const inside = D.rooms.filter((r) => !['deck', 'porch'].includes(r.kind)).reduce((s, r) => s + r.area, 0); assert.ok(inside > 13 * 8 * M * 0.8 && inside < 13 * 8 * M);
});

test('窓・開き戸・引き戸・折れ戸を見分ける', () => {
  const n = (t, ext) => D.openings.filter((o) => o.t === t && (ext === undefined || o.ext === ext)).length;
  assert.equal(n('window', true), 11); assert.equal(n('door', true), 1); assert.equal(n('door', false), 3); assert.equal(n('slide'), 5); assert.equal(n('fold'), 1); assert.equal(D.doors.length, 5);
  const e = D.doors.find((d) => d.ext); assert.ok(e.oy > e.hy && Math.abs(e.r - 955) < 20, '玄関ドアは外（下）へ開く');
});

test('水まわりの器具と、台所の台を見つける', () => {
  assert.deepEqual(D.fixtures.map((f) => f.t).sort(), ['basin', 'fridge', 'sink', 'stove', 'toilet', 'tub', 'washer']);
  const at = { toilet: 'トイレ', tub: '浴室', basin: '洗面脱衣', washer: '洗面脱衣', stove: null };
  for (const [t, ja] of Object.entries(at)) if (ja) { const b = D.fixtures.find((f) => f.t === t).box; assert.ok(inRings(room(ja).rings, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2), `${t} は ${ja} の中`); }
  assert.equal(D.counters.length, 1);
});

const corners = (o) => { const a = (o.r || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [o.x + u * o.w / 2 * c - v * o.d / 2 * s, o.y + u * o.w / 2 * s + v * o.d / 2 * c]); };
const boxOf = (o) => { const P = corners(o); return { x0: Math.min(...P.map((p) => p[0])), x1: Math.max(...P.map((p) => p[0])), y0: Math.min(...P.map((p) => p[1])), y1: Math.max(...P.map((p) => p[1])) }; };

test('家具は部屋の中に収まり、壁・設備・ほかの家具と重ならない', () => {
  const F = deco().objs.filter((o) => /^\d/.test(o.id) && !['deck', 'terrace'].includes(D.rooms.find((r) => r.id === +o.id.split(':')[0]).kind)); assert.ok(F.length >= 12);
  for (const o of F) { const r = D.rooms.find((q) => q.id === +o.id.split(':')[0]), b = boxOf(o); assert.ok(b.x0 > r.box.x0 - 30 && b.x1 < r.box.x1 + 30 && b.y0 > r.box.y0 - 30 && b.y1 < r.box.y1 + 30, `${o.id} が部屋からはみ出さない`); }
  const solid = F.filter((o) => !['rug', 'low', 'chair'].includes(o.t)); const hit = (a, b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 20 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 20;
  for (let i = 0; i < solid.length; i++) { for (let j = i + 1; j < solid.length; j++) assert.ok(!hit(boxOf(solid[i]), boxOf(solid[j])), `${solid[i].id} と ${solid[j].id}`); for (const f of D.fixtures) assert.ok(!hit(boxOf(solid[i]), f.box), `${solid[i].id} と ${f.t}`); }
  const beds = F.filter((o) => o.t === 'bed').map((o) => +o.id.split(':')[0]); assert.deepEqual(beds.sort(), [room('主寝室').id, room('子供室').id].sort());
});

test('道路は玄関の側に出て、車・木は建物に重ならない', () => {
  const d = deco(), cars = d.objs.filter((o) => o.t === 'car'), trees = d.objs.filter((o) => o.t === 'tree' && o.id.startsWith('out')); assert.equal(d.site.side, 'b'); assert.equal(cars.length, 2); assert.ok(trees.length >= 8);
  const deck = room('ウッドデッキ').box; for (const o of [...cars, ...trees]) { const b = boxOf(o); for (const h of [D.box, deck]) assert.ok(b.x1 < h.x0 + 60 || b.x0 > h.x1 - 60 || b.y1 < h.y0 + 60 || b.y0 > h.y1 - 60, `${o.id} が建物の外`); }
  for (const s of ['t', 'l', 'r']) assert.equal(deco({ road: s }).site.side, s);
});

test('切り替えても、残ったものの名前と置き場所は変わらない（手直しが別のものに付かない）', () => {
  const a = deco().objs, b = deco({ trees: false }).objs, c = deco({ cars: false }).objs, f = (L) => L.filter((o) => /^\d/.test(o.id)).map((o) => [o.id, o.x, o.y, o.r]);
  assert.deepEqual(f(a), f(b)); assert.deepEqual(f(a), f(c)); assert.ok(!b.some((o) => o.t === 'tree') && !c.some((o) => o.t === 'car')); assert.equal(new Set(a.map((o) => o.id)).size, a.length);
  assert.ok(!deco({ furniture: false }).objs.some((o) => /^\d/.test(o.id)));
});

test('建物から離れた目隠し壁も壁として読む（字の入った枠・遠くの枠は壁にしない）', () => {
  const s = sheets[0], mm = 50 * 25.4 / 72, B = D.box, wall = (y, x0 = 2000, x1 = 6000) => ({ p: [x0, y, x1, y, x1, y + 170, x0, y + 170, x0, y].map((v, i) => (v + (i % 2 ? B.y1 : B.x0)) / mm), lw: 0.72, c: [0, 0, 0], closed: true, i: 90000 + y });
  const box = (sh) => run({ kind: 'plan', sh, scale: 0 }).D, one = box({ ...s, lines: [...s.lines, wall(1500)] }); assert.ok(Math.abs(one.box.y1 - B.y1 - 1670) < 25); assert.equal(one.rooms.filter((r) => r.label).length, 13, '部屋は変わらない');
  const y = (B.y1 + 1500 + 160) / mm, t = { s: '練習用平面図', x: (B.x0 + 3000) / mm, y, w: 60, h: 8, a: 0 }; assert.equal(box({ ...s, lines: [...s.lines, wall(1500)], texts: [...s.texts, t] }).box.y1, B.y1); assert.equal(box({ ...s, lines: [...s.lines, wall(3400)] }).box.y1, B.y1);
});

test('平面図でない紙・部屋名のない紙は、読めないと返す', () => {
  const empty = { w: 1190, h: 842, lines: [], fills: [], texts: [], images: 0 }; assert.equal(run({ kind: 'plan', sh: empty, scale: 0 }).ok, false);
  assert.equal(run({ kind: 'plan', sh: { ...sheets[0], texts: [] }, scale: 50 }).ok, false); assert.equal(run({ kind: 'elev', sh: sheets[0], scale: 0 }).ok, false);
});
