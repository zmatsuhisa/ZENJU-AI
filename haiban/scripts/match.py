import json,re,os,math
from PIL import Image, ImageStat
S='/tmp/claude-0/s/709919799932/scratchpad/'
new=json.load(open(S+'newdb.json')); o2=json.load(open(S+'old2.json')); oi={r['code']:r for r in json.load(open(S+'old.json'))}
codes=json.load(open(S+'codes.json'))
def alias(c,d):
    for k in [c,c+'/W',c[:-2]+'-N/W' if c.endswith('-N') else '']:
        if k in d: return k
def lab(rgb):
    def f(c):
        c/=255; return ((c+0.055)/1.055)**2.4 if c>0.04045 else c/12.92
    r,g,b=map(f,rgb); X=(r*.4124+g*.3576+b*.1805)/.95047; Y=r*.2126+g*.7152+b*.0722; Z=(r*.0193+g*.1192+b*.9505)/1.08883
    F=lambda t:t**(1/3) if t>0.008856 else 7.787*t+16/116
    return (116*F(Y)-16,500*(F(X)-F(Y)),200*(F(Y)-F(Z)))
def feat(fn,mask=False):
    im=Image.open(fn).convert('RGB'); w,h=im.size; im=im.crop((int(w*.08),int(h*.08),int(w*.92),int(h*.92))).resize((48,48))
    px=list(im.get_flattened_data()) if hasattr(im,'get_flattened_data') else list(im.getdata())
    if mask:
        q=[p for p in px if not (max(p)-min(p)<14 and sum(p)/3>150)]
        if len(q)>40: px=q
    mean=[sum(p[k] for p in px)/len(px) for k in range(3)]
    Ls=[0.299*p[0]+0.587*p[1]+0.114*p[2] for p in px]; mu=sum(Ls)/len(Ls)
    return dict(lab=lab(mean),std=math.sqrt(sum((x-mu)**2 for x in Ls)/len(Ls)))
KW=['オーク','ウォルナット','チェリー','メイプル','パイン','チーク','アッシュ','エルム','ヘリンボーン','パーケット','ヘリンボン','ビンテージ','アンティーク','ペイント','ラスティック','マーブル','大理石','モルタル','コンクリート','テラゾ','トラバーチン','スレート','ストーン','ライムストーン','サンドストーン','セメント','タイル','レザー','ファブリック','ウーブン','たたみ','畳','メタル','ランダム','ブリック','ウッド','モンキーポッド','ビーチ','バーチ','ウェンジ','ローズ','ブラック','ホワイト','グレー','ラスティ','チェッカー','モザイク','テキスタイル','グラニット','御影','砂岩','石','木']
def kws(s):
    s=s.replace('トラバーチン','TRV'); r={k for k in KW if k in s}
    if 'TRV' in s: r.add('トラバーチン')
    return r
def num(s): return [float(x) for x in re.findall(r'\d+(?:\.\d+)?',s)[:2]]
def norm(n): return re.sub(r'[\sＷW　F（）()]|スクエア|プランク','',n)
def group(code,cat=''):
    p=re.match(r'[A-Z]+',code).group()
    return p
NEW=[]
for c,v in new.items():
    fn=S+'chips_new/'+c+'.jpg'
    if not os.path.exists(fn) or os.path.getsize(fn)<500: continue
    v=dict(v); v.update(feat(fn,c.startswith(('FTK','FTM')))); v['img']=fn; v['sz']=num(v['size']); NEW.append(v)
res=[]
for c,note in codes:
    k=alias(c,o2); r=o2.get(k,{}); ix=oi.get(alias(c,oi) or '',{})
    name=r.get('series') or re.sub(r'（P\.\d+）','',ix.get('name',''))
    if c.startswith(('FTK','FTM')): name={'FTK':'框材','FTM':'見切材'}[c[:3]]
    sz=num(re.sub(r'.*?サイズ','',r.get('sizeline',''))) if not c.startswith(('FTK','FTM')) else ([242,1950] if c.startswith('FTK') else [20,2100])
    oimg=ix.get('img') if ix.get('img') and os.path.exists(ix.get('img','')) else r.get('img','')
    fe=feat(oimg,c.startswith(('FTK','FTM'))) if oimg else None
    p=group(c); cands=[]
    for n in NEW:
        np_=group(n['code'])
        if p in('FTK','FTM'):
            if np_!=p: continue
        elif np_ in('FTK','FTM','MB','GTU','KG','RW','TC','TD','TU'): continue
        s=0; why=[]
        if fe:
            L1,a1,b1=fe['lab']; L2,a2,b2=n['lab']; de0=math.sqrt((L1-L2)**2+(a1-a2)**2+(b1-b2)**2)
        else: de0=10
        nb=45 if de0<15 else (28 if de0<25 else 10)
        if norm(name) and norm(name)==norm(n['name']): s+=nb; why.append('同柄名')
        elif norm(name) and (norm(name) in norm(n['name']) or norm(n['name']) in norm(name)) and len(norm(name))>2: s+=min(25,nb); why.append('柄名類似')
        kw=kws(name)&kws(n['name']+n['desc'])
        if kw: s+=min(10,6*len(kw)); why.append('/'.join(sorted(kw)))
        fam={'WD':'wood','ET':'wood','JK':'mix','IS':'stone','KT':'kt','GT':'gt'}
        if p==np_: s+=12
        elif p=='KT' and np_ in('WD','IS'): s+=4
        elif p in('WD',) and np_=='JK': s+=4
        elif p=='IS' and np_ in('JK','GT'): s+=4
        elif p=='GT' and np_ in('IS',): s+=6
        else: s-=10
        if sz and n['sz'] and len(sz)>=2 and len(n['sz'])>=2:
            a=sorted(sz[:2]); b=sorted(n['sz'][:2]); d=abs(math.log(a[0]/b[0]))+abs(math.log(a[1]/b[1]))
            s+=max(0,12-25*d)
            if d<0.03: why.append('同サイズ')
        if fe:
            L1,a1,b1=fe['lab']; L2,a2,b2=n['lab']; de=math.sqrt((L1-L2)**2+(a1-a2)**2+(b1-b2)**2)
            s+=max(0,40-1.5*de)-0.3*abs(fe['std']-n['std'])
            if de<8: why.append('色味近い')
        else: de=None
        cands.append((round(s,1),n['code'],why,round(de,1) if de is not None else None))
    cands.sort(reverse=True)
    res.append(dict(code=c,note=note,name=name,size=r.get('sizeline','').replace('■サイズ','').strip()[:40],img=oimg,
        cands=[dict(code=cc,score=sc,de=de,why=w,name=new[cc]['name'],cat=new[cc]['cat'],size=new[cc]['size'],price=new[cc]['price'],chip=new[cc]['chip'],desc=new[cc]['desc']) for sc,cc,w,de in cands[:3]]))
json.dump(res,open(S+'match.json','w'),ensure_ascii=False,indent=0)
for x in res[::12]: print(x['code'],x['note'],x['name'],'→',[(c['code'],c['name'],c['score'],c['why']) for c in x['cands']])
