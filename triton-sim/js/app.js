// app.js — 画面の操作と計算。3Dは stage.js / truck.js、金額や文章は data.js
import * as D from './data.js';
import { detail } from './mesh.js';
import { PHOTOS, RIVAL_PHOTOS } from './photos.js';

const $ = (q, el = document) => el.querySelector(q), $$ = (q, el = document) => [...el.querySelectorAll(q)], yen = n => Math.round(n).toLocaleString('ja-JP'), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const KEY = 'triton-sim-1', still = matchMedia('(prefers-reduced-motion: reduce)').matches;

const S = { mode: 'cmp', cmp: 'year', year: 'after', gradeB: 'GSR', colB: 'M14', colA: 'M14', link: true, col2: 'W85', parts: [], tyre: 'ht18', wheel: 'stock', wcol: 'black', lift: 'none', extras: [], tab: 'look',
  light: false, night: false, gate: false, xray: false, angle: false, space: '', own: { d: 5.5, w: 3.0, h: 0 }, load: 'none', n: 1, checks: [],
  est: { base: 'list', own: 5250000, aft: 0, off: 0, trade: 0, fee: 60000, month: 0, down: 600000, rate: 4.9, times: 60, left: 0 }, cost: { km: 10000, fuel: 165, eco: 10.15, ins: 100000, shaken: 40000, wear: 50000, park: 0 } };
S.mail = ''; // 手直しした問い合わせ文（空なら自動で作る）
S.mailFor = ''; // 手直しした時点の仕様（あとで仕様が変わったら知らせる）
const narrow = matchMedia('(max-width: 1020px)'), flat = matchMedia('(max-width: 1020px) and (orientation: landscape) and (max-height: 520px)'), stacked = () => narrow.matches && !flat.matches; // flat: スマホの横向き（3Dと操作を左右に並べる）
let stage = null, Sim = null; const thisMonth = () => new Date().getMonth() + 1;

// ================= 仕様の組み立て =================
const grade = y => D.GRADES[y][y === 'after' ? 'GSR' : S.gradeB], colorOf = y => { const c = y === 'after' ? S.colA : S.colB, g = grade(y); return c in g.colors ? c : Object.keys(g.colors)[0]; };
const part = id => D.PARTS.find(p => p.id === id), tyreOf = () => D.TYRE.find(t => t.id === S.tyre), liftOf = () => D.LIFT.find(l => l.id === S.lift), BEDP = ['sports', 'soft', 'hard', 'canopy', 'bedrack', 'tent'];
const usable = y => S.parts.filter(id => { const p = part(id); return p && (!p.only || p.only.includes(grade(y).model)); }), strips = y => grade(y).styling && usable(y).some(id => BEDP.includes(id));
function config(y, { stock = false, color } = {}) {
  const g = grade(y), T = stock ? D.TYRE[0] : tyreOf(), L = stock ? D.LIFT[0] : liftOf(), w = stock ? 'stock' : S.wheel;
  return { year: y, grade: g.model, color: D.COLORS[color || colorOf(y)], tyre: T.id, wheel: w, wheelColor: w === 'stock' ? (g.model === 'GLS' ? 'machined' : 'black') : S.wcol, liftF: L.f, liftR: L.r, styling: g.styling && (stock || !strips(y)), parts: new Set(stock ? [] : usable(y)) };
}
function price(y, { stock = false, color } = {}) { // 価格の分かるものを足し、分からないものは ask に入れる
  const g = grade(y), c = color || colorOf(y), rows = [[`${y === 'after' ? '改良後' : '改良前'} ${g.label}`, g.price]], ask = [], ps = stock ? [] : usable(y); if (g.colors[c]) rows.push([`色 ${D.COLORS[c].short}`, g.colors[c]]);
  let acc = 0, n = 0; const add = (name, v) => { if (v) { rows.push([name, v]); acc += v; n++; } else ask.push(name); };
  if (!stock) {
    const L = liftOf(); if (L.price) add(`車高アップ ${L.maker}`, L.price); if (S.tyre !== 'ht18') ask.push(tyreOf().name); if (S.wheel !== 'stock') ask.push(`ホイール ${D.WHEEL.find(w => w.id === S.wheel).name}`);
    const pack = D.PACK.ids.every(i => ps.includes(i)); if (pack) add(D.PACK.name + '（3点セット）', D.PACK.price);
    for (const id of ps) { if (pack && D.PACK.ids.includes(id)) continue; const p = part(id); add(p.name, p.priceWith && ps.includes(p.priceWith[0]) ? p.priceWith[1] : p.price); }
    if (strips(y)) ask.push('スタイリングバーの取り外し'); for (const id of S.extras) { const e = D.EXTRAS.find(x => x.id === id); if (e) add(e.name, e.price); }
  }
  return { rows, ask, acc, n, total: rows.reduce((a, r) => a + r[1], 0) };
}
const single = () => S.mode === 'cmp' ? S.year : S.mode; // 色・カスタムの対象になる年式
function sides() { // [左, 右]
  if (S.mode === 'cmp' && S.cmp === 'color') return [{ y: S.year, o: { color: S.col2 } }, { y: S.year, o: {} }];
  if (S.mode === 'cmp' && S.cmp === 'custom') return [{ y: S.year, o: { stock: true } }, { y: S.year, o: {} }];
  return [{ y: 'before', o: {} }, { y: 'after', o: {} }];
}

// ================= 設定どうしのつじつま合わせ（どの操作のあとも必ず通る） =================
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k), afterCols = D.GRADES.after.GSR.colors;
const clash = id => id === 'none' ? [] : ['soft', 'hard', 'canopy', ...(id === 'bike' ? ['bedrack'] : [])]; // その荷物と同時に使えない荷台パーツ
const forced = () => S.load !== 'none' && !!Sim?.cargoCheck(S.load, S.n)?.open; // 荷物が長くて扉を閉められない
const missing = y => S.parts.filter(i => !usable(y).includes(i)).map(i => part(i).name); // 選んであるが、その車には付かないもの
function normalize() {
  if (!['before', 'cmp', 'after'].includes(S.mode)) S.mode = 'cmp'; if (!['year', 'color', 'custom'].includes(S.cmp)) S.cmp = 'year'; if (S.mode !== 'cmp') S.year = S.mode; else if (S.year !== 'before') S.year = 'after';
  if (!has(D.GRADES.before, S.gradeB)) S.gradeB = 'GSR'; if (!tabList().some(t => t[0] === S.tab)) S.tab = 'look';
  const b = grade('before').colors; if (!has(afterCols, S.colA)) S.colA = 'M14'; if (S.link && has(b, S.colA)) S.colB = S.colA; else if (!has(b, S.colB)) S.colB = Object.keys(b)[0];
  const g = grade(S.year).colors, c = colorOf(S.year); if (!has(g, S.col2) || S.col2 === c) S.col2 = Object.keys(g).find(k => k !== c);
  if (!tyreOf()) S.tyre = 'ht18'; if (!liftOf()) S.lift = 'none'; if (!D.WHEEL.some(w => w.id === S.wheel)) S.wheel = 'stock'; if (!D.WHEELCOL.some(w => w.id === S.wcol)) S.wcol = 'black'; if (S.wheel === 'stock' && tyreOf().wheel !== 'stock') S.wheel = tyreOf().wheel;
  const c1 = D.CARGO.find(x => x.id === S.load); if (!c1) S.load = 'none'; S.n = clamp(Math.round(S.n) || 1, 1, c1?.max || 1);
  const ok = []; for (const id of S.parts) { const p = part(id); if (p && !ok.includes(id) && !ok.some(i => p.x?.includes(i) || part(i).x?.includes(id)) && !clash(S.load).includes(id)) ok.push(id); } S.parts = ok.filter(id => !part(id).needs || ok.includes(part(id).needs));
  S.extras = S.extras.filter((id, i, a) => D.EXTRAS.some(e => e.id === id) && a.indexOf(id) === i); if (S.space && !spaceNow()) S.space = ''; if (S.space) S.angle = false; for (const [k, a, z] of OWN) S.own[k] = clamp(+S.own[k] || 0, a, z);
}
// お知らせ: 1回の操作で起きたことをまとめて出す。勝手に外したものがあるときは「元に戻す」も出す
const KEEP = ['mode', 'cmp', 'year', 'gradeB', 'colA', 'colB', 'col2', 'link', 'parts', 'extras', 'tyre', 'wheel', 'wcol', 'lift', 'load', 'n', 'xray', 'gate', 'space', 'angle'];
let notes = [], undo = null, prev = null, lastMiss = '';
const mark = () => { notes = []; undo = null; prev = structuredClone(Object.fromEntries(KEEP.map(k => [k, S[k]]))); }, note = (m, back) => { notes.push(m); if (back) undo = prev; };
function tell() {
  const m = missing(single()).join('・'); if (m && m !== lastMiss) note(`${single() === 'after' ? '改良後' : '改良前'} ${grade(single()).label}には「${m}」が付かないので、外して計算します`); lastMiss = m;
  if (notes.length) say(notes.join('。'), undo); else hush(); notes = []; undo = null;
}

