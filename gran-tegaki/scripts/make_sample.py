"""練習用の図面（架空の平屋）を作る。実在の建物・お客様の図面とは関係ない。

使い方: python3 scripts/make_sample.py <ZenKakuGothicNew-Regular.ttf の場所> [出力先.pdf]
- 1ページ目＝1階平面図（1/50）、2ページ目＝立面図（1/100）
- 書体は Google Fonts の Zen Kaku Gothic New（SIL OFL）。使った字だけが PDF に入る
"""
import math
import sys
from pathlib import Path

from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

P = 910                      # 1マス（mm）
PW, PH = 420, 297            # A3 横（mm）
MM = 72 / 25.4
THICK, MID, THIN = 0.72, 0.36, 0.2


class Pen:
    """実寸 mm・左上原点で描く"""

    def __init__(self, c, scale, ox, oy):
        self.c, self.s, self.ox, self.oy = c, scale, ox, oy

    def X(self, x):
        return (self.ox + x / self.s) * MM

    def Y(self, y):
        return (PH - self.oy - y / self.s) * MM

    def lw(self, w):
        self.c.setLineWidth(w)

    def line(self, x0, y0, x1, y1, w=THIN):
        self.lw(w)
        self.c.line(self.X(x0), self.Y(y0), self.X(x1), self.Y(y1))

    def path(self, pts, w=THIN, close=False, fill=None, stroke=True):
        p = self.c.beginPath()
        p.moveTo(self.X(pts[0][0]), self.Y(pts[0][1]))
        for x, y in pts[1:]:
            p.lineTo(self.X(x), self.Y(y))
        if close:
            p.close()
        self.lw(w)
        if fill:
            self.c.setFillColorRGB(*fill)
        self.c.drawPath(p, stroke=1 if stroke else 0, fill=1 if fill else 0)

    def rect(self, x0, y0, x1, y1, w=THIN, fill=None, stroke=True):
        self.path([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], w, True, fill, stroke)

    def round(self, x0, y0, x1, y1, r, w=THIN):
        self.lw(w)
        self.c.roundRect(self.X(x0), self.Y(y1), (x1 - x0) / self.s * MM, (y1 - y0) / self.s * MM, r / self.s * MM)

    def ellipse(self, cx, cy, rx, ry, w=THIN):
        self.lw(w)
        self.c.ellipse(self.X(cx - rx), self.Y(cy + ry), self.X(cx + rx), self.Y(cy - ry))

    def arc(self, cx, cy, r, a0, a1, w=THIN):
        """a は度。0=右、90=下（紙の見た目で時計まわり）"""
        p = self.c.beginPath()
        n = 24
        for i in range(n + 1):
            a = math.radians(a0 + (a1 - a0) * i / n)
            q = (self.X(cx + r * math.cos(a)), self.Y(cy + r * math.sin(a)))
            p.moveTo(*q) if i == 0 else p.lineTo(*q)
        self.lw(w)
        self.c.drawPath(p)

    def dash(self, x0, y0, x1, y1, on=110, off=60, w=THIN):
        L = math.hypot(x1 - x0, y1 - y0)
        t = 0
        while t < L:
            e = min(L, t + on)
            self.line(x0 + (x1 - x0) * t / L, y0 + (y1 - y0) * t / L, x0 + (x1 - x0) * e / L, y0 + (y1 - y0) * e / L, w)
            t = e + off

    def text(self, s, x, y, pt=5.2, align="c", rot=0):
        c = self.c
        c.saveState()
        c.setFillColorRGB(0, 0, 0)
        c.setFont("CAD", pt)
        c.translate(self.X(x), self.Y(y))
        if rot:
            c.rotate(rot)
        {"c": c.drawCentredString, "l": c.drawString, "r": c.drawRightString}[align](0, 0, s)
        c.restoreState()


def frame(c, title, scale, no):
    """用紙の枠と表題欄"""
    c.setLineWidth(0.8)
    c.rect(8 * MM, 8 * MM, (PW - 16) * MM, (PH - 16) * MM)
    y = 8
    c.setLineWidth(0.3)
    c.line(8 * MM, (y + 9) * MM, (PW - 8) * MM, (y + 9) * MM)
    for x in (120, 250, 320, 370):
        c.line(x * MM, y * MM, x * MM, (y + 9) * MM)
    c.setFillColorRGB(0, 0, 0)
    for x, s, pt in ((14, "練習用の図面（架空の平屋）", 9), (126, "この図面は見本です。実在の建物ではありません。", 7), (256, title, 10), (326, "S=1/%d" % scale, 9), (376, "図面番号 %d" % no, 8)):
        c.setFont("CAD", pt)
        c.drawString(x * MM, (y + 2.8) * MM, s)


