const {chromium}=require('playwright'); const fs=require('fs');
const codes=process.argv[2]==='-'?Object.keys(JSON.parse(fs.readFileSync(process.argv[4]))):process.argv[2].split(',');
const out={}; let idx=0;
(async()=>{ const b=await chromium.launch();
 async function w(){ const p=await b.newPage(); await p.route(/\.(woff2?|ttf|mp4)$|googletagmanager|analytics/,r=>r.abort());
  while(idx<codes.length){ const c=codes[idx++];
   for(let a=0;a<3;a++){ try{
    await p.goto('https://www.sangetsu.co.jp/product/detail/'+c+'/',{waitUntil:'domcontentloaded',timeout:30000});
    await p.waitForSelector('text=掲載カタログ',{timeout:15000});
    const r=await p.evaluate((c)=>{ const t=document.body.innerText; const i=t.lastIndexOf('\n'+c+'\n'); 
      const imgs=[...document.querySelectorAll('img')].map(x=>x.src).filter(s=>s.includes('/img/chip/'+c+'_')||s.includes('/img/example/'+c+'_'));
      return {text:t.slice(i,i+700),imgs:[...new Set(imgs)]}; },c);
    out[c]=r; break; }catch(e){ out[c]={err:e.message}; } } } }
 await Promise.all([...Array(8)].map(w)); await b.close(); fs.writeFileSync(process.argv[3],JSON.stringify(out,null,1)); })();
