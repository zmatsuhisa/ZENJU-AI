"""更新版仕様書PDFの雛形5パターン（ダミーデータ）を HTML で作る。PDF化は print.js"""
import json, os
G = '/tmp/claude-0/s/709919799932/scratchpad/gapp/'
OUT = os.path.dirname(os.path.abspath(__file__))
M = json.load(open(G + 'manifest.json'))
R = json.load(open(G + 'ref.json'))
D = {x['code']: x for x in json.load(open(G + 'data.json'))}
packs = {}
def img(k):
    i = M.get(k)
    if i is None: return ''
    if i not in packs: packs[i] = json.load(open(G + f'img{i}.json'))
    return 'data:image/jpeg;base64,' + packs[i][k]

TITLE = 'サンプル 様邸新築工事'
DATE = '2026年12月5日'
# ダミーの床欄（部屋, 仕様, メーカー, 色, 判定, 旧品番, 新品番）
ROWS1 = [
 ('玄関', 'ベスパ 295×595', 'LIXIL', 'グレー', None, '', ''),
 ('ホール', 'コンカーボ CBWD-GSA', '永大', 'グレイッシュ', None, '', ''),
 ('LDK', 'コンカーボ CBWD-GSA', '永大', 'グレイッシュ', None, '', ''),
 ('K', 'ワイドモルタル', 'サンゲツ', 'グレー系', 'renum', 'IS-2071-B', 'IS3069H'),
 ('PT', 'ワイドモルタル', 'サンゲツ', 'グレー系', 'renum', 'IS-2071-B', 'IS3069H'),
 ('洗面所', 'ソルトマーブル', 'サンゲツ', 'グレー', 'renum', 'IS-2113', 'IS3131H'),
 ('脱衣ランドリー', 'ソルトマーブル', 'サンゲツ', 'グレー', 'renum', 'IS-2113', 'IS3131H'),
 ('トイレ①', 'ワイドモルタル', 'サンゲツ', '濃いグレー', 'renum', 'IS-2074-B', 'IS3072H'),
]
ROWS2 = [
 ('主寝室', 'タフトップA TPAD-WAST', '永大', 'ホワイトアッシュ', None, '', ''),
 ('子供室', 'タフトップA TPAD-WAST', '永大', 'ホワイトアッシュ', None, '', ''),
 ('トイレ②', 'ブリードヘキサ', 'サンゲツ', 'グレー系', 'haiban', 'IS-2008', 'IS3026P'),
 ('廊下', 'タフトップA TPAD-WAST', '永大', 'ホワイトアッシュ', None, '', ''),
]
ROWS = ROWS1 + ROWS2
CH = [r for r in ROWS if r[4]]
DIS = D['IS-2008']
KIND = {'renum': '品番変更', 'haiban': '廃番→代替'}
nm = lambda c: (R['new'].get(c) or {}).get('n', '')
pr = lambda c: (R['new'].get(c) or {}).get('p', '').replace(' ， ', ' / ')

