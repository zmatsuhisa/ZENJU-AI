"""python3 build.py : ../images, ../preview.png, zip を作り直す（要 Playwright / Pillow）"""
import os,subprocess,json,zipfile,shutil
from PIL import Image,ImageFilter,ImageDraw,ImageFont
from stickers import S
from dogs import head,G
H=os.path.dirname(os.path.abspath(__file__)); O=os.path.join(H,'..'); I=os.path.join(O,'images'); TMP=os.environ.get('TMPDIR_ST','/tmp/yuru'); K=3
os.makedirs(I,exist_ok=True); os.makedirs(TMP,exist_ok=True)
assert len(S)==40,len(S)
FL='''<filter id="f" x="-5%" y="-5%" width="110%" height="110%" filterUnits="objectBoundingBox"><feTurbulence type="fractalNoise" baseFrequency=".028" numOctaves="2" seed="%d" result="a"/><feDisplacementMap in="SourceGraphic" in2="a" scale="5" xChannelSelector="R" yChannelSelector="G" result="b"/><feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="1" seed="4" result="c"/><feDisplacementMap in="b" in2="c" scale="2.2" xChannelSelector="R" yChannelSelector="G"/></filter>'''
def page(s,w,h,seed):
    m=40 if w>300 else 0
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w+2*m}" height="{h+2*m}" viewBox="{-m} {-m} {w+2*m} {h+2*m}"><defs>{FL.replace('%d',str(seed))}</defs><g filter="url(#f)"><rect x="{-m}" y="{-m}" width="{w+2*m}" height="{h+2*m}" fill="#fff" fill-opacity="0"/>{s}</g></svg>'
main=G(head('A','happy','open'),80,96,-6,.72)+G(head('S','happy','open'),164,152,6,.78)
tab=G(head('A'),30,42,0,.27)+G(head('S'),68,45,0,.32)
jobs=[(f'{i:02}',page(s,370,320,i),450,400) for i,(n,s) in enumerate(S,1)]+[('main',page(main,240,240,3),240,240),('tab',page(tab,96,74,3).replace('scale="5"','scale="1.5"').replace('scale="2.2"','scale=".7"'),96,74)]
json.dump(jobs,open(TMP+'/jobs.json','w'))
js='''const{chromium}=require('playwright');const fs=require('fs');(async()=>{const[t,f,k]=process.argv.slice(2);const J=JSON.parse(fs.readFileSync(t+'/jobs.json'));const b=await chromium.launch();const p=await b.newPage({deviceScaleFactor:+k});const u=fs.readFileSync(f).toString('base64');await p.setContent(`<style>@font-face{font-family:Yomogi;src:url(data:font/ttf;base64,${u})}body{margin:0;background:transparent}svg{display:block}</style><div id=r></div>`);await p.evaluate(()=>document.fonts.load('40px Yomogi','あ'));for(const[n,s,w,h]of J){await p.setViewportSize({width:w,height:h});await p.evaluate(s=>{document.getElementById('r').innerHTML=s},s);await p.screenshot({path:t+'/'+n+'.png',omitBackground:true})}await b.close()})()'''
open(TMP+'/r.js','w').write(js); subprocess.run(['node',TMP+'/r.js',TMP,H+'/Yomogi-Regular.ttf',str(K)],check=True)
for n,_,w,h in jobs:
    if w==450: w,h=370,320
    im=Image.open(f'{TMP}/{n}.png').convert('RGBA'); a=im.getchannel('A')
    bb=a.getbbox(); r=(1 if n=='tab' else 4)*K; m=(3 if n=='tab' else 10)*K+r   # 余白10px＋白フチ
    c=im.crop(bb); q=min((w*K-2*m)/c.width,(h*K-2*m)/c.height,1.0 if n not in('main','tab') else 9)
    c=c.resize((round(c.width*q),round(c.height*q)),Image.LANCZOS)
    im=Image.new('RGBA',(w*K,h*K)); im.paste(c,((w*K-c.width)//2,(h*K-c.height)//2))
    hal=im.getchannel('A').filter(ImageFilter.GaussianBlur(r*.6)).point(lambda v:255 if v>38 else 0).filter(ImageFilter.GaussianBlur(1.5))
    bg=Image.new('RGBA',im.size,(255,255,255,0)); bg.putalpha(hal); bg=Image.alpha_composite(bg,im)
    bg.resize((w,h),Image.LANCZOS).save(f'{I}/{n}.png',dpi=(72,72),optimize=True)
cw,ch=380,330
pv=Image.new('RGB',(cw*5,ch*8),'#cfe0d6')
for i in range(40):
    t=Image.open(f'{I}/{i+1:02}.png'); pv.paste(t,(i%5*cw+5,i//5*ch+5),t)
pv.save(O+'/preview.png',optimize=True)
with zipfile.ZipFile(O+'/line-stickers-yuru.zip','w',zipfile.ZIP_DEFLATED) as z:
    for f in sorted(os.listdir(I)): z.write(f'{I}/{f}',f)
