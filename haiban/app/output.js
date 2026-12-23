/* 更新版仕様書の出力（5パターン）。判定結果と「選んだ代わり」から作り、画面で確かめてから印刷（PDFに保存）する。
   仕様書の中身はこのページの中だけで使い、どこにも送らない。 */
(()=>{
const F=()=>window.FT;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const P=[
  {id:'p0',n:'元のPDFに赤字修正',d:'お渡しの仕様書PDFに、旧品番の二重線と新品番を赤で書き込む',size:'元の用紙',w:0,h:0},
  {id:'p1',n:'原本の形＋変更強調',d:'仕様書の床欄と同じ表。変更したマスに色、旧品番に取り消し線',size:'A4 landscape',w:297,h:210},
  {id:'p2',n:'変更一覧＋更新後',d:'1枚目に変更一覧（写真つき）、2枚目に更新後の床欄',size:'A4 landscape',w:297,h:210},
  {id:'p3',n:'お客様ご提案書',d:'廃番品と代わりの候補3点を写真で。□に印を付けて選んでもらう',size:'A4 portrait',w:210,h:297},
  {id:'p4',n:'社内承認・発注用',d:'発注品番・単価・数量欄・確認チェック・承認印・改訂履歴',size:'A4 landscape',w:297,h:210},
  {id:'p5',n:'1枚まとめ',d:'床欄の更新表と変更のまとめを1枚に。打合せでさっと見せる',size:'A4 landscape',w:297,h:210}];
const KN={haiban:'廃番→代替',renum:'品番変更'};
const NUM='①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
const LOGO='<span class="logo"><svg viewBox="0 0 192 192" aria-hidden="true"><g fill="#F6AB00"><rect width="192" height="44" rx="6"/><rect width="44" height="192" rx="6"/><rect x="70" y="74" width="122" height="44" rx="6"/><rect x="70" y="118" width="46" height="30"/><rect x="70" y="148" width="122" height="44" rx="6"/></g></svg>GRANHOUSE</span>';
const CSS=`
:host{all:initial;display:block}
*{box-sizing:border-box}
.doc{font:9.5pt/1.5 "Zen Kaku Gothic New",sans-serif;color:#272727;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.num,.en{font-family:Poppins,"Zen Kaku Gothic New",sans-serif;letter-spacing:.02em}
table{border-collapse:collapse;width:100%}
img{display:block}
.chip{display:inline-block;font-size:7.5pt;font-weight:700;color:#fff;border-radius:99px;padding:1px 8px;white-space:nowrap}
.c-renum{background:linear-gradient(135deg,#f7890a,#f9c13c)}.c-haiban{background:linear-gradient(135deg,#c8372d,#ea6a4f)}.c-gray{background:#dcdcdc;color:#5f5f5f}.c-unk{background:#fdf0dd;color:#b06a00}
.oldc{text-decoration:line-through;color:#c8372d;font-size:.85em}.newc{font-weight:700}
.logo{display:inline-flex;white-space:nowrap;align-items:center;gap:6px;font-size:8pt;letter-spacing:.2em;color:#9a9a9a}
.logo svg{width:16px;height:16px}
.sheet{background:#fff;padding:10mm;overflow:hidden}
.foot{margin-top:3mm;font-size:7.5pt;color:#6f6f6f}
@media screen{.sheet{margin:0 auto 14px;box-shadow:0 3px 12px rgba(0,0,0,.14)}}
@media print{.sheet{padding:0;width:auto!important;min-height:0!important;box-shadow:none;margin:0;break-after:page}.sheet:last-child{break-after:auto}}
/* 1 */
.p1 h1{font-size:15pt;text-align:center;margin:0;letter-spacing:.08em}
.p1 .top{display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:4mm;gap:4mm}
.p1 .meta{text-align:right;font-size:8.5pt}.stamp{display:inline-block;border:1.5px solid #c8372d;color:#c8372d;font-weight:900;padding:1px 8px;border-radius:4px;margin-left:8px}
.p1 .halves{display:grid;grid-template-columns:1fr 1fr;gap:6mm;align-items:start}.p1 .halves.one{grid-template-columns:1fr}
.p1 .spec th,.p1 .spec td{border:1px solid #555;padding:3px 4px;text-align:center;vertical-align:middle;height:11mm}
.p1 .spec th{background:#f2f2f2;height:auto;font-weight:700}
.p1 .spec td.chg{background:#fff4d6;position:relative}.p1 .spec td.dis{background:#fdecea;position:relative}.p1 .spec td.unk{background:#fdf6e6}
.p1 .spec td .no{position:absolute;top:2px;left:3px;font-size:7pt;font-weight:700;color:#b06a00}
.legend{margin-top:4mm;display:flex;gap:16px;font-size:8.5pt;align-items:center;flex-wrap:wrap}
.sw{display:inline-block;width:14px;height:10px;border:1px solid #888;vertical-align:middle;margin-right:4px}
.notes{margin-top:3mm;font-size:8.5pt;border:1px solid #555;padding:3mm}
/* 2 */
.hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #272727;padding-bottom:2mm;margin-bottom:4mm;gap:4mm}
.p2 h1,.p4 h1{font-size:13.5pt;margin:0;letter-spacing:.05em}h2{font-size:11pt;margin:0 0 2mm}
.kpi{display:flex;gap:4mm;margin-bottom:4mm}.kpi div{flex:1;border-top:3px solid #272727;padding-top:2mm}.kpi .a{border-color:#f7890a}
.kpi b{font:700 18pt Poppins,sans-serif}.kpi span{font-size:8pt;color:#6f6f6f;display:block}
.list th{background:#272727;color:#fff;font-size:8pt;padding:3px 5px;text-align:left}.list td{border-bottom:1px solid #ddd;padding:4px 5px;vertical-align:middle}
.list img{width:24mm;height:16mm;object-fit:cover;border-radius:3px}
.spec2 th,.spec2 td{border:1px solid #777;padding:4px;text-align:center;font-size:9pt}.spec2 th{background:#f2f2f2}.spec2 td.m{background:#fff4d6;font-weight:700}
/* 3 */
.cover{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:5mm}
.kick{font:600 9pt Poppins,sans-serif;color:#f7890a;letter-spacing:.1em}.p3 h1{font-size:17pt;margin:1mm 0 2mm;letter-spacing:.06em}
.lead{font-size:9.5pt;color:#444;margin:0 0 4mm;background:#fafafa;border-left:4px solid #f7890a;padding:3mm 4mm}
.p3 h2{font-size:12pt;margin:5mm 0 2mm;display:flex;gap:8px;align-items:center}
.room{font-size:9pt;color:#6f6f6f;margin-bottom:2mm}
.prop{display:grid;grid-template-columns:1fr 3fr;gap:5mm;align-items:start;border:1px solid #e6e6e6;border-radius:4mm;padding:4mm;break-inside:avoid}
.oldp img{width:100%;max-height:40mm;object-fit:contain;object-position:left top;border-radius:2mm}.oldp .lab{font-size:8pt;color:#c8372d;font-weight:700}
.c3{display:grid;grid-template-columns:repeat(3,1fr);gap:3mm}.c3 img{width:100%;aspect-ratio:3/2;object-fit:cover;border-radius:2mm}
.c3 .k{font:700 7.5pt Poppins,sans-serif;color:#f7890a}.c3 .rec{color:#fff;background:#f7890a;border-radius:99px;padding:0 6px;margin-left:4px;font-size:7pt}
.box{display:inline-block;width:10px;height:10px;border:1.5px solid #272727;border-radius:2px;margin-right:4px;vertical-align:-1px}
.c3 .p{font-size:8pt;color:#555}
.rnl{display:grid;grid-template-columns:30mm 1fr;gap:4mm;align-items:center;border-bottom:1px solid #eee;padding:2.5mm 0;break-inside:avoid}.rnl img{width:30mm;height:20mm;object-fit:cover;border-radius:2mm}
.sign{margin-top:8mm;display:grid;grid-template-columns:1fr 1fr;gap:6mm;font-size:9pt;break-inside:avoid}.sign div{border-bottom:1px solid #272727;padding-bottom:8mm}
/* 4 */
.hd4{display:grid;grid-template-columns:1fr auto;gap:4mm;align-items:start;margin-bottom:3mm}
.info td{font-size:8.5pt;padding:1px 8px 1px 0}
.app{display:flex}.app div{width:18mm;border:1px solid #555;text-align:center;font-size:7.5pt}.app div span{display:block;height:15mm;border-top:1px solid #555}
.l4 th{background:#f2f2f2;border:1px solid #777;font-size:8pt;padding:3px}.l4 td{border:1px solid #777;padding:3px 4px;font-size:8.5pt;text-align:center}
.ck{display:inline-block;width:11px;height:11px;border:1.2px solid #272727}
.hist{margin-top:3mm;font-size:8pt}.hist th,.hist td{border:1px solid #aaa;padding:2px 4px}.hist th{background:#fafafa}
.warn4{margin-top:2mm;font-size:8pt;color:#b06a00;background:#fdf0dd;padding:2mm 3mm;border-radius:2mm}
/* 5 */
.wrap{display:grid;grid-template-columns:2.2fr 1fr;gap:6mm}
.p5 h1{font-size:15pt;margin:0 0 1mm;letter-spacing:.05em}.sub{font-size:8.5pt;color:#6f6f6f;margin-bottom:3mm}
.fl th{font-size:8pt;color:#8a8a8a;text-align:left;padding:2px 4px;border-bottom:1.5px solid #272727}
.fl td{padding:3px 4px;border-bottom:1px solid #eee;vertical-align:middle;font-size:9pt}.fl tr.c td{background:#fffaf0}
.fl img{width:16mm;height:11mm;object-fit:cover;border-radius:2px}
.side{background:#fafafa;border-radius:4mm;padding:5mm}.side h2{font-size:10.5pt;margin:4mm 0 2mm}
.big{font:700 26pt/1 Poppins,sans-serif}.big small{font:700 11pt "Zen Kaku Gothic New",sans-serif}
.side ul{padding-left:4mm;margin:2mm 0;font-size:8.5pt}.side li{margin:1mm 0}
`;
let S=null; // {res, pat, meta}
const nm=c=>(F().REF().new[c]||{}).n||'';
const pr=c=>((F().REF().new[c]||{}).p||'').replace(' ， ',' / ');
const ph=k=>{const u=F().pic(k);return u?`<img src="${u}" alt="">`:''};
/* 判定結果 → 出力用の行。仕様書の順のまま、選んだ代わりを入れる */
function model(res){
  const rows=res.items.map(it=>{
    const k=it.kind+'|'+(it.code||it.spec),s=res.sel[k];
    const r={room:it.room,spec:it.spec,maker:it.maker,color:it.color||'',kind:it.kind,old:'',neu:'',note:it.note||'',pos:it.pos,code:it.code};
    if(it.kind==='haiban'){r.old=it.disc.code;r.neu=s||'';r.dname=it.disc.name;r.disc=it.disc}
    else if(it.kind==='renum'){r.old=it.code;r.neu=s||it.to[0].new}
    else if(it.kind==='unk'){r.old=it.code}
    return r});
  const ch=rows.filter(r=>(r.kind==='haiban'||r.kind==='renum')&&r.neu);
  const uniq=a=>[...new Map(a.map(r=>[r.kind+r.old+r.neu,r])).values()];
  return {rows,ch,chU:uniq(ch),lst:uniq(rows.filter(r=>r.kind==='haiban'||(r.kind==='renum'&&r.neu))),hb:uniq(rows.filter(r=>r.kind==='haiban')),rn:uniq(ch.filter(r=>r.kind==='renum')),unk:rows.filter(r=>r.kind==='unk'),
    rooms:(a,r)=>[...new Set(a.filter(x=>x.kind===r.kind&&x.old===r.old&&x.neu===r.neu).map(x=>x.room))].join('・')};
}
const cell=(r,mark=true)=>{
  if(r.kind==='haiban'&&!r.neu)return `<span class="oldc num">${esc(r.old)}</span> ${esc(r.dname)}<br><span class="chip c-haiban">廃番・代わり未定</span>`;
  if(!(r.kind==='haiban'||r.kind==='renum')||!r.neu)return esc(r.spec)+(r.kind==='unk'?'<br><span class="chip c-unk">要確認</span>':'');
  const name=r.kind==='renum'?esc(r.spec):esc(nm(r.neu));
  return (mark?`<span class="oldc num">${esc(r.old)}</span><br>`:'')+`<span class="newc num">${esc(r.neu)}</span><br>${name}`};
const SRC='サンゲツ 23-26フロアタイル廃番予定品番（2026年8月）・新旧品番対照検索（2026/12/04照会）による。最終確認は現品見本で行ってください。';
function why(r){if(r.kind==='renum')return '同じ商品で品番のみ変更';const c=(r.disc.cands||[]).find(c=>c.code===r.neu);return '廃番のため類似品に変更'+(c&&c.de!=null?`（色差${c.de}）`:'')}
const B={
p1(m,t){let n=0;
  const tb=rows=>'<table class="spec"><tr><th style="width:18%">部屋名</th><th>床 仕様・品番</th><th style="width:16%">メーカー</th><th style="width:18%">色</th></tr>'+rows.map(r=>{
    const c=r.kind==='renum'&&r.neu?'chg':r.kind==='haiban'?'dis':r.kind==='unk'?'unk':'';
    const no=(c==='chg'||c==='dis')&&r.neu?`<span class="no">${NUM[n++]||n}</span>`:'';
    return `<tr><td>${esc(r.room)}</td><td class="${c}">${no}${cell(r)}</td><td>${esc(r.maker)}</td><td>${esc(r.color)}</td></tr>`}).join('')+'</table>';
  const half=Math.ceil(m.rows.length/2),two=m.rows.length>9;
  const body=two?tb(m.rows.slice(0,half))+tb(m.rows.slice(half)):tb(m.rows);
  let k=0;const notes=m.ch.map(r=>`${NUM[k++]||k} ${esc(r.room)}：${esc(r.old)}${r.kind==='haiban'?'（廃番）':''} → ${esc(r.neu)} ${esc(nm(r.neu))}`).join('　');
  return `<section class="sheet p1"><div class="top">${LOGO}<h1>${esc(t.title)}　内装仕様書（床）</h1><div class="meta">更新日 <span class="num">${esc(t.date)}</span><span class="stamp">更新版 ${esc(t.ver)}</span><br>フロアタイル廃番・品番変更を反映</div></div>
  <div class="halves${two?'':' one'}">${body}</div>
  <div class="legend"><span><span class="sw" style="background:#fff4d6"></span>品番変更（同じ商品・品番だけ変更）</span><span><span class="sw" style="background:#fdecea"></span>廃番のため代替品に変更</span>${m.unk.length?'<span><span class="sw" style="background:#fdf6e6"></span>要確認</span>':''}<span><span class="oldc">旧品番</span> → <b>新品番</b></span></div>
  <div class="notes"><b>変更内容</b>　${notes||'変更はありません'}<br>※${SRC}</div></section>`},
p2(m,t){
  const hd=s=>`<div class="hd"><div>${LOGO}<h1>${esc(t.title)}　${s}</h1></div><div style="text-align:right;font-size:8.5pt">更新日 <span class="num">${esc(t.date)}</span>　${esc(t.ver)}</div></div>`;
  const rows=m.lst.map((r,i)=>`<tr><td class="num">${i+1}</td><td>${esc(m.rooms(m.rows,r))}</td><td><span class="chip c-${r.kind}">${KN[r.kind]}</span></td><td class="num">${esc(r.old)}</td><td>→</td><td>${r.neu?ph('n_'+r.neu):''}</td><td>${r.neu?`<b class="num">${esc(r.neu)}</b><br>${esc(nm(r.neu))}`:'<b>未定</b>'}</td><td>${r.neu?why(r):'廃番。代わりを選んでください'}</td></tr>`).join('');
  const tr=m.rows.map(r=>`<tr><td>${esc(r.room)}</td><td class="${r.kind==='haiban'||(r.kind==='renum'&&r.neu)?'m':''}">${cell(r,false)}</td><td>${esc(r.maker)}</td><td>${esc(r.color)}</td></tr>`).join('');
  return `<section class="sheet p2">${hd('内装仕様書 変更のお知らせ')}
  <div class="kpi"><div class="a"><b>${m.hb.length}</b><span>廃番→代替品に変更（品番）</span></div><div><b>${m.rn.length}</b><span>品番変更（同じ商品）</span></div><div><b>${new Set(m.ch.map(r=>r.room)).size}</b><span>変更した部屋</span></div><div><b>${m.unk.length}</b><span>要確認</span></div></div>
  <h2>変更一覧（床）</h2><table class="list"><tr><th>No</th><th>部屋</th><th>区分</th><th>旧品番</th><th></th><th>写真</th><th>新品番</th><th>理由</th></tr>${rows||'<tr><td colspan="8">変更はありません</td></tr>'}</table>
  <p class="foot">${SRC}2ページ目が更新後の床欄です。</p></section>
  <section class="sheet p2">${hd('内装仕様書 床欄（更新後）')}<table class="spec2"><tr><th style="width:20%">部屋名</th><th>床 仕様・品番</th><th>メーカー</th><th>色</th></tr>${tr}</table><p class="foot">色付きのマスが今回の変更箇所です。</p></section>`},
p3(m,t){
  const props=m.hb.map(r=>{const d=r.disc;
    const c3=d.cands.map((c,i)=>`<div><div class="k">CANDIDATE ${i+1}${c.code===r.neu?'<span class="rec">おすすめ</span>':''}</div>${ph('n_'+c.code)}<div><span class="box"></span><b class="num">${esc(c.code)}</b> ${esc(c.name)}</div><div class="p">${esc(c.size)}<br>${esc(c.price.replace(' (税別)','').replace(' ， ',' / '))}（税別）${c.de!=null&&c.de>20?'<br>色は違います':''}</div></div>`).join('');
    return `<h2><span class="chip c-haiban">廃番</span>${esc(m.rooms(m.rows,r))}の床</h2><div class="room">現在のご指定：${esc(d.code)} ${esc(d.name)}${r.color?'（'+esc(r.color)+'）':''}</div>
    <div class="prop"><div class="oldp"><div class="lab">廃番になる商品</div>${ph('o_'+d.code)}<b class="num">${esc(d.code)}</b> ${esc(d.name)}</div><div class="c3">${c3}</div></div>`}).join('');
  const rn=m.rn.map(r=>`<div class="rnl">${ph('n_'+r.neu)}<div><b>${esc(m.rooms(m.ch,r))}</b><br><span class="oldc num">${esc(r.old)}</span> → <b class="num">${esc(r.neu)}</b> ${esc(nm(r.neu))}　<span style="color:#6f6f6f;font-size:8pt">同じ商品です。品番だけが変わります</span></div></div>`).join('');
  const lead=`ご採用予定の床材のうち、メーカー（サンゲツ）の見本帳改訂により${m.hb.length?`、${m.hb.length}品番が廃番`:''}${m.rn.length?`、${m.rn.length}品番が品番変更`:''}となりました。${m.hb.length?'廃番品は、色・柄の近い商品を3点ご提案いたします。ご希望の商品の□に印をお付けください。':''}`;
  return `<section class="sheet p3"><div class="cover"><div><div class="kick">PROPOSAL</div><h1>床材変更のご提案</h1><div>${esc(t.title)}</div></div><div style="text-align:right">${LOGO}<div style="font-size:8.5pt;margin-top:2mm">${esc(t.date)}</div></div></div>
  <p class="lead">${m.ch.length?lead:'ご採用予定の床材に、廃番・品番変更はありませんでした。'}</p>${props}
  ${rn?`<h2><span class="chip c-renum">品番変更</span>そのままお使いいただけます</h2>${rn}`:''}
  <div class="sign"><div>ご確認日：　　　年　　月　　日</div><div>ご署名：</div></div><p class="foot">${SRC}</p></section>`},
p4(m,t){
  const rows=m.lst.map((r,i)=>`<tr><td class="num">${i+1}</td><td>${esc(m.rooms(m.rows,r))}</td><td><span class="chip c-${r.kind}">${KN[r.kind]}</span></td><td class="num">${esc(r.old)}</td><td class="num"><b>${r.neu?esc(r.neu):'未定'}</b></td><td>${esc(nm(r.neu))}</td><td style="font-size:7.5pt">${esc(pr(r.neu))}</td><td>　</td><td>${r.kind==='renum'?'―':'要'}</td><td><span class="ck"></span></td><td><span class="ck"></span></td><td><span class="ck"></span></td></tr>`).join('');
  return `<section class="sheet p4"><div class="hd4"><div>${LOGO}<h1>内装仕様 変更確認書（社内・発注用）</h1><table class="info"><tr><td>工事名</td><td><b>${esc(t.title)}</b></td><td>版</td><td>${esc(t.ver)}</td></tr><tr><td>作成日</td><td class="num">${esc(t.date)}</td><td>作成者</td><td>　　　　　　</td></tr></table></div>
  <div class="app"><div>担当<span></span></div><div>設計<span></span></div><div>コーディ<span></span></div><div>発注<span></span></div><div>承認<span></span></div></div></div>
  <table class="l4"><tr><th>No</th><th>部屋</th><th>区分</th><th>旧品番</th><th>発注品番</th><th>商品名</th><th>単価（税別）</th><th>数量</th><th>施主確認</th><th>設計確認</th><th>現品見本確認</th><th>発注済</th></tr>${rows||'<tr><td colspan="12">変更はありません</td></tr>'}</table>
  ${m.unk.length?`<div class="warn4">要確認 ${m.unk.length}件：${m.unk.map(r=>esc(r.room)+' '+esc(r.old)).join('、')}（見本帳に無い品番。仕様書の記載を確かめてください）</div>`:''}
  <div class="warn4">廃番→代替の項目は、お客様の了承（ご提案書へのご署名）を得てから発注してください。品番変更は同じ商品のため、施主確認は不要です。</div>
  <table class="hist"><tr><th>版</th><th>日付</th><th>内容</th><th>担当</th></tr><tr><td>${esc(t.ver)}</td><td class="num">${esc(t.date)}</td><td>フロアタイル廃番・品番変更を反映（${m.ch.length}か所）</td><td></td></tr><tr><td>　</td><td></td><td></td><td></td></tr></table><p class="foot">${SRC}</p></section>`},
p5(m,t){
  const tr=m.rows.map(r=>(r.kind==='haiban'||r.kind==='renum')&&r.neu
    ?`<tr class="c"><td>${esc(r.room)}</td><td>${ph('n_'+r.neu)}</td><td><span class="oldc num">${esc(r.old)}</span> → <b class="num">${esc(r.neu)}</b> ${esc(nm(r.neu))}</td><td>${esc(r.maker)}</td><td>${esc(r.color)}</td><td><span class="chip c-${r.kind}">${KN[r.kind]}</span></td></tr>`
    :`<tr${r.kind==='haiban'?' class="c"':''}><td>${esc(r.room)}</td><td></td><td>${r.kind==='haiban'?`<span class="oldc num">${esc(r.old)}</span> ${esc(r.dname)}`:esc(r.spec)}</td><td>${esc(r.maker)}</td><td>${esc(r.color)}</td><td>${r.kind==='haiban'?'<span class="chip c-haiban">廃番・代わり未定</span>':`<span class="chip ${r.kind==='unk'?'c-unk':'c-gray'}">${r.kind==='unk'?'要確認':'変更なし'}</span>`}</td></tr>`).join('');
  const alt=m.hb.filter(r=>r.neu).map(r=>{const c=r.disc.cands.find(c=>c.code===r.neu);return `<li>${esc(r.old)} ${esc(r.dname)}（廃番）→ ${esc(r.neu)} ${esc(nm(r.neu))}${c&&c.de!=null?`　色差${c.de}`:''}</li>`}).join('');
  return `<section class="sheet p5"><div class="wrap"><div><div class="kick">FLOOR UPDATE</div><h1>${esc(t.title)}　床材 更新表</h1><div class="sub">内装仕様書の床欄のみ　更新日 <span class="num">${esc(t.date)}</span>　${esc(t.ver)}</div>
  <table class="fl"><tr><th>部屋</th><th></th><th>仕様・品番</th><th>メーカー</th><th>色</th><th>状態</th></tr>${tr}</table></div>
  <div class="side">${LOGO}<h2>変更のまとめ</h2><div class="big">${m.ch.length}<small> か所</small></div>
  <ul><li>廃番→代替：<b>${m.hb.length}</b>品番${m.hb.some(r=>!r.neu)?`（うち${m.hb.filter(r=>!r.neu).length}品番は代わり未定）`:''}</li><li>品番変更：<b>${m.rn.length}</b>品番</li>${m.unk.length?`<li>要確認：<b>${m.unk.length}</b>件</li>`:''}<li>サンゲツ以外の床材：変更なし</li></ul>
  ${alt?`<h2>代替品</h2><ul>${alt}</ul>`:''}<h2>確認</h2><ul><li>現品見本で色・質感を確認</li><li>お客様の了承</li></ul></div></div><p class="foot">${SRC}</p></section>`}
};
/* ---------- 元のPDFに赤字修正 ---------- */
const RED='#d0021b',DPI=200;
const union=L=>[Math.min(...L.map(t=>t.b[0])),Math.min(...L.map(t=>t.b[1])),Math.max(...L.map(t=>t.b[2])),Math.max(...L.map(t=>t.b[3]))];
function findBox(r){
  const pos=r.pos;if(!pos||!pos.toks)return null;
  if(r.kind==='haiban'&&r.neu&&pos.toks.length)return union(pos.toks);   // 廃番は商品名も変わるので、記載全体
  const m=/^([A-Z]+)-?(\d+)/.exec(r.code||'');if(!m)return null;
  const D='[‐-―−ー－-]',re=new RegExp(m[1]+'\\s*'+D+'?\\s*'+m[2]+'(?:\\s*'+D+'?\\s*[A-Z]{1,2}(?![A-Z]))?');
  for(const t of pos.toks){const u=String(t.s).normalize('NFKC').toUpperCase(),f=re.exec(u);
    if(f){const raw=String(t.s);const cw=ch=>/[\u2e80-\uffef]/.test(ch)&&!/[\uff61-\uff9f]/.test(ch)?1:.55;   // 全角1・半角0.55で幅を配分
      const a=[...raw],ws=a.map(cw),tot=ws.reduce((x,y)=>x+y,0)||1,cum=i=>ws.slice(0,i).reduce((x,y)=>x+y,0)/tot;
      const i0=u.length===a.length?f.index:Math.round(f.index*a.length/u.length),i1=u.length===a.length?f.index+f[0].length:Math.round((f.index+f[0].length)*a.length/u.length);
      const w=t.b[2]-t.b[0],atEnd=!u.slice(f.index+f[0].length).trim(),atStart=!u.slice(0,f.index).trim();   // 端にある品番は端まで引く（文字情報で記号が抜けるPDFがあるため）
      return [atStart?t.b[0]:t.b[0]+w*cum(i0),t.b[1],atEnd?t.b[2]:t.b[0]+w*cum(i1),t.b[3]]}}
  const dg=pos.toks.filter(t=>String(t.s).normalize('NFKC').includes(m[2]));
  const L=dg.length?dg:pos.toks;if(!L.length)return pos.cell;
  return union(L);
}
const FONT='"Zen Kaku Gothic New","Hiragino Sans","Yu Gothic",sans-serif';
function chg(m){ // 番号を付ける変更（同じ変更は同じ番号）
  const L=[];for(const r of m.rows){if(!(r.kind==='haiban'||r.kind==='renum'||r.kind==='unk'))continue;
    const k=r.kind+'|'+r.old+'|'+r.neu;let c=L.find(c=>c.k===k);if(!c){c={k,r,rooms:[],no:L.length+1};L.push(c)}c.rooms.push(r.room);r.no=c.no}
  return L}
async function redline(res,t,mode='red'){
  try{await document.fonts.load('700 20px "Zen Kaku Gothic New"')}catch(e){}
  const m=model(res),L=chg(m);
  const doc=await pdfjsLib.getDocument({data:res.src.slice(),isEvalSupported:false}).promise;
  const pages=[...new Set(m.rows.filter(r=>r.pos).map(r=>r.pos.p))].sort((a,b)=>a-b);
  const out=[];
  for(const pn of pages){
    const page=await doc.getPage(pn),v1=page.getViewport({scale:1}),vp=page.getViewport({scale:DPI/72});
    const W=Math.round(vp.width),H=Math.round(vp.height);
    const src=document.createElement('canvas');src.width=W;src.height=H;const sx=src.getContext('2d');sx.fillStyle='#fff';sx.fillRect(0,0,W,H);
    await page.render({canvasContext:sx,viewport:vp}).promise;
    const cv=document.createElement('canvas');cv.width=W;cv.height=H;const c=cv.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,W,H);
    const clean=mode==='clean';
    const LH=clean?0:Math.round(H*.13),sc=(H-LH)/H,ox=(W-W*sc)/2;   // 赤字修正：元の紙面を少し縮め、下に修正内容の欄をつくる
    c.drawImage(src,ox,0,W*sc,H*sc);
    const X=x=>ox+x*W*sc,Y=y=>y*H*sc;
    const rows=m.rows.filter(r=>r.pos&&r.pos.p===pn&&r.no);
    if(clean){   // 清書：旧品番を白く消して、同じ位置に新しい記載を書く
      for(const r of rows){if(!((r.kind==='haiban'||r.kind==='renum')&&r.neu))continue;const b=findBox(r);if(!b)continue;
        const x0=X(b[0]),y0=Y(b[1]),x1=X(b[2]),y1=Y(b[3]),h=Math.max(y1-y0,12);
        const ocr=r.pos.ocr,txt=r.kind==='haiban'?`${nm(r.neu)} ${r.neu}`:r.neu,fs=ocr?h*1.3:h*.86;
        const base=ocr?y1:y0+(y1-y0)*.773;   // 文字の下の罫線を消さないよう、消すのは文字の高さだけ
        c.fillStyle='#fff';c.fillRect(x0-2,ocr?y0-1:y0,x1-x0+4,ocr?y1-y0+1:(base-y0)+h*.06);
        c.font=`500 ${fs}px ${FONT}`;const tw=c.measureText(txt).width,cellR=r.pos.cell?Math.max(X(r.pos.cell[2]),x1):x1,maxW=Math.max(x1-x0,cellR-x0-4);
        c.save();c.translate(x0,base);if(tw>maxW)c.scale(maxW/tw,1);c.fillStyle='#111';c.fillText(txt,0,0);c.restore()}
      c.fillStyle='#8a8a8a';c.font=`500 ${H*.009}px ${FONT}`;c.textAlign='right';c.fillText(`${t.ver}　${t.date} 更新`,W-W*.02,H-H*.012);c.textAlign='left';
      out.push({cv,pw:v1.width,ph:v1.height});continue}
    for(const r of rows){
      const b=findBox(r);if(!b)continue;
      const x0=X(b[0]),y0=Y(b[1]),x1=X(b[2]),y1=Y(b[3]),h=Math.max(y1-y0,14),ym=(y0+y1)/2;
      const fs=Math.max(18,Math.min(h*1.05,44)),cell=r.pos.cell?X(r.pos.cell[2]):x1;
      c.save();c.strokeStyle=c.fillStyle=RED;c.lineWidth=Math.max(2.5,h*.07);c.lineCap='round';
      const label=(r.kind==='haiban'&&!r.neu)?'廃番・代わり未定':r.kind==='unk'?'要確認':r.kind==='haiban'?`→${r.neu} ${nm(r.neu)}`:'→'+r.neu;
      if(r.kind==='unk'||(r.kind==='haiban'&&!r.neu)){c.strokeStyle=r.kind==='unk'?'#e07b00':RED;c.fillStyle=c.strokeStyle;c.strokeRect(x0-4,y0-3,x1-x0+8,y1-y0+6)}
      else{const g=h*.16;for(const d of [-g,g]){c.beginPath();c.moveTo(x0-3,ym+d);c.lineTo(x1+3,ym+d);c.stroke()}}   // 訂正の二重線
      c.font=`700 ${fs}px ${FONT}`;const R=fs*.5,tw=c.measureText(label).width+R*2+6;   // 番号（丸）＋赤字
      let tx,ty;if(cell-x1>=tw+10){tx=x1+8;ty=y1-h*.12}else{tx=Math.max(4,x0-R*2-6);ty=y0-6}
      c.fillStyle='rgba(255,255,255,.9)';c.fillRect(tx-3,ty-fs*.95,tw+6,fs*1.15);
      const col=r.kind==='unk'?'#e07b00':RED,cy0=ty-fs*.36;
      c.beginPath();c.arc(tx+R,cy0,R,0,Math.PI*2);c.fillStyle=col;c.fill();
      c.fillStyle='#fff';c.font=`700 ${R*1.3}px Poppins,${FONT}`;c.textAlign='center';c.textBaseline='middle';c.fillText(String(r.no),tx+R,cy0+1);
      c.textAlign='left';c.textBaseline='alphabetic';c.fillStyle=col;c.font=`700 ${fs}px ${FONT}`;c.fillText(label,tx+R*2+6,ty);
      c.restore();
    }
    // 修正内容の欄
    const items=L.filter(l=>rows.some(r=>r.no===l.no));
    const top=H-LH+H*.012,left=W*.04,colW=(W*.92)/2,lines=Math.ceil(items.length/2)+1;
    const fs=Math.min(H*.016,(LH-H*.02)/(lines*1.45));
    c.strokeStyle=RED;c.lineWidth=2;c.beginPath();c.moveTo(left,top);c.lineTo(W-left,top);c.stroke();
    c.fillStyle=RED;c.font=`700 ${fs*1.05}px ${FONT}`;c.textBaseline='top';
    c.fillText(`赤字修正　床材（サンゲツ フロアタイル）の廃番・品番変更　${t.ver}　${t.date}`,left,top+fs*.4);
    c.fillStyle='#9a9a9a';c.font=`500 ${fs*.8}px ${FONT}`;c.textAlign='right';c.fillText('GRANHOUSE　最終確認は現品見本で行ってください',W-left,top+fs*.55);c.textAlign='left';
    items.forEach((l,i)=>{const r=l.r,x=left+(i%2)*colW,y=top+fs*1.45*(1+Math.floor(i/2))+fs*.4;
      const rooms=[...new Set(l.rooms)].join('・');
      const txt=r.kind==='unk'?`${rooms}　${r.old}：見本帳に無い品番。記載を確認してください`
        :r.kind==='haiban'&&!r.neu?`${rooms}　${r.old}（廃番）：代わりが未定です`
        :`${rooms}　${r.old} → ${r.neu} ${nm(r.neu)}（${r.kind==='renum'?'品番変更・同じ商品':'廃番のため代替'}）`;
      c.fillStyle=r.kind==='unk'?'#e07b00':RED;c.font=`700 ${fs}px Poppins,${FONT}`;c.fillText(`${l.no}`,x,y);
      c.fillStyle='#272727';c.font=`500 ${fs}px ${FONT}`;
      let s2=txt;while(c.measureText(s2).width>colW-fs*2.2&&s2.length>4)s2=s2.slice(0,-2);if(s2!==txt)s2=s2.slice(0,-1)+'…';
      c.fillText(s2,x+fs*1.6,y)});
    out.push({cv,pw:v1.width,ph:v1.height});
  }
  return out;
}
/* 元のExcelに書き込む：書式はそのまま、床欄の該当セルだけを書き換える */
const xe=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function cellRuns(r,mode){   // [{t,red,strike,warn}]
  const T=r.pos.text,changed=(r.kind==='haiban'||r.kind==='renum')&&r.neu;
  if(mode==='clean')return changed?[{t:r.kind==='haiban'?`${nm(r.neu)} ${r.neu}`:replaceCode(T,r)}]:[{t:T}];
  if(r.kind==='haiban'&&r.neu)return [{t:T,strike:1,red:1},{t:` → ${nm(r.neu)} ${r.neu}`,red:1}];
  if(r.kind==='renum'&&r.neu){const k=codeAt(T,r);return k?[{t:T.slice(0,k[0])},{t:T.slice(k[0],k[1]),strike:1,red:1},{t:' → '+r.neu,red:1},{t:T.slice(k[1])}]:[{t:T,strike:1,red:1},{t:' → '+r.neu,red:1}]}
  if(r.kind==='haiban')return [{t:T},{t:' ※廃番・代わり未定',red:1}];
  if(r.kind==='unk')return [{t:T},{t:' ※要確認',warn:1}];
  return [{t:T}];
}
function codeAt(T,r){const m=/^([A-Z]+)-?(\d+)/.exec(r.code||'');if(!m)return null;const u=T.normalize('NFKC').toUpperCase();if(u.length!==T.length)return null;
  const f=new RegExp(m[1]+'\\s*[‐-―−ー－-]?\\s*'+m[2]+'(?:\\s*[‐-―−ー－-]?\\s*[A-Z]{1,2}(?![A-Z]))?').exec(u);return f?[f.index,f.index+f[0].length]:null}
function replaceCode(T,r){const k=codeAt(T,r);return k?T.slice(0,k[0])+r.neu+T.slice(k[1]):r.neu}
function xlsxOut(res,mode){
  const m=model(res);chg(m);
  const z=XLSX.CFB.read(res.src.slice(),{type:'buffer'}),td=new TextDecoder(),te=new TextEncoder();
  const ent=p=>XLSX.CFB.find(z,'/'+p.replace(/^\//,'')),get=p=>{const e=ent(p);return e?td.decode(e.content):''};
  const unx=s=>s.replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&apos;/g,"'").replace(/&amp;/g,'&');
  const attr=(tag,a)=>{const f=new RegExp('\\s'+a+'="([^"]*)"').exec(tag);return f?unx(f[1]):''};
  const rid={},path={};
  (get('xl/workbook.xml').match(/<sheet\b[^>]*>/g)||[]).forEach(t=>rid[attr(t,'name')]=attr(t,'r:id'));
  (get('xl/_rels/workbook.xml.rels').match(/<Relationship\b[^>]*>/g)||[]).forEach(t=>{const g=attr(t,'Target');path[attr(t,'Id')]=g.startsWith('/')?g.slice(1):'xl/'+g.replace(/^\.\//,'')});
  // セルの書式の字体・大きさを赤字にも使う
  const sty=get('xl/styles.xml'),sec=n=>(new RegExp('<'+n+'\\b[^>]*>([\\s\\S]*?)</'+n+'>').exec(sty)||[])[1]||'';
  const fonts=(sec('fonts').match(/<font\b[\s\S]*?<\/font>|<font\b[^>]*\/>/g)||[]),xfs=(sec('cellXfs').match(/<xf\b[^>]*>/g)||[]);
  const fontOf=si=>{const xf=xfs[+si||0]||'',f=fonts[+attr(xf,'fontId')||0]||'';const sz=/<sz\s+val="([^"]+)"/.exec(f),nm2=/<name\s+val="([^"]+)"/.exec(f);
    return (sz?`<sz val="${sz[1]}"/>`:'')+(nm2?`<rFont val="${nm2[1]}"/>`:'')};
  const by={};m.rows.filter(r=>r.pos&&r.pos.sheet&&r.no).forEach(r=>(by[r.pos.sheet]=by[r.pos.sheet]||[]).push(r));
  let n=0;
  for(const sh in by){const fp=path[rid[sh]];const e=fp&&ent(fp);if(!e)continue;let x=td.decode(e.content);
    const done=new Set();
    for(const r of by[sh]){const a=r.pos.addr;if(done.has(a))continue;done.add(a);
      const runs=cellRuns(r,mode);
      if(runs.length===1&&runs[0].t===r.pos.text)continue;
      const cm=new RegExp('<c r="'+a+'"(?=[\\s>/])([^>]*)').exec(x),fx=fontOf(cm?attr(cm[1],'s'):0);
      const is=runs.length===1&&!runs[0].red?`<is><t xml:space="preserve">${xe(runs[0].t)}</t></is>`:'<is>'+runs.filter(u=>u.t).map(u=>`<r>${u.red||u.warn||u.strike?`<rPr>${u.strike?'':''}${u.strike?'<strike/>':''}<color rgb="${u.warn?'FFE07B00':'FFD0021B'}"/>${fx}</rPr>`:''}<t xml:space="preserve">${xe(u.t)}</t></r>`).join('')+'</is>';
      const re=new RegExp('<c r="'+a+'"(?=[\\s>/])([^>]*?)(?:/>|>([\\s\\S]*?)</c>)');
      if(!re.test(x))continue;
      x=x.replace(re,(all,at)=>`<c r="${a}"${at.replace(/\s+t="[^"]*"/,'').replace(/\/$/,'')} t="inlineStr">${is}</c>`);n++}
    e.content=te.encode(x)}
  const out=XLSX.CFB.write(z,{fileType:'zip',type:'array'});
  return {data:out instanceof Uint8Array?out:new Uint8Array(out),n};
}
function xlsxPreview(res,mode){const m=model(res);chg(m);
  const cell=r=>cellRuns(r,mode).map(u=>`<span style="${u.red?'color:#d0021b;':''}${u.warn?'color:#e07b00;':''}${u.strike?'text-decoration:line-through;':''}${u.red||u.warn?'font-weight:700':''}">${esc(u.t)}</span>`).join('');
  return `<div class="xl"><p class="xn">元のExcelの書式・ほかのセルはそのままで、床欄の下の色付きのセルだけを書き換えます（シート：${esc([...new Set(m.rows.map(r=>r.pos&&r.pos.sheet).filter(Boolean))].join('、'))}）。</p>
  <table><tr><th>セル</th><th>部屋名</th><th>床 仕様・品番</th><th>メーカー</th><th>色</th></tr>${m.rows.map(r=>`<tr${r.no?' class="on"':''}><td class="a">${esc(r.pos?r.pos.addr:'')}</td><td>${esc(r.room)}</td><td>${r.pos?cell(r):esc(r.spec)}</td><td>${esc(r.maker)}</td><td>${esc(r.color)}</td></tr>`).join('')}</table></div>`}
/* JPEG を並べただけの PDF を書く（外の部品を使わない） */
async function imgPdf(pages){
  const enc=new TextEncoder(),parts=[],offs=[];let len=0;
  const push=x=>{const u=typeof x==='string'?enc.encode(x):x;parts.push(u);len+=u.length};
  push('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n');
  const n=pages.length,N=3+n*3;
  offs[1]=len;push('1 0 obj\n<</Type/Catalog/Pages 2 0 R>>\nendobj\n');
  offs[2]=len;push(`2 0 obj\n<</Type/Pages/Count ${n}/Kids[${pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')}]>>\nendobj\n`);
  for(let i=0;i<n;i++){const p=pages[i],a=3+i*3;
    const jpg=new Uint8Array(await (await new Promise(r=>p.cv.toBlob(r,'image/jpeg',.9))).arrayBuffer());
    const pw=p.pw.toFixed(2),ph=p.ph.toFixed(2),cs=`q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
    offs[a]=len;push(`${a} 0 obj\n<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${pw} ${ph}]/Resources<</XObject<</Im0 ${a+2} 0 R>>>>/Contents ${a+1} 0 R>>\nendobj\n`);
    offs[a+1]=len;push(`${a+1} 0 obj\n<</Length ${cs.length}>>\nstream\n${cs}\nendstream\nendobj\n`);
    offs[a+2]=len;push(`${a+2} 0 obj\n<</Type/XObject/Subtype/Image/Width ${p.cv.width}/Height ${p.cv.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>\nstream\n`);push(jpg);push('\nendstream\nendobj\n')}
  const xr=len;push(`xref\n0 ${N}\n0000000000 65535 f \n`+offs.slice(1,N).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<</Size ${N}/Root 1 0 R>>\nstartxref\n${xr}\n%%EOF\n`);
  return new Blob(parts,{type:'application/pdf'});
}
let RL={key:'',pages:null,busy:null};
async function redPages(t){const key=JSON.stringify([S.res.id,S.res.sel,t,S.mode]);
  if(RL.key===key&&RL.pages)return RL.pages;if(RL.key===key&&RL.busy)return RL.busy;
  RL={key,pages:null,busy:redline(S.res,t,S.mode).then(p=>{if(RL.key===key)RL.pages=p;return p})};return RL.busy}
/* ---------- 画面 ---------- */
const $=id=>document.getElementById(id);
function pats(){const o=$('o-pats');if(!o.childElementCount)o.innerHTML=P.map((p,i)=>`<button type="button" data-p="${p.id}" aria-pressed="false"><i>${p.id==='p0'?'ORIGINAL・元の用紙':'PATTERN '+i+'・'+p.size.replace('landscape','横').replace('portrait','縦')}</i><b>${esc(p.n)}</b><span>${esc(p.d)}</span></button>`).join('')}
let TOK=0;
function render(){pats();
  const p=P.find(p=>p.id===S.pat),m=model(S.res);
  const t={title:$('o-title').value.trim()||S.res.title,ver:$('o-ver').value.trim()||'更新版',date:$('o-date').value.trim()};
  const root=$('o-paper').shadowRoot||$('o-paper').attachShadow({mode:'open'});
  const b0=document.querySelector('#o-pats [data-p=p0]'),xl=S.res.type==='xlsx';
  if(b0){b0.disabled=!S.res.src;b0.querySelector('b').textContent=xl?'元のExcelに書き込み':'元のPDFに書き込み';b0.querySelector('span').textContent=xl?'お渡しの仕様書（Excel）の書式のまま、床欄のセルを書き換える':'お渡しの仕様書PDFに、赤字修正または清書（上書き）で書き込む';b0.querySelector('i').textContent=xl?'ORIGINAL・Excelのまま':'ORIGINAL・元の用紙'}
  const red=p.id==='p0',clean=S.mode==='clean';
  $('o-mode').hidden=!red;document.querySelectorAll('#o-mode button').forEach(b=>{const on=b.dataset.m===S.mode;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
  $('o-save').textContent=red?(xl?'Excelを保存':'PDFを保存'):'PDF用ファイルを保存';
  $('o-how').textContent=red?(xl?(clean?'元のExcelの床欄を新しい品番に置き換えます（書式はそのまま）。':'元のExcelの床欄に、旧品番の取り消し線と新品番を赤字で書き込みます（書式はそのまま）。')
    :(clean?'お渡しの仕様書PDFの旧品番を消して、同じ位置に新しい品番を書き込みます（清書）。':'お渡しの仕様書PDFに、旧品番の二重線・新品番・番号を赤で書き込み、下の欄に修正内容をまとめます。'))
    :'「PDF用ファイルを保存」→ 保存したファイルを開くと印刷画面が出ます。送り先を「PDFに保存」にしてください（用紙の向き・サイズは設定済み）。';
  if(red&&xl){root.innerHTML=`<style>:host{all:initial;display:block}.xl{font:13px/1.6 "Zen Kaku Gothic New",sans-serif;color:#272727;background:#fff;max-width:1000px;margin:0 auto;padding:20px 24px;box-shadow:0 3px 12px rgba(0,0,0,.14)}.xn{color:#666;font-size:12px;margin:0 0 10px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #c9c9c9;padding:6px 8px;text-align:left}th{background:#f2f2f2;font-size:12px}tr.on td{background:#fff8ec}.a{font-family:Poppins,sans-serif;color:#8a8a8a;font-size:11px}</style>${xlsxPreview(S.res,S.mode)}`;$('o-paper').style.zoom=1}
  else if(red){root.innerHTML=`<style>:host{all:initial;display:block}.wait{font:14px "Zen Kaku Gothic New",sans-serif;color:#666;text-align:center;padding:60px}img{display:block;max-width:100%;margin:0 auto 14px;box-shadow:0 3px 12px rgba(0,0,0,.14);background:#fff}</style><div class="doc"><p class="wait">赤字を書き込んでいます…</p></div>`;
    $('o-paper').style.zoom=1;const my=++TOK;
    redPages(t).then(pg=>{if(my!==TOK)return;root.querySelector('.doc').innerHTML=pg.map(x=>`<img alt="赤字修正した仕様書" src="${x.cv.toDataURL('image/jpeg',.85)}">`).join('')||'<p class="wait">書き込む場所が見つかりませんでした。</p>'})
      .catch(e=>{if(my===TOK)root.querySelector('.doc').innerHTML=`<p class="wait">赤字を書き込めませんでした（${esc(e.message||e)}）</p>`});
  }else root.innerHTML=`<style>${CSS}.sheet{width:${p.w}mm;min-height:${p.h}mm}</style><div class="doc">${B[p.id](m,t)}</div>`;
  $('o-pagesz').textContent=red?'':`@page{size:${p.size};margin:10mm}`;
  document.querySelectorAll('#o-pats button').forEach(b=>{const on=b.dataset.p===S.pat;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
  const miss=m.hb.filter(r=>!r.neu).length;
  $('o-miss').hidden=!miss;$('o-miss').textContent=miss?`廃番 ${miss}品番の代わりがまだ選ばれていません。結果の画面で「これにする」を押すと反映されます。`:'';
  if(!red)fit();
}
function fit(){const p=P.find(p=>p.id===S.pat),host=$('o-paper'),avail=host.parentElement.clientWidth-24,px=p.w*96/25.4;
  host.style.zoom=Math.min(1,avail/px).toFixed(3)}
async function open(res){
  S={res,pat:res.src?'p0':(S?.pat&&S.pat!=='p0'?S.pat:'p1'),mode:S?.mode||'red'};
  const keys=[];res.items.forEach(it=>{if(it.kind==='haiban'){keys.push('o_'+it.disc.code);it.disc.cands.forEach(c=>keys.push('n_'+c.code))}});
  Object.values(res.sel).forEach(c=>c&&keys.push('n_'+c));
  res.items.forEach(it=>it.kind==='renum'&&it.to.forEach(x=>keys.push('n_'+x.new)));
  $('o-title').value=res.title;$('o-date').value=new Date().toLocaleDateString('ja-JP',{year:'numeric',month:'long',day:'numeric'});
  if(!$('o-ver').value)$('o-ver').value='第2版';
  $('out').hidden=false;document.body.classList.add('printing');
  render();await F().need(keys);render();$('o-save').focus();
  if(DL===undefined&&window.claude?.use)window.claude.use('downloads').then(d=>{DL=d;$('o-print').hidden=!!d}).catch(()=>{DL=null});else $('o-print').hidden=!!DL;
}
/* 単独で開けるファイル（開くと印刷画面が出る） */
function fileHtml(){
  const p=P.find(p=>p.id===S.pat),doc=$('o-paper').shadowRoot.querySelector('.doc').outerHTML;
  const css=CSS.replace(':host{all:initial;display:block}','html{background:#e4e4e4}body{margin:0;padding:12px 0}@media print{html,body{background:#fff;padding:0}.bar{display:none}}');
  return `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc($('o-title').value||S.res.title)} 更新版仕様書</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Zen+Kaku+Gothic+New:wght@400;500;700;900&family=Poppins:wght@500;600;700&display=swap">
<style>@page{size:${p.size};margin:10mm}${css}.sheet{width:${p.w}mm;min-height:${p.h}mm}
.bar{position:sticky;top:0;z-index:2;display:flex;gap:12px;align-items:center;justify-content:center;background:#272727;color:#fff;font:13px "Zen Kaku Gothic New",sans-serif;padding:10px;margin:-12px 0 12px}
.bar button{font:700 13px "Zen Kaku Gothic New",sans-serif;border:0;border-radius:99px;padding:8px 18px;background:linear-gradient(135deg,#f7890a,#f9c13c);color:#fff;cursor:pointer}</style></head><body>
<div class="bar"><span>印刷画面で送り先を「PDFに保存」にしてください（${p.size.replace('landscape','横').replace('portrait','縦')}）</span><button type="button" onclick="print()">印刷・PDFに保存</button></div>
${doc}
<script>addEventListener('load',function(){(document.fonts&&document.fonts.ready||Promise.resolve()).then(function(){setTimeout(function(){print()},300)})})<\/script>
</body></html>`;
}
let DL;
async function savePdf(){
  const t={title:$('o-title').value.trim()||S.res.title,ver:$('o-ver').value.trim()||'更新版',date:$('o-date').value.trim()};
  const name=`${t.title.replace(/[\\/:*?"<>|]/g,'_')}_${S.mode==='clean'?'清書':'赤字修正'}_${t.ver}.pdf`;
  const pg=await redPages(t);if(!pg.length){F().toast('書き込む場所が見つかりませんでした');return}
  const data=await imgPdf(pg);
  try{if(DL===undefined)DL=window.claude?.use?await window.claude.use('downloads'):null}catch(e){DL=null}
  if(DL){try{await DL.save({filename:name,data});F().toast('PDFを保存しました')}catch(e){F().toast(e&&e.code==='declined'?'保存をやめました':'保存できませんでした（'+(e&&e.code||e)+'）')}return}
  const a=document.createElement('a');a.href=URL.createObjectURL(data);a.download=name;document.body.appendChild(a);a.click();
  setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500);F().toast('PDFを保存しました');
}
async function saveXlsx(){
  const t=$('o-title').value.trim()||S.res.title,ver=$('o-ver').value.trim()||'更新版';
  const name=`${t.replace(/[\\/:*?"<>|]/g,'_')}_${S.mode==='clean'?'清書':'赤字修正'}_${ver}.xlsx`;
  let o;try{o=xlsxOut(S.res,S.mode)}catch(e){F().toast('Excelに書き込めませんでした（'+(e.message||e)+'）');return}
  if(!o.n){F().toast('書き換えるセルが見つかりませんでした');return}
  await deliver(name,new Blob([o.data],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),`Excelを保存しました（${o.n}セルを書き換え）`);
}
async function deliver(name,data,msg){
  try{if(DL===undefined)DL=window.claude?.use?await window.claude.use('downloads'):null}catch(e){DL=null}
  if(DL){try{await DL.save({filename:name,data});F().toast(msg)}catch(e){F().toast(e&&e.code==='declined'?'保存をやめました':'保存できませんでした（'+(e&&e.code||e)+'）')}return}
  const a=document.createElement('a');a.href=URL.createObjectURL(data);a.download=name;document.body.appendChild(a);a.click();
  setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500);F().toast(msg);
}
async function save(){if(S.pat==='p0')return S.res.type==='xlsx'?saveXlsx():savePdf();
  const name=`${($('o-title').value||S.res.title).replace(/[\\/:*?"<>|]/g,'_')}_更新版仕様書_${P.findIndex(p=>p.id===S.pat)}.html`,data=fileHtml();
  try{if(DL===undefined)DL=window.claude?.use?await window.claude.use('downloads'):null}catch(e){DL=null}
  if(DL){try{await DL.save({filename:name,data});F().toast('保存しました。ファイルを開くと印刷画面が出ます')}
    catch(e){F().toast(e&&e.code==='declined'?'保存をやめました':'保存できませんでした（'+(e&&e.code||e)+'）')}return}
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'text/html'}));a.download=name;document.body.appendChild(a);a.click();
  setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500);F().toast('保存しました。ファイルを開くと印刷画面が出ます');
}
function close(){$('out').hidden=true;document.body.classList.remove('printing');S.res.box?.querySelector('[data-out]')?.focus()}
document.addEventListener('click',e=>{
  const b=e.target.closest('#o-pats [data-p]');if(b){S.pat=b.dataset.p;render()}
  const mb=e.target.closest('#o-mode [data-m]');if(mb){S.mode=mb.dataset.m;render()}
  if(e.target.closest('#o-close'))close();
  if(e.target.closest('#o-print')){try{window.print()}catch(err){}setTimeout(()=>F().toast('印刷画面が出ないときは「PDF用ファイルを保存」を使ってください'),400)}
  if(e.target.closest('#o-save'))save();
});
document.addEventListener('input',e=>{if(/^o-(title|ver|date)$/.test(e.target.id)&&S)render()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&S&&!$('out').hidden)close()});
window.addEventListener('resize',()=>{if(S&&!$('out').hidden)fit()});
window.SpecOut={open,P};
})();
