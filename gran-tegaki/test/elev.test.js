// 立面図の読み取り（架空の平屋の図面だけを使う）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readMaterials } from '../public/js/elev.js';
import { decorateElev } from '../public/js/elevdraw.js';
import { sampleElev, byDir, sheets } from './helper.js';

const E = sampleElev(), near = (a, b, d = 30) => Math.abs(a - b) <= d;

test('1枚の中の4つの立面を、向きごとに分ける', () => { assert.ok(E.ok); assert.equal(E.scale, 100); assert.deepEqual(E.views.map((v) => v.dir), ['南', '東', '北', '西']); });

test('建物の幅は平面図と合い、地面の線の上に立っている', () => {
  for (const [d, w] of [['南', 13 * 910 + 165], ['北', 13 * 910 + 165], ['東', 8 * 910 + 165], ['西', 8 * 910 + 165]]) {
    const V = byDir(d), W = V.faces.filter((f) => f.kind === 'wall'), x0 = Math.min(...W.map((f) => f.box.x0)), x1 = Math.max(...W.map((f) => f.box.x1)); assert.ok(near(x1 - x0, w, 120), `${d} ${Math.round(x1 - x0)}`);
    assert.ok(V.box.y1 === V.gl && V.faces.every((f) => f.box.y1 <= V.gl + 40), d);
    // もとの紙の同じ高さに、地面の線がある（重ねて見比べるときの位置合わせ）
    const y = (V.gl + V.at[1]) / E.mm; assert.ok(sheets[1].lines.some((l) => l.p.length === 4 && near(l.p[1], y, 0.3) && near(l.p[3], y, 0.3) && Math.abs(l.p[0] - l.p[2]) * E.mm > w), `${d}の地面の線`);
  }
});

test('窓の数・玄関ドア・木の部分を読む', () => {
  assert.deepEqual(E.views.map((v) => v.wins.filter((w) => !w.door).length), [3, 1, 5, 2]); assert.deepEqual(E.views.map((v) => v.wins.filter((w) => w.door).length), [1, 0, 0, 0]);
  const d = byDir('南').wins.find((w) => w.door); assert.ok(d.y1 - d.y0 > 1900 && d.x1 - d.x0 > 750 && d.x1 - d.x0 < 1100); assert.ok(byDir('南').faces.some((f) => f.kind === 'wood')); assert.ok(byDir('南').faces.some((f) => f.kind === 'roof'));
  for (const V of E.views) for (const w of V.wins) assert.ok(w.x0 > V.box.x0 && w.x1 < V.box.x1 && w.y1 <= V.gl + 5 && w.panes.length >= 1);
});

test('同じ外壁は、4面とも同じ名前・同じ色あいになる', () => {
  const t = new Set(E.views.flatMap((v) => v.faces.filter((f) => f.kind === 'wall').map((f) => `${f.name}:${f.tone}`))); assert.deepEqual([...t], ['外壁1:dark']);
});

test('仕上げ表の「外壁①：」「屋根：」を読む（折り返し・右どなりの続きも）', () => {
  const T = (s, x, y, h = 6) => ({ s, x, y, w: [...s].length * h, h, a: 0 });
  const m = readMaterials([T('外壁①：', 700, 100), T('窯業系サイディング16mm', 750, 100), T('ブラック', 760, 109), T('外壁②：塗り壁 ホワイト', 700, 130), T('屋根：ガルバリウム鋼板 黒', 700, 150), T('軒天：レッドシダー', 700, 170)]);
  assert.match(m.外壁1, /サイディング.*ブラック/); assert.match(m.外壁2, /塗り壁.*ホワイト/); assert.match(m.屋根, /ガルバリウム/); assert.match(m.軒天, /レッドシダー/);
});

test('木・車・人は、建物の外か手前の地面の上に置く', () => {
  for (const V of E.views) { const O = decorateElev(V); assert.equal(new Set(O.map((o) => o.id)).size, O.length); const car = O.find((o) => o.t === 'ecar'), p = O.find((o) => o.t === 'people'); assert.ok(car.x + 900 < V.box.x0 && p.x - 900 > V.box.x1 - 1); for (const o of O.filter((q) => q.t === 'etree')) for (const w of V.wins) if (w.door) assert.ok(Math.abs(o.x - (w.x0 + w.x1) / 2) > 500, '玄関ドアの前に木を置かない'); }
  assert.equal(decorateElev(E.views[0], { trees: false, cars: false, people: false }).length, 0);
});
