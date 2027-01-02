<div align="center">

# dsh-reach

**面向 DeepSeek Harness 的多渠道 IM 决策与远程控制桥：跨工作区推送审批/提问卡至聊天软件并直接回复驱动会话**

当前版本 `v0.3.1` · `维护态（Frozen）` · `DSH >=0.2.0-0 <0.5.0-0` · `Node ^22.19.0 || ^24.22.3 || >=26.13.1` · `Apache-2.0`

**简体中文** · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

> **维护状态（已冻结 / Frozen）**：自 `2026-10-05` 起不再新增特性，仅保留兼容性与真实故障修复（已对齐 `0.4.1-alpha.1`）；新部署建议优先关注合并收口后的 `dsh-phone-inbox`。

<!-- automd:compat -->
> 兼容性：DSH `>=0.4.0-rc.1 <0.5.0-0`（已对齐 `0.4.1-alpha.1` 与 PTC 默认模式） · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · 最近核验 `dsh-v0.4.1-alpha.1`（2026-12-29）
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> npm 累计下载量：**12,927**（2026-09-03 至 2026-12-21，npm 官方口径）
<!-- /automd:npm-downloads -->

## 痛点与定位

离开电脑时，DSH 会话一旦卡在工具审批或提问卡片上就会停滞不前。`dsh-reach` 监听任意工作区的 `approval/request` 与 `user-questions/request`，将卡片以稳定的 `#token` 与 `P{n}` 编号镜像推送到微信 iLink、Telegram、飞书以及 `0.3.0` 统一适配器支持的 Slack/Discord/企业微信/钉钉，让你在手机聊天框回复 `1`/`2` 或 `/rp`、`/rq` 即可与 Web GUI 同步落锤。

- **跨工作区决策镜像**：首个回复者胜出（GUI 与 IM 竞态一致），支持批量回复（如 `P1=1 P2=2`、`P1=Q1=2`）与可选决策口令 `authCode`（`:<code>`）。
- **默认 Fail-Closed 配对防爆破**：默认无人拥有权限；除 `allowFrom` 白名单外，仅在白名单为空时允许通过日志/设置页打印的一次性配对码完成绑定，采用 `crypto.timingSafeEqual` 常量时间比对与 5 次失败 / 5 分钟锁定。
- **会话控制台与开放推送服务**：提供 `/status`、`/silent`、`/tasks`、`/enter`、`/stop` 等聊天命令、`reach_send` 主动推送工具、`ctx.reachChannels` 渠道注册表以及可选的本地回环 `POST /reach/api/push` 接口。

## 架构与数据流

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-reach-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-reach-flow-v5-light.svg">
  <img alt="dsh-reach 多渠道 IM 决策与远程控制桥架构图" src="docs/assets/dsh-reach-flow-v5-light.svg" width="100%">
</picture>

1. **宿主事件镜像层**：通过 `ctx.on()` 无干扰监听 `approval/request`、`user-questions/request`（均经 `next()` 委托不阻断其他插件），按渠道优先级格式化为带 `#token` 与 `P{n}` 的决策卡片。
2. **安全鉴权与限流层**：所有入站消息先核验 `allowFrom` 白名单或配对状态（含防爆破锁定），可选校验 `authCode`，出站受 `maxQueue` / `sendBudget` / `windowSec` 与摘要窗口 `digestSec` 节流。
3. **原生回写与会话控制层**：解析后的回复直接写回原生 pending waterfall，聊天命令驱动目标会话或切入静默模式，Web UI **Settings → Plugins → IM Bridge** 提供二维码重扫、登出与开关管理。

## 3 分钟上手

### 1. 安装插件

```bash
dsh plugin --profile web add dsh-reach
```

安装后重启 DSH 使 `cordis.patch.yml` 生效。

### 2. 完成配对绑定

在 DSH Web GUI 打开 **Settings → Plugins → IM Bridge** 扫码或配置渠道 Token，将日志/设置页显示的一次性配对码发送给机器人完成绑定。