HEAD = '''<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><title>{t}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Zen+Kaku+Gothic+New:wght@400;500;700;900&family=Poppins:wght@500;600;700&display=swap">
<style>
@page{{size:{size};margin:10mm}}
*{{box-sizing:border-box}}body{{margin:0;font:9.5pt/1.5 "Zen Kaku Gothic New",sans-serif;color:#272727;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
.num,.en{{font-family:Poppins,"Zen Kaku Gothic New",sans-serif;letter-spacing:.02em}}
table{{border-collapse:collapse;width:100%}}
.chip{{display:inline-block;font-size:7.5pt;font-weight:700;color:#fff;border-radius:99px;padding:1px 8px;white-space:nowrap}}
.c-renum{{background:linear-gradient(135deg,#f7890a,#f9c13c)}}.c-haiban{{background:linear-gradient(135deg,#c8372d,#ea6a4f)}}.c-ok{{background:linear-gradient(135deg,#08cc00,#a5cc00)}}.c-gray{{background:#dcdcdc;color:#5f5f5f}}
.old{{text-decoration:line-through;color:#c8372d;font-size:.85em}}.new{{font-weight:700}}
.logo{{display:inline-flex;white-space:nowrap;align-items:center;gap:6px;font-size:8pt;letter-spacing:.2em;color:#9a9a9a}}
.logo svg{{width:16px;height:16px}}
.page{{page-break-after:always}}.page:last-child{{page-break-after:auto}}
{css}
</style></head><body>'''
LOGO = '<span class="logo"><svg viewBox="0 0 192 192"><g fill="#F6AB00"><rect width="192" height="44" rx="6"/><rect width="44" height="192" rx="6"/><rect x="70" y="74" width="122" height="44" rx="6"/><rect x="70" y="118" width="46" height="30"/><rect x="70" y="148" width="122" height="44" rx="6"/></g></svg>GRANHOUSE</span>'
PAPER={'A3 landscape':('420mm','297mm'),'A4 landscape':('297mm','210mm'),'A4 portrait':('210mm','297mm')}
def page(fn, title, size, css, body):
    w,h=PAPER[size]
    scr='@media screen{html{background:#e4e4e4}body{width:%s;margin:0 auto;padding:12px 0}.sheet{background:#fff;min-height:%s;padding:10mm;margin:0 0 12px;box-shadow:0 3px 10px rgba(0,0,0,.12)}}@media print{.sheet{padding:0}}'%(w,h)
    if 'class="page"' in body:
        body=body.replace('<section class="page">','<section class="page sheet">')
    else:
        body='<div class="sheet">'+body+'</div>'
    open(os.path.join(OUT, fn), 'w').write(HEAD.format(t=title, size=size, css=css+scr) + body + '</body></html>')

def floorcell(r, mark=True):
    if not r[4]: return f'{r[1]}'
    if not mark: return f'<span class="new num">{r[6]}</span><br>{r[1] if r[4]=="renum" else nm(r[6])}'
    return f'<span class="old num">{r[5]}</span><br><span class="new num">{r[6]}</span><br>{r[1] if r[4]=="renum" else nm(r[6])}'

# ---------- 1. 原本レイアウト＋変更セル強調（A3横） ----------
def t1():
    css = '''h1{font-size:15pt;text-align:center;margin:0;letter-spacing:.08em}
.top{display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:4mm}
.meta{text-align:right;font-size:8.5pt}.stamp{display:inline-block;border:1.5px solid #c8372d;color:#c8372d;font-weight:900;padding:1px 8px;border-radius:4px;margin-left:8px}
.halves{display:grid;grid-template-columns:1fr 1fr;gap:6mm}
.spec th,.spec td{border:1px solid #555;padding:3px 4px;text-align:center;vertical-align:middle;height:15mm}
.spec th{background:#f2f2f2;height:auto;font-weight:700}.spec .h2 th{font-size:8pt;font-weight:500}
.spec td.chg{background:#fff4d6;position:relative}.spec td.dis{background:#fdecea}
.spec td .no{position:absolute;top:2px;left:3px;font-size:7pt;font-weight:700;color:#b06a00}
.legend{margin-top:4mm;display:flex;gap:16px;font-size:8.5pt;align-items:center}
.sw{display:inline-block;width:14px;height:10px;border:1px solid #888;vertical-align:middle;margin-right:4px}
.notes{margin-top:3mm;font-size:8.5pt;border:1px solid #555;padding:3mm}'''
    def half(rows, start):
        h = '<table class="spec"><tr><th rowspan="2" style="width:13%">部屋名</th><th colspan="3">床</th><th colspan="2">壁</th><th colspan="2">天井</th></tr><tr class="h2"><th style="width:20%">仕様・品番</th><th>メーカー</th><th>色</th><th>仕様・品番</th><th>メーカー</th><th>仕様・品番</th><th>メーカー</th></tr>'
        n = start
        for r in rows:
            cls = ' class="chg"' if r[4] == 'renum' else ' class="dis"' if r[4] else ''
            no = ''
            if r[4]: n += 1; no = f'<span class="no">{"①②③④⑤⑥⑦⑧⑨"[n-1]}</span>'
            wall = ('<td>ベースクロス</td><td>サンゲツ</td>'*2) if r[0] else '<td></td>'*4
            h += f'<tr><td>{r[0]}</td><td{cls}>{no}{floorcell(r)}</td><td>{r[2]}</td><td>{r[3]}</td>{wall}</tr>'
        return h + '</table>', n
    a, n = half(ROWS1, 0); b, _ = half(ROWS2 + [('', '', '', '', None, '', '')] * 4, n)
    body = f'''<div class="top">{LOGO}<h1>{TITLE}　内装仕様書</h1><div class="meta">更新日 <span class="num">{DATE}</span><span class="stamp">更新版 第2版</span><br>フロアタイル廃番・品番変更を反映</div></div>
<div class="halves">{a}{b}</div>
<div class="legend"><span><span class="sw" style="background:#fff4d6"></span>品番変更（同じ商品・品番だけ変更）</span><span><span class="sw" style="background:#fdecea"></span>廃番のため代替品に変更</span><span><span class="old">旧品番</span> → <b>新品番</b></span></div>
<div class="notes"><b>変更内容</b>　① K／② PT：IS-2071-B → IS3069H　③ 洗面所／④ 脱衣ランドリー：IS-2113 → IS3131H　⑤ トイレ①：IS-2074-B → IS3072H　⑥ トイレ②：IS-2008（廃番）→ IS3026P モルテストーン（代替）<br>※サンゲツ 23-26フロアタイル廃番予定品番（2026年8月）・新旧品番対照検索による。最終確認は現品見本で行ってください。</div>'''
    page('1_原本レイアウト_変更強調_A3.html', '1', 'A3 landscape', css, body)

