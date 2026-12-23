import pymupdf,re,json,sys,os
pdf,pages,tag=sys.argv[1],[int(x) for x in sys.argv[2].split(',')],sys.argv[3]
out=f'/tmp/claude-0/s/709919799932/scratchpad/chips/{tag}'; os.makedirs(out,exist_ok=True)
doc=pymupdf.open(pdf); recs=[]
code_re=re.compile(r'^([A-Z]{2,3}-?\d{3,4}(?:-[A-Z])?(?:[A-Z]{1,2})?(?:-N/W|/[A-Z])?)(?:\s+NEW)?$')
for pn in pages:
    pg=doc[pn-1]; lines=[]
    for b in pg.get_text('dict')['blocks']:
        for l in b.get('lines',[]):
            t=''.join(s['text'] for s in l['spans']).strip()
            if t: lines.append((t,pymupdf.Rect(l['bbox'])))
    imgs=[pymupdf.Rect(i['bbox']) for i in pg.get_image_info() if 15<pymupdf.Rect(i['bbox']).width<200 and pymupdf.Rect(i['bbox']).height>15]
    codes=[(t,r) for t,r in lines if code_re.match(t.replace(' NEW','').strip()) and r.width<120]
    for t,r in codes:
        code=code_re.match(t.strip()).group(1)
        # chip: image whose bottom just above code top, overlapping x
        cand=[im for im in imgs if abs(im.x0-r.x0)<12 and 0<=r.y0-im.y1<12]
        chip=min(cand,key=lambda im:r.y0-im.y1) if cand else None
        if chip is None:  # fallback geometric
            chip=pymupdf.Rect(r.x0,r.y0-45,r.x0+70,r.y0-2)
        # size line just below code
        size=next((tt for tt,rr in lines if -3<=rr.y0-r.y1<8 and abs(rr.x0-r.x0)<5),'')
        name=next((tt for tt,rr in sorted(lines,key=lambda x:-x[1].y0) if 0<chip.y0-rr.y1<10 and abs(rr.x0-chip.x0)<8),'')
        clip=chip+(1,1,-1,-1)
        fn=f'{out}/{code.replace("/","_")}.jpg'
        pix=pg.get_pixmap(clip=clip,dpi=110); pix.save(fn)
        sm=pg.get_pixmap(clip=clip,dpi=20); s=sm.samples; n=sm.n
        px=[tuple(s[i:i+3]) for i in range(0,len(s),n)]
        avg=[sum(p[k] for p in px)/len(px) for k in range(3)]
        recs.append(dict(code=code,new='NEW' in t,size=size,name=name,page=pn,x=round(r.x0),y=round(r.y0),rgb=[round(a) for a in avg],img=fn,chipw=round(chip.width),chiph=round(chip.height)))
json.dump(recs,open(f'/tmp/claude-0/s/709919799932/scratchpad/{tag}.json','w'),ensure_ascii=False,indent=0)
print(tag,len(recs),len({r["code"] for r in recs}))
