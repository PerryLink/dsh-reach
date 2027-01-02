<div align="center">

# dsh-reach

**面向 DeepSeek Harness 的多管道 IM 決策與遠端控制橋：跨工作區推送審批/提問卡至聊天軟體並直接回覆驅動工作階段**

目前版本 `v0.3.2` · `維護態（Frozen）` · `DSH >=0.2.0-0 <0.5.0-0` · `Node ^22.19.0 || ^24.22.3 || >=26.13.1` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · **繁體中文** · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

> **維護狀態（已凍結 / Frozen）**：自 `2026-10-05` 起不再新增特性，僅保留相容性與故障修復（已對齊 `0.4.1-alpha.1`）；新部署建議關注合併收口後的 `dsh-phone-inbox`。

<!-- automd:compat -->
> 相容性：DSH `>=0.4.0-rc.1 <0.5.0-0`（已對齊 `0.4.1-alpha.1` 與 PTC 預設模式） · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · 最近核驗 `dsh-v0.4.1-alpha.1`（2026-12-29）
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> npm 累計下載量：**12,927**（2026-09-03 至 2026-12-21，npm 官方口徑）
<!-- /automd:npm-downloads -->

## 痛點與定位

離開電腦時，DSH 工作階段一旦停在工具審批或提問卡片就會中斷。`dsh-reach` 監聽任意工作區的 `approval/request` 與 `user-questions/request`，將卡片以穩定的 `#token` 與 `P{n}` 編號鏡像推送至微信 iLink、Telegram、飛書及 `0.3.0` 統一轉接器支援的 Slack/Discord/企業微信/釘釘，在手機聊天視窗回覆 `1`/`2` 或 `/rp`、`/rq` 即可與 Web GUI 同步落錘。

- **跨工作區決策鏡像**：首位回覆者勝出（GUI 與 IM 競態一致），支援批次回覆（如 `P1=1 P2=2`、`P1=Q1=2`）與可選決策口令 `authCode`（`:<code>`）。
- **預設 Fail-Closed 配對防爆破**：預設無人具權限；除 `allowFrom` 白名單外，僅於白名單為空時允許透過日誌/設定頁的一次性配對碼綁定，採 `crypto.timingSafeEqual` 常量時間比對與 5 次失敗 / 5 分鐘鎖定。
- **工作階段控制台與開放推送服務**：提供 `/status`、`/silent`、`/tasks`、`/enter`、`/stop` 等聊天命令、`reach_send` 主動推送工具、`ctx.reachChannels` 管道註冊表及可選的本機迴圈 `POST /reach/api/push` 介面。

## 架構與資料流

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-reach-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-reach-flow-v5-light.svg">
  <img alt="dsh-reach 多管道 IM 決策與遠端控制橋架構圖" src="docs/assets/dsh-reach-flow-v5-light.svg" width="100%">
</picture>

1. **宿主事件鏡像層**：以 `ctx.on()` 無干擾監聽 `approval/request` 與 `user-questions/request`（均經 `next()` 委託），依管道優先序格式化為帶 `#token` 與 `P{n}` 的決策卡片。
2. **安全鑑權與限流層**：每則入站訊息先驗證 `allowFrom` 白名單或配對狀態（含防爆破鎖定）與可選 `authCode`，出站受 `maxQueue` / `sendBudget` / `windowSec` 與摘要視窗 `digestSec` 節流。
3. **原生回寫與控制層**：解析後的回覆直接寫回原生 pending waterfall，聊天命令驅動目標工作階段，Web UI **Settings → Plugins → IM Bridge** 提供 QR 重掃、登出與開關管理。

## 3 分鐘上手

### 1. 安裝外掛

```bash
dsh plugin --profile web add dsh-reach
```

安裝後重啟 DSH 使 `cordis.patch.yml` 生效。

### 2. 完成配對綁定

在 DSH Web GUI 開啟 **Settings → Plugins → IM Bridge** 掃碼或設定管道 Token，將日誌/設定頁顯示的一次性配對碼傳給機器人完成綁定。

### 3. 回覆審批卡與命令驗證

