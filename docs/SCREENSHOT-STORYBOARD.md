# dsh-reach 3-Shot 实拍分镜与无头采集方案

> 本文档为内部视觉采集脚本（已在 `package.json#files` 中通过 `!docs/SCREENSHOT-STORYBOARD.md` 排除发包）。在 3 张真实 `1440×900` 截图完成采集、脱敏与验收前，**严禁**向 11 语 `README*.md` 写入不存在的图片路径。

## 现有历史资产核查说明

当前 `docs/assets/` 中已存在早期实拍与演示图（`dsh-reach-hero-real.png`、`dsh-reach-settings-real.png`、`dsh-reach-demo.png`、`dsh-reach-demo.gif` 及 `dsh-reach-hero-{zh,en}-{light,dark}.webp`），但尚未按 DSH `0.4.1-alpha.1` 旗舰标准统一校验 `1440×900` 分辨率、亮色主题一致性与全量脱敏状态：
- 建议在本机检查 `dsh-reach-hero-real.png` 与 `dsh-reach-settings-real.png` 的实际像素尺寸与脱敏情况；
- 若分辨率非 `1440×900` 或包含旧版 DSH 界面元素，按下方隔离规范重拍标准 3-Shot 套装；若确认已满足 `1440×900` 且脱敏合规，可重命名或另存为对应 `shot01/shot02` 后补拍 `shot03`。

## 隔离实拍环境规范（Windows）

- **独立隔离目录**：`C:\dshcap\dsh-reach\`（严禁使用 `D:\DSHproject` 或默认 `~/.dsh` 个人配置目录，防止真实 Bot Token、微信登录态、真实群组 ID 或个人会话入镜）。
- **视口与主题**：统一 `1440×900`（`deviceScaleFactor: 1`），DSH Web UI 桌面端亮色主题，禁用无关浏览器扩展。
- **数据脱敏**：
  - 渠道 Token、配对码、`pushToken`、`telegramToken`、`allowFrom` 必须全部使用明显脱敏占位或测试沙箱值（严禁出现真实二维码有效载荷或真实手机号/微信号）。
  - 会话卡片仅展示无害示例审批请求（如只读命令或测试工作区路径 `C:\dshcap\demo-workspace`）。
- **落盘路径与 `package.json#files` 同步**：
  - 实拍验收通过后保存至 `docs/assets/`：
    1. `docs/assets/dsh-reach-shot01-bridge.png`
    2. `docs/assets/dsh-reach-shot02-settings.png`
    3. `docs/assets/dsh-reach-shot03-market.png`
  - 落盘后在 `package.json#files` 中补充 `"docs/assets/*.png"`，再按规范在 11 语 `README*.md` 第 11 行 `</div>` 后嵌入全宽 `shot01` + 双栏 `shot02`/`shot03`（不新增 `## ` 标题）。

## 3-Shot 分镜矩阵

| 镜号 | 目标文件名 | 核心展示内容 | 验收要点 |
| :--- | :--- | :--- | :--- |
| **Shot 01（主图·全宽）** | `dsh-reach-shot01-bridge.png` | DSH 会话触发审批/提问卡的同时，展示 IM Bridge 镜像状态与跨工作区卡片回写（含 `#token` / `P1` 编号与 Web GUI 同步落锤效果） | 真实 DSH 会话与桥接状态同屏清晰；无真实账号、真实 Token 或个人路径泄露 |
| **Shot 02（左副图）** | `dsh-reach-shot02-settings.png` | DSH Web GUI **Settings → Plugins → IM Bridge** 设置面板，清晰展示渠道在线状态、待决计数、开关、白名单与配对控制区 | 配置项与状态徽章清晰可读；敏感 Token 字段保持掩码态 |
| **Shot 03（右副图）** | `dsh-reach-shot03-market.png` | DSH Discover 插件详情页渲染 `dsh-reach`（展示 `icon.svg`、`多渠道审批桥` 标题、维护冻结提示、信任与资源边界表及一键 Install 入口） | 验证 `docs/MARKET-zh.md` 纯 Markdown 渲染无 HTML 残留、无坏图 |

## 无头 Playwright 采集步骤概要

1. 在 `C:\dshcap\dsh-reach\` 初始化干净的 DSH `0.4.1-alpha.1` profile，仅安装 `dsh-reach` 并保持所有敏感 Token 为空或测试掩码值。
2. 启动独立端口的 DSH Web 服务，使用无头 Chromium（`viewport: { width: 1440, height: 900 }`）访问对应页面。
3. 依次截取 Discover 详情页（Shot 03）、**Settings → Plugins → IM Bridge** 面板（Shot 02）与审批卡镜像会话页（Shot 01），人工核查尺寸、清晰度与脱敏后再合入 `docs/assets/` 并更新 11 语 README。
