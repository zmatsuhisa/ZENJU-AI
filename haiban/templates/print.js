const {chromium}=require('playwright');const fs=require('fs');const path=require('path');
(async()=>{const b=await chromium.launch();const p=await b.newPage();
for(const f of fs.readdirSync(__dirname).filter(f=>f.endsWith('.html')).sort()){
 await p.goto('file://'+path.join(__dirname,f));await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(800);
 await p.pdf({path:path.join(__dirname,f.replace('.html','.pdf')),preferCSSPageSize:true,printBackground:true});console.log('pdf',f);}
await b.close();})();
