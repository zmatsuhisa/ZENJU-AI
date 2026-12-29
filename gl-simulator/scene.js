/*
 * 3Dシーン。計算結果（GLModel.compute の戻り値）から断面カット模型を組み立てる。
 *
 * 座標: x = 道路に沿った方向(m)、y = 高さ(m)、z = -(道路境界からの奥行き)。
 * x = XC で敷地・駐車場・建物をまとめて切り、右側に断面を見せる。
 */
(function (root) {
  'use strict';

  const M = root.GLModel, P = M.PLAN, S = M.STD;
  const XC = 8.6;            // 断面の位置（2台目の駐車マスの途中）
  const ROAD = 3.4;          // 描く道路の幅
  const BEYOND = 1.5;        // 裏の境界より奥に描く長さ
  const CUT_H = 1.25;        // 1階床から壁を切る高さ
  const T = 0.15;            // 基礎・壁の厚さ

  const COLORS = {
    top: 0x4a3222, soil: 0x8a5f3f, gravelly: 0xa88a68, fill: 0xcf9f5f, cut: 0xf6d9a8,
    asphalt: 0x4c4f52, gutter: 0xbdbbb5, slab: 0xe2e0da, stone: 0x97938b,
    concrete: 0xcfcdc6, deep: 0x1f63d6, high: 0xf2a200, ng: 0xe0262b, block: 0xaaa79f,
    wall: 0xffffff, poche: 0x3a3632, floor: 0xead9bd, door: 0x8a5a33, glass: 0x9fd0e6,
    lawn: 0x8db255, leaf: 0x5f8f3a, tile: 0xd2c3ad, car: 0xf7f7f5, tyre: 0x2a2a2a,
    person: 0x3a3632, gl: 0xe0262b, line: 0x2a2018
  };

  function createScene(canvas) {
    const THREE = root.THREE;
    THREE.ColorManagement.legacyMode = false;   // 16進の色を sRGB として扱う
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, root.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(26, 1, 0.5, 120);
    const hemi = new THREE.HemisphereLight(0xffffff, 0xb79f86, 0.72);
    const sun = new THREE.DirectionalLight(0xfff4e2, 0.78);
    sun.position.set(15, 17, 10);
    sun.target.position.set(4, 0, -7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 14, bottom: -14, near: 1, far: 50 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.02;
    scene.add(hemi, sun, sun.target);

    const mats = {};
    function mat(name, extra) {
      const key = name + (extra ? JSON.stringify(extra) : '');
      if (!mats[key]) mats[key] = new THREE.MeshLambertMaterial(Object.assign({ color: COLORS[name] }, extra));
      return mats[key];
    }
    /* 光の影響を受けない単色（基準線・範囲の印） */
    function flat(color) {
      const key = 'flat' + color;
      if (!mats[key]) mats[key] = new THREE.MeshBasicMaterial({ color });
      return mats[key];
    }
    const edgeMat = new THREE.LineBasicMaterial({ color: COLORS.line, transparent: true, opacity: 0.42 });

    let model = null;        // 現在の模型グループ
    let plan = null;         // 真上から見たときだけ表示する範囲
    let ghost = false;       // 地中を透かす
    let house = true;        // 建物の壁を表示

    function clear(g) {
      g.traverse(o => { if (o.geometry) o.geometry.dispose(); });
      scene.remove(g);
    }

    /* ---- 形づくりの部品 ---- */
    function box(g, m, x0, x1, y0, y1, z0, z1, o) {
      if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4 || z1 - z0 < 1e-4) return null;
      const geo = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, -(z0 + z1) / 2);
      mesh.castShadow = !(o && o.noCast);
      mesh.receiveShadow = true;
      g.add(mesh);
      if (o && o.edge) {
        const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat);
        e.position.copy(mesh.position);
        g.add(e);
      }
      return mesh;
    }

    /* 奥行き方向の断面（top/bottom の折れ線）を x0→x1 に押し出す */
    function band(g, m, x0, x1, rows, o) {
      const pos = [];
      const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      const thick = rows.map(r => r.t - r.b > 0.002);
      for (let i = 0; i + 1 < rows.length; i++) {
        if (!thick[i] && !thick[i + 1]) continue;
        const p = rows[i], q = rows[i + 1], zp = -p.z, zq = -q.z;
        if (zp - zq > 1e-6) {
          quad([x0, p.t, zp], [x1, p.t, zp], [x1, q.t, zq], [x0, q.t, zq]);     // 上面
          quad([x1, p.b, zp], [x1, q.b, zq], [x1, q.t, zq], [x1, p.t, zp]);     // 断面 +x
          quad([x0, q.b, zq], [x0, p.b, zp], [x0, p.t, zp], [x0, q.t, zq]);     // 断面 -x
        }
        if (i === 0 || !thick[i - 1] && !thick[i]) quad([x0, p.b, zp], [x1, p.b, zp], [x1, p.t, zp], [x0, p.t, zp]);
      }
      const L = rows[rows.length - 1];
      quad([x1, L.b, -L.z], [x0, L.b, -L.z], [x0, L.t, -L.z], [x1, L.t, -L.z]);
      /* 同じ z で高さが変わる段差の立面 */
      for (let i = 0; i + 1 < rows.length; i++) {
        const p = rows[i], q = rows[i + 1];
        if (Math.abs(p.z - q.z) > 1e-6) continue;
        if (p.t > q.t) quad([x1, q.t, -p.z], [x0, q.t, -p.z], [x0, p.t, -p.z], [x1, p.t, -p.z]);
        else if (q.t > p.t) quad([x0, p.t, -p.z], [x1, p.t, -p.z], [x1, q.t, -p.z], [x0, q.t, -p.z]);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, m);
      mesh.receiveShadow = true;
      mesh.castShadow = !(o && o.noCast);
      g.add(mesh);
      return mesh;
    }

    /* 断面上の太線（細い箱をつなぐ） */
    function stroke(g, color, pts, x, w, dash) {
      const m = flat(color);
      for (let i = 0; i + 1 < pts.length; i++) {
        const [z0, y0] = pts[i], [z1, y1] = pts[i + 1];
        const len = Math.hypot(z1 - z0, y1 - y0);
        if (len < 1e-4) continue;
        const ang = Math.atan2(y1 - y0, z1 - z0);
        const [on, off] = dash || [len, 0];
        for (let s = 0; s < len; s += on + off) {
          const l = Math.min(on, len - s), c = (s + l / 2) / len;
          const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.02, w, l), m);
          mesh.position.set(x, y0 + (y1 - y0) * c, -(z0 + (z1 - z0) * c));
          mesh.rotation.x = ang;
          g.add(mesh);
        }
      }
    }

    /* ---- 模型の組み立て ---- */
    function build(r) {
      const g = new THREE.Group();
      const p = r.p, F = r.F, B = r.B, zEnd = r.end + BEYOND;
      const gl = r.gl / 1000, ring = r.ring / 1000, N = p.N / 1000, E = p.E / 1000;
      const top = r.top / 1000, bot = r.bottom / 1000;
      const deepF = r.deepF / 1000, highF = r.highF / 1000, deepB = r.deepB / 1000, highB = r.highB / 1000;
      const lvl = z => r.lvl(z) / 1000;
      const park = p.drive ? r.parkEnd / 1000 : ring;
      const lift = p.raise / 1000;
      const fl = gl + S.fl / 1000 + lift;
      const porch = gl + S.porch / 1000 + lift;
      const base = Math.min(-1.25, bot - Math.max(deepF, deepB) - 0.55, E - 0.9, N - 0.9);
      const soilO = ghost ? { transparent: true, opacity: 0.22, depthWrite: false } : undefined;
      const soilM = n => mat(n, soilO);

      const ex = z => (z < 0 ? 0 : r.existing(z) / 1000);
      const backTop = z => (z < B + r.gapB ? ring : N);

      /* 奥行きの分割点 */
      const cuts = new Set([0, p.D, F, F + T, B - T, B, B + r.gapB, r.end, zEnd]);
      for (let z = 0; z < zEnd; z += 0.4) cuts.add(+z.toFixed(3));
      const zs = [...cuts].filter(z => z >= 0 && z <= zEnd).sort((a, b) => a - b);

      /* 3本の帯: 側方の庭 / 庭の前+建物 / 乗り入れ+建物 */
      const slabBed = gl - (S.slab - S.slabTop + S.gravel) / 1000;
      const under = z => (z < F + T ? bot - deepF : z > B - T ? bot - deepB : slabBed);
      const strips = [
        { x0: 0, x1: P.bx0, fin: z => (z < B ? ring : backTop(z)) },
        { x0: P.bx0, x1: P.ax0, fin: z => (z < F ? ring : z < B ? under(z) : backTop(z)) },
        { x0: P.ax0, x1: XC, fin: z => (z < F ? (p.drive && z < p.D ? lvl(z) - S.pave / 1000 : ring) : z < B ? under(z) : backTop(z)) }
      ];
      /* 段差のある z では手前側と奥側の両方の値を持つ行を作る */
      const rowsOf = (fT, fB) => {
        const rows = [];
        for (const z of zs) {
          const a = z - 1e-5, b = z + 1e-5;
          if (z > 0) rows.push({ z, t: fT(a), b: fB(a) });
          if (z < zEnd) rows.push({ z, t: fT(b), b: fB(b) });
        }
        return rows;
      };
      const wave = z => 0.05 * Math.sin(z * 0.9) + 0.03 * Math.sin(z * 2.3 + 1);
      for (const s of strips) {
        const nat = z => Math.min(s.fin(z), ex(z));
        const b1 = z => Math.min(nat(z), ex(z) - 0.26);
        const b2 = z => Math.max(base, Math.min(b1(z), ex(z) - 0.98 + wave(z)));
        band(g, soilM('top'), s.x0, s.x1, rowsOf(nat, b1));
        band(g, soilM('soil'), s.x0, s.x1, rowsOf(b1, b2));
        band(g, soilM('gravelly'), s.x0, s.x1, rowsOf(b2, () => base));
        band(g, soilM('fill'), s.x0, s.x1, rowsOf(s.fin, nat));
      }
      /* 掘って捨てる土：断面に薄く残す */
      const last = strips[2];
      const finTop = z => (z < F ? (p.drive && z < p.D ? lvl(z) : ring) : z < B ? slabBed : backTop(z));
      band(g, new THREE.MeshBasicMaterial({ color: COLORS.cut, transparent: true, opacity: 0.5, depthWrite: false }),
        XC + 0.004, XC + 0.02, rowsOf(z => Math.max(finTop(z), ex(z)), finTop), { noCast: true });

      /* 道路 */
      box(g, mat('asphalt'), 0, XC + 0.004, -0.08, 0, -ROAD, -0.5);
      box(g, mat('stone'), 0, XC + 0.002, -0.4, -0.08, -ROAD, 0);
      box(g, soilM('soil'), 0, XC, base + 0.5, -0.4, -ROAD, 0);
      box(g, soilM('gravelly'), 0, XC, base, base + 0.5, -ROAD, 0);
      box(g, mat('gutter'), 0, XC + 0.006, -0.12, 0.004, -0.5, 0, { edge: true });
      for (let x = 0.3; x < XC - 0.8; x += 2.2) box(g, mat('wall'), x, x + 1.3, 0, 0.006, -ROAD + 0.25, -ROAD + 0.37, { noCast: true });

      /* 庭と裏の地表 */
      const lawn = (x0, x1, z0, z1, y) => box(g, mat('lawn'), x0, x1, y - 0.03, y + 0.015, z0, z1, { noCast: true });
      lawn(0, P.ax0, 0, F, ring);
      lawn(0, P.bx0, F, B, ring);
      lawn(0, XC + 0.003, B + r.gapB, zEnd, N);

      /* 駐車場とアプローチ */
      if (p.drive) {
        const pave = (x0, x1, m) => band(g, m, x0, x1, [
          { z: 0, t: lvl(0), b: lvl(0) - 0.15 }, { z: p.D, t: lvl(p.D), b: lvl(p.D) - 0.15 }]);
        pave(P.ax0, P.ax1, mat('tile'));
        pave(P.ax1, XC + 0.008, mat('slab'));
        band(g, mat('stone'), P.ax0, XC + 0.006, [
          { z: 0, t: lvl(0) - 0.15, b: lvl(0) - 0.25 }, { z: p.D, t: lvl(p.D) - 0.15, b: lvl(p.D) - 0.25 }]);
        const joint = (x) => band(g, mat('poche'), x - 0.02, x + 0.02, [
          { z: 0, t: lvl(0) + 0.004, b: lvl(0) }, { z: p.D, t: lvl(p.D) + 0.004, b: lvl(p.D) }], { noCast: true });
        joint(P.ax1); joint(P.ax1 + P.bay);
        car(g, P.ax1 + P.bay / 2, 0.3, p.slope, lvl);
      } else {
        lawn(P.ax1, XC + 0.003, 0, F, ring);
        box(g, mat('tile'), P.ax0, P.ax1, ring - 0.1, ring + 0.02, 0, F);
      }

      /* 外構の土留め */
      const block = mat('block');
      if (ring > 0.05) {
        box(g, block, -0.012, P.ax0 + 0.012, -0.35, ring + 0.06, -0.012, 0.12, { edge: true });
        if (p.drive) {
          band(g, block, P.ax0 - 0.12, P.ax0 + 0.012, [
            { z: 0, t: ring + 0.06, b: -0.35 }, { z: F, t: ring + 0.06, b: park - 0.35 }]);
        } else {
          box(g, block, P.ax1, XC + 0.012, -0.35, ring + 0.06, 0, 0.12, { edge: true });
          box(g, block, P.ax1, XC + 0.012, -0.45, -0.3, -0.02, 0.55);
          steps(g, P.ax0, P.ax1, 0, 0, ring, r.entry.road, 1);
        }
      } else if (ring < -0.05) {
        box(g, block, 0, P.ax0, ring - 0.35, 0.06, 0, 0.12, { edge: true });
      }
      if (r.gapF && p.drive) {
        box(g, block, P.ax1, XC + 0.012, park - 0.35, ring + 0.06, p.D, p.D + 0.15, { edge: true });
        box(g, block, P.ax1, XC + 0.012, park - 0.45, park - 0.3, p.D, p.D + Math.min(0.5, r.gapF));
        lawn(P.ax1, XC + 0.003, p.D + 0.15, F, ring);
      }
      if (r.gapB) {
        const hi = Math.max(N, ring) + 0.06, lo = Math.min(N, ring) - 0.35;
        box(g, block, 0, XC + 0.012, lo, hi, B + r.gapB, B + r.gapB + 0.15, { edge: true });
        lawn(0, XC + 0.003, B, B + r.gapB, ring);
      } else if (Math.abs(N - ring) > 0.06) {
        box(g, block, 0, P.bx0, Math.min(N, ring) - 0.3, Math.max(N, ring) + 0.06, B, B + 0.12, { edge: true });
      }

      foundation(g, r, { gl, top, bot, deepF, highF, deepB, highB, park, N, F, B, lift });
      building(g, r, { gl, top, fl, porch, F, B, highB, highF, N });
      if (p.solve === 'std') warnings(g, r, { park, N, F, B, bot, top });

      /* 玄関ポーチと階段 */
      const en = r.entry;
      const foot = p.drive ? park : ring;
      if (porch > foot) {
        const depth = 1.2;
        box(g, mat('tile'), P.ax0 + 0.02, P.ax1 - 0.02, foot - 0.15, porch, F - depth, F, { edge: true });
        steps(g, P.ax0 + 0.02, P.ax1 - 0.02, F - depth, foot, porch, en.n, -1);
      }

      /* 点景 */
      tree(g, 1.0, 1.6, ring, 0.95);
      shrub(g, 2.1, 3.4, ring, 0.34); shrub(g, 1.5, 4.0, ring, 0.26); shrub(g, 0.7, 4.3, ring, 0.32);
      person(g, (P.ax0 + P.ax1) / 2, -0.25, 0);
      tree(g, 2.6, r.end + 0.9, N, 0.8); shrub(g, 5.8, r.end + 0.8, N, 0.42);

      /* 断面の基準線 */
      stroke(g, COLORS.gl, [[-ROAD - 0.35, gl], [zEnd + 0.35, gl]], XC + 0.05, 0.035);
      const el = [[0.02, E], [F, E], [B, N], [zEnd, N]];
      stroke(g, COLORS.line, el, XC + 0.04, 0.03, [0.2, 0.13]);
      /* 建物の前面・背面にも設計GLの線を引く（地面より上に見えている範囲だけ） */
      const face = (x0, x1, z0, z1) => box(g, flat(COLORS.gl), x0, x1, gl - 0.015, gl + 0.015, z0, z1, { noCast: true });
      if (park < gl) face(P.ax1, XC, F - 0.02, F);
      if (ring < gl) { face(P.bx0, P.ax0, F - 0.02, F); face(P.bx0 - 0.02, P.bx0, F, B); }
      if (backTop(B + 0.01) < gl) face(P.bx0, XC, B, B + 0.02);
      /* 真上から見たときだけ出す、深基礎・高基礎の範囲 */
      plan = new THREE.Group();
      const y = fl + CUT_H + 0.05;
      const range = (c, x0, x1, z0, z1) => box(plan, flat(COLORS[c]), x0, x1, y, y + 0.02, z0, z1, { noCast: true });
      if (lift) { range('high', P.bx0 - 0.08, XC, F - 0.08, F + 0.24); range('high', P.bx0 - 0.08, XC, B - 0.24, B + 0.08); range('high', P.bx0 - 0.08, P.bx0 + 0.24, F, B); }
      if (deepF) range('deep', P.ax0, XC, F - 0.1, F + 0.26);
      if (highF) range('high', P.ax0, XC, F - 0.1, F + 0.26);
      if (deepB) range('deep', P.bx0, XC, B - 0.26, B + 0.1);
      if (highB) range('high', P.bx0, XC, B - 0.26, B + 0.1);
      g.add(plan);
      return g;
    }

    function foundation(g, r, v) {
      const { gl, top, bot, deepF, highF, deepB, highB, park, N, F, B, lift } = v;
      const c = mat('concrete'), x0 = P.bx0, x1 = XC + 0.012;
      const s0 = gl + (S.slabTop - S.slab) / 1000, s1 = gl + S.slabTop / 1000;
      const std = gl + S.top / 1000;
      box(g, mat('stone'), x0, XC + 0.006, s0 - 0.1, s0, F + 0.1, B - 0.1);
      box(g, c, x0, XC + 0.008, s0, s1, F, B);
      const stem = (z0, z1) => {
        box(g, c, x0, x1, bot, std, z0, z1, { edge: true });
        if (lift) box(g, mat('high'), x0, x1 + 0.004, std, top, z0, z1, { edge: true });
      };
      stem(F, F + T); stem(B - T, B);
      box(g, c, x0, x0 + T, bot, std, F, B, { edge: true });
      if (lift) box(g, mat('high'), x0 - 0.004, x0 + T, std, top, F, B, { edge: true });
      /* 底盤の外周ハンチ */
      box(g, c, x0, XC + 0.010, bot, s0, F, F + 0.45);
      box(g, c, x0, XC + 0.010, bot, s0, B - 0.45, B);
      box(g, c, x0, x0 + 0.45, bot, s0, F, B);
      /* 内部の立上り（人通口をあける） */
      const inn = (a, b, z0, z1) => box(g, c, a, b, s1, std - 0.001, z0, z1);
      inn(x0 + T, 3.0, F + 3.64, F + 3.64 + T); inn(3.6, 6.2, F + 3.64, F + 3.64 + T); inn(6.8, XC + 0.002, F + 3.64, F + 3.64 + T);
      inn(P.ax1, P.ax1 + T, F + T, F + 1.4); inn(P.ax1, P.ax1 + T, F + 2.0, F + 5.0); inn(P.ax1, P.ax1 + T, F + 5.6, B - T);

      /* 深基礎：設計GLから下へ伸ばした部分 */
      const deep = (front, ext, xa) => {
        const y = bot - ext, zo = front ? F : B - T, d = mat('deep');
        box(g, d, xa, XC + 0.018, y, bot, zo, zo + T, { edge: true });
        const f0 = front ? F : B - 0.75;
        box(g, d, xa, XC + 0.016, y, y + 0.15, f0, f0 + 0.75, { edge: true });
        /* 標準の深さへ段切りで戻す */
        const n = Math.max(1, Math.ceil(ext / 0.35));
        for (let i = 1; i < n; i++) {
          const a = xa - i * 0.45;
          if (a < P.bx0) break;
          box(g, d, a, a + 0.45, bot - ext * (1 - i / n), bot, zo, zo + T, { edge: true });
        }
      };
      if (deepF) deep(true, deepF, P.ax0);
      if (deepB) deep(false, deepB, P.bx0);

      /* 高基礎：設計GLから上へ伸ばした部分 */
      const high = (front, ext, xa) => {
        const z = front ? F : B - T;
        box(g, mat('high'), xa, XC + 0.018, top, top + ext, z - (front ? 0.006 : 0), z + T + (front ? 0 : 0.006), { edge: true });
      };
      if (highF) high(true, highF, P.ax0);
      if (highB) high(false, highB, P.bx0);
    }

    function building(g, r, v) {
      const { top, fl, F, B, highB, highF } = v;
      const x0 = P.bx0, x1 = XC + 0.009;
      box(g, mat('floor'), x0 + T, XC + 0.006, fl - 0.1, fl, F + T, B - T);
      box(g, mat('tile'), P.ax0 + 0.1, P.ax1, fl - 0.27, fl + 0.003, F + T, F + 1.5);
      if (!house) return;
      const w = mat('wall'), y1 = fl + CUT_H;
      const yF = top + highF, yB = top + highB;
      const wall = (a, b, z0, z1, y0, yt) => {
        if (yt - y0 < 0.02) return;
        box(g, w, a, b, y0, yt, z0, z1, { edge: true });
        if (yt === y1) box(g, mat('poche'), a - 0.002, b + 0.002, yt, yt + 0.02, z0 - 0.002, z1 + 0.002, { noCast: true });
      };
      const pane = (a, b, z0, z1, y0) => box(g, mat('glass', { transparent: true, opacity: 0.55 }), a, b, y0, y1, z0, z1, { noCast: true });
      /* 前面：玄関ドアと腰窓 */
      const sill = Math.max(yF, fl + 0.6);
      const f = (a, b, y0) => wall(a, b, F, F + T, y0, y1);
      f(x0, 1.6, yF); wall(1.6, 2.5, F, F + T, yF, sill); pane(1.6, 2.5, F + 0.05, F + 0.09, sill); f(2.5, 3.35, yF);
      box(g, mat('door'), 3.35, 4.25, Math.max(yF - 0.1, fl - 0.2), y1, F + 0.03, F + 0.09);
      f(4.25, 5.4, yF); wall(5.4, 7.6, F, F + T, yF, sill); pane(5.4, 7.6, F + 0.05, F + 0.09, sill); f(7.6, x1, yF);
      /* 背面：高基礎の分だけ窓台が上がる */
      const sb = Math.max(yB, fl + 0.6);
      const k = (a, b, y0) => wall(a, b, B - T, B, y0, y1);
      k(x0, 2.2, yB); wall(2.2, 3.8, B - T, B, yB, sb); if (y1 - sb > 0.1) pane(2.2, 3.8, B - 0.09, B - 0.05, sb); k(3.8, 5.6, yB);
      wall(5.6, 7.6, B - T, B, yB, sb); if (y1 - sb > 0.1) pane(5.6, 7.6, B - 0.09, B - 0.05, sb); k(7.6, x1, yB);
      /* 側面と間仕切り */
      wall(x0, x0 + T, F, B, top, y1);
      const q = (a, b, z0, z1) => wall(a, b, z0, z1, fl, y1);
      q(P.ax1, P.ax1 + 0.12, F + T, F + 1.1); q(P.ax1, P.ax1 + 0.12, F + 2.0, F + 3.64);
      q(x0 + T, 3.3, F + 3.64, F + 3.76); q(4.1, 6.2, F + 3.64, F + 3.76);
      q(P.ax0 - 0.1, P.ax0 + 0.02, F + T, F + 2.6);
    }

    /* 「標準のまま」で起きる不具合を赤で示す */
    function warnings(g, r, v) {
      const { park, N, F, B, bot, top } = v;
      const red = mat('ng', { transparent: true, opacity: 0.78 });
      if (r.front.kind === 'deep') box(g, red, P.ax0, XC + 0.03, park - S.embed / 1000, bot, F - 0.02, F + T, { noCast: true });
      if (r.back.kind === 'deep') box(g, red, P.bx0, XC + 0.03, N - S.embed / 1000, bot, B - T, B + 0.02, { noCast: true });
      if (r.back.kind === 'high') box(g, red, P.bx0, XC + 0.03, top, N + S.top / 1000, B - T - 0.01, B + 0.02, { noCast: true });
      if (r.front.kind === 'high') box(g, red, P.ax0, XC + 0.03, top, park + S.top / 1000, F - 0.02, F + T + 0.01, { noCast: true });
    }

    /* dir = -1: 建物側から道路側へ下りる / 1: 道路から敷地内へ上がる */
    function steps(g, x0, x1, z, y0, y1, n, dir) {
      const h = (y1 - y0) / n;
      for (let i = 1; i < n; i++) {
        const t = dir < 0 ? y1 - h * i : y0 + h * i;
        const z0 = dir < 0 ? z - S.tread * i : z + S.tread * (i - 1);
        box(g, mat('tile'), x0, x1, y0 - 0.15, t, z0, z0 + S.tread, { edge: true });
      }
      if (dir > 0) box(g, mat('tile'), x0, x1, y0 - 0.15, y1 + 0.02, z + S.tread * (n - 1), z + S.tread * (n - 1) + 0.4);
    }

    function car(g, cx, z0, slope, lvl) {
      const c = new THREE.Group();
      const s = new THREE.Shape();
      s.moveTo(0.04, 0.34); s.lineTo(0.0, 0.62); s.quadraticCurveTo(0.03, 0.93, 0.5, 1.0);
      s.lineTo(1.12, 1.06); s.quadraticCurveTo(1.55, 1.6, 2.0, 1.66); s.lineTo(4.15, 1.64);
      s.quadraticCurveTo(4.5, 1.6, 4.58, 1.05); s.lineTo(4.68, 0.9); s.lineTo(4.66, 0.34); s.closePath();
      const body = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 1.62, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.06, bevelSegments: 2, curveSegments: 8 }), mat('car'));
      const w = new THREE.Shape();
      w.moveTo(1.36, 1.08); w.quadraticCurveTo(1.68, 1.5, 2.04, 1.54); w.lineTo(4.08, 1.52); w.quadraticCurveTo(4.32, 1.48, 4.4, 1.08); w.closePath();
      const win = new THREE.Mesh(new THREE.ExtrudeGeometry(w, { depth: 1.77, bevelEnabled: false, curveSegments: 8 }), mat('poche'));
      win.position.z = -0.075;
      const put = m => { m.castShadow = true; m.receiveShadow = true; c.add(m); };
      put(body); put(win);
      const wheel = new THREE.CylinderGeometry(0.33, 0.33, 0.22, 24);
      for (const u of [0.86, 3.78]) for (const y of [-0.02, 1.64]) {
        const t = new THREE.Mesh(wheel, mat('tyre'));
        t.rotation.x = Math.PI / 2; t.position.set(u, 0.33, y); put(t);
      }
      /* 前面ガラス */
      const fr = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.62, 1.42), mat('poche'));
      fr.position.set(1.3, 1.31, 0.81); fr.rotation.z = -0.74; put(fr);
      /* 車の長さ方向 → 敷地の奥行き方向 */
      const h = new THREE.Group();
      c.position.z = -0.81;
      h.add(c);
      h.rotation.order = 'YXZ';
      h.rotation.y = Math.PI / 2;
      h.rotation.z = Math.atan(slope / 100);
      h.position.set(cx, lvl(z0) + 0.004, -z0);
      g.add(h);
    }

    function person(g, x, z, y) {
      const m = mat('person');
      const put = (geo, py) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y + py, -z); o.castShadow = true; g.add(o); };
      put(new THREE.CylinderGeometry(0.15, 0.1, 0.8, 14), 0.42);
      put(new THREE.CylinderGeometry(0.13, 0.19, 0.6, 14), 1.1);
      put(new THREE.SphereGeometry(0.12, 16, 12), 1.55);
    }
    function shrub(g, x, z, y, r) {
      const o = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mat('leaf', { flatShading: true }));
      o.position.set(x, y + r * 0.7, -z); o.castShadow = true; g.add(o);
    }
    function tree(g, x, z, y, r) {
      box(g, mat('door'), x - 0.05, x + 0.05, y, y + 1.3, z - 0.05, z + 0.05);
      for (const [dx, dy, dz, k] of [[0, 1.7, 0, 1], [0.35, 1.45, 0.2, 0.7], [-0.32, 1.5, -0.2, 0.75]]) {
        const o = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.62 * k, 1), mat('leaf', { flatShading: true }));
        o.position.set(x + dx * r, y + dy, -(z + dz * r)); o.castShadow = true; g.add(o);
      }
    }

    /* ---- ラベルを付ける位置（m） ---- */
    function anchors(r) {
      const p = r.p, F = r.F, B = r.B, k = 1 / 1000, x = XC + 0.06;
      const gl = r.gl * k, ring = r.ring * k, bot = r.bottom * k, top = r.top * k;
      const park = p.drive ? r.parkEnd * k : ring;
      const a = [];
      /* front: 正面から見るときに使う位置 [x, y, 奥行き, dx, dy]。無いものは正面では出さない */
      const put = (id, px, y, z, dx, dy, prio, front) => a.push({ id, pos: [px, y, -z], dx, dy, prio, front: front && { pos: [front[0], front[1], -front[2]], dx: front[3], dy: front[4] } });
      put('road', x, 0, -1.7, -20, 46, 2, [7.6, 0, -0.7, 30, 30]);
      put('gl', x, gl, -ROAD - 0.35, 0, -30, 0, [7.7, gl, F - 0.02, 0, -54]);
      put('gl2', x, gl, F - 1.1, -50, -58, 9);        // 手順ガイドだけで使う、建物ぎわの設計GL
      if (p.drive) {
        put('slope', x, r.lvl(p.D * 0.3) * k, p.D * 0.3, 0, 62, 1, [7.9, r.lvl(p.D * 0.3) * k, p.D * 0.3, 20, 40]);
        put('ring', x, r.lvl(p.D - 0.5) * k, p.D - 0.5, -3, 84, 2, [7.75, r.lvl(p.D - 0.7) * k, p.D - 0.7, 10, 56]);
      } else {
        put('block', x, ring * 0.5, 0.06, 6, 60, 1, [6.8, ring * 0.5, -0.02, 20, 60]);
        put('ring', x, ring, F * 0.6, 0, -40, 1, [6.6, ring, F * 0.5, 30, -46]);
      }
      if (Math.abs(p.E - r.ring) > 25 || p.drive) put('exist', x, p.E * k, p.D * 0.3, -14, -40, 2);
      const f = r.front, b = r.back;
      const std = p.solve === 'std', wall = p.solve === 'wall';
      if (f.kind === 'deep') {
        if (wall) put('gap', x, park + f.drop * k * 0.5, p.D + 0.1, 40, 74, 0, [8.0, park + f.drop * k * 0.5, p.D, -10, 60]);
        else put(std ? 'ngDeepF' : 'deepF', x, std ? park + 0.1 : bot - r.deepF * k * 0.5, F + 0.1, 44, 62, 0, [8.25, std ? park + 0.1 : (park + Math.max(park, bot)) / 2, F, 30, 34]);
      } else if (f.kind === 'high' && !wall) put(std ? 'ngHighF' : 'highF', x, top + (std ? 0.1 : r.highF * k * 0.5), F + 0.1, -30, -64, 0, [8.2, top + 0.1, F, 20, -60]);
      if (b.kind === 'high') {
        if (wall) put('gapB', x, (p.N * k + ring) / 2, B + r.gapB + 0.1, 24, 78, 0);
        else put(std ? 'ngHighB' : 'highB', x, std ? (top + p.N * k) / 2 + 0.1 : top + r.highB * k * 0.5, B - 0.06, 26, -64, 0);
      } else if (b.kind === 'deep') {
        if (wall) put('gapB', x, (p.N * k + ring) / 2, B + r.gapB + 0.1, 24, 78, 0);
        else put(std ? 'ngDeepB' : 'deepB', x, std ? p.N * k + 0.1 : bot - r.deepB * k * 0.5, B - 0.06, 10, 60, 0);
      }
      if (p.raise) put('raise', x, top - p.raise * k * 0.5, F + 0.08, -50, -70, 0, [8.2, top - p.raise * k * 0.5, F, 20, -70]);
      put('back', x, p.N * k, r.end + 0.6, 12, -44, 3);
      put('stairs', P.ax0 + 0.9, r.entry.porch * k, F - 1.2, -46, -56, 2, [P.ax0 + 0.9, r.entry.porch * k, F - 1.2, -46, -56]);
      if (p.drive) put('car', P.ax1 + 1.35, r.lvl(2) * k + 1.66, 2.3, -30, -38, 3, [P.ax1 + 1.35, r.lvl(2) * k + 1.66, 2.3, -30, -42]);
      return a;
    }

    /* ---- カメラ ---- */
    /* m: 画面のどこまで使うか（中心からの割合）。上はタイトルとラベルの分をあける */
    const VIEWS = {
      main: { az: 56, el: 21, narrow: { az: 40, el: 27 }, m: { x: 0.94, t: 0.66, b: 0.8 } },
      section: { az: 88, el: 4, m: { x: 0.96, t: 0.7, b: 0.7 } },
      park: { az: 20, el: 13, m: { x: 0.92, t: 0.78, b: 0.78 } },
      back: { az: 124, el: 21, m: { x: 0.92, t: 0.74, b: 0.8 } },
      top: { az: 90, el: 88.5, narrow: { az: 90, el: 88.5 }, m: { x: 0.94, t: 0.8, b: 0.8 } }
    };
    const cam = { az: 56, el: 21, d: 24, t: new THREE.Vector3(4.5, 0.3, -7) };
    let size = { w: 1, h: 1 }, current = null, viewName = 'main', zoom = 1;

    function extents(name) {
      const r = current, zEnd = r.end + BEYOND;
      const yT = (r.gl + S.fl + r.p.raise) / 1000 + CUT_H;
      const yB = Math.min(-1.2, r.bottom / 1000 - Math.max(r.deepF, r.deepB) / 1000 - 0.5);
      if (name === 'park') return [1.0, XC, -0.1, yT, 0.4, r.F + 0.8];
      if (name === 'back') return [0, XC, yB, Math.max(yT, r.p.N / 1000 + 1.6), r.F + 1.2, zEnd];
      if (name === 'section') return [XC - 0.1, XC, yB, yT, -1.7, r.end + 0.9];
      return [0, XC, yB, yT, -ROAD * 0.72, zEnd];
    }

    /* 指定した方向から見て、範囲が画面の余白に収まる距離と注視点を求める */
    function frame(box, az, el, m) {
      const A = az * Math.PI / 180, E = el * Math.PI / 180;
      const dir = new THREE.Vector3(Math.cos(E) * Math.sin(A), Math.sin(E), Math.cos(E) * Math.cos(A));
      const fwd = dir.clone().negate();
      const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
      const up = new THREE.Vector3().crossVectors(right, fwd);
      const tv = Math.tan(camera.fov * Math.PI / 360), th = tv * size.w / size.h;
      const pts = [];
      for (const x of [box[0], box[1]]) for (const y of [box[2], box[3]]) for (const z of [box[4], box[5]]) pts.push(new THREE.Vector3(x, y, -z));
      const t = new THREE.Vector3((box[0] + box[1]) / 2, (box[2] + box[3]) / 2, -(box[4] + box[5]) / 2);
      let d = 26;
      const v = new THREE.Vector3();
      for (let i = 0; i < 14; i++) {
        let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
        for (const c of pts) {
          v.copy(c).sub(t);
          const w = Math.max(0.5, d + v.dot(fwd));
          const x = v.dot(right) / w / th, y = v.dot(up) / w / tv;
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
        const l = m.l || m.x, q = m.r || m.x;
        const s = Math.max((x1 - x0) / (l + q), (y1 - y0) / (m.t + m.b));
        t.addScaledVector(right, ((x0 + x1) / 2 - (q - l) / 2) * d * th).addScaledVector(up, ((y0 + y1) / 2 - (m.t - m.b) / 2) * d * tv);
        d *= 1 + (s - 1) * 0.85;
      }
      return { d, t };
    }

    function viewState(v) {
      const foot = Math.max(0.5, 1 - 2 * 80 / size.h);     // 下端の視点ボタンの分をあける
      const titled = size.w > 640 && size.h > 520;          // 題字を模型に重ねる幅のとき
      if (typeof v === 'string') {
        const q = VIEWS[v], a = size.w / size.h < 1.2 && q.narrow ? q.narrow : q;
        const m = Object.assign({}, q.m, { b: foot }, titled ? null : { t: 0.82 });
        return Object.assign({ az: a.az, el: a.el }, frame(extents(v), a.az, a.el, m));
      }
      /* 手順ガイド用: 断面のうち見せたい範囲（v.z, v.y）に寄る。card は右側の説明カードが占める割合 */
      return Object.assign({ az: v.az, el: v.el },
        frame([XC - 2.6, XC, v.y[0], v.y[1], v.z[0], v.z[1]], v.az, v.el, { l: 0.93, r: 0.93 - 2 * (v.card || 0), t: 0.72, b: foot }));
    }

    function place() {
      const az = cam.az * Math.PI / 180, el = cam.el * Math.PI / 180;
      camera.position.set(
        cam.t.x + cam.d * Math.cos(el) * Math.sin(az),
        cam.t.y + cam.d * Math.sin(el),
        cam.t.z + cam.d * Math.cos(el) * Math.cos(az));
      camera.lookAt(cam.t);
      camera.updateMatrixWorld();
    }
    function follow() {
      if (!viewName || !current) return;
      const v = viewState(viewName);
      cam.az = v.az; cam.el = v.el; cam.d = v.d * zoom; cam.t.copy(v.t);
    }

    const api = {
      canvas, cam, anchors, viewState,
      update(r) {
        current = r;
        if (model) clear(model);
        model = build(r);
        scene.add(model);
        follow();
      },
      show(o) {
        if ('ghost' in o) ghost = o.ghost;
        if ('house' in o) house = o.house;
      },
      /* 名前つきの視点に固定（null で自由回転） */
      setView(n) { viewName = n; zoom = 1; follow(); },
      get view() { return viewName; },
      zoomBy(k) { zoom *= k; cam.d = Math.max(4, Math.min(70, cam.d * k)); },
      resize(w, h) {
        size = { w, h };
        renderer.setSize(w, h, false);
        camera.aspect = w / h; camera.updateProjectionMatrix();
        follow();
      },
      render() { place(); if (plan) plan.visible = cam.el > 65; renderer.render(scene, camera); },
      project(pos) {
        const v = new THREE.Vector3(pos[0], pos[1], pos[2]).project(camera);
        return { x: (v.x + 1) / 2 * size.w, y: (1 - v.y) / 2 * size.h, z: v.z };
      },
      setDark(d) { hemi.intensity = d ? 0.5 : 0.72; sun.intensity = d ? 0.62 : 0.78; }
    };
    return api;
  }

  root.GLScene = { create: createScene, XC, COLORS };
})(window);