# ------------------------------------------------------------------ 平面図
EXT, INT = 165, 120

# 壁：向き, 位置, 始まり, 終わり（マス）, 厚み, 開口 [(始まり, 終わり)]
WALLS = [
    ("h", 0, 0, 13, EXT, [(0.75, 2.25), (4.6, 5.4), (6.6, 7.4), (8.3, 8.7), (10.9, 12.5)]),
    ("v", 0, 0, 8, EXT, [(0.9, 2.0), (5.5, 7.1)]),
    ("h", 8, 0, 4, EXT, [(1.1, 2.9)]),
    ("v", 4, 4.5, 8, EXT, []),
    ("h", 7, 4, 6, EXT, [(4.55, 5.6)]),
    ("v", 6, 3, 8, EXT, [(3.2, 4.1)]),
    ("h", 8, 6, 13, EXT, [(6.55, 9.05), (9.85, 12.35)]),
    ("v", 13, 0, 8, EXT, [(5.2, 6.7)]),
    ("v", 3, 0, 4.5, INT, [(0.2, 1.8), (2.1, 2.9)]),
    ("v", 4, 0, 2, INT, []),
    ("h", 2, 3, 10, INT, [(6.15, 7.0), (8.1, 8.9)]),
    ("v", 6, 0, 2, INT, [(1.05, 1.85)]),
    ("v", 8, 0, 2, INT, []),
    ("v", 9, 0, 3, INT, [(2.1, 2.92)]),
    ("v", 10, 0, 2, INT, [(1.05, 1.85)]),
    ("h", 3, 0, 3, INT, []),
    ("h", 3, 6, 9, INT, []),
    ("h", 4.5, 0, 4, INT, [(0.35, 1.2), (3.12, 3.92)]),
]
WINDOWS = [("h", 0, 0.75, 2.25), ("h", 0, 4.6, 5.4), ("h", 0, 6.6, 7.4), ("h", 0, 8.3, 8.7), ("h", 0, 10.9, 12.5), ("v", 0, 0.9, 2.0), ("v", 0, 5.5, 7.1), ("h", 8, 1.1, 2.9), ("h", 8, 6.55, 9.05), ("h", 8, 9.85, 12.35), ("v", 13, 5.2, 6.7)]
SLIDES = [("h", 2, 6.15, 7.0), ("v", 6, 3.2, 4.1), ("v", 9, 2.1, 2.92), ("v", 10, 1.05, 1.85), ("h", 4.5, 0.35, 1.2)]