### 3. 回复审批卡与命令验证

收到待审批卡片后，在手机聊天框直接回复以下指令验证跨工作区回写与会话控制：

```text
1
P1=1 P2=2
/rp
/rq
```

## 命令与能力清单

| 表面 | 类型 | 说明 |
| :--- | :--- | :--- |
| `1` / `2` / `P1=1` | 卡片回复 | 直接批准、拒绝或回答待决审批/提问卡（支持批量编号） |
| `/rp` / `/rq` | 聊天命令 | 批量拒绝全部待决权限卡 / 待决提问卡 |
| `/status` / `/tasks` / `/history` | 聊天命令 | 查看桥接状态、后台任务列表与最近会话记录 |
| `/silent` / `/notify` / `/enter` / `/stop` | 聊天命令 | 切换静默推送、进入指定会话或中止当前运行 |
| `reach_send` | 工具 | 主动发送文本通知（支持受路径校验的 `filePath` 文本附加，不上传文件） |
| `POST /reach/api/push` | HTTP 接口 | 仅在 `pushToken` 非空时启用，限本机回环 + Bearer Token + 64 KiB 上限 |
| **Settings → Plugins → IM Bridge** | Web UI | 渠道在线阶段、待决计数、开关、白名单与重扫/登出操作 |

## 配置

以下 16 项配置键由 Schemastery 校验（非法值会在加载阶段直接报错）：

| 配置键 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `crossSessionNotify` | `true` | 是否推送任意工作区/会话的审批与提问卡（总开关） |
| `notifyTaskEvents` | `false` | 是否推送后台任务完成或异常通知 |
| `cardTimeoutSec` | `1800` | 决策卡片软超时时间（秒，`0` 表示无限等待） |
| `approvalOnTimeout` | `delegate` | 卡片超时策略：`delegate`（交回 GUI）/ `reject` / `wait` |
| `textChunkLimit` | `4000` | 单条长消息自动分片的字符上限 |
| `silent` | `false` | 静默模式：仅推送最终回复，不流式推送中间步骤 |
| `cwd` | `""` | 通过 IM 新建会话时的默认工作目录（空字符串沿用宿主 cwd） |
| `baseUrl` | iLink 默认值 | 微信 iLink 网关地址（可与 `cdnBaseUrl` / `botType` 协同配置） |
| `allowFrom` | `[]` | 发送者白名单（与持久化列表合并；为空时强制一次性配对码） |
| `queueMode` | `queue` | 会话忙碌时的消息投递模式：`queue` 或 `steer` |
| `maxQueue` | `50` | 出站队列上限（配合 `sendBudget` / `windowSec` 控频） |
| `denyUnauthorized` | `false` | 遇到未授权发送者时静默忽略（`true`）或返回提示（`false`） |
| `authCode` | `""` | 可选决策口令：开启后所有审批/提问回复必须以 `:<code>` 结尾 |
| `digestSec` | `300` | 通知聚合摘要窗口（秒，`0` 关闭摘要） |
| `pushToken` | `""` | `POST /reach/api/push` 的 Bearer Token（为空时完全禁用该路由） |
| `telegramToken` | `""` | Telegram 渠道的 Bot Token |

## 安全边界与开发验证

- **群聊身份与回环限制**：在 Telegram、飞书、QQ、钉钉、企业微信中，`sender` 对应的是会话/群组 ID；若将群组加入白名单或配对，该群内所有成员均可审批卡片与操控会话，请仅信任全员可信的会话。`POST /reach/api/push` 默认关闭，开启后仅接受本机回环与 Bearer Token。详见 [SECURITY.md](SECURITY.md)。
- **本地验证与许可证**：运行 `pnpm run check` 执行 lint、单测与 11 语 README 同步校验；完整架构与实测记录见 [ARCHITECTURE.md](ARCHITECTURE.md) 与 [docs/LIVE-VERIFICATION.md](docs/LIVE-VERIFICATION.md)。基于 [Apache-2.0](LICENSE) 开源。
