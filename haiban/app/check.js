/* 仕様書（内装仕様書）の「床」欄だけを読み、サンゲツ フロアタイル品番を判定する */
(function(){
const DASH=/[‐-―−ー－\-]/;
function norm(s){
  s=String(s??'').normalize('NFKC').toUpperCase();
  return s.replace(/([A-Z0-9])\s*[‐-―−ー－-]\s*(?=[A-Z0-9])/g,'$1-');
}
const CODE_RE=/(?<![A-Z])(WD|IS|KT|GT|FTK|FTM|ET|JK|HFK)\s?-?\s?(\d{3,4})(?:-?([A-Z]{1,2})(?![A-Z]))?/g;
function findCodes(text){
  const t=norm(text),out=[];let m;CODE_RE.lastIndex=0;
  while((m=CODE_RE.exec(t))){out.push({raw:m[0],p:m[1],n:m[2],s:m[3]||''})}
  return out;
}
/* ---------- Excel ---------- */
function rowsFromSheet(ws){return XLSX.utils.sheet_to_json(ws,{header:1,raw:false,defval:''})}
const isLevel=v=>/^\s*([1-3１-３]\s*F|階|[1-3１-３]階)\s*$/i.test(v);
function parseXlsx(buf){
  const wb=XLSX.read(buf,{type:'array'}),entries=[];let title='';
  for(const name of wb.SheetNames){
    const ws=wb.Sheets[name],A=rowsFromSheet(ws),o=ws['!ref']?XLSX.utils.decode_range(ws['!ref']).s:{r:0,c:0};
    for(let r=0;r<A.length;r++){
      const row=A[r].map(v=>String(v).trim());
      if(!(row.includes('部屋名')&&row.includes('床')&&row.includes('壁')))continue;
      title=title||String((A[r-2]||[])[0]||'').trim();
      const rooms=[],floors=[],walls=[];
      row.forEach((v,i)=>{if(v==='部屋名')rooms.push(i);if(v==='床')floors.push(i);if(v==='壁')walls.push(i)});
      const groups=floors.map(f=>({f,w:walls.find(w=>w>f)??f+13,rc:rooms.filter(x=>x<f).pop()??0}));
      for(let k=r+2;k<A.length;k++){
        const R=A[k].map(v=>String(v).trim());
        if(R.some(v=>v==='部屋名'))break;
        for(const g of groups){
          const room=R.slice(g.rc,g.f).filter(v=>v&&!isLevel(v)).join(' ');
          const cells=R.slice(g.f,g.w).filter(Boolean);
          if(!cells.length)continue;
          let j=g.f;while(j<g.w&&!R[j])j++;
          entries.push({room:room||'（部屋名なし）',spec:cells[0],maker:cells[1]||'',color:cells[2]||'',where:name+' '+(o.r+k+1)+'行',
            pos:{sheet:name,addr:XLSX.utils.encode_cell({r:o.r+k,c:o.c+j}),text:String(A[k][j])}});
        }
      }
      return {title:title||name,entries};
    }
  }
  return {title:'',entries,error:'「部屋名・床・壁」の見出しがある表（内装仕様書）が見つかりませんでした。'};
}
/* ---------- PDF ---------- */
async function parsePdf(buf){
  const doc=await pdfjsLib.getDocument({data:buf,isEvalSupported:false,useSystemFonts:true}).promise;
  let anyText=0;
  for(let p=doc.numPages;p>=1;p--){
    const page=await doc.getPage(p),tc=await page.getTextContent();
    anyText+=tc.items.filter(i=>i.str&&i.str.trim()).length;
    const it=tc.items.filter(i=>i.str&&i.str.trim()).map(i=>({s:i.str,x:i.transform[4],y:i.transform[5],w:i.width,h:Math.abs(i.transform[3])||8,cx:i.transform[4]+i.width/2}));
    const H=s=>it.filter(i=>i.s.trim()===s).sort((a,b)=>a.x-b.x);
    const rn=H('部屋名'),fl=H('床'),sp=H('仕様・品番'),mk=H('メーカー'),cl=H('色');
    if(!rn.length||!fl.length||sp.length<2)continue;
    const halves=rn.map((r,i)=>[r.x-5,rn[i+1]?rn[i+1].x-5:1e9]);
    const entries=[];const headY=Math.min(...sp.map(s=>s.y));
    const vp1=page.getViewport({scale:1}),nb=(x0,y0,x1,y1)=>{const a=vp1.convertToViewportPoint(x0,y0),b=vp1.convertToViewportPoint(x1,y1);
      return [Math.min(a[0],b[0])/vp1.width,Math.min(a[1],b[1])/vp1.height,Math.max(a[0],b[0])/vp1.width,Math.max(a[1],b[1])/vp1.height]};
    for(const [x0,x1] of halves){
      const inH=a=>a.filter(i=>i.cx>=x0&&i.cx<x1);
      const s=inH(sp),m=inH(mk),c=inH(cl),r=inH(rn)[0];
      if(s.length<2)continue;
      const spC=s[0].cx,wallC=s[1].cx,mkC=(m[0]||{cx:spC+40}).cx,clC=(c[0]||{cx:mkC+30}).cx;
      const cols={room:[x0,(r.cx+spC)/2],spec:[(r.cx+spC)/2,(spC+mkC)/2],maker:[(spC+mkC)/2,(mkC+clC)/2],color:[(mkC+clC)/2,(clC+wallC)/2]};
      const body=it.filter(i=>i.y<headY-3);
      const cells={};
      for(const k in cols){
        const key=i=>Math.min(i.cx,i.x+i.h*.8);   // 長い文字は右へはみ出すので、書き出しの位置で列を決める
        const L=body.filter(i=>key(i)>=cols[k][0]&&key(i)<cols[k][1]&&!(k==='room'&&isLevel(i.s))).sort((a,b)=>b.y-a.y||a.x-b.x);
        const out=[];let cur=null;
        for(const i of L){ if(cur&&cur.yb-i.y<i.h*1.9){cur.items.push(i);cur.yb=i.y}else{cur={items:[i],yt:i.y,yb:i.y};out.push(cur)} }
        cells[k]=out.map(o=>{const lines=[];for(const i of o.items){const l=lines.find(l=>Math.abs(l.y-i.y)<2);l?l.t.push(i):lines.push({y:i.y,t:[i]})}
          return {y:(o.yt+o.yb)/2,items:o.items,text:lines.sort((a,b)=>b.y-a.y).map(l=>l.t.sort((a,b)=>a.x-b.x).map(i=>i.s).join('')).join(' ').trim()}});
      }
      const near=(arr,y,lim)=>{let b=null,d=lim;for(const c of arr){const dd=Math.abs(c.y-y);if(dd<d){d=dd;b=c}}return b?b.text:''};
      for(const sc of cells.spec){
        const toks=sc.items.map(i=>({s:i.s,b:nb(i.x,i.y-i.h*.25,i.x+i.w,i.y+i.h*.85)}));
        const top=Math.min(...toks.map(t=>t.b[1])),bot=Math.max(...toks.map(t=>t.b[3])),cx=nb(cols.spec[0],sc.y,cols.spec[1],sc.y);
        entries.push({room:near(cells.room,sc.y,24)||'（部屋名なし）',spec:sc.text,maker:near(cells.maker,sc.y,20),color:near(cells.color,sc.y,20),where:'PDF '+p+'ページ',
          pos:{p,toks,cell:[cx[0],top,cx[2],bot]}});
      }
    }
    const tl=it.filter(i=>/邸/.test(i.s)).sort((a,b)=>b.y-a.y)[0];
    return {title:tl?tl.s.trim():'',entries};
  }
  if(!anyText)return {title:'',entries:[],needOcr:true};
  return {title:'',entries:[],error:'PDFの中に「部屋名・床・仕様・品番」の見出しがある表が見つかりませんでした。'};
}
/* ---------- 判定 ---------- */
function judge(entries,REF,DISC){
  const items=[];
  for(const e of entries){
    const codes=findCodes(e.spec+' '+(e.color||''));
    const isSangetsu=/サンゲツ/.test(e.maker)||codes.length>0;
    if(!codes.length){items.push({...e,kind:'out',note:isSangetsu?'品番の記載がありません':'他メーカー・品番なし'});continue}
    for(const c of codes){
      const key=c.p+c.n+c.s,base=c.p+c.n,shown=c.p+'-'+c.n+(c.s?'-'+c.s:'');
      let r={...e,code:shown,raw:c.raw};
      const vD=c.s?[]:Object.keys(DISC).filter(k=>k.startsWith(base)&&/^[A-Z]{1,2}$/.test(k.slice(base.length)));
      const vM=c.s?[]:Object.keys(REF.map).filter(k=>k.startsWith(base)&&/^[A-Z]{1,2}$/.test(k.slice(base.length)));
      const sx=a=>a.map(k=>k.slice(base.length)).join('/');
      if(DISC[key]) r={...r,kind:'haiban',disc:DISC[key]};
      else if(REF.map[key]) r={...r,kind:'renum',to:REF.map[key]};
      else if(vD.length&&vM.length) r={...r,kind:'unk',note:'末尾の記号が無い記載です。'+sx(vD)+'は廃番、'+sx(vM)+'は継続です。どちらか確認してください'};
      else if(vD.length) r={...r,kind:'haiban',disc:DISC[vD[0]],note:'末尾の記号（'+sx(vD)+'）が無い記載です。種類を確認してください'};
      else if(vM.length) r={...r,kind:'renum',to:vM.flatMap(k=>REF.map[k].map(t=>({...t,from:base+'-'+k.slice(base.length)}))),note:'色・種類の記号（'+sx(vM)+'）が無い記載です。どれか確認してください'};
      else if(REF.new[key]) r={...r,kind:'cur',cur:key};
      else if(REF.new[base]) r={...r,kind:'cur',cur:base};
      else r={...r,kind:'unk',note:'新旧どちらの見本帳でも見つかりません。品番の書き間違いの可能性があります'};
      items.push(r);
    }
  }
  return items;
}
window.SpecCheck={norm,findCodes,parseXlsx,parsePdf,judge};
})();
