// 1枚の組み立て・手直し・描く処理（架空の平屋の図面だけを使う）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildScene, pick, moved, newObj, withRooms, frameOf, DEFAULTS, ADD, OBJ_NAME, FLOORS, TONES } from '../public/js/scene.js';
import { STYLES, styleOf } from '../public/js/styles.js';
import { drawSheet, fit, layout } from '../public/js/sheet.js';
import { ghost } from '../public/js/ghost.js';
import { drawPlain } from '../public/js/plain.js';
import { run } from '../public/js/worker.js';
import { samplePlan, sampleElev, byDir, sheets, fakePaper } from './helper.js';

const D = samplePlan().D, V = byDir('南'), st = styleOf('enpitsu'), figs = [{ key: 'e', kind: 'elev', V }, { key: 'p', kind: 'plan', D }], room = (ja) => D.rooms.find((r) => r.label && r.label.ja === ja);
const scene = (E = {}, opt = {}, s = st) => buildScene(figs, s, { ...DEFAULTS, ...opt }, E), plan = (L) => L.items.find((q) => q.kind === 'plan'), elev = (L) => L.items.find((q) => q.kind === 'elev');

test('立面と平面を1枚に並べ、図どうしが重ならない', () => {
  const L = scene(); assert.equal(L.items.length, 2); const [a, b] = L.items; assert.ok(a.at.y + a.h <= b.at.y + 1); for (const q of L.items) assert.ok(q.at.x >= 0 && q.at.y >= 0 && q.at.x + q.w <= L.w + 1 && q.at.y + q.h <= L.h + 1);
  assert.equal(a.title, 'SOUTH ELEVATION'); assert.equal(b.title, '1F PLAN'); assert.equal(elev(scene({}, { lang: 'ja' })).title, '南立面図'); assert.match(L.note, /イメージ/); assert.equal(scene({}, { furniture: false, trees: false, cars: false, people: false }).note, '');
});

test('紙の向き：縦長・横長の指定と、1階・2階の横並び', () => {
  const P = (w, h) => ({ kind: 'plan', title: 'x', box: { x0: 0, y0: 0, x1: w, y1: h } }), E = { kind: 'elev', title: 'x', box: { x0: 0, y0: 0, x1: 18000, y1: 9500 } }, it = [E, P(17000, 15000), P(9000, 8500)];
  const t = layout(it, { shape: 'tate' }), y = layout(it, { shape: 'yoko' }), a = layout(it, {}); assert.ok(t.w < t.h && y.w / y.h > t.w / t.h); assert.ok(Math.abs(a.items[1].at.y + a.items[1].h / 2 - a.items[2].at.y - a.items[2].h / 2) < 600, '1階と2階は横に並ぶ');
  const k = fit(a, 4096, 16e6); assert.ok(a.w * k <= 4096.5 && a.h * k <= 4096.5 && a.w * k * a.h * k <= 16.01e6);
});

test('「線だけ手書き」のページは、ほかの図と一緒でも、それだけでも紙に並ぶ', () => {
  const T = run({ kind: 'trace', sh: sheets[1], scale: 0 }), t = { key: 't', kind: 'trace', T };
  const a = buildScene([...figs, t], st, DEFAULTS, {}); assert.deepEqual(a.items.map((q) => q.kind), ['elev', 'plan', 'trace']); const [, p, q] = a.items; assert.ok(q.at.y >= p.at.y + p.h); assert.ok(q.at.x + q.w <= a.w && q.at.y + q.h <= a.h);
  const b = buildScene([t], st, DEFAULTS, {}); assert.equal(b.items.length, 1); assert.ok(Number.isFinite(b.w + b.h) && b.w > q.w && b.note === '');
});

