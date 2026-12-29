/* 実行: node --test gl-simulator/test/*.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../model.js');

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} ≒ ${b}`);

test('駐車 6.0m × 2% = 120、造成GL + 100 = 設計GL 220', () => {
  const r = M.compute({ D: 6, slope: 2, E: 120, N: 120, mode: 'park' });
  assert.equal(r.parkEnd, 120);
  assert.equal(r.gl, 220);
  assert.equal(r.ring, 120);
  assert.equal(r.front.kind, 'std');
  assert.equal(r.back.kind, 'std');
  assert.equal(r.front.level, 'ok');
});

test('駐車 6.0m × 3% = 180、設計GL 280', () => {
  const r = M.compute({ D: 6, slope: 3, E: 180, N: 180, mode: 'park' });
  assert.equal(r.parkEnd, 180);
  assert.equal(r.gl, 280);
});

test('敷地が道路より700高い：既存に合わせると駐車場側は580の深基礎', () => {
  const r = M.compute({ D: 6, slope: 2, E: 700, N: 700, mode: 'exist' });
  assert.equal(r.gl, 800);
  assert.equal(r.front.kind, 'deep');
  assert.equal(r.front.ext, 580);
  assert.equal(r.back.kind, 'std');
  // 伸ばしたあとの根入れは低い方の地面から250
  assert.equal(r.parkEnd - (r.bottom - r.deepF), M.STD.embed);
});

test('裏が設計GLより680高い：高基礎680、土から天端まで400を確保', () => {
  const r = M.compute({ E: 150, N: 900, mode: 'park' });
  assert.equal(r.gl, 220);
  assert.equal(r.back.kind, 'high');
  assert.equal(r.back.ext, 680);
  assert.equal(r.top + r.highB - 900, M.STD.top);
});

test('土に押される高さは、高い側の土の上端から基礎の底まで', () => {
  const r = M.compute({ E: 600, N: 1300, mode: 'exist' });          // 設計GL700、造成GL600、標準の底350
  assert.equal(r.front.press, 600 - (120 - 250));                   // 深基礎: 造成GL → 駐車場の奥から250下の底
  assert.equal(r.front.press, r.ring - (r.bottom - r.deepF));
  assert.equal(r.back.press, 1300 - 350);                           // 高基礎: 裏の地盤 → 標準の底
  assert.equal(M.compute({ E: 120, N: 120, mode: 'park' }).front.press, 0);
});

test('べた基礎の根入れ120を割るまでは標準基礎で受けられる', () => {
  assert.equal(M.judge(220, -10, 100, 0).kind, 'std');   // drop 130 → 根入れ120
  assert.equal(M.judge(220, -10, 100, 0).level, 'care');
  assert.equal(M.judge(220, -11, 100, 0).kind, 'deep');  // drop 131 → 根入れ119
});

test('地上300（告示）を割るまでは care、割ると高基礎', () => {
  assert.equal(M.judge(500, 600, 100, 0).level, 'care'); // 地上300
  assert.equal(M.judge(500, 601, 100, 0).kind, 'high');
});

test('車を乗り入れないなら手前は標準基礎、道路ぎわに土留めが立つ', () => {
  const r = M.compute({ drive: false, E: 700, N: 700, mode: 'exist' });
  assert.equal(r.front.kind, 'std');
  assert.equal(r.gl, 800);
  assert.equal(r.walls.road, 700);
  assert.equal(r.entry.road, 5);
});

test('設計GLを下げると残土が増え、深基礎は減る', () => {
  const hi = M.compute({ E: 700, N: 700, mode: 'manual', gl: 800 });
  const lo = M.compute({ E: 700, N: 700, mode: 'manual', gl: 400 });
  assert.ok(lo.earth.out > hi.earth.out);
  assert.ok(lo.front.ext < hi.front.ext);
});

test('道路より低い敷地では客土になる', () => {
  const r = M.compute({ E: -400, N: -400, mode: 'park' });
  assert.ok(r.earth.inn > 0);
  assert.equal(r.earth.out, 0);
  assert.equal(r.back.kind, 'deep');
});

test('切土量の手計算との照合（平らな敷地を一様に100すき取る）', () => {
  // 乗り入れなし・既存=造成GL+100 のとき、庭と側方は 0.1m ずつ切る
  const r = M.compute({ drive: false, D: 6, E: 300, N: 300, mode: 'manual', gl: 300 });
  const P = M.PLAN, bw = P.bx1 - P.bx0;
  const hand = P.w * 6 * 0.1 + (P.w - bw) * P.bd * 0.1 + bw * P.bd * 0.2
    + 2 * (bw + P.bd) * 0.45 * 0.25;
  near(r.earth.cut, hand, 0.15, '切土');
});

test('土留め案のあき：基礎底が30°ラインより下になる', () => {
  const r = M.compute({ E: 1300, N: 1300, mode: 'exist', solve: 'wall' });
  assert.ok(r.gapF > 0.5);
  const line = r.parkEnd + r.gapF * 1000 * M.TAN30;
  assert.ok(r.bottom <= line + 1e-6, `底 ${r.bottom} <= 線 ${line}`);
});

test('地盤面は周長で重みづけした平均になる', () => {
  const r = M.compute({ E: 700, N: 700, mode: 'exist' });
  const P = M.PLAN, bw = P.bx1 - P.bx0, per = 2 * (bw + P.bd);
  const f = P.px1 - P.ax0;
  const hand = (120 * f + 700 * (per - f)) / per;
  near(r.avg.level, hand, 0.6);
  assert.ok(r.avg.diff < 0);
});

test('逆算：勾配・奥行きだけで深基礎をなくす値', () => {
  const r = M.compute({ D: 6, slope: 2, E: 700, N: 700, mode: 'exist' });
  near(r.undo.slope, 700 / 60, 1e-9);
  near(r.undo.depth, 35, 1e-9);
  // その値を入れると本当に段差が消える
  const s = M.compute({ D: 6, slope: r.undo.slope, E: 700, N: 700, mode: 'exist' });
  assert.equal(s.front.kind, 'std');
});

test('スイープの最小値は端点以上の全点で最小', () => {
  const s = M.sweep({ E: 700, N: 700, D: 6, slope: 2 });
  assert.equal(s.lo, 220);
  assert.ok(s.points.every(o => o.total >= s.best.total));
});

test('浸水対策の立上り加算は全周に効き、高基礎の追加分を減らす', () => {
  const r = M.compute({ E: 120, N: 700, mode: 'park', raise: 600 });
  assert.equal(r.back.kind, 'std');
  assert.equal(r.top, 220 + 400 + 600);
  assert.ok(r.cost.found > 0);
});

test('隣地境界の土留め：既存に合わせると0、離れるほど増える', () => {
  const at = gl => M.compute({ drive: false, D: 6, E: 500, N: 500, mode: 'manual', gl }).walls.sides;
  assert.equal(at(600), 0);
  assert.equal(at(700), 0);          // 差100までは数えない
  near(at(900), 2 * (6 + M.PLAN.bd) * 0.3, 0.05);
  near(at(300), 2 * (6 + M.PLAN.bd) * 0.3, 0.05);
});

test('平らな高台では、費用の最小点が既存地盤の近くに来る', () => {
  for (const E of [400, 700, 1000]) {
    const s = M.sweep({ E, N: E, D: 6, slope: 2 });
    near(s.best.gl, E + 100, 120, `E=${E}`);
  }
});