// ================= 3Dへ反映 =================
let lastSpace = '', lastLoad = '';
function sync3D() {
  normalize(); const sd = sides(), act = sd[S.mode === 'before' ? 0 : 1], C = config(act.y, act.o).color, root = document.documentElement.style; root.setProperty('--field', C.bg); root.setProperty('--fink', C.ink);
  if (!stage) return; const ps = usable(single()), T = tyreOf(), rise = T.dia / 2000 + Math.max(liftOf().f, liftOf().r); stage.extraTop = ps.includes('tent') ? .1 : ps.some(p => p === 'roofrack' || p === 'lightbar') ? .07 : 0;
  sd.forEach((s, i) => stage.setTruck(i, config(s.y, s.o)));
  const sp = spaceNow(), k1 = JSON.stringify([sp, S.angle, S.angle && [S.tyre, S.lift, S.gradeB, single()]]); if (k1 !== lastSpace) { lastSpace = k1; const g = sp ? Sim.garage(sp) : S.angle ? Sim.angleLines(Sim.angles(grade(single()).model, S.tyre, S.lift)) : null; stage.setOverlay(g); refit(); }
  const k2 = S.load + S.n; if (k2 !== lastLoad) { lastLoad = k2; stage.setLoad(S.load === 'none' ? null : Sim.cargo(S.load, S.n)); }
  stage.setLights(S.light); if (stage.isX !== S.xray) { stage.isX = S.xray; stage.setXray(S.xray); } if (stage.wantNight !== S.night) { stage.wantNight = S.night; stage.setNight(S.night); } const gate = S.gate || forced(); stage.tail = S.load === 'bike' ? 3.46 : gate ? 3.26 : 0; if (stage.wantGate !== gate) { stage.wantGate = gate; stage.setGate(gate); }
  labels(rise); caps(); pads();
}
function refit() { if (stage) { stage.fit(); stage.invalidate(); } }
function pads(now) { const a = stacked(), sh = a && sheet ? $('#sheet').offsetHeight : 0, c = S.mode === 'cmp'; $('#sim').style.setProperty('--sb', sh + 'px'); if (stage) stage.setPad(a ? { t: 56, b: sh + 50, l: 2, r: 2, far: .75 } : stage.w < 700 || narrow.matches ? { t: 54, b: 40, l: 8, r: 8 } : { t: c ? 122 : 78, b: 118, l: 26, r: 26 }, now); }
const pull = () => { // 引き出しのつまみ: 指についてきて、下へ払うと閉じる
  const h = $('#shut'), s = $('#sheet'); let y = 0, d = 0, t = 0, on = false, moved = false; const put = v => { s.style.transform = v ? `translateY(${v}px)` : ''; s.style.clipPath = v ? `inset(0 0 ${v}px 0)` : ''; };
  h.addEventListener('pointerdown', e => { on = true; moved = false; y = e.clientY; d = 0; t = e.timeStamp; h.setPointerCapture(e.pointerId); }); h.addEventListener('pointermove', e => { if (!on) return; d = Math.max(0, e.clientY - y); if (d > 5 && !moved) { moved = true; s.style.transition = 'none'; } if (moved) put(d); });
  const end = e => { if (!on) return; on = false; if (!moved) return; s.style.transition = ''; if (e.type === 'pointerup' && (d > s.offsetHeight * .3 || d / Math.max(1, e.timeStamp - t) > .35)) setSheet(false); s.offsetHeight; put(0); }; for (const n of ['pointerup', 'pointercancel']) h.addEventListener(n, end);
  h.addEventListener('click', () => { if (!moved) setSheet(false); moved = false; });
};
let sheet = false; // 下から出る引き出し（縦画面のスマホだけ）
function setSheet(on, now) { sheet = on; $('#sim').classList.toggle('open', on); tabState(); pads(now); }
const tabState = () => { for (const b of $$('#tabs button')) { const on = b.dataset.tab === S.tab; b.setAttribute('aria-selected', on && (sheet || !stacked())); b.tabIndex = on ? 0 : -1; } $('#sheet').dataset.tab = S.tab; };
function caps() {
  const [a, b] = sides(), txt = (s, tag) => { const p = price(s.y, s.o), g = grade(s.y), c = D.COLORS[s.o.color || colorOf(s.y)]; const y = s.y === 'after' ? '改良後' : '改良前', lb = stacked() ? tag || (S.mode === 'cmp' && S.cmp === 'year' ? y : '') : `${tag || y} ${g.short || g.label}`; return { c, h: `${lb ? `<b>${lb}</b>` : ''}<em>${yen(p.total)}<small>円${p.ask.length ? '<i class="wide">＋要見積り</i><i class="slim">＋α</i>' : ''}</small></em><span>${c.short}</span>` }; };
  const L = $('#capL'), R = $('#capR'), cm = S.mode === 'cmp', cu = cm && S.cmp === 'custom'; const put = (el, q) => { el.innerHTML = q ? q.h : ''; if (q) el.style.setProperty('--c', S.night ? '#ffffff' : q.c.ink); };
  put(L, S.mode === 'after' ? txt(b) : txt(a, cu ? 'ノーマル' : '')); put(R, cm ? txt(b, cu ? 'カスタム' : '') : null);
}
function labels(rise) {
  const act = S.mode === 'before' ? 'before' : S.mode === 'after' ? 'after' : S.year, l = []; if (S.xray) { if (act === 'after') l.push([[2.08, .62 + rise, 0], 'ダンパー 前'], [[-2.62, .7 + rise, 0], 'ダンパー 後']); l.push([[-1.45, .86 + rise, -.5], 'ショック']); }
  else if (S.angle && Sim) { const A = Sim.angles(grade(act).model, S.tyre, S.lift); l.push([[3.05, .42, 1.02], `登り ${A.front.deg}°`], [[-3.0, .36, 1.02], `降り ${A.rear.deg}°`]); } else if (spaceNow()) { const s = spaceNow(), x = -2.86 + s.d; l.push([[x, .06, 0], `奥行 ${s.d.toFixed(2)}m`]); }
  const box = $('#labels'); box.innerHTML = l.map(q => `<span>${q[1]}</span>`).join(''); stage.labels = l.map((q, i) => ({ p: q[0], el: box.children[i] })); stage.invalidate();
}
function setMode(m, dur) {
  const was = S.mode; S.mode = m; $('#cmpseg').hidden = m !== 'cmp'; const w = $('#wipe'); w.hidden = m !== 'cmp'; sync3D(); if (stage) { const to = m === 'before' ? 1 : m === 'after' ? 0 : .5; stage.wipe(to, dur ?? (was === m ? .4 : .75)); } ui(); if (S.xray && was !== m) tellX(); else tell();
}
const [say, hush] = (() => { let t; const off = () => { clearTimeout(t); $('#toast').classList.remove('on', 'act'); };
  return [(m, back) => { const e = $('#toast'); e.textContent = m; if (back) { const b = document.createElement('button'); b.type = 'button'; b.textContent = '元に戻す'; b.onclick = () => { Object.assign(S, structuredClone(back)); lastMiss = missing(single()).join('・'); off(); setMode(S.mode); }; e.append(b); } e.classList.toggle('act', !!back); e.classList.add('on'); clearTimeout(t); t = setTimeout(off, back ? 9000 : 4200); }, off]; })();
const tellX = () => say(single() === 'before' ? '改良前の足まわり。改良後はフレームの前後にダンパーが付く' : '赤が改良で変わった部品。ダンパーの位置はおよそ');
let viewNow = 'front34', from = null; // from: 「透かす」「荷台の扉」で移る前の向き
const visit = (on, v) => { if (on) { if (viewNow !== v) from = viewNow; look(v); } else { if (from && viewNow === v) look(from); from = null; } };
function look(v) { if (stage) stage.goto(v, { flip: S.mode === 'cmp' && S.cmp === 'custom' }); } // カスタム比較では荷台を右（カスタム側）に見せる

