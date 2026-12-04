const {chromium}=require('playwright'); const fs=require('fs');
const codes=JSON.parse(fs.readFileSync(process.argv[2])).map(r=>r[0]); const out={};
(async()=>{
 const b=await chromium.launch(); let idx=0;
 async function worker(){ const p=await b.newPage();
  while(idx<codes.length){ const code=codes[idx++]; 
   for(let a=0;a<3;a++){ try{
    await p.goto('https://sangetsu.my.salesforce-sites.com/sscp',{waitUntil:'networkidle'});
    await p.fill('input[id$="ShohinCode"]',code.replace(/-/g,''));
    await p.click('#searchBtn');
    await p.waitForFunction(()=>document.body.innerText.includes('■検索結果')||document.body.innerText.includes('該当'),null,{timeout:15000}).catch(()=>{});
    const t=await p.evaluate(()=>document.body.innerText);
    const s=t.indexOf('検索結果'); const e=t.indexOf('解決できなかった');
    out[code]=t.slice(s,e).replace(/\n{2,}/g,'\n'); break; }catch(err){ out[code]='ERR '+err.message; } }
  } }
 await Promise.all([...Array(6)].map(worker)); await b.close();
 fs.writeFileSync(process.argv[3],JSON.stringify(out,null,1));
})();
