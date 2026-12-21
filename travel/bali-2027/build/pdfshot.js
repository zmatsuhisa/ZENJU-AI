const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:794,height:1123}});await p.goto('file://'+process.argv[2],{waitUntil:'networkidle'});await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(800);
await p.pdf({path:process.argv[3],preferCSSPageSize:true,printBackground:true});
const n=await p.$$eval('.page',e=>e.length);const els=await p.$$('.page');for(let i=0;i<n;i++)await els[i].screenshot({path:`/tmp/claude-0/s/526749455719/scratchpad/pa${i}.png`});console.log('pages',n);await b.close();})();
