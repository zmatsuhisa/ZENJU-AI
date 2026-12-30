// 読み取った図と、選んだ作風・のせるもの・手直しから、「描く1枚」を組み立てる（画面から独立。Node でも試せる）
import { decorate } from './furnish.js';
import { decorateElev, elevBox, elevObjBox, ELEV_TITLE } from './elevdraw.js';
import { camera, persBox, persFaces, EYES } from './persdraw.js';
import { decoratePers, onPicture, persObjBox, touches } from './persobj.js';
import { layout } from './sheet.js';
import { traceBox } from './trace.js';
import { inRings } from './shape.js';
import { roomName, DEFAULT_FLOOR } from './dict.js';

export const DEFAULTS = { furniture: true, trees: true, cars: true, people: true, lang: 'auto', road: 'auto', shape: 'auto', title: true, note: true, view: 'pers', eye: 'hito' };

/** 手直しの入れもの。図ごとに：gone=消したもの, move=動かしたもの, add=足したもの, rooms=部屋の直し, tone=外壁の色あい。'*' の tone は、立面にも斜めの絵にも効く */
export const noEdits = () => ({});
const editOf = (E, key) => { const e = E[key] || {}; return { gone: e.gone || {}, move: e.move || {}, add: e.add || [], rooms: e.rooms || {}, tone: e.tone || {} }; };

/** 部屋の名前・床の直しを、設計図の写しに当てる */
export function withRooms(D, R) {
  if (!Object.keys(R).length) return D;
  return { ...D, rooms: D.rooms.map((r) => {
    const e = R[r.id]; if (!e) return r;
    const o = { ...r };
    if (e.name !== undefined) {
      const n = e.name.trim(), k = n ? roomName(n) : null, c = r.label || { x: (r.box.x0 + r.box.x1) / 2, y: (r.box.y0 + r.box.y1) / 2, jo: 0 };
      o.label = n ? { ...c, ja: n, en: k ? k.en || n : n } : null; o.named = true;
      if (k) { o.kind = k.kind; o.floor = DEFAULT_FLOOR[k.kind] || r.floor; }
      else if (n && ['closet', 'shelf', 'counter'].includes(r.kind)) { o.kind = 'room2'; o.floor = 'wood'; }
    }
    if (e.floor) { o.floor = e.floor; o.floorSet = true; if (['closet', 'shelf', 'counter'].includes(o.kind)) o.kind = 'room2'; }
    return o;
  }) };
}

/** 動かす・回す・大きさの直しを当てる */
export function moved(o, m) {
  if (!m) return o;
  const dx = m.dx || 0, dy = m.dy || 0, s = m.s || 1, q = { ...o };
  if (o.l) { const l = o.l, cx = (l[0] + l[2]) / 2, cy = (l[1] + l[3]) / 2, a = (m.r || 0) * Math.PI / 180, c = Math.cos(a) * s, n = Math.sin(a) * s, P = (x, y) => [cx + (x - cx) * c - (y - cy) * n + dx, cy + (x - cx) * n + (y - cy) * c + dy]; q.l = [...P(l[0], l[1]), ...P(l[2], l[3])]; return q; }
  if (o.lines) { q.lines = o.lines.map((l) => l.map((v, i) => v + (i % 2 ? dy : dx))); return q; }
  q.x = o.x + dx; if (o.y !== undefined) q.y = o.y + dy;
  if (m.r) q.r = ((o.r || 0) + m.r) % 360;
  if (m.c !== undefined) q.c = m.c;
  if (s !== 1) { if (q.w) q.w *= s; if (q.d) q.d *= s; if (q.h) q.h *= s; }
  return q;
}

