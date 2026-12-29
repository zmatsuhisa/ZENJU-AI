/*
 * 2D図面（寸法入り断面図・場面ごとの小断面・費用グラフ）を SVG で描く。
 * 入力は数値だけなので、文字列連結で SVG を組み立てている。
 */
(function (root) {
  'use strict';
  const M = root.GLModel, S = M.STD, P = M.PLAN;

  const n1 = v => (Math.round(v * 10) / 10).toFixed(1);
  const f = v => +v.toFixed(2);
  /* 道路±0からの高さ表記 */
  const lv = v => { const n = Math.round(v); return n === 0 ? '±0' : (n > 0 ? '+' : '−') + Math.abs(n).toLocaleString('ja-JP'); };
  const mm = v => Math.round(v).toLocaleString('ja-JP');
  const man = v => Math.round(v / 1e4).toLocaleString('ja-JP');

  const poly = (pts, cls, extra) => `<path class="${cls}" d="M${pts.map(p => f(p[0]) + ' ' + f(p[1])).join('L')}Z" ${extra || ''}/>`;
  const line = (x1, y1, x2, y2, cls) => `<line class="${cls}" x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}"/>`;
  const rect = (x0, y0, x1, y1, cls) => (x1 - x0 < 0.05 || y1 - y0 < 0.05 ? '' : `<rect class="${cls}" x="${f(x0)}" y="${f(y0)}" width="${f(x1 - x0)}" height="${f(y1 - y0)}"/>`);
  const text = (x, y, s, cls, anchor) => `<text class="${cls || 't'}" x="${f(x)}" y="${f(y)}"${anchor ? ` text-anchor="${anchor}"` : ''}>${s}</text>`;
  const tri = (x, y, s, cls) => `<path class="${cls}" d="M${f(x - s)} ${f(y - s * 1.5)}h${f(s * 2)}L${f(x)} ${f(y)}Z"/>`;

  /* ================= 寸法入り断面図 ================= */
  function section(el, r) {
    const p = r.p, W = Math.max(740, el.clientWidth || 740);
    const z0 = -2.75, zA = r.F + 2.4, zB = r.B - 1.9, z1 = r.B + Math.max(2.3, r.gapB + 1.4), gap = 0.55;
    const padL = 12, padR = 12, padT = 16;
    const k = (W - padL - padR) / (zA - z0 + gap + z1 - zB);
    const hi = Math.max(r.top + Math.max(r.highF, r.highB), r.gl + S.fl + p.raise, p.N, p.E) / 1000 + 1.0;
    const lo = Math.min(r.bottom - Math.max(r.deepF, r.deepB), p.N, p.E, 0) / 1000 - 0.5;
    const X = z => padL + (z <= zA ? z - z0 : zA - z0 + gap + z - zB) * k;
    const Y = h => padT + (hi - h / 1000) * k;
    const H = Y(lo * 1000) + 46, yb = Y(lo * 1000);
    const F = r.F, B = r.B, T = 0.15, gl = r.gl, ring = r.ring;
    const bed = gl + S.slabTop - S.slab - S.gravel;
    const park = p.drive ? r.parkEnd : ring;
    const fin = z => (z < 0 ? 0 : z < F ? (p.drive && z < p.D ? r.lvl(z) : ring) : z < B ? bed : z < B + r.gapB ? ring : p.N);
    const ex = z => (z < 0 ? 0 : r.existing(z));
    const o = [];

    o.push(`<svg viewBox="0 0 ${f(W)} ${f(H)}" width="${f(W)}" height="${f(H)}" role="img" aria-label="道路から裏の地盤までの断面図。設計GLは道路${lv(gl)}mm、造成GLは${lv(p.drive ? r.parkEnd : ring)}mm。">`);
    o.push(`<defs><pattern id="hCut" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line class="hatch" x1="0" y1="0" x2="0" y2="7"/></pattern>
      <pattern id="hNg" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><rect class="ngbg" width="6" height="6"/><line class="ngh" x1="0" y1="0" x2="0" y2="6"/></pattern></defs>`);

    /* 土：地山・盛る土・すき取る土 */
    const range = (a, b) => { const v = []; for (let z = a; z < b; z += 0.05) v.push(z); v.push(b); return v; };
    for (const [a, b] of [[z0, zA], [zB, z1]]) {
      const brk = [0, p.D, F, B, B + r.gapB].filter(q => q > a && q < b).flatMap(q => [q - 1e-6, q + 1e-6]);   // 段差の手前と奥
      const all = range(a, b).concat(brk).sort((u, v) => u - v);
      const area = (t, u) => all.map(z => [X(z), Y(t(z))]).concat(all.slice().reverse().map(z => [X(z), Y(u(z))]));
      o.push(poly(area(z => Math.min(fin(z), ex(z)), () => lo * 1000), 'soil'));
      o.push(poly(area(z => Math.max(fin(z), ex(z)), ex), 'fillsoil'));
      o.push(poly(area(z => Math.max(fin(z), ex(z)), fin), 'cutsoil', 'fill="url(#hCut)"'));
    }
    /* 舗装・道路 */
    o.push(rect(X(z0), Y(0), X(-0.45), Y(-90), 'road'), rect(X(-0.45), Y(4), X(0), Y(-130), 'conc'));
    if (p.drive) {
      o.push(poly([[X(0), Y(r.lvl(0) - 150)], [X(p.D), Y(r.lvl(p.D) - 150)], [X(p.D), Y(r.lvl(p.D) - 250)], [X(0), Y(r.lvl(0) - 250)]], 'stone'));
      o.push(poly([[X(0), Y(r.lvl(0))], [X(p.D), Y(r.lvl(p.D))], [X(p.D), Y(r.lvl(p.D) - 150)], [X(0), Y(r.lvl(0) - 150)]], 'conc'));
      o.push(carPath(X, Y, r, k));
    }
    /* 土留め */
    if (!p.drive && Math.abs(ring) > 50) o.push(rect(X(0), Y(Math.max(ring, 0) + 60), X(0.12), Y(Math.min(ring, 0) - 350), 'block'));
    if (r.gapF) {
      o.push(rect(X(p.D), Y(ring + 60), X(p.D + T), Y(park - 400), 'block'), rect(X(p.D), Y(park - 280), X(p.D + Math.min(0.5, r.gapF)), Y(park - 400), 'block'));
      const zz = F + 0.7, y30 = park + (zz - p.D) * 1000 * M.TAN30;
      o.push(line(X(p.D), Y(park), X(zz), Y(y30), 'ang'), text(X(zz) + 5, Y(y30) + 4, '30°ライン', 't halo'));
    }
    if (r.gapB) o.push(rect(X(B + r.gapB), Y(Math.max(p.N, ring) + 60), X(B + r.gapB + T), Y(Math.min(p.N, ring) - 400), 'block'));

    /* 基礎と床・壁 */
    const slabS = gl + S.slabTop - S.slab, slabT = gl + S.slabTop, fl = gl + S.fl + p.raise;
    const side = (a, b, dir) => {            // a: 外面の z、dir=+1 なら建物は右側
      const x = (u, v) => [X(a + dir * u), X(a + dir * v)].sort((m, n) => m - n);
      const R = (u, v, t, bt, c) => { const [xa, xb] = x(u, v); o.push(rect(xa, Y(t), xb, Y(bt), c)); };
      R(T, b, slabS, slabS - S.gravel, 'stone');
      R(0, 0.45, slabS + 1, r.bottom, 'conc'); R(0, b, slabT, slabS, 'conc');
      R(0, T, gl + S.top, r.bottom, 'conc');
      if (p.raise) R(0, T, r.top, gl + S.top, 'high');
      const dp = dir > 0 ? r.deepF : r.deepB, hg = dir > 0 ? r.highF : r.highB;
      if (dp) { R(0, T, r.bottom, r.bottom - dp, 'deep'); R(0, 0.75, r.bottom - dp + 150, r.bottom - dp, 'deep'); }
      if (hg) R(0, T, r.top + hg, r.top, 'high');
      R(T, b, fl, fl - 60, 'floor');
      R(0.01, T - 0.01, hi * 1000 - 130, Math.max(r.top + hg, r.top), 'wall');
    };
    side(F, zA - F, 1); side(B, B - zB, -1);
    /* 標準のままの不具合 */
    if (p.solve === 'std') {
      const ng = (za, zb, t, b) => o.push(rect(X(za), Y(t), X(zb), Y(b), 'ng'));
      if (r.front.kind === 'deep') ng(F, F + T, r.bottom, park - S.embed);
      if (r.back.kind === 'deep') ng(B - T, B, r.bottom, p.N - S.embed);
      if (r.back.kind === 'high') ng(B - T, B, p.N + S.top, r.top);
      if (r.front.kind === 'high') ng(F, F + T, park + S.top, r.top);
    }
    /* 省略線 */
    const xb0 = X(zA), xb1 = X(zB);
    o.push(`<path class="paper" d="M${f(xb0)} 0H${f(xb1)}V${f(yb + 2)}H${f(xb0)}Z"/>`);
    for (const xb of [xb0, xb1]) {
      const m = (padT + yb) / 2;
      o.push(`<path class="brk" d="M${f(xb)} ${f(padT)}V${f(m - 9)}l-6 6l12 6l-6 6V${f(yb)}"/>`);
    }
    /* 既存地盤線・設計GL */
    o.push(`<path class="exist" d="M${f(X(0))} ${f(Y(p.E))}H${f(X(F))}L${f(X(zA))} ${f(Y(ex(zA)))}M${f(X(zB))} ${f(Y(ex(zB)))}L${f(X(B))} ${f(Y(p.N))}H${f(X(z1))}"/>`);
    o.push(line(X(z0), Y(gl), X(zA), Y(gl), 'gl'), line(X(zB), Y(gl), X(z1), Y(gl), 'gl'));
    o.push(tri(X(z0) + 12, Y(gl) - 1, 6, 'glm'), text(X(z0) + 24, Y(gl) - 6, `設計GL ${lv(gl)}`, 'tb halo'));
    o.push(tri(X(-1.0), Y(0) - 1, 5, 'mark'), text(X(-1.0) + 9, Y(0) - 5, '道路 ±0', 't halo'));
    const tE = `既存地盤 ${lv(p.E)}`, clash = Math.abs(Y(p.E) + 4 - (Y(gl) - 6)) < 16 && X(0) < 236 || Math.abs(Y(p.E) + 4 - (Y(0) - 5)) < 16;
    if (!clash) o.push(text(X(0) - 7, Y(p.E) + (gl > p.E && gl - p.E < 200 ? 10 : 5), tE, 't halo', 'end'));
    else if (Math.abs(p.E - r.lvl(p.D * 0.2)) > 160) o.push(text(X(0.12), Y(p.E) + (p.E > 0 ? -6 : 15), tE, 't halo'));
    if (p.drive) o.push(text(X(p.D) - 30, Y(park - S.pave) + 17, `駐車場の奥 ${lv(park)}`, 't halo', 'end'));
    if (!p.drive) o.push(text(X(p.D * 0.45), Y(ring) - 7, `造成GL ${lv(ring)}`, 't halo', 'middle'));

    /* 寸法線 */
    const vd = (x, a, b, label, cls, left) => {
      const ya = Y(Math.max(a, b)), yc = Y(Math.min(a, b));
      if (yc - ya < 4) return;
      o.push(line(x, ya, x, yc, 'dim ' + (cls || '')), `<circle class="dot ${cls || ''}" cx="${f(x)}" cy="${f(ya)}" r="2.2"/><circle class="dot ${cls || ''}" cx="${f(x)}" cy="${f(yc)}" r="2.2"/>`);
      o.push(text(x + (left ? -6 : 6), (ya + yc) / 2 + 4.5, label, 'tb halo', left ? 'end' : ''));
    };
    const xf = X(F), out = r.gapF ? 0 : 1;
    if (p.drive && out) {
      vd(xf - 20, park, r.top + r.highF, mm(r.top + r.highF - park), '', true);
      vd(xf - 20, park, r.bottom - r.deepF, mm(park - r.bottom + r.deepF), '', true);
      if (Math.abs(gl - park) > 60) vd(xf - 76, park, gl, mm(Math.abs(gl - park)), '', true);
    }
    if (r.deepF) vd(X(F + 0.75) + 12, r.bottom, r.bottom - r.deepF, `深基礎 ${mm(r.deepF)}`, 'cdeep');
    if (r.highF) vd(X(F + T) + 12, r.top, r.top + r.highF, `高基礎 ${mm(r.highF)}`, 'chigh');
    if (p.raise) vd(X(F + T) + 12, gl + S.top, r.top, `高基礎 ${mm(p.raise)}`, 'chigh');
    vd(X(F + T) + 12, gl, gl + S.top, mm(S.top), '');
    const xr = X(B);
    if (r.highB) vd(X(B - T) - 12, r.top, r.top + r.highB, `高基礎 ${mm(r.highB)}`, 'chigh', true);
    if (r.deepB) vd(X(B - 0.75) - 12, r.bottom, r.bottom - r.deepB, `深基礎 ${mm(r.deepB)}`, 'cdeep', true);
    if (!r.gapB) vd(xr + 18, p.N, r.top + r.highB, mm(r.top + r.highB - p.N), '');
    if (r.front.kind === 'deep' && r.gapF) vd(X(p.D) - 14, park, ring, mm(r.front.drop), '', true);
    if (r.gapB && Math.abs(p.N - ring) > 60) vd(X(B + r.gapB + T) + 14, ring, p.N, mm(Math.abs(p.N - ring)), '');
    /* 幅が狭いと立上りの寸法に重なるので、そのときは地面の下に書く */
    const tN = !r.gapB && X(z1) - xr < 178 && (Y(p.N) - Y(r.top + r.highB)) / 2 < 28;
    o.push(text(X(z1) - 6, Y(p.N) + (tN ? 18 : -7), `裏の地盤 ${lv(p.N)}`, 't halo', 'end'));
    if (p.solve === 'std') {
      if (r.front.kind === 'deep') o.push(text(xf + 30, Y((r.bottom + park - S.embed) / 2) + 5, `根入れが${mm(S.embed - r.front.embed)}不足`, 'tng halo'));
      if (r.back.kind === 'high') o.push(text(X(B - T) - 10, Y((r.top + p.N + S.top) / 2) + 5, `立上りが${mm(r.back.rise)}不足`, 'tng halo', 'end'));
      if (r.back.kind === 'deep') o.push(text(X(B - T) - 10, Y((r.bottom + p.N - S.embed) / 2) + 5, `根入れが${mm(S.embed - r.back.embed)}不足`, 'tng halo', 'end'));
    }
    o.push(text(X(zA) - 14, Y(fl) - 7, `1階床 ${lv(fl)}`, 't halo', 'end'));

    /* 水平寸法 */
    const hd = (a, b, label) => {
      const y = yb + 20;
      o.push(line(X(a), y, X(b), y, 'dim'), line(X(a), y - 7, X(a), y + 5, 'dim'), line(X(b), y - 7, X(b), y + 5, 'dim'));
      o.push(text((X(a) + X(b)) / 2, y + 18, label, 'tb', 'middle'));
    };
    if (p.drive) {
      hd(0, p.D, `駐車の奥行き ${n1(p.D)}m × ${n1(p.slope)}% = ${mm(p.D * p.slope * 10)}mm`);
      if (r.gapF) hd(p.D, F, `あき ${r.gapF.toFixed(2)}m`);
    } else hd(0, p.D, `道路から建物まで ${n1(p.D)}m（車の乗り入れなし）`);
    o.push('</svg>');
    const keep = el.scrollLeft, first = !el.firstChild;
    el.innerHTML = o.join('');
    el.scrollLeft = first ? xf - el.clientWidth * 0.62 : keep;      // 狭い画面では、建物の前面が見える位置から始める
  }

  /* 車の側面（薄い線画） */
  function carPath(X, Y, r, k) {
    const p = r.p, a = 0.3, s = k;
    const deg = -Math.atan(p.slope / 100) * 180 / Math.PI;
    const q = (u, v) => `${f(u * s)} ${f(-v * s)}`;
    return `<g class="car" transform="translate(${f(X(a))} ${f(Y(r.lvl(a)))}) rotate(${f(deg)})">
      <path d="M${q(0.04, 0.3)}L${q(0, 0.66)}Q${q(0.05, 0.95)} ${q(0.5, 1.0)}L${q(1.12, 1.06)}Q${q(1.55, 1.6)} ${q(2, 1.66)}L${q(4.15, 1.64)}Q${q(4.5, 1.6)} ${q(4.58, 1.05)}L${q(4.66, 0.9)}L${q(4.64, 0.3)}Z"/>
      <path d="M${q(1.4, 1.08)}Q${q(1.68, 1.48)} ${q(2.05, 1.52)}L${q(4.06, 1.5)}Q${q(4.3, 1.46)} ${q(4.38, 1.08)}Z"/>
      <circle cx="${f(0.86 * s)}" cy="${f(-0.33 * s)}" r="${f(0.33 * s)}"/><circle cx="${f(3.78 * s)}" cy="${f(-0.33 * s)}" r="${f(0.33 * s)}"/></g>`;
  }

  /* ================= 場面ごとの小断面 =================
   * o: { L, R: 左右の地面(mm, 設計GL基準), road, deepL, highL, deepR, highR, raise,
   *      car, wallL(道路ぎわの土留め), cliff, water, dims } */
  function mini(o) {
    const W = 300, H = o.dims ? 196 : 158, k = 0.062, y0 = o.dims ? 92 : 82;
    const Y = h => y0 - h * k;
    const mv = o.shift || 0, bx0 = 118 + mv, bx1 = 226 + mv, t = 9, s = [];
    const raise = o.raise || 0, top = S.top + raise, bot = -S.embed - 100;
    const L = o.L, R = o.R, yb = H;
    s.push(`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${o.label}">`);
    if (o.water) s.push(rect(0, Y(o.water), W, H, 'water'));
    /* 地面 */
    const gL = o.road != null
      ? [[0, Y(o.road)], [34, Y(o.road)], ...(o.wallL ? [[34, Y(L)]] : []), [bx0, Y(L)]]
      : [[0, Y(L)], [bx0, Y(L)]];
    s.push(poly([...gL, [bx0, Y(-200)], [bx1, Y(-200)], [bx1, Y(R)], ...(o.cliff ? [[bx1 + o.cliff.d, Y(R)], [bx1 + o.cliff.d + 3, Y(o.cliff.y)], [W, Y(o.cliff.y)]] : [[W, Y(R)]]), [W, yb], [0, yb]], 'soil'));
    if (o.fill) s.push(poly([[34, Y(o.road)], [bx0, Y(L)], [bx1, Y(-100)], [bx1, Y(R)], [34, Y(R)]], 'fillsoil'));
    if (o.road != null) s.push(rect(0, Y(o.road), 34, Y(o.road) + 5, 'road'));
    if (o.car) s.push(poly([[34, Y(o.road)], [bx0, Y(L)], [bx0, Y(L) + 5], [34, Y(o.road) + 5]], 'conc'));
    if (o.wallL) s.push(rect(34, Y(L) - 5, 41, Y(o.road) + 16, 'block'));
    if (o.cliff) {
      s.push(rect(bx1 + o.cliff.d - 5, Y(R) - 2, bx1 + o.cliff.d + 3, Y(o.cliff.y) + 6, 'block'));
      const x1 = bx1 + o.cliff.d + 3, len = x1 - bx1 + 40;
      s.push(line(x1, Y(o.cliff.y), x1 - len, Y(o.cliff.y) - len * M.TAN30, 'ang'), text(W - 6, Y(o.cliff.y) - 6, '30°', 'ts', 'end'));
    }
    /* 基礎 */
    const stem = (x, d, h) => {
      s.push(rect(x, Y(S.top), x + t, Y(bot), 'conc'));
      if (raise) s.push(rect(x, Y(top), x + t, Y(S.top), 'high'));
      if (d) s.push(rect(x, Y(bot), x + t, Y(bot - d), 'deep'), rect(x === bx0 ? x : x - 22, Y(bot - d + 130), x === bx0 ? x + 31 : x + t, Y(bot - d), 'deep'));
      if (h) s.push(rect(x, Y(top + h), x + t, Y(top), 'high'));
    };
    s.push(rect(bx0, Y(50), bx1, Y(-100), 'conc'));
    stem(bx0, o.deepL, o.highL); stem(bx1 - t, o.deepR, o.highR);
    s.push(rect(bx0 + t, Y(S.fl + raise), bx1 - t, Y(S.fl + raise) + 3, 'floor'));
    s.push(rect(bx0 + 1, 6, bx0 + t - 1, Y(top + (o.highL || 0)), 'wall'), rect(bx1 - t + 1, 6, bx1 - 1, Y(top + (o.highR || 0)), 'wall'));
    /* 車 */
    if (o.car) {
      const c = 68, y = Y((o.road + L) / 2) - 1;
      s.push(`<g class="car" transform="translate(${c - 26} ${f(y + 2)}) scale(0.92)"><path d="M1-6L0-12Q1-17 8-18L18-19Q25-29 33-30L49-30Q55-29 56-19L58-16L58-6Z"/><circle cx="12" cy="-5" r="5"/><circle cx="46" cy="-5" r="5"/></g>`);
    }
    /* 設計GL */
    s.push(line(0, Y(0), W, Y(0), 'gl'));
    if (o.dims) {
      const gx = o.glx || 10;
      s.push(tri(gx, Y(0) - 1, 4.5, 'glm'), text(gx + 8, Y(0) - 5, '設計GL', 'tb halo'));
      const vd = (x, a, b, label, left, cls) => {
        s.push(line(x, Y(a), x, Y(b), 'dim ' + (cls || '')), `<circle class="dot ${cls || ''}" cx="${x}" cy="${f(Y(a))}" r="2"/><circle class="dot ${cls || ''}" cx="${x}" cy="${f(Y(b))}" r="2"/>`);
        s.push(text(x + (left ? -5 : 5), (Y(a) + Y(b)) / 2 + 4.5, label, 'tb halo', left ? 'end' : ''));
      };
      for (const d of o.dims) vd(...d);
    }
    s.push('</svg>');
    return s.join('');
  }

  /* ================= 設計GLと費用 ================= */
  function costChart(el, tip, sw, r, onPick) {
    const W = Math.max(300, el.clientWidth), H = W < 520 ? 280 : 320;
    const m = { l: 46, r: 24, t: 26, b: 44 };
    const max = Math.max(...sw.points.map(o => o.total)) / 1e4;
    const raw = max / 4, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const stp = [1, 2, 2.5, 5, 10].map(q => q * mag).find(q => q >= raw) || raw;
    const yMax = Math.ceil(max / stp) * stp;
    const X = g => m.l + (g - sw.lo) / (sw.hi - sw.lo) * (W - m.l - m.r);
    const Y = v => H - m.b - v / yMax * (H - m.t - m.b);
    const path = key => 'M' + sw.points.map(o => f(X(o.gl)) + ' ' + f(Y(o[key] / 1e4))).join('L');
    const s = [`<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="設計GLを上げると土を動かす費用が減り、段差を受ける費用が増える。合計は設計GL ${lv(sw.best.gl)}mm付近で最小。">`];
    for (let v = 0; v <= yMax + 1e-6; v += stp) s.push(line(m.l, Y(v), W - m.r, Y(v), v ? 'grid' : 'axis'), text(m.l - 7, Y(v) + 4.5, Math.round(v).toLocaleString('ja-JP'), 'ts num', 'end'));
    s.push(text(4, 13, '万円', 'ts'));
    const span = sw.hi - sw.lo, gs = [100, 200, 250, 500, 1000].find(q => span / q <= (W < 520 ? 5 : 8)) || 1000;
    for (let g = Math.ceil(sw.lo / gs) * gs; g <= sw.hi; g += gs) s.push(line(X(g), Y(0), X(g), Y(0) + 5, 'axis'), text(X(g), Y(0) + 20, lv(g), 'ts num', 'middle'));
    s.push(text(W - m.r, H - 6, '設計GL（道路からの高さ mm）', 'ts', 'end'));
    s.push(`<path class="l hold" d="${path('hold')}"/><path class="l soilc" d="${path('soil')}"/><path class="l total" d="${path('total')}"/>`);
    const bx = X(sw.best.gl), by = Y(sw.best.total / 1e4);
    s.push(`<circle class="best" cx="${f(bx)}" cy="${f(by)}" r="5"/>`);
    const right = bx < W * 0.6;
    s.push(text(bx + (right ? 9 : -9), by - (W < 520 ? 25 : 12), `合計が最小 ${lv(sw.best.gl)}`, 'tb halo', right ? '' : 'end'));
    const g = Math.max(sw.lo, Math.min(sw.hi, r.gl));
    s.push(line(X(g), m.t - 8, X(g), Y(0), 'gl'), tri(X(g), m.t - 8, 6, 'glm'));
    s.push(`<g class="hair" hidden><line class="cross" y1="${m.t}" y2="${f(Y(0))}"/></g><rect class="hit" x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H - m.b}"/></svg>`);
    el.innerHTML = s.join('');
    const hair = el.querySelector('.hair'), ln = hair.querySelector('line');
    const pick = ev => {
      const b = el.getBoundingClientRect(), x = (ev.clientX - b.left) * W / b.width;
      const q = sw.lo + (x - m.l) / (W - m.l - m.r) * (sw.hi - sw.lo);
      return sw.points.reduce((a, c) => (Math.abs(c.gl - q) < Math.abs(a.gl - q) ? c : a));
    };
    const hit = el.querySelector('.hit');
    hit.addEventListener('pointermove', ev => {
      const o = pick(ev), x = X(o.gl);
      hair.removeAttribute('hidden'); ln.setAttribute('x1', x); ln.setAttribute('x2', x);
      tip.hidden = false;
      tip.innerHTML = `<b>設計GL ${lv(o.gl)}mm</b><span><i class="k total"></i>合計 <b>${man(o.total)}</b>万円</span><span><i class="k hold"></i>段差を受ける <b>${man(o.hold)}</b>万円</span><span><i class="k soilc"></i>土を動かす <b>${man(o.soil)}</b>万円</span>`;
      const tw = tip.offsetWidth, px = x * el.clientWidth / W;
      tip.style.left = Math.max(0, Math.min(el.clientWidth - tw, px + (px > el.clientWidth / 2 ? -tw - 12 : 12))) + 'px';
    });
    hit.addEventListener('pointerleave', () => { hair.setAttribute('hidden', ''); tip.hidden = true; });
    hit.addEventListener('click', ev => onPick(pick(ev).gl));
  }

  root.GLDraw = { section, mini, costChart, lv, mm, man, n1 };
})(window);
