// 図面と、図面に付ける印（場所）の計算。描く処理は app.js 側。
// 写真の場所は p.pin = { plan: 図面のid, x, y }（x, y は図面の左上を0・右下を1にした割合）

// 番付：業者さんごとに、取り込んだ順で 1, 2, 3 … と番号を振る（PDFに入らない写真・まだの写真は数えない）
// 返すのは 写真のid → [その写真の印ごとの番号]（2つ・3つ選んだ写真は、業者さんごとに番号が1つずつ）
export function markKey(m, trades, resolve) {
  if (m.id && trades.some((t) => t.id === m.id)) return m.id;
  const r = resolve(m);
  return r ? `n:${r.name}` : null;
}

export function markNumbers(photos, trades, resolve) {
  const count = new Map(), out = new Map();
  for (const p of photos) {
    if (!p.decided || p.excluded || !p.marks.length) continue;
    const seen = new Set();
    out.set(p.id, p.marks.map((m) => {
      const k = markKey(m, trades, resolve);
      if (!k || seen.has(k)) return 0;
      seen.add(k);
      const n = (count.get(k) || 0) + 1;
      count.set(k, n);
      return n;
    }));
  }
  return out;
}

// 補足を1行の字にする：「はがれ・浮き／ドア上の角」
export function noteText(note) {
  if (!note) return '';
  const tags = (note.tags || []).filter(Boolean).join('・');
  const text = (note.text || '').trim();
  return [tags, text].filter(Boolean).join('／');
}

// 1 → ①、21 → ㉑ … 50 → ㊿。51 からは (51)
export function circled(n) {
  if (n >= 1 && n <= 20) return String.fromCharCode(0x2460 + n - 1);
  if (n >= 21 && n <= 35) return String.fromCharCode(0x3251 + n - 21);
  if (n >= 36 && n <= 50) return String.fromCharCode(0x32b1 + n - 36);
  return `(${n})`;
}

// 図面ごとに、その上に付く印。photos に入っている写真のうち、場所のあるものだけ
// info(p) → { no: 丸に入れる番号, colors: 丸の色 }（業者さんごとのPDFでは、その業者さんの番号と色）
export function plansWithPins(plans, photos, info) {
  return plans
    .map((plan) => ({
      plan,
      pins: photos
        .filter((p) => p.pin && p.pin.plan === plan.id)
        .map((p) => ({ id: p.id, x: p.pin.x, y: p.pin.y, ...info(p) }))
        .filter((p) => p.no)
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

// ---- 図面を回して見せる（見え方だけ。場所はいつも回さない図面の上の割合で持つ） ----
// rot: 'cw' 右に90度 / 'ccw' 左に90度 / '' 回さない
export function toDisp(x, y, rot) {
  if (rot === 'cw') return { x: 1 - y, y: x };
  if (rot === 'ccw') return { x: y, y: 1 - x };
  return { x, y };
}
export function fromDisp(x, y, rot) {
  if (rot === 'cw') return { x: y, y: 1 - x };
  if (rot === 'ccw') return { x: 1 - y, y: x };
  return { x, y };
}
// 横長の図面だけ回す（縦長の画面で大きく見せるため）
export const rotFor = (w, h, setting) => (w > h && (setting === 'cw' || setting === 'ccw') ? setting : '');
