// 練習用の図面（public/sample/sample.pdf）を、画面がすぐ読める形（sample.json）にしておく。pdf.js を読み込む前に、最初の絵を出すため
// 使い方: node scripts/sample_json.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readPage } from '../public/js/read.js';

const at = (p) => new URL('../' + p, import.meta.url), r2 = (v) => Math.round(v * 100) / 100;
const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(at('public/sample/sample.pdf'))), cMapUrl: at('node_modules/pdfjs-dist/cmaps/').pathname, cMapPacked: true, standardFontDataUrl: at('node_modules/pdfjs-dist/standard_fonts/').pathname, verbosity: 0 }).promise;
const pages = [];
for (let i = 1; i <= doc.numPages; i++) {
  const s = await readPage(pdfjs, await doc.getPage(i));
  pages.push({ w: r2(s.w), h: r2(s.h), images: s.images, lines: s.lines.map((l) => ({ p: l.p.map(r2), lw: r2(l.lw), c: l.c, i: l.i, closed: l.closed })), fills: s.fills.map((f) => ({ p: f.p.map(r2), c: f.c, i: f.i })), texts: s.texts.map((t) => ({ ...t, x: r2(t.x), y: r2(t.y), w: r2(t.w), h: r2(t.h) })) });
}
writeFileSync(at('public/sample/sample.json'), '[\n' + pages.map((p) => JSON.stringify(p)).join(',\n') + '\n]\n');
console.log('sample.json', pages.length, 'ページ', readFileSync(at('public/sample/sample.json')).length, 'bytes');