/** 斜めの絵に置いたものの手直し。g は動かした先（平面の位置） */
const movedOnGround = (o, m) => (m ? { ...o, ...(m.g ? { gx: m.g[0], gy: m.g[1] } : {}), w: o.w * (m.s || 1), h: o.h * (m.s || 1), r: ((o.r || 0) + (m.r || 0)) % 360 } : o);
const EN = { 東: 'EAST', 西: 'WEST', 南: 'SOUTH', 北: 'NORTH' };
const viewName = (n, en) => (!n ? '' : en ? ([...n].every((c) => EN[c]) ? `${[...n].map((c) => EN[c]).join('')} VIEW` : 'EXTERIOR') : /^[東西南北]+$/.test(n) ? `外観（${n}から）` : '外観');

/** 切り取った立面で、切れ目のある側に出す余白はなし。ほかの側は今までどおり */
function cutBox(f, m) {
  const V = f.cut ? f.cut.V : f.V, b = elevBox(V, m); if (!f.cut) return b; const { box: c, cut } = f.cut; return { x0: cut.l ? c.x0 : b.x0, x1: cut.r ? c.x1 : b.x1, y0: cut.t ? c.y0 : b.y0, y1: cut.b ? c.y1 : b.y1 };
}

/**
 * @param figs [{ key, kind:'plan', D } | { key, kind:'elev', V, cut } | { key, kind:'pers', H, az, name } | { key, kind:'trace', T, name }]
 * @returns {{ w, h, items, ref, note }} sheet.js の drawSheet に渡す1枚
 */
export function buildScene(figs, st, opt0 = {}, E = {}) {
  const opt = { ...DEFAULTS, ...opt0 }, lang = opt.lang === 'none' || opt.lang === 'auto' ? st.lang : opt.lang, en = lang === 'en', plans = figs.filter((f) => f.kind === 'plan').length, all = editOf(E, '*').tone;
  let deco = false; const first = figs.find((f) => f.kind === 'elev'), solo = !figs.some((f) => f.kind === 'pers'), P = new Map();
  for (const f of figs) if (f.kind === 'plan') { const e = editOf(E, f.key), D = withRooms(f.D, e.rooms); P.set(f, { D, d: decorate(D, { ...opt, lang }) }); }
  const ground = [...P.values()].find((q) => (q.D.floorNo || 1) === 1), park = ground ? ground.d.objs.filter((o) => o.t === 'car') : [];
  const items = figs.map((f) => {
    const e = editOf(E, f.key), live = (L) => [...L.filter((o) => !e.gone[o.id]).map((o) => moved(o, e.move[o.id])), ...e.add.filter((o) => !e.gone[o.id]).map((o) => moved(o, e.move[o.id]))];
    if (f.kind === 'pers') {
      const cam = camera(f.H, { az: f.az, eye: EYES[opt.eye] || EYES.hito }), auto = decoratePers(f.H, cam, { ...opt, park }).map((o) => onPicture(o, f.H, cam)), objs = [...auto, ...e.add].filter((o) => !e.gone[o.id]).map((o) => onPicture(movedOnGround(o, e.move[o.id]), f.H, cam)); if (objs.length) deco = true;
      const box = persBox(f.H, cam, { objs: [...auto, ...objs] }); return { key: f.key, kind: 'pers', H: f.H, cam, box, objs, tone: { ...all, ...e.tone }, title: opt.title ? viewName(f.name, en) : '', origin: null };
    }
    if (f.kind === 'elev') {
      // 何面も並べるときは、車と人は1面めだけ。切り取った絵では、切れ目のない側にだけ置く
      const C = f.cut, V = C ? C.V : f.V, o = f === first && solo ? opt : { ...opt, cars: false, people: false }, inC = (q) => { const b = elevObjBox(q, V.gl); return (!C.cut.l || b.x0 > C.box.x0) && (!C.cut.r || b.x1 < C.box.x1) && !C.cut.b && (!C.cut.t || b.y0 > C.box.y0); }, objs = live(C ? decorateElev(V, o).filter(inC) : decorateElev(V, o)); if (objs.length) deco = true;
      const has = (k) => objs.some((q) => q.t === k), box = cutBox(f, { l: has('ecar') || (!C && o.cars) ? 4600 : o.trees ? 3000 : 1200, r: o.people || o.trees ? 4600 : o.title ? 3600 : 1200, t: o.title || o.trees ? 1700 : 1100 });
      return { key: f.key, kind: 'elev', V, box, objs, cut: C ? C.cut : null, below: !!C && (C.cut.r || C.cut.t), tone: { ...all, ...e.tone }, title: opt.title ? (en ? `${ELEV_TITLE[V.dir] || ''} ELEVATION`.trim() : `${V.dir}立面図`) : '', origin: { x: V.box.x0, y: V.gl } };
    }
    if (f.kind === 'trace') return { key: f.key, kind: 'trace', T: f.T, box: traceBox(f.T), title: '', origin: null };
    const { D, d } = P.get(f), objs = live(d.objs), no = D.floorNo || 1; if (objs.length) deco = true;
    return { key: f.key, kind: 'plan', D, box: d.view, objs, side: d.site.side, labels: opt.lang === 'none' ? [] : d.labels.filter((l) => !e.gone[l.id]).map((l) => moved(l, e.move[l.id])),
      title: opt.title ? (en ? `${no}F PLAN` : plans > 1 || no > 1 ? `${no}階平面図` : '平面図') : '', origin: { x: D.box.x0 + D.wallT / 2, y: D.box.y0 + D.wallT / 2 } };
  });
  const L = layout(items, { shape: opt.shape, grid: st.grid && st.grid.pitch });
  L.note = opt.note && deco ? '※家具・植栽・車はイメージです' : '';
  return L;
}