// ================= 操作パネル =================
const TABS = [['view', '見る'], ['look', '色'], ['foot', '足まわり'], ['ext', '外装'], ['bed', '荷台'], ['use', '<span class="wide">置く・</span>積む']], tabList = () => TABS.filter(t => t[0] !== 'view' || narrow.matches);
const OWN = [['d', 3, 9], ['w', 1.5, 6], ['h', 0, 5]]; // 自分で入力する車庫の範囲
const VIEWBTN = [['front34', '前ななめ'], ['side', '横'], ['rear34', '後ろななめ'], ['front', '正面'], ['bed', '荷台'], ['top', '真上']], ACTS = [['light', 'ライト'], ['night', '夜'], ['gate', '荷台の扉'], ['xray', '透かす'], ['photo', '画像']];
const opt = (type, name, val, on, title, p, note = '', tag = '') => `<label class="opt"><input type="${type}" name="${name}" value="${val}" ${on ? 'checked' : ''}><b>${title}</b>${p}${note || tag ? `<span class="n">${tag ? `<i class="tag" style="font-style:normal">${tag}</i>` : ''}${note}</span>` : ''}</label>`;
const pr = (v, zero = '') => v ? `<span class="p">+${yen(v)}円</span>` : `<span class="p q">${zero}</span>`, swatch = (name, ids, sel, g) => `<div class="sw" role="radiogroup">${ids.map(id => { const c = D.COLORS[id]; return `<label><input type="radio" name="${name}" value="${id}" ${id === sel ? 'checked' : ''}><i style="background:${c.hex};--b:${c.bg}"></i>${c.short}<small>${g.colors[id] ? '+' + yen(g.colors[id]) + '円' : '追加なし'}</small></label>`; }).join('')}</div>`;
const PRESET = [ // 組み合わせ例
  { t: '林道', d: { lift: 'both', tyre: 'at17', wheel: 'six', wcol: 'bronze', parts: ['skidbar', 'skid', 'flapRed'] } }, { t: 'キャンプ', d: { lift: 'front', tyre: 'at18', wheel: 'stock', wcol: 'black', parts: ['bedrack', 'tent', 'visor'] } },
  { t: '仕事', d: { lift: 'none', tyre: 'ht18', wheel: 'stock', wcol: 'black', parts: ['canopy', 'hitch', 'doorG', 'visor'] } }, { t: '純正でまとめる', d: { lift: 'none', tyre: 'ht18', wheel: 'stock', wcol: 'black', parts: ['archWide', 'doorG', 'fuelG', 'sports'] } } ];
