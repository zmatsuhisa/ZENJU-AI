// パターンA（王道バリ）の印刷用しおり → ../plan-a.html → PDF
const fs = require('fs');
const path = require('path');
const qrcode = require('qrcode-generator');
const D = require('./data.js');
const { svgMap } = require('./map.js');

const IMG = path.join(__dirname, '..', 'img');
const credits = JSON.parse(fs.readFileSync(path.join(__dirname, 'credits.json'), 'utf8'));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const yen = n => n.toLocaleString('ja-JP') + '円';
const used = new Set();
const src = k => { const f = path.join(IMG, k + '.jpg'); if (!fs.existsSync(f)) return null; used.add(k); return 'data:image/jpeg;base64,' + fs.readFileSync(f).toString('base64'); };
const pic = (k, cap, cls = '') => { const s = src(k); return s ? `<figure class="${cls}"><img src="${s}" alt="${esc(cap)}"><figcaption>${esc(cap)}</figcaption></figure>` : ''; };
const qr = key => {
  const l = D.links[key]; const q = qrcode(0, 'M'); q.addData(l.url); q.make();
  const n = q.getModuleCount(); let p = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) p += `M${c} ${r}h1v1h-1z`;
  return `<div class="qr"><svg viewBox="-2 -2 ${n + 4} ${n + 4}"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${p}" fill="#111"/></svg><span>${esc(l.label)}</span></div>`;
};

const P = {
  gifu: { label: '岐阜', lon: 136.76, lat: 35.42 }, ngo: { label: '中部国際空港', lon: 136.81, lat: 34.86 },
  tpe: { label: '台北（乗継）', lon: 121.23, lat: 25.08 }, dps: { label: 'デンパサール空港', lon: 115.167, lat: -8.748 },
  smv: { label: 'スミニャックのヴィラ', lon: 115.160, lat: -8.688 }, potato: { label: 'ポテトヘッド', lon: 115.153, lat: -8.680 },
  ulu: { label: 'ウルワツ寺院', lon: 115.085, lat: -8.829 }, jim: { label: 'ジンバラン', lon: 115.162, lat: -8.775 },
  tirta: { label: 'ティルタ・エンプル', lon: 115.315, lat: -8.415 }, tegal: { label: 'テガララン棚田', lon: 115.279, lat: -8.433 },
  ubv: { label: 'ウブドのヴィラ', lon: 115.247, lat: -8.505 }, monkey: { label: 'モンキーフォレスト', lon: 115.259, lat: -8.519 },
  palace: { label: 'ウブド王宮', lon: 115.263, lat: -8.507 }, cook: { label: '料理教室', lon: 115.268, lat: -8.500 },
  market: { label: 'ウブド市場', lon: 115.2635, lat: -8.5085 }, spa: { label: 'スパ', lon: 115.266, lat: -8.513 },
};
const st = (k, n, o = {}) => ({ ...P[k], n, ...o });
const leg = (a, b, mode) => ({ from: P[a], to: P[b], mode });

