// JPEG 画像を1ページに1枚ずつ貼った PDF を作る（ライブラリなし・ブラウザの中だけ）。
// ページは canvas で描いて JPEG にしてから渡す。字も canvas で描くので、PDF に書体を入れなくてよい。

export const A3_LANDSCAPE = { w: 1190.55, h: 841.89 }; // 420mm × 297mm（1pt = 1/72インチ）

// pages: [{ jpeg: Uint8Array, width, height }]（width/height は JPEG の画素数）
export function buildPdf(pages, size = A3_LANDSCAPE) {
  const enc = new TextEncoder();
  const parts = [];
  let length = 0;
  const offsets = [];
  const put = (d) => {
    const b = typeof d === 'string' ? enc.encode(d) : d;
    parts.push(b);
    length += b.length;
  };
  const obj = (num, ...body) => {
    offsets[num] = length;
    put(`${num} 0 obj\n`);
    body.forEach(put);
    put('\nendobj\n');
  };
  const W = size.w.toFixed(2), H = size.h.toFixed(2);

  put('%PDF-1.4\n');
  put(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // 中身にバイナリがある印
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  pages.forEach((pg, i) => {
    const n = 3 + i * 3;
    obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`);
    const content = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
    obj(n + 1, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    obj(n + 2,
      `<< /Type /XObject /Subtype /Image /Width ${pg.width} /Height ${pg.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.jpeg.length} >>\nstream\n`,
      pg.jpeg,
      '\nendstream');
  });
  const count = 3 + pages.length * 3;
  const xref = length;
  let table = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let i = 1; i < count; i++) table += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  put(table);
  put(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let p = 0;
  for (const b of parts) { out.set(b, p); p += b.length; }
  return out;
}