# ---------- 2. 変更一覧＋更新後の仕様書（A4横・2ページ） ----------
def t2():
    css = '''.hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #272727;padding-bottom:2mm;margin-bottom:4mm}
h1{font-size:14pt;margin:0;letter-spacing:.06em}h2{font-size:11pt;margin:0 0 2mm}
.kpi{display:flex;gap:4mm;margin-bottom:4mm}.kpi div{flex:1;border-top:3px solid #272727;padding-top:2mm}.kpi .a{border-color:#f7890a}
.kpi b{font:700 18pt Poppins}.kpi span{font-size:8pt;color:#6f6f6f;display:block}
.list th{background:#272727;color:#fff;font-size:8pt;padding:3px 5px;text-align:left}.list td{border-bottom:1px solid #ddd;padding:4px 5px;vertical-align:middle}
.list img{width:16mm;height:16mm;object-fit:cover;border-radius:3px;display:block}
.spec th,.spec td{border:1px solid #777;padding:3px;text-align:center;font-size:8.5pt}.spec th{background:#f2f2f2}
.spec td.m{background:#fff4d6;font-weight:700}.foot{margin-top:3mm;font-size:7.5pt;color:#6f6f6f}'''
    rows = ''
    for i, r in enumerate(CH, 1):
        rows += f'<tr><td class="num">{i}</td><td>{r[0]}</td><td><span class="chip c-{r[4]}">{KIND[r[4]]}</span></td><td class="num">{r[5]}</td><td>→</td><td><img src="{img("n_"+r[6])}"></td><td><b class="num">{r[6]}</b><br>{nm(r[6])}</td><td>{"同じ商品で品番のみ変更" if r[4]=="renum" else "廃番のため類似品に変更（色差9.2）"}</td></tr>'
    p1 = f'''<section class="page"><div class="hd"><div>{LOGO}<h1>{TITLE}　内装仕様書 変更のお知らせ</h1></div><div style="text-align:right;font-size:8.5pt">更新日 <span class="num">{DATE}</span>　第2版</div></div>
<div class="kpi"><div class="a"><b>1</b><span>廃番→代替品に変更</span></div><div><b>5</b><span>品番変更（同じ商品）</span></div><div><b>6</b><span>変更した部屋</span></div><div><b>0</b><span>要確認</span></div></div>
<h2>変更一覧（床）</h2><table class="list"><tr><th>No</th><th>部屋</th><th>区分</th><th>旧品番</th><th></th><th>写真</th><th>新品番</th><th>理由</th></tr>{rows}</table>
<p class="foot">サンゲツ 23-26フロアタイル廃番予定品番（2026年8月）・新旧品番対照検索（2026/12/04照会）にもとづく。2ページ目が更新後の仕様書です。</p></section>'''
    tr = ''.join(f'<tr><td>{r[0]}</td><td class="{"m" if r[4] else ""}">{floorcell(r, False)}</td><td>{r[2]}</td><td>{r[3]}</td><td>ベースクロス</td><td>サンゲツ</td><td>ベースクロス</td><td>サンゲツ</td></tr>' for r in ROWS)
    p2 = f'''<section class="page"><div class="hd"><div>{LOGO}<h1>{TITLE}　内装仕様書（更新後）</h1></div><div style="text-align:right;font-size:8.5pt">更新日 <span class="num">{DATE}</span>　第2版</div></div>
<table class="spec"><tr><th rowspan="2">部屋名</th><th colspan="3">床</th><th colspan="2">壁</th><th colspan="2">天井</th></tr><tr><th>仕様・品番</th><th>メーカー</th><th>色</th><th>仕様・品番</th><th>メーカー</th><th>仕様・品番</th><th>メーカー</th></tr>{tr}</table>
<p class="foot">色付きのマスが今回の変更箇所です。</p></section>'''
    page('2_変更一覧_更新後仕様書_A4横.html', '2', 'A4 landscape', css, p1 + p2)