def plan(c):
    d = Pen(c, 50, 78, 62)
    h, t2 = P, EXT / 2

    # 壁：先に線を引き、あとから灰色に塗って重なりを消す
    seg = []
    for o, w, a, b, T, gaps in WALLS:
        e = T / 2
        cut, s = [], a
        for g0, g1 in gaps:
            cut.append((s, g0)); s = g1
        cut.append((s, b))
        for i, (p, q) in enumerate(cut):
            p0, q0 = p * h - (e if i == 0 else 0), q * h + (e if i == len(cut) - 1 else 0)
            seg.append((p0, w * h - e, q0, w * h + e) if o == "h" else (w * h - e, p0, w * h + e, q0))
    c.setStrokeColorRGB(0, 0, 0)
    for s in seg:
        d.rect(*s, w=THICK)
    for x0, y0, x1, y1 in seg:
        d.rect(x0 + 9, y0 + 9, x1 - 9, y1 - 9, fill=(0.87, 0.87, 0.87), stroke=False)

    # 窓：外枠2本・ガラス2本・中央
    for o, w, a, b in WINDOWS:
        A, B, C = a * h, b * h, w * h
        m = (A + B) / 2
        L = [(A, C - t2, B, C - t2), (A, C + t2, B, C + t2), (A, C - 18, m + 25, C - 18), (m - 25, C + 18, B, C + 18), (A, C - 45, B, C - 45), (A, C + 45, B, C + 45)]
        for x0, y0, x1, y1 in L:
            d.line(*((x0, y0, x1, y1) if o == "h" else (y0, x0, y1, x1)))
    # 引き戸：みぞ2本と戸
    for o, w, a, b in SLIDES:
        A, B, C = a * h, b * h, w * h
        for y in (-INT / 2 + 8, INT / 2 - 8, 0):
            d.line(*((A, C + y, B, C + y) if o == "h" else (C + y, A, C + y, B)))
    # 開き戸：(丁番, 閉じた向き, 開いた向き, 幅)
    def door(hx, hy, close, open_, r):
        for k in (0, 32):
            u, v = math.cos(math.radians(open_)), math.sin(math.radians(open_))
            cu, cv = math.cos(math.radians(close)), math.sin(math.radians(close))
            d.line(hx + cu * k, hy + cv * k, hx + u * r + cu * k, hy + v * r + cv * k)
        a0, a1 = close, open_
        if a1 - a0 > 180: a1 -= 360
        if a0 - a1 > 180: a1 += 360
        d.arc(hx, hy, r, a0, a1)
    door(5.6 * h, 7 * h + t2, 180, 90, 1.05 * h)            # 玄関ドア（外開き）
    door(3 * h - INT / 2, 2.9 * h, -90, 180, 0.8 * h)       # 子供室
    door(3.12 * h, 4.5 * h + INT / 2, 0, 90, 0.8 * h)       # 主寝室
    door(8.1 * h, 2 * h + INT / 2, 0, 90, 0.8 * h)          # トイレ
    door(6 * h + INT / 2, 1.05 * h, 90, 0, 0.8 * h)         # 浴室
    # 折れ戸（子供室の収納）
    x, a, b = 3 * h, 0.2 * h, 1.8 * h
    q = (b - a) / 4
    for s, k in ((a, 1), (b, -1)):
        d.path([(x - 10, s), (x - q * 0.92, s + k * q * 0.42), (x - 10, s + k * q * 0.84)])
    d.line(x + INT / 2 - 8, a, x + INT / 2 - 8, b)

    # 框・ポーチの段・棚
    d.line(4 * h + t2, 5 * h, 6 * h - t2, 5 * h, MID)
    d.line(4 * h + t2, 8 * h + t2, 6 * h - t2, 8 * h + t2, MID)
    d.line(4 * h + 480, 5 * h, 4 * h + 480, 7 * h - t2)     # 下足棚
    d.line(3 * h + INT / 2, 450, 4 * h - INT / 2, 450)      # 収納の枕棚
    d.line(t2, 3 * h + 520, 3 * h - INT / 2, 3 * h + 520)   # WIC の棚
    d.line(9 * h + 400, t2, 9 * h + 400, 2 * h - INT / 2)   # パントリーの棚

    # 浴室
    d.round(4 * h + 130, 130, 6 * h - 130, 130 + 720, 130)
    d.round(4 * h + 190, 190, 6 * h - 190, 130 + 660, 110)
    # 便器
    d.rect(8.5 * h - 190, t2 + 20, 8.5 * h + 190, t2 + 200)
    d.ellipse(8.5 * h, t2 + 430, 180, 235)
    d.ellipse(8.5 * h, t2 + 440, 125, 175)
    # 洗面台・洗濯機
    d.line(6 * h + INT / 2, 560, 7.2 * h, 560); d.line(7.2 * h, t2, 7.2 * h, 560)
    d.round(6.55 * h - 230, 160, 6.55 * h + 230, 470, 90); d.ellipse(6.55 * h, 330, 22, 22); d.round(6.55 * h - 200, 190, 6.55 * h + 200, 445, 80)
    d.text("洗濯機", 7.6 * h, 400, 4.6)
    for s in ((7.3 * h, t2 + 40, 7.3 * h + 600, t2 + 40), (7.3 * h, t2 + 640, 7.3 * h + 600, t2 + 640), (7.3 * h, t2 + 40, 7.3 * h, t2 + 640), (7.3 * h + 600, t2 + 40, 7.3 * h + 600, t2 + 640)):
        d.dash(*s)

    # 台所：対面の台と、背面の台
    kx0, kx1, ky0, ky1 = 10.35 * h, 13 * h - t2, 2.2 * h, 2.2 * h + 780
    d.rect(kx0, ky0, kx1, ky1)
    d.round(kx0 + 330, ky0 + 170, kx0 + 330 + 720, ky0 + 170 + 420, 60); d.round(kx0 + 355, ky0 + 195, kx0 + 330 + 695, ky0 + 170 + 395, 50); d.ellipse(kx0 + 690, ky0 + 380, 45, 45)
    s0 = kx1 - 200 - 600
    d.rect(s0, ky0 + 150, s0 + 600, ky0 + 640)
    for u, v, r in ((150, 330, 95), (450, 330, 95), (300, 140, 65)):
        d.ellipse(s0 + u, ky0 + 150 + v, r, r); d.ellipse(s0 + u, ky0 + 150 + v, r * 0.5, r * 0.5)
    d.line(10.95 * h, 540, 13 * h - t2, 540); d.line(10.95 * h, t2, 10.95 * h, 540)
    d.text("カップボード", 12.0 * h, 360, 4.6)
    d.text("冷蔵庫", 10.5 * h, 420, 4.6)

    # デッキ（外）
    dx0, dx1, dy0, dy1 = 6.3 * h, 12.6 * h, 8 * h + t2, 9.7 * h
    d.rect(dx0, dy0, dx1, dy1)
    y = dy0 + 145
    while y < dy1 - 60:
        d.line(dx0, y, dx1, y); y += 145

    # 部屋名（床の仕上げと広さ）
    for s, x, y, sub in (
        ("子供室", 1.45, 1.35, ["床:無垢フローリング", "(5.5帖)"]), ("収納", 3.5, 1.25, []), ("主寝室", 2.0, 6.0, ["床:無垢フローリング", "(8.6帖)"]), ("WIC", 1.7, 4.15, []),
        ("浴室", 5.0, 1.5, ["ユニットバス1616"]), ("洗面脱衣", 7.0, 1.2, ["床:クッションフロア"]), ("トイレ", 8.5, 1.35, []), ("パントリー", 9.72, 0.72, []), ("LDK", 9.4, 4.6, ["床:無垢フローリング", "(22帖)"]),
        ("ホール", 5.0, 3.5, ["床:無垢フローリング"]), ("玄関", 5.25, 5.9, ["土間:タイル300角"]), ("ポーチ", 5.0, 7.62, []), ("ウッドデッキ", 9.45, 8.95, [])):
        pt = 6.4 if s == "パントリー" else 8.4
        d.text(s, x * h, y * h, pt)
        for i, q in enumerate(sub):
            d.text(q, x * h, y * h + 170 + i * 135, 5.0)
    for s, x, y in (("下足棚", 4 * h + 285, 6.1 * h), ("枕棚", 3.5 * h, 330), ("棚・パイプ", 1.4 * h, 3 * h + 330), ("棚", 9 * h + 235, 1.45 * h)):
        d.text(s, x, y, 4.6)

    # 通り芯・寸法
    cols, rows = [0, 3, 4, 6, 8, 9, 10, 13], [0, 2, 3, 4.5, 7, 8]
    for y, L in ((-1150, cols), (-1650, [0, 13])):
        d.line(L[0] * h, y, L[-1] * h, y)
        for v in L:
            d.line(v * h, y - 60, v * h, y + 60); d.ellipse(v * h, y, 18, 18)
        for a, b in zip(L, L[1:]):
            d.text("{:,}".format(int(round((b - a) * h))), (a + b) / 2 * h, y - 60, 5.0)
    for x, L in ((-1150, rows), (-1650, [0, 8])):
        d.line(x, L[0] * h, x, L[-1] * h)
        for v in L:
            d.line(x - 60, v * h, x + 60, v * h); d.ellipse(x, v * h, 18, 18)
        for a, b in zip(L, L[1:]):
            d.text("{:,}".format(int(round((b - a) * h))), x - 60, (a + b) / 2 * h, 5.0, rot=90)
    for i, v in enumerate(cols):
        d.ellipse(v * h, -2050, 150, 150); d.text("X%d" % i, v * h, -2010, 5.6)
    for i, v in enumerate(rows):
        d.ellipse(-2050, v * h, 150, 150); d.text("Y%d" % i, -2050, v * h + 40, 5.6)

    # 方位と図面名
    nx, ny = 14.9 * h, 0.4 * h
    d.ellipse(nx, ny, 330, 330); d.path([(nx, ny - 330), (nx - 110, ny + 230), (nx, ny + 120), (nx + 110, ny + 230)], close=True); d.text("N", nx, ny - 400, 8)
    d.text("1階平面図", 5.0 * h, 10.85 * h, 12); d.text("S:1/50", 6.55 * h, 10.85 * h, 9)
    notes = ["床面積 82.8 平方メートル（25.0坪）", "天井高さ 2,400（LDKは勾配天井）", "壁の厚さ 外壁165・間仕切り120", "この図面は変換の練習用です。"]
    for i, s in enumerate(notes):
        d.text(s, 14.0 * h, 4.2 * h + i * 260, 6.0, "l")
    frame(c, "1階平面図", 50, 1)


