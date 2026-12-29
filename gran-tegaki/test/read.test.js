// PDF の読み取りと、ページの見分け（架空の図面だけを使う）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPage, pageTexts } from '../public/js/read.js';
import { classify, pickPages, planRegions, clipSheet } from '../public/js/pages.js';
import { joinRow } from '../public/js/elev.js';
import { readScale } from '../public/js/walls.js';
import { roomName, floorOf } from '../public/js/dict.js';
import { file, openPdf, pdfjs, sheets, tinyPdf } from './helper.js';

test('見本のPDFを読むと、画面用の sample.json と同じ線・字になる', async () => {
  const doc = await openPdf(file('public/sample/sample.pdf')); assert.equal(doc.numPages, sheets.length);
  for (let i = 0; i < sheets.length; i++) {
    const s = await readPage(pdfjs, await doc.getPage(i + 1)), j = sheets[i];
    assert.equal(s.lines.length, j.lines.length); assert.equal(s.fills.length, j.fills.length); assert.deepEqual(s.texts.map((t) => t.s), j.texts.map((t) => t.s));
    for (const [k, l] of s.lines.entries()) assert.ok(l.p.every((v, n) => Math.abs(v - j.lines[k].p[n]) < 0.011) && Math.abs(l.lw - j.lines[k].lw) < 0.011);
    assert.ok(Math.abs(s.w - 1190.55) < 0.1 && Math.abs(s.h - 841.89) < 0.1);
  }
});

test('線の位置・太さ・色を、紙の左上を0として読む', async () => {
  const doc = await openPdf(tinyPdf('2 w 1 0 0 RG 50 60 m 150 60 l S 0.5 w 0 0 0 RG 20 20 100 40 re S BT /F1 12 Tf 200 100 Td (LDK) Tj ET')), s = await readPage(pdfjs, await doc.getPage(1));
  const red = s.lines.find((l) => l.c[0] > 200); assert.deepEqual(red.p.map(Math.round), [50, 240, 150, 240]); assert.ok(Math.abs(red.lw - 2) < 0.01);
  assert.ok(s.lines.some((l) => l.closed && Math.abs(l.lw - 0.5) < 0.01)); const t = s.texts.find((q) => q.s === 'LDK'); assert.ok(Math.abs(t.x - 200) < 0.5 && Math.abs(t.y - 200) < 0.5 && Math.abs(t.h - 12) < 0.5);
});

test('横向きに置いて回して見せるPDFも、見たままの向きで読む', async () => {
  const doc = await openPdf(tinyPdf('1 w 100 50 m 100 250 l S BT /F1 10 Tf 0 1 -1 0 200 100 Tm (HALL) Tj ET', { rotate: 90 })), page = await doc.getPage(1), s = await readPage(pdfjs, page);
  assert.deepEqual([Math.round(s.w), Math.round(s.h)], [300, 400]);
  const l = s.lines[0].p; assert.ok(Math.abs(l[1] - l[3]) < 0.01, '紙で縦の線が、見た目どおり横の線になる'); assert.ok(Math.abs(Math.abs(l[0] - l[2]) - 200) < 0.01);
  const t = (await pageTexts(page)).find((q) => q.s === 'HALL'); assert.ok(Math.abs(t.a % 360) < 1, '字もまっすぐ読める');
});

test('見本の2ページを、平面図・立面図と見分ける', () => {
  const [a, b] = sheets.map((s) => classify(s.texts, s.w, s.h));
  assert.deepEqual([a.kind, a.floor, a.title], ['plan', 1, '1階平面図']); assert.deepEqual([b.kind, b.dirs, b.title], ['elev', 4, '立面図']);
});

// 架空のページ：部屋名と図面名だけを並べる
const T = (s, x, y, h = 8) => ({ s, x, y, w: [...s].length * h, h, a: 0 });
const ROOMS = ['玄関', 'LDK', '洗面所', '浴室', 'トイレ', '寝室', 'ホール'];
const page = (title, extra = []) => [T(title, 1000, 815, 10), ...extra];
const rooms = (x0, y0 = 200) => ROOMS.map((s, i) => T(s, x0 + (i % 3) * 90, y0 + Math.floor(i / 3) * 90));

test('部屋名が並んでいても、設備図・伏図は間取りの絵にしない', () => {
  assert.equal(classify(page('1階平面図', rooms(200)), 1190, 842).kind, 'plan');
  assert.equal(classify(page('1階平面詳細図', rooms(200)), 1190, 842).kind, 'plan');
  for (const t of ['電気設備図', '1階床伏図', '給排水設備平面図', '天井伏図', '建具表', '面積表']) assert.notEqual(classify(page(t, rooms(200)), 1190, 842).kind, 'plan', t);
  assert.equal(classify(page('配置図', [T('道路', 300, 700)]), 1190, 842).kind, 'site');
});

