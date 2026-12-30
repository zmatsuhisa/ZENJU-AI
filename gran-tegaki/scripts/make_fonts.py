"""手書きの書体を、使う字だけに絞って public/fonts に置く（1回だけ使う道具。ふだんは要らない）。

使い方: pip install fonttools brotli
        python3 scripts/make_fonts.py <Yomogi-Regular.ttf> <ArchitectsDaughter-Regular.ttf>
- 日本語：Yomogi（かな・記号・JIS第1水準の漢字・図面でよく使う字）
- 英数字：Architects Daughter
どちらも SIL Open Font License。もとのファイルは https://fonts.google.com/ から取れる。
"""
import sys
from pathlib import Path

from fontTools import subset

OUT = Path(__file__).resolve().parent.parent / "public" / "fonts"
EXTRA = "框楢檜樋庇廊笠桧栂欅杮鋲蹴葺塀雫畳椅柾杢梁桁棟垂簾襖障屏閂閾鴨敷梯﨑髙①②③④⑤⑥⑦⑧⑨⑩㎡㎜㎝℃±×÷→←↑↓△▽▲▼○●◎□■◇◆※〜～ー−–—‐・、。「」（）［］【】／：；％＋＝－"


def jis1() -> str:
    out = []
    for ku in range(1, 48):
        for ten in range(1, 95):
            try:
                out.append(bytes([ku + 0xA0, ten + 0xA0]).decode("euc_jp"))
            except UnicodeDecodeError:
                pass
    return "".join(out)


def make(src: str, name: str, text: str | None) -> None:
    o = subset.Options()
    o.flavor, o.hinting, o.desubroutinize, o.name_IDs, o.notdef_outline = "woff2", False, True, ["*"], True
    o.layout_features = ["kern", "palt", "vert"]
    f = subset.load_font(src, o)
    s = subset.Subsetter(o)
    s.populate(text=text) if text else s.populate(unicodes=list(f.getBestCmap()))
    s.subset(f)
    subset.save_font(f, str(OUT / name), o)
    print(name, (OUT / name).stat().st_size, "bytes")


if __name__ == "__main__":
    ascii_ = "".join(chr(c) for c in range(0x20, 0x7F)) + "".join(chr(c) for c in range(0xFF61, 0xFFA0))
    make(sys.argv[1], "Yomogi-JIS1.woff2", ascii_ + jis1() + EXTRA)
    make(sys.argv[2], "ArchitectsDaughter.woff2", None)
