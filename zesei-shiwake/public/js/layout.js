// 画面とPDFの「位置と並び」の計算。描く処理（canvas）は app.js 側。

// 指を払った向き（dx, dy：画面の右と下が＋）から、どの扇に入るかを返す。
// 扇は真上から時計回りに n 等分。0 番目は「真上」から右へ 360/n 度。
export function wedgeIndex(dx, dy, n, startDeg = -90) {
  if (!n) return -1;
  let deg = (Math.atan2(dy, dx) * 180) / Math.PI - startDeg;
  deg = ((deg % 360) + 360) % 360;
  return Math.min(n - 1, Math.floor(deg / (360 / n)));
}

// 扇 i のまん中の向き（度）
export function wedgeMidDeg(i, n, startDeg = -90) {
  return startDeg + (360 / n) * (i + 0.5);
}

// 中心から deg の向きへ進んで、幅 w・高さ h の四角の縁に当たるまでの点（中心が 0,0）
export function rayToRect(deg, w, h) {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r), s = Math.sin(r);
  const t = Math.min(Math.abs(c) > 1e-9 ? w / 2 / Math.abs(c) : Infinity, Math.abs(s) > 1e-9 ? h / 2 / Math.abs(s) : Infinity);
  return { x: c * t, y: s * t };
}

// 払ったと見なすか（距離か速さが足りれば払った）
export function isFlick(dx, dy, ms, { dist = 70, speed = 0.55 } = {}) {
  const d = Math.hypot(dx, dy);
  return d >= dist || (d >= 24 && d / Math.max(ms, 1) >= speed);
}

// YYYY/MM/DD
export function formatDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}/${p(date.getMonth() + 1)}/${p(date.getDate())}`;
}

// "2026-11-30" → その日の Date（端末の時刻で）
export function parseYmd(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}

// 写真の左上に書く字：【業種】日付（2つのときは【A・B】）
export function labelText(names, date) {
  const d = formatDate(date);
  return `【${names.join('・')}】${d}`;
}

// PDFに入れる順：業者さんの並び順でまとめ、その中は取り込んだ順。
// 2つ選んだ写真は1つ目の業者さんのところに入れる。設定にない業者さん（長押しで書いた名前）は最後。
export function orderForPdf(photos, trades) {
  const rank = new Map(trades.map((t, i) => [t.id, i]));
  const keyOf = (p) => {
    const m = p.marks[0];
    if (m && m.id && rank.has(m.id)) return rank.get(m.id);
    return trades.length;
  };
  const nameOf = (p) => (p.marks[0] && !rank.has(p.marks[0].id) ? p.marks[0].name || '' : '');
  return photos
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => !p.excluded && p.marks.length > 0)
    .sort((a, b) => keyOf(a.p) - keyOf(b.p) || nameOf(a.p).localeCompare(nameOf(b.p), 'ja') || a.i - b.i)
    .map(({ p }) => p);
}

export function paginate(list, perPage) {
  const out = [];
  for (let i = 0; i < list.length; i += perPage) out.push(list.slice(i, i + perPage));
  return out;
}

// ページの中のマス（左上から右へ）
export function cellRects({ pageW, pageH, cols, rows, margin, gap, top = margin, bottom = margin }) {
  const cw = (pageW - margin * 2 - gap * (cols - 1)) / cols;
  const ch = (pageH - top - bottom - gap * (rows - 1)) / rows;
  const out = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) out.push({ x: margin + c * (cw + gap), y: top + r * (ch + gap), w: cw, h: ch });
  }
  return out;
}

// 写真を箱に入れるときの位置。contain = 全体が見える / cover = 箱いっぱい（はみ出しは切る）
// 返す値：写真のどこを切り出して（sx..）、箱のどこに置くか（dx..）
export function fitImage(iw, ih, box, mode) {
  const s = mode === 'cover' ? Math.max(box.w / iw, box.h / ih) : Math.min(box.w / iw, box.h / ih);
  if (mode === 'cover') {
    const sw = box.w / s, sh = box.h / s;
    return { sx: (iw - sw) / 2, sy: (ih - sh) / 2, sw, sh, dx: box.x, dy: box.y, dw: box.w, dh: box.h };
  }
  const dw = iw * s, dh = ih * s;
  return { sx: 0, sy: 0, sw: iw, sh: ih, dx: box.x + (box.w - dw) / 2, dy: box.y + (box.h - dh) / 2, dw, dh };
}

// 業者さんごとのまとまり（2つ選んだ写真は両方に入る）。設定の順、そのあと設定にない名前。
// resolve(mark) → {name,color}
export function tradeGroups(photos, trades, resolve) {
  const groups = new Map();
  trades.forEach((t) => groups.set(t.id, { key: t.id, name: t.name, color: t.color, photos: [] }));
  for (const p of photos) {
    if (p.excluded) continue;
    const seen = new Set();
    for (const m of p.marks) {
      const r = resolve(m);
      if (!r) continue;
      const key = m.id && groups.has(m.id) ? m.id : `n:${r.name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (!groups.has(key)) groups.set(key, { key, name: r.name, color: r.color, photos: [] });
      groups.get(key).photos.push(p);
    }
  }
  return [...groups.values()].filter((g) => g.photos.length);
}

// ファイル名に使えない字を除く
export function safeName(s) {
  return String(s || '').replace(/[\\/:*?"<>|\s]+/g, '').slice(0, 30);
}