// ---------------------------------------------------------------- さわった所にあるもの

/** 1枚の上の位置（mm）→ どの図の、図の中のどこか */
export function locate(L, x, y) {
  for (let i = L.items.length - 1; i >= 0; i--) { const q = L.items[i]; if (x >= q.at.x && x <= q.at.x + q.w && y >= q.at.y && y <= q.at.y + q.h) return { i, q, x: x - q.at.x + q.box.x0, y: y - q.at.y + q.box.y0 }; }
  return null;
}

const textW = (l) => Math.max(...l.s.split('\n').map((s) => [...s].reduce((a, c) => a + (c.charCodeAt(0) > 255 ? 1 : 0.6), 0))) * (l.h || 270);
/** 選んだものを囲む四角（図の中の mm）。{cx,cy,w,h,r} */
export function frameOf(q, o) {
  if (q.kind === 'elev' || q.kind === 'pers') { const b = q.kind === 'pers' ? persObjBox(o, q.cam) : elevObjBox(o, q.V.gl); return { cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, w: b.x1 - b.x0, h: b.y1 - b.y0, r: 0 }; }
  if (o.s !== undefined && o.h && !o.t) return { cx: o.x, cy: o.y, w: textW(o), h: (o.h || 270) * o.s.split('\n').length * 1.12, r: 0 };
  if (o.l) { const [a, b, c, d] = o.l; return { cx: (a + c) / 2, cy: (b + d) / 2, w: Math.hypot(c - a, d - b) + 300, h: (o.w || 520) + 200, r: Math.atan2(d - b, c - a) * 180 / Math.PI }; }
  return { cx: o.x, cy: o.y, w: o.w, h: o.d, r: o.r || 0 };
}
const inFrame = (f, x, y, m = 0) => { const a = -f.r * Math.PI / 180, dx = x - f.cx, dy = y - f.cy, u = dx * Math.cos(a) - dy * Math.sin(a), v = dx * Math.sin(a) + dy * Math.cos(a); return Math.abs(u) <= f.w / 2 + m && Math.abs(v) <= f.h / 2 + m; };