const plan = D.plans[0];
const C = plan.color;
const dayX = [
  { // 1日目
    map: { stops: [st('gifu', 1, { home: true }), st('ngo', 2), st('tpe', 3), st('dps', 4)], legs: [leg('gifu', 'ngo', 'car'), leg('ngo', 'tpe', 'flight'), leg('tpe', 'dps', 'flight')], res: '50m', bbox: [100, -12, 146, 41], refs: true },
    moves: [['名鉄岐阜 → 中部国際空港', '電車 約70分'], ['中部 → 台北', '飛行機 約3時間半'], ['台北 → デンパサール', '飛行機 約5時間'], ['空港 → スミニャック', '車 約40分']],
    pics: [['centrair', '中部国際空港セントレア'], ['dps', 'デンパサール空港の到着ゲート']],
  },
  { // 2日目
    map: { stops: [st('smv', 1, { home: true }), st('potato', 2), st('ulu', 3), st('jim', 4)], legs: [leg('smv', 'potato', 'car'), leg('potato', 'ulu', 'car'), leg('ulu', 'jim', 'car'), leg('jim', 'smv', 'car')] },
    moves: [['ヴィラ → ポテトヘッド', '車 約10分'], ['ポテトヘッド → ウルワツ', '車 約1時間'], ['ウルワツ → ジンバラン', '車 約30分'], ['ジンバラン → ヴィラ', '車 約40分']],
    pics: [['seminyak', 'スミニャックのビーチ'], ['uluwatu', '断崖のウルワツ寺院'], ['kecak', '夕日のケチャダンス']],
  },
  { // 3日目
    map: { stops: [st('smv', 1, { home: true }), st('tirta', 2), st('tegal', 3), st('ubv', 4, { home: true }), st('monkey', 5), st('palace', 6)], legs: [leg('smv', 'tirta', 'car'), leg('tirta', 'tegal', 'car'), leg('tegal', 'ubv', 'car'), leg('ubv', 'monkey', 'car'), leg('monkey', 'palace', 'walk')] },
    moves: [['スミニャック → ティルタ・エンプル', '車 約1時間半'], ['ティルタ・エンプル → テガララン', '車 約20分'], ['テガララン → ウブドのヴィラ', '車 約30分'], ['モンキーフォレスト → 王宮', '徒歩 約15分']],
    pics: [['tirta', 'ティルタ・エンプルの沐浴'], ['cover', 'テガララン棚田'], ['legong', 'レゴンダンス']],
  },
  { // 4日目
    map: { stops: [st('ubv', 1, { home: true }), st('cook', 2), st('market', 3), st('spa', 4)], legs: [leg('ubv', 'cook', 'car'), leg('cook', 'market', 'walk'), leg('market', 'spa', 'walk'), leg('spa', 'ubv', 'car')], minSpan: 0.035 },
    moves: [['ヴィラ → 料理教室', '送迎 約15分'], ['料理教室 → ウブド市場', '徒歩 約10分'], ['市場 → スパ', '徒歩 約10分'], ['スパ → ヴィラ', '車 約15分']],
    pics: [['cooking', '料理教室で作るバリ料理'], ['market', 'ウブドの町'], ['bebek', 'ベベッ（アヒル）料理']],
  },
  { // 5日目
    map: { stops: [st('ubv', 1, { home: true }), st('dps', 2)], legs: [leg('ubv', 'dps', 'car')] },
    moves: [['ウブド → デンパサール空港', '車 約1時間半'], ['デンパサール → 台北 → 中部', '飛行機 約10時間'], ['中部 → 岐阜', '電車 約70分']],
    pics: [['nasigoreng', '空港で最後のナシゴレンを']],
  },
];

const commonSum = D.common.reduce((a, c) => a + c[1], 0);
const stay = plan.stay.reduce((a, s) => a + s[2], 0);
const act = plan.days.flatMap(d => d.items).reduce((a, i) => a + i[3], 0);
const ex = plan.extra.reduce((a, e) => a + e[1], 0);
const total = commonSum + stay + act + ex;
const dayCost = plan.days.map(d => d.items.reduce((a, i) => a + i[3], 0));

// 全体マップ
const overview = svgMap({
  w: 1000, h: 640, color: C, bbox: [114.95, -8.92, 115.45, -8.33],
  stops: [st('dps', '✈'), st('smv', '泊', { home: true }), st('ulu', '2'), st('jim', '2'), st('tirta', '3'), st('tegal', '3'), st('ubv', '泊', { home: true })],
  legs: [leg('dps', 'smv', 'car'), leg('smv', 'ulu', 'car'), leg('ulu', 'jim', 'car'), leg('smv', 'tirta', 'car'), leg('tirta', 'tegal', 'car'), leg('tegal', 'ubv', 'car'), leg('ubv', 'dps', 'car')],
});

const page = (inner, cls = '') => `<section class="page ${cls}">${inner}<footer class="pf">インドネシア旅のしおり ① 王道バリ</footer></section>`;

const dayPages = plan.days.map((d, i) => {
  const x = dayX[i];
  const map = svgMap({ w: 1000, h: 560, color: C, ...x.map });
  return page(`
  <header class="dhd"><span class="dn">${i + 1}日目</span><div><p>${esc(d.d)}</p><h2>${esc(d.t)}</h2></div><b>${yen(dayCost[i])}<small>この日の費用／人</small></b></header>
  <div class="dmap">${map}<p class="mn">地図の線は直線で表しています（実際の道順とは違います）。数字は回る順番、黄色は泊まる場所。</p></div>
  <ol class="moves">${x.moves.map(m => `<li><span>${esc(m[0])}</span><em>${esc(m[1])}</em></li>`).join('')}</ol>
  <div class="pics n${x.pics.length}">${x.pics.map(p => pic(p[0], p[1])).join('')}</div>
  <ol class="tl">${d.items.map(it => `<li><time>${esc(it[0])}</time><div><b>${esc(it[1])}</b>${it[2] ? `<small>${esc(it[2])}</small>` : ''}</div><em>${it[3] ? yen(it[3]) : ''}</em></li>`).join('')}</ol>`, 'day');
}).join('');

