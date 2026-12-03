# obsidian-vault — Obsidian 保管庫

このフォルダ（`obsidian-vault/`）を **Obsidian の保管庫（Vault）** として開く。Claude Code は Obsidian 公式スキル
（`obsidian@obsidian-skills`、リポジトリ直下の `.claude/settings.json` で自動有効化）を使ってノートを読み書きする。

> **リポジトリ全体の決まり（`../CLAUDE.md`）がここにも適用される。** お客様の資料・施主名・住所・金額はノートにも書かない（このフォルダも GitHub に上がる）。

## フォルダ構成
- `Home.md` … 入口ノート（ダッシュボード）
- `Inbox/` … とりあえずのメモ・クリップ置き場。Web 記事は defuddle で Markdown 化してここへ
- `Notes/` … 整理済みのノート
- `Templates/` … テンプレート（新規ノートはここの形式に合わせる）
- `ノート一覧.base` … Obsidian Bases による一覧ビュー
- `連携マップ.canvas` … 連携構成図（JSON Canvas）
- `docs/` … セットアップ手順など（`docs/Obsidian連携ガイド.md`）

## 書き方のルール
- Obsidian Flavored Markdown（obsidian-markdown スキル）で書く。ノート間リンクは `[[ノート名]]`
- 新規ノートには必ずフロントマター（`created`, `tags`, `status`）を付ける。`status` は `inbox` / `active` / `done`
- 日本語のファイル名で可。`/ \ : * ? " < > |` は使わない
- 既存ノートを消す・上書きする前は確認する

## 使えるスキル
| スキル | 用途 |
|---|---|
| obsidian-markdown | `.md` ノートの作成・編集（wikilink, callout, properties） |
| obsidian-bases | `.base`（データベース風ビュー） |
| json-canvas | `.canvas`（ホワイトボード・図） |
| obsidian-cli | 起動中の Obsidian デスクトップを `obsidian` コマンドで操作（PC ローカルのみ） |
| obsidian-headless | `ob` コマンドで Sync / Publish（アプリ不要、クラウドでも可） |
| defuddle | Web ページを綺麗な Markdown に変換 |
| knap | JSON / CSV からテンプレートでノートを一括生成 |