const FIXED = new Set(['road', 'joint']); // さわっても選ばない（切替で消す）
/** さわった所にあるもの。tol は指の太さぶんのゆとり（mm）。部屋や外壁より、上にのっているものを先に見る */
export function pick(L, x, y, tol = 60) {
  const p = locate(L, x, y); if (!p) return null;
  const { q, i } = p; if (q.kind === 'trace') return null;
  const house = q.kind === 'pers' ? persFaces(q).filter((f) => inRings(f.rings, p.x, p.y)) : [], at = (m) => {
    // 斜めの絵では、見えているとおり、手前にあるものから選ぶ。家のかげになっている所は選ばない
    if (q.kind === 'pers') { const o = q.objs.filter((o) => !(o.back && house.length) && touches(o, q.cam, p.x, p.y, m)).sort((a, b) => b.s - a.s)[0]; return o ? { type: 'obj', i, id: o.id, o } : null; }
    if (q.kind === 'plan') for (const l of q.labels) if (inFrame(frameOf(q, l), p.x, p.y, m * 0.4)) return { type: 'label', i, id: l.id, o: l };
    const hits = q.objs.filter((o) => !FIXED.has(o.t) && inFrame(frameOf(q, o), p.x, p.y, m)).map((o) => { const f = frameOf(q, o); return { o, a: f.w * f.h + (o.t === 'rug' ? 1e8 : 0) }; }).sort((a, b) => a.a - b.a);
    return hits[0] ? { type: 'obj', i, id: hits[0].o.id, o: hits[0].o } : null;
  };
  const t = at(0) || at(tol); if (t) return t;
  if (q.kind === 'plan') { const r = [...q.D.rooms].sort((a, b) => a.area - b.area).find((r) => inRings(r.rings, p.x, p.y)); return r ? { type: 'room', i, id: r.id, o: r } : null; }
  if (q.kind === 'pers') { const f = house[0]; return f && PAINT.includes(f.kind) ? { type: 'face', i, id: f.name, o: f, p: [p.x, p.y] } : null; }
  // 窓や戸の上なら、その窓が付いている壁を選ぶ
  const w = q.V.wins.find((w) => p.x > w.x0 && p.x < w.x1 && p.y > w.y0 && p.y < w.y1), F = [...q.V.faces].filter((f) => PAINT.includes(f.kind)).sort((a, b) => a.area - b.area || 0);
  const f = F.find((f) => inRings(f.rings, p.x, p.y)) || (w && [[w.x0 - 60, p.y], [w.x1 + 60, p.y], [p.x, w.y0 - 60]].map(([x, y]) => F.find((f) => inRings(f.rings, x, y))).find(Boolean));
  return f ? { type: 'face', i, id: f.name || f.kind, o: f, p: [p.x, p.y] } : null;
}
const PAINT = ['wall', 'recess', 'roof', 'band', 'wood'];
/** 図の中の、名前が id の面。さわった所 p があればその面、なければいちばん広いもの */
export function faceOf(q, id, p) {
  const L = (q.kind === 'pers' ? persFaces(q) : q.V.faces).filter((f) => (f.name || f.kind) === id); return (p && L.find((f) => inRings(f.rings, ...p))) || L.sort((a, b) => b.area - a.area)[0] || null;
}
/** 家のかげになって見えない割合（0〜1） */
function veiled(q, o) {
  const b = persObjBox(o, q.cam), F = persFaces(q); let n = 0, m = 0; for (let i = 1; i < 6; i++) for (let j = 1; j < 8; j++) { const x = b.x0 + (b.x1 - b.x0) * i / 6, y = b.y0 + (b.y1 - b.y0) * j / 8; if (!touches(o, q.cam, x, y)) continue; n++; if (F.some((f) => inRings(f.rings, x, y))) m++; } return n ? m / n : 0;
}
/** 斜めの絵の中のものを、絵の上で (dx, dy) 動かしたときに立つ所。地面の上を動くので、上へ動かすと奥へ行って小さくなる。家にほとんど隠れるときは、家のすぐ前に立たせる */
export function standAt(q, o, dx, dy) {
  const { cam, H } = q, x = o.x + dx, most = cam.eye * 1.45, stand = (y) => { const [gx, gy] = cam.ground(x, y); return { ...onPicture({ ...o, gx, gy }, H, cam), x, y, s: y / cam.eye }; };
  let n = stand(Math.max(cam.eye * 0.4, Math.min(most, o.y + dy))); if (n.back && veiled(q, n) > 0.6) for (let y = n.y; n.back && y < most;) n = stand(y = Math.min(most, y + cam.eye * 0.01)); return n;
}

