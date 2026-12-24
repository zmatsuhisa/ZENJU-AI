"""エール＆サニー（ゆるい線画版）の部品。頭の中心が原点。"""
import math, random
L='#4b4a50'; BK='#5d5c66'; WH='#fffefb'; CR='#fdf0d0'; PK='#f7b9b4'; RED='#ee8f8a'; BL='#b4d3e6'; YE='#f9dc84'; GR='#bfdcae'; BR='#d9b48f'; GY='#c9cbd1'; PU='#c9c0e6'; OR='#f6bd8b'
W=4.6
_id=[0]
def P(d,fill='none',w=W,c=L,x=''): return f'<path d="{d}" fill="{fill}" stroke="{c}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round" {x}/>'
def E(x,y,rx,ry=None,fill=WH,w=W,c=L,x_=''):
    return f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry or rx}" fill="{fill}" stroke="{c}" stroke-width="{w}" {x_}/>'
def R(x,y,w,h,r=6,fill=WH,sw=W): return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" stroke="{L}" stroke-width="{sw}"/>'
def G(s,x=0,y=0,rot=0,sc=1,flip=False): return f'<g transform="translate({x} {y}) rotate({rot}) scale({-sc if flip else sc} {sc})">{s}</g>'

def eyes(kind,k):
    A = k=='A'; ink = WH if A else L; o=''
    for sx in (-1,1):
        x=sx*21; y=-3
        if kind in('dot','up','side','sideL','wide','half','tear'):
            dx={'side':3,'sideL':-3}.get(kind,0); dy={'up':-3}.get(kind,0)
            big=kind=='wide'
            if A or big: o+=E(x,y,10.5 if big else 8.6,fill=WH,w=0 if A else 3)+E(x+dx,y+dy,3.4 if big else 4.6,fill=L,w=0)
            else: o+=E(x+dx,y+dy,4.6,5.2,fill=L,w=0)
            if kind=='half': o+=(f'<rect x="{x-10}" y="{y-11}" width="20" height="10.5" fill="{BK if A else CR}"/>'+P(f'M{x-9} {y-1}H{x+9}',c=ink,w=3.6))
            if kind=='tear': o+=P(f'M{x-3} {y+10}q-7 11 1 14q9 -2 2 -14z',BL,2.6)
        elif kind=='happy': o+=P(f'M{x-8} {y+4}Q{x} {y-9} {x+8} {y+4}',c=ink,w=4)
        elif kind=='closed': o+=P(f'M{x-8} {y-1}Q{x} {y+8} {x+8} {y-1}',c=ink,w=4)
        elif kind=='tight': o+=P(f'M{x-sx*-6} {y-6}L{x-sx*6} {y}L{x+sx*6} {y+6}',c=ink,w=4)
        elif kind=='uru':
            o+=E(x,y,11,12.5,fill=L,w=2.5,c=ink if A else L)+E(x-3,y-5,4,fill='#fff',w=0)+E(x+4,y+5,2.4,fill='#fff',w=0)
        elif kind=='heart': o+=P(f'M{x} {y+9}C{x-16} {y-3} {x-8} {y-13} {x} {y-5}C{x+8} {y-13} {x+16} {y-3} {x} {y+9}z',RED,2.4)
        elif kind=='mad':
            if A:o+=E(x,y+2,8.6,fill=WH,w=0)
            o+=E(x,y+2,4.6,fill=L,w=0)+P(f'M{x+sx*10} {y-13}L{x-sx*8} {y-6}',c=ink,w=4)
        elif kind=='sad':
            if A:o+=E(x,y+2,8.6,fill=WH,w=0)
            o+=E(x,y+2,4.6,fill=L,w=0)+P(f'M{x+sx*9} {y-9}L{x-sx*6} {y-15}',c=ink,w=3.6)
        elif kind=='blank': o+=E(x,y,9.5,fill='#fff',w=3.2,c=L)
    return o
def mouth(m):
    if m=='no': return ''
    n=E(0,8,7.4,5.4,fill=L,w=0)+E(-2,6.4,2,1.2,fill='#a5a4ae',w=0)
    return n+{'smile':P('M-9 17Q-4 23 0 16Q4 23 9 17',w=3.4),
     'open':P('M-9 18Q0 21 9 18Q8 34 0 34Q-8 34 -9 18z',RED,3.4),
     'flat':P('M-7 21H7',w=3.4),'frown':P('M-8 24Q0 15 8 24',w=3.4),
     'wavy':P('M-12 22q4 -6 8 0t8 0t8 0',w=3.4),'o':E(0,23,4.6,5.6,fill=RED,w=3.2),
     'pout':P('M-5 22Q0 17 5 22',w=3.4),
     'tongue':P('M-4 19v9q4 6 9 0v-9z',RED,3)+P('M-10 17Q-4 23 0 17Q4 23 10 17',w=3.4),
     'yawn':E(0,26,9,10,fill=RED,w=3.4),'none':''}[m]
