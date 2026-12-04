# フロアタイル廃番 → 代替候補（サンゲツ 23-26 → 26-29）

アプリ「仕様書のクロス表から廃番品を拾い出し、代替品を提案する」ための基礎データと調査結果。

## 中身
- `フロアタイル廃番_代替候補一覧.xlsx` … 廃番178品番それぞれに新見本帳の候補3点（写真付き）。※分類ごとに色分け
- `site/` … 写真付きの閲覧ページ（index.html + data.json + 画像パック img0〜2.json）
- `data/discontinued_list_23-26.json` … 廃番予定品番リスト（2026年8月版）の全178品番と※注記
- `data/discontinued_candidates.json` … 廃番品番ごとの柄名・サイズ・公式の継続先・候補3点（根拠、色差つき）
- `data/sangetsu_floortile_2026-2029.json` … 新見本帳「2026-2029 FLOOR TILE」523品番の柄名・シリーズ・説明・価格・サイズ・写真URL
- `data/old_new_lookup_raw.json` … サンゲツ「新旧品番対照検索」の照会結果（2026-12-04）
- `scripts/` … 抽出・照合に使ったスクリプト（パスは作業環境のもの）

## 候補の選び方
柄名の一致（色差が小さいほど加点）、樹種・素材のキーワード、シリーズ、サイズ、チップ写真の平均色（Lab色差）と濃淡で点数化し、上位3点を採用。
色差の目安：8以下ほぼ同色、20超は色違い。最終決定は現品見本で確認すること。

## 出典
- サンゲツ「23-26 フロアタイル 廃番予定品番」2026年8月
- サンゲツ 新旧品番対照検索 https://sangetsu.my.salesforce-sites.com/sscp
- 2023-2026 フロアタイル PDFカタログ https://www.sangetsu.co.jp/pdfdownload/old/floortile23/
- 2026-2029 FLOOR TILE 発刊のお知らせ https://www.sangetsu.co.jp/information/detail/20261106144159.html