# ------------------------------------------------------------------ 立面図
FL, EAVE, FAS, RISE, OVER = 420, 2930, 190, 0.34, 620   # 基礎の上・軒下・破風の厚み・勾配・軒の出
W, D = 13 * P, 8 * P
WOOD = (0.80, 0.62, 0.42)


def elev(c, ox, oy, L, holes, front, title, extra=None):
    """L=建物の横幅。gl が y=0（上がマイナス）。holes=[(x0,x1,下端,上端,枚数)]"""
    d = Pen(c, 100, ox, oy)
    e = EXT / 2
    x0, x1 = -e, L + e
    d.line(-3300, 0, L + 3300, 0, THICK)
    if front == "gable":
        mid, top = L / 2, -(EAVE + (L / 2 + OVER) * RISE)
        d.path([(x0, 0), (x0, -(EAVE + (OVER - e) * RISE)), (mid, top), (x1, -(EAVE + (OVER - e) * RISE)), (x1, 0)], MID)
        for s in (-1, 1):
            a = mid + s * (L / 2 + OVER)
            d.path([(a, -EAVE), (mid, top), (mid, top - FAS), (a, -EAVE - FAS), (a, -EAVE)], MID)
        roofy = lambda x: -(EAVE + (L / 2 + OVER - abs(x - mid)) * RISE)
    else:
        d.line(x0, 0, x0, -EAVE, MID); d.line(x1, 0, x1, -EAVE, MID)
        d.rect(-OVER, -EAVE - FAS, L + OVER, -EAVE, MID)
        ry = -(EAVE + FAS + (D / 2 + OVER) * RISE)
        d.rect(-OVER, ry, L + OVER, -EAVE - FAS, MID)
        x = -OVER + 455
        while x < L + OVER - 100:
            d.line(x, ry, x, -EAVE - FAS); x += 455
        roofy = lambda x: -EAVE
    d.line(x0, -FL, x1, -FL, MID)

    # 外壁の横の張り線（窓などの所は切る）
    blocks = [(a - 45, b + 45, lo - 45, hi + 45) for a, b, lo, hi, *_ in holes] + (extra or {}).get("block", [])
    y = FL + 455
    while y < 6000:
        cuts = sorted((a, b) for a, b, lo, hi in blocks if lo < y < hi)
        a, b = x0, x1
        if front == "gable":
            r = (y - EAVE) / RISE
            if r > 0:
                a, b = max(a, -OVER + r), min(b, L + OVER - r)
        elif y > EAVE - 60:
            break
        if b - a < 200:
            break
        s = a
        for p, q in cuts:
            if p > s: d.line(s, -y, min(p, b), -y)
            s = max(s, q)
        if s < b: d.line(s, -y, b, -y)
        y += 455

    # 窓：外枠・内枠・戸の枠
    for a, b, lo, hi, n in holes:
        d.rect(a - 45, -hi - 45, b + 45, -lo + 45)
        w = (b - a - 80 * (n - 1)) / n
        for i in range(n):
            u = a + i * (w + 80)
            d.rect(u, -hi, u + w, -lo)
    if extra and "draw" in extra:
        extra["draw"](d)
    for s, x, y, tx, ty in (extra or {}).get("notes", []):
        n = len(s) * 170
        d.text(s, tx, ty - 50, 4.8, "l")
        right = tx + n / 2 < x
        d.line(tx - 20, ty, tx + n, ty)
        ex = tx + n if right else tx - 20
        d.line(ex, ty, x, y)
        g = math.atan2(ty - y, ex - x)
        for k in (0.35, -0.35):
            d.line(x, y, x + 110 * math.cos(g + k), y + 110 * math.sin(g + k))
    d.text(title, L / 2, 1150, 10)
    d.text("▼GL", L + 2500, -60, 5)


