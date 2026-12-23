{
const G={n1:['※1','仕様変更で廃番','次の見本帳に似た商品あり'],n2:['※2','リフォームアップで継続','2027年5月に完全廃番'],n3:['※3','框材 切替で廃番','新しい框材を掲載'],n4:['※4','框材 HOME FLOOR兼用','新しい框材を掲載'],n0:['無印','廃番','在庫限り。後継の指定なし']};
const ORDER=['n1','n2','n3','n4','n0'];
const GCHIP={n1:'chip-blue',n2:'chip-green',n3:'chip-blue',n4:'chip-blue',n0:'chip-gray'};
const KIND={haiban:'廃番',renum:'品番変更',cur:'現行品',unk:'要確認',out:'対象外'};
const KCHIP={haiban:'chip-red',renum:'chip-orange',cur:'chip-green',unk:'chip-gray',out:'chip-gray'};
const SERIES=['','WD','IS','KT','GT','FTK','FTM'];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=id=>document.getElementById(id);
let D=[],DISC={},REF={map:{},new:{}},MAN={},cur='',ser='';
/* ---------- 写真：必要なパックだけ読む ---------- */
const IM={},PK={};
const pic=k=>IM[k]?'data:image/jpeg;base64,'+IM[k]:'';
function loadPack(i){return PK[i]||(PK[i]=fetch('img'+i+'.json').then(r=>r.json()).then(o=>{Object.assign(IM,o);fill()}).catch(()=>{delete PK[i]}))}
function fill(root=document){root.querySelectorAll('img[data-k]').forEach(im=>{if(!im.getAttribute('src')&&IM[im.dataset.k])im.src=pic(im.dataset.k)})}
function want(root){const need=new Set();root.querySelectorAll('img[data-k]').forEach(im=>{if(!IM[im.dataset.k]&&MAN[im.dataset.k]!=null)need.add(MAN[im.dataset.k])});return Promise.all([...need].sort((a,b)=>a-b).map(loadPack))}
const img=(k,alt,cls='ph',extra='')=>`<img class="${cls}" data-k="${esc(k)}" alt="${esc(alt)}" ${extra}>`;
const plink=c=>`<a class="num" href="https://www.sangetsu.co.jp/product/detail/${encodeURIComponent(c)}/">${esc(c)}</a>`;
let tt;function toast(m){const t=$('toast');t.textContent=m;t.hidden=false;clearTimeout(tt);tt=setTimeout(()=>t.hidden=true,3200)}
/* ---------- 廃番カード（一覧・判定で共通） ---------- */
function cands(x,pick){return x.cands.map((c,i)=>{
  const ft=/^FT[KM]/.test(x.code),sameName=c.why.includes('同柄名')&&!ft;
  const w=c.why.filter(t=>!(ft&&t==='同柄名')).map(t=>`<span class="${t==='同柄名'||t==='色味近い'?'s':''}">${esc(t)}</span>`).join('');
  const warn=c.de!=null&&c.de>20?`<span class="warn">色は違います（色差 <span class="num">${c.de}</span>）</span>`:`<span class="meta">色差 <span class="num">${c.de??'—'}</span></span>`;
  const on=pick&&pick.sel===c.code;
  const btn=pick?`<button type="button" class="pick${on?' on':''}" data-pick="${esc(pick.key)}" data-code="${esc(c.code)}" aria-pressed="${on}">${on?'✓ これにする':'これにする'}</button>`:'';
  return `<div class="cand${on?' sel':''}"><span class="rk">CANDIDATE ${i+1}${sameName?'・同じ柄':''}</span>${img('n_'+c.code,c.code+' '+c.name)}
    ${plink(c.code)}<span class="nm">${esc(c.name)}</span><span class="meta">${esc(c.cat)}・${esc(c.size)}</span>
    <span class="price">${esc(c.price.replace(' (税別)','').replace(' ， ',' / '))}（税別）</span><div class="why">${w}</div>${warn}${btn}</div>`}).join('')}
function card(x,extra='',cls='card dcard',pick){
  const g=G[x.g];
  const cont=x.cont.length?`<div class="cont">公式の継続先：${x.cont.map(c=>'<b class="num">'+esc(c.code)+'</b>（'+esc(c.book)+'）').join('、')}</div>`:'';
  return `<article class="${cls}"><div class="old">${img('o_'+x.code,x.code+' '+x.name,'ph ochip',`width="${x.ow}" height="${x.oh}"`)}<span class="chip chip-red stamp">廃番</span>
    <div class="code"><span class="num">${esc(x.code)}</span><span class="chip ${GCHIP[x.g]}">${esc(g[0])} ${esc(g[1])}</span></div>
    <div class="dname">${esc(x.name)}</div><div class="meta">${esc(x.size)}</div>${cont}${extra}</div>
    <div class="cands">${cands(x,pick)}</div></article>`;
}
/* ---------- 一覧 ---------- */
function head(){
  const n={};D.forEach(x=>n[x.g]=(n[x.g]||0)+1);
  $('cats').innerHTML=ORDER.map(g=>`<button type="button" class="card stat${g==='n2'?' accent':''}" data-g="${g}" aria-pressed="false"><span class="k">${esc(G[g][0])}</span><span class="n">${n[g]||0}<span class="u">品番</span></span><span class="l">${esc(G[g][1])}｜${esc(G[g][2])}</span></button>`).join('');
  $('ser').innerHTML=SERIES.map(s=>`<button type="button" data-s="${s}" class="${s===ser?'on':''}">${s||'すべて'}</button>`).join('');
}
function renderList(){
  const q=$('q').value.trim().toLowerCase().replace(/[-\s]/g,'');
  const L=D.filter(x=>(!cur||x.g===cur)&&(!ser||x.code.split('-')[0]===ser)&&(!q||(x.code+x.name+x.cands.map(c=>c.code+c.name).join('')).toLowerCase().replace(/[-\s]/g,'').includes(q)));
  const f=[cur&&G[cur][0]+' '+G[cur][1],ser,q&&'「'+$('q').value.trim()+'」'].filter(Boolean);
  $('count').innerHTML=`<span class="num">${L.length}</span> / <span class="num">${D.length}</span>品番を表示${f.length?'（'+esc(f.join('・'))+'）':''}`;
  $('clear').hidden=!f.length;
  document.querySelectorAll('#cats .stat').forEach(b=>{const on=b.dataset.g===cur;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
  document.querySelectorAll('#ser button').forEach(b=>b.classList.toggle('on',b.dataset.s===ser));
  $('list').innerHTML=L.length?L.map(x=>card(x)).join(''):'<div class="card pad empty-li">条件に合う品番はありません。検索の言葉か、分類の絞り込みを外すと出てきます。</div>';
  fill($('list'));if(!$('v-list').hidden)want($('list'));
}
/* ---------- 判定結果 ---------- */
function groupBy(items){const m=new Map();for(const it of items){const k=it.kind+'|'+(it.code||it.spec);if(!m.has(k))m.set(k,{...it,rooms:[]});m.get(k).rooms.push(it)}return [...m.values()]}
const roomsHtml=g=>`<div class="rooms"><b>使う部屋：</b>${g.rooms.map(r=>esc(r.room)).join('、')}<span class="small">仕様書の記載：${esc(g.spec)}${g.color?'／'+esc(g.color):''}</span>${g.rooms.filter(r=>r.img).map(r=>`<img class="crop" src="${r.img}" alt="仕様書の切り抜き（${esc(r.room)}）">`).join('')}</div>`;
const noteHtml=g=>g.note?`<div class="note">${esc(g.note)}</div>`:'';
function newRow(code,label,pick){const n=REF.new[code]||{};return `<div class="rn">${img('n_'+code,code+' '+(n.n||''))}<div><span class="arrow">${label}</span> ${plink(code)}<div class="nm">${esc(n.n||'')}</div><div class="meta">${esc(n.c||'')}${n.s?'・'+esc(n.s):''}</div><div class="price">${esc((n.p||'').replace(' ， ',' / '))}${n.p?'（税別）':''}</div>${pick?`<button type="button" class="pick${pick.sel===code?' on':''}" data-pick="${esc(pick.key)}" data-code="${esc(code)}" aria-pressed="${pick.sel===code}">${pick.sel===code?'✓ これで発注':'これで発注'}</button>`:''}`}
function summaryText(title,items,sel={}){
  const gs=groupBy(items),L=[`【${title}】仕様書 床欄のフロアタイル判定`];
  const sec=(k,f)=>{const a=gs.filter(g=>g.kind===k);if(a.length){L.push(`■${KIND[k]} ${a.length}件`);a.forEach(g=>L.push('・'+f(g)+'（'+g.rooms.map(r=>r.room).join('、')+'）'))}};
  const sk=g=>sel[g.kind+'|'+(g.code||g.spec)];
  sec('haiban',g=>`${g.disc.code} ${g.disc.name}［${G[g.disc.g][0]}］→ ${sk(g)?'代わり：'+sk(g)+' '+((REF.new[sk(g)]||{}).n||'')+'（候補：':'候補：'}${g.disc.cands.map(c=>c.code+' '+c.name).join('／')}${sk(g)?'）':''}`);
  sec('renum',g=>`${g.code} → ${(g.to.length>1&&sk(g)?g.to.filter(t=>t.new===sk(g)):g.to).map(t=>(t.from?t.from+'→':'')+t.new+' '+((REF.new[t.new]||{}).n||'')+(t.book.includes('26-29')?'':'（'+t.book+'）')).join('／')}`);
  sec('cur',g=>`${g.cur} ${(REF.new[g.cur]||{}).n||''}`);
  sec('unk',g=>`${g.code}：${g.note}`);
  L.push('※サンゲツ 23-26フロアタイル廃番予定品番（2026年8月）・新旧品番対照検索（2026年12月4日照会）による自動判定。最終確認は現品見本で。');
  return L.join('\n');
}
let rid=0;
function sect(id,kind,title,sub,count,body){
  return `<div class="card section" id="${id}"><div class="section-h"><span class="t"><span class="chip ${KCHIP[kind]}">${KIND[kind]}</span>${esc(title)}${sub?`<span class="s">${esc(sub)}</span>`:''}</span><span class="prog">${count}</span></div>${body}</div>`;
}
const RES=new Map();
function steps(){const has=RES.size>0,res=[...RES.values()],need=res.some(r=>r.gs.some(g=>needPick(g)&&!r.sel[gk(g)])),any=res.some(r=>r.gs.some(g=>g.kind==='haiban'||g.kind==='renum'));
  const st=!has?1:need?3:any?4:2;
  document.querySelectorAll('#steps li').forEach(li=>{const n=+li.dataset.s;li.classList.toggle('done',n<st);li.classList.toggle('now',n===st);li.toggleAttribute('aria-current',n===st)});
  $('drop').classList.toggle('mini',has);$('drop').querySelector('.btn-primary,.btn')?.setAttribute('class',has?'btn':'btn-primary')}
const gk=g=>g.kind+'|'+(g.code||g.spec);
const needPick=g=>g.kind==='haiban'||(g.kind==='renum'&&g.to.length>1);
function renderResult(name,parsed){
  const box=document.createElement('section');box.className='res';const id='r'+(++rid);
  const title=name.replace(/\.(xlsx|xlsm|xls|pdf)$/i,'');
  if(parsed.error&&!parsed.entries.length){box.innerHTML=`<div class="card flowhead"><div class="row1"><h1>${esc(title)}</h1></div><p class="err">読み取れませんでした：${esc(parsed.error)}${/作り直して/.test(parsed.error)?'':' 内装仕様書のページが入ったファイルか確かめてください。'}</p></div>`;$('results').prepend(box);return}
  const items=SpecCheck.judge(parsed.entries.filter(e=>!/※|アクセントクロス|漆喰、/.test(e.spec+e.maker)&&e.room!=='ベースクロス'),REF,DISC);
  const res={id,title,parsed,items,gs:groupBy(items),sel:{},box,src:parsed.src||null,type:parsed.type||''};
  res.gs.forEach(g=>{if(g.kind==='renum')res.sel[gk(g)]=g.to[0].new});
  RES.set(id,res);box.dataset.id=id;
  drawResult(res);$('results').prepend(box);steps();
  box.scrollIntoView({behavior:'smooth',block:'start'});
}
function drawResult(res){
  const {id,title,parsed,items,gs,box}=res,by=k=>gs.filter(g=>g.kind===k);
  const hb=by('haiban'),rn=by('renum'),cu=by('cur'),un=by('unk'),ot=by('out');
  const left=gs.filter(g=>needPick(g)&&!res.sel[gk(g)]).length;
  const st=(k,a,l,cls='')=>`<a class="card stat${cls}" href="#${id}-${k}" data-jump><span class="k">${KIND[k]}</span><span class="n">${a.length}<span class="u">品番</span></span><span class="l">${l}</span></a>`;
  let h=`<div class="card flowhead"><div class="row1"><div><div class="kicker">Step 2　判定結果</div><h1>${esc(title)}</h1></div><button class="btn btn-sm" type="button" data-copy>判定結果の文章をコピー</button></div>
  <p class="small">床欄 <span class="num">${parsed.entries.length}</span>か所を読みました（${esc(parsed.entries[0]?.where.split(' ')[0]||'')}）。最終判断は担当者が現品見本で行ってください。</p>${parsed.ocr?'<p class="ocrwarn"><span class="chip chip-blue">文字認識</span>文字情報のないPDFだったので、画像から文字を読み取りました。読み違いがあるかもしれません。部屋名と品番は、下の仕様書の切り抜きと見比べてください。</p>':''}
  <div class="summary">${st('haiban',hb,hb.length?'写真と代わりの候補つき':'廃番はありません',hb.length?' accent':'')}${st('renum',rn,'新しい品番で発注')}${st('cur',cu,'26-29見本帳に掲載')}${st('unk',un,'見本帳に無い品番'+(ot.length?`／対象外 ${ot.length}件`:''))}</div></div>`;
  h+=sect(id+'-haiban','haiban','廃番のフロアタイル',hb.length?'Step 3　候補から「これにする」を選ぶ':'',`${hb.length}品番`,
    hb.length?`<ul class="items">${hb.map(g=>`<li>${card(g.disc,roomsHtml(g)+noteHtml(g),'dcard',{key:gk(g),sel:res.sel[gk(g)]})}</li>`).join('')}</ul>`:`<ul class="items"><li class="empty-li">床欄に廃番のフロアタイルはありません。</li></ul>`);
  if(rn.length)h+=sect(id+'-renum','renum','品番が変わる商品','同じ商品です。発注は新しい品番で',`${rn.length}品番`,
    `<ul class="items">${rn.map(g=>`<li>${roomsHtml(g)}${noteHtml(g)}${g.to.length>1?'<div class="note pickhint">記号が無いため、どれか選んでください</div>':''}${g.to.map(t=>newRow(t.new,esc(t.from||g.code)+' →',g.to.length>1?{key:gk(g),sel:res.sel[gk(g)]}:null)+(t.book.includes('26-29')?'':`<div class="note">載っている見本帳：${esc(t.book)}</div>`)+'</div></div>').join('')}</li>`).join('')}</ul>`);
  if(cu.length)h+=sect(id+'-cur','cur','そのまま使える商品','',`${cu.length}品番`,`<ul class="items">${cu.map(g=>`<li>${roomsHtml(g)}${newRow(g.cur,'26-29掲載')}</div></div></li>`).join('')}</ul>`);
  if(un.length)h+=sect(id+'-unk','unk','確かめてほしい品番','',`${un.length}件`,`<div class="pad"><table class="mini"><tr><th>品番</th><th>使う部屋</th><th>内容</th></tr>${un.map(g=>`<tr><td class="num">${esc(g.code)}</td><td>${esc(g.rooms.map(r=>r.room).join('、'))}</td><td>${esc(g.note)}<br><span class="meta">${esc(g.spec)}</span></td></tr>`).join('')}</table></div>`);
  if(ot.length)h+=`<div class="card section"><details class="items"><summary>対象外 ${ot.length}件（他メーカー・品番なし）を見る</summary><div class="pad"><table class="mini"><tr><th>仕様</th><th>メーカー</th><th>使う部屋</th></tr>${ot.map(g=>`<tr><td>${esc(g.spec)}</td><td>${esc(g.maker)}</td><td>${esc(g.rooms.map(r=>r.room).join('、'))}</td></tr>`).join('')}</table></div></details></div>`;
  const nch=gs.filter(g=>g.kind==='haiban'||g.kind==='renum').length;
  h+=`<div class="card outcta"><div><div class="kicker">Step 4</div><b>更新版仕様書をつくる</b><span class="small">${nch?(left?`廃番 ${left}品番の代わりがまだです。選ばなくても作れますが、「おすすめ」が空欄になります。`:'選んだ代わりを入れて、5つの形から選んでPDFに保存できます。'):'変更はありません。確認済みの記録として出力できます。'}</span></div><button class="btn-primary" type="button" data-out>更新版を作る</button></div>`;
  box.innerHTML=h;box.dataset.text=summaryText(title,items,res.sel);
  fill(box);want(box);
}
async function handle(files){
  await ready;
  for(const f of files){
    const st=document.createElement('p');st.className='card pad small';st.textContent='読んでいます　'+f.name;$('results').prepend(st);
    try{
      if(!/\.(xlsx|xlsm|xls|pdf)$/i.test(f.name))throw new Error('Excel（.xlsx）かPDFだけ読めます');
      if(f.size>30*1024*1024)throw new Error('ファイルが30MBを超えています。内装仕様書のページだけにしてください');
      const buf=new Uint8Array(await f.arrayBuffer());
      const isPdf=/\.pdf$/i.test(f.name)||buf[0]===0x25;
      if(isPdf&&!window.pdfjsLib)throw new Error('PDFを読む部品を読み込めませんでした。通信を確かめて、ページを開き直してください');
      if(!isPdf&&!window.XLSX)throw new Error('Excelを読む部品を読み込めませんでした。通信を確かめて、ページを開き直してください');
      let parsed=isPdf?await SpecCheck.parsePdf(buf.slice()):SpecCheck.parseXlsx(buf);
      if(parsed.needOcr){if(!window.Tesseract||!SpecCheck.ocrPdf)throw new Error('文字認識の部品を読み込めませんでした。ページを開き直してください');
        parsed=await SpecCheck.ocrPdf(buf.slice(),m=>{st.textContent=f.name+'：文字情報のないPDFです。'+m+'（20〜60秒かかります）'})}
      if(parsed.entries.length){parsed.src=buf;parsed.type=isPdf?'pdf':'xlsx'}   // 元の仕様書に書き込むため、このページの中だけで持つ（送らない）
      st.remove();renderResult(f.name,parsed);
    }catch(e){st.style.color='var(--red)';st.textContent=f.name+'：読み取れませんでした（'+(e.message||e)+'）'}
  }
  toast(RES.size?'判定が終わりました。廃番があれば代わりを選んでください':'判定が終わりました');
}
/* ---------- 画面とイベント ---------- */
function route(){const v=location.hash==='#list'?'list':'check';$('v-check').hidden=v!=='check';$('v-list').hidden=v!=='list';
  document.querySelectorAll('.nav a').forEach(a=>a.classList.toggle('active',a.dataset.v===v));
  $('menuBtn').hidden=v!=='list';if(v!=='list')drawer(false);if(v==='list')want($('list'))}
function drawer(open){$('drawer').classList.toggle('open',open);$('backdrop').hidden=!open;document.body.classList.toggle('list-drawer-open',open);$('menuBtn').setAttribute('aria-expanded',open);
  if(open)setTimeout(()=>$('q').focus(),60);else if(document.activeElement&&$('drawer').contains(document.activeElement))$('menuBtn').focus()}
window.addEventListener('hashchange',route);
document.addEventListener('click',async e=>{
  const nv=e.target.closest('.nav a[data-v],.brand');if(nv){e.preventDefault();location.hash=nv.dataset.v==='list'?'list':'check';route()}
  const jm=e.target.closest('[data-jump]');if(jm){e.preventDefault();document.querySelector(jm.getAttribute('href'))?.scrollIntoView({behavior:'smooth',block:'start'})}
  const g=e.target.closest('#cats [data-g]');if(g){cur=cur===g.dataset.g?'':g.dataset.g;renderList()}
  const s=e.target.closest('#ser [data-s]');if(s){ser=s.dataset.s;renderList()}
  if(e.target.id==='clear'){cur='';ser='';$('q').value='';renderList()}
  if(e.target.closest('#menuBtn'))drawer(true);
  if(e.target.id==='backdrop'||e.target.id==='dclose')drawer(false);
  const c=e.target.closest('[data-copy]');if(c){const box=c.closest('.res');try{await navigator.clipboard.writeText(box.dataset.text);toast('コピーしました。連絡にそのまま貼り付けてください')}catch(err){toast('コピーできませんでした。下に出した文章を選んでコピーしてください');if(!box.querySelector('pre')){const p=document.createElement('pre');p.className='card pad small';p.textContent=box.dataset.text;p.style.whiteSpace='pre-wrap';box.append(p)}}}
  const pk=e.target.closest('[data-pick]');if(pk){const res=RES.get(pk.closest('.res').dataset.id);const k=pk.dataset.pick;
    res.sel[k]=res.sel[k]===pk.dataset.code&&res.gs.find(g=>gk(g)===k).kind==='haiban'?'':pk.dataset.code;
    const y=pk.getBoundingClientRect().top;drawResult(res);steps();
    const nb=res.box.querySelector(`[data-pick="${CSS.escape(k)}"][data-code="${CSS.escape(pk.dataset.code)}"]`);if(nb){window.scrollBy(0,nb.getBoundingClientRect().top-y);nb.focus({preventScroll:true})}
    toast(res.sel[k]?pk.dataset.code+' を選びました':'選択を外しました');return}
  const ob=e.target.closest('[data-out]');if(ob){window.SpecOut?.open(RES.get(ob.closest('.res').dataset.id));return}
  const im=e.target.closest('img.ph');if(im&&im.src){$('zimg').src=im.src;$('zcap').textContent=im.alt;$('zoom').hidden=false;$('zclose').focus()}
  if(e.target.id==='zoom'||e.target.id==='zclose')$('zoom').hidden=true;
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){$('zoom').hidden=true;drawer(false)}});
$('file').addEventListener('change',e=>{handle([...e.target.files]);e.target.value=''});
const dz=$('drop');
['dragenter','dragover'].forEach(t=>dz.addEventListener(t,e=>{e.preventDefault();dz.classList.add('on')}));
['dragleave','drop'].forEach(t=>dz.addEventListener(t,e=>{e.preventDefault();dz.classList.remove('on')}));
dz.addEventListener('drop',e=>handle([...e.dataTransfer.files]));
$('q').addEventListener('input',renderList);
window.FT={pic,toast,REF:()=>REF,need:keys=>Promise.all([...new Set(keys.filter(k=>!IM[k]&&MAN[k]!=null).map(k=>MAN[k]))].map(loadPack))};
const ready=Promise.all(['data.json','ref.json','manifest.json'].map(u=>fetch(u).then(r=>r.json()))).then(([d,r,m])=>{
  D=d;REF=r;MAN=m;D.forEach(x=>DISC[x.code.replace(/-/g,'')]=x);
  head();renderList();route();
}).catch(()=>{$('count').textContent='データを読み込めませんでした。ページを開き直してください。'});
route();
}
