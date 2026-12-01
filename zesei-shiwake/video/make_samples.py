"""使い方動画に出す「サンプル写真」を絵で作る（お客様の写真は使わない）。

使い方: python3 video/make_samples.py <出力フォルダ>
家の中の是正箇所に見えるような、簡単な絵を8枚作る。右下に「サンプル」と入れる。
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

FONT = "/usr/share/fonts/opentype/ipafont-gothic/ipag.ttf"


def font(size):
    for p in [FONT, "/usr/share/fonts/truetype/fonts-japanese-gothic.ttf"]:
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def base(w, h, top, bottom):
    im = Image.new("RGB", (w, h), top)
    d = ImageDraw.Draw(im)
    for y in range(h):  # なだらかな明るさの差（写真らしさ）
        t = y / h
        c = tuple(int(top[i] * (1 - t) + bottom[i] * t) for i in range(3))
        d.line([(0, y), (w, y)], fill=c)
    return im, d


def tag(im):
    d = ImageDraw.Draw(im)
    f = font(int(im.width * 0.035))
    t = "サンプル"
    tw = d.textlength(t, font=f)
    x, y = im.width - tw - 34, im.height - f.size - 34
    d.rounded_rectangle([x - 14, y - 8, x + tw + 14, y + f.size + 10], 10, fill=(255, 255, 255))
    d.text((x, y), t, font=f, fill=(90, 90, 90))
    return im


def wall_peel():  # 壁紙のはがれ
    im, d = base(1200, 900, (236, 230, 220), (214, 206, 194))
    d.rectangle([0, 760, 1200, 900], fill=(176, 132, 92))
    d.rectangle([0, 740, 1200, 762], fill=(250, 250, 248))
    d.polygon([(700, 260), (860, 250), (800, 420)], fill=(198, 186, 168))
    d.polygon([(700, 260), (800, 420), (740, 300)], fill=(250, 247, 240))
    d.line([(700, 260), (860, 250), (800, 420), (700, 260)], fill=(170, 160, 145), width=3)
    return im


def floor_gap():  # 床のすき間
    im, d = base(1200, 900, (196, 152, 108), (170, 126, 86))
    for i in range(0, 1200, 150):
        d.line([(i, 0), (i - 120, 900)], fill=(150, 110, 74), width=4)
    d.line([(560, 0), (440, 900)], fill=(70, 52, 38), width=14)
    d.rectangle([0, 0, 1200, 120], fill=(244, 240, 233))
    return im


def sink():  # 洗面台のよごれ
    im, d = base(1200, 900, (238, 238, 236), (220, 220, 218))
    d.rounded_rectangle([160, 380, 1040, 820], 40, fill=(252, 252, 252), outline=(210, 210, 210), width=4)
    d.ellipse([360, 470, 840, 740], fill=(236, 240, 242), outline=(205, 210, 212), width=4)
    d.rounded_rectangle([570, 300, 630, 470], 20, fill=(190, 194, 198))
    d.rounded_rectangle([540, 290, 700, 330], 16, fill=(170, 174, 178))
    for x, y in [(470, 600), (520, 640), (700, 590)]:
        d.ellipse([x, y, x + 34, y + 22], fill=(196, 188, 170))
    return im


def switch():  # スイッチの向き
    im, d = base(900, 1200, (240, 236, 228), (222, 216, 206))
    d.rounded_rectangle([300, 420, 600, 820], 26, fill=(252, 252, 250), outline=(205, 200, 192), width=4)
    d.rounded_rectangle([370, 480, 530, 760], 16, fill=(244, 244, 242), outline=(210, 206, 198), width=3)
    d.line([(370, 620), (530, 640)], fill=(200, 196, 188), width=4)
    return im


def ceiling():  # 天井の照明の穴
    im, d = base(1200, 900, (214, 210, 204), (238, 234, 228))
    for x in (300, 600, 900):
        d.ellipse([x - 60, 330, x + 60, 450], fill=(70, 58, 48))
        d.ellipse([x - 40, 350, x + 40, 430], fill=(160, 120, 80))
        d.line([(x, 390), (x - 40 + (x % 7) * 6, 640)], fill=(40, 40, 40), width=6)
    for x in (520, 680):
        d.ellipse([x - 22, 640, x + 22, 684], fill=(232, 230, 226), outline=(190, 186, 180), width=4)
    return im


def door():  # 建具の調整
    im, d = base(900, 1200, (236, 232, 224), (220, 214, 204))
    d.rectangle([210, 120, 690, 1120], fill=(210, 176, 132), outline=(180, 146, 104), width=6)
    d.rectangle([250, 160, 650, 1080], outline=(196, 160, 116), width=3)
    d.rounded_rectangle([590, 620, 640, 700], 10, fill=(120, 120, 124))
    d.polygon([(210, 120), (240, 120), (232, 1120), (210, 1120)], fill=(150, 120, 90))
    return im


def window():  # 窓まわりのコーキング
    im, d = base(1200, 900, (238, 236, 232), (224, 220, 214))
    d.rectangle([220, 140, 980, 760], fill=(200, 222, 236), outline=(130, 130, 134), width=18)
    d.line([(600, 140), (600, 760)], fill=(130, 130, 134), width=14)
    d.line([(220, 772), (980, 772)], fill=(250, 250, 250), width=10)
    d.line([(640, 772), (760, 772)], fill=(150, 140, 128), width=10)
    return im


def stairs():  # 階段のきず
    im, d = base(1200, 900, (234, 228, 218), (216, 208, 196))
    for i in range(6):
        y = 120 + i * 130
        d.rectangle([140 + i * 90, y, 1100, y + 26], fill=(186, 146, 104))
        d.rectangle([140 + i * 90, y + 26, 1100, y + 130], fill=(246, 242, 236))
    d.line([(700, 528), (780, 534)], fill=(110, 80, 56), width=5)
    return im


def main(out):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    for i, fn in enumerate([wall_peel, floor_gap, sink, switch, ceiling, door, window, stairs], 1):
        im = tag(fn().filter(ImageFilter.GaussianBlur(0.6)))
        im.save(out / f"sample{i:02d}.jpg", quality=88)
    print(f"サンプル写真を作りました: {out}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "video/samples")
