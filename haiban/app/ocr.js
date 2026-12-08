/* 文字情報のないPDF（Microsoft Print to PDF・スキャン）を、画像にして文字認識で読む。
   すべてブラウザの中で行い、外には送らない。
   手順：ページを画像にする → 表の罫線を見つけて消す → 文字認識 → 「仕様・品番」の見出しから床の列を決める
        → 罫線で行を分ける → 品番がありそうな行だけ、部屋名と品番のセルをもう一度ていねいに読む */
(function(){
const DPI=200,S=DPI/72;
let workerP=null;
/* 日本語の学習データは、配信の都合で文字（base64）にして同梱している。ブラウザの中でバイナリに戻して渡す */
async function langURL(){
  const j=await (await fetch('lib/ocr/jpn.traineddata.json')).json();
  const bin=Uint8Array.from(atob(j.b64),c=>c.charCodeAt(0));
  const h=crypto.subtle?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bin)),x=>x.toString(16).padStart(2,'0')).join(''):j.sha256;
  if(h!==j.sha256)throw new Error('文字認識の学習データが壊れています。ページを開き直してください');
  return URL.createObjectURL(new Blob([bin]))+'#';
}
function getWorker(log){
  if(!workerP)workerP=langURL().then(lp=>Tesseract.createWorker('jpn',1,{workerPath:'lib/ocr/worker.min.js',corePath:'lib/ocr',langPath:lp,
    workerBlobURL:false,cacheMethod:'none',gzip:true,logger:m=>{if(m.status&&log)log(m)}})).catch(e=>{workerP=null;throw e});
  return workerP;
}
/* 罫線（長い直線）を見つける。dark=1 の画素で、横または縦に L 画素以上続くもの */
function lineMasks(dark,W,H,L){
  const hm=new Uint8Array(W*H),vm=new Uint8Array(W*H);
  for(let y=0;y<H;y++){let s=-1;const o=y*W;for(let x=0;x<=W;x++){const d=x<W&&dark[o+x];if(d&&s<0)s=x;else if(!d&&s>=0){if(x-s>=L)hm.fill(1,o+s,o+x);s=-1}}}
  for(let x=0;x<W;x++){let s=-1;for(let y=0;y<=H;y++){const d=y<H&&dark[y*W+x];if(d&&s<0)s=y;else if(!d&&s>=0){if(y-s>=L)for(let k=s;k<y;k++)vm[k*W+x]=1;s=-1}}}
  return {hm,vm};
}
const cluster=(xs,gap=6)=>{const out=[];let a=null;for(const x of xs){if(a&&x-a.e<=gap)a.e=x;else{a={s:x,e:x};out.push(a)}}return out.map(c=>(c.s+c.e)/2)};
const clean=s=>String(s||'').replace(/\s+/g,'');
/* 文字認識で起きやすい読み違い（1S→IS、O→0 など）を品番の形のところだけ直す */
function ocrFix(t){
  t=String(t||'').normalize('NFKC');
  return t.replace(/(?<![A-Za-z])(I|1|l|\|)(S|5)(?=\s*[-ー‐−]?\s*[0-9OoIl]{4})/g,'IS')
          .replace(/(?<![A-Za-z])W(D|0|O)(?=\s*[-ー‐−]?\s*[0-9OoIl]{4})/g,'WD')
          .replace(/(?<![A-Za-z])(G|6)(T)(?=\s*[-ー‐−]?\s*[0-9OoIl]{4})/g,'GT')
          .replace(/((?:IS|WD|KT|GT|FTK|FTM)\s*[-ー‐−]?\s*)([0-9OoIl]{4})/g,(m,a,b)=>a+b.replace(/[Oo]/g,'0').replace(/[Il]/g,'1'));
}
async function ocrPdf(buf,progress=()=>{}){
  const doc=await pdfjsLib.getDocument({data:buf,isEvalSupported:false}).promise;
  progress('文字認識の準備をしています');
  const worker=await getWorker();
  for(let p=doc.numPages;p>=1;p--){
    progress(`文字を認識しています　${doc.numPages-p+1} / ${doc.numPages}ページ`);
    const page=await doc.getPage(p),vp=page.getViewport({scale:S});
    const W=Math.round(vp.width),H=Math.round(vp.height);
    const cv=document.createElement('canvas');cv.width=W;cv.height=H;
    const cx=cv.getContext('2d',{willReadFrequently:true});cx.fillStyle='#fff';cx.fillRect(0,0,W,H);
    await page.render({canvasContext:cx,viewport:vp}).promise;
    const id=cx.getImageData(0,0,W,H),px=id.data,dark=new Uint8Array(W*H);let nd=0;
    for(let i=0,j=0;j<W*H;i+=4,j++){if(px[i]*.3+px[i+1]*.59+px[i+2]*.11<170){dark[j]=1;nd++}}
    if(nd<W*H*0.002)continue;                      // 白紙のページ
    const {hm,vm}=lineMasks(dark,W,H,Math.round(DPI*0.4));
    for(let j=0;j<W*H;j++)if(hm[j]||vm[j]){const i=j*4;px[i]=px[i+1]=px[i+2]=255}
    cx.putImageData(id,0,0);                       // 罫線を消した画像
    await worker.setParameters({tessedit_pageseg_mode:'11',preserve_interword_spaces:'1'});
    const r=await worker.recognize(cv);
    const words=r.data.words.map(w=>({t:clean(w.text),x0:w.bbox.x0,y0:w.bbox.y0,x1:w.bbox.x1,y1:w.bbox.y1,cx:(w.bbox.x0+w.bbox.x1)/2,cy:(w.bbox.y0+w.bbox.y1)/2})).filter(w=>w.t);
    const specH=words.filter(w=>/仕様/.test(w.t));
    if(specH.length<2)continue;
    // 見出し行＝「仕様」がいちばん多く並ぶ高さ（表題の「内装仕様書」は1つだけなので外れる）
    const heads=specH.map(a=>specH.filter(b=>Math.abs(b.cy-a.cy)<25)).sort((x,y)=>y.length-x.length)[0].sort((a,b)=>a.cx-b.cx);
    if(heads.length<2)continue;
    const hy=Math.round(heads.reduce((s,w)=>s+w.cy,0)/heads.length);
    // 見出しの高さで縦の罫線の位置
    const vx=[];for(let x=0;x<W;x++){let on=0;for(let y=hy-6;y<=hy+6;y++)if(vm[y*W+x]){on=1;break}if(on)vx.push(x)}
    const VX=cluster(vx);
    const colOf=x=>VX.filter(v=>v<x).length;
    const hc=heads.map(w=>colOf(w.cx));
    const floors=hc.filter((c,i)=>hc[i+1]!=null&&hc[i+1]-c===3);   // 床：仕様の後に「メーカー」「色」が続く
    if(!floors.length)continue;
    const entries=[];
    for(const fc of floors){
      const col=k=>[VX[k-1],VX[k]];
      const C={room:col(fc-1),spec:col(fc),maker:col(fc+1),color:col(fc+2)};
      if(C.room.some(v=>v==null)||C.color.some(v=>v==null))continue;
      const xm=Math.round((C.spec[0]+C.spec[1])/2);
      const hy2=[];for(let y=hy;y<H;y++){let on=0;for(let x=xm-8;x<=xm+8;x++)if(hm[y*W+x]){on=1;break}if(on)hy2.push(y)}
      const HY=cluster(hy2);
      for(let k=0;k+1<HY.length;k++){
        const y0=HY[k],y1=HY[k+1];if(y1-y0<DPI*0.15)continue;
        const inCell=c=>words.filter(w=>w.cx>c[0]&&w.cx<c[1]&&w.cy>y0&&w.cy<y1).sort((a,b)=>a.y0-b.y0||a.x0-b.x0).map(w=>w.t).join(' ');
        const sw0=words.filter(w=>w.cx>C.spec[0]&&w.cx<C.spec[1]&&w.cy>y0&&w.cy<y1);
        const pos={p,toks:sw0.map(w=>({s:ocrFix(w.t),b:[w.x0/W,w.y0/H,w.x1/W,w.y1/H]})),cell:[C.spec[0]/W,y0/H,C.spec[1]/W,y1/H],ocr:true};
        let spec=inCell(C.spec),maker=inCell(C.maker),color=inCell(C.color),room=inCell(C.room);
        if(!spec&&!maker)continue;
        const likely=/[A-Z0-9lI|]{2}\s*[-ー‐−]?\s*[0-9OoIl]{3}/.test(spec.normalize('NFKC'))||/ゲツ|サン/.test(maker);
        let img='';
        if(likely){                                // 品番がありそうな行は、セルだけ切り出してもう一度読む
          await worker.setParameters({tessedit_pageseg_mode:'6'});
          const read=async c=>{const pad=3,w=c[1]-c[0]-pad*2,h=y1-y0-pad*2;const q=document.createElement('canvas');q.width=w+40;q.height=h+40;
            const qx=q.getContext('2d');qx.fillStyle='#fff';qx.fillRect(0,0,q.width,q.height);qx.drawImage(cv,c[0]+pad,y0+pad,w,h,20,20,w,h);
            return (await worker.recognize(q)).data.text.trim()};
          spec=await read(C.spec)||spec;room=await read(C.room)||room;maker=await read(C.maker)||maker;color=await read(C.color)||color;
          const q=document.createElement('canvas'),sx=C.room[0],sw=C.color[1]-C.room[0],sh=y1-y0,z=Math.min(1,520/sw);
          q.width=Math.round(sw*z);q.height=Math.round(sh*z);const qx=q.getContext('2d');qx.fillStyle='#fff';qx.fillRect(0,0,q.width,q.height);
          qx.drawImage(cv,sx,y0,sw,sh,0,0,q.width,q.height);img=q.toDataURL('image/jpeg',0.85);
        }
        const one=s=>s.replace(/\s*\n\s*/g,' ').trim();
        entries.push({room:one(room).replace(/\s/g,'')||'（部屋名なし）',spec:ocrFix(one(spec)),maker:one(maker).replace(/\s/g,''),color:one(color).replace(/\s/g,''),where:'PDF '+p+'ページ（文字認識）',ocr:true,img,pos});
      }
    }
    if(entries.length)return {title:'',entries,ocr:true};
  }
  return {title:'',entries:[],ocr:true,error:'文字認識でも「部屋名・床・仕様・品番」の表が見つかりませんでした。元のExcelを置いてください。'};
}
window.SpecCheck=Object.assign(window.SpecCheck||{},{ocrPdf,ocrFix});
})();