test('何面も並べるとき、車と人は1面めだけ', () => {
  const L = buildScene([...sampleElev().views.map((v, i) => ({ key: 'e' + i, kind: 'elev', V: v }))], st, DEFAULTS, {}); assert.equal(L.items.length, 4);
  L.items.forEach((q, i) => { assert.equal(q.objs.some((o) => o.t === 'ecar'), i === 0); assert.equal(q.objs.some((o) => o.t === 'people'), i === 0); assert.ok(q.objs.some((o) => o.t === 'etree')); });
});

test('手直し：消す・動かす・回す・足す・部屋の名前と床・外壁の色', () => {
  const id = `${room('LDK').id}:sofa1`, o0 = plan(scene()).objs.find((o) => o.id === id);
  const L = scene({ p: { gone: { [`${room('LDK').id}:low1`]: 1 }, move: { [id]: { dx: -300, dy: 200, r: 45, s: 1.1 } }, add: [newObj('plan', 'plant', 9000, 9000, 'z1')], rooms: { [room('子供室').id]: { name: '書斎' }, [room('ホール').id]: { floor: 'tile' } } }, e: { tone: { 外壁1: 'white' } } }), P = plan(L), o = P.objs.find((q) => q.id === id);
  assert.ok(!P.objs.some((q) => q.id.endsWith(':low1'))); assert.deepEqual([o.x, o.y, o.r], [o0.x - 300, o0.y + 200, (o0.r + 45) % 360]); assert.ok(Math.abs(o.w - o0.w * 1.1) < 0.01); assert.ok(P.objs.some((q) => q.id === 'addz1' && q.t === 'plant'));
  const r = P.D.rooms.find((q) => q.id === room('子供室').id); assert.equal(r.kind, 'study'); assert.equal(r.label.en, 'Study'); assert.ok(P.objs.some((q) => q.id === `${r.id}:desk1`) && !P.objs.some((q) => q.id === `${r.id}:bed1`)); assert.equal(P.D.rooms.find((q) => q.id === room('ホール').id).floor, 'tile');
  assert.equal(elev(L).tone.外壁1, 'white'); assert.equal(room('子供室').kind, 'kids', 'もとの読み取り結果は書きかえない');
  assert.equal(withRooms(D, { [room('収納').id]: { name: '' } }).rooms.find((q) => q.id === room('収納').id).label, null);
  assert.deepEqual(moved({ id: 'h', t: 'hedge', l: [0, 0, 100, 0] }, { dx: 10, dy: 5, r: 90 }).l.map(Math.round), [60, -45, 60, 55]);
});

