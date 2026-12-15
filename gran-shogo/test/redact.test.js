// 黒塗り（core/redact.js）のテスト。名前・住所などはすべて架空。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { findSensitive, writeImagePdf, hasMark, safeCode, MARK } from '../public/js/core/redact.js';

const c = (text, x, y, h = 10) => ({ text, x, y, w: text.length * h, h });
const hit = (boxes, chunk) => boxes.some(b => b.x <= chunk.x && b.y <= chunk.y - chunk.h && b.x + b.w >= chunk.x + chunk.w && b.y + b.h >= chunk.y);

test('名前・住所・電話・金額らしい文字を塗る', () => {
  const ch = [
    c('架空 太郎 様', 10, 20), c('架空邸 新築工事', 10, 60), c('〒000-0000', 10, 100), c('東京都架空区1丁目', 10, 140),
    c('TEL 03-0000-0000', 10, 180), c('合計 ¥12,345,000', 10, 220), c('kakuu@example.com', 10, 260), c('1,500,000', 300, 300),
  ];
  const boxes = findSensitive(ch);
  for (const x of ch) assert.ok(hit(boxes, x), x.text);
});

test('図面の普通の文字は塗らない', () => {
  const ch = [c('AW1 W1650xH1100', 10, 20), c('仕様書', 10, 60), c('同様', 10, 100), c('S=1/100', 10, 140), c('TA05369', 10, 180), c('2026/11/03', 10, 220), c('1,650', 10, 260), c('模様替え', 10, 300)];
  assert.deepEqual(findSensitive(ch), []);
});

test('見出しの右と下の中身も塗る（図面枠）', () => {
  const label = c('施主名', 500, 700), right = c('架空 花子', 600, 700), below = c('架空 次郎', 500, 718), far = c('A-01', 100, 400);
  const boxes = findSensitive([label, right, below, far]);
  assert.ok(hit(boxes, label) && hit(boxes, right) && hit(boxes, below));
  assert.ok(!hit(boxes, far));
});

test('物件の記号は英小文字と数字だけ', () => {
  assert.equal(safeCode(' HI '), 'hi');
  assert.equal(safeCode('or2'), 'or2');
  assert.equal(safeCode('架空'), '');
  assert.equal(safeCode('../x'), '');
});

// 1×1 の白い JPEG
const JPEG = Uint8Array.from(Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64'));

test('画像だけの PDF を作り、黒塗りの印が入る', async () => {
  const big = new Uint8Array(200000); big.set(JPEG); // 大きい画像でも先頭の印が見つかるか
  const u8 = writeImagePdf([{ jpeg: JPEG, px: 1, py: 1, w: 842, h: 595 }, { jpeg: JPEG, px: 1, py: 1, w: 595, h: 842 }]);
  assert.ok(hasMark(writeImagePdf([{ jpeg: big, px: 1, py: 1, w: 842, h: 595 }])));
  assert.ok(hasMark(u8));
  const doc = await pdfjs.getDocument({ data: u8.slice(), verbosity: 0 }).promise;
  assert.equal(doc.numPages, 2);
  const meta = await doc.getMetadata();
  assert.equal(meta.info.Producer, MARK);
  const p1 = await doc.getPage(1);
  assert.deepEqual(p1.view.map(Math.round), [0, 0, 842, 595]);
  assert.equal((await p1.getTextContent()).items.length, 0); // 文字データは残らない
  await doc.destroy();
  assert.ok(!hasMark(new TextEncoder().encode('%PDF-1.4\n/Producer (Word)\n%%EOF')));
});
