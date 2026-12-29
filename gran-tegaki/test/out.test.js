// 保存するPDFと、「図面を外へ送らない」決まり
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { imagePdf } from '../public/js/pdfout.js';
import { file, openPdf } from './helper.js';

// 16×8 画素の小さな写真（だいだい1色）
const JPG = Uint8Array.from(Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAIABADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAP/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAABf/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AKAATb//2Q==', 'base64'));

test('PDFで保存：A3の1ページに、絵が切れずに真ん中へ入る', async () => {
  for (const [w, h, W, H] of [[16, 8, 1190.55, 841.89], [8, 16, 841.89, 1190.55]]) {
    const doc = await openPdf(imagePdf(JPG, w, h, { paper: '#f4f1ea' })); assert.equal(doc.numPages, 1); const p = await doc.getPage(1), v = p.getViewport({ scale: 1 }); assert.ok(Math.abs(v.width - W) < 0.02 && Math.abs(v.height - H) < 0.02, 'A3の大きさと向き');
    const { OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs'), l = await p.getOperatorList(), i = l.fnArray.indexOf(OPS.transform), m = l.argsArray[i]; assert.ok(l.fnArray.includes(OPS.paintImageXObject), '写真が入っている');
    const mm = 72 / 25.4; assert.ok(Math.abs(m[0] / m[3] - w / h) < 0.001, '縦横の比が変わらない'); assert.ok(m[4] >= 8 * mm - 0.02 && m[5] >= 8 * mm - 0.02 && Math.abs(m[4] * 2 + m[0] - W) < 0.05 && Math.abs(m[5] * 2 + m[3] - H) < 0.05, 'ふちは8mm以上あけて真ん中');
  }
});

const list = (dir) => readdirSync(new URL('../' + dir, import.meta.url), { withFileTypes: true }).flatMap((d) => (d.name === 'vendor' ? [] : d.isDirectory() ? list(`${dir}/${d.name}`) : [`${dir}/${d.name}`]));
const own = list('public').filter((p) => /\.(js|html|css|svg)$/.test(p));

test('図面を外へ送る処理がない（通信は見本の読み込みだけ、読みに行く先は字の見た目だけ）', () => {
  assert.ok(own.length > 30);
  for (const p of own) {
    const s = file(p).toString('utf8'); assert.ok(!/XMLHttpRequest|WebSocket|sendBeacon|EventSource|RTCPeerConnection|<iframe|<form/.test(s), p);
    const f = [...s.matchAll(/\bfetch\(([^)]*\))/g)].map((m) => m[1]); if (f.length) { assert.equal(p, 'public/js/app.js'); assert.deepEqual(f, ["new URL('../sample/sample.json', import.meta.url)"]); }
    for (const [, host] of s.matchAll(/https?:\/\/([^/"'`\s)]+)/g)) assert.ok(['fonts.googleapis.com', 'fonts.gstatic.com', 'www.w3.org'].includes(host), `${p} ${host}`);
  }
});

test('見本は架空の図面だけ（人の名前・住所・会社名が入っていない）', () => {
  const s = JSON.parse(file('public/sample/sample.json')).flatMap((q) => q.texts.map((t) => t.s)).join('\n'); assert.match(s, /練習用|架空/); assert.ok(!/様邸|様|株式会社|有限会社|県|市|町|番地|℡|TEL|\d{2,4}-\d{2,4}-\d{4}/i.test(s));
});

test('同梱の書体には、使ってよい決まり（OFL）の文を付けている', () => {
  const f = readdirSync(new URL('../public/fonts', import.meta.url)); assert.deepEqual(f.sort(), ['ArchitectsDaughter.woff2', 'OFL-ArchitectsDaughter.txt', 'OFL-Yomogi.txt', 'Yomogi-JIS1.woff2']);
  for (const p of f.filter((q) => q.endsWith('.txt'))) assert.match(readFileSync(new URL('../public/fonts/' + p, import.meta.url), 'utf8'), /SIL OPEN FONT LICENSE Version 1\.1/i);
});
