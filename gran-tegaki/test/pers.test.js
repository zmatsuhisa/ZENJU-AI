// 斜めの外観：家の立体の組み立て・見る角・置くもの・描く処理（架空の平屋の図面だけを使う）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../public/js/worker.js';
import { camera, EYES, persFaces } from '../public/js/persdraw.js';
import { buildScene, pick, faceOf, frameOf, standAt, newObj, DEFAULTS } from '../public/js/scene.js';
import { STYLES, styleOf } from '../public/js/styles.js';
import { drawSheet } from '../public/js/sheet.js';
import { ghost } from '../public/js/ghost.js';
import { samplePlan, sampleElev, byDir, fakePaper } from './helper.js';

const D = samplePlan().D, views = sampleElev().views, B = run({ kind: 'house', plans: [D], views }), H = B.H, st = styleOf('enpitsu'), view = (n) => B.views.find((v) => v.name === n);
const fig = (n = '南西') => ({ key: 'x', kind: 'pers', H, az: view(n).az, name: n }), plan = { key: 'p', kind: 'plan', D }, elev = { key: 'e', kind: 'elev', V: byDir('南') };
const scene = (n, opt = {}, E = {}, more = [plan]) => buildScene([fig(n), ...more], st, { ...DEFAULTS, ...opt }, E), pers = (L) => L.items.find((q) => q.kind === 'pers'), house = (ds) => run({ kind: 'house', plans: [D], views: ds.map(byDir) });

test('平面図と4面の立面図から、家の立体ができる', () => {
  assert.ok(B.ok && B.score > 0.97, `形の合いぐあい ${B.score}`); assert.deepEqual(B.guess, []); assert.equal(H.roofs.length, 2, '切妻の屋根は2面'); assert.equal(H.lines.length, 1, '棟は1本');
  const S = byDir('南'), top = S.gl - Math.min(...S.faces.filter((f) => f.kind === 'roof').map((f) => f.box.y0)), w = S.box.x1 - S.box.x0, b = H.box; assert.ok(Math.abs(b.z - top) < 160, `棟の高さ ${b.z} / 立面図 ${top}`); assert.ok(Math.min(Math.abs(b.x1 - b.x0 - w), Math.abs(b.y1 - b.y0 - w)) < 160, '屋根の幅が立面図と合う');
  const wins = (d) => H.wins.filter((q) => B.dirs[q.s] === d).length; for (const d of ['南', '東', '北', '西']) assert.equal(wins(d), byDir(d).wins.length, `${d}の窓の数`); assert.equal(H.wins.filter((q) => q.door).length, 1);
  for (const v of [...H.walls.flatMap((q) => [...q.top, ...q.bot, q.d]), ...H.roofs.flatMap((r) => r.rings.flat()), ...H.edges.flatMap((e) => e.p)]) assert.ok(Number.isFinite(v)); assert.ok(JSON.stringify(H).length < 80000, '画面へ渡す大きさ');
});

test('ウッドデッキは平面図どおりの奥行きで、木の床になる。人と車は乗せない', () => {
  const r = D.rooms.find((q) => q.kind === 'deck').box, L = H.slabs.filter((q) => q.deck), b = L[0].rings[0], X = b.filter((_, i) => i % 2 === 0), Y = b.filter((_, i) => i % 2); assert.equal(L.length, 1); assert.ok(L[0].z > 100 && L[0].z < 600); assert.ok(H.slabs.some((q) => q.porch && !q.deck), 'ポーチは木にしない');
  for (const [v, w] of [[Math.min(...X), r.x0], [Math.max(...X), r.x1], [Math.min(...Y), r.y0], [Math.max(...Y), r.y1]]) assert.ok(Math.abs(v - w) < 60, `${v} / ${w}`);
  for (const n of B.views.map((v) => v.name)) for (const o of pers(scene(n)).objs) if (o.t === 'people' || o.t === 'ecar') assert.ok(!(o.gx > r.x0 && o.gx < r.x1 && o.gy > r.y0 && o.gy < r.y1), `${n} ${o.t}`);
});

test('見る角は4つ。名前は見えている2つの面の方位で、はじめは玄関の見える角', () => {
  assert.deepEqual(B.views.map((v) => v.name).sort(), ['北東', '北西', '南東', '南西'].sort()); B.views.forEach((v, i) => { assert.equal(Math.floor(v.az / 90), i); assert.deepEqual([...v.sides.map((s) => B.dirs[s])].sort(), [...v.name].sort()); });
  assert.match(B.views[B.best].name, /南/); assert.equal(views[B.sides[B.views[B.best].sides[0]]].dir, B.dirs[B.views[B.best].sides[0]]);
});