# ---------- 3. お客様ご提案書（写真つき・A4縦） ----------
def t3():
    css = '''.cover{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:5mm}
.kick{font:600 9pt Poppins;color:#f7890a;letter-spacing:.1em}h1{font-size:17pt;margin:1mm 0 2mm;letter-spacing:.06em}
.lead{font-size:9.5pt;color:#444;margin:0 0 5mm;background:#fafafa;border-left:4px solid #f7890a;padding:3mm 4mm}
h2{font-size:12pt;margin:5mm 0 2mm;display:flex;gap:8px;align-items:center}
.room{font-size:9pt;color:#6f6f6f;margin-bottom:2mm}
.prop{display:grid;grid-template-columns:1.1fr 3fr;gap:5mm;align-items:start;border:1px solid #e6e6e6;border-radius:4mm;padding:4mm}
.oldp img{width:100%;border-radius:2mm}.oldp .lab{font-size:8pt;color:#c8372d;font-weight:700}
.c3{display:grid;grid-template-columns:repeat(3,1fr);gap:3mm}.c3 img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:2mm}
.c3 .k{font:700 7.5pt Poppins;color:#f7890a}.box{display:inline-block;width:10px;height:10px;border:1.5px solid #272727;border-radius:2px;margin-right:4px;vertical-align:-1px}
.c3 .p{font-size:8pt;color:#555}
.rn{display:grid;grid-template-columns:22mm 1fr;gap:4mm;align-items:center;border-bottom:1px solid #eee;padding:2.5mm 0}.rn img{width:22mm;height:22mm;object-fit:cover;border-radius:2mm}
.sign{margin-top:8mm;display:grid;grid-template-columns:1fr 1fr;gap:6mm;font-size:9pt}.sign div{border-bottom:1px solid #272727;padding-bottom:8mm}'''
    cands = ''.join(f'<div><div class="k">CANDIDATE {i}</div><img src="{img("n_"+c["code"])}"><div><span class="box"></span><b class="num">{c["code"]}</b> {c["name"]}</div><div class="p">{c["size"]}<br>{c["price"].replace(" (税別)","").replace(" ， "," / ")}（税別）</div></div>' for i, c in enumerate(DIS['cands'], 1))
    rn = ''.join(f'<div class="rn"><img src="{img("n_"+c)}"><div><b>{rooms}</b><br><span class="old num">{o}</span> → <b class="num">{c}</b> {nm(c)}　<span style="color:#6f6f6f;font-size:8pt">同じ商品です。品番だけが変わります</span></div></div>'
                 for o, c, rooms in [('IS-2071-B', 'IS3069H', 'K・PT'), ('IS-2113', 'IS3131H', '洗面所・脱衣ランドリー'), ('IS-2074-B', 'IS3072H', 'トイレ①')])
    body = f'''<div class="cover"><div><div class="kick">PROPOSAL</div><h1>床材変更のご提案</h1><div>{TITLE}　御中</div></div><div style="text-align:right">{LOGO}<div style="font-size:8.5pt;margin-top:2mm">{DATE}</div></div></div>
<p class="lead">ご採用予定の床材のうち、メーカー（サンゲツ）の見本帳改訂により、1品番が廃番、3品番が品番変更となりました。廃番品は、色・柄の近い商品を3点ご提案いたします。ご希望の商品の□に印をお付けください。</p>
<h2><span class="chip c-haiban">廃番</span>トイレ②の床</h2><div class="room">現在のご指定：IS-2008 ブリードヘキサ（グレー系）</div>
<div class="prop"><div class="oldp"><div class="lab">廃番になる商品</div><img src="{img("o_IS-2008")}"><b class="num">IS-2008</b> ブリードヘキサ</div><div class="c3">{cands}</div></div>
<h2><span class="chip c-renum">品番変更</span>そのままお使いいただけます</h2>{rn}
<div class="sign"><div>ご確認日：　　　年　　月　　日</div><div>ご署名：</div></div>'''
    page('3_お客様ご提案書_写真付き_A4縦.html', '3', 'A4 portrait', css, body)

