// ます目（ラスタ）の道具。図面を 1ます = 数mm の白黒の絵にして、壁の塗りつぶしや部屋の切り分けをする

/** 線を1ます幅で描く */
export function drawLine(a, W, H, x0, y0, x1, y1, v = 1) {
  let x = Math.round(x0), y = Math.round(y0);
  const ex = Math.round(x1), ey = Math.round(y1);
  const dx = Math.abs(ex - x), dy = -Math.abs(ey - y), sx = x < ex ? 1 : -1, sy = y < ey ? 1 : -1;
  let e = dx + dy;
  for (let n = 0; n < 200000; n++) {
    if (x >= 0 && y >= 0 && x < W && y < H) a[y * W + x] = v;
    if (x === ex && y === ey) break;
    const e2 = 2 * e;
    if (e2 >= dy) { e += dy; x += sx; }
    if (e2 <= dx) { e += dx; y += sy; }
  }
}

/** 横（または縦）に並んだ線と線の間が T ます以下なら塗る（二重線の壁の中を埋める） */
export function fillGaps(src, W, H, T, horizontal, out) {
  const n1 = horizontal ? H : W, n2 = horizontal ? W : H;
  const at = horizontal ? (i, j) => i * W + j : (i, j) => j * W + i;
  for (let i = 0; i < n1; i++) {
    let last = -1;
    for (let j = 0; j < n2; j++) {
      if (!src[at(i, j)]) continue;
      if (last >= 0 && j - last > 1 && j - last <= T) for (let k = last; k <= j; k++) out[at(i, k)] = 1;
      last = j;
    }
  }
  return out;
}

/** 四角い窓での縮め（erode）と広げ（dilate）。r は片側のます数 */
export function erode(src, W, H, r) { return box(src, W, H, r, true); }
export function dilate(src, W, H, r) { return box(src, W, H, r, false); }
function box(src, W, H, r, isErode) {
  if (r <= 0) return src.slice();
  const tmp = new Uint8Array(W * H), out = new Uint8Array(W * H);
  const need = 2 * r + 1;
  for (let y = 0; y < H; y++) {
    let s = 0; const o = y * W;
    for (let x = -r; x < W; x++) {
      if (x + r < W) s += src[o + x + r]; else if (isErode) s += 0;
      if (x - r - 1 >= 0) s -= src[o + x - r - 1];
      if (x >= 0) tmp[o + x] = isErode ? (s === need ? 1 : 0) : (s > 0 ? 1 : 0);
    }
  }
  for (let x = 0; x < W; x++) {
    let s = 0;
    for (let y = -r; y < H; y++) {
      if (y + r < H) s += tmp[(y + r) * W + x];
      if (y - r - 1 >= 0) s -= tmp[(y - r - 1) * W + x];
      if (y >= 0) out[y * W + x] = isErode ? (s === need ? 1 : 0) : (s > 0 ? 1 : 0);
    }
  }
  return out;
}
export const open = (a, W, H, r) => dilate(erode(a, W, H, r), W, H, r);
export const close = (a, W, H, r) => erode(dilate(a, W, H, r), W, H, r);

/**
 * つながったかたまりに番号を付ける。free(i) が真のますどうしを4方向でつなぐ
 * @returns {{ label:Int32Array, comps:Array<{id,area,x0,y0,x1,y1,edge}> }} 番号は1から
 */
export function components(W, H, free, eight = false) {
  const label = new Int32Array(W * H);
  const comps = [];
  const stack = new Int32Array(W * H);
  for (let s = 0; s < W * H; s++) {
    if (label[s] || !free(s)) continue;
    const id = comps.length + 1;
    const c = { id, area: 0, x0: W, y0: H, x1: 0, y1: 0, edge: false };
    let sp = 0;
    stack[sp++] = s; label[s] = id;
    while (sp) {
      const i = stack[--sp], x = i % W, y = (i / W) | 0;
      c.area++;
      if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x;
      if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) c.edge = true;
      if (x > 0 && !label[i - 1] && free(i - 1)) { label[i - 1] = id; stack[sp++] = i - 1; }
      if (x < W - 1 && !label[i + 1] && free(i + 1)) { label[i + 1] = id; stack[sp++] = i + 1; }
      if (y > 0 && !label[i - W] && free(i - W)) { label[i - W] = id; stack[sp++] = i - W; }
      if (y < H - 1 && !label[i + W] && free(i + W)) { label[i + W] = id; stack[sp++] = i + W; }
      if (eight) {
        if (x > 0 && y > 0 && !label[i - W - 1] && free(i - W - 1)) { label[i - W - 1] = id; stack[sp++] = i - W - 1; }
        if (x < W - 1 && y > 0 && !label[i - W + 1] && free(i - W + 1)) { label[i - W + 1] = id; stack[sp++] = i - W + 1; }
        if (x > 0 && y < H - 1 && !label[i + W - 1] && free(i + W - 1)) { label[i + W - 1] = id; stack[sp++] = i + W - 1; }
        if (x < W - 1 && y < H - 1 && !label[i + W + 1] && free(i + W + 1)) { label[i + W + 1] = id; stack[sp++] = i + W + 1; }
      }
    }
    comps.push(c);
  }
  return { label, comps };
}

/** 端までの距離（およそ。1ます=1）。inside(i) が真のますだけ */
export function distance(W, H, inside) {
  const d = new Float32Array(W * H);
  const D = Math.SQRT2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!inside(i)) { d[i] = 0; continue; }
    let v = 1e6;
    if (x === 0 || y === 0) v = 1;
    if (x > 0) v = Math.min(v, d[i - 1] + 1);
    if (y > 0) v = Math.min(v, d[i - W] + 1);
    if (x > 0 && y > 0) v = Math.min(v, d[i - W - 1] + D);
    if (x < W - 1 && y > 0) v = Math.min(v, d[i - W + 1] + D);
    d[i] = v;
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x;
    if (!d[i]) continue;
    let v = d[i];
    if (x === W - 1 || y === H - 1) v = Math.min(v, 1);
    if (x < W - 1) v = Math.min(v, d[i + 1] + 1);
    if (y < H - 1) v = Math.min(v, d[i + W] + 1);
    if (x < W - 1 && y < H - 1) v = Math.min(v, d[i + W + 1] + D);
    if (x > 0 && y < H - 1) v = Math.min(v, d[i + W - 1] + D);
    d[i] = v;
  }
  return d;
}

/** 四角の中の合計をすぐ出すための表（家具を置ける場所さがしに使う） */
export function sumTable(W, H, val) {
  const S = new Int32Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let r = 0;
    for (let x = 0; x < W; x++) { r += val(y * W + x); S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + r; }
  }
  return (x0, y0, x1, y1) => { // 右端・下端は含まない
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W, x1); y1 = Math.min(H, y1);
    if (x1 <= x0 || y1 <= y0) return 0;
    return S[y1 * (W + 1) + x1] - S[y0 * (W + 1) + x1] - S[y1 * (W + 1) + x0] + S[y0 * (W + 1) + x0];
  };
}