收到待審批卡片後，在手機聊天視窗直接回覆以下指令驗證跨工作區回寫與工作階段控制：

```text
1
P1=1 P2=2
/rp
/rq
```

## 命令與能力清單

| 表面 | 類型 | 說明 |
| :--- | :--- | :--- |
| `1` / `2` / `P1=1` | 卡片回覆 | 直接批准、拒絕或回答待決審批/提問卡（支援批次編號） |
| `/rp` / `/rq` | 聊天命令 | 批次拒絕全部待決權限卡 / 待決提問卡 |
| `/status` / `/tasks` / `/history` | 聊天命令 | 查看橋接狀態、背景任務清單與近期工作階段紀錄 |
| `/silent` / `/notify` / `/enter` / `/stop` | 聊天命令 | 切換靜默推送、進入指定工作階段或中止目前執行 |
| `reach_send` | 工具 | 主動發送文字通知（`filePath` 僅經路徑校驗後附加文字，不上傳檔案） |
| `POST /reach/api/push` | HTTP 介面 | 僅於 `pushToken` 非空時啟用，限本機迴圈 + Bearer Token + 64 KiB 上限 |
| **Settings → Plugins → IM Bridge** | Web UI | 管道狀態、待決計數、開關、白名單與重掃/登出操作 |

## 設定

以下 16 項設定鍵由 Schemastery 校驗（非法值會在載入時直接報錯）：

| 設定鍵 | 預設值 | 說明 |
| :--- | :--- | :--- |
| `crossSessionNotify` | `true` | 是否推送任意工作區/工作階段的審批與提問卡（總開關） |
| `notifyTaskEvents` | `false` | 是否推送背景任務完成或異常通知 |
| `cardTimeoutSec` | `1800` | 決策卡片軟逾時時間（秒，`0` 表示無限等待） |
| `approvalOnTimeout` | `delegate` | 卡片逾時策略：`delegate`（交回 GUI）/ `reject` / `wait` |
| `textChunkLimit` | `4000` | 單則長訊息自動分片的字元上限 |
| `silent` | `false` | 靜默模式：僅推送最終回覆，不串流推送中間步驟 |
| `cwd` | `""` | 透過 IM 新建工作階段時的預設工作目錄（空字串沿用宿主 cwd） |
| `baseUrl` | iLink 預設值 | 微信 iLink 閘道位址（搭配 `cdnBaseUrl` / `botType`） |
| `allowFrom` | `[]` | 發送者白名單（與持久化清單合併；為空時強制一次性配對碼） |
| `queueMode` | `queue` | 工作階段忙碌時的訊息投遞模式：`queue` 或 `steer` |
| `maxQueue` | `50` | 出站佇列上限（配合 `sendBudget` / `windowSec` 控頻） |
| `denyUnauthorized` | `false` | 遇到未授權發送者時靜默忽略（`true`）或回傳提示（`false`） |
| `authCode` | `""` | 可選決策口令：開啟後所有審批/提問回覆須以 `:<code>` 結尾 |
| `digestSec` | `300` | 通知聚合摘要視窗（秒，`0` 關閉摘要） |
| `pushToken` | `""` | `POST /reach/api/push` 的 Bearer Token（為空時完全停用該路由） |
| `telegramToken` | `""` | Telegram 管道的 Bot Token |

## 安全邊界與開發驗證

- **群組身分與迴圈限制**：在 Telegram、飛書、QQ、釘釘、企業微信中，`sender` 對應聊天/群組 ID；若將群組加入白名單或配對，該群內所有成員皆可審批卡片與操控工作階段，請僅信任全員可信的聊天室。`POST /reach/api/push` 預設關閉，開啟後僅接受本機迴圈與 Bearer Token。詳見 [SECURITY.md](SECURITY.md)。
- **本地驗證與授權**：執行 `pnpm run check` 完成 lint、單元測試與 11 語 README 同步校驗；完整架構見 [ARCHITECTURE.md](ARCHITECTURE.md) 與 [docs/LIVE-VERIFICATION.md](docs/LIVE-VERIFICATION.md)。基於 [Apache-2.0](LICENSE) 授權開源。
