import test from 'node:test';
import assert from 'node:assert/strict';
import { wedgeIndex, wedgeMidDeg, rayToRect, isFlick, labelText, orderForPdf, paginate, cellRects, fitImage, tradeGroups, safeName, parseYmd } from '../public/js/layout.js';
import { DEFAULT_TRADES, resolveMark, normalizeSettings, loadSettings, saveSettings, textColorOn, cloneDefaults, SETTINGS_VER } from '../public/js/trades.js';

test('払った向きで扇が決まる（8つ・真上から時計回り）', () => {
  assert.equal(wedgeIndex(10, -100, 8), 0); // 真上の少し右
  assert.equal(wedgeIndex(100, -10, 8), 1); // 右の少し上
  assert.equal(wedgeIndex(100, 10, 8), 2);
  assert.equal(wedgeIndex(-10, 100, 8), 4);
  assert.equal(wedgeIndex(-10, -100, 8), 7); // 真上の少し左
  for (let i = 0; i < 8; i++) {
    const r = (wedgeMidDeg(i, 8) * Math.PI) / 180;
    assert.equal(wedgeIndex(Math.cos(r), Math.sin(r), 8), i);
  }
  assert.equal(wedgeIndex(1, 0, 0), -1);
});

test('中心から縁までの点', () => {
  const p = rayToRect(0, 400, 200);
  assert.equal(Math.round(p.x), 200); assert.equal(Math.round(p.y), 0);
  const q = rayToRect(90, 400, 200);
  assert.equal(Math.round(q.y), 100);
});

test('払ったかどうか', () => {
  assert.ok(isFlick(80, 0, 500));
  assert.ok(isFlick(30, 0, 30)); // 短くても速ければ払った
  assert.ok(!isFlick(30, 0, 400));
  assert.ok(!isFlick(5, 5, 10));
});

test('左上の字は【業種】日付', () => {
  assert.equal(labelText(['クロス屋さん'], new Date(2026, 10, 3)), '【クロス屋さん】2026/11/03');
  assert.equal(labelText(['クロス屋さん', 'クリーニング'], new Date(2026, 0, 9)), '【クロス屋さん・クリーニング】2026/01/09');
  assert.equal(parseYmd('2026-11-30').getDate(), 30);
  assert.equal(parseYmd('x'), null);
});

const P = (id, marks, extra = {}) => ({ id, marks, excluded: false, decided: true, ...extra });

test('PDFは業者さんの順にまとめ、その中は取り込んだ順。外した写真・まだの写真は入らない', () => {
  const photos = [
    P(1, [{ id: 'clean' }]), P(2, [{ id: 'cross' }]), P(3, [], { decided: false }),
    P(4, [{ name: '外構屋さん', color: '#123456' }]), P(5, [{ id: 'cross' }, { id: 'clean' }]),
    P(6, [], { excluded: true }), P(7, [{ id: 'daiku' }]),
  ];
  assert.deepEqual(orderForPdf(photos, DEFAULT_TRADES).map((p) => p.id), [2, 5, 7, 1, 4]);
});

test('業者さんごとのPDFには、2つ選んだ写真が両方に入る', () => {
  const S = cloneDefaults();
  const photos = [P(1, [{ id: 'cross' }, { id: 'clean' }]), P(2, [{ id: 'clean' }]), P(3, [{ name: '外構屋さん', color: '#123456' }]), P(4, [], { excluded: true })];
  const g = tradeGroups(photos, S.trades, (m) => resolveMark(m, S));
  assert.deepEqual(g.map((x) => [x.name, x.photos.map((p) => p.id)]), [
    ['クロス屋さん', [1]], ['クリーニング', [1, 2]], ['外構屋さん', [3]],
  ]);
});

test('ページ分けとマス', () => {
  assert.deepEqual(paginate([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  const cells = cellRects({ pageW: 1000, pageH: 500, cols: 4, rows: 4, margin: 10, gap: 10, top: 50, bottom: 20 });
  assert.equal(cells.length, 16);
  assert.equal(cells[0].x, 10); assert.equal(cells[0].y, 50);
  const last = cells[15];
  assert.ok(Math.abs(last.x + last.w - 990) < 1e-9);
  assert.ok(Math.abs(last.y + last.h - 480) < 1e-9);
});

test('写真の入れ方', () => {
  const box = { x: 0, y: 0, w: 200, h: 100 };
  const a = fitImage(400, 400, box, 'contain');
  assert.deepEqual([a.dx, a.dy, a.dw, a.dh], [50, 0, 100, 100]);
  const b = fitImage(400, 400, box, 'cover');
  assert.deepEqual([b.sx, b.sy, b.sw, b.sh, b.dw, b.dh], [0, 100, 400, 200, 200, 100]);
});

test('設定：色を変えると仕分け済みの写真にも効く・消した業者さんは元の名前と色で残る', () => {
  const S = cloneDefaults();
  S.trades[0].color = '#000000';
  assert.deepEqual(resolveMark({ id: 'cross' }, S), { name: 'クロス屋さん', color: '#000000' });
  assert.equal(resolveMark({ id: 'nope' }, S), null);
  assert.deepEqual(resolveMark({ id: 'nope', name: 'A', color: '#111111' }, S), { name: 'A', color: '#111111' });
});

test('設定の保存と、壊れた設定の読み直し', () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.equal(loadSettings(storage).trades.length, 11);
  const S = cloneDefaults(); S.trades = S.trades.slice(0, 3); S.fit = 'cover';
  saveSettings(storage, S);
  const back = loadSettings(storage);
  assert.equal(back.trades.length, 3); assert.equal(back.fit, 'cover');
  mem.set([...mem.keys()][0], '{壊れた');
  assert.equal(loadSettings(storage).trades.length, 11);
  assert.equal(normalizeSettings({ trades: [{ name: 'x', color: 'red' }] }).trades.length, 11);
  assert.equal(loadSettings({ getItem() { throw new Error('blocked'); } }).trades.length, 11);
});

test('字の色とファイル名', () => {
  assert.equal(textColorOn('#f3e23a'), '#222222');
  assert.equal(textColorOn('#5b5ce0'), '#ffffff');
  assert.equal(safeName('hi/邸 1'), 'hi邸1');
});

test('前の版で保存した設定にも、コーキング屋さんとリペア屋さんが足される（消した後は戻さない）', () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  // 前の版（8つ・名前を1つ変えてある）
  const old = cloneDefaults(); old.trades = old.trades.slice(0, 8); old.trades[0].name = 'クロス屋さん（A社）'; delete old.ver;
  mem.set('zesei-shiwake.settings.v2', JSON.stringify(old));
  const S = loadSettings(storage);
  assert.deepEqual(S.trades.map((t) => t.id).slice(-3), ['caulk', 'repair', 'kantoku']);
  assert.equal(S.trades[0].name, 'クロス屋さん（A社）'); // 自分で変えたところはそのまま
  assert.equal(S.ver, SETTINGS_VER);
  // 新しい版で保存したあとに消したら、もう足さない
  S.trades = S.trades.filter((t) => t.id !== 'repair');
  saveSettings(storage, S);
  assert.ok(!loadSettings(storage).trades.some((t) => t.id === 'repair'));
});
