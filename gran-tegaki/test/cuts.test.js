// 立面図の切り取り：枠の用意・切り取り・読み直し・描く処理（架空の平屋の図面だけを使う）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../public/js/worker.js';
import { firstCuts, rectOf, cutView, whole, settle, forHouse, grow, belongs, dirNear, frameOf, DIRS, LEAST } from '../public/js/cuts.js';
import { buildScene, DEFAULTS } from '../public/js/scene.js';
import { STYLES } from '../public/js/styles.js';
import { drawSheet } from '../public/js/sheet.js';
import { sampleElev, sheets, fakePaper } from './helper.js';

const sh = sheets[1], E = sampleElev(), mm = E.mm, views = E.views.map((V) => ({ V, mm })), S = views.findIndex(({ V }) => V.dir === '南'), V = views[S].V, count = V.faces.length;
const read = async (r) => { const q = run({ kind: 'elev', sh, scale: 0, frame: r }); return q.ok && q.views[0] ? { V: q.views[0], mm: q.mm } : null; }, cuts = () => firstCuts(views, sh, S), part = (r, a, b, c, d) => ({ x0: r.x0 + (r.x1 - r.x0) * a, x1: r.x0 + (r.x1 - r.x0) * b, y0: r.y0 + (r.y1 - r.y0) * c, y1: r.y0 + (r.y1 - r.y0) * d });
const mine = (r, more = {}) => { const vi = belongs(r, views); return { id: 'u1', vi, dir: vi >= 0 ? views[vi].V.dir : dirNear(sh, r), on: true, r, home: r, mine: true, own: null, fig: null, ...more }; };

test('はじめの枠は立面ごとに1つ。紙の中にあり、重ならず、建物がぜんぶ入る', () => {
  const L = cuts(); assert.deepEqual(L.map((c) => c.dir).sort(), [...DIRS].sort()); assert.deepEqual(L.filter((c) => c.on).map((c) => c.dir), ['南']);
  L.forEach((c, i) => { const r = rectOf(c); assert.ok(r.x0 >= 0 && r.y0 >= 0 && r.x1 <= sh.w && r.y1 <= sh.h && r.x1 - r.x0 > LEAST); assert.equal(cutView(views[i].V, mm, r), null, '切る所がない'); for (const d of L.slice(i + 1)) { const q = rectOf(d); assert.ok(r.x1 <= q.x0 || q.x1 <= r.x0 || r.y1 <= q.y0 || q.y1 <= r.y0); } });
});

test('枠を小さくすると、建物を途中で切った側だけが切れ目になり、枠の外の窓は描かない', () => {
  const r = frameOf(V, mm, sh), left = cutView(V, mm, part(r, 0, 0.5, 0, 1)), low = cutView(V, mm, part(r, 0.4, 1, 0.45, 1)), up = cutView(V, mm, part(r, 0, 1, 0, 0.6)); assert.deepEqual(left.cut, { l: false, r: true, t: false, b: false }); assert.deepEqual(low.cut, { l: true, r: false, t: true, b: false }); assert.deepEqual(up.cut, { l: false, r: false, t: false, b: true });
  assert.ok(left.V.wins.length < V.wins.length && left.V.wins.length > 0); assert.ok(Math.abs(left.V.box.x1 - left.box.x1) < 1 && Math.abs(left.V.box.x0 - V.box.x0) < 1); assert.ok(!whole(left) && whole(null)); assert.equal(cutView(V, mm, { x0: 2, x1: 30, y0: 2, y1: 30 }).empty, true); assert.equal(V.faces.length, count, 'もとの立面は書きかえない');
});

test('枠で指定して読んでも、自動で見つけたときと同じ立面になる', async () => {
  for (const { V: A } of views) { const q = await read({ ...frameOf(A, mm, sh), dir: A.dir }); assert.ok(q, A.dir); assert.equal(q.V.dir, A.dir); assert.equal(q.V.wins.length, A.wins.length, `${A.dir}の窓`); assert.ok(Math.abs(q.V.box.x1 - q.V.box.x0 - (A.box.x1 - A.box.x0)) < 40 && Math.abs(q.V.gl - q.V.box.y0 - (A.gl - A.box.y0)) < 40, `${A.dir}の大きさ`); }
});