test('はじめに使うページ：階ごとの平面図1枚ずつと、立面図1枚', () => {
  const texts = [page('案内図'), page('配置図', [T('道路', 300, 700)]), page('1階平面詳細図', rooms(200)), page('2階平面詳細図', rooms(200)), page('電気設備図', rooms(200)), page('立面図', ['東', '西', '南', '北'].map((d, i) => T(d + '側立面図', 200 + (i % 2) * 400, 300 + (i > 1) * 300)))];
  const L = texts.map((t, i) => ({ no: i + 1, ...classify(t, 1190, 842) })); assert.deepEqual(pickPages(L), [3, 4, 6]);
});

test('1枚に1階と2階が並ぶ図面は、左右に分けて読む', () => {
  const t = [...rooms(100), T('1階平面図 S=1/100', 180, 600), ...rooms(700), T('2階平面図 S=1/100', 780, 600), T('平面図', 1000, 815, 10)], c = classify(t, 1190, 842);
  assert.equal(c.kind, 'plan'); assert.deepEqual(c.regions.map((r) => r.floor), [1, 2]); assert.deepEqual(planRegions(joinRow(t), 1190, 842), c.regions);
  const sh = { w: 1190, h: 842, lines: [{ p: [100, 200, 300, 200] }, { p: [800, 200, 900, 200] }], fills: [], texts: t }, [a, b] = c.regions.map((r) => clipSheet(sh, r));
  assert.equal(a.lines.length, 1); assert.equal(b.lines[0].p[0], 800); assert.equal(a.texts.filter((q) => q.s === 'LDK').length, 1);
  assert.deepEqual(pickPages([{ no: 1, ...c }]), [1]);
});

test('縮尺を字から読む（1/50・1:100・S=1/60）', () => {
  for (const [s, v] of [['S=1/50', 50], ['縮尺 1:100', 100], ['1/60', 60]]) assert.equal(readScale([T(s, 1000, 800)]), v, s);
});

test('部屋名の書き方のちがいをそろえる', () => {
  const K = [['ＬＤＫ', 'ldk'], ['LDK(吹抜)', 'ldk'], ['リビング・ダイニング', 'ld'], ['主寝室', 'bed'], ['子供室①', 'kids'], ['こども部屋1', 'kids'], ['和室（6帖）', 'tatami'], ['小上がり', 'tatami'], ['6帖洋室', 'room'], ['ｳｫｰｸｲﾝｸﾛｰｾﾞｯﾄ', 'wic'], ['W.I.C', 'wic'], ['ウォークスルークローゼット', 'wic'], ['ファミリークローク', 'wic'],
    ['シューズクローク', 'shoes'], ['シューズインクローゼット', 'shoes'], ['土間収納', 'shoes'], ['洗面脱衣室', 'sanitary'], ['洗面・脱衣', 'sanitary'], ['ランドリールーム', 'utility'], ['脱衣室', 'utility'], ['家事コーナー', 'utility'], ['トイレ2', 'wc'], ['1616UB', 'bath'], ['吹抜け', 'void'], ['ウッドデッキ', 'deck'], ['タイルデッキ', 'terrace'], ['スタディコーナー', 'study'], ['玄関・ホール', 'hall'], ['リネン庫', 'closet'], ['クローゼット', 'closet']];
  for (const [s, k] of K) assert.equal(roomName(s)?.kind, k, s);
  assert.equal(roomName('和室（6帖）').jo, 6); assert.equal(roomName('和室（6帖）').ja, '和室'); assert.equal(roomName('子供室②').en, 'C.R ②');
});

test('部屋名に似た注記は、部屋名にしない', () => {
  for (const s of ['サッシ', '910', 'H=2400', '引違い戸', '', '(主寝室)', '洗面台', '洗濯機', '洗濯機置場', '玄関ドア', '収納用建具', '床下収納', '物干金物', 'ホール床色合わせ', '浴室乾燥機', 'パイプ付枕棚', 'カウンター', 'アクセントクロス']) assert.equal(roomName(s), null, s);
});

test('床の仕上げの言葉から、塗り方を決める', () => {
  for (const [s, k] of [['床:無垢フローリング', 'wood'], ['床:タイル300角', 'tile'], ['床:縁なし畳', 'tatami'], ['クッションフロア', 'vinyl'], ['モルタル金鏝', 'concrete']]) assert.equal(floorOf(s), k, s);
});