const same = d => ['lift', 'tyre', 'wheel'].every(k => S[k] === d[k]) && (d.wheel === 'stock' || S.wcol === d.wcol) && S.parts.length === d.parts.length && d.parts.every(i => S.parts.includes(i));
const res = r => `<div class="res">${r.map(q => `<div class="m${q.ok}"><i>${['×', '△', '○'][q.ok]}</i><b>${q.k}</b><span>${q.v}</span></div>`).join('')}</div>`;
const fitres = () => { const sp = spaceNow(); return sp && Sim ? res(Sim.garageCheck(sp, grade(single()).model, tyreOf().dia / 2000 + Math.max(liftOf().f, liftOf().r) + (stage?.extraTop || 0))) : ''; };
function panel() {
  const y = single(), g = grade(y), C = S.mode === 'cmp' && S.cmp === 'color', both = S.mode === 'cmp' && S.cmp === 'year'; let h = '';
  if (S.mode === 'cmp' && (narrow.matches ? !both && S.tab === 'view' : !both || S.tab === 'foot' || S.tab === 'use')) h += `<div class="pick2" role="radiogroup" aria-label="どちらの車か">${(both ? [['before', '改良前で計算'], ['after', '改良後で計算']] : [['before', '改良前で比べる'], ['after', '改良後で比べる']]).map(([k, t]) => `<label><input type="radio" name="cyear" value="${k}" ${y === k ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>`;
  if (S.tab === 'look') {
    let gr = ''; if (y === 'before' || both) gr += `<div class="grp"><h3>改良前のグレード</h3><div class="opts" role="radiogroup">${Object.entries(D.GRADES.before).map(([k, q]) => opt('radio', 'gradeB', k, S.gradeB === k, q.label, `<span class="p">${yen(q.price)}円</span>`, q.note)).join('')}</div></div>`;
    if (y === 'after' || both) gr += `<div class="grp"><h3>改良後のグレード</h3><div class="opts"><div class="opt" style="cursor:default;grid-template-columns:1fr auto"><b>GSR</b><span class="p">${yen(D.GRADES.after.GSR.price)}円</span><span class="n" style="grid-column:1/-1">${D.GRADES.after.GSR.note}</span></div></div></div>`;
    if (both) { h += `<div class="grp"><h3>色 <small>右側の色は背景</small></h3><label class="opt" style="border-top:1px solid var(--line)"><input type="checkbox" name="link" ${S.link ? 'checked' : ''}><b>左右を同じ色にする</b>${S.link && colorOf('before') !== colorOf('after') ? `<span class="n">改良前 ${grade('before').label}に${D.COLORS[colorOf('after')].short}は無いので、左は${D.COLORS[colorOf('before')].short}です。</span>` : ''}</label>${S.link ? '<div style="height:14px"></div>' + swatch('colA', Object.keys(D.GRADES.after.GSR.colors), colorOf('after'), D.GRADES.after.GSR) : ''}</div>`; if (!S.link) h += `<div class="grp"><h3>左 改良前の色</h3>${swatch('colB', Object.keys(grade('before').colors), colorOf('before'), grade('before'))}</div><div class="grp"><h3>右 改良後の色</h3>${swatch('colA', Object.keys(D.GRADES.after.GSR.colors), colorOf('after'), D.GRADES.after.GSR)}</div>`; }
    else if (C) h += `<div class="grp"><h3>左の色</h3>${swatch('col2', Object.keys(g.colors), S.col2, g)}</div><div class="grp"><h3>右の色</h3>${swatch(y === 'after' ? 'colA' : 'colB', Object.keys(g.colors), colorOf(y), g)}</div>`;
    else h += `<div class="grp"><h3 class="dup">色 <small>右側の色は背景</small></h3>${swatch(y === 'after' ? 'colA' : 'colB', Object.keys(g.colors), colorOf(y), g)}${y === 'after' ? '<p>シルバー・赤・青は、改良前のGLSで選べます。</p>' : ''}</div>`;
    h += gr;
  }
  if (S.tab === 'foot') {
    const A = Sim ? Sim.angles(g.model, S.tyre, S.lift) : null;
    h += `<div class="grp"><h3>車高</h3><div class="opts" role="radiogroup">${D.LIFT.map(l => opt('radio', 'lift', l.id, S.lift === l.id, l.name.replace(/\+/g, '\u2060+') + (l.maker ? `<wbr><small>${l.maker}</small>` : ''), pr(l.price, l.id === 'none' ? '標準' : ''), l.note)).join('')}</div></div>`;
    h += `<div class="grp"><h3>タイヤ</h3><div class="opts" role="radiogroup">${D.TYRE.map(t => opt('radio', 'tyre', t.id, S.tyre === t.id, `${t.name}<small>${t.size}</small>`, pr(0, t.id === 'ht18' ? '標準' : '要見積り'), t.note)).join('')}</div></div>`;
    h += `<div class="grp"><h3>ホイール</h3><div class="opts" role="radiogroup">${D.WHEEL.map(w => opt('radio', 'wheel', w.id, S.wheel === w.id, w.name, pr(0, w.id === 'stock' ? '標準' : '要見積り'))).join('')}</div></div>`;
    if (S.wheel !== 'stock') h += `<div class="grp"><h3>ホイールの色</h3><div class="sw dots" role="radiogroup">${D.WHEELCOL.map(c => `<label><input type="radio" name="wcol" value="${c.id}" ${S.wcol === c.id ? 'checked' : ''}><i style="background:${c.c}"></i>${c.name}</label>`).join('')}</div><p>1ナンバーはJWL-T刻印のあるホイールが必要です。</p></div>`;
    if (A) h += `<div class="grp"><h3>坂と段差</h3><div class="angs"><div>登り始め<b>${A.front.deg}°</b><small>標準 ${A.front.base}°</small></div><div>降り終わり<b>${A.rear.deg}°</b><small>標準 ${A.rear.base}°</small></div><div>最低地上高<b>${Math.round(A.ground)}<small>mm</small></b><small>標準 220mm</small></div></div><label class="opt"><input type="checkbox" name="angle" ${S.angle ? 'checked' : ''}><b>角度の線を3Dに出す</b></label><p>標準は公表値。変えたあとの値は、タイヤ径と車高から計算した目安です。</p></div>`;
  }
  if (S.tab === 'ext' || S.tab === 'bed') {
    if (S.tab === 'ext') h += `<div class="grp"><h3>組み合わせ例</h3><div class="packs">${PRESET.map((p, i) => `<button class="btn ghost mini" type="button" data-preset="${i}" aria-pressed="${same(p.d)}">${p.t}</button>`).join('')}<button class="btn ghost mini" type="button" data-preset="x">ノーマルに戻す</button></div></div>`;
    const list = D.PARTS.filter(p => p.g === S.tab && (!p.only || p.only.includes(g.model) || (both && ['before', 'after'].some(k => p.only.includes(grade(k).model)))));
    const side = p => { const no = both && p.only ? ['before', 'after'].filter(k => !p.only.includes(grade(k).model)) : []; return no.length ? `${no[0] === 'before' ? '左の改良前' : '右の改良後'} ${grade(no[0]).label}には付かない。` : ''; };
    h += `<div class="grp"><h3>${S.tab === 'ext' ? '外装のパーツ' : '荷台のパーツ'} <small>純正は工賃込み</small></h3><div class="opts">${list.map(p => opt('checkbox', 'part', p.id, S.parts.includes(p.id), `${p.name}<small>${p.maker}</small>`, p.price ? pr(p.priceWith && S.parts.includes(p.priceWith[0]) ? p.priceWith[1] : p.price) : pr(0, '要見積り'), side(p) + (p.note || ''), p.law === 'need' ? '届け出が必要' : p.law === 'ask' ? '取付前に要確認' : '')).join('')}</div>${S.tab === 'ext' && list.some(p => p.id === 'archWide') ? '<p>ホイールアーチモール、サイドドア、フューエルリッドの3点を選ぶと、セット価格293,700円で計算します。</p>' : S.tab === 'bed' && g.styling ? '<p>スタイリングバー付きの改良前GSRに荷台パーツを付けるときは、バーを外した姿で表示します。適合は販売店で確認してください。</p>' : ''}</div>`;
    if (S.tab === 'bed') h += `<div class="grp"><h3>見た目に出ない純正用品</h3><div class="opts">${D.EXTRAS.map(e => opt('checkbox', 'extra', e.id, S.extras.includes(e.id), e.name, pr(e.price))).join('')}</div></div>`;
  }
  if (S.tab === 'use') {
    const c = D.CARGO.find(x => x.id === S.load), ck = Sim?.cargoCheck(S.load, S.n);
    const own = `<div class="trio">${OWN.map(([k, a, b], i) => [k, ['奥行', '幅', '高さ'][i], a, b]).map(([k, t, a, b]) => `<label class="f">${t}<span><input type="number" inputmode="decimal" step="0.05" min="${a}" max="${b}" data-own="${k}" value="${S.own[k]}"><u>m</u></span></label>`).join('')}</div><p>高さは、屋根がなければ0に。</p>`;
    const fit = `<div id="fitres">${fitres()}</div>`, spec = s => s.id === 'own' ? '' : `<small>${s.d.toFixed(1)}×${s.w.toFixed(2).replace(/0$/, '')}${s.h ? '×高さ' + s.h : ''}m</small>`;
    h += `<div class="grp"><h3>車庫や駐車枠に入るか</h3><div class="opts" role="radiogroup">${opt('radio', 'space', '', !S.space, '表示しない', '')}${D.SPACES.map(s => opt('radio', 'space', s.id, S.space === s.id, s.name + spec(s), '', s.id === S.space && s.src ? s.src : '') + (s.id === S.space ? `<div class="sub">${s.id === 'own' ? own : ''}${fit}</div>` : '')).join('')}</div></div>`;
    const step = c && c.max > 1 ? `<div class="step"><button type="button" data-n="-1" aria-label="減らす" aria-disabled="${S.n <= 1}">−</button><output>${S.n}<small>${c.unit}</small></output><button type="button" data-n="1" aria-label="増やす" aria-disabled="${S.n >= c.max}">＋</button></div>` : '';
    h += `<div class="grp"><h3>荷台に積んでみる <small>最大500kg</small></h3><div class="opts" role="radiogroup">${D.CARGO.map(x => opt('radio', 'load', x.id, S.load === x.id, x.name, '', S.load === x.id ? x.note || '' : '') + (S.load === x.id && ck ? `<div class="sub">${step}${res(ck.r)}</div>` : '')).join('')}</div></div>`;
  }
  const el = $('#tabp'), f = document.activeElement, keep = f && el.contains(f) ? [f.name, f.value, f.dataset.own, f.dataset.n, f.dataset.preset] : null; el.innerHTML = h; el.setAttribute('aria-labelledby', 'tab-' + S.tab);
  if (keep) { const t = $$('input,button', el).find(e => keep[2] ? e.dataset.own === keep[2] : keep[3] ? e.dataset.n === keep[3] : keep[4] ? e.dataset.preset === keep[4] : e.name && e.name === keep[0] && e.value === keep[1]); t?.focus({ preventScroll: true }); }
}
const spaceNow = () => S.space === 'own' ? { ...S.own } : D.SPACES.find(s => s.id === S.space) || null;

function ui() {
  for (const r of $$('input[name=mode]')) r.checked = r.value === S.mode; for (const r of $$('input[name=cmp]')) r.checked = r.value === S.cmp;
  tabState(); for (const b of $$('#acts [data-act]')) if (b.dataset.act !== 'photo') b.setAttribute('aria-pressed', b.dataset.act === 'gate' ? S.gate || forced() : !!S[b.dataset.act]);
  for (const r of $$('input[name=eyear]')) { r.checked = r.value === single(); r.nextElementSibling.textContent = `${r.value === 'after' ? '改良後' : '改良前'} ${grade(r.value).short || grade(r.value).label}`; }
  panel(); bill(); save();
}
const update = () => { sync3D(); ui(); tell(); };

function pick(name, val, on) { // 選んだものを入れる。細かなつじつまは normalize が合わせる
  const cc = S.mode === 'cmp' && S.cmp === 'color', solid = () => { if (S.xray) { S.xray = false; from = null; note('「透かす」を解除しました'); } }; // 透かしたままだと色や外装が見えない
  if (name === 'cyear') S.year = val;
  else if (name === 'gradeB') { S.gradeB = val; if (S.link && has(grade('before').colors, S.colA)) S.colB = S.colA; }
  else if (name === 'colA' || name === 'colB' || name === 'col2') {
    solid(); const old = colorOf(S.year); if (cc && name === 'col2' && val === old) name = S.year === 'after' ? 'colA' : 'colB', val = S.col2, S.col2 = old; else if (cc && name !== 'col2' && val === S.col2) S.col2 = old; // 左右が同じ色になるときは入れ替える
    S[name] = val; if (S.link && name === 'colA' && has(grade('before').colors, val)) S.colB = val; if (name === 'colB' && S.link) { if (has(afterCols, val)) S.colA = val; else S.link = false; }
  } else if (name === 'link') { S.link = on; if (on && has(grade('before').colors, S.colA)) S.colB = S.colA; }
  else if (name === 'lift') { S.lift = val; look('front34'); } else if (name === 'wcol') S.wcol = val; else if (name === 'angle') { S.angle = on; if (on) { S.space = ''; look('side'); } }
  else if (name === 'tyre') { S.tyre = val; const t = tyreOf(); if (t.wheel !== 'stock' && S.wheel === 'stock') { S.wheel = t.wheel; note('17インチタイヤに合わせて、ホイールも社外品に替えました'); } else if (val === 'ht18' && S.wheel !== 'stock') { S.wheel = 'stock'; note('標準タイヤに合わせて、純正ホイールに戻しました', true); } look('wheel'); }
  else if (name === 'wheel') { S.wheel = val; if (val === 'stock' && tyreOf().wheel !== 'stock') { S.tyre = 'at18'; note('純正ホイールは18インチなので、タイヤも18インチに戻しました'); } look('wheel'); }
  else if (name === 'part') {
    const p = part(val); if (!on) { S.parts = S.parts.filter(i => i !== val && part(i).needs !== val); }
    else {
      solid(); const add = [p.needs, val].filter(i => i && !S.parts.includes(i)), bad = i => add.some(a => part(a).x?.includes(i) || part(i).x?.includes(a)); let off = S.parts.filter(bad); off = S.parts.filter(i => off.includes(i) || off.includes(part(i).needs));
      if (off.length) note(`同時に付けられない「${off.map(i => part(i).name).join('・')}」を外しました`, true); S.parts = [...S.parts.filter(i => !off.includes(i)), ...add]; if (add.length > 1) note(`「${part(p.needs).name}」も一緒に付けました`); unload();
      if (BEDP.includes(val) && strips('before') && (single() === 'before' || S.mode === 'cmp' && S.cmp === 'year')) note('改良前は、標準のスタイリングバーを外した姿です'); look(p.view || 'front34');
    }
  } else if (name === 'extra') S.extras = on ? [...S.extras, val] : S.extras.filter(i => i !== val);
  else if (name === 'space') { S.space = val; if (val) { S.angle = false; look('front34'); } }
  else if (name === 'load') {
    S.load = val; const c = D.CARGO.find(x => x.id === val); S.n = c.n || 1; if (val === 'none') return; const off = S.parts.filter(i => clash(val).includes(i) || clash(val).includes(part(i).needs));
    if (off.length) { S.parts = S.parts.filter(i => !off.includes(i)); note(`積むために「${off.map(i => part(i).name).join('・')}」を外しました`, true); } look(val === 'bike' ? 'rear34' : 'bed');
  }
}
function unload() { if (S.parts.some(i => clash(S.load).includes(i))) { note(`荷台をふさぐので「${D.CARGO.find(x => x.id === S.load).name}」を下ろしました`, true); S.load = 'none'; } }

// ================= 見積もり・維持費 =================
const num = (id, label, val, unit, hint = '', cls = '') => `<label class="f ${cls}">${label}<span><input type="text" inputmode="decimal" id="${id}" value="${typeof val === 'number' && val >= 1000 ? yen(val) : val}" autocomplete="off"><u>${unit}</u></span>${hint ? `<small>${hint}</small>` : ''}</label>`;
const sel = (id, label, val, list) => `<label class="f">${label}<span><select id="${id}">${list.map(([v, t]) => `<option value="${v}" ${v == val ? 'selected' : ''}>${t}</option>`).join('')}</select></span></label>`;
function forms() {
  const e = S.est, c = S.cost;
  $('#estform').innerHTML = `<div class="w"><h3>見積もる車</h3><div class="pick2" role="radiogroup" aria-label="見積もる車">${['before', 'after'].map(y => `<label><input type="radio" name="eyear" value="${y}" ${single() === y ? 'checked' : ''}><span></span></label>`).join('')}</div></div><div class="pick2 w" role="radiogroup" aria-label="計算のもとにする価格"><label><input type="radio" name="base" value="list" ${e.base === 'list' ? 'checked' : ''}><span>新車の定価から</span></label><label><input type="radio" name="base" value="own" ${e.base === 'own' ? 'checked' : ''}><span>見つけた車の総額から</span></label></div>
    <div class="w" id="ownbox" ${e.base === 'own' ? '' : 'hidden'}>${num('e-own', '見つけた車の支払総額', e.own, '円', '税金や登録費用まで含んだ金額を入れてください。')}</div>
    ${num('e-aft', '社外品と工賃の予算', e.aft, '円', '「要見積り」の分をここに。')}${num('e-off', '値引き', e.off, '円')}${num('e-trade', '下取り', e.trade, '円')}${num('e-fee', '登録などの手数料', e.fee, '円', '店によって違う。6万円は目安。')}
    ${sel('e-month', '登録する月', e.month, [[0, `今月（${thisMonth()}月）`], ...Array.from({ length: 12 }, (_, i) => [i + 1, `${i + 1}月`])])}<h3>ローン</h3>${num('e-down', '頭金', e.down, '円')}${num('e-rate', '実質年率', e.rate, '%', '4.9%は公式の支払例と同じ率。')}${sel('e-times', '回数', e.times, [36, 48, 60, 72, 84].map(n => [n, `${n}回（${n / 12}年）`]))}${num('e-left', '最後に残す額（残価）', e.left, '円', '0なら残価なし。')}`;
  $('#costform').innerHTML = `${num('c-km', '1年に走る距離', c.km, 'km')}${num('c-eco', '実際の燃費', c.eco, 'km/L', 'カタログ値は11.3。10.15はみんカラ約195件の平均。')}${num('c-fuel', '軽油の値段', c.fuel, '円/L', '165円は2026年12月の全国平均ごろ。')}${num('c-ins', '任意保険', c.ins, '円/年', '年齢と等級で大きく変わる。')}${num('c-shaken', '車検の基本料と点検', c.shaken, '円/年', '3年目から毎年。目安。')}${num('c-wear', 'オイル・タイヤなどの積立', c.wear, '円/年', '尿素水（AdBlue）も含めた目安。')}${num('c-park', '駐車場', c.park, '円/月')}`;
}
const TAXW = 24600, JIBAI = 30710, RECY = 11330; // 重量税2年分・自賠責25か月・リサイクル料金
function estimate() {
  const e = S.est, y = single(), p = price(y), own = e.base === 'own', mon = e.month || thisMonth(), left = mon >= 4 ? 15 - mon : 3 - mon, tax = Math.floor(16000 * left / 12 / 100) * 100, legal = tax + TAXW + JIBAI + RECY; const g = grade(y), car = g.price + (g.colors[colorOf(y)] || 0);
  const total = Math.max(0, own ? e.own + p.acc + e.aft - e.trade : car + p.acc + e.aft - e.off + legal + e.fee - e.trade), P = Math.max(0, total - e.down), i = e.rate / 1200, n = e.times, B = Math.min(e.left, P), m = i ? (P - B / (1 + i) ** n) * i / (1 - (1 + i) ** -n) : (P - B) / n; return { p, own, car, legal, tax, total, P, B, m, n, interest: Math.max(0, m * n + B - P), y, g };
}
let sums = {}, here = ''; // スマホの下の帯: 入力中も合計が見えるようにする
function dock() { const e = $('#docksum'); e.hidden = !sums[here]; e.innerHTML = sums[here] || ''; for (const a of $$('#dock a')) if (a.hash === '#' + here) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); }
function bill() {
  const q = estimate(), e = S.est, ln = (a, b, s = '') => `<div class="ln"><span>${a}${s ? `<small>${s}</small>` : ''}</span><b>${b < 0 ? '−' : ''}${yen(Math.abs(b))}円</b></div>`;
  $('#bill').innerHTML = `<h3>支払総額（概算）</h3><p class="tot">${yen(q.total)}<small>円</small></p>${q.own ? ln('見つけた車の総額', e.own) : ln(`車両 ${q.p.rows[0][0]}`, q.car, `色 ${D.COLORS[colorOf(q.y)].short}を含む`)}${q.p.acc ? ln(`用品 ${q.p.n}点`, q.p.acc, q.p.rows.filter(r => !r[0].startsWith('色') && r !== q.p.rows[0]).map(r => r[0]).join('、')) : ''}${e.aft ? ln('社外品と工賃の予算', e.aft) : ''}${!q.own && e.off ? ln('値引き', -e.off) : ''}${q.own ? '' : ln('税金・保険・リサイクル', q.legal, `自動車税${yen(q.tax)}、重量税2年${yen(TAXW)}、自賠責25か月${yen(JIBAI)}、リサイクル${yen(RECY)}`) + ln('登録などの手数料', e.fee)}${e.trade ? ln('下取り', -e.trade) : ''}
    ${q.p.ask.length ? `<p class="ask"><b>金額に入っていないもの</b><br>${q.p.ask.join('、')}</p>` : ''}
    ${missing(q.y).length ? `<p class="ask"><b>この車には付かないので外したもの</b><br>${missing(q.y).join('、')}</p>` : ''}
    <div class="loan"><h3>ローンなら月々</h3><p class="tot">${yen(q.m)}<small>円 × ${q.n}回</small></p>${ln('借りる額', q.P, `頭金${yen(e.down)}円`)}${q.B ? ln('最後に払う残価', q.B) : ''}${ln('利息の合計', q.interest)}</div>`;
  const c = S.cost, L = [['燃料', c.km / Math.max(1, c.eco) * c.fuel, `${yen(c.km / Math.max(1, c.eco))}L`], ['任意保険', c.ins], ['オイル・タイヤなど', c.wear], ['車検の基本料と点検', c.shaken], ['自賠責保険', 17930, '12か月分'], ['自動車税', 16000], ['重量税', 12300], ['駐車場', c.park * 12]].filter(r => r[1] > 0).sort((a, b) => b[1] - a[1]), T = L.reduce((a, r) => a + r[1], 0);
  sums = { est: `支払総額 <b>${yen(q.total)}</b>円　月々 <b>${yen(q.m)}</b>円`, cost: `1か月あたり <b>${yen(T / 12)}</b>円　1年 <b>${yen(T)}</b>円` }; dock();
  $('#costbill').innerHTML = `<h3>1か月あたり</h3><p class="tot">${yen(T / 12)}<small>円</small></p>${ln('<b style="font:900 15px/1.4 inherit">1年の合計</b>', T)}${L.map(r => ln(r[0], r[1], r[2])).join('')}<p class="ask">最初の2年は車検がなく、重量税と自賠責は買うときにまとめて払います。3年目からの1年分としてならした金額です。</p>`;
}
function letter() {
  const y = single(), g = grade(y), p = price(y), items = [...p.rows.slice(1).filter(r => !r[0].startsWith('色')).map(r => r[0]), ...p.ask], need = usable(y).filter(i => part(i).law === 'need').map(i => part(i).name);
  return `三菱トライトンの購入を考えています。\n\n希望の車\n・${y === 'after' ? '改良後（2026年2月以降のモデル）GSR' : `改良前 ${g.label}`}\n・色 ${D.COLORS[colorOf(y)].name}\n${items.length ? '・付けたいもの ' + items.join('、') + '\n' : ''}\n教えてほしいこと\n1. いま新車の注文はできますか。止まっている場合、再開の見込みはいつごろですか\n2. 登録済みの未使用車、展示車、ほかの店の在庫はありますか${y === 'after' ? '。その車は2026年2月19日発売の改良後ですか（ヤマハ製ダンパーと、荷台の扉のアシスト付き）' : ''}\n3. 諸費用まで含めた支払総額はいくらですか\n${need.length ? `4. ${need.join('・')}を登録の前に付けて、届け出までお願いできますか\n` : ''}\n連絡は、このメールへの返信でお願いします。`;
}

// ================= 読み物の部分 =================
const credit = p => `<small>写真: ${p.by}、<a href="${p.licurl}" target="_blank" rel="noopener">${p.lic}</a>、<a href="${p.page}" target="_blank" rel="noopener">Wikimedia Commons</a>${p.lic === 'CC0' ? '' : '（切り抜き・縮小）'}</small>`;
function pages() {
  $('#same').textContent = D.SAME; $('#checked').textContent = D.CHECKED;
  $('#difft').innerHTML = `<thead><tr><th>項目</th><th>改良前</th><th>改良後</th><th></th></tr></thead><tbody>${D.DIFF.map((d, i) => `<tr><th scope="row">${d.t}</th><td data-l="改良前">${d.a}</td><td data-l="改良後">${d.b}</td><td>${d.k ? `<button class="btn ghost mini" type="button" data-diff="${i}">3Dで見る</button>` : ''}</td></tr>`).join('')}</tbody>`;
  $('#routes').innerHTML = D.ROUTES.map(r => `<article class="route ${r.pick ? 'pick' : ''}"><h3>${r.name}</h3><p class="pr">${r.price}<small>${r.priceNote}</small></p><p>${r.body}</p><dl><dt>向いている人</dt><dd>${r.good}</dd><dt>気をつける所</dt><dd>${r.care}</dd></dl><p class="go"><span>${r.go}</span>${r.links.map(([t, u]) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`).join('')}</p><button class="btn mini" type="button" data-route="${r.id}">この道で見積もる</button></article>`).join('');
  $('#checks').innerHTML = D.CHECKS.map(c => `<li${c.wide ? ' class="wide"' : ''}><label class="opt"><input type="checkbox" name="chk" value="${c.id}" ${S.checks.includes(c.id) ? 'checked' : ''}><b>${c.t}</b><span class="n">${c.d}</span></label></li>`).join('');
  $('#gal').innerHTML = PHOTOS.map(p => `<figure><img src="photos/${p.f}" alt="${p.alt}" loading="lazy" width="1080" height="720"><figcaption>${p.cap}${credit(p)}</figcaption></figure>`).join('');
  $('#rivals').innerHTML = D.RIVALS.filter(r => r.d).map(r => { const p = RIVAL_PHOTOS[r.id]; return `<figure><img src="photos/${p.f}" alt="${p.alt}" loading="lazy" width="900" height="600"><figcaption><b>${r.name}</b>${r.d}${credit(p)}</figcaption></figure>`; }).join('');
  const K = [['price', '価格'], ['size', '長さ×幅×高さ（mm）', '大きさ(mm)'], ['power', 'エンジン'], ['eco', '燃費WLTC'], ['load', '積載'], ['seat', '定員']]; $('#rivalt').innerHTML = `<thead><tr><th></th>${K.map(k => `<th>${k[1]}</th>`).join('')}</tr></thead><tbody>${D.RIVALS.map(r => `<tr><th scope="row">${r.name}</th>${K.map(k => `<td data-l="${k[2] || k[1]}">${r[k[0]]}</td>`).join('')}</tr>`).join('')}</tbody>`;
  $('#events').innerHTML = D.EVENTS.map(e => `<div><h3>${e.t}</h3><p>${e.d}</p></div>`).join(''); $('#srcs').innerHTML = D.SOURCES.map(([t, u]) => `<li><a href="${u}" target="_blank" rel="noopener">${t}</a></li>`).join('');
  $('#tabs').innerHTML = TABS.map(([k, t]) => `<button type="button" role="tab" id="tab-${k}" data-tab="${k}" aria-controls="tabp">${t}</button>`).join('');
  $('#views').innerHTML = VIEWBTN.map(([k, t]) => `<button type="button" class="chip" data-view="${k}" aria-pressed="${k === 'front34'}">${t}</button>`).join(''); $('#acts').innerHTML = ACTS.map(([k, t]) => `<button type="button" class="chip" data-act="${k}" ${k === 'photo' ? '' : 'aria-pressed="false"'}>${t}</button>`).join('');
}
let lit = false; // 夜にする前のライト
const MAXV = { 'e-rate': 30, 'c-eco': 99, 'c-km': 300000, 'c-fuel': 1000 }, amount = v => { const t = String(v).normalize('NFKC').replace(/[^\d.万]/g, ''), [a, b] = t.split('万'); return (t.includes('万') ? (+a || 0) * 10000 + (+b || 0) : +t) || 0; }; // 全角の数字と「20万」も読む
function place() { // 狭い画面では、3Dに重ねていたボタンを3Dの下へ移す
  const n = narrow.matches, a = stacked(); if (n) $('#strip').append($('#acts'), $('#cmpseg')); else { $('.modes').append($('#cmpseg')); $('.under').append($('#acts')); } if (n) $('#strip').prepend($('#views')); else $('.under').prepend($('#views')); if (!a) setSheet(false);
}
function follow() { // いま読んでいる所
  const io = new IntersectionObserver(l => { for (const e of l) if (e.isIntersecting) { here = e.target.id; dock(); } }, { rootMargin: '-40% 0px -59% 0px' }); for (const s of $$('#sim, .sec')) io.observe(s);
}
const grow = () => { const m = $('#mail'); if (m.offsetParent) { m.style.height = 'auto'; m.style.height = m.scrollHeight + 6 + 'px'; } }; // 問い合わせ文は全文を見せる
const freeze = () => stage?.free(narrow.matches); // 狭い画面の3Dは動かない1画面なので、なぞると車だけが動く
const still3D = () => { // 3Dの画面では、なぞる動きをブラウザに渡さない（画面ごと引っぱられる・払った直後のボタンが効かない、を防ぐ）
  const own = e => { if (narrow.matches && !reading() && e.cancelable && !e.target.closest('#sheet, .panel .tabp, dialog')) e.preventDefault(); };
  for (const q of ['.top', '#sim', '.foot']) $(q).addEventListener('touchmove', own, { passive: false }); for (const q of ['#cv', '#wipe']) $(q).addEventListener('touchstart', own, { passive: false });
};
const reading = () => document.documentElement.classList.contains('read'); // 狭い画面は「3D」と「読む所（見積もり・買い方など）」の2画面。3Dの画面はスクロールしない
function read(id) { // id: 開く場所。無ければ3Dへ戻る
  const was = reading(); if (!narrow.matches) { (id ? $('#' + id) : $('#sim')).scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' }); return; }
  if (!id) { document.documentElement.classList.remove('read'); scrollTo({ top: 0, behavior: 'instant' }); stage?.resize(); stage?.invalidate(); if (was) $('#cv').focus({ preventScroll: true }); return; }
  if (sheet) setSheet(false, true); document.documentElement.classList.add('read'); if (!was) grow(); const e = $('#' + id); e.scrollIntoView({ behavior: 'instant', block: 'start' }); if (!was) { e.tabIndex = -1; e.focus({ preventScroll: true }); } here = id; dock();
}
const toStage = () => { if (sheet) setSheet(false); read(); };
function events() {
  $$('input[name=mode]').forEach(r => r.addEventListener('change', () => setMode(r.value))); $$('input[name=cmp]').forEach(r => r.addEventListener('change', () => { S.cmp = r.value; if (r.value === 'color') S.tab = 'look'; if (r.value === 'custom' && !S.parts.length && S.tyre === 'ht18' && S.wheel === 'stock' && S.lift === 'none') { S.tab = 'ext'; note('パーツを選ぶと、右半分だけ変わります'); } setMode('cmp'); }));
  $('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { const again = sheet && S.tab === b.dataset.tab; S.tab = b.dataset.tab; ui(); if (stacked()) setSheet(!again); $('#sheet').scrollTop = $('#panel').scrollTop = 0; } });
  pull(); let at = null; $('#cv').addEventListener('pointerdown', e => { at = [e.clientX, e.clientY]; }); $('#cv').addEventListener('pointerup', e => { if (sheet && at && Math.hypot(e.clientX - at[0], e.clientY - at[1]) < 7) setSheet(false); }); // 車を軽く押しても閉じる
  new ResizeObserver(() => pads()).observe($('#sheet'));
  $('#tabs').addEventListener('keydown', e => { const list = tabList(), i = list.findIndex(t => t[0] === S.tab), n = list.length, to = { ArrowRight: (i + 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key]; if (to === undefined) return; e.preventDefault(); S.tab = list[to][0]; ui(); $('#panel').scrollTop = 0; $('#tab-' + S.tab).focus(); });
  $('#tabp').addEventListener('change', e => { const t = e.target; if (t.dataset.own) { t.value = clamp(+t.value || 0, +t.min, +t.max); own(t); return; } if (t.name) { mark(); pick(t.name, t.value, t.checked); update(); } });
  const own = t => { S.own[t.dataset.own] = +t.value; sync3D(); $('#fitres').innerHTML = fitres(); save(); }; // 入力欄は作り直さない（次の欄へ移る操作が途切れるため）
  $('#tabp').addEventListener('input', e => { const t = e.target; if (t.dataset.own && t.value !== '' && +t.value >= +t.min && +t.value <= +t.max) own(t); });
  $('#tabp').addEventListener('click', e => { const p = e.target.closest('[data-preset]'), n = e.target.closest('[data-n]'); if (n) { mark(); const c = D.CARGO.find(x => x.id === S.load); S.n = clamp(S.n + +n.dataset.n * (c.max > 12 ? (c.max > 30 ? 5 : 2) : 1), 1, c.max); update(); } if (p) { mark(); const q = PRESET[p.dataset.preset]; Object.assign(S, q ? structuredClone(q.d) : { lift: 'none', tyre: 'ht18', wheel: 'stock', wcol: 'black', parts: [], extras: [] }); note(q ? `「${q.t}」の組み合わせにしました` : 'ノーマルに戻しました', true); if (S.xray) { S.xray = false; from = null; } unload(); look(q?.t === '仕事' || q?.t === 'キャンプ' ? 'rear34' : 'front34'); update(); } });
  $('#views').addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) look(b.dataset.view); });
  $('#acts').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b) return; const k = b.dataset.act; if (k === 'photo') { if (!stage) return; if (sheet) setSheet(false, true); $('#shotimg').src = card(); $('#shot').showModal(); return; } if (k === 'gate' && forced()) { S.gate = false; look('bed'); say('荷物が長いので、扉は開けたままになります'); return; } mark(); S[k] = !S[k]; if (k === 'night') { if (S.night) lit = S.light; S.light = S.night || lit; } if (k === 'gate') visit(S.gate, 'bed'); if (k === 'xray') visit(S.xray, 'under'); update(); if (k === 'xray' && S.xray) tellX(); });
  $('#zoom').addEventListener('click', e => { const b = e.target.closest('[data-zoom]'); if (b && stage) stage.zoom(+b.dataset.zoom > 0 ? 1.3 : 1 / 1.3); });
  const w = $('#wipe'), set = v => { if (stage) stage.setSplit(clamp(v, .04, .96)); }; let drag = null; w.addEventListener('pointerdown', e => { const W = $('#stage').clientWidth; drag = stage && { l: e.clientX - stage.split * W, w: W }; w.setPointerCapture(e.pointerId); e.preventDefault(); w.focus({ preventScroll: true }); }); w.addEventListener('pointermove', e => { if (drag) set((e.clientX - drag.l) / drag.w); }); for (const n of ['pointerup', 'pointercancel']) w.addEventListener(n, () => { drag = null; }); w.addEventListener('keydown', e => { const d = { ArrowLeft: -.05, ArrowRight: .05 }[e.key]; if (d && stage) { e.preventDefault(); set(stage.split + d); } });
  document.addEventListener('click', e => { const d = e.target.closest('[data-diff]'), r = e.target.closest('[data-route]');
    if (e.target.closest('[data-top]')) toStage(); if (d || r) mark();
    if (d) { const q = D.DIFF[d.dataset.diff]; from = null; S.xray = !!q.xray; S.gate = !!q.gate; S.space = ''; S.angle = false; if (q.cmp) { S.gradeB = 'GSR'; const off = S.parts.filter(i => BEDP.includes(i)); if (off.length) note(`バーが見えるように「${off.map(i => part(i).name).join('・')}」を外しました`, true); S.parts = S.parts.filter(i => !off.includes(i)); S.cmp = 'year'; S.year = 'after'; setMode('cmp'); } else setMode('after'); look(q.view); toStage(); if (q.xray) tellX(); }
    if (r) { const k = r.dataset.route; Object.assign(S.est, k === 'near' ? { base: 'own', own: 5250000 } : k === 'used' ? { base: 'own', own: 4950000 } : { base: 'list' }); setMode(k === 'used' ? 'before' : 'after'); forms(); bill(); read('est'); } const l = e.target.closest('.top nav a, .foot, .dock a'); if (l) { e.preventDefault(); read(l.hash === '#sim' ? '' : l.hash.slice(1)); } });
  for (const [id, pre, o] of [['#estform', 'e-', 'est'], ['#costform', 'c-', 'cost']]) { const el = $(id); el.addEventListener('input', e => { const t = e.target; if (!t.id?.startsWith(pre)) return; S[o][t.id.slice(2)] = Math.min(MAXV[t.id] || 1e8, amount(t.value)); bill(); save(); }); el.addEventListener('focusin', e => { if (e.target.type === 'text') e.target.select(); }); el.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && e.target.type === 'text') e.target.blur(); });
    el.addEventListener('change', e => { const t = e.target; if (t.name === 'eyear') { mark(); if (S.mode === 'cmp') { S.year = t.value; update(); } else setMode(t.value); } else if (t.name === 'base') { S.est.base = t.value; $('#ownbox').hidden = t.value !== 'own'; bill(); save(); } else if (t.type === 'text') { const v = S[o][t.id.slice(2)]; t.value = v >= 1000 ? yen(v) : v; } }); }
  $('#checks').addEventListener('change', e => { S.checks = $$('#checks input:checked').map(i => i.value); save(); }); $('#mail').addEventListener('input', e => { grow(); S.mail = e.target.value; S.mailFor = letter(); $('#copied').textContent = ''; save(); }); $('#mail').addEventListener('blur', () => save());
  $('#shot').addEventListener('click', e => { const q = $('#shot').getBoundingClientRect(); if (e.target.id === 'shot' && (e.clientX < q.left || e.clientX > q.right || e.clientY < q.top || e.clientY > q.bottom)) $('#shot').close(); }); $('#remake').addEventListener('click', () => { S.mail = ''; save(); $('#copied').textContent = '作り直しました'; });
  $('#copy').addEventListener('click', async () => { const t = $('#mail'); try { await navigator.clipboard.writeText(t.value); $('#copied').textContent = 'コピーしました'; } catch { t.focus(); t.select(); $('#copied').textContent = '全文を選びました。そのままコピーしてください'; } });
  const gal = $('#gal'), go = d => gal.scrollTo({ left: gal.scrollLeft + d * (gal.firstElementChild.offsetWidth + 12), behavior: still ? 'auto' : 'smooth' }), strip = () => { gal.tabIndex = gal.scrollWidth > gal.clientWidth + 4 ? 0 : -1; }; $('.galnav').addEventListener('click', e => { const b = e.target.closest('[data-gal]'); if (b) go(+b.dataset.gal); }); gal.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d && gal.tabIndex === 0) { e.preventDefault(); go(d); } }); strip();
  let pw = innerWidth; addEventListener('resize', () => { freeze(); if (stage && Math.abs(innerWidth - pw) > 2) { pw = innerWidth; pads(); strip(); grow(); } }); for (const q of [narrow, flat]) q.addEventListener('change', () => { place(); update(); }); place(); follow(); still3D();
}