const qrKeys = [...new Set(plan.days.flatMap(d => d.items.map(i => i[4])).filter(Boolean))];

const html = `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><title>インドネシア旅のしおり ① 王道バリ</title>
<link href="https://fonts.googleapis.com/css2?family=Zen+Maru+Gothic:wght@500;700;900&family=Zen+Kaku+Gothic+New:wght@400;500;700&display=swap" rel="stylesheet">
<style>
@page{size:A4;margin:0}
*{box-sizing:border-box}
body{margin:0;font:12.5px/1.6 "Zen Kaku Gothic New",sans-serif;color:#13201f;background:#888}
h1,h2,h3,.dn,.big{font-family:"Zen Maru Gothic",sans-serif;margin:0}
.page{width:210mm;height:297mm;position:relative;overflow:hidden;background:#fffdf8;break-after:page;padding:14mm 14mm 16mm;margin:0 auto 10px}
.pf{position:absolute;left:14mm;right:14mm;bottom:7mm;font-size:10px;color:#7a8583;border-top:1px solid #e3e0d6;padding-top:4px}
img{display:block;width:100%;height:100%;object-fit:cover}
figure{margin:0;position:relative;overflow:hidden;border-radius:10px}
figcaption{position:absolute;left:8px;bottom:8px;background:#000a;color:#fff;font-size:11px;padding:2px 8px;border-radius:99px}
.map{display:block;width:100%;height:auto;border-radius:12px}
.map .lab{font:700 13px "Zen Kaku Gothic New",sans-serif;fill:#13201f}
.map .num{font:900 14px "Zen Maru Gothic",sans-serif;fill:#fff}
.map .ref{font:500 14px "Zen Kaku Gothic New",sans-serif;fill:#6d7f78;text-anchor:middle;letter-spacing:.1em}
.map .sc{font:700 11px sans-serif;fill:#13201f}
/* 表紙 */
.cover{padding:0;color:#fff;background:${C}}
.cover figure{position:absolute;inset:0;border-radius:0}
.cover figure::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,#0000 35%,#000c 100%)}
.cover figcaption{display:none}
.cv{position:absolute;left:16mm;right:16mm;bottom:22mm}
.cv .tag{display:inline-block;background:#f6a800;color:#13201f;font-weight:700;padding:3px 14px;border-radius:99px;font-size:14px}
.cv h1{font-size:60px;line-height:1.05;margin:14px 0 8px}
.cv p{font-size:16px;margin:4px 0}
.cv .big{font-size:40px;color:#f6a800}
.cover .pf{color:#fffa;border-color:#fff4}
/* 全体 */
h2{font-size:26px;line-height:1.2}
.sec{display:flex;align-items:baseline;gap:12px;margin-bottom:10px}
.sec span{background:${C};color:#fff;font:900 13px "Zen Maru Gothic";padding:2px 12px;border-radius:8px}
.strip{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin:12px 0}
.strip div{background:#fff;border:1px solid #e3e0d6;border-top:5px solid ${C};border-radius:8px;padding:8px}
.strip b{display:block;font-size:13px}
.strip small{color:#5b6765;font-size:11px;line-height:1.4;display:block}
.strip em{font-style:normal;font-weight:700;color:${C}}
.two{display:grid;grid-template-columns:1fr 1fr;gap:14px}
table{border-collapse:collapse;width:100%}
td{padding:5px 6px;border-bottom:1px solid #e3e0d6;vertical-align:top}
td:last-child{text-align:right;white-space:nowrap;font-weight:700}
.tot td{font-size:18px;color:${C};border-bottom:3px solid ${C};font-weight:900}
/* 日ページ */
.dhd{display:grid;grid-template-columns:auto 1fr auto;gap:14px;align-items:center;margin-bottom:8px}
.dn{background:${C};color:#fff;font-size:22px;padding:8px 14px;border-radius:12px}
.dhd p{margin:0;color:#5b6765;font-weight:700}
.dhd b{font:900 22px "Zen Maru Gothic";color:${C};text-align:right}
.dhd small{display:block;font:500 10px "Zen Kaku Gothic New";color:#5b6765}
.mn{margin:3px 0 0;font-size:10px;color:#7a8583}
.moves{list-style:none;padding:0;margin:6px 0;display:flex;flex-wrap:wrap;gap:5px}
.moves li{background:#e8f3f2;border-radius:99px;padding:3px 10px;font-size:11px}
.moves em{font-style:normal;font-weight:700;color:${C};margin-left:6px}
.pics{display:grid;gap:6px;height:39mm;margin:6px 0}
.pics.n1{grid-template-columns:1fr}.pics.n2{grid-template-columns:1fr 1fr}.pics.n3{grid-template-columns:1fr 1fr 1fr}
.tl{list-style:none;margin:0;padding:0}
.tl li{display:grid;grid-template-columns:3.4em 1fr auto;gap:10px;padding:5px 0;border-bottom:1px dashed #d9d5c8}
.tl time{font-weight:700;color:${C}}
.tl b{display:block}
.tl small{display:block;color:#5b6765;font-size:11px;line-height:1.45}
.tl em{font-style:normal;font-weight:700}
/* 情報ページ */
.qrs{display:grid;grid-template-columns:repeat(6,1fr);gap:8px}
.qr{text-align:center;font-size:9.5px;line-height:1.3;border:1px solid #e3e0d6;border-radius:8px;padding:5px;background:#fff}
.qr svg{width:100%;display:block}
.cards{display:grid;grid-template-columns:1fr 1fr 1fr;gap:7px}
.cards div{border:1px solid #e3e0d6;border-radius:8px;padding:7px 9px;background:#fff}
.cards b{display:block;font-size:12.5px}
.cards p{margin:0;font-size:11px;color:#5b6765;line-height:1.45}
.steps{list-style:none;padding:0;margin:0}
.steps li{display:grid;grid-template-columns:7em 1fr;gap:10px;padding:5px 0;border-bottom:1px solid #e3e0d6}
.steps b{color:${C}}
.pack{columns:3;list-style:none;padding:0;margin:0}
.pack li{padding:3px 0 3px 22px;position:relative;font-size:12px}
.pack li::before{content:"";position:absolute;left:0;top:6px;width:13px;height:13px;border:2px solid ${C};border-radius:3px}
h3{font:700 16px "Zen Maru Gothic";margin:14px 0 6px}
.cred{font-size:9px;color:#5b6765;columns:2;padding-left:14px}
@media print{body{background:none}.page{margin:0}}
</style></head><body>

<section class="page cover">${pic('cover', '')}<div class="cv">
  <span class="tag">2027年2月16日（火）→ 20日（土）・4泊5日</span>
  <h1>インドネシア<br>旅のしおり ①</h1>
  <p style="font-size:24px;font-weight:700">王道バリ ― スミニャック 2泊 ＋ ウブド 2泊</p>
  <p>岐阜から友だち4人で。海の夕日とケチャ、棚田と寺院、スパと料理教室。</p>
  <p style="margin-top:14px">1人あたり 約 <span class="big">${yen(total)}</span></p>
</div><footer class="pf">インドネシア旅のしおり ① 王道バリ</footer></section>

${page(`
  <div class="sec"><span>全体の動き</span><h2>5日間でバリ島の南と中部をぐるり</h2></div>
  ${overview}
  <p class="mn">黄色＝泊まる場所（前半スミニャック、後半ウブド）。数字は何日目に行くか。</p>
  <div class="strip">${plan.days.map((d, i) => `<div><b>${i + 1}日目 ${esc(d.d)}</b><small>${esc(d.t)}</small><em>${yen(dayCost[i])}</em></div>`).join('')}</div>
  <div class="two">
    <div><h3>泊まるところ</h3><table>${plan.stay.map(s => `<tr><td><b>${esc(s[0])}</b><br><small>${esc(s[1])}</small></td><td>${yen(s[2])}</td></tr>`).join('')}</table></div>
    <div><h3>費用のまとめ（1人あたり）</h3><table>
      <tr><td>共通費用（航空券・ビザ・税・保険など）</td><td>${yen(commonSum)}</td></tr>
      <tr><td>宿泊（4人割り）</td><td>${yen(stay)}</td></tr>
      <tr><td>観光・移動・食事</td><td>${yen(act)}</td></tr>
      <tr><td>軽食・チップ・雑費</td><td>${yen(ex)}</td></tr>
      <tr class="tot"><td>合計</td><td>${yen(total)}</td></tr></table></div>
  </div>`)}

${dayPages}

${page(`
  <div class="sec"><span>お金</span><h2>費用の内訳（1人あたり）</h2></div>
  <div class="two">
    <div><h3>全プラン共通</h3><table>${D.common.map(c => `<tr><td>${esc(c[0])}<br><small style="color:#5b6765">${esc(c[2])}</small></td><td>${yen(c[1])}</td></tr>`).join('')}<tr class="tot"><td>小計</td><td>${yen(commonSum)}</td></tr></table></div>
    <div><h3>現地でかかるお金</h3><table>${plan.days.map((d, i) => `<tr><td>${i + 1}日目 ${esc(d.t)}</td><td>${yen(dayCost[i])}</td></tr>`).join('')}
      <tr><td>宿泊 4泊</td><td>${yen(stay)}</td></tr>${plan.extra.map(e => `<tr><td>${esc(e[0])}</td><td>${yen(e[1])}</td></tr>`).join('')}
      <tr class="tot"><td>小計</td><td>${yen(stay + act + ex)}</td></tr></table>
      <p class="mn" style="font-size:11px">現地払いは約 ${((stay + act + ex) * D.RATE / 10000).toLocaleString('ja-JP')}万ルピア。1円≒100ルピアの目安。買い物代は別。</p></div>
  </div>
  <h3>行く場所の地図QR（スマホで読むとGoogleマップが開きます）</h3>
  <div class="qrs">${qrKeys.map(qr).join('')}</div>
  <h3>公式サイトQR</h3>
  <div class="qrs">${['evoa', 'lovebali', 'allid', 'tabireg', 'anzen', 'ryoji'].map(qr).join('')}</div>`)}

${page(`
  <div class="sec"><span>準備</span><h2>出発前にやること</h2></div>
  <ol class="steps">${D.prep.map(s => `<li><b>${esc(s[0])}</b><span>${esc(s[1])}</span></li>`).join('')}</ol>
  <h3>知っておきたい注意事項</h3>
  <div class="cards">${D.cautions.map(c => `<div><b>${esc(c[0])}</b><p>${esc(c[1])}</p></div>`).join('')}
    <div><b>時差 −1時間</b><p>日本が12時のときバリは11時</p></div>
    <div><b>1万円 ≒ 100万ルピア</b><p>10,000ルピア ≒ 100円で計算</p></div>
    <div><b>緊急連絡</b><p>警察110・救急118／総領事館 +62-361-227628</p></div></div>
  <h3>持ち物チェック</h3>
  <ul class="pack">${D.packing.filter(p => !p.includes('Bのみ') && !p.includes('Bの')).map(p => `<li>${esc(p)}</li>`).join('')}</ul>
  <div class="pics n2" style="height:42mm;margin-top:12px">${pic('tanahlot', '寄り道候補：タナロット寺院（2日目の夕日の代案）')}${pic('lempuyang', '寄り道候補：ランプヤン寺院「天国の門」')}</div>`)}

${page(`
  <div class="sec"><span>おまけ</span><h2>似た旅先・次の候補</h2></div>
  <div class="cards">${D.similar.map(s => `<div><b>${esc(s[0])}</b><p>${esc(s[1])}</p></div>`).join('')}</div>
  <h3>メモ</h3>
  <div style="height:95mm;background:repeating-linear-gradient(#fffdf8 0 27px,#e3e0d6 27px 28px);border-radius:8px"></div>
  <h3>使ったオープンソース</h3>
  <ul class="cred" style="columns:1;font-size:10px">
    <li>kazuhikoarase/qrcode-generator（QRコード, MIT）github.com/kazuhikoarase/qrcode-generator</li>
    <li>nvkelso/natural-earth-vector（地図の海岸線, パブリックドメイン）github.com/nvkelso/natural-earth-vector</li>
    <li>googlefonts/zen-marugothic・zen-kakugothic（書体, SIL OFL）</li></ul>
  <h3>写真（Wikimedia Commons）</h3>
  <ul class="cred">${[...used].filter(k => credits[k]).map(k => `<li>${esc(credits[k].title.replace('File:', ''))} ― ${esc(credits[k].artist || '')}（${esc(credits[k].license)}）</li>`).join('')}</ul>
  <p class="mn">2026年12月時点の情報による目安です。料金・時刻・入国手続きは予約前に公式サイトで確認してください。</p>`)}
</body></html>`;

fs.writeFileSync(path.join(__dirname, '..', 'plan-a.html'), html);
console.log('ok', total, (html.length / 1024 | 0) + 'KB');
