/*
 * 設計GL・深基礎・高基礎の計算モデル（画面から独立した純粋な計算）
 *
 * 高さはすべて mm、前面道路（乗り入れ部）を ±0 とする。水平距離は m。
 * 3D・断面図・判定文・費用グラフは、すべてこのモデルの結果だけを描く。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GLModel = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* 標準基礎の寸法と、判定に使う下限値 */
  const STD = {
    top: 400,       // 設計GL → 基礎天端
    embed: 250,     // 造成GL → 基礎の底（根入れ）
    embedMin: 120,  // 告示1347号 べた基礎の根入れ下限
    aboveMin: 300,  // 告示1347号 立上り（地上部分）の下限
    slabTop: 50,    // 設計GL → 底盤の上端
    slab: 150,      // 底盤の厚さ
    gravel: 100,    // 砕石
    fl: 550,        // 設計GL → 1階床
    porch: 320,     // 設計GL → 玄関ポーチ
    riser: 150,     // 屋外階段の蹴上の目安
    tread: 0.3,     // 踏面 m
    pave: 250       // 土間コンクリート150 + 砕石100
  };

  /* モデル敷地の平面寸法 m（間口11.0、建物9.1×7.28、駐車2.7×2台） */
  const PLAN = {
    w: 11.0, bx0: 1.0, bx1: 10.1, bd: 7.28,
    ax0: 2.9, ax1: 4.7, px1: 10.1, bay: 2.7, yard: 2.4
  };

  const DEFAULTS = {
    drive: true,     // 車を乗り入れるか
    D: 6.0,          // 駐車の奥行き m（乗り入れなしのときは道路から建物まで）
    slope: 2,        // 駐車勾配 %
    curb: 0,         // 道路境界での段差（L形側溝のすりつけ等）
    E: 600,          // 既存地盤（手前〜建物位置）
    N: 1300,         // 裏側・隣地の地盤
    mode: 'exist',   // 'park' 駐車場に合わせる / 'exist' 既存地盤に合わせる / 'manual'
    gl: 700,         // manual のときの設計GL
    margin: 100,     // 設計GL − 造成GL
    raise: 0,        // 全周の立上りを上げる高さ（浸水対策の高基礎）
    solve: 'found',  // 'std' 標準のまま / 'found' 深基礎・高基礎 / 'wall' 土留め
    uOut: 8000,      // 残土処分 円/m3
    uIn: 8000,       // 客土 円/m3
    uFound: 80000,   // 深基礎・高基礎の追加分 円/m2
    uWall: 86000     // 土留め 円/m2
  };

  const TAN30 = Math.tan(Math.PI / 6);
  const TRUCK = 2.2;      // 4tダンプ1台 = 地山2.2m3
  const COMPACT = 0.9;    // 土量変化率 C

  /* 建物の一つの面について、まわりの地面 ground と設計GLから基礎を判定する */
  function judge(gl, ground, margin, raise) {
    const drop = gl - margin - ground;        // ＋なら地面が造成GLより低い
    const rise = ground - gl - raise;         // ＋なら地面が設計GLより高い
    const embed = STD.embed - drop;           // 標準基礎のままの根入れ
    const above = gl + STD.top + raise - ground; // 標準基礎のままの地上高さ
    let kind = 'std', level = 'ok', ext = 0;
    if (drop > 0) {
      if (embed >= STD.embedMin) level = 'care';
      else { kind = 'deep'; level = 'need'; ext = drop; }
    } else if (rise > 0) {
      if (above >= STD.aboveMin) level = 'care';
      else { kind = 'high'; level = 'need'; ext = rise; }
    }
    /* 片側から土に押される高さ。高い側の土の上端から、伸ばしたあとの基礎の底まで */
    const base = gl - margin - STD.embed;
    const press = kind === 'deep' ? gl - margin - (base - ext) : kind === 'high' ? ground - base : 0;
    return { ground, drop, rise, embed, above, kind, level, ext, press };
  }

  /* 土留めと建物のあき m。低い側は「地面から30°のライン」より基礎底が下になる距離 */
  function gapFor(side) {
    if (side.kind === 'deep') {
      const s = Math.max(0.5, (side.drop - STD.embed) / TAN30 / 1000);
      return Math.min(2.2, Math.ceil(s * 20) / 20);
    }
    return side.kind === 'high' ? 0.6 : 0;
  }

  function resolveGL(p) {
    const parkEnd = Math.round(p.curb + p.slope * 10 * p.D);
    const glPark = p.drive ? parkEnd + p.margin : null;
    const glExist = p.E + p.margin;
    let gl = p.mode === 'manual' ? p.gl : p.mode === 'park' && p.drive ? glPark : glExist;
    return { parkEnd: p.drive ? parkEnd : null, glPark, glExist, gl: Math.round(gl) };
  }

  /* 既存地盤の高さ。建物の手前は E、建物の奥行きの間で N へすりつく */
  function existingAt(p, F, z) {
    const B = F + PLAN.bd;
    if (z <= F) return p.E;
    if (z >= B) return p.N;
    return p.E + (p.N - p.E) * (z - F) / PLAN.bd;
  }

  function compute(input) {
    const p = Object.assign({}, DEFAULTS, input);
    const g = resolveGL(p);
    const gl = g.gl;
    const ring = gl - p.margin;                         // 造成GL
    const front = judge(gl, p.drive ? g.parkEnd : ring, p.margin, p.raise);
    const back = judge(gl, p.N, p.margin, p.raise);
    const wall = p.solve === 'wall';
    const gapF = wall ? gapFor(front) : 0;
    const gapB = wall ? gapFor(back) : 0;
    const F = +(p.D + gapF).toFixed(3);                 // 道路境界 → 建物の前面
    const B = +(F + PLAN.bd).toFixed(3);                // 道路境界 → 建物の背面
    const end = +(B + PLAN.yard).toFixed(3);            // 道路境界 → 裏の境界
    const lvl = z => p.curb + p.slope * 10 * z;

    /* 実際に描く基礎（solve により伸ばす・伸ばさない） */
    const use = p.solve === 'found';
    const deepF = use && front.kind === 'deep' ? front.ext : 0;
    const highF = use && front.kind === 'high' ? front.ext : 0;
    const deepB = use && back.kind === 'deep' ? back.ext : 0;
    const highB = use && back.kind === 'high' ? back.ext : 0;

    const r = {
      p, gl, ring, F, B, end, gapF, gapB, front, back, lvl,
      parkEnd: g.parkEnd, glPark: g.glPark, glExist: g.glExist,
      deepF, highF, deepB, highB,
      top: gl + STD.top + p.raise,
      bottom: ring - STD.embed,
      existing: z => existingAt(p, F, z)
    };
    r.earth = earthwork(r);
    r.walls = walls(r);
    r.cost = cost(r);
    r.entry = entry(r);
    r.avg = averageGround(r);
    r.undo = p.drive && front.kind === 'deep' ? {
      slope: (ring - p.curb) / (p.D * 10),
      depth: (ring - p.curb) / (p.slope * 10),
      gl: g.glPark
    } : null;
    return r;
  }

  /* 切土・盛土（道路境界から裏の境界まで 5cm 刻みで積算） */
  function earthwork(r) {
    const { p, F, B, end, ring, gl } = r;
    const driveW = p.drive ? PLAN.px1 - PLAN.ax0 : 0;
    const bw = PLAN.bx1 - PLAN.bx0;
    const dz = 0.05;
    let cut = 0, fill = 0;
    const add = (w, z, target) => {
      const d = (r.existing(z) - target) / 1000 * w * dz;
      if (d > 0) cut += d; else fill -= d;
    };
    for (let i = 0, n = Math.round(end / dz); i < n; i++) {
      const z = (i + 0.5) * dz;
      if (z < F) {
        if (driveW) add(driveW, z, z < p.D ? r.lvl(z) - STD.pave : ring);
        add(PLAN.w - driveW, z, ring);
      } else if (z < B) {
        add(bw, z, gl + STD.slabTop - STD.slab - STD.gravel);
        add(PLAN.w - bw, z, ring);
      } else if (z < B + r.gapB) {
        add(PLAN.w, z, ring);
      }
    }
    cut += 2 * (bw + PLAN.bd) * 0.45 * STD.embed / 1000;            // 外周の布掘り
    const L = PLAN.px1 - PLAN.ax0;
    if (r.deepF) cut += L * (r.deepF / 1000 * 0.15 + 0.09);         // 深基礎が押しのける土
    if (r.deepB) cut += bw * (r.deepB / 1000 * 0.15 + 0.09);
    const surplus = cut - fill / COMPACT;                            // 地山換算
    const out = Math.max(0, surplus);
    const inn = surplus < 0 ? -surplus * COMPACT : 0;                // 締固め後
    return { cut, fill, out, inn, trucks: Math.ceil(Math.abs(surplus) / TRUCK - 1e-9) };
  }

  /*
   * 外構側の土留め。次の合計（面積 m2）
   *   boundary 庭の道路ぎわ・庭と駐車の間
   *   sides    左右の隣地境界。隣地は既存地盤のままと仮定し、差が100mmを超える部分だけ数える
   *   近接     土留め案（solve = wall）で建物の前後に立てる壁
   */
  function walls(r) {
    const { p, ring, F, B } = r;
    const m = v => Math.max(0, v) / 1000;
    let area = 0;
    const put = (h, len) => { area += h * len; };
    const drive = p.drive ? PLAN.px1 - PLAN.ax0 : 0;
    put(m(ring), PLAN.w - drive);
    if (p.drive) put(m(ring - (r.lvl(0) + r.lvl(p.D)) / 2), p.D);
    const boundary = area;
    const dz = 0.05;
    const step = d => (Math.abs(d) > 100 ? Math.abs(d) / 1000 * dz : 0);
    for (let i = 0, n = Math.round(B / dz); i < n; i++) {
      const z = (i + 0.5) * dz, ex = r.existing(z);
      area += step(ring - ex);                                       // 庭側の境界
      area += step((p.drive && z < p.D ? r.lvl(z) : ring) - ex);     // 駐車側の境界
    }
    const sides = area - boundary;
    if (r.gapF) put(m(r.front.drop), drive);
    if (r.gapB) put(m(Math.abs(p.N - ring)), PLAN.w);
    return { area, boundary, sides, near: area - boundary - sides, road: Math.max(0, ring) };
  }

  function cost(r) {
    const { p } = r;
    const L = PLAN.px1 - PLAN.ax0, bw = PLAN.bx1 - PLAN.bx0;
    const per = 2 * (bw + PLAN.bd);
    const found = ((r.deepF + r.highF) * L + (r.deepB + r.highB) * bw + p.raise * per) / 1000 * p.uFound;
    const wall = r.walls.area * p.uWall;
    const soil = r.earth.out * p.uOut + r.earth.inn * p.uIn;
    return { found, wall, hold: found + wall, soil, total: found + wall + soil };
  }

  /* 玄関ポーチまでの段数 */
  function entry(r) {
    const porch = r.gl + STD.porch + r.p.raise;
    const from = r.p.drive ? r.parkEnd : r.ring;
    const h = Math.max(0, porch - from);
    const n = Math.max(1, Math.ceil(h / STD.riser - 1e-9));
    const road = r.p.drive ? 0 : Math.max(0, Math.ceil(r.ring / STD.riser - 1e-9));
    return { porch, h, n, road, run: +((n - 1) * STD.tread).toFixed(2) };
  }

  /* 建築基準法施行令2条2項の「地盤面」：周囲の地面と接する位置の平均の高さ */
  function averageGround(r) {
    const bw = PLAN.bx1 - PLAN.bx0, side = 2 * PLAN.bd;
    const f = r.p.drive ? PLAN.px1 - PLAN.ax0 : 0;
    const wall = r.p.solve === 'wall';
    const gF = wall && r.gapF ? r.ring : r.front.ground;
    const gB = wall && r.gapB ? r.ring : r.back.ground;
    const level = (gF * f + r.ring * (bw - f) + r.ring * side + gB * bw) / (2 * bw + side);
    const lo = Math.min(gF, gB, r.ring), hi = Math.max(gF, gB, r.ring);
    return { level: Math.round(level), diff: Math.round(level - r.gl), spread: hi - lo };
  }

  /* 設計GLを動かしたときの費用の変化（グラフ用） */
  function sweep(input, step) {
    const p = Object.assign({}, DEFAULTS, input);
    if (p.solve === 'std') p.solve = 'found';
    const g = resolveGL(p);
    const lo = p.drive ? g.glPark : p.margin;
    const hi = Math.max(lo + 400, g.glExist + 200, p.N + 200);
    const out = [];
    const st = step || 10;
    for (let gl = lo; gl <= hi; gl += st) {
      const c = compute(Object.assign({}, p, { mode: 'manual', gl }));
      out.push({ gl, hold: c.cost.hold, soil: c.cost.soil, total: c.cost.total });
    }
    let best = out[0];
    for (const o of out) if (o.total < best.total) best = o;
    return { lo, hi, points: out, best };
  }

  return { STD, PLAN, DEFAULTS, TAN30, TRUCK, judge, gapFor, resolveGL, compute, sweep };
});
