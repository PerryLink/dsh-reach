<div align="center">

# dsh-reach

**DeepSeek Harness 向けマルチチャネル IM 承認＆リモート制御ブリッジ：全ワークスペースの承認・質問カードをチャットへ配信し遠隔応答**

現在バージョン `v0.3.0` · `Frozen` · `DSH >=0.2.0-0 <0.5.0-0` · `Node ^22.19.0 || ^24.22.3 || >=26.13.1` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · **日本語** · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

> **メンテナンス状況（Frozen）**：`2026-10-05` をもって新機能追加を凍結し、互換性と不具合修正のみ継続しています（`0.4.1-alpha.1` 対応済み）。新規導入には統合後の `dsh-phone-inbox` をご検討ください。

## 課題と位置づけ

離席中に DSH セッションが承認カードや質問カードで停止すると処理が進みません。`dsh-reach` は全ワークスペースの `approval/request` と `user-questions/request` を監視し、安定した `#token` と `P{n}` 番号付きで WeChat iLink・Telegram・Feishu および `0.3.0` 統合アダプター（Slack/Discord/WeCom/DingTalk）へミラー送信し、チャットから `1`/`2` や `/rp`・`/rq` で即座に応答できます。

- **クロスセッション承認ミラー**：GUI と IM の先着応答が一貫して勝つ設計で、`P1=1 P2=2` や `P1=Q1=2` の一括応答、任意の決定コード `authCode`（`:<code>`）に対応。
- **Fail-Closed ペアリング＆ブルートフォース保護**：既定で全員未認可。`allowFrom` が空の場合はログ・設定画面のワンタイムコード送信でのみオーナー登録でき、`crypto.timingSafeEqual` と 5 回失敗 / 5 分ロックアウトを備えます。
- **セッションコンソール＆オープン配信サービス**：`/status`・`/silent`・`/tasks`・`/enter`・`/stop` コマンド、`reach_send` ツール、`ctx.reachChannels` レジストリ、任意のループバック専用 `POST /reach/api/push` を提供。

## アーキテクチャとデータフロー

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-reach-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-reach-flow-v5-light.svg">
  <img alt="dsh-reach マルチチャネル IM 承認ブリッジ構成図" src="docs/assets/dsh-reach-flow-v5-light.svg" width="100%">
</picture>

1. **ホストイベント監視層**：非干渉の `ctx.on()`（すべて `next()` へ委譲）で承認・質問イベントを取得し、`#token` と `P{n}` 付きカードへ整形します。
2. **認証＆レート制御層**：受信ごとに `allowFrom` またはペアリング済み状態（ロックアウト付き）と任意 `authCode` を検証し、送信は `maxQueue`・`sendBudget`・`windowSec`・`digestSec` で制御します。
3. **ネイティブ応答＆制御層**：解析結果をネイティブ pending waterfall へ書き戻し、チャットコマンドで対象セッションを制御、**Settings → Plugins → IM Bridge** で QR 再読込やログアウトを行えます。

## 3 分クイックスタート

### 1. プラグインをインストール

```bash
dsh plugin --profile web add dsh-reach
```

インストール後、DSH を再起動して `cordis.patch.yml` を反映させます。

### 2. ペアリングしてカードに応答

**Settings → Plugins → IM Bridge** で QR スキャンまたはトークンを設定し、ログ／設定画面のワンタイムペアリングコードを送信して紐づけます。カード受信後は以下のように返信します：

```text
1
P1=1 P2=2
/rp
/rq
```

## コマンドと機能一覧

| サーフェス | 種別 | 役割 |
| :--- | :--- | :--- |
| `1` / `2` / `P1=1` | カード返信 | 保留中の承認・質問カードを承認・拒否・回答（一括番号対応） |
| `/rp` / `/rq` | チャットコマンド | 保留中の承認カード／質問カードをすべて拒否 |
| `/status` / `/tasks` / `/history` | チャットコマンド | ブリッジ状態、バックグラウンドタスク、直近履歴を表示 |
| `/silent` / `/notify` / `/enter` / `/stop` | チャットコマンド | サイレント切替、対象セッション切替、実行停止 |
| `reach_send` | ツール | 能動的テキスト通知（パス検証済み `filePath` はテキスト追記のみ、アップロードなし） |
| `POST /reach/api/push` | HTTP ルート | `pushToken` 非空時のみ有効（ループバック専用＋ Bearer トークン＋ 64 KiB 上限） |
| **Settings → Plugins → IM Bridge** | Web UI | チャネル状態、保留数、スイッチ、許可リスト、QR 再読込／ログアウト |

## 設定

全 16 項目は Schemastery で検証されます（不正値はロード時に即エラー）：

| キー | 既定値 | 説明 |
| :--- | :--- | :--- |
| `crossSessionNotify` | `true` | 全ワークスペース／セッションの承認・質問カードを配信する総スイッチ |
| `notifyTaskEvents` | `false` | バックグラウンドタスク完了・エラー通知を配信 |
| `cardTimeoutSec` | `1800` | カードのソフトタイムアウト秒数（`0` は無期限待機） |
| `approvalOnTimeout` | `delegate` | タイムアウト時の方針：`delegate`（GUI 委譲）／`reject`／`wait` |
| `textChunkLimit` | `4000` | 長文返信を分割する 1 メッセージあたりの最大文字数 |
| `silent` | `false` | 最終応答のみ配信し途中ステップのストリーミングを抑制 |
| `cwd` | `""` | IM から新規セッション作成時の既定作業ディレクトリ（空ならホスト cwd） |
| `baseUrl` | iLink 既定値 | WeChat iLink ゲートウェイ URL（`cdnBaseUrl` / `botType` と併用） |
| `allowFrom` | `[]` | 送信者許可リスト（永続リストと統合、空ならペアリングコード必須） |
| `queueMode` | `queue` | ビジー時の配送モード：`queue` または `steer` |
| `maxQueue` | `50` | 送信キュー上限（`sendBudget` / `windowSec` と連動） |
| `denyUnauthorized` | `false` | 未認可送信者を無言無視（`true`）するか通知返答（`false`）するか |
| `authCode` | `""` | 任意の決定コード（設定時は全応答の末尾に `:<code>` が必須） |
| `digestSec` | `300` | ダイジェスト集約ウィンドウ秒数（`0` で無効化） |
| `pushToken` | `""` | `POST /reach/api/push` 用 Bearer トークン（空ならルート自体を無効化） |
| `telegramToken` | `""` | Telegram チャネル用 Bot トークン |

## セキュリティ境界と開発検証

- **グループ ID とループバック制限**：Telegram・Feishu・QQ・DingTalk・WeCom では `sender` がチャット／グループ ID となるため、グループを許可・ペアリングすると全員が承認・操作権限を持ちます。全員を信頼できるチャットのみ登録してください。`POST /reach/api/push` は既定無効でループバック＋ Bearer 認証のみ受け付けます。詳細は [SECURITY.md](SECURITY.md) を参照。
- **ローカル検証とライセンス**：`pnpm run check` で lint・単体テスト・11 言語 README 同期を検証できます。詳細は [ARCHITECTURE.md](ARCHITECTURE.md) と [docs/LIVE-VERIFICATION.md](docs/LIVE-VERIFICATION.md) を参照。[Apache-2.0](LICENSE) ライセンス。
