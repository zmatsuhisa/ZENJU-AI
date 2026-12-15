# 採点の結果を「数字だけ」にまとめる。Claude Code に渡してよいのはこの出力だけ。
# 使い方: python3 -I safe_report.py <DATA>
#   読むもの: <DATA>/<記号>/web.json・run.log（mk-e2e.cjs の出力）
#   書くもの: <DATA>/safe_report.json と safe_report.txt（同じ内容を画面にも出す）
# 入れないもの: 図面から読んだ文字（words）・画像・ファイル名・エラーの文面（施主名などが混ざることがあるため）
import json, pathlib, re, subprocess, sys
HERE = pathlib.Path(__file__).resolve().parent
DATA = pathlib.Path(sys.argv[1])
CASES = [c for c in ['hi', 'or', 'se', 'nu'] if (DATA / c / 'web.json').exists()]
JUDGE = ['ok', 'ng', 'wait', 'memo']
rep = {'cases': {}}
for c in CASES:
    pages = json.load(open(DATA / c / 'web.json', encoding='utf-8'))
    items = [i for p in pages for i in p['items']]
    log = (DATA / c / 'run.log').read_text(encoding='utf-8', errors='replace') if (DATA / c / 'run.log').exists() else ''
    m = re.search(r'^sec (\d+) errors (.*)$', log, re.M)
    rep['cases'][c] = {
        'pages': len(pages),
        'matched_pages': sum(1 for p in pages if p.get('ref') is not None),
        'items': len(items),
        'judge': {j: sum(1 for i in items if i['judge'] == j) for j in JUDGE},
        'others': sum(len(p['others']) for p in pages),
        'align_err_px': [p.get('ae') for p in pages if p.get('ae') is not None],
        'inliers': [p.get('inl') for p in pages if p.get('inl') is not None],
        'sec': int(m.group(1)) if m else None,
        'errors': ('なし' if m.group(2).strip() in ('[]', '') else 'あり（run.log は人が見る）') if m else None,
    }
# 正解表での採点（score_web.py の出力は記号と番号と数字だけ）
if len(CASES) == 4:
    out = subprocess.run([sys.executable, '-I', str(HERE / 'score_web.py'), str(DATA)], capture_output=True, text=True, encoding='utf-8')
    rep['score'] = [l for l in out.stdout.splitlines() if l.strip()]
else:
    rep['score'] = [f'正解表の4物件がそろっていません（あるもの: {", ".join(CASES) or "なし"}）']
txt = '\n'.join(rep['score'] + [
    f"{c}: {v['pages']}ページ（合う版あり {v['matched_pages']}）書き込み {v['items']}件 "
    f"反映あり {v['judge']['ok']} 未反映の疑い {v['judge']['ng']} 確認待ち {v['judge']['wait']} メモ {v['judge']['memo']} "
    f"指示外の変更 {v['others']} ／ {v['sec']}秒 エラー {v['errors']}"
    for c, v in rep['cases'].items()])
(DATA / 'safe_report.json').write_text(json.dumps(rep, ensure_ascii=False, indent=1), encoding='utf-8')
(DATA / 'safe_report.txt').write_text(txt + '\n', encoding='utf-8')
print(txt)
