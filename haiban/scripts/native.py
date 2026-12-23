import pymupdf,re,json,os,io
from PIL import Image
S='/tmp/claude-0/s/709919799932/scratchpad/'
doc=pymupdf.open(S+'db/floortile23_all.pdf')
codes=[c for c,_ in json.load(open(S+'codes.json'))]
code_re=re.compile(r'▲?\s*([A-Z]{2,3}-?\d{3,4}(?:-[A-Z])?[A-Z]{0,2}(?:-N/W)?)(?:\s*NEW)?')
best={}
for pi,pg in enumerate(doc):
    infos=[i for i in pg.get_image_info(xrefs=True) if i['xref']]
    lines=[]
    for b in pg.get_text('dict')['blocks']:
        for l in b.get('lines',[]):
            t=''.join(s['text'] for s in l['spans']).strip()
            m=code_re.fullmatch(t)
            if m: lines.append((m.group(1),pymupdf.Rect(l['bbox'])))
    for code,r in lines:
        cand=[i for i in infos if -15<i['bbox'][0]-r.x0<15 and -2<=r.y0-i['bbox'][3]<14 and 20<i['bbox'][2]-i['bbox'][0]<260]
        for i in cand:
            px=i['width']*i['height']
            if code not in best or px>best[code][0]: best[code]=(px,pi,i['xref'],i['bbox'])
os.makedirs(S+'native_old',exist_ok=True); out={}
for c in codes:
    k=next((k for k in [c,c+'/W',c[:-2]+'-N/W' if c.endswith('-N') else ''] if k in best),None)
    if not k: print('miss',c); continue
    px,pi,x,bb=best[k]
    pix=pymupdf.Pixmap(doc,x)
    if pix.n-pix.alpha>=4: pix=pymupdf.Pixmap(pymupdf.csRGB,pix)
    if pix.alpha: pix=pymupdf.Pixmap(pix,0)
    im=Image.open(io.BytesIO(pix.tobytes('png'))).convert('RGB')
    im.save(S+'native_old/'+c+'.png'); out[c]=im.size
print(len(out)); import collections; print(collections.Counter(out.values()).most_common(8))
