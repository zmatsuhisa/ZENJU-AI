{
const G={n1:['※1','仕様変更で廃番','次期見本帳に類似品を掲載（2026-2029版で確認）'],n2:['※2','リフォームアップで継続','24-27リフォームアップ切替（2027年5月予定）で完全廃番'],n3:['※3','框材 切替で廃番','新見本帳切替（2026年11月）で廃番、代替品を掲載'],n4:['※4','框材 HOME FLOOR兼用','HOME FLOOR掲載分も新見本帳切替で廃番、代替品を掲載'],n0:['無印','廃番','在庫限り。後継の指定なし']};
const ORDER=['n1','n2','n3','n4','n0'];
const KIND={haiban:'廃番',renum:'品番変更',cur:'現行品',unk:'要確認',out:'対象外'};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const col=g=>`var(--${g})`;
const $=id=>document.getElementById(id);
let D=[],DISC={},REF={map:{},new:{}},MAN={},cur='all';
/* ---------- 写真：必要なパックだけ読む ---------- */
const IM={},PK={};
const pic=k=>IM[k]?'data:image/jpeg;base64,'+IM[k]:'';
function loadPack(i){return PK[i]||(PK[i]=fetch('img'+i+'.json').then(r=>r.json()).then(o=>{Object.assign(IM,o);fill()}).catch(()=>{delete PK[i]}))}
function fill(root=document){root.querySelectorAll('img[data-k]').forEach(im=>{if(!im.getAttribute('src')&&IM[im.dataset.k])im.src=pic(im.dataset.k)})}
function want(root){const need=new Set();root.querySelectorAll('img[data-k]').forEach(im=>{if(!IM[im.dataset.k]&&MAN[im.dataset.k]!=null)need.add(MAN[im.dataset.k])});return Promise.all([...need].sort((a,b)=>a-b).map(loadPack))}
const img=(k,alt,cls='chip zoom',extra='')=>`<img class="${cls}" data-k="${esc(k)}" alt="${esc(alt)}" ${extra}>`;
const plink=c=>`<a href="https://www.sangetsu.co.jp/product/detail/${encodeURIComponent(c)}/">${esc(c)}</a>`;
/* ---------- 廃番カード（一覧・判定で共通） ---------- */
function cands(x){return x.cands.map((c,i)=>{
  const ft=/^FT[KM]/.test(x.code),sameName=c.why.includes('同柄名')&&!ft;
  const w=c.why.filter(t=>!(ft&&t==='同柄名')).map(t=>`<span class="${t==='同柄名'||t==='色味近い'?'s':''}">${esc(t)}</span>`).join('');
  const warn=c.de!=null&&c.de>20?`<span class="warn">色は異なります（色差${c.de}）</span>`:`<span class="meta">色差 ${c.de??'—'}</span>`;
  return `<div class="cand"><span class="rk">候補${i+1}${sameName?'・同柄':''}</span>${img('n_'+c.code,c.code+' '+c.name)}
    ${plink(c.code)}<span class="nm">${esc(c.name)}</span><span class="meta">${esc(c.cat)}・${esc(c.size)}</span>
    <span class="price">${esc(c.price.replace(' (税別)','').replace(' ， ',' / '))}（税別）</span><div class="why">${w}</div>${warn}</div>`}).join('')}
function card(x,extra=''){
  const g=G[x.g];
  const cont=x.cont.length?`<div class="cont">公式の継続先：${x.cont.map(c=>'<b>'+esc(c.code)+'</b>（'+esc(c.book)+'）').join('、')}</div>`:'';
  return `<article class="card"><div class="old">${img('o_'+x.code,x.code+' '+x.name,'chip ochip zoom',`width="${x.ow}" height="${x.oh}"`)}<span class="stamp">廃番</span>
    <div class="code">${esc(x.code)} <span class="tag" style="background:${col(x.g)}">${esc(g[0])} ${esc(g[1])}</span></div>
    <div class="nm">${esc(x.name)}</div><div class="meta">${esc(x.size)}</div>${cont}${extra}</div>
    <div class="cands">${cands(x)}</div></article>`;
}
/* ---------- 一覧 ---------- */
function head(){
  const n={};D.forEach(x=>n[x.g]=(n[x.g]||0)+1);
  $('bar').innerHTML=ORDER.map(g=>`<button data-g="${g}" style="flex:${n[g]||0} 1 0;min-width:${n[g]?34:0}px;background:${col(g)}" title="${G[g][0]} ${G[g][1]}：${n[g]||0}品番">${G[g][0]} ${n[g]||0}</button>`).join('');
  $('legend').innerHTML=ORDER.map(g=>`<div><span class="sw" style="background:${col(g)}"></span><span><b>${G[g][0]} ${G[g][1]}（${n[g]||0}）</b><br><span class="meta">${G[g][2]}</span></span></div>`).join('');
  $('tabs').innerHTML=[['all','すべて',D.length]].concat(ORDER.map(g=>[g,G[g][0]+' '+G[g][1],n[g]||0])).map(([g,l,c])=>`<button class="tab" data-tab="${g}" aria-pressed="${g===cur}">${esc(l)} ${c}</button>`).join('');
}
function renderList(){
  const q=$('q').value.trim().toLowerCase().replace(/[-\s]/g,''),s=$('ser').value;
  const L=D.filter(x=>(cur==='all'||x.g===cur)&&(!s||x.code.split('-')[0]===s)&&(!q||(x.code+x.name+x.cands.map(c=>c.code+c.name).join('')).toLowerCase().replace(/[-\s]/g,'').includes(q)));
  $('count').textContent=`${L.length}品番を表示中`;
  $('list').innerHTML=L.length?L.map(x=>card(x)).join(''):'<p class="empty">該当する品番はありません。検索語や分類を変えてください。</p>';
  fill($('list'));if(!$('v-list').hidden)want($('list'));
}
function setTab(g){cur=g;document.querySelectorAll('#tabs .tab').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tab===g));renderList()}
/* ---------- 判定結果 ---------- */
function groupBy(items){const m=new Map();for(const it of items){const k=it.kind+'|'+(it.code||it.spec);if(!m.has(k))m.set(k,{...it,rooms:[]});m.get(k).rooms.push(it)}return [...m.values()]}
const roomsHtml=g=>`<div class="rooms"><b>使用箇所：</b>${g.rooms.map(r=>esc(r.room)).join('、')}<br><span class="meta">仕様書の記載：${esc(g.spec)}${g.color?'／'+esc(g.color):''}</span></div>`;
function newRow(code,label){const n=REF.new[code]||{};return `<div class="rn">${img('n_'+code,code+' '+(n.n||''))}<div><span class="arrow">${label}</span> ${plink(code)} <b>${esc(n.n||'')}</b><div class="meta">${esc(n.c||'')}${n.s?'・'+esc(n.s):''}</div><div class="price">${esc((n.p||'').replace(' ， ',' / '))}${n.p?'（税別）':''}</div>`}
function summaryText(title,items){
  const gs=groupBy(items),L=[`【${title}】仕様書 床欄のフロアタイル判定`];
  const sec=(k,f)=>{const a=gs.filter(g=>g.kind===k);if(a.length){L.push(`■${KIND[k]} ${a.length}件`);a.forEach(g=>L.push('・'+f(g)+'（'+g.rooms.map(r=>r.room).join('、')+'）'))}};
  sec('haiban',g=>`${g.disc.code} ${g.disc.name}［${G[g.disc.g][0]}］→ 候補：${g.disc.cands.map(c=>c.code+' '+c.name).join('／')}`);
  sec('renum',g=>`${g.code} → ${g.to.map(t=>(t.from?t.from+'→':'')+t.new+' '+((REF.new[t.new]||{}).n||'')+(t.book.includes('26-29')?'':'（'+t.book+'）')).join('／')}`);
  sec('cur',g=>`${g.cur} ${(REF.new[g.cur]||{}).n||''}`);
  sec('unk',g=>`${g.code}：${g.note}`);
  L.push('※サンゲツ 23-26フロアタイル廃番予定品番（2026年8月）・新旧品番対照検索（2026年12月4日照会）による自動判定。最終確認は現品見本で。');
  return L.join('\n');
}
function renderResult(name,parsed){
  const box=document.createElement('section');box.className='res';
  if(parsed.error&&!parsed.entries.length){box.innerHTML=`<h2>${esc(name)}</h2><p class="err">${esc(parsed.error)}</p>`;$('results').prepend(box);return}
  const items=SpecCheck.judge(parsed.entries.filter(e=>!/※|アクセントクロス|漆喰、/.test(e.spec+e.maker)&&e.room!=='ベースクロス'),REF,DISC);
  const gs=groupBy(items),cnt=k=>gs.filter(g=>g.kind===k).length;
  const title=name.replace(/\.(xlsx|xlsm|xls|pdf)$/i,'');
  let h=`<h2>${esc(title)}</h2><p class="meta">床欄 ${parsed.entries.length}か所を読み取りました（${esc(parsed.entries[0]?.where.split(' ')[0]||'')}）</p>
  <div class="sum">${Object.keys(KIND).map(k=>`<span class="k-${k}">${KIND[k]} ${cnt(k)}</span>`).join('')}</div>
  <button class="btn sub" data-copy>判定結果の文章をコピー</button><span class="toast" role="status"></span>`;
  const hb=gs.filter(g=>g.kind==='haiban');
  h+=`<h3><span class="tag k-haiban">廃番</span>${hb.length?hb.length+'品番':'なし'}</h3>`;
  if(!hb.length)h+=`<p class="meta">床欄に廃番のフロアタイルはありません。</p>`;
  hb.forEach(g=>{h+=card(g.disc,roomsHtml(g)+(g.note?`<div class="note">${esc(g.note)}</div>`:''))});
  const rn=gs.filter(g=>g.kind==='renum');
  if(rn.length){h+=`<h3><span class="tag k-renum">品番変更</span>${rn.length}品番</h3><p class="meta">継続品ですが、新見本帳では品番が変わります。発注時は新しい品番を使ってください。</p>`;
    rn.forEach(g=>{h+=`<div>${roomsHtml(g)}${g.note?`<div class="note">${esc(g.note)}</div>`:''}${g.to.map(t=>newRow(t.new,(t.from||g.code)+' →')+(t.book.includes('26-29')?'':`<div class="note">掲載見本帳：${esc(t.book)}</div>`)+'</div></div>').join('')}</div>`})}
  const cu=gs.filter(g=>g.kind==='cur');
  if(cu.length){h+=`<h3><span class="tag k-cur">現行品</span>${cu.length}品番</h3>`;cu.forEach(g=>{h+=`<div>${roomsHtml(g)}${newRow(g.cur,'26-29掲載')}</div></div></div>`})}
  const un=gs.filter(g=>g.kind==='unk');
  if(un.length){h+=`<h3><span class="tag k-unk">要確認</span>${un.length}件</h3><table class="t"><tr><th>品番</th><th>使用箇所</th><th>内容</th></tr>${un.map(g=>`<tr><td>${esc(g.code)}</td><td>${esc(g.rooms.map(r=>r.room).join('、'))}</td><td>${esc(g.note)}<br><span class="meta">${esc(g.spec)}</span></td></tr>`).join('')}</table>`}
  const ot=gs.filter(g=>g.kind==='out');
  if(ot.length)h+=`<details><summary>対象外 ${ot.length}件（他メーカー・品番なし）を見る</summary><table class="t"><tr><th>仕様</th><th>メーカー</th><th>使用箇所</th></tr>${ot.map(g=>`<tr><td>${esc(g.spec)}</td><td>${esc(g.maker)}</td><td>${esc(g.rooms.map(r=>r.room).join('、'))}</td></tr>`).join('')}</table></details>`;
  box.innerHTML=h;box.dataset.text=summaryText(title,items);
  $('results').prepend(box);fill(box);want(box);
}
async function handle(files){
  await ready;
  for(const f of files){
    const st=document.createElement('p');st.className='meta';st.textContent=f.name+' を読み取っています…';$('results').prepend(st);
    try{
      const buf=new Uint8Array(await f.arrayBuffer());
      const isPdf=/\.pdf$/i.test(f.name)||buf[0]===0x25;
      if(isPdf&&!window.pdfjsLib)throw new Error('PDF読み取り部品を読み込めませんでした。通信状況を確認してください');
      if(!isPdf&&!window.XLSX)throw new Error('Excel読み取り部品を読み込めませんでした。通信状況を確認してください');
      const parsed=isPdf?await SpecCheck.parsePdf(buf):SpecCheck.parseXlsx(buf);
      st.remove();renderResult(f.name,parsed);
    }catch(e){st.className='err';st.textContent=f.name+'：読み取れませんでした（'+(e.message||e)+'）'}
  }
}
/* ---------- 画面とイベント ---------- */
function route(){const v=location.hash==='#list'?'list':'check';$('v-check').hidden=v!=='check';$('v-list').hidden=v!=='list';
  document.querySelectorAll('nav .tab').forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===v));if(v==='list')want($('list'))}
