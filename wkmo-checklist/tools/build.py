"""src/page.html に CSS とチェック項目データを埋め込み、公開用の1ファイル dist/index.html を作る。
使い方: python3 tools/build.py （wkmo-checklist フォルダで実行）"""
import json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
page = (root/'src/page.html').read_text(encoding='utf-8')
css = (root/'src/gran-os-base.css').read_text(encoding='utf-8')
data = json.loads((root/'data/data.json').read_text(encoding='utf-8'))
out = page.replace('__BASE_CSS__', css).replace('__DATA__', json.dumps(data, ensure_ascii=False).replace('<', '\\u003c'))
(root/'dist').mkdir(exist_ok=True)
(root/'dist/index.html').write_text(out, encoding='utf-8')
print('dist/index.html を作りました', len(out), 'bytes')