// ================= 画像（仕様と金額を書きこむ） =================
function card() {
  stage.r.shadowMap.needsUpdate = true; stage.draw(); const v = stage.cv, k = v.width / stage.w, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = v.width; c.height = v.height; g.drawImage(v, 0, 0); const cm = S.mode === 'cmp', sd = sides(), F = (w, z, f = '"Zen Kaku Gothic New", sans-serif') => { g.font = `${w} ${z * k}px ${f}`; };
  const short = (t, room) => { if (g.measureText(t).width <= room) return t; while (t && g.measureText(t + '…').width > room) t = t.slice(0, -1); return t + '…'; };
  if (cm) { g.fillStyle = '#fff'; g.fillRect((stage.split * stage.w - 1.5) * k, 0, 3 * k, c.height); }
  const put = (s, right) => { const o = price(s.y, s.o), q = grade(s.y), col = D.COLORS[s.o.color || colorOf(s.y)], x = (right ? stage.w - 24 : 24) * k, y = n => (stage.h - n) * k; g.fillStyle = S.night ? '#fff' : col.ink; g.textAlign = right ? 'right' : 'left'; F(900, 16); g.fillText(`${s.y === 'after' ? '改良後' : '改良前'} ${q.short || q.label}　${col.short}`, x, y(84)); F(600, 40, '"Saira Condensed", sans-serif'); g.fillText(`${yen(o.total)}円${o.ask.length ? '＋要見積り' : ''}`, x, y(46)); F(700, 13); const it = [...o.rows.slice(1).map(r => r[0]).filter(t => !t.startsWith('色')), ...o.ask]; g.fillText(short(it.join('、'), stage.w * (cm ? .44 : .94) * k), x, y(24)); };
  if (S.mode !== 'after') put(sd[0], false); if (S.mode !== 'before') put(sd[1], cm); F(700, 13); g.textAlign = 'left'; g.fillText('トライトン 3Dシミュレーター（非公式・価格は目安）', 24 * k, 34 * k); return c.toDataURL('image/jpeg', .92);
}
function saver() { // 保存ボタンは、使える環境でだけ出す
  window.claude?.use?.('downloads')?.then(dl => { if (!dl) return; const b = $('#saveimg'), m = $('#shotmsg'), hint = m.textContent; b.hidden = false; m.textContent = ''; b.addEventListener('click', async () => { m.textContent = ''; try { await dl.save({ filename: 'triton.jpg', data: Uint8Array.from(atob($('#shotimg').src.split(',')[1]), q => q.charCodeAt(0)) }); m.textContent = '保存しました'; } catch (e) { if (e?.code !== 'declined') m.textContent = '保存できませんでした。' + hint; } }); }).catch(() => {});
}

