# 多渠道审批桥（dsh-reach）

把任意 DeepSeek Harness 工作区的审批卡与提问卡镜像推送到微信 iLink、Telegram、飞书等 IM 渠道，让你在手机聊天框回复 `1`/`2` 即可与 Web GUI 同步落锤。

> **维护状态说明**：本插件当前处于维护态（Frozen，仅保留兼容性与故障修复，已对齐 DSH `0.4.1-alpha.1`）；新部署可同步关注收口后的 `dsh-phone-inbox`。

## 信任与资源边界

| 维度 | 当前规格 |
| :--- | :--- |
| 模型工具占用 | 仅注册 **1 个主动推送工具**（`reach_send`），审批镜像监听经 `next()` 委托不阻断宿主 |
| 默认 Fail-Closed 配对 | 默认无人拥有权限；支持 `allowFrom` 白名单与一次性配对码（`timingSafeEqual` + 5 次失败锁定 5 分钟） |
| 决策防误触 | 支持可选决策口令 `authCode`（`:<code>` 后缀校验）与卡片软超时回退策略 |
| 本地推送接口 | `POST /reach/api/push` 默认完全关闭；仅 `pushToken` 非空时启用，限本机回环 + Bearer Token + 64 KiB 上限 |
| 适用端 | Web 端（**Settings → Plugins → IM Bridge**）与多渠道 IM 聊天命令 |

![dsh-reach 多渠道 IM 决策与远程控制桥架构](docs/assets/dsh-reach-flow-v5-light.svg)

## 为什么离开电脑时仍然可控

- **跨工作区实时镜像**：同时支持微信 iLink、Telegram、飞书以及统一适配器覆盖的 Slack、Discord、企业微信与钉钉；每张待决卡片带稳定 `#token` 与 `P{n}` 编号，支持 `P1=1 P2=2` 批量回复与 `/rp`、`/rq` 一键拒审，Web GUI 与 IM 首个回复者胜出。
- **会话控制台与防打扰节流**：聊天框内支持 `/status`、`/tasks`、`/history`、`/silent`、`/notify`、`/enter`、`/stop`，并内置出站队列上限 `maxQueue` 与摘要窗口 `digestSec`。
- **严格身份边界**：仅信任白名单或已完成一次性配对码验证的发送者；群聊场景下明确提示群内成员权限边界，避免误授公群操控权。

## 快速安装

### 方式一：DSH 官方市场（推荐）

在 DeepSeek Harness 打开 **Discover（插件市场）**，搜索 `dsh-reach` 或 `多渠道审批桥`，点击 **Install** 并重启宿主生效。

### 方式二：CLI 命令安装

```bash
dsh plugin --profile web add dsh-reach
```

安装重启后，打开 Web GUI 的 **Settings → Plugins → IM Bridge** 扫码或填入渠道 Token，将一次性配对码发给机器人完成绑定；收到卡片后直接回复：

```text
1
P1=1 P2=2
/rp
/rq
```

## 常用配置项

| 配置键 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `crossSessionNotify` | `true` | 是否推送任意工作区/会话的审批与提问卡 |
| `cardTimeoutSec` | `1800` | 决策卡片软超时时间（秒，`0` 表示无限等待） |
| `approvalOnTimeout` | `delegate` | 超时策略：`delegate`（交回 GUI）/ `reject` / `wait` |
| `allowFrom` | `[]` | 发送者白名单（为空时强制一次性配对码） |
| `authCode` | `""` | 可选决策口令：开启后审批回复需带 `:<code>` 后缀 |
| `silent` | `false` | 静默模式：仅推送最终回复，不推中间流式步骤 |
| `pushToken` | `""` | 本地 `POST /reach/api/push` 的 Bearer Token（为空即禁用） |
| `telegramToken` | `""` | Telegram 渠道的 Bot Token |