test('さわった所にあるものを選ぶ：家具 → 部屋、窓 → その外壁、屋根', () => {
  const L = scene(), P = plan(L), E = elev(L), at = (q, x, y) => pick(L, x - q.box.x0 + q.at.x, y - q.box.y0 + q.at.y, 60), sofa = P.objs.find((o) => o.t === 'sofa');
  assert.deepEqual([at(P, sofa.x, sofa.y).type, at(P, sofa.x, sofa.y).id], ['obj', sofa.id]); const h = room('ホール'), w = E.V.wins.find((q) => !q.door), roof = E.V.faces.find((f) => f.kind === 'roof').box;
  const r = at(P, h.label.x - 700, h.label.y); assert.deepEqual([r.type, r.id], ['room', h.id]); assert.equal(at(P, h.label.x, h.label.y).type, 'label', '名前の字は、字として選ぶ');
  assert.deepEqual([at(E, (w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2).type, at(E, (w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2).id], ['face', '外壁1']); assert.equal(at(E, (roof.x0 + roof.x1) / 2, roof.y0 + 500).id, '屋根'); assert.equal(pick(L, 5, 5, 10), null);
  const f = frameOf(P, sofa); assert.deepEqual([f.cx, f.cy, f.w, f.h], [sofa.x, sofa.y, sofa.w, sofa.d]);
});

test('画面に出すことばが、足せるもの・床・色の全部にある', () => {
  for (const k of ['plan', 'elev']) for (const [t, w, d] of ADD[k]) { assert.ok(OBJ_NAME[t], t); assert.ok(w > 0 && d > 0); const o = newObj(k, t, 100, 200, 'q'); assert.equal(o.id, 'addq'); }
  for (const s of STYLES) { assert.ok(s.name && s.note && /^#/.test(s.paper)); for (const [f] of FLOORS) assert.ok(f); } assert.ok(TONES.wall.length > 5 && TONES.roof.length > 2);
});

test('5つの描き方のどれでも、平面・立面・線だけ手書きを最後まで描ける（数でない値が出ない）', async () => {
  const T = run({ kind: 'trace', sh: sheets[0], scale: 0 }); assert.ok(T.ok && T.lines.length > 150);
  for (const s of STYLES) {
    const p = fakePaper(), L = buildScene([...figs, { key: 't', kind: 'trace', T }], s, DEFAULTS, {}); let n = 0; const h = await drawSheet(p.ctx, L, s, 0.08, { create: p.create, step: () => { n++; } });
    assert.ok(h && n === 4); assert.deepEqual(p.log.bad.slice(0, 3), [], s.id); assert.ok(p.log.n > 8000, `${s.id} ${p.log.n}`); assert.ok(p.log.colors.size > 12); const words = p.log.text.join(''); for (const w of s.lang === 'en' ? ['HALL', 'ENT', 'SOUTH'] : ['ホール', '玄関', '南立面図']) assert.ok(words.includes([...w][0]), `${s.id} ${w}`);
  }
});

test('途中で新しい指示が来たら描くのをやめ、直した図だけの描き直しもできる', async () => {
  const p = fakePaper(), L = scene(); assert.equal(await drawSheet(p.ctx, L, st, 0.05, { create: p.create, step: () => false }), null);
  const a = fakePaper(), b = fakePaper(); await drawSheet(a.ctx, L, st, 0.05, { create: a.create }); await drawSheet(b.ctx, L, st, 0.05, { create: b.create, only: [0] }); assert.ok(b.log.n > 500 && b.log.n < a.log.n * 0.8);
});

test('動かしている間の絵・もとの図の表示も描ける', () => {
  const L = scene(); for (const [q, t] of [[plan(L), 'sofa'], [plan(L), 'tree'], [plan(L), 'hedge'], [elev(L), 'etree'], [elev(L), 'ecar']]) { const p = fakePaper(), g = ghost(q, q.objs.find((o) => o.t === t), st, 0.05, p.create); assert.ok(g.canvas.width > 10 && Number.isFinite(g.x + g.y)); assert.deepEqual(p.log.bad, [], t); }
  const p = fakePaper(); ghost(plan(L), plan(L).labels[0], st, 0.05, p.create); assert.ok(p.log.text.length > 0); const o = fakePaper(); drawPlain(o.ctx, sheets[0], 0.5); assert.ok(o.log.text.includes('LDK') && !o.log.bad.length);
});

test('線だけ手書きは、表題欄（工事名などのらん）と紙の枠を外す', () => {
  const T = run({ kind: 'trace', sh: sheets[1], scale: 0 }); assert.ok(T.ok); const s = T.texts.map((t) => t.s).join(' '); assert.match(s, /南側立面図/);
  const base = sheets[0], w = base.w, h = base.h, X = (s, x) => ({ s, x, y: h - 30, w: 60, h: 8, a: 0 }), sh = { ...base, texts: [...base.texts.filter((t) => t.y < h - 60), X('工事名称', 60), X('山田様邸', 160), X('縮尺', 700)], lines: [...base.lines, { p: [20, h - 50, w - 20, h - 50], lw: 0.5, c: [0, 0, 0], closed: false }] };
  const U = run({ kind: 'trace', sh, scale: 50 }); assert.ok(!U.texts.some((t) => /様邸|工事名称/.test(t.s))); assert.ok(U.texts.some((t) => t.s === 'LDK')); assert.ok(U.lines.every((l) => Math.max(...l.p) < 60000));
});