# ---------- 4. 社内承認・発注用（A4横） ----------
def t4():
    css = '''.hd{display:grid;grid-template-columns:1fr auto;gap:4mm;align-items:start;margin-bottom:3mm}
h1{font-size:13pt;margin:1mm 0;letter-spacing:.05em}.info td{font-size:8.5pt;padding:1px 8px 1px 0}
.app{display:flex}.app div{width:18mm;border:1px solid #555;text-align:center;font-size:7.5pt}.app div span{display:block;height:15mm;border-top:1px solid #555}
.list th{background:#f2f2f2;border:1px solid #777;font-size:8pt;padding:3px}.list td{border:1px solid #777;padding:3px 4px;font-size:8.5pt;text-align:center}
.ck{display:inline-block;width:11px;height:11px;border:1.2px solid #272727}
.hist{margin-top:3mm;font-size:8pt}.hist th,.hist td{border:1px solid #aaa;padding:2px 4px}.hist th{background:#fafafa}
.warn{margin-top:2mm;font-size:8pt;color:#b06a00;background:#fdf0dd;padding:2mm 3mm;border-radius:2mm}'''
    rows = ''.join(f'<tr><td class="num">{i}</td><td>{r[0]}</td><td><span class="chip c-{r[4]}">{KIND[r[4]]}</span></td><td class="num">{r[5]}</td><td class="num"><b>{r[6]}</b></td><td>{nm(r[6])}</td><td style="font-size:7.5pt">{pr(r[6])}</td><td>　</td><td>{"―" if r[4]=="renum" else "要"}</td><td><span class="ck"></span></td><td><span class="ck"></span></td><td><span class="ck"></span></td></tr>' for i, r in enumerate(CH, 1))
    body = f'''<div class="hd"><div>{LOGO}<h1>内装仕様 変更確認書（社内・発注用）</h1><table class="info"><tr><td>工事名</td><td><b>{TITLE}</b></td><td>文書番号</td><td class="num">SPEC-2026-XXXX-R2</td></tr><tr><td>作成日</td><td class="num">{DATE}</td><td>作成者</td><td>　　　　　</td></tr></table></div>
<div class="app"><div>担当<span></span></div><div>設計<span></span></div><div>コーディ<span></span></div><div>発注<span></span></div><div>承認<span></span></div></div></div>
<table class="list"><tr><th>No</th><th>部屋</th><th>区分</th><th>旧品番</th><th>発注品番</th><th>商品名</th><th>単価（税別）</th><th>数量</th><th>施主確認</th><th>設計確認</th><th>現品見本確認</th><th>発注済</th></tr>{rows}</table>
<div class="warn">廃番→代替の項目は、お客様の了承（ご提案書へのご署名）を得てから発注してください。品番変更は同じ商品のため、施主確認は不要です。</div>
<table class="hist"><tr><th>版</th><th>日付</th><th>内容</th><th>担当</th></tr><tr><td>第1版</td><td class="num">2026/08/21</td><td>初版</td><td></td></tr><tr><td>第2版</td><td class="num">{DATE}</td><td>フロアタイル廃番・品番変更を反映（6か所）</td><td></td></tr></table>'''
    page('4_社内承認_発注用_A4横.html', '4', 'A4 landscape', css, body)

