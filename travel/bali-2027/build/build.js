// しおり生成: node build.js → ../index.html
// QRコード: kazuhikoarase/qrcode-generator (MIT) https://github.com/kazuhikoarase/qrcode-generator
const fs = require('fs');
const path = require('path');
const qrcode = require('qrcode-generator');
const D = require('./data.js');

const IMG = path.join(__dirname, '..', 'img');
const credits = JSON.parse(fs.readFileSync(path.join(__dirname, 'credits.json'), 'utf8'));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const yen = n => n.toLocaleString('ja-JP') + '円';
const img = k => {
  const f = path.join(IMG, k + '.jpg');
  return fs.existsSync(f) ? 'data:image/jpeg;base64,' + fs.readFileSync(f).toString('base64') : null;
};
const used = new Set();
const photo = (k, cls = 'ph', alt = '') => {
  const src = k && img(k);
  if (!src) return '';
  used.add(k);
  return `<figure class="${cls}"><img src="${src}" alt="${esc(alt)}"></figure>`;
};
const qr = key => {
  const l = D.links[key];
  const q = qrcode(0, 'M'); q.addData(l.url); q.make();
  const n = q.getModuleCount(); let p = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) p += `M${c} ${r}h1v1h-1z`;
  return `<a class="qr" href="${esc(l.url)}"><svg viewBox="-2 -2 ${n + 4} ${n + 4}" role="img" aria-label="${esc(l.label)} のQRコード"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${p}" fill="#111"/></svg><span>${esc(l.label)}</span></a>`;
};

const commonSum = D.common.reduce((a, c) => a + c[1], 0);
const planTotal = p => {
  const stay = p.stay.reduce((a, s) => a + s[2], 0);
  const act = p.days.flatMap(d => d.items).reduce((a, i) => a + i[3], 0);
  const ex = p.extra.reduce((a, e) => a + e[1], 0);
  return { stay, act, ex, local: stay + act + ex, total: commonSum + stay + act + ex };
};
const totals = D.plans.map(planTotal);
const maxT = Math.max(...totals.map(t => t.total));

const planHTML = (p, ti) => {
  const t = totals[ti];
  const qrs = [...new Set(p.days.flatMap(d => d.items.map(i => i[4])).filter(Boolean))];
  return `
<section class="plan" id="${p.id}" style="--pc:${p.color}">
  <header class="phead">
    <div class="ptext">
      <p class="tag">パターン ${'ABC'[ti]}</p>
      <h2>${esc(p.name.slice(2))}</h2>
      <p class="psub">${esc(p.sub)}</p>
      <p>${esc(p.lead)}</p>
      <p class="pt"><span>1人あたり 約</span><b>${yen(t.total)}</b></p>
    </div>
    ${photo(p.photo, 'ph big', p.name)}
  </header>
  <div class="wrap">
    <h3>泊まるところ</h3>
    <ul class="stay">${p.stay.map(s => `<li><b>${esc(s[0])}</b><span>${esc(s[1])}</span><em>${yen(s[2])}／人</em></li>`).join('')}</ul>
    ${p.days.map((d, di) => `
    <article class="day">
      <div class="dh"><span class="dn">${di + 1}日目</span><span class="dd">${esc(d.d)}</span><h3>${esc(d.t)}</h3></div>
      ${photo(d.photo && d.photo !== p.photo ? d.photo : null, 'ph strip', d.t)}
      <ol class="tl">${d.items.map(i => `
        <li><time>${esc(i[0])}</time><div><b>${esc(i[1])}</b>${i[2] ? `<small>${esc(i[2])}</small>` : ''}</div><em>${i[3] ? yen(i[3]) : ''}</em></li>`).join('')}
      </ol>
      <p class="dsum">この日の費用 1人 約 ${yen(d.items.reduce((a, i) => a + i[3], 0))}</p>
    </article>`).join('')}
    <h3>費用のまとめ（1人あたり）</h3>
    <table class="cost">
      <tr><th>項目</th><th>金額</th></tr>
      <tr><td>共通費用（航空券・ビザ・税・保険など）</td><td>${yen(commonSum)}</td></tr>
      <tr><td>宿泊（4人で割った額）</td><td>${yen(t.stay)}</td></tr>
      <tr><td>観光・移動・食事（日程表の合計）</td><td>${yen(t.act)}</td></tr>
      ${p.extra.map(e => `<tr><td>${esc(e[0])}</td><td>${yen(e[1])}</td></tr>`).join('')}
      <tr class="tot"><td>合計</td><td>${yen(t.total)}</td></tr>
    </table>
    <p class="note">現地で払うお金は約 ${yen(t.local)}（約 ${(t.local * D.RATE / 10000).toLocaleString('ja-JP')}万ルピア）。買い物代は含みません。</p>
    <h3>このプランの地図QR</h3>
    <div class="qrs">${qrs.map(qr).join('')}</div>
  </div>
</section>`;
};