window.addEventListener('hashchange',route);
document.addEventListener('click',async e=>{
  const v=e.target.closest('[data-view]');if(v){location.hash=v.dataset.view==='list'?'list':'check';route()}
  const t=e.target.closest('[data-tab]');if(t)setTab(t.dataset.tab);
  const b=e.target.closest('[data-g]');if(b){setTab(b.dataset.g);$('count').scrollIntoView({behavior:'smooth'})}
  const c=e.target.closest('[data-copy]');if(c){const box=c.closest('.res'),ts=box.querySelector('.toast');try{await navigator.clipboard.writeText(box.dataset.text);ts.textContent='コピーしました'}catch(err){ts.textContent='コピーできませんでした。下の文章を選択してコピーしてください';if(!box.querySelector('pre')){const p=document.createElement('pre');p.textContent=box.dataset.text;p.style.whiteSpace='pre-wrap';box.append(p)}}}
  const im=e.target.closest('img.zoom');if(im&&im.src){$('zimg').src=im.src;$('zcap').textContent=im.alt;$('zoom').hidden=false;$('zclose').focus()}
  if(e.target.id==='zoom'||e.target.id==='zclose')$('zoom').hidden=true;
});
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('zoom').hidden=true});
$('file').addEventListener('change',e=>{handle([...e.target.files]);e.target.value=''});
const dz=$('drop');
['dragenter','dragover'].forEach(t=>dz.addEventListener(t,e=>{e.preventDefault();dz.classList.add('on')}));
['dragleave','drop'].forEach(t=>dz.addEventListener(t,e=>{e.preventDefault();dz.classList.remove('on')}));
dz.addEventListener('drop',e=>handle([...e.dataTransfer.files]));
$('q').addEventListener('input',renderList);$('ser').addEventListener('change',renderList);
const ready=Promise.all(['data.json','ref.json','manifest.json'].map(u=>fetch(u).then(r=>r.json()))).then(([d,r,m])=>{
  D=d;REF=r;MAN=m;D.forEach(x=>DISC[x.code.replace(/-/g,'')]=x);
  head();renderList();route();
}).catch(()=>{$('count').textContent='データを読み込めませんでした。ページを再読み込みしてください。'});
route();
}