test('立面図が足りないとき：となり合う2面なら作れて、足りない側を知らせる。向かい合う2面では作らない', () => {
  const a = house(['南', '西']); assert.ok(a.ok); assert.deepEqual([...a.guess].sort(), ['北', '東'].sort()); assert.equal(a.views[a.best].name, '南西'); assert.deepEqual(a.views.map((v) => v.name), B.views.map((v) => v.name), 'ない側の方位もおぎなう'); assert.equal(a.H.roofs.length, 2);
  assert.deepEqual([house(['南', '北']).ok, house(['南', '北']).reason, house(['東', '西']).reason], [false, 'noview', 'noview']);
  const other = { ...D, box: { ...D.box, x1: D.box.x0 + (D.box.x1 - D.box.x0) * 0.4 }, walls: D.walls }; assert.doesNotThrow(() => run({ kind: 'house', plans: [other], views }));
});

test('カメラ：いちばん近い角が実寸で、奥ほど小さく、絵の上の点から地面の位置へもどせる', () => {
  for (const az of [30, 120, 210, 300]) for (const eye of Object.values(EYES)) {
    const c = camera(H, { az, eye }), C = [[H.box.x0, H.box.y0], [H.box.x1, H.box.y0], [H.box.x1, H.box.y1], [H.box.x0, H.box.y1]].map((p) => c.pj(...p, 0)), s = C.map((p) => p[2]); assert.ok(Math.abs(Math.max(...s) - 1) < 0.02, `いちばん近い角の縮尺 ${Math.max(...s)}`); assert.ok(Math.min(...s) > 0.3);
    const [x, y] = c.pj(12345, 6789, 0), g = c.ground(x, y); assert.ok(Math.hypot(g[0] - 12345, g[1] - 6789) < 1);
  }
});

test('斜めの絵・立面・平面を1枚に並べる。題名、車と人の置き方', () => {
  const L = scene('南西', {}, {}, [elev, plan]), q = pers(L), e = L.items.find((v) => v.kind === 'elev'); assert.deepEqual(L.items.map((v) => v.kind).sort(), ['elev', 'pers', 'plan']); assert.equal(q.title, 'SOUTHWEST VIEW'); assert.equal(pers(scene('南西', { lang: 'ja' })).title, '外観（南西から）');
  for (const [i, a] of L.items.entries()) { assert.ok(a.at.x >= 0 && a.at.y >= 0 && a.at.x + a.w <= L.w + 1 && a.at.y + a.h <= L.h + 1); for (const b of L.items.slice(i + 1)) assert.ok(a.at.x + a.w <= b.at.x + 1 || b.at.x + b.w <= a.at.x + 1 || a.at.y + a.h <= b.at.y + 1 || b.at.y + b.h <= a.at.y + 1, '図どうしが重ならない'); }
  const kinds = q.objs.map((o) => o.t); assert.ok(['etree', 'ecar', 'people', 'ehedge'].every((t) => kinds.includes(t))); assert.ok(!e.objs.some((o) => o.t === 'ecar' || o.t === 'people'), '車と人は斜めの絵だけ');
  for (const n of B.views.map((v) => v.name)) { const p = pers(scene(n)); for (const t of ['ecar', 'people']) { const o = p.objs.find((v) => v.t === t); assert.ok(o && !o.back, `${n} ${t}`); const f = frameOf(p, o); assert.ok(f.cx - f.w / 2 > p.box.x0 - 1 && f.cx + f.w / 2 < p.box.x1 + 1 && f.cy + f.h / 2 < p.box.y1 + 1, `${n} ${t} が紙の中`); } }
  const bare = pers(scene('南西', { cars: false, people: false, trees: false })); assert.equal(bare.objs.length, 0);
});

test('紙の向き「よこ」では、外観が左・平面図が右に並ぶ', () => {
  const y = scene('南西', { shape: 'yoko' }), t = scene('南西', { shape: 'tate' }), at = (L, k) => L.items.find((q) => q.kind === k); assert.ok(y.w > y.h && t.w < t.h); assert.ok(at(y, 'pers').at.x + at(y, 'pers').w <= at(y, 'plan').at.x + 1); assert.ok(at(t, 'pers').at.y + at(t, 'pers').h <= at(t, 'plan').at.y + 1);
});

test('さわった所の外壁・屋根を選べて、色は立面と斜めの両方に効く', () => {
  const E = { '*': { tone: { 外壁1: 'white' } } }, L = scene('南西', {}, E, [elev, plan]), q = pers(L); for (const v of L.items) if (v.kind !== 'plan') assert.equal(v.tone.外壁1, 'white');
  const F = persFaces(q), mid = (f) => { const b = f.rings[0], X = b.filter((_, i) => i % 2 === 0), Y = b.filter((_, i) => i % 2); return [(Math.min(...X) + Math.max(...X)) / 2, (Math.min(...Y) + Math.max(...Y)) / 2]; }, roof = F.filter((f) => f.kind === 'roof').sort((a, b) => b.area - a.area)[0], [x, y] = mid(roof);
  const p = pick({ ...L, items: L.items.map((v) => ({ ...v, objs: [] })) }, x - q.box.x0 + q.at.x, y - q.box.y0 + q.at.y, 40); assert.deepEqual([p.type, p.id], ['face', '屋根']); assert.ok(F.some((f) => f.kind === 'wall' && f.name === '外壁1')); assert.equal(faceOf(q, '外壁1').name, '外壁1'); assert.equal(faceOf(q, 'ない名前'), null);
});