test('自分で囲んだ枠：どの立面の一部かと方位が分かり、その範囲だけが描かれる', async () => {
  const r = frameOf(V, mm, sh), c = mine(part(r, 0.35, 0.8, 0.1, 1)); assert.equal(c.vi, S); assert.equal(await settle(c, views, sh, read), ''); assert.ok(c.fig.cut && c.fig.cut.cut.l && c.fig.cut.cut.r); assert.equal(c.fig.V.dir, '南');
  // 自動で見つけられなかった立面を囲んだとき（立面の一覧がからの図面）
  const alone = { ...mine(r), vi: -1, dir: dirNear(sh, r) }; assert.equal(alone.dir, '南'); assert.equal(await settle(alone, [], sh, read), ''); assert.ok(alone.own && alone.fig.V.wins.length === V.wins.length);
  const half = { ...mine(part(r, 0, 0.5, 0, 1)), vi: -1, dir: '南' }, g = grow(sh, rectOf(half)); assert.ok(g.x1 - g.x0 > (r.x1 - r.x0) * 0.9, '図ぜんたいまで広げて読む'); assert.equal(await settle(half, [], sh, read), ''); assert.ok(half.fig.cut && half.fig.cut.cut.r, '描くのは囲んだ半分だけ');
});

test('何もない所を囲んだときは、描けない理由が分かる。方位の直しは絵の題名に出る', async () => {
  const c = { ...mine({ x0: sh.w * 0.86, x1: sh.w * 0.97, y0: sh.h * 0.7, y1: sh.h * 0.85 }), vi: -1, dir: '' }; assert.ok(['read', 'empty'].includes(await settle(c, views, sh, read))); assert.equal(c.fig, null);
  const [d] = cuts(); d.dir = '北'; await settle(d, views, sh, read); assert.equal(d.fig.V.dir, '北'); assert.equal(views[0].V.dir === '北', false, 'もとの立面は書きかえない');
});

test('斜めの外観づくりには、立面のぜんぶを使う（一部だけ囲んだ枠は使わない）', async () => {
  const L = cuts(), r = frameOf(V, mm, sh); L[S].r = part(r, 0, 0.5, 0, 1); L.push(mine(part(r, 0.5, 1, 0, 1))); for (const c of L) await settle(c, views, sh, read); assert.ok(L.every((c) => c.fig)); assert.ok(L[S].fig.cut);
  const H = forHouse(L); assert.equal(H.length, 4); assert.ok(H.every((q) => q.V.faces.length && !q.cut)); assert.equal(H.find((q) => q.V.dir === '南').V.faces.length, V.faces.length);
});

test('切り取った立面を、5つの描き方で描ける。切れ目の側には物を置かず、題名は下に書く', async () => {
  const r = frameOf(V, mm, sh);
  for (const s of STYLES) for (const q of [part(r, 0, 0.5, 0, 1), part(r, 0.4, 1, 0.45, 1), part(r, 0.2, 0.7, 0, 0.6)]) {
    const c = cuts()[S]; c.r = q; await settle(c, views, sh, read); const L = buildScene([{ key: 'e', kind: 'elev', ...c.fig }], s, DEFAULTS, {}), [e] = L.items, k = c.fig.cut, { create, log, ctx } = fakePaper(); await drawSheet(ctx, L, s, 0.06, { create });
    assert.deepEqual(log.bad, [], s.name); assert.ok(log.n > 300); assert.ok(e.below === (k.cut.r || k.cut.t)); if (k.cut.r) assert.equal(e.box.x1, k.box.x1); if (k.cut.l) assert.equal(e.box.x0, k.box.x0); for (const o of e.objs) if (o.t !== 'joint' && o.x !== undefined) assert.ok(o.x > k.box.x0 - (k.cut.l ? 0 : 9e3) && o.x < k.box.x1 + (k.cut.r ? 0 : 9e3));
  }
});