const creditList = [...used].filter((v, i, a) => a.indexOf(v) === i && credits[v]).map(k => {
  const c = credits[k];
  return `<li><a href="${esc(c.page)}">${esc(c.title.replace('File:', ''))}</a> ― ${esc(c.artist || 'Wikimedia Commons')}（${esc(c.license)}）</li>`;
}).join('');

const html = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>インドネシア旅のしおり</title>
<meta name="claude:search" content="2月16日から4泊5日、友達4人で行くインドネシア（バリ島・ジョグジャカルタ）旅行の旅のしおり。王道バリ、絶景アクティブ、世界遺産ジャワの3パターンの日程表と1人あたりの費用、出発前の準備、注意事項、持ち物、公式サイトや地図のQRコードをまとめた冊子。写真入りで印刷にも対応したトラベルガイド風のページ。">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Zen+Maru+Gothic:wght@500;700;900&family=Zen+Kaku+Gothic+New:wght@400;500;700&display=swap" rel="stylesheet">
<style>
:root{color-scheme:light dark;--bg:light-dark(#fffdf8,#0f1a19);--ink:light-dark(#13201f,#eef4f2);--mute:light-dark(#5b6765,#a9b7b4);--line:light-dark(#e3e0d6,#28403d);--card:light-dark(#fff,#162523);--sea:#0b7a75;--deep:light-dark(#0d2b2a,#081615);--acc:#f6a800}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.7 "Zen Kaku Gothic New","Hiragino Sans","Noto Sans JP",sans-serif;overflow-x:clip}
h1,h2,h3,.tag,.dn,.pt b,.big-n{font-family:"Zen Maru Gothic","Hiragino Maru Gothic ProN",sans-serif}
a{color:inherit}
img{display:block;width:100%;height:100%;object-fit:cover}
figure{margin:0;overflow:hidden}
.wrap{max-width:1040px;margin:0 auto;padding:0 20px}
.cover{position:relative;min-height:min(78vh,640px);display:grid;align-items:end;color:#fff;background:var(--deep)}
.cover figure{position:absolute;inset:0}
.cover figure::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,#0000 30%,#000a 100%)}
.cover .wrap{position:relative;padding-bottom:40px;width:100%}
.cover h1{font-size:clamp(34px,7vw,64px);line-height:1.05;margin:.2em 0}
.cover p{margin:0;font-size:17px}
.cover .when{display:inline-block;background:var(--acc);color:#13201f;font-weight:700;padding:4px 14px;border-radius:99px}
.scroll{display:flex;gap:8px;overflow-x:auto;padding:12px 20px;background:var(--deep);color:#fff;white-space:nowrap}
.scroll a{flex:none;text-decoration:none;padding:8px 14px;border-radius:99px;border:1px solid #ffffff40;font-size:14px}
.scroll a:hover,.scroll a:focus-visible{background:#fff;color:#13201f;outline:none}
@media(min-width:900px){.scroll{position:sticky;top:0;z-index:5;justify-content:center}}
section{padding:48px 0}
h2{font-size:clamp(28px,4.5vw,44px);line-height:1.1;margin:.1em 0 .3em}
h3{font-size:21px;margin:1.6em 0 .6em}
.intro{background:var(--sea);color:#fff}
.intro .lead{font-size:18px;max-width:42em}
.bars{display:grid;gap:14px;margin-top:24px}
.bar{display:grid;grid-template-columns:minmax(0,11em) minmax(0,1fr);gap:12px;align-items:center;text-decoration:none}
.bar i{display:block;height:44px;border-radius:8px;background:#fff;position:relative}
.bar i span{position:absolute;right:10px;top:50%;transform:translateY(-50%);color:#13201f;font-style:normal;font-weight:700;white-space:nowrap}
.bar b{font-size:17px}
.bar small{display:block;opacity:.85;font-size:13px;font-weight:400}
.plan{padding-top:0}
.phead{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);background:var(--pc);color:#fff;min-height:420px}
.ptext{padding:40px max(20px,calc((100vw - 1040px)/2 + 20px));padding-right:32px;display:flex;flex-direction:column;justify-content:center}
.ptext p{margin:.4em 0}
.tag{display:inline-block;align-self:flex-start;background:#fff;color:var(--pc);font-weight:900;padding:2px 14px;border-radius:99px;margin:0}
.psub{font-weight:700;opacity:.9}
.pt{margin-top:1em!important;display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.pt b{font-size:clamp(30px,4vw,42px);color:var(--acc);line-height:1}
.ph.big{min-height:300px}
@media(max-width:760px){.phead{grid-template-columns:1fr}.ph.big{order:-1;height:260px}.ptext{padding:28px 20px}}
.stay{list-style:none;padding:0;margin:0;display:grid;gap:10px}
.stay li{display:grid;grid-template-columns:minmax(0,12em) minmax(0,1fr) auto;gap:12px;padding:14px 16px;background:var(--card);border:1px solid var(--line);border-radius:12px;align-items:center}
.stay em{font-style:normal;font-weight:700;color:var(--pc)}
@media(max-width:600px){.stay li{grid-template-columns:1fr}}
.day{margin-top:36px;background:var(--card);border:1px solid var(--line);border-radius:16px;overflow:hidden;break-inside:avoid}
.dh{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 14px;padding:18px 20px;border-bottom:1px solid var(--line)}
.dh h3{margin:0;font-size:22px;flex-basis:100%}
.dn{background:var(--pc);color:#fff;font-weight:900;padding:2px 12px;border-radius:8px}
.dd{color:var(--mute);font-weight:700}
.ph.strip{height:220px}
.tl{list-style:none;margin:0;padding:6px 20px 0}
.tl li{display:grid;grid-template-columns:3.6em minmax(0,1fr) auto;gap:14px;padding:12px 0;border-bottom:1px dashed var(--line)}
.tl li:last-child{border:0}
.tl time{font-weight:700;color:var(--pc);font-variant-numeric:tabular-nums}
.tl b{display:block;font-weight:700}
.tl small{display:block;color:var(--mute);font-size:14px;line-height:1.55}
.tl em{font-style:normal;font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums}
.dsum{margin:0;padding:12px 20px;background:color-mix(in srgb,var(--pc) 12%,transparent);font-weight:700;text-align:right}
table{border-collapse:collapse;width:100%}
.cost td,.cost th{padding:10px 12px;border-bottom:1px solid var(--line);text-align:left}
.cost td:last-child,.cost th:last-child{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.cost th{font-size:14px;color:var(--mute)}
.cost .tot td{font-weight:900;font-size:20px;color:var(--pc);border-bottom:3px solid var(--pc)}
.note{color:var(--mute);font-size:14px}
.qrs{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:14px}
.qr{display:flex;flex-direction:column;gap:6px;text-decoration:none;font-size:13px;line-height:1.4;text-align:center;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px}
.qr svg{width:100%;aspect-ratio:1;border-radius:6px}
.qr:focus-visible{outline:3px solid var(--acc)}
.band{background:var(--deep);color:#fff}
.band .qr{background:#ffffff12;border-color:#ffffff30}
.steps{list-style:none;padding:0;margin:0;display:grid;gap:0}
.steps li{display:grid;grid-template-columns:minmax(0,9em) minmax(0,1fr);gap:16px;padding:14px 0;border-top:1px solid #ffffff30}
.steps b{color:var(--acc)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px}
.grid div{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px}
.grid b{display:block;font-size:17px;margin-bottom:4px}
.grid p{margin:0;color:var(--mute);font-size:15px}
.pack{columns:2 220px;padding:0;list-style:none}
.pack li{padding:6px 0 6px 30px;position:relative;break-inside:avoid}
.pack li::before{content:"";position:absolute;left:0;top:10px;width:18px;height:18px;border:2px solid var(--sea);border-radius:4px}
.cmp{width:100%}
.cmp td,.cmp th{padding:10px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
  .duo{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:16px}.card{background:var(--card);border:1px solid var(--line);border-radius:16px;overflow:hidden}.ci{padding:14px 16px}.ci b{font-size:18px}.ci p{margin:.3em 0 0;color:var(--mute);font-size:15px}
footer{padding:40px 0;font-size:14px;color:var(--mute);border-top:1px solid var(--line)}
footer li{margin:.3em 0}
@media(max-width:600px){table{font-size:13px}.tl li{grid-template-columns:3.2em minmax(0,1fr)}.tl em{grid-column:2}.steps li{grid-template-columns:1fr;gap:2px}}
@media print{.scroll{display:none}section{padding:24px 0}.day,.qr,.grid div{break-inside:avoid}.plan{break-before:page}body{font-size:13px}}
</style>
</head>
<body>
<header class="cover">
  ${photo('cover', '', 'テガララン棚田')}
  <div class="wrap">
    <span class="when">2027年2月16日（火）→ 20日（土）・4泊5日</span>
    <h1>インドネシア<br>旅のしおり</h1>
    <p>岐阜から友だち4人で。バリ島とジャワ島、3つの旅のかたち。</p>
  </div>
</header>
<nav class="scroll" aria-label="目次">
  <a href="#compare">3プラン比較</a>${D.plans.map(p => `<a href="#${p.id}">${esc(p.name)}</a>`).join('')}<a href="#prep">出発前の準備</a><a href="#more">寄り道・グルメ</a><a href="#caution">注意事項</a><a href="#pack">持ち物</a><a href="#similar">似た旅先</a>
</nav>

<section class="intro" id="compare">
  <div class="wrap">
    <h2>3つのプラン、1人 約${Math.round(Math.min(...totals.map(t => t.total)) / 10000)}〜${Math.round(maxT / 10000)}万円</h2>
    <p class="lead">どのプランも航空券（乗継便・約12万円）がいちばん大きな出費。違いは現地での過ごし方です。気分で選んでください。</p>
    <div class="bars">${D.plans.map((p, i) => `
      <a class="bar" href="#${p.id}"><b>${esc(p.name)}<small>${esc(p.sub)}</small></b><i style="width:${(totals[i].total / maxT * 100).toFixed(1)}%;background:#fff;box-shadow:inset 8px 0 0 ${p.color}"><span>${yen(totals[i].total)}</span></i></a>`).join('')}
    </div>
    <h3>どれを選ぶ？</h3>
    <table class="cmp">
      <tr><th></th><th>A 王道バリ</th><th>B 絶景アクティブ</th><th>C 世界遺産ジャワ</th></tr>
      <tr><td>向いている人</td><td>はじめてのバリ</td><td>体を動かしたい・写真好き</td><td>歴史・遺跡好き</td></tr>
      <tr><td>朝の早さ</td><td>ゆっくり</td><td>2時起きの日あり</td><td>6時台が2日</td></tr>
      <tr><td>雨の影響</td><td>小さい</td><td>大きい（船・山）</td><td>中くらい</td></tr>
      <tr><td>移動</td><td>車のみ</td><td>車＋高速船</td><td>車＋国内線2本</td></tr>
    </table>
    <p class="note" style="color:#ffffffcc">費用はすべて1人あたりの目安（4人で部屋・車を割った額、1円≒100ルピア）。航空券は時期と予約の早さで大きく変わります。</p>
  </div>
</section>

<section class="band" style="padding-top:28px;padding-bottom:28px">
  <div class="wrap">
    <h3 style="margin-top:0">全プラン共通の費用（1人あたり）</h3>
    <table class="cost">
      ${D.common.map(c => `<tr><td>${esc(c[0])}<br><small style="opacity:.75">${esc(c[2])}</small></td><td>${yen(c[1])}</td></tr>`).join('')}
      <tr class="tot"><td style="color:var(--acc);border-color:var(--acc)">共通費用の合計</td><td style="color:var(--acc);border-color:var(--acc)">${yen(commonSum)}</td></tr>
    </table>
  </div>
</section>

${D.plans.map(planHTML).join('')}

<section class="band" id="prep">
  <div class="wrap">
    <h2>出発前にやること</h2>
    <p>入国には「ビザ」「観光税」「入国申告」の3つが必要です。どれも公式サイトから。よく似た偽サイト（代行で高額請求）に注意。</p>
    <ol class="steps">${D.prep.map(s => `<li><b>${esc(s[0])}</b><span>${esc(s[1])}</span></li>`).join('')}</ol>
    <h3>公式サイトQR</h3>
    <div class="qrs">${['evoa', 'lovebali', 'allid', 'tabireg', 'anzen', 'ryoji', 'grab', 'centrair'].map(qr).join('')}</div>
  </div>
</section>


<section id="more">
  <div class="wrap">
    <h2>寄り道スポットと、食べたいもの</h2>
    <div class="duo">
      <div class="card">${photo('tanahlot','ph strip','タナロット寺院')}<div class="ci"><b>タナロット寺院</b><p>海に浮かぶ寺。スミニャックから車で約45分。Aの2日目、ウルワツの代わりに夕日を見に行くのもおすすめ。</p></div></div>
      <div class="card">${photo('lempuyang','ph strip','ランプヤン寺院')}<div class="ci"><b>ランプヤン寺院「天国の門」</b><p>アグン山を背にした割れ門。東部まで片道約2時間、写真待ちが1〜2時間のことも。Bの3日目をこちらに替える案も。</p></div></div>
      <div class="card">${photo('nasigoreng','ph strip','ナシゴレン')}<div class="ci"><b>まずはこれを食べよう</b><p>ナシゴレン（焼き飯）、ミーゴレン（焼きそば）、サテ（串焼き）、ナシチャンプル（ごはんに少しずつおかず）、バビグリン（豚の丸焼き）、ベベッ（アヒル）、ジョグジャのグドゥッ。</p></div></div>
    </div>
  </div>
</section>

<section id="caution">
  <div class="wrap">
    <h2>知っておきたい注意事項</h2>
    <div class="grid">${D.cautions.map(c => `<div><b>${esc(c[0])}</b><p>${esc(c[1])}</p></div>`).join('')}</div>
    <h3>時差とお金</h3>
    <div class="grid">
      <div><b>バリ：日本 −1時間</b><p>日本が12時のときバリは11時。ジョグジャカルタ（ジャワ島）は −2時間。</p></div>
      <div><b>1万円 ≒ 100万ルピア</b><p>0が多いので注意。10,000ルピア ≒ 100円と覚えると計算しやすい。</p></div>
      <div><b>チップは気持ちで</b><p>スパやガイドには 2〜5万ルピア程度。高級店はサービス料込み。</p></div>
      <div><b>緊急連絡</b><p>警察 110、救急 118、観光警察もあり。在デンパサール日本国総領事館：+62-361-227628</p></div>
    </div>
  </div>
</section>

<section id="pack" style="padding-top:0">
  <div class="wrap">
    <h2>持ち物チェック</h2>
    <ul class="pack">${D.packing.map(p => `<li>${esc(p)}</li>`).join('')}</ul>
  </div>
</section>

<section class="intro" id="similar">
  <div class="wrap">
    <h2>似た旅先・次の候補</h2>
    <p class="lead">今回の旅が気に入ったら、次はここ。雰囲気の近い場所を集めました。</p>
    <div class="grid">${D.similar.map(s => `<div style="background:#ffffff18;border-color:#ffffff40"><b>${esc(s[0])}</b><p style="color:#ffffffdd">${esc(s[1])}</p></div>`).join('')}</div>
  </div>
</section>

<footer>
  <div class="wrap">
    <p>この冊子は2026年12月時点の情報をもとにした目安です。料金・時刻・入国手続きは変わることがあるため、予約前に必ず公式サイトで確認してください。</p>
    <h3>使ったオープンソース</h3>
    <ul>
      <li><a href="https://github.com/kazuhikoarase/qrcode-generator">kazuhikoarase/qrcode-generator</a> ― QRコード生成（MIT License）</li>
      <li><a href="https://github.com/googlefonts/zen-marugothic">googlefonts/zen-marugothic</a> ― 見出し書体 Zen Maru Gothic（SIL Open Font License）</li>
      <li><a href="https://github.com/googlefonts/zen-kakugothic">googlefonts/zen-kakugothic</a> ― 本文書体 Zen Kaku Gothic New（SIL Open Font License）</li>
    </ul>
    <h3>写真</h3>
    <ul>${creditList}</ul>
  </div>
</footer>
</body>
</html>`;

fs.writeFileSync(path.join(__dirname, '..', 'index.html'), html);
console.log('ok', totals.map(t => t.total), (html.length / 1024 | 0) + 'KB');