# ---------- 5. 1枚まとめ（床のみ・A4横） ----------
def t5():
    css = '''.wrap{display:grid;grid-template-columns:2.2fr 1fr;gap:6mm}
.kick{font:600 8.5pt Poppins;color:#f7890a;letter-spacing:.1em}h1{font-size:15pt;margin:0 0 1mm;letter-spacing:.05em}.sub{font-size:8.5pt;color:#6f6f6f;margin-bottom:3mm}
.fl th{font-size:8pt;color:#8a8a8a;text-align:left;padding:2px 4px;border-bottom:1.5px solid #272727}
.fl td{padding:3px 4px;border-bottom:1px solid #eee;vertical-align:middle;font-size:9pt}.fl tr.c td{background:#fffaf0}
.fl img{width:11mm;height:11mm;object-fit:cover;border-radius:2px;display:block}
.side{background:#fafafa;border-radius:4mm;padding:5mm}.side h2{font-size:10.5pt;margin:0 0 2mm}
.big{font:700 26pt/1 Poppins}.big small{font:700 11pt "Zen Kaku Gothic New"}
.side ul{padding-left:4mm;margin:2mm 0;font-size:8.5pt}.side li{margin:1mm 0}'''
    tr = ''
    for r in ROWS:
        if r[4]:
            tr += f'<tr class="c"><td>{r[0]}</td><td><img src="{img("n_"+r[6])}"></td><td><span class="old num">{r[5]}</span> → <b class="num">{r[6]}</b> {nm(r[6])}</td><td>{r[2]}</td><td>{r[3]}</td><td><span class="chip c-{r[4]}">{KIND[r[4]]}</span></td></tr>'
        else:
            tr += f'<tr><td>{r[0]}</td><td></td><td>{r[1]}</td><td>{r[2]}</td><td>{r[3]}</td><td><span class="chip c-gray">変更なし</span></td></tr>'
    body = f'''<div class="wrap"><div><div class="kick">FLOOR UPDATE</div><h1>{TITLE}　床材 更新表</h1><div class="sub">内装仕様書の床欄のみ　更新日 <span class="num">{DATE}</span>　第2版</div>
<table class="fl"><tr><th>部屋</th><th></th><th>仕様・品番</th><th>メーカー</th><th>色</th><th>状態</th></tr>{tr}</table></div>
<div class="side">{LOGO}<h2 style="margin-top:4mm">変更のまとめ</h2><div class="big">6<small> か所</small></div>
<ul><li>廃番→代替：<b>1</b>品番（トイレ②）</li><li>品番変更：<b>3</b>品番（5か所）</li><li>サンゲツ以外の床材：変更なし</li></ul>
<h2>代替品の考え方</h2><ul><li>IS-2008 ブリードヘキサ（廃番）→ IS3026P モルテストーン</li><li>色の差（色差）9.2：ほぼ同系色</li><li>形が六角形から正方形に変わります</li></ul>
<h2>確認</h2><ul><li>現品見本で色・質感を確認</li><li>お客様の了承</li></ul></div></div>'''
    page('5_1枚まとめ_床のみ_A4横.html', '5', 'A4 landscape', css, body)

for f in (t1, t2, t3, t4, t5): f()
print('ok')
