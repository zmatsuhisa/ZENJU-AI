---
created: 2026-12-03
tags: [docs, obsidian, claude]
status: active
---
# Obsidian × Claude 連携ガイド（2026年12月時点）

![[images/obsidian-banner.png]]

## 結論：いまの最新・公式の連携方法
Obsidian 公式の **Agent Skills プラグイン `obsidian@obsidian-skills`**（GitHub: `obsidianmd/obsidian-skills`）を使う。
MCP サーバーではなく「スキル」形式で、Claude 公式プラグインディレクトリにも登録されている。

![[images/連携マップ.png]]

## 導入済みの内容
- リポジトリ直下の `.claude/settings.json` … マーケットプレイス登録＋プラグイン自動有効化。
  このリポジトリで Claude Code を開くと、初回に「信頼しますか？」と聞かれるので許可すれば自動で入る
- `obsidian-vault/` … 保管庫本体（社内ツール `gran-shogo/` とは分けてある）
- `obsidian-vault/CLAUDE.md` … Vault の使い方ルール
- `Home.md` / `Inbox/` / `Notes/` / `Templates/` … Vault の骨組み
- `ノート一覧.base` … Bases の一覧ビュー（全ノート／未整理）
- `連携マップ.canvas` … 構成図（Obsidian で開くと編集可）

## 自分の PC で使う手順
1. Obsidian（v1.12 以降）をインストール
2. このリポジトリを clone し、`obsidian-vault` フォルダを「フォルダを保管庫として開く」で開く
3. **設定 → 一般 → コマンドラインインターフェース** を ON（`obsidian` コマンドが使えるようになる）
4. 設定 → コアプラグイン → **Bases** を ON
5. ターミナルで `obsidian-vault` フォルダに移動して `claude` を起動
   - 手動で入れる場合：
     ```sh
     claude plugin marketplace add obsidianmd/obsidian-skills
     claude plugin install obsidian@obsidian-skills
     ```
   - 更新：`claude plugin update obsidian@obsidian-skills`
6. claude.ai / デスクトップアプリでは「カスタマイズ → プラグイン」から **Obsidian** を追加（このアカウントでは追加済み）

## 含まれる 7 スキル
| スキル | できること |
|---|---|
| obsidian-markdown | wikilink・callout・プロパティ付きノート作成 |
| obsidian-bases | `.base` のテーブル／カード／カンバン |
| json-canvas | `.canvas` の図・マインドマップ |
| obsidian-cli | 起動中の Obsidian を操作（検索・バックリンク・タスク） |
| obsidian-headless | `ob` で Sync / Publish（アプリ不要・open beta） |
| defuddle | Web ページ → 綺麗な Markdown |
| knap | JSON / CSV → テンプレートで一括ノート生成 |

## スマホと同期したいとき（任意・Obsidian Sync 契約が必要）
```sh
npm install -g obsidian-headless   # Node.js 22+
ob login                           # 自分のターミナルで実行（パスワードは Claude に渡さない）
ob sync-setup --vault "ZENJU-AI" --path ./obsidian-vault
ob sync --path ./obsidian-vault
```
※ 同じ端末でデスクトップ版 Sync と Headless Sync を併用しないこと（競合する）。

## 頼み方の例
- 「この URL を Inbox にクリップして」→ defuddle で Markdown 化して保存
- 「Inbox を整理して Notes に移して」→ タグ・リンクを付けて整理
- 「今週のノートをカンバンで見たい」→ `.base` を作成
- 「このプロジェクトの関係図を canvas で」→ `.canvas` を作成

## 類似・代替の連携方法
| 方法 | 特徴 | 向いている人 |
|---|---|---|
| **Local REST API プラグイン + MCP** | コミュニティ製。Obsidian を起動したまま MCP 経由で操作 | Claude Desktop から MCP で触りたい |
| **mcp-obsidian（MarkusPfundstein 製）** | 定番の MCP サーバー。上記 REST API が必要 | MCP 派・既存構成がある |
| **Vault で Claude Code を直接起動** | 追加なし。ただのフォルダとして読み書き | 最小構成で試したい |
| **Claudian など Obsidian 内チャットプラグイン** | Obsidian 画面内で Claude と会話。手動インストール | アプリ内で完結したい |
| **Notion / Google Drive コネクタ** | Obsidian 以外のノート基盤 | チーム共有重視 |
