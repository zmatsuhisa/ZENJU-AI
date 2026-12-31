// pdf.js で PDF を読む（ブラウザでも Node でも同じに動く。pdf.js は呼ぶ側が渡す）
import { toGlyph, findLegend, mergeLegends, findMarks, uprightMatrix, mulMatrix, tableCopies } from './core.js';
import { findWallLegend, mergeWallLegends, struckWalls, findWallMarks, excludeZones, findCodeWallMarks, dropDashes } from './walls.js';
import { findColumns } from './shapes.js';
import { mergeWords, findKisoLegend, findKisoMarks, findKisoList, linkOpenings, totalPlace } from './kiso.js';
import { gridLines, readPlanShape } from './kisoplan.js';
import { floorPages, gridLabels, fitAxis, upperWalls, placeUpper } from './upper.js';

/** ページごとの文字（toGlyph の形） */
export async function readGlyphs(doc) {
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const tc = await page.getTextContent();
    // 横向きに置いて回して見せているページも、正しい向きの座標で読む
    const M = uprightMatrix(page.rotate, page.view);
    const glyphs = [];
    const seen = new Map();
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      // 太字に見せるため同じ字を少しずつずらして何回も書いた図面がある。同じ字・ほぼ同じ位置は1つにする
      const g = toGlyph({ ...it, transform: mulMatrix(M, it.transform) }, n - 1);
      const k = `${g.s}|${Math.round(g.cx / 3)}|${Math.round(g.cy / 3)}`;
      const near = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => `${g.s}|${Math.round(g.cx / 3) + dx}|${Math.round(g.cy / 3) + dy}`));
      if (near.some((q) => (seen.get(q) || []).some((o) => Math.hypot(o.cx - g.cx, o.cy - g.cy) < 1.5))) continue;
      (seen.get(k) || seen.set(k, []).get(k)).push(g);
      glyphs.push(g);
    }
    pages.push({ glyphs });
  }
  return pages;
}

/**
 * ページの線分を取り出す（正しい向きの座標。[x0, y0, x1, y1, 線の太さ]）。
 * pdf.js 4.x の operator list を読み、座標変換（cm・q/Q・フォーム）をたどる。
 *  - pdf.js は描画命令を一定の数ごとに区切るので、1本の線の「始まり」と「終わり」が別々の命令に分かれることがある。
 *    図形をかき終える（線を引く・塗る）までをひとつづきとして読む（分けて読むと、その線が消えてしまう）
 *  - 切り抜きの範囲を決めるためだけの、目に見えない図形は入れない
 */
