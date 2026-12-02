// 図面と、図面に付ける印（場所）の計算。描く処理は app.js 側。
// 写真の場所は p.pin = { plan: 図面のid, x, y }（x, y は図面の左上を0・右下を1にした割合）

// 図面に場所を付けた写真に、取り込んだ順で 1, 2, 3 … と番号を振る
// （PDFに入らない写真・まだの写真は数えない）
export function pinNumbers(photos) {
  const nums = new Map();
  let n = 0;
  for (const p of photos) if (p.pin && p.decided && !p.excluded) nums.set(p.id, ++n);
  return nums;
}

// 1 → ①、21 → ㉑ … 50 → ㊿。51 からは (51)
export function circled(n) {
  if (n >= 1 && n <= 20) return String.fromCharCode(0x2460 + n - 1);
  if (n >= 21 && n <= 35) return String.fromCharCode(0x3251 + n - 21);
  if (n >= 36 && n <= 50) return String.fromCharCode(0x32b1 + n - 36);
  return `(${n})`;
}

// 図面ごとに、その上に付く印。photos に入っている写真の印だけ（業者さんごとのPDFでは、その業者さんの分だけ）
export function plansWithPins(plans, photos, nums) {
  return plans
    .map((plan) => ({
      plan,
      pins: photos
        .filter((p) => p.pin && p.pin.plan === plan.id && nums.has(p.id))
        .map((p) => ({ id: p.id, x: p.pin.x, y: p.pin.y, no: nums.get(p.id), marks: p.marks }))
        .sort((a, b) => a.no - b.no),
    }))
    .filter((x) => x.pins.length);
}

// ---- 図面を見る窓の、拡大と移動 ----
// 見え方は { k: 倍率, tx, ty: 図面の左上が窓のどこにあるか }

// 図面の全体が窓に入る見え方
export function fitView(vw, vh, iw, ih) {
  const k = Math.min(vw / iw, vh / ih);
  return { k, tx: (vw - iw * k) / 2, ty: (vh - ih * k) / 2 };
}

// 窓の (cx, cy) を中心に、倍率を k2 にする（その点は動かない）
export function zoomAt(v, k2, cx, cy) {
  const r = k2 / v.k;
  return { k: k2, tx: cx - (cx - v.tx) * r, ty: cy - (cy - v.ty) * r };
}

// 図面が窓の外へ逃げないようにする。倍率は「全体」から8倍まで
export function clampView(v, vw, vh, iw, ih) {
  const min = Math.min(vw / iw, vh / ih);
  const k = Math.max(min, Math.min(min * 8, v.k));
  let { tx, ty } = k === v.k ? v : zoomAt(v, k, vw / 2, vh / 2);
  const w = iw * k, h = ih * k;
  tx = w <= vw ? (vw - w) / 2 : Math.min(0, Math.max(vw - w, tx));
  ty = h <= vh ? (vh - h) / 2 : Math.min(0, Math.max(vh - h, ty));
  return { k, tx, ty };
}

// 窓の上の点 → 図面の上の割合（図面の外なら null）
export function toPlan(v, px, py, iw, ih) {
  const x = (px - v.tx) / v.k / iw, y = (py - v.ty) / v.k / ih;
  return x < 0 || x > 1 || y < 0 || y > 1 ? null : { x, y };
}
