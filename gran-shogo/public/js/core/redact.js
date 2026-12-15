// Claude（や社外）に図面を見せる前の「黒塗り」。ブラウザでもテストでも同じコードを使う。
// 1. PDF の文字から、施主名・住所・電話・金額などらしい所を探す（findSensitive）
// 2. 画面で人が塗る所を足し引きする（スキャンは文字が入っていないので、図面枠などは手で塗る）
// 3. 塗ったページを画像にして、新しい PDF に入れ直す（writeImagePdf）
//    → 元の文字データ・作成者・ファイル名などは一切残らない。上から黒い四角を重ねるだけの「見かけの黒塗り」にはしない
import { norm } from './normalize.js';

// 黒塗りした PDF に入れる印。Claude Code の見張り（.claude/hooks/guard.cjs）はこの印がある PDF だけ開かせる
export const MARK = 'GranShogo-Kuronuri-1';

// この言葉の右（同じ行）とすぐ下にあるものも塗る（図面枠では見出しと中身が別のマスに入っていることが多い）
const LABELS = /(施主|建築主|建主|お客様|顧客|邸名|工事名|物件名|件名|工事場所|建設地|建築場所|所在地|地名地番|地番|住所|氏名|ご署名|署名|電話|携帯|TEL|FAX|E-?mail|メール|担当)/i;

const PREF = /(北海道|青森|岩手|宮城|秋田|山形|福島|茨城|栃木|群馬|埼玉|千葉|東京|神奈川|新潟|富山|石川|福井|山梨|長野|岐阜|静岡|愛知|三重|滋賀|京都|大阪|兵庫|奈良|和歌山|鳥取|島根|岡山|広島|山口|徳島|香川|愛媛|高知|福岡|佐賀|長崎|熊本|大分|宮崎|鹿児島|沖縄)(都|道|府|県)/;

const RULES = [
  // 「〇〇様」「〇〇邸」。仕様・同様・模様・様式などは除く
  ['名前', /(?<![仕同模多異態])様(?![式子々])|邸(?!宅)|殿|御中/],
  ['住所', PREF],
  ['住所', /\d+\s*丁目|\d+\s*番地|\d+\s*番\s*\d+\s*号|[一-龥]{1,5}[市区町村郡][一-龥]{1,6}\d/],
  ['郵便番号', /〒|(?<![\w-])\d{3}-\d{4}(?![\w-])/],
  ['電話', /(?<![\w-])0\d{1,4}[-(]\d{1,4}[-)]\d{3,4}(?![\w-])/],
  ['メール', /[\w.+-]+@[\w-]+\.[\w.]+/],
  ['金額', /¥|円|金額|合計|小計|税込|税抜|消費税|値引|見積/],
  ['金額', /(?<![\d.])\d{1,3}(,\d{3}){2,}(?![\d,])/], // 1,000,000 以上の数
];

/**
 * 塗る所を探す。
 * @param {{text:string,x:number,y:number,w:number,h:number}[]} chunks readPdf の chunks（y は文字の下端・上からの距離、単位は pt）
 * @returns {{x:number,y:number,w:number,h:number,why:string}[]} 塗る四角（pt・左上基準）
 */
export function findSensitive(chunks) {
  const out = [];
  const box = (c, why) => {
    const pad = c.h * 0.35;
    out.push({ x: c.x - pad, y: c.y - c.h * 1.15 - pad, w: c.w + pad * 2, h: c.h * 1.4 + pad * 2, why });
  };
  for (const c of chunks) {
    const t = norm(c.text);
    const hit = RULES.find(([, re]) => re.test(t));
    if (hit) box(c, hit[0]);
    if (!LABELS.test(t)) continue;
    box(c, '見出し');
    // 同じ行の右（文字の高さの20倍まで）と、すぐ下の行（左右が重なるもの）
    for (const d of chunks) {
      if (d === c) continue;
      const sameRow = Math.abs(d.y - c.y) < Math.max(c.h, d.h) * 0.6 && d.x >= c.x + c.w - 1 && d.x - (c.x + c.w) < c.h * 20;
      const below = d.y > c.y && d.y - c.y < Math.max(c.h, d.h) * 2.6 && d.x < c.x + c.w + c.h * 4 && d.x + d.w > c.x - c.h;
      if (sameRow || below) box(d, '見出しの中身');
    }
  }
  return mergeBoxes(out);
}

/** 重なる四角を1つにまとめる */
export function mergeBoxes(boxes) {
  const bs = boxes.map(b => ({ ...b }));
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
      const a = bs[i], b = bs[j];
      if (a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h) {
        const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
        bs[i] = { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y, why: a.why === b.why ? a.why : a.why + '・' + b.why };
        bs.splice(j, 1); changed = true; j--;
      }
    }
  }
  return bs;
}

/** ファイル名に使う物件の記号（hi・or など）。施主名がファイル名に残らないよう、英小文字と数字だけにする */
export function safeCode(s) {
  const c = String(s || '').trim().toLowerCase();
  return /^[a-z][a-z0-9]{0,7}$/.test(c) ? c : '';
}

const enc = new TextEncoder();

/**
 * JPEG のページ画像だけでできた PDF を作る（外の部品を使わない）。
 * @param {{jpeg:Uint8Array, px:number, py:number, w:number, h:number}[]} pages px,py=画像の画素数、w,h=用紙の大きさ（pt）
 * @returns {Uint8Array}
 */
export function writeImagePdf(pages) {
  const parts = []; const offs = []; let len = 0;
  const push = b => { const u = typeof b === 'string' ? enc.encode(b) : b; parts.push(u); len += u.length; };
  const obj = (n, body) => { offs[n] = len; push(`${n} 0 obj\n`); for (const b of [].concat(body)) push(b); push('\nendobj\n'); };
  push('%PDF-1.4\n');
  const n = pages.length;
  // 1=カタログ 2=ページの束 3=情報 そのあと ページごとに [ページ, 中身, 画像]
  const kids = pages.map((_, i) => `${4 + i * 3} 0 R`).join(' ');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${n} >>`);
  obj(3, `<< /Producer (${MARK}) /Title (${MARK}) >>`);
  pages.forEach((p, i) => {
    const pg = 4 + i * 3, ct = pg + 1, im = pg + 2;
    const w = +p.w.toFixed(2), h = +p.h.toFixed(2);
    const draw = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
    obj(pg, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>`);
    obj(ct, [`<< /Length ${draw.length} >>\nstream\n`, draw, '\nendstream']);
    obj(im, [`<< /Type /XObject /Subtype /Image /Width ${p.px} /Height ${p.py} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`, p.jpeg, '\nendstream']);
  });
  const total = 4 + n * 3;
  const xref = len;
  let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let i = 1; i < total; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
  push(x);
  push(`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const outU8 = new Uint8Array(len); let o = 0;
  for (const u of parts) { outU8.set(u, o); o += u.length; }
  return outU8;
}

/** 黒塗りの印が入っているか（PDF の中身を見る） */
export function hasMark(u8) {
  // writeImagePdf は情報（/Producer）を先頭近くに書く。ほかのソフトで保存し直すと末尾に移ることがあるので両方見る
  const dec = b => new TextDecoder('latin1').decode(b);
  const key = `/Producer (${MARK})`;
  return dec(u8.subarray(0, 8192)).includes(key) || dec(u8.subarray(Math.max(0, u8.length - 65536))).includes(key);
}