def head(k,eye='dot',m='smile',blush=True,ear=0,pale=False):
    """ear: 耳の傾き（＋で垂れる）"""
    _id[0]+=1; cid=f'c{_id[0]}'; o=''
    if k=='A':
        e=('M-14 -34C-20 -62 -38 -88 -60 -93L-62 -87L-72 -93L-73 -85L-85 -87L-84 -78L-96 -76L-92 -67L-104 -61L-98 -53L-109 -44L-100 -38'
           'L-110 -26L-100 -22L-107 -8L-95 -8L-98 6L-85 2L-84 15L-72 6L-66 16L-58 4C-52 4 -48 4 -44 2z')
        inn=P('M-36 -38C-46 -58 -56 -68 -68 -70M-44 -30C-56 -44 -68 -50 -82 -48M-48 -20C-60 -26 -70 -28 -80 -24',c='#8f8e9a',w=3.2)
        for f in(False,True): o+=G(f'<g transform="rotate({-ear} -30 -10)">{P(e,BK)+inn}</g>',flip=f)
        h='M0 -46C30 -47 50 -32 54 -8C56 4 60 10 64 16L54 18L56 28L44 27C34 40 18 43 0 43C-18 43 -34 40 -44 27L-56 28L-54 18L-64 16C-60 10 -56 4 -54 -8C-50 -32 -30 -47 0 -46z'
        o+=f'<clipPath id="{cid}"><path d="{h}"/></clipPath>'+P(h,WH)
        patch='M-7 -50C-8 -30 -6 -14 -10 0C-14 14 -30 20 -44 14L-72 20V-60z'
        o+=f'<g clip-path="url(#{cid})">'+''.join(G(f'<path d="{patch}" fill="{BK}"/>',flip=f) for f in(0,1))+'</g>'+P(h)
    else:
        for f in(0,1): o+=G(f'<g transform="rotate({-ear*.8} -34 -28)">'+P('M-54 -8C-64 -30 -68 -50 -64 -66Q-61 -74 -53 -70C-38 -64 -24 -54 -14 -40z',CR)+P('M-51 -28C-56 -40 -58 -50 -56 -58C-46 -54 -37 -48 -31 -41z',PK,w=0)+'</g>',flip=f)
        h='M0 -47Q5 -55 8 -47C32 -46 50 -30 54 -8C56 2 62 8 68 12L58 17L62 27L50 27L48 36L36 34C26 42 14 44 0 44C-14 44 -26 42 -36 34L-48 36L-50 27L-62 27L-58 17L-68 12C-62 8 -56 2 -54 -8C-50 -30 -32 -46 -8 -47Q-5 -55 0 -47z'
        o+=P(h,CR)
        if m!='no': o+=E(0,18,23,17,fill=WH,w=0)
    if blush:
        for sx in(-1,1): o+=E(sx*36,15,7.5,4.8,fill=PK,w=0)
    if pale: o+=''.join(P(f'M{x} -40v{l}',c='#8fa3c4',w=3) for x,l in((14,14),(22,20),(30,17),(38,20)))
    return o+eyes(eye,k)+mouth(m)
def limb(x0,y0,x1,y1,k,cx=None,cy=None,w=19):
    c=WH if k=='A' else CR
    if cx is None: cx,cy=(x0+x1)/2,(y0+y1)/2
    d=f'M{x0} {y0}Q{cx} {cy} {x1} {y1}'
    return P(d,c=L,w=w+W*1.9)+P(d,c=c,w=w)
def tail(k,side=1):
    if k=='A': t=P('M24 92C44 98 58 88 60 72L70 74L68 64L78 60L70 53L74 42L62 44C52 36 44 44 46 54C46 68 40 76 24 74z',BK)+P('M59 70L70 74L68 64L78 60L70 53L74 42L62 44C54 38 47 41 46 50Q54 58 59 70z',WH)
    else: t=P('M22 94C40 104 58 98 64 88L74 88L72 78L82 72L73 65L78 54L66 54L64 43L54 49C42 46 36 56 40 66C42 74 34 78 24 76z',CR)+P('M54 82C64 76 62 62 52 64',w=3.4,c='#c9b48c')
    return G(t,flip=side<0)
