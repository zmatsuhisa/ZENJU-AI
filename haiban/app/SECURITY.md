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
`default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'`

外部に出られるのは Google Fonts（書体の取得のみ・仕様書の中身は含まない）だけ。

## 部品の出どころ
- pdf.js 3.11.174：npm `pdfjs-dist@3.11.174` の tarball。npm 公式の integrity（sha512-TdTZPf1t…）と一致を確認。cdnjs 版とも同一。
- SheetJS 0.20.3：公式 `cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`（sha256 8dc73fc3b00203e72d176e85b50938627c7b086e607c682e8d3c22c02bb99fe8）。
- 公開の都合で、両ファイル中の生の制御文字（0x01–0x1F）を同じ意味の `\uXXXX` 表記に置き換えている（動作は同一、5件の仕様書で結果一致を確認）。

## 残るリスク（運用で対処）
- 判定の見落とし・取り違え（表の形の違い、仕様書の書き間違い、2026/12/04 以降の見本帳の変更）→ 発注前に人が現品見本で確認する。
- 画面・コピーした文章・スクリーンショットは通常の顧客資料と同じ扱いにする。
- 使うPCのブラウザ拡張機能は、出どころの確かなものだけにする（拡張機能はページの中身を読める）。
- 部品の更新：年1回、または弱点の公表時に新しい版へ差し替え、本書の照合手順をやり直す。
