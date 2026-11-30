import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPdf } from '../public/js/pdf.js';
import { exifDate, parseExifDate } from '../public/js/exif.js';

test('PDFのしくみ（ページ数・場所の表が合っている）', () => {
  const fake = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
  const pdf = buildPdf([{ jpeg: fake, width: 10, height: 7 }, { jpeg: fake, width: 10, height: 7 }]);
  const s = Buffer.from(pdf).toString('latin1');
  assert.ok(s.startsWith('%PDF-1.4'));
  assert.match(s, /\/Count 2/);
  const xref = +/startxref\n(\d+)/.exec(s)[1];
  assert.ok(s.slice(xref).startsWith('xref\n0 9\n'));
  // 表に書いた場所に、その番号のものが本当にある
  const rows = s.slice(xref).split('\n').slice(3, 11);
  rows.forEach((r, i) => assert.ok(s.slice(+r.slice(0, 10)).startsWith(`${i + 1} 0 obj`), `obj ${i + 1}`));
});

function makeExifJpeg(dateStr, le = true) {
  // SOI + APP1(Exif) [TIFF: IFD0 { ExifIFD ptr } , ExifIFD { DateTimeOriginal }]
  const t = Buffer.alloc(80);
  const w16 = (o, v) => (le ? t.writeUInt16LE(v, o) : t.writeUInt16BE(v, o));
  const w32 = (o, v) => (le ? t.writeUInt32LE(v, o) : t.writeUInt32BE(v, o));
  t.write(le ? 'II' : 'MM', 0, 'latin1'); w16(2, 42); w32(4, 8);
  w16(8, 1); w16(10, 0x8769); w16(12, 4); w32(14, 1); w32(18, 26); w32(22, 0);
  w16(26, 1); w16(28, 0x9003); w16(30, 2); w32(32, 20); w32(36, 44); w32(40, 0);
  t.write(dateStr + '\0', 44, 'latin1');
  const app1 = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), t]);
  const head = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(app1.length + 2, 4);
  const b = Buffer.concat([head, app1, Buffer.from([0xff, 0xda, 0, 2])]);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
}

test('撮影日を読む（どちらの並びでも）', () => {
  for (const le of [true, false]) {
    const d = exifDate(makeExifJpeg('2026:11:28 14:05:09', le));
    assert.equal(d.getFullYear(), 2026); assert.equal(d.getMonth(), 10); assert.equal(d.getDate(), 28);
  }
  assert.equal(exifDate(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer), null); // PNG
  assert.equal(exifDate(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2]).buffer), null); // 撮影日なし
  assert.equal(parseExifDate('0000:00:00 00:00:00'), null);
});
