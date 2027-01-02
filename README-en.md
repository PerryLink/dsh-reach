<div align="center">

# dsh-reach

**Multi-Channel IM Decision & Remote-Control Bridge for DeepSeek Harness: Mirror Approval/Question Cards to Chat and Answer Them Remotely**

Current version `v0.3.1` · `Frozen` · `DSH >=0.2.0-0 <0.5.0-0` · `Node ^22.19.0 || ^24.22.3 || >=26.13.1` · `Apache-2.0`

[简体中文](README.md) · **English** · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

> **Maintenance Status (Frozen)**: Frozen since `2026-10-05` with no new features; receives compatibility and real bug fixes only (aligned with `0.4.1-alpha.1`). For new deployments, see the consolidated `dsh-phone-inbox`.

<!-- automd:compat -->
> Compatibility: DSH `>=0.4.0-rc.1 <0.5.0-0` (aligned with `0.4.1-alpha.1` default PTC mode) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Last verified `dsh-v0.4.1-alpha.1` (2026-12-29)
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> Cumulative npm downloads: **12,927** (2026-09-03 to 2026-12-21, official npm registry figures)
<!-- /automd:npm-downloads -->

## Why dsh-reach

When you step away from your desk, any DSH session pauses the moment an approval or question card waits for input. `dsh-reach` observes `approval/request` and `user-questions/request` across every workspace, mirrors cards with stable `#token` and `P{n}` IDs to WeChat iLink, Telegram, Feishu, and `0.3.0` unified Slack/Discord/WeCom/DingTalk adapters, and lets you reply `1`/`2` or `/rp`/`/rq` directly from chat.

- **Cross-session decision mirroring**: First reply wins consistently between GUI and IM; supports batch replies (`P1=1 P2=2`, `P1=Q1=2`) and optional decision code `authCode` (`:<code>`).
- **Fail-closed pairing & brute-force lockout**: Nobody is authorized by default; when `allowFrom` is empty, ownership requires sending the one-time pairing code printed to the log/Settings page (verified in constant time via `crypto.timingSafeEqual` with a 5-attempt / 5-minute lockout).
- **Session console & open push service**: Provides `/status`, `/silent`, `/tasks`, `/enter`, `/stop` commands, the `reach_send` tool, `ctx.reachChannels` registry, and an optional loopback-only `POST /reach/api/push` route.

## Architecture & Flow

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-reach-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-reach-flow-v5-light.svg">
  <img alt="dsh-reach multi-channel IM decision bridge architecture" src="docs/assets/dsh-reach-flow-v5-light.svg" width="100%">
</picture>

1. **Host event mirroring**: Observes `approval/request` and `user-questions/request` via non-interfering `ctx.on()` listeners (delegating through `next()`) and formats cards with `#token` and `P{n}` identifiers.
2. **Auth & rate control**: Verifies `allowFrom` or paired ownership (with lockout) and optional `authCode` on every inbound message, while throttling outbound traffic via `maxQueue`, `sendBudget`, `windowSec`, and `digestSec`.
3. **Native waterfall & console**: Writes parsed answers back into the native pending waterfall, routes chat commands to target sessions, and exposes **Settings → Plugins → IM Bridge** for QR re-scan, logout, and switches.

## Quickstart

### 1. Install the Plugin

```bash
dsh plugin --profile web add dsh-reach
```

Restart DSH after installation so `cordis.patch.yml` takes effect.

### 2. Pair Your Channel

Open **Settings → Plugins → IM Bridge** to scan the QR code or configure a channel token, then send the one-time pairing code shown in the log/Settings page to bind your account.

### 3. Verify Card Replies in Chat

Once an approval or question card arrives, reply directly from chat to verify cross-workspace resolution:

```text
1
P1=1 P2=2
/rp
/rq
```

## Commands & Capabilities

| Surface | Kind | Purpose |
| :--- | :--- | :--- |
| `1` / `2` / `P1=1` | Card reply | Approves, rejects, or answers pending approval/question cards (supports batch IDs) |
| `/rp` / `/rq` | Chat command | Rejects all pending approval cards / question cards |
| `/status` / `/tasks` / `/history` | Chat command | Checks bridge health, background tasks, and recent session history |
| `/silent` / `/notify` / `/enter` / `/stop` | Chat command | Toggles silent mode, switches active session, or stops current run |
| `reach_send` | Tool | Sends proactive text notifications (path-checked `filePath` appended as text only) |
| `POST /reach/api/push` | HTTP route | Enabled only when `pushToken` is non-empty; loopback-only + Bearer token + 64 KiB cap |
| **Settings → Plugins → IM Bridge** | Web UI | Channel status, pending counters, switches, allowlist, and QR re-scan/logout |

## Configuration

All 16 profile keys are Schemastery-validated (invalid values fail load loudly):

| Key | Default | Description |
| :--- | :--- | :--- |
| `crossSessionNotify` | `true` | Push approval/question cards from any workspace/session (master switch) |
| `notifyTaskEvents` | `false` | Send notifications when background tasks finish or fail |
| `cardTimeoutSec` | `1800` | Soft timeout for decision cards in seconds (`0` = wait forever) |
| `approvalOnTimeout` | `delegate` | Policy when a card times out: `delegate` (GUI chain) / `reject` / `wait` |
| `textChunkLimit` | `4000` | Maximum characters per chunk for long replies |
| `silent` | `false` | Send final replies only without per-step streaming |
| `cwd` | `""` | Default working directory for new IM sessions (`""` inherits host cwd) |
| `baseUrl` | iLink default | WeChat iLink gateway URL (used with `cdnBaseUrl` and `botType`) |
| `allowFrom` | `[]` | Sender allowlist merged with persisted list (empty requires pairing code) |
| `queueMode` | `queue` | Busy-session delivery mode: `queue` or `steer` |
| `maxQueue` | `50` | Outbound queue cap (paired with `sendBudget` and `windowSec`) |
| `denyUnauthorized` | `false` | Silently ignore (`true`) or send a notice (`false`) to unknown senders |
| `authCode` | `""` | Optional decision code requiring `:<code>` suffix on every approval/question reply |
| `digestSec` | `300` | Digest batching window in seconds (`0` disables digest) |
| `pushToken` | `""` | Bearer token for `POST /reach/api/push` (empty disables the HTTP route entirely) |
| `telegramToken` | `""` | Bot token for the Telegram channel |

## Security & Development

- **Group-chat identity & loopback boundary**: On Telegram, Feishu, QQ, DingTalk, and WeCom, `sender` is the chat/group ID, so allowlisting or pairing a group grants every group member approval and control access—only add fully trusted chats. `POST /reach/api/push` stays disabled by default and accepts loopback + Bearer token only. See [SECURITY.md](SECURITY.md).
- **Local verification & license**: Run `pnpm run check` for lint, unit tests, and 11-language README sync. Architecture and verification details are in [ARCHITECTURE.md](ARCHITECTURE.md) and [docs/LIVE-VERIFICATION.md](docs/LIVE-VERIFICATION.md). Licensed under [Apache-2.0](LICENSE).
