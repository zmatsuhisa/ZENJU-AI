const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();for(const [w,n] of [[1280,'d'],[390,'m']]){const p=await b.newPage({viewport:{width:w,height:900}});await p.goto('file://'+process.argv[2]);await p.waitForTimeout(1500);await p.screenshot({path:`/tmp/claude-0/s/526749455719/scratchpad/${n}.png`,fullPage:true});}
await b.close();})();
