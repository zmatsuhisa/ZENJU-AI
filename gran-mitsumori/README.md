# 見積依頼 一元管理（gran-mitsumori）— グランOS

設計士・監督が商社・メーカーへ出す見積依頼（実行予算の一括見積は除く）を、共用の窓口アドレスから送り、返信を窓口に集めて元の依頼へ自動で紐付け、担当者へ知らせるアプリ。

**いまの段階: Step 0（設計の固定）**。画面・送受信はまだない。

| ファイル | 中身 |
|---|---|
| `REQUIREMENTS.md` | 要件（匿名化版。業務ルールの正） |
| `docs/DESIGN.md` | 設計（版ツリー・マッチングの優先順位・状態遷移・権限） |
| `prisma/schema.prisma` | データベースの形 |
| `ASSUMPTIONS.md` | 要件書に無くて仮定したこと |

## スキーマの確認

```bash
npm install
DATABASE_URL=postgresql://user:pass@localhost:5432/mitsumori npx prisma validate
```

## 守ること

- 施主名・住所・金額・図面・実在の宛先アドレスをリポジトリに入れない（物件は記号、宛先は example）
- 開発中はメールを外へ送らない（Mailpit 止まり。本番送信は `MAIL_SEND_ENABLED=true` のときだけ）
- 有料の API・サービスを使わない
