# Reach (`dsh-reach`)

Multi-channel IM decision and remote-control bridge for DeepSeek Harness: mirror approval and question cards from any workspace to WeChat iLink, Telegram, Feishu, Slack, Discord, WeCom, or DingTalk, and answer them straight from chat.

> **Maintenance Status**: Frozen since 2026-10-05 for compatibility and bug fixes only (verified on DSH `0.4.1-alpha.1`). For new deployments, also check the consolidated `dsh-phone-inbox`.

## Trust & Resource Footprint

| Dimension | Specification |
| :--- | :--- |
| Model tool overhead | Only **1 push tool** (`reach_send`); approval listeners delegate cleanly via `next()` |
| Fail-Closed pairing | Zero authorized senders by default; `allowFrom` allowlist or one-time pairing code (`timingSafeEqual` + 5-failure / 5-min lockout) |
| Extra decision guard | Optional `authCode` (`:<code>` suffix check) and configurable card timeout fallback |
| Local push API | `POST /reach/api/push` disabled by default; enabled only when `pushToken` is set, loopback-only, 64 KiB cap |
| Surfaces | Web **Settings → Plugins → IM Bridge** + IM chat commands |

![dsh-reach multi-channel IM decision bridge architecture](docs/assets/dsh-reach-flow-v5-light.svg)

## Stay in Control Away from Your Desk

- **Cross-workspace decision mirroring**: Cards carry stable `#token` and `P{n}` IDs; reply `1`/`2`, batch-answer `P1=1 P2=2`, or reject all with `/rp` and `/rq`. First responder across Web GUI and IM wins cleanly.
- **Session console & rate control**: Control sessions from chat via `/status`, `/tasks`, `/history`, `/silent`, `/notify`, `/enter`, and `/stop`, bounded by `maxQueue` and `digestSec`.
- **Clear group-chat warning**: In group channels (Telegram, Feishu, WeCom, DingTalk), `sender` identifies the group; only allowlist chats where every member is trusted to approve actions.

## Quick Install

### Option 1: DSH Official Market (Recommended)

Open **Discover** in DeepSeek Harness, search for `dsh-reach` or `Reach`, click **Install**, and restart the host.

### Option 2: CLI

```bash
dsh plugin --profile web add dsh-reach
```

Open **Settings → Plugins → IM Bridge** in the Web UI to scan or enter your channel token, send the one-time pairing code to your bot, and reply to incoming cards:

```text
1
P1=1 P2=2
/rp
/rq
```

## Core Configuration

| Key | Default | Description |
| :--- | :--- | :--- |
| `crossSessionNotify` | `true` | Mirror approval and question cards across workspaces |
| `cardTimeoutSec` | `1800` | Soft card timeout in seconds (`0` = wait indefinitely) |
| `approvalOnTimeout` | `delegate` | Timeout action: `delegate` (back to GUI), `reject`, or `wait` |
| `allowFrom` | `[]` | Sender allowlist (when empty, requires one-time pairing code) |
| `authCode` | `""` | Optional decision passcode required as `:<code>` suffix |
| `silent` | `false` | Push final replies only instead of intermediate steps |
| `pushToken` | `""` | Bearer token for loopback `POST /reach/api/push` (empty disables route) |
| `telegramToken` | `""` | Bot token for the Telegram channel |

## Security & Privacy Boundaries

- **Fail-Closed pairing and brute-force lockout**: No sender is authorized by default. When `allowFrom` is empty, ownership requires submitting the one-time pairing code shown in logs or Settings, verified via `crypto.timingSafeEqual` with a 5-failure / 5-minute lockout.
- **Group-chat identity boundary**: In Telegram, Feishu, QQ, DingTalk, and WeCom, `sender` identifies the chat or group ID; allowlisting or pairing a group grants every member approval and session-control access. Only authorize fully trusted chats and enable `authCode` for high-sensitivity approvals.
- **Loopback push API and text-only tool scope**: `POST /reach/api/push` remains disabled until `pushToken` is set, and is restricted to loopback requests with Bearer token auth and a 64 KiB body cap. `reach_send` only appends path-checked text from `filePath` and does not upload binary files.
