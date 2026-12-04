import pymupdf,re,json,sys,os
pdf,tag=sys.argv[1],sys.argv[2]
out=f'/tmp/claude-0/s/709919799932/scratchpad/chips2/{tag}'; os.makedirs(out,exist_ok=True)
doc=pymupdf.open(pdf); recs={}
code_re=re.compile(r'([A-Z]{2,3}-?\d{3,4}(?:-[A-Z])?[A-Z]{0,2}(?:-N/W)?)')
for pi,pg in enumerate(doc):
    lines=[]
    for b in pg.get_text('dict')['blocks']:
        for l in b.get('lines',[]):
            t=''.join(s['text'] for s in l['spans']).strip(); sz=max(s['size'] for s in l['spans'])
            if t: lines.append((t,pymupdf.Rect(l['bbox']),sz))
    heads=[(t,r) for t,r,sz in lines if sz>=11 and not code_re.search(t) and len(t)<30 and not re.search(r'[0-9０-９円]',t)]
    sizes=[(t,r) for t,r,sz in lines if 'サイズ' in t]
    imgs=[pymupdf.Rect(i['bbox']) for i in pg.get_image_info()]
    imgs=[im for im in imgs if 25<im.width<260 and 15<im.height<260]
    for t,r,sz in lines:
        m=re.fullmatch(r'▲?\s*'+code_re.pattern+r'(?:\s*NEW)?',t)
        if not m: continue
        code=m.group(1)
        cand=[im for im in imgs if -15<im.x0-r.x0<15 and -2<=r.y0-im.y1<14]
        if not cand: continue
        chip=max(cand,key=lambda im:im.width*im.height)
        hd=[h for h in heads if h[1].y1<=chip.y0+2]
        head=min(hd,key=lambda h:(chip.y0-h[1].y1)+abs(chip.x0-h[1].x0)*0.3)[0] if hd else ''
        sl=[s for s in sizes if s[1].y1<=chip.y0+2]
        szt=min(sl,key=lambda h:(chip.y0-h[1].y1)+abs(chip.x0-h[1].x0)*0.3)[0] if sl else ''
        area=chip.width*chip.height
        if code in recs and recs[code]['area']>=area: continue
        fn=f'{out}/{code.replace("/","_")}.jpg'
        pg.get_pixmap(clip=chip+(1,1,-1,-1),dpi=min(150,int(110*90/max(chip.width,1))+30)).save(fn)
        sm=pg.get_pixmap(clip=chip+(2,2,-2,-2),dpi=15); s=sm.samples; n=sm.n
        px=[tuple(s[i:i+3]) for i in range(0,len(s),n)]
        avg=[round(sum(p[k] for p in px)/len(px)) for k in range(3)]
        recs[code]=dict(code=code,page=pi+1,series=head,sizeline=szt,rgb=avg,img=fn,area=round(area))
json.dump(recs,open(f'/tmp/claude-0/s/709919799932/scratchpad/{tag}2.json','w'),ensure_ascii=False,indent=0)
print(tag,len(recs))
