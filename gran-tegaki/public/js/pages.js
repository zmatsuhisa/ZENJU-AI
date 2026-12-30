// PDF の全ページの字から「どのページが何の図面か」を見分ける（字だけを見るので速い）
import { norm, roomName } from './dict.js';
import { joinRow } from './elev.js';

const LABEL = /^(図面名称|図面名|図名|図面タイトル|TITLE|DRAWINGNAME)[:：]?$/i;
const PLAN = /平面(詳細|計画)?図|間取り?図|平面プラン|FLOORPLAN/i;
// 部屋名が並んでいても、間取りの絵にはしない図面
const OTHER = /設備|電気|照明|換気|給排?水|空調|天井|伏図|求積|面積|採光|耐力|筋かい|構造|軸組|家具|仕上げ?表|床暖|コンセント|展開|建具|断熱|防火|排煙|矩計|断面|部分詳細|案内|見取/;

/** 図面名：「図面名称」の右どなり → 表題欄のある下端・右端 → いちばん大きな「〜図」 */
export function sheetTitle(rows, w, h) {
  const lab = rows.find((r) => LABEL.test(r.s));
  if (lab) {
    const q = rows.filter((r) => r !== lab && /[図表]|仕様|一覧|リスト/.test(r.s) && r.s.length < 34).map((r) => { const dx = r.x0 - lab.x1, dy = Math.abs(r.cy - lab.cy), below = r.cy - lab.cy, over = Math.min(r.x1, lab.x1 + 220) - Math.max(r.x0, lab.x0 - 20); return { r, d: dx > -5 && dy < 22 ? dx + dy * 4 : below > 0 && below < 40 && over > 0 ? 60 + below * 3 : 1e9 }; }).sort((a, b) => a.d - b.d)[0];
    if (q && q.d < 400) return q.r.s;
  }
  const T = rows.filter((r) => /図(\(.*\))?$|図[S・,、]|図1[:/]/.test(r.s) && r.s.length < 34 && !/参照|注意|確認|承認/.test(r.s)), list = rows.filter((r) => /(表|リスト|一覧|仕様書)$/.test(r.s) && r.s.length < 20);
  const edge = [...T, ...list].filter((r) => r.cy > h * 0.88 || r.cx > w * 0.86);
  const big = (L) => [...L].sort((a, b) => b.h - a.h)[0];
  return (big(edge) || big(T) || { s: '' }).s;
}

const floorsIn = (s) => { const out = []; for (const m of norm(s).matchAll(/([1-4])(?=(?:[・,、.\-~〜]?[1-4])*(?:階|F))/g)) if (!out.includes(+m[1])) out.push(+m[1]); return out; };

/**
 * 1ページぶんの字から種類を決める。
 * @returns {{ kind:'plan'|'elev'|'site'|'other', title, floor, regions, rooms, dirs }}
 *  regions：1枚に1階と2階が並ぶときの、それぞれの範囲（紙の pt）
 */
export function classify(texts, w, h) {
  const rows = joinRow(texts), title = sheetTitle(rows, w, h), kinds = new Set(), t = norm(title);
  let rooms = 0; for (const q of texts) { const r = roomName(q.s); if (r) { rooms++; kinds.add(r.kind); } }
  const dirs = rows.filter((r) => /立面図?/.test(r.s) && /[東西南北]/.test(r.s) && r.s.length < 26).length;
  const regions = planRegions(rows, w, h), floor = floorsIn(title)[0] || (regions[0] && regions[0].floor) || 0;
  const out = { title, floor, regions, rooms, dirs, kind: 'other', also: null };
  const named = PLAN.test(t) && !OTHER.test(t.replace(PLAN, '')), rich = kinds.size >= 5;
  if (named && rich) out.kind = 'plan';
  else if (dirs >= 1 && (/立面/.test(t) || dirs >= 2)) out.kind = 'elev';
  else if (/配置図|外構/.test(t)) out.kind = 'site';
  else if (rich && !OTHER.test(t) && (regions.length || !t)) out.kind = 'plan';
  if (out.kind === 'plan' && dirs >= 1) out.also = 'elev';
  return out;
}

/** 1枚に「1階平面図」「2階平面図」が並ぶとき、題名ごとに範囲を分ける（題名は図の下にある前提） */
export function planRegions(rows, w, h) {
  const T = rows.filter((r) => PLAN.test(r.s) && /[1-4](階|F)/i.test(r.s) && r.s.length < 26 && r.cy < h * 0.93 && !OTHER.test(r.s.replace(PLAN, ''))), seen = new Set(), L = [];
  for (const r of T.sort((a, b) => b.h - a.h)) { const f = floorsIn(r.s)[0]; if (f && !seen.has(f)) { seen.add(f); L.push({ floor: f, title: r.s, r }); } }
  if (L.length < 2) return L.map((q) => ({ floor: q.floor, title: q.title, x0: 0, y0: 0, x1: w, y1: h }));
  const lines = []; for (const q of L.sort((a, b) => a.r.cy - b.r.cy)) { const l = lines.find((m) => Math.abs(m[0].r.cy - q.r.cy) < 40); if (l) l.push(q); else lines.push([q]); }
  const out = []; let top = 0;
  lines.forEach((l, i) => {
    const y1 = i === lines.length - 1 ? h * 0.93 : Math.max(...l.map((q) => q.r.y1)) + 6; l.sort((a, b) => a.r.cx - b.r.cx);
    l.forEach((q, j) => out.push({ floor: q.floor, title: q.title, x0: j ? (l[j - 1].r.cx + q.r.cx) / 2 : 0, x1: j < l.length - 1 ? (q.r.cx + l[j + 1].r.cx) / 2 : w, y0: top, y1 }));
    top = y1;
  });
  return out.sort((a, b) => a.floor - b.floor);
}

/** はじめに使うページを選ぶ：階ごとの平面図1枚ずつと、立面図のページ1枚 */
export function pickPages(list) {
  const plan = list.filter((p) => p.kind === 'plan'), use = [], seen = new Set();
  const rank = (p) => (/平面図/.test(p.title) ? 1 : 0) + p.rooms / 100;
  for (const p of [...plan].sort((a, b) => rank(b) - rank(a))) { const f = p.regions.length > 1 ? p.regions.map((r) => r.floor) : [p.floor || 1]; if (f.some((v) => seen.has(v))) continue; f.forEach((v) => seen.add(v)); use.push(p.no); }
  const elev = list.filter((p) => p.kind === 'elev' || p.also === 'elev').sort((a, b) => b.dirs - a.dirs)[0];
  if (elev && !use.includes(elev.no)) use.push(elev.no);
  return use.sort((a, b) => a - b);
}

/** ページの一部だけを取り出す（1枚に2つの平面図があるとき） */
export function clipSheet(sh, r) {
  if (!r || (r.x0 <= 0 && r.y0 <= 0 && r.x1 >= sh.w && r.y1 >= sh.h)) return sh;
  const mid = (p) => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); b = Math.max(b, p[i]); c = Math.min(c, p[i + 1]); d = Math.max(d, p[i + 1]); } return [(a + b) / 2, (c + d) / 2]; };
  const inR = ([x, y]) => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1;
  return { ...sh, lines: sh.lines.filter((l) => inR(mid(l.p))), fills: sh.fills.filter((l) => inR(mid(l.p))), texts: sh.texts.filter((t) => inR([t.x + t.w / 2, t.y])) };
}
