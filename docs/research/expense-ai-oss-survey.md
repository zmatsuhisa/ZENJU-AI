# 経費精算AIアプリ 調査メモ：オープンソースと類似製品

調査日：2026-12-08　／　GitHubの★数・最終更新日は調査日時点の値

## 結論（先に要点）

- **「領収書を読む → 項目を構造化 → 勘定科目を判定 → 精算データ化」までを1本でこなすOSSはほぼない。** ほとんどが「文書管理＋AIタグ付け」か「家計簿＋OCR」のどちらか。
- 読み取りは、昔ながらのOCR（Tesseractなど）から**画像を理解するAI（Vision LLM）に直接JSONを出させる方式**へ移っている。paperless-gpt、Receipt Wrangler、ReceiptHero はどれもこの方式。
- 日本向けには **電子帳簿保存法（電帳法）・インボイス制度（登録番号T+13桁）** への対応が要る。OSSはここが空白なので、自作するなら差別化しやすい。
- 商用SaaS（TOKIUM、バクラク、マネーフォワード、Expensify、Ramp など）は「OCR＋人の確認」または「法人カード明細との自動突き合わせ」で精度を補っている。

---

## 1. オープンソース（そのまま使える／参考になる）

| プロジェクト | ★ | ライセンス | 最終更新 | 何ができるか |
|---|---|---|---|---|
| [paperless-ngx](https://github.com/paperless-ngx/paperless-ngx) | 49,055 | GPL-3.0 | 2026-12 | スキャン文書の保管・OCR・全文検索。経費アプリではなく「土台」 |
| [paperless-ai](https://github.com/clusterzx/paperless-ai) | 6,220 | MIT | 2026-12 | paperless-ngx にAIで自動タグ付け・分類を追加 |
| [paperless-gpt](https://github.com/icereed/paperless-gpt) | 2,880 | MIT | 2026-12 | Vision LLMでOCRし、タイトル・タグ・書類種別を提案 |
| [ezBookkeeping](https://github.com/mayswind/ezbookkeeping) | 6,235 | MIT | 2026-12 | セルフホスト家計簿。AIによる領収書読み取り付き（Go製） |
| [Receipt Wrangler](https://github.com/Receipt-Wrangler/receipt-wrangler) | 304 | — | 2026-12 | 領収書管理・割り勘。メール取り込み、OpenAI／Gemini／Ollama連携 |
| [ReceiptHero](https://github.com/Nutlope/receipthero) | 396 | MIT | 2026-10 | Next.js製の小さなデモ。Vision LLMで読み取り → 一覧表示 |
| [invoice2data](https://github.com/invoice-x/invoice2data) | 2,266 | MIT | 2026-12 | PDF請求書から、テンプレート（正規表現）で項目を抜き出す |
| [Firefly III](https://github.com/firefly-iii/firefly-iii) | 25,428 | AGPL-3.0 | 2026-12 | 個人向け会計。paperless＋n8n＋AIと組み合わせる例が多い |
| [BudgetLens](https://github.com/1oannis/budget-lens) | 20 | GPL-3.0 | 2025-07 | セルフホストの領収書スキャナ（更新が止まり気味） |

### プレビュー画像

**paperless-ngx**（文書管理の土台）
![paperless-ngx](https://opengraph.githubassets.com/1/paperless-ngx/paperless-ngx)

**paperless-gpt**（Vision LLMで読み取り）
![paperless-gpt](https://opengraph.githubassets.com/1/icereed/paperless-gpt)

**paperless-ai**
![paperless-ai](https://opengraph.githubassets.com/1/clusterzx/paperless-ai)

**ezBookkeeping**（AIで領収書を読み取れる家計簿）
![ezbookkeeping](https://opengraph.githubassets.com/1/mayswind/ezbookkeeping)

**Receipt Wrangler**
![receipt-wrangler](https://opengraph.githubassets.com/1/Receipt-Wrangler/receipt-wrangler)

**ReceiptHero**（最小構成の参考実装）
![receipthero](https://opengraph.githubassets.com/1/Nutlope/receipthero)

### 自作の参考になるポイント
- **ReceiptHero**：「画像 → LLM → JSON」の最小構成。PoC（試作）の雛形にちょうどいい。
- **paperless-gpt**：OCRの出どころを切り替えられる作り（LLM／Google Document AI／Azure）。Issue #792 で「画像を縮小しすぎると読めなくなる」と報告されており、**レシート画像の解像度に注意**。
- **Receipt Wrangler**：メール取り込み・複数ユーザー・グループといった業務寄りの機能の参考になる。

---

## 2. 読み取りエンジン（部品）

| 部品 | ★ | 特徴 |
|---|---|---|
| Vision LLM（Claude、GPT、Gemini、ローカルなら Ollama＋Qwen-VL など） | — | 画像から直接JSONを出せる。日本語の手書きやかすれた印字にも強い。いまの主流 |
| [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR)（Apache-2.0） | 93,964 | 高精度なOSSのOCR。日本語にも対応し、表や構造の解析も可能 |
| [YomiToku](https://github.com/kotaro-kinoshita/yomitoku) | 1,723 | 日本語特化の文書解析。**非商用ライセンス（商用は別契約）なので要確認** |
| [Docling](https://github.com/docling-project/docling)（MIT） | 71,595 | PDFや画像をAIで扱いやすい形に変換する。請求書PDFの前処理向き |

![PaddleOCR](https://opengraph.githubassets.com/1/PaddlePaddle/PaddleOCR)

---

## 3. 商用製品（類似サービス）

### 国内
| 製品 | 読み取り方式・特徴 |
|---|---|
| **TOKIUM経費精算** | スマホで撮影 → **AI-OCRの結果をオペレーターが確認・代行入力**。原本の回収・保管も代行。電帳法対応 |
| **バクラク経費精算** | AI-OCRで高速に自動入力、電帳法対応。料金は33,000円〜（kakaku.com掲載） |
| **マネーフォワード クラウド経費** | AI-OCR、カード明細の自動取り込み。月6,578円〜（年払いなら月4,928円相当） |
| **楽楽精算／freee支出管理／SAP Concur** | AI-OCR対応。freeeは申請内容のAIチェック付き |
| **ジュガール経費精算** | 月330円/ユーザーの低価格帯 |

### 海外
| 製品 | 特徴 |
|---|---|
| **Expensify（SmartScan）** | 撮影すると加盟店名・日付・金額を抽出。AI「Concierge」が勘定科目の自動分類、重複の検知、レポートの自動提出まで行う |
| **Ramp** | 法人カードの利用明細と領収書をAIで自動突き合わせ。リマインドで領収書の提出率が80%→95%（ベンダー発表） |
| **Brex** | カード取引に対して領収書やメモをAIで自動生成 |
| **BILL Spend & Expense** | 領収書の取り込み、カード明細との自動照合 |

> 注：海外製品の比較記事はベンダー自身が書いたものが多く、自社に有利な内容になりがち。

---

## 4. 自作するときの構成案（たたき台）

```
[スマホ撮影 / メール転送 / PDF]
        │
        ▼
  前処理（傾き補正・解像度確保）
        │
        ▼
  Vision LLM で抽出 → JSON
  { 日付, 支払先, 金額, 税率別内訳, インボイス登録番号, 品目 }
        │
        ├─ 登録番号を国税庁の適格請求書発行事業者公表サイトAPIで照合
        ├─ 勘定科目を推定（過去の仕訳から学習・ルール）
        ├─ 重複・規程違反のチェック（金額上限、休日利用など）
        ▼
  確認画面（信頼度が低い項目だけ人が確認）
        │
        ▼
  会計ソフトへ出力（freee / MFクラウド / 弥生 のCSV・API）
  ＋ 電帳法の要件に沿った保存（タイムスタンプ・検索項目）
```

**差別化できるところ**：インボイス番号の自動照合、電帳法に沿った保存、自社の経費規程に合わせたAIチェック。

---

## 5. 似た事象・関連分野

- **請求書の受け取り処理（AP自動化）**：バクラク請求書、TOKIUMインボイス、invoice2data。経費精算とほぼ同じ技術。
- **名刺の読み取り**（Sansan、Eight）：「撮影 → OCR → 構造化 → 人が確認」という同じ流れの先行例。
- **家計簿アプリのレシート読み取り**（Zaim、マネーフォワード ME）：個人向け。品目単位まで読み取る。
- **IDP（インテリジェント文書処理）**：Google Document AI、Azure Document Intelligence（領収書専用のモデルあり）、AWS Textract（AnalyzeExpense）。
- **銀行・カード明細との突き合わせ**：Ramp、Brex のように「領収書を読む」より「明細から逆に領収書を探す」流れ。

---

## 出典
- https://github.com/icereed/paperless-gpt ／ https://github.com/icereed/paperless-gpt/issues/792
- https://euro-stack.com/solutions/receipt-wrangler
- https://www.androidauthority.com/self-hosted-receipt-tracker-3561738/
- https://dev.co/devops/open-source/ezbookkeeping
- https://www.sourcepulse.org/projects/19286913 （ReceiptHero）
- https://awesome.ecosyste.ms/projects/github.com%2Fy1d1r%2Fpyfacture
- https://iursevla.github.io/open-receipt-ocr/
- https://scribe.disroot.org/comment/8940975 （paperless＋n8n＋Firefly III）
- https://kakaku.com/saas/expenses/
- https://www.onamae.com/business/product/26553/ （TOKIUM）
- https://boxil.jp/mag/a9063/ （AI-OCR経費精算16選）
- https://hrmos.co/keihi/column/expense-ocr/
- https://atsoho.com/blog/accounting-expense-settlement-ai-tool-compare
- https://ramp.com/blog/brex-vs-expensify-vs-ramp
- https://use.expensify.com/blog/expensifys-ai-powered-expense-management-framework
- https://dev.to/owen_zhang_e9c74da15a9fed/expensify-review-2026-smartscan-is-best-in-class-but-read-the-pricing-first-3g09
- https://www.bill.com/blog/introducing-bill-spend-and-expense
