# フロアタイル廃番チェック：セキュリティの考え方と対策

## 守るもの
お客様の仕様書（施主名・部屋名・仕様）。アプリ本体には顧客情報を一切含めない。

## 仕様書の扱い
- ブラウザの中だけで読み取り・判定する。サーバーへの送信、保存（localStorage 等）、AIへの送信はしない。
- ページを閉じる・開き直すと中身は消える。

## 実施済みの対策
| # | 脅威 | 対策 |
|---|---|---|
| 1 | 外部CDNの改ざん（サプライチェーン攻撃） | 読み取り部品（SheetJS・pdf.js）をアプリ内に同梱し、外部から取得しない |
| 2 | 同梱部品そのものの改ざん | 公式配布物と照合して同梱（下記「部品の出どころ」） |
| 3 | 部品に悪いコードが入っていた場合の持ち出し | CSP（Content-Security-Policy）で通信先を自分自身に限定。fetch・画像・sendBeacon による外部送信が遮断されることを実験で確認 |
| 4 | 細工されたExcel（SheetJS の既知の弱点 CVE-2023-30533 / CVE-2024-22363） | SheetJS を 0.18.5 → 0.20.3 に更新 |
| 5 | 細工されたPDF（pdf.js の既知の弱点 CVE-2024-4367） | `isEvalSupported:false` で該当経路を無効化。CSP で `unsafe-eval` も不許可 |
| 6 | 想定外のファイル・巨大ファイル | 拡張子（xlsx/xlsm/xls/pdf）と 30MB の上限 |
| 7 | 参照元の漏れ | `referrer: no-referrer`（リンク先に URL を渡さない） |

### CSP の中身
`default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self' blob:; base-uri 'none'; form-action 'none'; object-src 'none'; frame-src 'none'; worker-src 'self'`

外部に出られるのは Google Fonts（書体の取得のみ・仕様書の中身は含まない）だけ。
文字認識のために `wasm-unsafe-eval`（同梱の WebAssembly の実行）、`worker-src 'self'`（同梱の作業スクリプト）、`connect-src blob:`（ブラウザ内で作った学習データの受け渡し）を許可している。いずれも外部との通信は増えない。

## 文字認識（文字情報のないPDF）
- 「Microsoft Print to PDF」やスキャンのPDFは文字の情報がないため、ページを画像にして tesseract.js で文字認識する。処理はすべてブラウザ内。
- 表の罫線を見つけて消してから認識し、見出し行の「仕様」の並び（仕様→メーカー→色→仕様）で床の列を決め、罫線で行を分ける。
- 品番がありそうな行はセルを切り出して読み直し、仕様書の切り抜き画像を結果に添えて人が見比べられるようにしている。
- 読み違い（1S→IS、O→0 など）は品番の形の部分だけ補正する。

## 部品の出どころ
- pdf.js 3.11.174：npm `pdfjs-dist@3.11.174` の tarball。npm 公式の integrity（sha512-TdTZPf1t…）と一致を確認。cdnjs 版とも同一。
- SheetJS 0.20.3：公式 `cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`（sha256 8dc73fc3b00203e72d176e85b50938627c7b086e607c682e8d3c22c02bb99fe8）。
- 公開の都合で、両ファイル中の生の制御文字（0x01–0x1F）を同じ意味の `\uXXXX` 表記に置き換えている（動作は同一、5件の仕様書で結果一致を確認）。

- tesseract.js 5.1.1 ／ tesseract.js-core 5.1.x ／ 日本語学習データ @tesseract.js-data/jpn 4.0.0_best_int：npm からインストール（npm が配布元の integrity を検証）。学習データは配信の都合で base64 の JSON にして同梱し、読み込み時に SHA-256（2b63ebfb…）を照合する。

## 残るリスク（運用で対処）
- 文字認識の読み違い → 結果に添えた仕様書の切り抜きと見比べる。
- 判定の見落とし・取り違え（表の形の違い、仕様書の書き間違い、2026/12/04 以降の見本帳の変更）→ 発注前に人が現品見本で確認する。
- 画面・コピーした文章・スクリーンショットは通常の顧客資料と同じ扱いにする。
- 使うPCのブラウザ拡張機能は、出どころの確かなものだけにする（拡張機能はページの中身を読める）。
- 部品の更新：年1回、または弱点の公表時に新しい版へ差し替え、本書の照合手順をやり直す。
