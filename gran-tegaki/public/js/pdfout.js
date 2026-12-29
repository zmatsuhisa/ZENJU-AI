// 画像1枚を、A3 の PDF 1ページにする（外の部品を使わない、いちばん簡単な PDF）

const MMPT = 72 / 25.4, enc = new TextEncoder();
const hex = (c) => [1, 3, 5].map((i) => (parseInt(c.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');

/** jpeg: Uint8Array, w/h: 画素数, paper: 紙の色 '#rrggbb', size: [短い辺, 長い辺] mm（はじめは A3） */
export function imagePdf(jpeg, w, h, { paper = '#ffffff', size = [297, 420], margin = 8 } = {}) {
  const land = w > h, W = (land ? size[1] : size[0]) * MMPT, H = (land ? size[0] : size[1]) * MMPT, m = margin * MMPT, s = Math.min((W - 2 * m) / w, (H - 2 * m) / h), iw = w * s, ih = h * s, n = (v) => v.toFixed(2);
  const body = `q ${hex(paper)} rg 0 0 ${n(W)} ${n(H)} re f Q\nq ${n(iw)} 0 0 ${n(ih)} ${n((W - iw) / 2)} ${n((H - ih) / 2)} cm /I0 Do Q`;
  const parts = [], at = []; let len = 0; const put = (d) => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); len += b.length; };
  put('%PDF-1.4\n'); put(new Uint8Array([37, 226, 227, 207, 211, 10]));
  const obj = (i, head, data) => { at[i] = len; put(`${i} 0 obj\n${head}`); if (data) { put('\nstream\n'); put(data); put('\nendstream'); } put('\nendobj\n'); };
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>'); obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(W)} ${n(H)}] /Resources << /XObject << /I0 5 0 R >> >> /Contents 4 0 R >>`);
  obj(4, `<< /Length ${enc.encode(body).length} >>`, body);
  obj(5, `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
  const x = len; put(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map((i) => String(at[i]).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`);
  const out = new Uint8Array(len); let p = 0; for (const b of parts) { out.set(b, p); p += b.length; } return out;
}