// ---------------------------------------------------------------- 画面に出すことば

export const OBJ_NAME = { sofa: 'ソファ', table: '食卓', chair: '椅子', stool: '丸椅子', bed: 'ベッド', desk: '机', low: '低い机', round: '丸い机', tv: 'テレビ台', rug: 'ラグ', plant: '観葉植物', zabuton: '座布団', tree: '木', car: '車', stone: '飛び石', hedge: '生垣', etree: '木', ehedge: '低い生垣', ecar: '車', people: '人' };
export const FACE_NAME = { wall: '外壁', recess: '外壁（奥の面）', roof: '屋根', band: '軒先・破風', wood: '木の部分' };
export const FLOORS = [['wood', '板'], ['tile', 'タイル'], ['tatami', '畳'], ['vinyl', '水まわり'], ['concrete', '土間'], ['deck', 'デッキ'], ['grass', '芝'], ['plain', '白']];
export const TONES = { wall: [['white', '白', '#f4f4f2'], ['light', 'うすいグレー', '#d6d7d8'], ['gray', 'グレー', '#a4a6a8'], ['dark', '濃いグレー', '#5f6267'], ['beige', 'ベージュ', '#e2d5bb'], ['brown', '茶', '#765f4b'], ['wood', '木', '#b98d57'], ['navy', '紺', '#6f8095'], ['green', '緑', '#93a08a']], roof: [['dark', '濃いグレー', '#595c62'], ['gray', 'グレー', '#9da0a4'], ['brown', '茶', '#7b6655']], band: [['dark', '濃いグレー', '#46484d'], ['gray', 'グレー', '#7d8085'], ['white', '白', '#eceeef'], ['beige', 'ベージュ', '#c9bc9f'], ['brown', '茶', '#5f4b3b'], ['wood', '木', '#93693a']] };
/** 足せるもの：[種類, 幅, 奥行（立面は高さ）] */
export const ADD = {
  plan: [['sofa', 1900, 850], ['table', 1600, 800], ['chair', 430, 440], ['bed', 1400, 2000], ['desk', 1100, 500], ['low', 1050, 520], ['tv', 1600, 400], ['rug', 1900, 1400], ['round', 800, 800], ['plant', 560, 560], ['zabuton', 430, 430], ['tree', 1700, 1700], ['car', 1760, 4450], ['stone', 680, 500]],
  elev: [['etree', 2000, 4200], ['ehedge', 2200, 400], ['ecar', 1700, 1480], ['people', 1900, 1680]],
};
/** 足すものを作る。(x,y) は図の中の mm */
export function newObj(kind, t, x, y, n) {
  const [, w, d] = ADD[kind === 'pers' ? 'elev' : kind].find((a) => a[0] === t);
  if (kind === 'pers') return { id: 'add' + n, t, gx: x, gy: y, w, h: d, n: 3, c: 0, r: 0 }; // 斜めの絵では (x,y) は平面の位置
  return kind === 'elev' ? { id: 'add' + n, t, x, w: t === 'people' ? undefined : w, h: d, n: 3, c: 0 } : { id: 'add' + n, t, x, y, w, d, r: t === 'car' ? 180 : 0, c: 0 };
}

export const MOVABLE = (t) => t === 'obj' || t === 'label';
