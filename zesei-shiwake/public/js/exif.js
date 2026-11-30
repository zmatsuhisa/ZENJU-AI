// JPEG の中に書かれた撮影日時（Exif の DateTimeOriginal）を読む。
// 読めないとき（HEIC・スクリーンショット・加工した写真など）は null を返す。
export function exifDate(buffer) {
  const v = new DataView(buffer);
  if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;
  let p = 2;
  while (p + 4 <= v.byteLength) {
    if (v.getUint8(p) !== 0xff) return null;
    const marker = v.getUint8(p + 1);
    if (marker === 0xda || marker === 0xd9) return null; // 画像の本体に入ったら終わり
    const size = v.getUint16(p + 2);
    if (marker === 0xe1 && p + 10 <= v.byteLength && v.getUint32(p + 4) === 0x45786966) { // "Exif"
      return readTiff(v, p + 10, Math.min(v.byteLength, p + 2 + size));
    }
    p += 2 + size;
  }
  return null;
}

function readTiff(v, base, end) {
  if (base + 8 > end) return null;
  const order = v.getUint16(base);
  const le = order === 0x4949;
  if (!le && order !== 0x4d4d) return null;
  const u16 = (o) => v.getUint16(o, le);
  const u32 = (o) => v.getUint32(o, le);
  const ifd = (off) => {
    const at = base + off;
    if (off <= 0 || at + 2 > end) return new Map();
    const n = u16(at);
    const tags = new Map();
    for (let i = 0; i < n; i++) {
      const e = at + 2 + i * 12;
      if (e + 12 > end) break;
      tags.set(u16(e), { type: u16(e + 2), count: u32(e + 4), value: e + 8 });
    }
    return tags;
  };
  const text = (t) => {
    if (!t || t.type !== 2) return null;
    const at = t.count > 4 ? base + u32(t.value) : t.value;
    if (at + t.count > end) return null;
    let s = '';
    for (let i = 0; i < t.count; i++) {
      const c = v.getUint8(at + i);
      if (!c) break;
      s += String.fromCharCode(c);
    }
    return s;
  };
  const ifd0 = ifd(u32(base + 4));
  const exifPtr = ifd0.get(0x8769);
  const sub = exifPtr ? ifd(u32(exifPtr.value)) : new Map();
  return parseExifDate(text(sub.get(0x9003)) || text(sub.get(0x9004)) || text(ifd0.get(0x0132)));
}

// "2026:11:30 10:15:00" → Date
export function parseExifDate(s) {
  const m = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(s || '');
  if (!m || m[1] === '0000') return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  return Number.isNaN(d.getTime()) ? null : d;
}