test('重なっている所では、手前に見えているものを選ぶ。木の枠のすき間や、家のかげのものは選ばない', () => {
  const q0 = pers(scene('南西', { trees: false, cars: false, people: false })), base = q0.box.house, at = (dx, dy) => q0.cam.ground((base.x0 + base.x1) / 2 + dx, base.y1 + dy), man = newObj('pers', 'people', ...at(0, 500), 'm'), tree = (dy, n) => newObj('pers', 'etree', ...at(0, dy), n), look = (add) => { const L = scene('南西', { trees: false, cars: false, people: false }, { x: { add } }), q = pers(L); return { q, o: (id) => q.objs.find((v) => v.id === id), hit: (x, y) => pick(L, x - q.box.x0 + q.at.x, y - q.box.y0 + q.at.y, 0) }; };
  const a = look([man, tree(250, 'far')]), m = a.o('addm'), chest = [m.x, m.y - m.h * m.s * 0.6]; assert.equal(a.hit(...chest).id, 'addm', '後ろの木より人'); const b = look([man, tree(900, 'near')]), t = b.o('addnear'); assert.equal(b.hit(t.x, t.y - t.h * t.s * 0.6).id, 'addnear', '手前の木のこずえ'); assert.equal(b.hit(b.o('addm').x - 420, b.o('addm').y - 700).id, 'addm', '幹のわきは、後ろの人');
  const w = look([tree(700, 'n')]), n = w.o('addn'); assert.notEqual((w.hit(n.x - n.w * n.s * 0.46, n.y - n.h * n.s * 0.12) || {}).type, 'obj', '幹のわきのすき間');
  const c = q0.cam, back = look([newObj('pers', 'etree', c.mid[0] - c.v[0] * 9000, c.mid[1] - c.v[1] * 9000, 'k')]), k = back.o('addk'); assert.ok(k.back); assert.equal(back.hit(k.x, k.y - 900).type, 'face', '家のかげの木ではなく、外壁');
});

test('動かしたものは地面の位置で覚える：奥へ動かすと小さくなり、見る角を変えても同じ所に立つ', () => {
  const q = pers(scene('南西')), o = q.objs.find((v) => v.t === 'people'), far = standAt(q, o, 0, -400), near = standAt(q, o, 300, 200); assert.ok(far.s < o.s && near.s > o.s); assert.ok(standAt(q, o, 0, -1e6).s > 0.3, '地平線より上へは行かない');
  for (const t of ['ecar', 'people']) { const v = q.objs.find((v) => v.t === t), mid = (q.box.house.x0 + q.box.house.x1) / 2, n = standAt(q, v, mid - v.x, -400); assert.ok(!n.back && n.s > 0.4, `${t}：家の中へ引いても、家の前に立つ`); } const tr = q.objs.find((v) => v.t === 'etree'), side = standAt(q, tr, q.box.house.x0 - 1500 - tr.x, -300); assert.ok(Math.abs(side.x - q.box.house.x0 + 1500) < 1, '家の横なら、引いた所のまま');
  const E = { x: { move: { [o.id]: { g: [near.gx, near.gy], s: 1.2 } }, gone: { xc: 1 }, add: [newObj('pers', 'etree', near.gx + 2500, near.gy, 'q1')] } }, a = pers(scene('南西', {}, E)), b = pers(scene('南東', {}, E)), at = (p) => p.objs.find((v) => v.id === o.id);
  assert.ok(Math.abs(at(a).x - near.x) < 1 && Math.abs(at(a).y - near.y) < 1 && Math.abs(at(a).h - o.h * 1.2) < 0.01); assert.deepEqual([at(b).gx, at(b).gy], [near.gx, near.gy]); assert.ok(!a.objs.some((v) => v.id === 'xc') && a.objs.some((v) => v.id === 'addq1'));
});

test('5つの描き方×目の高さのどれでも、斜めの絵を最後まで描ける（数でない値が出ない）', async () => {
  for (const s of STYLES) for (const eye of Object.keys(EYES)) {
    const { create, log, ctx } = fakePaper(), n = B.views[(STYLES.indexOf(s) + Object.keys(EYES).indexOf(eye)) % 4].name, L = buildScene([fig(n)], s, { ...DEFAULTS, eye }, {}), done = []; await drawSheet(ctx, L, s, 0.06, { create, step: (i) => { done.push(i); } });
    assert.deepEqual(log.bad, [], `${s.name} ${eye} ${n}`); assert.ok(log.n > 1500, `${s.name}：${log.n}`); assert.ok(log.text.join('').replace(/\s/g, '').length > 3); assert.deepEqual(done, [0, 1]);
    const q = L.items[0]; for (const o of q.objs) { const g = ghost(q, o, s, 0.06, create); assert.ok(g.canvas.width > 1 && Number.isFinite(g.x + g.y)); } assert.deepEqual(log.bad, []);
  }
});