UP=[(-66,-8),(66,-8)]; DOWN=[(-42,78),(42,78)]; HIP=[(-30,78),(30,78)]
def dog(k,eye='dot',m='smile',L_=(-42,78),R_=(42,78),front=False,legs='stand',belly=0,tl=1,hr=0,hy=0,item='',over='',ear=0,blush=True,pale=False,body='',legd=(0,0)):
    """L_/R_: 手先の座標。front: 手を顔の前に描く。item: 体と手の間、over: 一番手前"""
    c=WH if k=='A' else CR; o=tail(k,tl) if tl else ''
    b=belly
    if legs=='stand':
        o+=limb(-17,96,-19+legd[0],121,k,w=22)+limb(17,96,19+legd[1],121,k,w=22)
    elif legs=='run': o+=limb(-16,92,-46,112,k,w=21)+limb(16,92,46,106,k,w=21)
    B=f'M-26 26C-36 48 {-42-b} 72 {-38-b} 92C{-34-b} 110 {34+b} 110 {38+b} 92C{42+b} 72 36 48 26 26z'
    o+=P(B,c)
    if legs=='stand': o+=''.join(f'<path d="M{x-10} 98h20v8h-20z" fill="{c}"/>' for x in(-17,17))
    if legs=='run': o+=f'<path d="M-24 88h48v12h-48z" fill="{c}"/>'
    if k=='S' and not body: o+=P('M-14 58L-7 66L0 59L7 66L14 58',w=3,c='#c9b48c')
    if legs=='sit':
        for sx in(-1,1): o+=E(sx*(27+b*.6),102,16,13,fill=c)+E(sx*(27+b*.6),103,5.5,4.5,fill=PK,w=0)
    o+=body+item
    a=''
    for sx,h in((-1,L_),(1,R_)):
        if h is None: continue
        x0,y0=sx*25,50
        far=abs(h[0])>40
        a+=limb(x0,y0,h[0],h[1],k,*( (sx*46,max(48,(y0+h[1])/2+8)) if far and h[1]<40 else (sx*42,66)))
        if h[1]<60 or 1: a+=f'<circle cx="{x0-sx*7}" cy="{y0-2}" r="11.5" fill="{c}"/>'
    hd=f'<g transform="translate(0 {hy}) rotate({hr})">{head(k,eye,m,blush,ear,pale)}</g>'
    return o+(hd+a if front else a+hd)+over
def flop(k,eye='closed',m='smile',ear=0,blush=True,side=1,paws=True,pale=False):
    """うつ伏せ。頭が手前、おしりが横後ろ"""
    c=WH if k=='A' else CR
    t=G(P('M92 -6C100 -26 122 -26 122 -8C122 8 108 12 98 14z',BK if k=='A' else CR))
    o=t+P('M20 -20C60 -34 104 -20 110 14C112 34 104 42 90 42H10z',c)+E(92,39,19,9.5,fill=c)
    if paws: o+=''
    s=G(o,flip=side<0)+head(k,eye,m,blush,ear,pale)
    if paws: s+=E(-34,41,17,10,fill=c)+E(34,41,17,10,fill=c)
    return s
# ---- 小物 ----
def heart(x,y,s=1,f=RED,rot=0): return G(P('M0 26C-40 2 -26 -28 0 -10C26 -28 40 2 0 26z',f,W/s if s>.5 else 7),x,y,rot,s)
def spark(x,y,s=1): return G(P('M0 -13Q2 -2 11 0Q2 2 0 13Q-2 2 -11 0Q-2 -2 0 -13z',YE,3),x,y,0,s)
def lines(*a,c=RED,w=4): return ''.join(P(f'M{x1} {y1}L{x2} {y2}',c=c,w=w) for x1,y1,x2,y2 in a)
def note(x,y,s=1,rot=0): return G(E(-6,14,7,5.5,fill=L,w=0)+P('M0 14V-14Q10 -10 13 0',w=4),x,y,rot,s)
def drop(x,y,s=1,rot=0): return G(P('M0 -12Q-10 4 0 9Q10 4 0 -12z',BL,3),x,y,rot,s)
def puff(x,y,s=1): return G(P('M-20 10C-34 8 -32 -10 -18 -9C-14 -24 8 -22 10 -10C26 -12 28 10 14 10z','#fff',W/s,c='#9a9aa2'),x,y,0,s)
def T(s,x,y,size=34,vert=False,step=None,rot=0,c=L,seed=None,sw=None):
    """1文字ずつ少し揺らした手書き風の文字。(x,y)=横:中央 / 縦:先頭"""
    r=random.Random(seed or s); o=''
    wd=[size*(.62 if ch in '！!？?…、っょゅゃぁ' else .3 if ch==' ' else .5 if ch in '0123456789' else .94) for ch in s]
    if step: wd=[w*step for w in wd]
    p=-sum(wd)/2 if not vert else 0
    for ch,w in zip(s,wd):
        a=r.uniform(-4,4); d=r.uniform(-1.8,1.8)
        if vert:
            h=size*(.98 if ch not in 'っょゅゃぁ、' else .78); px,py=d,p+h/2; p+=h
            if ch in 'ー〜…': a+=90
            if ch in 'っょゅゃぁ、': px+=size*.12
        else: px,py=p+w/2,d; p+=w
        o+=f'<text transform="translate({px:.1f} {py:.1f}) rotate({a:.1f})" font-family="Yomogi" font-size="{size}" text-anchor="middle" dominant-baseline="central" fill="{c}" stroke="{c}" stroke-width="{sw or size*.055:.2f}" stroke-linejoin="round">{ch}</text>'
    return G(o,x,y,rot)
