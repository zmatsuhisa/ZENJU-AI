// PDF の1ページから「線・塗り・文字」を取り出す（ブラウザでも Node でも同じに動く。pdf.js は呼ぶ側が渡す）
// 座標は用紙の左上が原点・右が x・下が y（単位は pt）

const mul = (a, b) => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];
const CURVE = 8; // 曲線を分ける数

/**
 * @returns {{w:number,h:number,lines:Array,fills:Array,texts:Array,images:number}}
 *  lines: { p:[x,y,x,y,…], lw, c:[r,g,b], i } … i は描かれた順番
 *  fills: { p:[…], c, i }
 *  texts: { s, x, y, w, h, a } … x,y は字の左下、a は角度（度）
 */
export async function readPage(pdfjs, page) {
  const { OPS } = pdfjs;
  const vp = page.getViewport({ scale: 1 });
  const ol = await page.getOperatorList();
  const lines = [], fills = [];
  let images = 0;
  let s = { lw: 1, st: [0, 0, 0], fi: [0, 0, 0], m: vp.transform };
  const stack = [];
  let subs = null;
  const rgb = (a) => [a[0], a[1], a[2]];

  for (let i = 0; i < ol.fnArray.length; i++) {
    const fn = ol.fnArray[i], a = ol.argsArray[i];
    switch (fn) {
      case OPS.save: stack.push({ ...s }); break;
      case OPS.restore: s = stack.pop() || s; break;
      case OPS.transform: s.m = mul(s.m, a); break;
      case OPS.setLineWidth: s.lw = a[0]; break;
      case OPS.setStrokeRGBColor: s.st = rgb(a); break;
      case OPS.setFillRGBColor: s.fi = rgb(a); break;
      case OPS.paintFormXObjectBegin:
        stack.push({ ...s });
        if (Array.isArray(a?.[0]) && a[0].length === 6) s.m = mul(s.m, a[0]);
        break;
      case OPS.paintFormXObjectEnd: s = stack.pop() || s; break;
      case OPS.paintImageXObject: case OPS.paintInlineImageXObject: case OPS.paintImageMaskXObject: images++; break;
      case OPS.constructPath: subs = addPath(OPS, a, s.m, subs || []); break;
      case OPS.stroke: case OPS.closeStroke: case OPS.fill: case OPS.eoFill:
      case OPS.fillStroke: case OPS.eoFillStroke: case OPS.closeFillStroke: case OPS.closeEOFillStroke: {
        if (!subs) break;
        const doStroke = fn !== OPS.fill && fn !== OPS.eoFill;
        const doFill = fn !== OPS.stroke && fn !== OPS.closeStroke;
        const lw = s.lw * Math.hypot(s.m[0], s.m[1]);
        for (const p of subs) {
          if (p.length < 4) continue;
          if (doFill) fills.push({ p, c: s.fi, i });
          if (doStroke) pushLine(lines, { p, lw, c: s.st, i });
        }
        subs = null;
        break;
      }
      case OPS.endPath: subs = null; break;
      default: break;
    }
  }

  const texts = await pageTexts(page);
  return { w: vp.width, h: vp.height, lines, fills, texts, images };
}

/** 字だけを取り出す（ページの種類を見分けるだけなら、これで足りる） */
export async function pageTexts(page) {
  const vp = page.getViewport({ scale: 1 }), tc = await page.getTextContent(), texts = [], seen = new Set();
  for (const it of tc.items) {
    if (!it.str || !it.str.trim()) continue;
    const m = mul(vp.transform, it.transform);
    const h = Math.hypot(m[2], m[3]);
    const t = { s: it.str, x: m[4], y: m[5], w: it.width, h, a: Math.round(Math.atan2(m[1], m[0]) * 180 / Math.PI) };
    // 太字に見せるため同じ字を重ねた図面がある。ほぼ同じ所の同じ字は1つにする
    const k = `${t.s}|${Math.round(t.x / 2)}|${Math.round(t.y / 2)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    texts.push(t);
  }
  return texts;
}

/** 続けて描かれ、端がつながる同じ太さの線は、1本の折れ線にまとめる（CADは曲線も短い直線に分けて書き出すため） */
function pushLine(lines, l) {
  const q = lines[lines.length - 1];
  if (q && !q.closed && q.lw === l.lw && q.c[0] === l.c[0] && q.c[1] === l.c[1] && q.c[2] === l.c[2]) {
    const n = q.p.length;
    if (Math.abs(q.p[n - 2] - l.p[0]) < 0.03 && Math.abs(q.p[n - 1] - l.p[1]) < 0.03) {
      for (let k = 2; k < l.p.length; k++) q.p.push(l.p[k]);
      closeCheck(q);
      return;
    }
  }
  l.p = [...l.p];
  closeCheck(l);
  lines.push(l);
}
function closeCheck(l) {
  const n = l.p.length;
  l.closed = n >= 8 && Math.abs(l.p[0] - l.p[n - 2]) < 0.03 && Math.abs(l.p[1] - l.p[n - 1]) < 0.03;
}

function addPath(OPS, [ops, c], m, subs) {
  const P = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  let sub = subs[subs.length - 1] || null;
  let k = 0;
  const to = (x, y) => { const q = P(x, y); if (!sub) { sub = [q[0], q[1]]; subs.push(sub); } else sub.push(q[0], q[1]); };
  const bez = (p1, p2, p3) => {
    const n = sub.length, x0 = sub[n - 2], y0 = sub[n - 1];
    for (let i = 1; i <= CURVE; i++) {
      const t = i / CURVE, u = 1 - t, b0 = u * u * u, b1 = 3 * u * u * t, b2 = 3 * u * t * t, b3 = t * t * t;
      sub.push(b0 * x0 + b1 * p1[0] + b2 * p2[0] + b3 * p3[0], b0 * y0 + b1 * p1[1] + b2 * p2[1] + b3 * p3[1]);
    }
  };
  for (const o of ops) {
    if (o === OPS.moveTo) { const q = P(c[k], c[k + 1]); sub = [q[0], q[1]]; subs.push(sub); k += 2; }
    else if (o === OPS.lineTo) { to(c[k], c[k + 1]); k += 2; }
    else if (o === OPS.curveTo) { if (!sub) to(c[k], c[k + 1]); bez(P(c[k], c[k + 1]), P(c[k + 2], c[k + 3]), P(c[k + 4], c[k + 5])); k += 6; }
    else if (o === OPS.curveTo2) { if (!sub) to(c[k], c[k + 1]); const n = sub.length; bez([sub[n - 2], sub[n - 1]], P(c[k], c[k + 1]), P(c[k + 2], c[k + 3])); k += 4; }
    else if (o === OPS.curveTo3) { if (!sub) to(c[k], c[k + 1]); const p3 = P(c[k + 2], c[k + 3]); bez(P(c[k], c[k + 1]), p3, p3); k += 4; }
    else if (o === OPS.rectangle) {
      const x = c[k], y = c[k + 1], w = c[k + 2], h = c[k + 3]; k += 4;
      sub = [...P(x, y), ...P(x + w, y), ...P(x + w, y + h), ...P(x, y + h), ...P(x, y)]; subs.push(sub);
    } else if (o === OPS.closePath) { if (sub && sub.length >= 4) sub.push(sub[0], sub[1]); }
  }
  return subs;
}