def front_draw(d):
    # 玄関ポーチの凹みと玄関ドア
    d.rect(4 * P + 82, -EAVE + 130, 6 * P - 82, -FL, MID)
    a, b = 4.62 * P, 5.58 * P
    d.rect(a - 45, -FL - 2230, b + 45, -FL); d.rect(a, -FL - 2185, b, -FL - 40)
    for k in range(4):
        d.rect(a + 90, -FL - 900 - k * 190, a + 130, -FL - 760 - k * 190)
    d.rect(4 * P - 60, -210, 6 * P + 60, 0); d.rect(4 * P + 82, -FL, 6 * P - 82, -210)
    # 窓のまわりの板張り
    d.rect(6.55 * P - 200, -FL - 2045 - 300, 12.35 * P + 200, -FL - 2045, fill=WOOD)
    d.rect(9.05 * P + 45, -FL - 2045, 9.85 * P - 45, -FL, fill=WOOD)
    # デッキ
    d.rect(6.3 * P, -FL + 20, 12.6 * P, -FL + 150); d.line(6.3 * P + 80, -FL + 150, 6.3 * P + 80, 0); d.line(12.6 * P - 80, -FL + 150, 12.6 * P - 80, 0)


def elevations(c):
    m = P
    top = FL + 2000
    deck = [(4 * m + 82, 6 * m - 82, 0, EAVE - 130), (6.55 * m - 200, 12.35 * m + 200, FL + 2045, FL + 2345), (9.05 * m, 9.85 * m, FL, FL + 2045)]
    south = [(1.1 * m, 2.9 * m, FL + 850, top, 2), (6.55 * m, 9.05 * m, FL + 45, top, 2), (9.85 * m, 12.35 * m, FL + 45, top, 2)]
    elev(c, 62, 92, W, south, "eave", "南側立面図 S:1/100", {
        "block": deck, "draw": front_draw,
        "notes": [("外壁①", 3.3 * m, -1500, -2900, -1900), ("屋根", 2.0 * m, -3600, -2900, -3900), ("玄関ドア", 5.4 * m, -2300, 14.2 * m, -4600)]})
    east = [(8 * m - 6.7 * m, 8 * m - 5.2 * m, FL + 900, top, 2)]
    elev(c, 262, 92, D, east, "gable", "東側立面図 S:1/100", {"notes": [("外壁①", 6.6 * m, -1200, 9.0 * m, -2100)]})
    north = [(W - b * m, W - a * m, FL + lo, top, n) for a, b, lo, n in ((0.75, 2.25, 900, 2), (4.6, 5.4, 1200, 1), (6.6, 7.4, 1200, 1), (8.3, 8.7, 1200, 1), (10.9, 12.5, 1250, 2))]
    elev(c, 62, 205, W, north, "eave", "北側立面図 S:1/100", {"notes": [("外壁①", 9.4 * m, -1200, -2900, -1900)]})
    west = [(0.9 * m, 2.0 * m, FL + 900, top, 1), (5.5 * m, 7.1 * m, FL + 900, top, 2)]
    elev(c, 262, 205, D, west, "gable", "西側立面図 S:1/100", {"notes": [("外壁①", 4.2 * m, -1200, 9.0 * m, -2100)]})
    d = Pen(c, 100, 0, 0)
    d.text("外部仕上表", 36500, 15600, 7, "l")
    for i, s in enumerate(["屋根:ガルバリウム鋼板 縦平葺(ブラック)", "破風・鼻隠し:ガルバリウム鋼板(ブラック)", "外壁①:金属サイディング 横張(チャコール)", "軒天:杉板 無塗装", "玄関ドア:木製(オーク)", "木部:杉板張り"]):
        d.text(s, 36500, 16100 + i * 420, 5.2, "l")
    frame(c, "立面図", 100, 2)


def main():
    pdfmetrics.registerFont(TTFont("CAD", sys.argv[1]))
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).resolve().parent.parent / "public/sample/sample.pdf"
    c = canvas.Canvas(str(out), pagesize=(PW * MM, PH * MM), invariant=1)
    c.setTitle("練習用の図面（架空の平屋）")
    c.setAuthor("")
    plan(c)
    c.showPage()
    elevations(c)
    c.showPage()
    c.save()
    print(out, out.stat().st_size)


if __name__ == "__main__":
    main()
