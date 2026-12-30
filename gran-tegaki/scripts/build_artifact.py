"""claude.ai の Artifact（スマホでも開ける版）用のフォルダを作る。

使い方: python3 scripts/build_artifact.py [出力フォルダ]   （先に npm install）
- public/ の画面をそのままコピーし、書き換えるのは index.html の先頭と js/pdfjs.js だけ
- pdf.js は jsDelivr から読む（部品を読むだけで、図面はどこにも送らない）
- 日本語の字の番号表（cMap）は 1つの JSON にまとめて同梱する（Artifact から他のサイトのデータは読めないため）
- 見本は sample.json だけを入れる（PDF は公開物に入れられない）
"""
import base64
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PUB = ROOT / "public"
VERSION = json.loads((ROOT / "node_modules/pdfjs-dist/package.json").read_text(encoding="utf-8"))["version"]
CDN = f"https://cdn.jsdelivr.net/npm/pdfjs-dist@{VERSION}/legacy/build/"
# 日本語の字の番号表の名前（Adobe-Japan1 の一式）
JA = re.compile(r"^(78|83pv|90|Add-|EUC-|Ext-|RKSJ-|NWP-|UniJIS|Adobe-Japan1-)|^(H|V|Hankaku|Hiragana|Katakana|Roman|WP-Symbol)$")
SEARCH = ("住宅の意匠図（平面図・立面図のPDF）を、手書きとマーカー着色の絵に変換する道具。PDFを選ぶと、壁・部屋・窓・外壁を読み取り、ペンの線、色えんぴつや水彩の塗り、"
          "家具・木・車を描き足した1枚の絵にする。描き方は5種類から選べて、部屋の名前や外壁の色、家具の場所を直し、画像やA3のPDFで保存できる。図面は端末の中だけで処理する。"
          "手書きパース風、スケッチ風間取り図、プレゼン図面、着彩図とも呼ばれる。")

PDFJS = f"""// pdf.js は大きいので、図面を選んだときに初めて読み込む。この版（Artifact）では部品だけを jsDelivr から読む（図面はどこにも送らない）
const CDN = '{CDN}';
let lib = null, maps = null;

/** 日本語の字の番号表。vendor/cmaps-ja.json に1つにまとめてある（1行に1つ） */
class Maps {{
  async fetch({{ name }}) {{
    maps ??= fetch(new URL('../vendor/cmaps-ja.json', import.meta.url)).then((r) => r.json()).then((L) => new Map(L.map((q) => [q.name, q.data])));
    const d = (await maps).get(name); if (!d) throw new Error(`字の番号表がありません（${{name}}）`);
    return {{ cMapData: Uint8Array.from(atob(d), (c) => c.charCodeAt(0)), isCompressed: true }};
  }}
}}

export async function openPdf(bytes) {{
  if (!lib) {{ // 別サイトの Worker は作れないので、PDF を開く処理は画面の中で動かす
    const [m, w] = await Promise.all([import(CDN + 'pdf.min.mjs'), import(CDN + 'pdf.worker.min.mjs')]); globalThis.pdfjsWorker = w; m.GlobalWorkerOptions.workerSrc = CDN + 'pdf.worker.min.mjs'; lib = m;
  }}
  const doc = await lib.getDocument({{ data: bytes, CMapReaderFactory: Maps, isEvalSupported: false, verbosity: 0 }}).promise;
  return {{ lib, doc }};
}}
"""


def replace_once(s: str, old: str, new: str) -> str:
    if s.count(old) != 1:
        raise SystemExit(f"書き換え先が1つに決まりません（{s.count(old)}か所）: {old[:60]}")
    return s.replace(old, new)


def main(out: Path) -> None:
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    for d in ["js", "fonts"]:
        shutil.copytree(PUB / d, out / d)
    for f in ["gran-os-base.css", "app.css", "sample/sample.json"]:
        (out / f).parent.mkdir(exist_ok=True)
        shutil.copy(PUB / f, out / f)
    (out / "js/pdfjs.js").write_text(PDFJS, encoding="utf-8")

    maps = [{"name": p.stem, "data": base64.b64encode(p.read_bytes()).decode()} for p in sorted((PUB / "vendor/cmaps").glob("*.bcmap")) if JA.search(p.stem)]
    if len(maps) < 60:
        raise SystemExit("cMap が足りません。先に npm install してください")
    (out / "vendor").mkdir()
    (out / "vendor/cmaps-ja.json").write_text("[\n" + ",\n".join(json.dumps(m) for m in maps) + "\n]\n", encoding="utf-8")
    shutil.copy(ROOT / "node_modules/pdfjs-dist/cmaps/LICENSE", out / "vendor/LICENSE-cmaps.txt")

    html = (PUB / "index.html").read_text(encoding="utf-8")
    html = replace_once(html, "<title>手書き図面｜グランOS</title>", f'<title>手書き図面</title>\n  <meta name="claude:search" content="{SEARCH}">')
    html = re.sub(r'\s*<link rel="icon"[^>]*>', "", html)
    html = replace_once(html, "<!doctype html>", "<!DOCTYPE html>")
    # claude.ai の「共有」「コメント」を、画面の見出しの中に置く
    html = replace_once(html, "</div>\n  </header>", "</div>\n    <span class=\"cl\"><claude-comment></claude-comment><claude-share></claude-share></span>\n  </header>")
    html = replace_once(html, "</head>", "  <style>:root{color-scheme:light} .cl{display:flex;gap:4px;align-items:center} @media(max-width:760px){.cl{order:2;margin-left:auto}}</style>\n</head>")
    (out / "index.html").write_text(html, encoding="utf-8")
    assert len(SEARCH) < 600

    files = sorted(p for p in out.rglob("*") if p.is_file())
    for p in files:
        print(f"{p.stat().st_size:>9} {p.relative_to(out)}")
    print(f"{len(files)} ファイル・{sum(p.stat().st_size for p in files) / 1e6:.2f}MB")


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / "dist-artifact")
