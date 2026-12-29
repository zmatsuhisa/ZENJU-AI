/*
 * 画面の組み立てと操作。
 * 状態は input（GLModel の入力）だけに持たせ、3D・断面図・文章・表はすべて compute(input) から描く。
 */
(function () {
  'use strict';
  const M = window.GLModel, S = M.STD, P = M.PLAN, D = window.GLDraw, C = window.GLContent;
  const { lv, mm, man, n1 } = D;
  const $ = id => document.getElementById(id);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const KEYS = ['D', 'slope', 'curb', 'E', 'N', 'gl', 'margin', 'raise'];
  const UNITS = ['uOut', 'uIn', 'uFound', 'uWall'];

  const stage = $('stage'), canvas = $('cv');
  let input = Object.assign({}, M.DEFAULTS);
  let r = M.compute(input);
  let scene = null, view = 'main', ghost = false, bare = false;
  let tipId = null, step = -1, history = [];

  /* ================= 動き ================= */
  let anim = null;
  function finish() { if (anim) { const a = anim; anim = null; cancelAnimationFrame(a.id); a.step(1); a.done(); } }
  function animate(ms, stepFn, done) {
    finish();
    const a = { step: stepFn, done: done || (() => {}) };
    if (calm.matches || !scene) { stepFn(1); a.done(); return; }
    const t0 = performance.now();
    const tick = now => {
      if (anim !== a) return;
      const k = Math.min(1, Math.max(0, now - t0) / ms), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      if (k >= 1) { finish(); return; }
      stepFn(e);
      a.id = requestAnimationFrame(tick);
    };
    anim = a; a.id = requestAnimationFrame(tick);
  }
  const mix = (a, b, k) => a + (b - a) * k;

  /* ================= 3D ================= */
  let frame = 0;
  function draw3d() {
    if (!scene || frame) return;
    frame = requestAnimationFrame(() => { frame = 0; scene.render(); placeLabels(); });
  }

  /* 視点を動かす。v は視点の名前か、手順ガイドの { az, el, d, z } */
  function camTween(v) {
    const c = scene.cam, from = { az: c.az, el: c.el, d: c.d, t: c.t.clone() };
    scene.setView(null);
    return k => {
      const to = scene.viewState(v);
      c.az = mix(from.az, to.az, k); c.el = mix(from.el, to.el, k); c.d = mix(from.d, to.d, k);
      c.t.copy(from.t).lerp(to.t, k);
    };
  }
  function fly(v) {
    if (!scene) return;
    finish();
    const move = camTween(v);
    animate(520, k => { move(k); draw3d(); }, () => { if (typeof v === 'string') scene.setView(v); setView(v); draw3d(); });
    setView(v);
  }
  function setView(v) {
    view = typeof v === 'string' ? v : null;
    for (const b of $('views').children) b.setAttribute('aria-pressed', String(b.dataset.view === view));
  }

  /* ---- ラベル ---- */
  const LABELS = {
    road: () => '道路 ±0',
    gl: () => `設計GL ${lv(r.gl)}`, gl2: () => `設計GL ${lv(r.gl)}`,
    slope: () => `勾配 ${n1(r.p.slope)}%`,
    ring: () => (r.p.drive ? `駐車場の奥 ${lv(r.parkEnd)}` : `造成GL ${lv(r.ring)}`),
    block: () => `道路ぎわの土留め ${mm(Math.abs(r.ring))}`,
    exist: () => `既存地盤 ${lv(r.p.E)}`,
    gap: () => `土留め ${mm(r.front.drop)}・あき${r.gapF.toFixed(2)}m`,
    gapB: () => `土留め ${mm(Math.abs(r.p.N - r.ring))}・あき${r.gapB.toFixed(2)}m`,
    deepF: () => `深基礎 ${mm(r.deepF)}`, deepB: () => `深基礎 ${mm(r.deepB)}`,
    highF: () => `高基礎 ${mm(r.highF)}`, highB: () => `高基礎 ${mm(r.highB)}`,
    ngDeepF: () => `根入れが${mm(r.front.drop)}不足`, ngDeepB: () => `根入れが${mm(r.back.drop)}不足`,
    ngHighF: () => `立上りが${mm(r.front.rise)}不足`, ngHighB: () => `立上りが${mm(r.back.rise)}不足`,
    raise: () => `全周の高基礎 ${mm(r.p.raise)}`,
    back: () => `裏の地盤 ${lv(r.p.N)}`,
    stairs: () => `玄関まで${r.entry.n}段`,
    car: () => `1台 ${P.bay}m × 6.0m`
  };
  const TIP_OF = {
    gl2: 'gl', block: 'wall', gapB: 'gap', deepF: 'deep', deepB: 'deep', highF: 'high', highB: 'high', raise: 'flood',
    ngDeepF: 'ngdeep', ngDeepB: 'ngdeep', ngHighF: 'nghigh', ngHighB: 'nghigh'
  };
  const tipKey = id => TIP_OF[id] || id;
  const LOOK = id => (/^gl/.test(id) ? 'gl' : /^deep/.test(id) ? 'deep' : /^(high|raise)/.test(id) ? 'high' : /^ng/.test(id) ? 'ng' : '');
  const pool = new Map();

  function labelFor(id) {
    let e = pool.get(id);
    if (!e) {
      const b = document.createElement('button');
      b.type = 'button'; b.id = 'lb-' + id; b.className = LOOK(id);
      if (b.className) b.append(document.createElement('i'));
      const t = document.createElement('span');
      b.append(t);
      b.addEventListener('click', () => (tipId === id ? closeTip() : openTip(id)));
      $('labels').append(b);
      e = { b, t, text: '', w: 0, h: 0 };
      pool.set(id, e);
    }
    const s = LABELS[id]();
    if (e.text !== s) { e.text = e.t.textContent = s; e.b.hidden = false; e.b.style.visibility = 'hidden'; e.w = e.b.offsetWidth; e.h = e.b.offsetHeight; }
    return e;
  }

  const hit = (a, b, m) => a.x < b.x + b.w + m && a.x + a.w + m > b.x && a.y < b.y + b.h + m && a.y + a.h + m > b.y;
  const over = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

  function placeLabels() {
    const W = stage.clientWidth, H = stage.clientHeight, o = stage.getBoundingClientRect();
    const keep = [];
    for (const e of [$('tour'), $('dock'), $('shows'), $('tip')]) {
      const q = e.getBoundingClientRect();
      if (q.width && q.bottom > o.top && q.top < o.bottom) keep.push({ x: q.left - o.left, y: q.top - o.top, w: q.width, h: q.height });
    }
    const c = scene.cam, camX = c.t.x + c.d * Math.cos(c.el * Math.PI / 180) * Math.sin(c.az * Math.PI / 180);
    const behind = c.el < 60 && camX < window.GLScene.XC + 0.3;       // 断面の裏側から見ている
    const turn = ((c.az % 360) + 540) % 360 - 180, facing = c.el < 60 && turn > -80 && turn < 36;      // 道路側の正面から見ている
    const max = W < 520 ? 1 : W < 760 ? 2 : 3;
    const only = step >= 0 ? C.STEPS[step].show : null;               // 手順ガイド中は関係するラベルだけ
    const list = scene.anchors(r).filter(a => (only ? only.includes(a.id) : a.prio <= max))
      .map(a => (facing && a.front ? Object.assign({}, a, a.front) : a))
      .filter(a => (facing ? a.front : !(behind && a.pos[0] > window.GLScene.XC)))
      .sort((a, b) => a.prio - b.prio);
    const used = new Set(), done = [], lines = [];
    /* 指している点の上にラベルが載らないように、先に全部の点を求める */
    const pts = list.map(a => scene.project(a.pos));
    list.forEach((a, i) => {
      const q = pts[i];
      if (q.z > 1 || q.x < 4 || q.x > W - 4 || q.y < 4 || q.y > H - 4) return;
      const e = labelFor(a.id), near = W < 520 ? 0.72 : 1;
      const dx = a.dx * near, dy = a.dy * near;
      const at = (u, v) => ({
        x: Math.max(6, Math.min(W - e.w - 6, q.x + u - (u < -4 ? e.w * 0.75 : u > 4 ? e.w * 0.25 : e.w / 2))),
        y: Math.max(6, Math.min(H - e.h - 6, q.y + v - e.h / 2)), w: e.w, h: e.h
      });
      const tries = [[dx, dy], [dx * 2.2 || 40, dy], [-dx * 1.6 || -40, dy], [dx, dy * 1.55], [dx, dy * 1.9], [-dx, dy * 1.55], [dx, -dy], [-dx, -dy], [dx * 3, dy * 1.4], [-dx * 3, dy * 1.4], [dx, dy * 2.2], [dx * 2, -dy * 1.6]];
      let best = null, low = Infinity;
      for (const [u, v] of tries) {
        const box = at(u, v);
        let bad = 0;
        for (const k of keep) if (hit(box, k, 5)) bad += 400 + over(box, k) * 4;
        for (const k of done) if (hit(box, k, 5)) bad += 200 + over(box, k) * 3;
        pts.forEach(t => { if (t.x > box.x - 5 && t.x < box.x + box.w + 5 && t.y > box.y - 5 && t.y < box.y + box.h + 5) bad += 120; });
        if (bad < low) { low = bad; best = box; }
        if (!bad) break;
      }
      if (low >= (a.prio === 0 || only ? 4000 : 200)) return;
      used.add(a.id); done.push(best);
      e.b.hidden = false; e.b.style.visibility = '';
      e.b.style.transform = `translate(${best.x.toFixed(1)}px,${best.y.toFixed(1)}px)`;
      e.b.classList.toggle('on', tipId === a.id);
      const ex = Math.max(best.x + 6, Math.min(best.x + best.w - 6, q.x)), ey = q.y < best.y ? best.y : q.y > best.y + best.h ? best.y + best.h : best.y + best.h / 2;
      const l = `x1="${q.x.toFixed(1)}" y1="${q.y.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}"`;
      lines.push(`<line class="u" ${l}/><line ${l}/><circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="4"/>`);
    });
    for (const [id, e] of pool) if (!used.has(id)) e.b.hidden = true;
    $('leaders').innerHTML = lines.join('');
  }

  /* ---- 豆知識カード ---- */
  const NOTE = key => C.NOTES[key] || C.TIPS.find(t => t.id === key);
  function openTip(id) {
    const n = NOTE(tipKey(id));
    if (!n) return;
    tipId = id; step = -1;
    $('tiplive').textContent = LABELS[id]();
    $('tiph').textContent = n.t; $('tipb').textContent = n.b;
    $('tipnav').hidden = true; $('tip').hidden = false;
    draw3d();
  }
  function closeTip() {
    const touring = step >= 0;
    tipId = null; step = -1; $('tip').hidden = true;
    if (touring) fly('main'); else draw3d();
  }
  function goStep(i) {
    const s = C.STEPS[i];
    step = i; tipId = null;
    $('tiplive').textContent = s.live(r); $('tiph').textContent = `${i + 1}. ${s.t}`; $('tipb').textContent = s.b;
    $('tipn').textContent = `${i + 1} / ${C.STEPS.length}`;
    $('prev').disabled = i === 0; $('next').textContent = i === C.STEPS.length - 1 ? '終わる' : '次へ';
    $('tipnav').hidden = false; $('tip').hidden = false;
    if (scene) {
      const card = getComputedStyle($('tip')).position === 'absolute' ? Math.min(0.42, ($('tip').offsetWidth + 24) / stage.clientWidth) : 0;
      fly(Object.assign(s.view(r), { card }));
    }
  }
  function refreshTip() {
    if (step >= 0) $('tiplive').textContent = C.STEPS[step].live(r);
    else if (tipId) {
      if (scene && !scene.anchors(r).some(a => a.id === tipId)) closeTip();
      else $('tiplive').textContent = LABELS[tipId]();
    }
  }

  /* ================= 判定と文章 ================= */
  const NAME = { deep: '深基礎', high: '高基礎' };
  const LF = P.px1 - P.ax0, LB = P.bx1 - P.bx0;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const vol = e => (e.out >= 0.5 ? ['残土', e.out] : e.inn >= 0.5 ? ['客土', e.inn] : ['土の出入り', 0]);

  /* 建物の一つの面の受け方。len はその面の長さ */
  function sideFact(s, gap, h, len) {
    const p = r.p;
    if (s.kind === 'std') return p.raise ? { c: 'high', t: '高基礎', v: mm(p.raise), u: 'mm', l: '全周を同じ高さで上げる' } : { t: '標準基礎', l: s.level === 'care' && Math.max(s.drop, s.rise) > 60 ? '余裕はわずか' : '段差なし' };
    if (p.solve === 'std') return { c: 'ng', t: '不足', v: mm(s.ext), u: 'mm', l: s.kind === 'deep' ? '根入れが足りない' : '立上りが足りない' };
    if (p.solve === 'wall') return { t: '土留め', v: mm(h), u: 'mm', l: `建物とのあき ${gap.toFixed(2)}m` };
    return { c: s.kind, t: NAME[s.kind], v: mm(s.ext), u: 'mm', l: `長さ ${n1(len)}m` };
  }
  function facts() {
    const [vn, vv] = vol(r.earth), e = r.entry;
    /* c: 上の帯と印の色、t: 数字の前の言葉、v: 数字、u: 単位、l: 補足 */
    const card = (k, { c, t, v, u, l }) => `<div class="card stat ${c || ''}" role="listitem"><span class="k">${k}</span><span class="n">${/^(deep|high|ng)$/.test(c || '') ? `<i class="${c}"></i>` : ''}${t ? `<b>${t}</b>` : ''}${v || ''}${u ? `<span class="u">${u}</span>` : ''}</span><span class="l">${l || '　'}</span></div>`;
    const p = r.p, open = p.solve === 'std' && (r.front.kind !== 'std' || r.back.kind !== 'std');
    $('facts').innerHTML = [
      card('設計GL', { c: 'gl', v: lv(r.gl), u: 'mm', l: `造成GL ${lv(r.ring)}` }),
      p.drive ? card('駐車場の奥', { v: lv(r.parkEnd), u: 'mm', l: `${n1(p.D)}m × ${n1(p.slope)}%` }) : card('道路ぎわ', r.ring > 50 ? { t: '土留め', v: mm(r.ring), u: 'mm', l: '車を乗り入れない面' } : { v: lv(r.ring), u: 'mm', l: '造成GLと道路の差' }),
      card(p.drive ? '駐車場側' : '建物の前面', sideFact(r.front, r.gapF, r.front.drop, LF)),
      card('裏側', sideFact(r.back, r.gapB, Math.abs(p.N - r.ring), LB)),
      card(vn, { v: vv.toFixed(0), u: 'm³', l: vv ? `4tダンプ ${r.earth.trucks}台分` : '' }),
      card('玄関まで', { v: e.n + e.road, u: '段', l: e.road ? `道路ぎわ${e.road}段と玄関${e.n}段` : e.n > 1 ? `階段の長さ ${n1(e.run)}m` : '' }),
      card('地盤面', { v: lv(r.avg.level), u: 'mm', l: '高さ制限はここから測る' }),
      card('段差と土の費用', open ? { v: '—', l: '受け方が未定' } : { t: '約', v: man(r.cost.total), u: '万円', l: '仮の単価で計算' })
    ].join('');
    $('why').textContent = why();
  }

  function why() {
    const p = r.p, f = r.front, b = r.back, s = [];
    if (p.drive) {
      if (f.kind === 'deep') {
        s.push(`駐車場の奥は道路から${lv(r.parkEnd)}mm、造成GLは${lv(r.ring)}mmで、${mm(f.drop)}mmの段差が残ります。` + (
          p.solve === 'found' ? '前面の基礎をその分だけ下へ伸ばし、深基礎で受けています。'
            : p.solve === 'wall' ? `土留めで受け、建物を${r.gapF.toFixed(2)}m離しています。`
              : f.embed >= 0 ? `標準基礎のままでは、根入れが${mm(f.embed)}mmしか残りません。` : `標準基礎のままでは、底が駐車場の地面より${mm(-f.embed)}mm上に出ます。`));
      } else if (f.kind === 'high') s.push(`設計GLが駐車場の奥より${mm(f.rise)}mm低く、前面の立上りが足りません。設計GLを上げてください。`);
      else if (r.gl < r.glPark) s.push(`設計GLが駐車場から決まる下限（${lv(r.glPark)}mm）を${mm(r.glPark - r.gl)}mm下回っています。`);
      else s.push(f.drop ? `駐車場の奥と造成GLの差は${mm(f.drop)}mmなので、前面は標準基礎に収まります。` : '駐車場の奥と造成GLがそろうので、前面は標準基礎で建ちます。');
    } else {
      s.push(r.ring > 50 ? `車を乗り入れないので、道路ぎわの土留め${mm(r.ring)}mmで高低差を受けています。建物の前は造成GLのまま平らです。`
        : r.ring < -50 ? `造成GLが道路より${mm(-r.ring)}mm低く、道路の雨水が敷地へ入ります。` : '道路と造成GLがほぼ同じ高さなので、前面は標準基礎で建ちます。');
    }
    if (b.kind === 'high') {
      s.push(`裏の地盤は設計GLより${mm(b.rise + p.raise)}mm高く、` + (
        p.solve === 'found' ? '裏面の立上りを同じ分だけ上げて、高基礎で受けています。'
          : p.solve === 'wall' ? `土留めを立てて${r.gapB.toFixed(2)}mの犬走りをとっています。`
            : b.above > 0 ? `標準基礎のままでは、土から天端まで${mm(b.above)}mmしかありません。` : '標準基礎のままでは、土が天端より上に来ます。'));
    } else if (b.kind === 'deep') {
      s.push(`裏の地盤は造成GLより${mm(b.drop)}mm低く、` + (
        p.solve === 'found' ? '裏面を深基礎で受けています。' : p.solve === 'wall' ? `土留めを立てて${r.gapB.toFixed(2)}m離しています。`
          : '標準基礎のままでは根入れが足りません。'));
    }
    if (p.raise) s.push(`全周の立上りを${mm(p.raise)}mm上げ、1階床を道路から${lv(r.gl + S.fl + p.raise)}mmに置いています。`);
    return s.join('');
  }

  function advice() {
    const p = r.p, f = r.front, b = r.back, a = [];
    const put = (l, t, d) => a.push([l, t, d]);
    if (p.solve === 'std' && (f.kind !== 'std' || b.kind !== 'std')) put(0, '標準基礎では受けられない段差があります。', '「高低差の受け方」で深・高基礎か土留めを選ぶと、必要な寸法が出ます。');
    if (p.drive && r.gl < r.glPark) put(0, '雨水が玄関へ寄ります。', `駐車場の奥＋${mm(p.margin)}mmの${lv(r.glPark)}mmまで設計GLを上げるか、建物ぎわに溝を切って桝へ流します。`);
    if (!p.drive && r.ring < -50 || p.drive && r.ring < 0) put(0, '造成GLが道路より低くなっています。', '道路の雨水と排水の逆流に備えて、道路より上まで盛土するか、排水先の高さを先に確かめます。');
    if (p.drive && p.slope > 5) put(0, `勾配${n1(p.slope)}%は日常使いの駐車場には急です。`, 'ドアが勝手に開き、車止めに頼る停め方になります。道路境の折れ点で車の底も擦りやすくなります。');
    else if (p.drive && p.slope > 3) put(1, `勾配${n1(p.slope)}%は2〜3%の目安を超えています。`, '台車やベビーカーが動き出します。玄関側へ平らな場所をとれるかを確かめます。');
    else if (p.drive && p.slope < 1.5) put(1, `勾配${n1(p.slope)}%では水が残りやすくなります。`, '排水には1.5〜2%が必要です。');
    if (p.drive && p.D < 6) put(p.D < 5 ? 0 : 1, `奥行き${n1(p.D)}mは6.0mに足りません。`, '軽自動車でも長さは3.4mあります。前後のあきと、道路へのはみ出しを確かめます。');
    const deep = Math.max(r.deepF, r.deepB), high = Math.max(r.highF, r.highB);
    if (deep || high) {
      const e = Math.max(deep, high), press = Math.max(f.press, b.press);
      put(e > 2000 ? 0 : 1, e > 2000 ? '段差が2mを超えています。' : `${[deep && '深基礎', high && '高基礎'].filter(Boolean).join('と')}は土圧を受けます。`,
        e > 2000 ? '擁壁と同じ検討が必要です。計画の段階で構造設計者に相談します。' : `土の上端から基礎の底まで最大${mm(press)}mmあります。立上りの厚さと配筋を、この高さに合わせて構造設計者と決めます。`);
    }
    if (r.gapF && f.drop > 400 || r.gapB && Math.abs(p.N - r.ring) > 400) put(1, '土留めが400mmを超えます。', '塀用のブロックでは受けられません。型枠ブロックかL型擁壁で計画し、2mを超えるなら工作物の確認申請を出します。');
    if (!p.drive && r.ring > 400) put(r.ring > 2000 ? 0 : 1, `道路ぎわの土留めが${mm(r.ring)}mmあります。`, r.ring > 2000 ? '2mを超える擁壁には工作物の確認申請が必要です。' : '塀用のブロックは土に接する高さ40cmまでが目安です。型枠ブロックかL型擁壁で計画します。');
    if (r.deepF >= 300) put(1, '駐車場の下を通る配管が浅くなります。', '給排水と雨水の出口を掘り込まない側へ回すか、深基礎を貫く位置を先に決めます。');
    const fill = Math.max(r.ring - p.E, r.ring - p.N), cut = Math.max(p.E, p.N) - Math.min(r.ring, p.drive ? r.lvl(0) - S.pave : r.ring);
    if (fill > 1000 || cut > 2000) put(0, fill > 1000 ? `盛土が最大${mm(fill)}mmになります。` : `切土が最大${mm(cut)}mmになります。`, '盛土規制法の規制区域では許可の対象になり得ます。自治体の窓口で確かめます。');
    if (r.entry.n >= 5) put(1, `玄関まで${r.entry.n}段あります。`, `蹴上150・踏面300で長さ${n1(r.entry.run)}mです。駐車マスと重ならないか、手すりをどこに付けるかを配置図で決めます。`);
    if (r.earth.out > 30 || r.earth.inn > 30) put(1, `${r.earth.out > 30 ? '残土' : '客土'}が4tダンプ${r.earth.trucks}台分あります。`, '前面道路の幅と搬出入の経路を確かめます。場内で敷きならせる高さがあれば減らせます。');
    if (r.avg.spread > 3000) put(0, '地面と接する高さの差が3mを超えています。', '地盤面を3m以内ごとに分けて算定します。');
    else if (r.avg.diff < -160) put(1, `地盤面が設計GLより${mm(-r.avg.diff)}mm低くなります。`, '高さ制限と軒高は地盤面から測るので、建物の高さがその分だけ増えます。');
    if (r.highB >= 300) put(1, '裏面の窓台が上がります。', `掃き出し窓は付きません。1階床から見た窓の高さと、床下点検口の位置を確かめます。`);
    a.sort((x, y) => x[0] - y[0]);
    if (!a.length) put(2, 'このまま標準の納まりで進められます。', '配置図のチェック表で、書き込む高さに漏れがないかを確かめます。');
    const L = [['need', '要対応'], ['care', '要確認'], ['ok', '問題なし']];
    $('advice').innerHTML = a.slice(0, 7).map(([l, t, d]) => `<li class="${L[l][0]}"><em>${L[l][1]}</em><b>${t}</b><p>${d}</p></li>`).join('');
  }

  /* ---- 受け方の比較 ---- */
  function ways() {
    const g = o => M.compute(Object.assign({}, input, o));
    const found = g({ solve: 'found' }), wall = g({ solve: 'wall' }), f = found.front, b = found.back;
    const won = q => `段差と土で約${man(q.cost.total)}万円（仮の単価）`;
    const rows = [];
    const add = (name, big, sub, plan, note, act) => rows.push({ name, big, sub, plan, note, act });
    const front = f.kind === 'deep', main = front ? f : b;
    let head, lead;
    if (front) {
      const down = g({ solve: 'found', mode: 'park' });
      head = `駐車場側に残る${mm(f.drop)}mmは、4つの方法で受けられる`;
      lead = '「高低差を基礎で受ける」のは選択肢の1つです。配置や費用の条件が変われば、ほかの方法が合うこともあります。';
      add('深基礎', `下へ${mm(f.ext)}mm、長さ${n1(LF)}m`, won(found), '建物のきわまで駐車場に使えます。', '土圧に見合う配筋、打継ぎの止水、30cmごとの埋め戻しが要ります。', { solve: 'found' });
      add('土留めで離す', `高さ${mm(f.drop)}mm、あき${wall.gapF.toFixed(2)}m`, won(wall), `建物が${wall.gapF.toFixed(2)}m奥へ下がり、裏庭が狭くなります。`, f.drop > 400 ? '40cmを超えるので、型枠ブロックかL型擁壁で計画します。' : '40cm以下なら型枠ブロックで受けられます。', { solve: 'wall' });
      const nb = down.back.kind === 'std' ? '' : `裏側は${NAME[down.back.kind]}${mm(down.back.ext)}mmになります。`;
      add('設計GLを下げる', `${lv(down.gl)}mmへ、${mm(r.gl - down.gl)}mm下げる`, won(down), '駐車場と建物まわりが平らにつながります。', `${down.earth.out > found.earth.out ? `残土が${found.earth.out.toFixed(0)}m³から${down.earth.out.toFixed(0)}m³に増えます。` : ''}${nb}`, { mode: 'park', solve: 'found' });
      const u = r.undo || found.undo, ok = u.slope <= 5;
      add('駐車場で上げきる', `勾配なら${n1(u.slope)}%、奥行きなら${n1(u.depth)}m`, '', ok ? '建物ぎわまで斜路になります。' : '敷地に収まりません。', ok ? '2〜3%の目安を超えるので、ドアの開閉と荷物の動きを確かめます。' : '勾配で吸収できるのは、奥行き6mで3%にしても180mmまでです。', ok ? { slope: Math.ceil(u.slope * 2) / 2 } : null);
    } else if (b.kind !== 'std') {
      const h = Math.abs(input.N - found.ring), hi = b.kind === 'high';
      head = `裏側に残る${mm(b.ext)}mmは、3つの方法で受けられる`;
      lead = hi ? '裏の地面が設計GLより高い敷地です。まず、建物を離して境界で受けられるかを見ます。' : '裏の地面が造成GLより低い敷地です。基礎で受けるか、境界で受けるかを選びます。';
      add(NAME[b.kind], `${hi ? '上' : '下'}へ${mm(b.ext)}mm、長さ${n1(LB)}m`, won(found), '裏の境界ぎわまで建物を寄せられます。', hi ? '土に接する面を防水し、窓台の高さを決め直します。' : '土圧に見合う配筋と、埋め戻しの締固めが要ります。', { solve: 'found' });
      add('土留めで離す', `高さ${mm(h)}mm、あき${wall.gapB.toFixed(2)}m`, won(wall), `裏に${wall.gapB.toFixed(2)}mのあきが要ります。`, h > 400 ? '40cmを超えるので、型枠ブロックかL型擁壁で計画します。隣地の擁壁に頼る場合は安全性の確認が先です。' : '40cm以下なら型枠ブロックで受けられます。', { solve: 'wall' });
      if (hi) {
        const t = input.N + input.margin, up = g({ solve: 'found', mode: 'manual', gl: t });
        add('設計GLを上げる', `${lv(t)}mmへ、${mm(t - r.gl)}mm上げる`, won(up), '裏と平らにつながります。', `${up.front.kind === 'deep' ? `代わりに駐車場側が深基礎${mm(up.front.ext)}mmになります。` : ''}玄関は${up.entry.n}段です。`, { mode: 'manual', gl: t, solve: 'found' });
      } else {
        const can = input.drive && r.gl > r.glPark;
        add('設計GLを下げる', can ? `${lv(r.glPark)}mmまで下げられる` : 'これ以上は下げられない', '', can ? '裏の段差が小さくなります。' : '駐車場の奥から決まる下限です。', '下限を割ると、雨水が建物へ寄ります。', can ? { mode: 'park', solve: 'found' } : null);
      }
    } else {
      head = 'この条件では、受ける段差が残らない';
      lead = '駐車場側も裏側も標準基礎に収まっています。設計GLか地面の高さを動かすか、「奥へ上がる傾斜地」の場面を選ぶと、受け方の比較が出ます。';
    }
    $('ukeh').textContent = head; $('ukelead').textContent = lead;
    $('ways').hidden = !rows.length;
    $('ways').tBodies[0].innerHTML = rows.map((o, i) => `<tr class="row"><td>${o.name}</td><td><b>${o.big}</b>${o.sub}</td><td data-l="配置への影響"><span>${o.plan}</span></td><td data-l="注意点"><span>${o.note}</span></td><td>${o.act ? `<button type="button" class="btn btn-sm" id="way-${i}">3Dで見る</button>` : '<span class="no">—</span>'}</td></tr>`).join('');
    rows.forEach((o, i) => { if (o.act) $('way-' + i).addEventListener('click', () => { apply(o.act); toStage(); }); });
  }

  /* ---- 早見表 ---- */
  const QD = [5, 5.5, 6, 7, 8], QS = [1.5, 2, 3, 5];
  function buildQuick() {
    const t = $('quick');
    t.tHead.rows[0].insertAdjacentHTML('beforeend', QS.map(s => `<th scope="col">${s}%</th>`).join(''));
    t.tBodies[0].innerHTML = QD.map(d => `<tr><th scope="row">${n1(d)}m</th>${QS.map(s => `<td><button type="button" id="q-${d * 10}-${s * 10}" data-d="${d}" data-s="${s}"></button></td>`).join('')}</tr>`).join('');
    t.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (b) { apply({ drive: true, D: +b.dataset.d, slope: +b.dataset.s, curb: 0, mode: 'park' }); toStage(); }
    });
  }
  function quick() {
    for (const b of $('quick').querySelectorAll('button')) {
      const d = +b.dataset.d, s = +b.dataset.s, e = Math.round(d * s * 10);
      b.innerHTML = `${lv(e + input.margin)}<small>奥 ${lv(e)}</small>`;
      b.setAttribute('aria-label', `奥行き${n1(d)}m、勾配${s}%で設計GL ${lv(e + input.margin)}mm`);
      b.classList.toggle('on', input.drive && input.curb === 0 && input.D === d && input.slope === s);
    }
  }

  /* ---- 費用 ---- */
  let chartTimer = 0;
  function chart() {
    const sw = M.sweep(Object.assign({}, input, { solve: 'found' }));
    D.costChart($('chart'), $('ctip'), sw, r, gl => { apply({ mode: 'manual', gl, solve: 'found' }); });
    const every = [50, 100, 200, 250, 500].find(q => (sw.hi - sw.lo) / q <= 10) || 500;
    const rows = sw.points.filter(o => (o.gl - sw.lo) % every === 0 || o === sw.best);
    $('ctable').tBodies[0].innerHTML = rows.map(o => `<tr><th scope="row">${lv(o.gl)}mm${o === sw.best ? '（最小）' : ''}</th><td>${man(o.hold)}万円</td><td>${man(o.soil)}万円</td><td>${man(o.total)}万円</td></tr>`).join('');
  }

  /* ================= 描画のまとめ ================= */
  function sync() {
    for (const k of KEYS) {
      const v = k === 'gl' ? r.gl : input[k], a = $(k), b = $(k + '-n');
      a.value = v; a.style.setProperty('--p', `${(a.value - a.min) / (a.max - a.min) * 100}%`);
      if (document.activeElement !== b) b.value = v;
      a.setAttribute('aria-valuetext', k === 'D' ? `${v}m` : k === 'slope' ? `${v}%` : `${lv(v)}mm`);
    }
    for (const k of UNITS) if (document.activeElement !== $(k)) $(k).value = input[k];
    $('drive').checked = input.drive;
    $('Dl').textContent = input.drive ? '駐車の奥行き' : '道路から建物まで';
    $('slope').disabled = $('slope-n').disabled = !input.drive;
    $('slopeRow').style.opacity = input.drive ? '' : 0.45;
    $('mode-park').disabled = !input.drive;
    $('mode-park').parentNode.style.opacity = input.drive ? '' : 0.45;
    $('mode-' + input.mode).checked = true; $('solve-' + input.solve).checked = true;
    const now = C.CASES.find(c => c.input && Object.keys(c.input).every(k => c.input[k] === input[k]));
    for (const b of $('cases').querySelectorAll('button')) b.setAttribute('aria-pressed', String(!!now && b.dataset.c === now.id));
    $('undo').disabled = !history.length;
  }
  function text() {
    facts(); advice(); ways(); quick(); refreshTip();
    D.section($('drawing'), r);
    C.STEPS.forEach((s, i) => { $('live-' + i).textContent = s.live(r); });
    clearTimeout(chartTimer); chartTimer = setTimeout(chart, 80);
  }
  let queued = 0;
  function refresh() {
    r = M.compute(input); sync();
    if (queued) return;
    queued = requestAnimationFrame(() => { queued = 0; text(); if (scene && !anim) { scene.update(r); draw3d(); } });
  }

  function remember() {
    history.push(Object.assign({}, input));
    if (history.length > 60) history.shift();
  }
  /* 条件をまとめて切り替える（高さは滑らかに動かす） */
  function apply(change, o) {
    finish();
    const from = r, before = Object.assign({}, input);
    const next = Object.assign({}, input, change);
    if (!next.drive && next.mode === 'park') next.mode = 'exist';
    if (Object.keys(next).every(k => next[k] === input[k]) && !(o && o.view)) return;
    if (!(o && o.silent)) remember();
    input = next;
    r = M.compute(input);
    const to = r;
    sync(); text();
    if (!scene) return;
    const move = o && o.view ? camTween(o.view) : null;
    if (move) setView(o.view);
    animate(480, k => {
      const mid = Object.assign({}, input, { mode: 'manual', gl: mix(from.gl, to.gl, k) });
      for (const q of KEYS) if (q !== 'gl') mid[q] = mix(before[q], input[q], k);
      r = k < 1 ? M.compute(mid) : to;
      scene.update(r);
      if (move) move(k);
      draw3d();
    }, () => { r = to; if (move) scene.setView(o.view); scene.update(r); draw3d(); });
  }

  function toStage() {
    const top = innerWidth <= 1000 ? stage : $('sim');
    if (stage.getBoundingClientRect().top < -40 || stage.getBoundingClientRect().bottom > innerHeight + 200) top.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'start' });
  }

  let toastTimer = 0;
  function toast(s) {
    const t = $('toast');
    t.textContent = s; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }
  async function copy(s, ok) {
    try { await navigator.clipboard.writeText(s); toast(ok); return; } catch (e) { /* 下の方法へ */ }
    const t = document.createElement('textarea');
    t.value = s; t.style.cssText = 'position:fixed;opacity:0;top:0';
    document.body.append(t); t.select();
    let done = false;
    try { done = document.execCommand('copy'); } catch (e) { /* 何もしない */ }
    t.remove();
    toast(done ? ok : 'この環境ではコピーできませんでした');
  }
  function memo() {
    const p = r.p, e = r.entry, [vn, vv] = vol(r.earth);
    const side = (s, gap, h, len) => { const q = sideFact(s, gap, h, len); return `${q.t}${q.v ? ` ${q.v}mm` : ''}${s.kind === 'std' && !p.raise ? '' : `（${q.l}）`}`; };
    return [
      '【設計GLの検討メモ】高さは道路±0からのmm。概算・検討用',
      p.drive ? `駐車: 奥行き${n1(p.D)}m × 勾配${n1(p.slope)}% → 駐車場の奥 ${lv(r.parkEnd)}` : `車の乗り入れなし（道路から建物まで${n1(p.D)}m）`,
      `既存地盤: ${lv(p.E)}、裏の地盤: ${lv(p.N)}`,
      `設計GL: ${lv(r.gl)}（造成GL ${lv(r.ring)}）`,
      `${p.drive ? '駐車場側' : '道路側'}: ${!p.drive && r.ring > 50 ? `道路ぎわの土留め ${mm(r.ring)}mm` : side(r.front, r.gapF, r.front.drop, LF)}`,
      `裏側: ${side(r.back, r.gapB, Math.abs(p.N - r.ring), LB)}`,
      `${vn}: ${vv.toFixed(0)}m³${vv ? `（4tダンプ${r.earth.trucks}台）` : ''}`,
      `玄関まで: ${e.n + e.road}段`,
      `地盤面: ${lv(r.avg.level)}（設計GLとの差 ${lv(r.avg.diff)}）`,
      p.solve === 'std' && (r.front.kind !== 'std' || r.back.kind !== 'std') ? '段差と土の費用: 受け方が未定' : `段差と土の費用: 約${man(r.cost.total)}万円（仮の単価）`
    ].join('\n');
  }

  /* ================= 組み立て ================= */
  function build() {
    const cite = src => src.map(k => { const i = C.SOURCES.findIndex(s => s[0] === k); return `<a href="#src-${k}" aria-label="出典${i + 1}">${i + 1}</a>`; }).join('');

    $('cases').insertAdjacentHTML('beforeend', C.CASES.filter(c => c.input).map(c => `<button type="button" id="case-${c.id}" data-c="${c.id}" aria-pressed="false">${c.name}</button>`).join(''));
    $('cases').addEventListener('click', e => { const b = e.target.closest('button'); if (b) pickCase(b.dataset.c); });

    const defs = [
      ['std', '標準基礎', '', 'まわりの地面が、設計GLより100mmほど低いときの基礎です。地上に400mm以上、地中に根入れ250mm前後をとります。',
        { L: -100, R: -100, glx: 240, dims: [[100, S.top, -100, '地上 500', true], [100, -100, -350, '根入れ 250', true]] }],
      ['deep', '深基礎', 'ふかぎそ', '通常より底を深く下げた基礎です。まわりの地面が低い側で使い、根入れ250mmを保ったまま下へ伸ばします。床下の土が低い側へ流れ出すのも押さえます。',
        { L: -620, R: -100, deepL: 520, glx: 240, dims: [[158, -350, -870, '下へ 520', false, 'cdeep'], [100, S.top, -620, '地上 1,020', true], [100, -620, -870, '根入れ 250', true]] }],
      ['high', '高基礎', 'たかぎそ', '通常より立上りを高くした基礎です。まわりの地面が高い側で使い、地上400mmを保ったまま上へ伸ばします。土の湿気と土圧から木部を守ります。',
        { L: -100, R: 620, highR: 620, shift: -14, dims: [[193, S.top + 620, S.top, '上へ 620', true, 'chigh'], [222, S.top + 620, 620, '地上 400', false]] }]
    ];
    $('defs').innerHTML = defs.map(([c, t, y, b, m]) => `<div class="card">${D.mini(Object.assign({ label: t + 'の断面' }, m))}<h3><i class="${c}"></i>${t}${y ? `<small>${y}</small>` : ''}</h3><p>${b}</p></div>`).join('');

    $('steps').innerHTML = C.STEPS.map((s, i) => `<li class="card"><h3>${s.t}</h3><p>${s.b}</p><strong id="live-${i}"></strong><button type="button" class="btn btn-sm" id="step-${i}">3Dで見る</button></li>`).join('');
    C.STEPS.forEach((s, i) => $('step-' + i).addEventListener('click', () => { goStep(i); toStage(); }));
    buildQuick();

    $('caselist').innerHTML = C.CASES.map(c => `<li class="card">${D.mini(Object.assign({ label: c.name + 'の断面' }, c.mini))}<h3>${c.name}</h3><p class="need"><i class="${c.kind}"></i>${c.need}</p><p>${c.why}</p>${c.input ? `<button type="button" class="btn btn-sm" id="see-${c.id}" data-c="${c.id}">3Dで見る</button>` : ''}</li>`).join('');
    $('caselist').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { pickCase(b.dataset.c); toStage(); } });

    const groups = [...new Set(C.TIPS.map(t => t.g))];
    $('tips').innerHTML = groups.map(g => `<section class="card section"><div class="section-h"><h3 class="t">${g}</h3></div><ul class="items">${C.TIPS.filter(t => t.g === g).map(t => `<li id="tip-${t.id}"><h4>${t.t}</h4><p>${t.b}${t.src.length ? `<sup>${cite(t.src)}</sup>` : ''}</p></li>`).join('')}</ul></section>`).join('');
    const out = (url, text, label) => `<a href="${esc(url)}" target="_blank" rel="noopener"${label ? ` aria-label="${label}"` : ''}>${text}</a>`;
    const pic = (t, p) => `<figure>${out(p.url, `<img src="photos/${p.file}" width="${p.w}" height="${p.h}" alt="${esc(p.alt)}" loading="lazy">`, `${t}の写真を大きく見る`)}<figcaption>写真: ${esc(p.by)}<br>${out(p.url, 'Wikimedia Commons')}、${out(p.licUrl, p.lic)}</figcaption></figure>`;
    const list = rows => rows.map(([t, b, o = {}]) => `<dt>${t}</dt><dd${o.photo ? ' class="pic"' : ''}><span>${b}${o.src ? `<sup>${cite(o.src)}</sup>` : ''}${o.see ? out(o.see, '写真を見る', `${t}の写真を見る（Wikimedia Commons）`) : ''}</span>${o.photo ? pic(t, o.photo) : ''}</dd>`).join('');
    $('alike').innerHTML = list(C.ALIKE);
    $('events').innerHTML = list(C.EVENTS);
    $('sources').innerHTML = C.SOURCES.map(([k, t, u, b]) => `<li id="src-${k}"><a href="${esc(u)}" target="_blank" rel="noopener">${t}</a><small>${b}</small></li>`).join('');
    buildChecks();
  }

  function buildChecks() {
    const KEY = 'gl-sim-checks';
    let on = [];
    try { on = JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { on = []; }
    $('checks').innerHTML = C.CHECKS.map(([c, law], i) => `<li><label for="ck-${i}"><input type="checkbox" id="ck-${i}"${on.includes(i) ? ' checked' : ''}><span>${c}</span>${law ? '<i>申請</i>' : ''}</label></li>`).join('');
    const boxes = [...$('checks').querySelectorAll('input')];
    const count = () => {
      on = boxes.map((b, i) => (b.checked ? i : -1)).filter(i => i >= 0);
      $('ckn').textContent = `${on.length} / ${boxes.length}`;
      try { localStorage.setItem(KEY, JSON.stringify(on)); } catch (e) { /* 保存できない環境では画面だけに残す */ }
    };
    $('checks').addEventListener('change', count);
    $('ckclear').addEventListener('click', () => { boxes.forEach(b => { b.checked = false; }); count(); });
    $('ckcopy').addEventListener('click', () => copy('【配置図 高さのチェック】\n' + C.CHECKS.map(([c, law], i) => `${boxes[i].checked ? '■' : '□'} ${c}${law ? '［申請］' : ''}`).join('\n'), 'チェック表をコピーしました'));
    count();
  }

  function pickCase(id) {
    const c = C.CASES.find(q => q.id === id);
    if (!c || !c.input) return;
    tipId = null; step = -1; $('tip').hidden = true;
    apply(Object.assign({ curb: 0, margin: 100 }, c.input), { view: c.view });
  }

  /* ================= 操作 ================= */
  function bind() {
    let touched = false, last = '', at = 0;      // 履歴は動かし始めに1回だけ残す。同じ項目を続けて動かした分も1回にまとめる
    const set = (k, v) => {
      const now = performance.now();
      if (!touched && !(k === last && now - at < 1200)) { finish(); remember(); }
      touched = true; last = k; at = now;
      input = Object.assign({}, input, { [k]: v });
      if (k === 'gl') input.mode = 'manual';
      refresh();
    };
    for (const k of KEYS) {
      const a = $(k), b = $(k + '-n');
      a.addEventListener('input', () => set(k, +a.value));
      a.addEventListener('change', () => { touched = false; });
      const lim = v => Math.max(+b.min, Math.min(+b.max, v));
      b.addEventListener('input', () => { const v = parseFloat(b.value); if (isFinite(v) && v === lim(v)) set(k, v); });
      b.addEventListener('change', () => { const v = parseFloat(b.value); if (isFinite(v)) set(k, lim(v)); touched = false; b.value = k === 'gl' ? r.gl : input[k]; });
    }
    for (const k of UNITS) $(k).addEventListener('input', () => { const v = parseFloat($(k).value); if (isFinite(v) && v >= 0) set(k, v); });
    for (const k of UNITS) $(k).addEventListener('change', () => { touched = false; sync(); });
    $('drive').addEventListener('change', e => apply({ drive: e.target.checked, D: e.target.checked ? Math.max(6, input.D) : 3 }));
    for (const q of document.querySelectorAll('input[name=mode]')) q.addEventListener('change', () => apply({ mode: q.value, gl: r.gl }));
    for (const q of document.querySelectorAll('input[name=solve]')) q.addEventListener('change', () => apply({ solve: q.value }));
    $('undo').addEventListener('click', () => { last = ''; const h = history.pop(); if (h) apply(h, { silent: true }); sync(); });
    $('reset').addEventListener('click', () => { closeTip(); apply(Object.assign({}, M.DEFAULTS), { view: 'main' }); });
    $('copy').addEventListener('click', () => copy(memo(), '結果をコピーしました'));

    for (const b of $('views').children) b.addEventListener('click', () => fly(b.dataset.view));
    const toggle = (id, fn) => $(id).addEventListener('click', () => { const on = $(id).getAttribute('aria-pressed') !== 'true'; $(id).setAttribute('aria-pressed', String(on)); fn(on); if (scene) { finish(); scene.update(r); draw3d(); } });
    toggle('ghost', on => { ghost = on; if (scene) scene.show({ ghost }); });
    toggle('house', on => { bare = on; if (scene) scene.show({ house: !bare }); });
    const zoom = k => { if (scene) { finish(); scene.zoomBy(k); draw3d(); } };
    $('zin').addEventListener('click', () => zoom(0.85)); $('zout').addEventListener('click', () => zoom(1 / 0.85));

    $('tour').addEventListener('click', () => goStep(0));
    $('tipx').addEventListener('click', closeTip);
    $('prev').addEventListener('click', () => goStep(Math.max(0, step - 1)));
    $('next').addEventListener('click', () => (step >= C.STEPS.length - 1 ? closeTip() : goStep(step + 1)));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('tip').hidden) closeTip(); });

    /* 回転と拡大 */
    const fingers = new Map();
    let gap = 0;
    const spin = (dx, dy) => {
      if (!scene) return;
      finish(); scene.setView(null); setView(null);
      scene.cam.az -= dx; scene.cam.el = Math.max(2, Math.min(88.5, scene.cam.el + dy));
      draw3d();
    };
    canvas.addEventListener('pointerdown', e => { fingers.set(e.pointerId, e); gap = 0; try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* 合成イベント */ } });
    canvas.addEventListener('pointermove', e => {
      const was = fingers.get(e.pointerId);
      if (!was) return;
      fingers.set(e.pointerId, e);
      if (fingers.size === 1) spin((e.clientX - was.clientX) * 0.32, (e.clientY - was.clientY) * (e.pointerType === 'touch' ? 0.12 : 0.28));
      else {
        const [a, b] = [...fingers.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        if (gap) zoom(gap / d);
        gap = d;
      }
    });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(t, e => { fingers.delete(e.pointerId); gap = 0; });
    canvas.addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.004)); } }, { passive: false });
    canvas.addEventListener('keydown', e => {
      const m = { ArrowLeft: [-7, 0], ArrowRight: [7, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[e.key];
      if (m) { e.preventDefault(); spin(...m); } else if (e.key === '+' || e.key === ';') zoom(0.85); else if (e.key === '-') zoom(1 / 0.85);
    });
  }

  function start3d() {
    try {
      if (!window.THREE) throw new Error('three.js を読み込めない');
      scene = window.GLScene.create(canvas);
    } catch (e) {
      scene = null; $('nogl').hidden = false;
      for (const s of ['dock', 'tour', 'cv']) $(s).hidden = true;
      $('wait').hidden = true;
      return;
    }
    const size = () => { const w = stage.clientWidth, h = stage.clientHeight; if (w && h) { scene.resize(w, h); draw3d(); } };
    scene.show({ ghost, house: !bare });
    scene.resize(stage.clientWidth || 1, stage.clientHeight || 1);
    scene.update(r);
    scene.setView(view || 'main');
    draw3d();
    new ResizeObserver(size).observe(stage);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { for (const e of pool.values()) e.text = ''; draw3d(); });
    $('wait').hidden = true;
  }

  /* 上部バー：いま読んでいる項目に下線を付ける */
  function spy() {
    const links = [...document.querySelectorAll('#nav a')];
    const mark = id => links.forEach(a => {
      const on = a.hash === '#' + id;
      a.classList.toggle('active', on);
      if (on) { a.setAttribute('aria-current', 'true'); $('nav').scrollLeft = a.offsetLeft - $('nav').offsetLeft - 60; } else a.removeAttribute('aria-current');
    });
    const seen = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) mark(e.target.id); }, { rootMargin: '-25% 0px -70% 0px' });
    for (const s of [$('sim'), ...links.map(a => document.querySelector(a.hash))]) seen.observe(s);
  }

  function start(saved) {
    if (saved && saved.input) { Object.assign(input, saved.input); view = saved.view || 'main'; }
    r = M.compute(input);
    build(); bind(); sync(); text();
    let w = 0;
    new ResizeObserver(() => { const n = $('drawing').clientWidth; if (n !== w) { w = n; D.section($('drawing'), r); chart(); } }).observe($('drawing'));
    start3d(); spy();
  }

  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => ({ input, view }));
  if (hot && hot.ready) hot.ready(start); else start(hot && hot.data);
})();