// ================= 保存と起動 =================
function save() { const m = $('#mail'), t = S.mail || letter(); if (m.value !== t && document.activeElement !== m) { m.value = t; grow(); } $('#stale').hidden = !(S.mail && S.mailFor && S.mailFor !== letter()); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} }
function load(o) { if (!o || typeof o !== 'object') return; const fits = (a, b) => typeof a === typeof b && a !== null && Array.isArray(a) === Array.isArray(b) && !(typeof a === 'number' && !Number.isFinite(a)); for (const k in S) if (has(o, k) && fits(o[k], S[k])) { if (typeof S[k] === 'object' && !Array.isArray(S[k])) { for (const j in S[k]) if (has(o[k], j) && fits(o[k][j], S[k][j])) S[k][j] = o[k][j]; } else S[k] = o[k]; } normalize(); lastMiss = missing(single()).join('・'); Object.assign(S, { xray: false, night: false, light: false, gate: false }); }
async function start(data) {
  try { load(JSON.parse(localStorage.getItem(KEY))); } catch {} load(data?.S || data); pages(); forms(); events(); saver(); $('#cmpseg').hidden = $('#wipe').hidden = S.mode !== 'cmp'; sync3D(); ui();
  await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
  try {
    const coarse = matchMedia('(pointer: coarse)').matches || innerWidth < 700; detail.q = coarse ? 1.28 : 1; const [m, s] = await Promise.all([import('./stage.js'), import('./sim.js')]); Sim = s; stage = window.__stage = new m.Stage($('#cv'), { coarse, still });
    let wiped = -1; stage.onview = v => { if (v === null && viewNow === null) return; viewNow = v; for (const b of $$('#views [data-view]')) { const on = b.dataset.view === v, u = b.closest('.under'); b.setAttribute('aria-pressed', on); if (on && u && u.scrollWidth > u.clientWidth + 4) u.scrollTo({ left: b.offsetLeft - (u.clientWidth - b.offsetWidth) / 2, behavior: still ? 'auto' : 'smooth' }); } }; stage.onframe.push(st => { if (wiped !== st.split * st.w) { wiped = st.split * st.w; const w = $('#wipe'); w.style.transform = `translateX(${wiped}px)`; w.setAttribute('aria-valuenow', Math.round(st.split * 100)); } if (S.mode === 'cmp') { $('#capL').style.opacity = st.split < .2 ? 0 : 1; $('#capR').style.opacity = st.split > .8 ? 0 : 1; } else $('#capL').style.opacity = 1; for (const l of st.labels) { const p = st.project(l.p); l.el.style.transform = `translate(${clamp(p.x, 70, st.w - 70).toFixed(1)}px, ${clamp(p.y - 10, 70, st.h - 110).toFixed(1)}px) translate(-50%, -100%)`; } });
    stage.split = S.mode === 'before' ? 1 : S.mode === 'cmp' ? .5 : 0; lastSpace = lastLoad = ''; sync3D(); stage.goto('front34', { dur: .01 }); if (S.mode === 'cmp' && !still) { stage.split = .9; stage.wipe(.5, 1.3); } ui(); $('#stage').classList.add('ready'); freeze(); setTimeout(() => stage.warm(D.PARTS.map(q => q.id)), 1500); document.fonts?.ready.then(() => { stage.redrawPlates(); grow(); }); document.fonts?.load?.('700 50px "Zen Kaku Gothic New"', 'トライトン改良前後').then(() => stage.redrawPlates()).catch(() => {});
    $('#cv').addEventListener('webglcontextlost', e => e.preventDefault()); $('#cv').addEventListener('webglcontextrestored', () => stage.invalidate(true));
  } catch (err) { console.error(err); const l = $('#loading'); l.classList.add('fail'); l.innerHTML = '<span>この端末では3Dを表示できませんでした。<br>下の見積もりと写真はそのまま使えます。</span>'; }
}
window.claude?.hot?.snapshot?.(() => ({ S })); if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data ?? {});
