"""是正写真しわけを claude.ai の Artifact（スマホでも開ける版）用の1ファイルにする。

使い方: python3 scripts/build_artifact.py <出力ファイル.html>
- build_single_html.py と同じく、CSS と部品（public/js）を1つのファイルに入れる
- <!doctype>・<head>・<body> は公開のときに付くので、中身だけにする
- PDF の保存は Artifact の downloads を使う（公開するときに capabilities: {downloads: true} を付ける）
"""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_single_html import PUB, ORDER, module  # noqa: E402


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    out = Path(sys.argv[1])
    html = (PUB / "index.html").read_text(encoding="utf-8")
    fonts = re.search(r'<link rel="stylesheet" href="(https://fonts\.googleapis\.com/[^"]+)">', html).group(1)
    body = re.search(r"<body>\n(.*)</body>", html, re.S).group(1)
    body = body.replace('<script type="module" src="js/app.js"></script>', "")
    css = (PUB / "gran-os-base.css").read_text(encoding="utf-8") + "\n" + (PUB / "app.css").read_text(encoding="utf-8")
    # 上部バーはスマホの上の帯（時計など）の下に止める
    css += "\n.topbar { top: env(safe-area-inset-top, 0px); }\n"
    js = "\n".join(module(n) for n in ORDER)
    page = (
        "<title>是正写真しわけ</title>\n"
        '<meta name="theme-color" content="#F6AB00">\n'
        '<link rel="preconnect" href="https://fonts.googleapis.com">\n'
        '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n'
        f'<link rel="stylesheet" href="{fonts}">\n'
        f"<style>\n{css}\n</style>\n"
        f"{body.rstrip()}\n"
        '<script type="module">\n' + js.replace("</script", "<\\/script") + "\n</script>\n"
    )
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(page, encoding="utf-8")
    print(f"できました: {out}（{out.stat().st_size // 1024} KB）")


if __name__ == "__main__":
    main()
