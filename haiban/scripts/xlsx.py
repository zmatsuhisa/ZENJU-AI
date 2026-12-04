import json,io
from openpyxl import Workbook
from openpyxl.drawing.image import Image as XImg
from openpyxl.drawing.spreadsheet_drawing import OneCellAnchor, AnchorMarker
from openpyxl.drawing.xdr import XDRPositiveSize2D
from openpyxl.utils.units import pixels_to_EMU
from openpyxl.styles import Font,Alignment,PatternFill,Border,Side
from PIL import Image
S='/tmp/claude-0/s/709919799932/scratchpad/'; R='/home/user/ZENJU-AI/haiban/'
d=json.load(open(S+'site/data.json'))
G={'n1':'※1 仕様変更で廃番（次期見本帳に類似品）','n2':'※2 リフォームアップで継続（2027/5完全廃番）','n3':'※3 框材 見本帳切替で廃番（代替品あり）','n4':'※4 框材 HOME FLOOR兼用・切替で廃番','n0':'無印 廃番（在庫限り）'}
FILL={'n1':'F6D5D3','n2':'F8E6C4','n3':'D3E6E2','n4':'D6DEF0','n0':'E8E7E4'}
wb=Workbook(); ws=wb.active; ws.title='廃番→代替候補'
hdr=['分類','旧品番','旧 柄名','旧 サイズ','旧 写真','公式の継続先']
for i in range(1,4): hdr+=[f'候補{i} 写真',f'候補{i} 品番・柄名・サイズ・価格・根拠']
ws.append(hdr); ws.row_dimensions[1].height=32
for c in ws[1]: c.font=Font(bold=True,color='FFFFFF'); c.fill=PatternFill('solid',fgColor='1C1B19'); c.alignment=Alignment(wrap_text=True,vertical='center')
widths=[20,12,15,15,30,16]+[30,28]*3
for i,w in enumerate(widths): ws.column_dimensions[chr(65+i)].width=w
BOXW,BOXH=200,148
def put(path,col,row):
    im=Image.open(path).convert('RGB')
    sc=min(BOXW/im.width,BOXH/im.height); dw,dh=round(im.width*sc),round(im.height*sc)
    if im.width>dw*2: im.thumbnail((dw*2,dh*2),Image.LANCZOS)
    b=io.BytesIO(); im.save(b,'JPEG',quality=88); b.seek(0)
    x=XImg(b); x.width,x.height=dw,dh
    x.anchor=OneCellAnchor(_from=AnchorMarker(col=col,colOff=pixels_to_EMU(4),row=row-1,rowOff=pixels_to_EMU(4)),ext=XDRPositiveSize2D(pixels_to_EMU(dw),pixels_to_EMU(dh)))
    ws.add_image(x)
order={'n1':0,'n2':1,'n3':2,'n4':3,'n0':4}
for r,x in enumerate(sorted(d,key=lambda x:order[x['g']]),start=2):
    cont='、'.join(f"{c['code']}（{c['book']}）" for c in x['cont'])
    row=[G[x['g']],x['code'],x['name'],x['size'],'',cont]
    for c in x['cands']:
        why='・'.join(w for w in c['why'] if not (x['code'].startswith('FT') and w=='同柄名'))
        row+=['',f"{c['code']}\n{c['name']}（{c['cat']}）\n{c['size']}\n{c['price']}\n根拠: {why or '—'} / 色差 {c['de']}"]
    ws.append(row); ws.row_dimensions[r].height=120
    for cell in ws[r]: cell.alignment=Alignment(wrap_text=True,vertical='top'); cell.border=Border(bottom=Side(style='thin',color='CCCCCC'))
    ws.cell(r,1).fill=PatternFill('solid',fgColor=FILL[x['g']])
    put(S+'native_old/'+x['code']+'.png',4,r)
    for i,c in enumerate(x['cands']): put(S+'chips_new/'+c['code']+'.jpg',6+2*i,r)
ws.freeze_panes='C2'; ws.auto_filter.ref=f"A1:L{len(d)+1}"
ws.page_setup.orientation='landscape'; ws.page_setup.paperSize=ws.PAPERSIZE_A4
ws.page_setup.fitToWidth=1; ws.page_setup.fitToHeight=0; ws.sheet_properties.pageSetUpPr.fitToPage=True
ws.print_title_rows='1:1'; ws.page_margins.left=ws.page_margins.right=0.3
ws2=wb.create_sheet('分類の説明')
for row in [['分類','件数','内容（サンゲツ資料の注記）'],
 ['※1',sum(x['g']=='n1' for x in d),'仕様変更に伴い廃番。次期フロアタイル見本帳に類似商品を掲載予定'],
 ['※2',sum(x['g']=='n2' for x in d),'23-26フロアタイルでは廃番。24-27リフォームアップに掲載があり、2027年5月予定の切替で完全廃番'],
 ['※3',sum(x['g']=='n3' for x in d),'仕様変更に伴い、次期見本帳切替（2026年11月頃）で廃番。代替品を掲載予定'],
 ['※4',sum(x['g']=='n4' for x in d),'24-27 HOME FLOORにも掲載。次期見本帳切替（2026年11月頃）で廃番。代替品を掲載予定'],
 ['無印',sum(x['g']=='n0' for x in d),'廃番（在庫状況・入荷予定はサンゲツ担当者へ）'],[],
 ['出典','','サンゲツ「23-26フロアタイル 廃番予定品番」2026年8月 / 新旧品番対照検索（2026/12/4照会）/ 2026-2029 FLOOR TILE（2026/11/26発刊）'],
 ['写真','','旧品番：2023-2026見本帳PDFの収録画像（元解像度）。新品番：サンゲツ公式サイトの商品画像'],
 ['注意','','候補は柄名・素材・サイズ・チップ写真の色味で自動順位付け。色差は8以下でほぼ同色、20超は色違いの目安。最終決定は現品見本で確認']]:
    ws2.append(row)
ws2.column_dimensions['C'].width=90; ws2['A1'].font=Font(bold=True)
wb.save(R+'フロアタイル廃番_代替候補一覧.xlsx'); print('ok')