export async function readSegments(pdfjs, page, box = null) {
  const { OPS } = pdfjs;
  const ol = await page.getOperatorList();
  // 正しい向きの座標で返す（横向きに置いて回して見せているページ）
  const M0 = uprightMatrix(page.rotate, page.view);
  let m = M0, lw = 1;
  const stack = [];
  const save = () => stack.push([m, lw]);
  const restore = () => { [m, lw] = stack.pop() || [M0, 1]; };
  const ap = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const segs = [];
  const keep = (s) => !box || (Math.max(s[0], s[2]) >= box.x0 - 10 && Math.min(s[0], s[2]) <= box.x1 + 10 && Math.max(s[1], s[3]) >= box.y0 - 10 && Math.min(s[1], s[3]) <= box.y1 + 10);
  // かいている途中の図形
  let path = [], cur = null, start = null;
  const line = (p) => { if (cur) path.push([...cur, ...p]); cur = p; };
  // 曲線は短い線に分ける（円や弧の形を比べられるように）
  const bez = (p1, p2, p3) => {
    const p0 = cur || p3;
    for (let i = 1; i <= 6; i++) {
      const t = i / 6, u = 1 - t;
      line([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]);
    }
  };
  const close = () => { if (cur && start) line(start); cur = start; };
  const draw = () => {
    const w = lw * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
    for (const s of path) if (keep(s)) segs.push([...s, w]);
    path = []; cur = start = null;
  };
  const paints = new Set([OPS.stroke, OPS.closeStroke, OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const closes = new Set([OPS.closeStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  for (let i = 0; i < ol.fnArray.length; i++) {
    const fn = ol.fnArray[i], args = ol.argsArray[i];
    if (fn === OPS.save) save();
    else if (fn === OPS.restore) restore();
    else if (fn === OPS.transform) m = mulMatrix(m, args);
    else if (fn === OPS.setLineWidth) lw = args[0];
    else if (fn === OPS.setGState) { for (const [k, v] of args?.[0] || []) if (k === 'LW') lw = v; }
    else if (fn === OPS.paintFormXObjectBegin) { save(); if (Array.isArray(args?.[0]) && args[0].length === 6) m = mulMatrix(m, args[0]); }
    else if (fn === OPS.paintFormXObjectEnd) restore();
    else if (paints.has(fn)) { if (closes.has(fn)) close(); draw(); }
    else if (fn === OPS.endPath) { path = []; cur = start = null; }
    else if (fn === OPS.constructPath) {
      const [ops, nums] = args;
      let k = 0;
      for (const o of ops) {
        if (o === OPS.moveTo) { cur = start = ap(nums[k], nums[k + 1]); k += 2; }
        else if (o === OPS.lineTo) { line(ap(nums[k], nums[k + 1])); k += 2; }
        else if (o === OPS.curveTo) { bez(ap(nums[k], nums[k + 1]), ap(nums[k + 2], nums[k + 3]), ap(nums[k + 4], nums[k + 5])); k += 6; }
        else if (o === OPS.curveTo2) { bez(cur || ap(nums[k], nums[k + 1]), ap(nums[k], nums[k + 1]), ap(nums[k + 2], nums[k + 3])); k += 4; }
        else if (o === OPS.curveTo3) { const p3 = ap(nums[k + 2], nums[k + 3]); bez(ap(nums[k], nums[k + 1]), p3, p3); k += 4; }
        else if (o === OPS.rectangle) {
          const [x, y, w, h] = nums.slice(k, k + 4); k += 4;
          cur = start = ap(x, y);
          line(ap(x + w, y)); line(ap(x + w, y + h)); line(ap(x, y + h)); line(start);
        }
        else if (o === OPS.closePath) close();
      }
    }
  }
  return segs;
}

/** PDF の全ページの文字・線・大きさを読む */
export async function readDrawing(pdfjs, doc, onProgress = () => {}) {
  const pages = await readGlyphs(doc);
  const segs = [], sizes = [];
  for (let n = 1; n <= doc.numPages; n++) {
    onProgress(n, doc.numPages);
    const page = await doc.getPage(n);
    const [x0, y0, x1, y1] = page.view;
    const side = page.rotate % 180 !== 0;
    sizes.push({ w: side ? y1 - y0 : x1 - x0, h: side ? x1 - x0 : y1 - y0 });
    segs.push(await readSegments(pdfjs, page));
  }
  return { pages, segs, sizes };
}

/**
 * PDF を読んで、金物リスト・金物記号・壁の表・壁の記号・基礎までまとめて返す。
 * @returns interpret の結果
 */
export async function analyze(pdfjs, doc, onProgress = () => {}) {
  return interpret(await readDrawing(pdfjs, doc, onProgress));
}

/**
 * 読んだ文字と線から、何がどこにあるかを決める（pdf.js に依存しない）。
 * @returns { pages, legend, found, walls: { legend, marks, struck } | null, kiso: { legend, marks, list, planPages } | null, firstFloor, upper }
 */
export function interpret({ pages, segs, sizes }) {
  // 金物リスト・壁の表はページごとに読む（2階建ては1階と2階の柱伏図のそれぞれにあり、使わない行が違う）
  const tables = pages.map((p, i) => findLegend(p.glyphs, segs[i])).filter(Boolean);
  const wallTables = pages.map((p, i) => findWallLegend(p.glyphs, segs[i], i)).filter(Boolean);
  const legend = mergeLegends(tables), wallLegend = mergeWallLegends(wallTables);
  // 金物・壁の記号は伏図（平面）にしか出てこない。「伏図」とあるページだけで探す（詳細図の溶接の三角などを拾わないように）。
  // どのページにも当てはまらなければ全ページで探す。
  // 基礎伏図には壁の記号も描かれているが、現場では塗らないので除く（柱伏図などで探す）
  const planPages = pages.map((p) => {
    const t = p.glyphs.map((g) => g.s.replace(/\s+/g, '')).join(' ');
    return /伏図/.test(t) && !/基礎伏図/.test(t);
  });
  const usePage = (i) => !planPages.some(Boolean) || planPages[i];
  // 表の中・凡例の中は探さない（同じ見出しの表がほかのページにもあれば、その中も）
  const copies = {};
  for (const t of [tables[0], wallTables[0]]) for (const [k, v] of Object.entries(tableCopies(pages, t))) (copies[k] ??= []).push(...v);
  const exclude = excludeZones(pages.map((p) => p.glyphs), [...wallTables, ...tables], sizes);
  for (const [k, v] of Object.entries(copies)) (exclude[k] ??= []).push(...v);
  const found = legend ? findMarks(pages.map((p, i) => ({ glyphs: usePage(i) ? p.glyphs : [] })), legend, { exclude, segs }) : null;
  let walls = null;
  if (wallLegend) {
    const marks = wallLegend.rows.some((r) => r.code)
      // 番号で書く壁（6-1・12-1 など）：図面の字で探す
      ? findCodeWallMarks(pages.map((p, i) => ({ glyphs: usePage(i) ? p.glyphs : [] })), wallLegend, { exclude })
      : findWallMarks(segs.map((s, i) => ({ segs: usePage(i) ? s : [] })), wallLegend, { exclude });
    walls = { legend: wallLegend, marks, struck: struckWalls(wallLegend, marks) };
  }
  // 基礎図面：基礎伏図（「基礎伏図」とあるページ）の凡例と記号、基礎リスト（断面の一覧）
  let kiso = null;
  for (let i = 0; i < pages.length; i++) {
    const words = mergeWords(pages[i].glyphs);
    const isPlan = words.some((w) => /基礎伏図/.test(w.s.replace(/\s+/g, '')));
    const list = findKisoList(words, segs[i], i);
    if (!isPlan && !list) continue;
    kiso ??= { legend: null, marks: [], lists: [], planPages: [] };
    if (isPlan) {
      const lg = findKisoLegend(pages[i].glyphs, segs[i], i);
      if (lg && !kiso.legend) kiso.legend = lg;
      const ex = excludeZones([pages[i].glyphs], [], [sizes[i]])[0] || [];
      const pm = findKisoMarks(words, lg, ex);
      kiso.marks.push(...pm);
      kiso.planPages.push(i);
      // 立上り・人通口の開口・外まわり・空きスパンを図面の線から読む
      const solid = dropDashes(segs[i]), solidSet = new Set(solid), dashes = segs[i].filter((x) => !solidSet.has(x));
      const all = gridLines(dashes), names = gridLabels(pages[i].glyphs, all);
      // 名前（い・ろ・は…、1・2・3…）の付いた点線が通り芯。名前が読めない図面では、長い点線をすべて使う
      const sorted = (m) => [...m.values()].sort((p, q) => p - q);
      const grid = names.x.size > 2 && names.y.size > 2 ? { xs: sorted(names.x), ys: sorted(names.y) } : all;
      const shape = readPlanShape({ words, solid, dashes, grid, exclude: [lg?.box, ...ex].filter(Boolean) });
      if (shape) {
        linkOpenings(pm, shape.openings, shape.thick, shape.mmPt);
        if (shape.corners) (kiso.outer ??= []).push({ page: i, thick: shape.thick, corners: shape.corners });
        if (shape.spans.length) (kiso.spans ??= []).push(...shape.spans.map((x) => ({ page: i, ...x })));
      }
      const total = totalPlace(words, segs[i]);
      if (total) (kiso.totals ??= []).push({ page: i, ...total });
    }
    if (list) kiso.lists.push(list);
  }
  if (kiso && !kiso.legend && !kiso.marks.length && !kiso.lists.length) kiso = null;
  // 1階の伏図（「1階」と「伏図」が両方あるページ。基礎伏図は除く）：オメガの足元を桃にする
  const firstFloor = [];
  const fl0 = floorPages(pages);
  if (fl0.first != null) firstFloor.push(fl0.first);
  else pages.forEach((p, i) => {
    const t = p.glyphs.map((g) => g.s).join('').normalize('NFKC').replace(/\s+/g, '');
    if (/1階.*伏図/.test(t) && !/基礎伏図/.test(t)) firstFloor.push(i);
  });
  // 2階建て：2階の柱伏図の耐力壁（壁の記号）を、通り芯の名前で 1階の柱伏図に落とし込む
  let upper = null;
  const fl = fl0;
  if (walls && fl.first != null && fl.second != null && fl.first !== fl.second) {
    const gridOf = (i) => { const solid = new Set(dropDashes(segs[i])); return gridLines(segs[i].filter((x) => !solid.has(x))); };
    const g1 = gridOf(fl.first), g2 = gridOf(fl.second);
    const l1 = gridLabels(pages[fl.first].glyphs, g1), l2 = gridLabels(pages[fl.second].glyphs, g2);
    const fx = fitAxis(l2.x, l1.x), fy = fitAxis(l2.y, l1.y);
    const m2 = walls.marks.filter((m) => m.page === fl.second && !walls.struck.includes(m));
    if (fx && fy && m2.length) {
      const rows = new Map(walls.legend.rows.map((r) => [r.key, r]));
      const list = upperWalls(m2, g2, fx, fy, { solid: dropDashes(segs[fl.second]), columns: findColumns(segs[fl.second]), rowOf: (k) => rows.get(k) });
      // 1階の記号と重ならない所に引く
      const pad = (g, r) => ({ x0: g.cx - r, x1: g.cx + r, y0: g.cy - r, y1: g.cy + r });
      const boxes = [...(found?.marks || []).filter((g) => g.page === fl.first).map((g) => g.cell || pad(g, g.size * 1.2)),
        ...walls.marks.filter((m) => m.page === fl.first).map((m) => ({ x0: m.box.x0 - 2, x1: m.box.x1 + 2, y0: m.box.y0 - 2, y1: m.box.y1 + 2 }))];
      upper = { page: fl.first, from: fl.second, walls: placeUpper(list, boxes) };
    }
  }
  return { pages, legend, found, walls, kiso, firstFloor, upper };
}
