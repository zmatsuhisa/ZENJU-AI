"""是正写真しわけを「1つの HTML ファイル」にまとめる（サーバーなしで、スマホでもそのまま開ける版）。

使い方: python3 scripts/build_single_html.py <出力ファイル.html>
- 画面（index.html）・CSS・部品（public/js）を1つのファイルに入れる
- ライブラリは使っていないので、外から読むのは書体（Google Fonts）だけ。写真はどこへも送らない
- 使い方の動画（videos/）と pdf.js（vendor/）は、出力した HTML のとなりに置く（HTML と一緒に配る）
- PDFの図面は、ファイルを直接開いた（file://）ときは読めない。社内の掲示ページなど http で開くと読める（画像の図面はどちらでも読める）
"""
import base64
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PUB = ROOT / "public"
# 依存される側から順に並べる
ORDER = ["trades.js", "layout.js", "exif.js", "pdf.js", "plans.js", "session.js", "app.js"]


def replace_once(s: str, old: str, new: str) -> str:
    if s.count(old) != 1:
        raise SystemExit(f"書き換え先が1か所に決まりません: {old[:60]}")
    return s.replace(old, new)


def module(name: str) -> str:
    src = (PUB / "js" / name).read_text(encoding="utf-8")
    src = re.sub(r"^import\s*\{[^}]*\}\s*from\s*'\./[^']+';\s*$\n?", "", src, flags=re.M)
    src = re.sub(r"^export\s+", "", src, flags=re.M)
    if re.search(r"^\s*(import|export)\b", src, re.M):
        raise SystemExit(f"{name}: まとめられない import/export が残っています")
    return f"// ---- {name} ----\n{src}"


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    out = Path(sys.argv[1])
    html = (PUB / "index.html").read_text(encoding="utf-8")
    css = (PUB / "gran-os-base.css").read_text(encoding="utf-8") + "\n" + (PUB / "app.css").read_text(encoding="utf-8")
    js = "\n".join(module(n) for n in ORDER)
    logo = base64.b64encode((PUB / "logo.svg").read_bytes()).decode()
    html = replace_once(html, '<link rel="stylesheet" href="gran-os-base.css">\n  <link rel="stylesheet" href="app.css">',
                        f"<style>\n{css}\n</style>")
    html = replace_once(html, '<script type="module" src="js/app.js"></script>',
                        "<script type=\"module\">\n" + js.replace("</script", "<\\/script") + "\n</script>")
    html = replace_once(html, 'href="logo.svg"', f'href="data:image/svg+xml;base64,{logo}"')
    html = replace_once(html, '  <link rel="icon" type="image/png" sizes="32x32" href="favicon-32.png">\n', "")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html, encoding="utf-8")
    # 使い方の動画は、HTML のとなりの videos/ フォルダに置く（HTML と一緒に配る）
    # 使い方の動画（videos/）と、PDFの図面を絵にする pdf.js（vendor/）は、HTML のとなりに置く
    import shutil
    for sub in ["videos", "vendor"]:
        src = PUB / sub
        if src.is_dir():
            shutil.copytree(src, out.parent / sub, dirs_exist_ok=True)
    print(f"できました: {out}（{out.stat().st_size // 1024} KB）")


if __name__ == "__main__":
    main()
