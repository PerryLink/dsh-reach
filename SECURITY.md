# Security Policy

## Reporting a vulnerability

Please report suspected vulnerabilities privately to the maintainers via
GitHub's private vulnerability reporting
(`Security → Report a vulnerability` in the repository). Do not open a public
issue with exploit details.

## Scope — what this plugin actually does

This file describes the implemented behaviour, not aspirations. If the code and
this file disagree, the code is the bug.

### Credentials

- The WeChat iLink session token, Telegram bot token, Feishu app grant, QQ app
  grant, and DingTalk/WeCom webhook grants are stored through the DSH
  credentials seam (`ctx.credentials`) and are never logged or echoed.
- `authCode`, `pushToken`, and `telegramToken` are ordinary **plaintext** keys
  in the profile configuration. There are no secret slots and no redaction on
  the wire. Protect the profile YAML accordingly; do not commit it.

### Owner and allowlists (fail-closed)

- At startup nobody is authorized unless the persisted state or the configured
  `allowFrom` says otherwise.
- An **allowlisted** sender may claim the owner role while no owner exists.
- With an **empty** allowlist, a newcomer receives a "pairing required" notice
  only. They become the owner only by sending the one-time pairing code that is
  printed to the plugin log and shown in Settings → IM Bridge. The first sender
  alone never becomes the owner.
- Owner and allowlist are stored in `$DSH_HOME/dsh-reach/security.json` (mode
  `0600`) and survive a restart. Deleting the file re-arms pairing; it never
  grants access by itself.
- The configured `allowFrom` list is merged with the persisted list at startup.
- Unknown senders are audited. With `denyUnauthorized=false` they receive one
  notice; their text never reaches the agent or a decision card.
- The settings page is a trusted surface: whoever can open the DSH GUI can
  replace the allowlist and read the current pairing code.

### Decision authentication

- With `authCode` set, **every** decision shape must end with `:<code>`:
  natural language (`批准:code`), bare `1`/`2`, `P<n>=1`, `#token=1`, `/rp`,
  `/rq`. A missing or wrong code performs no action.
- Approval cards include the tool name and the host-provided reason, and are
  delivered through the configured IM service. That content therefore leaves
  the machine and is visible to the IM provider and anyone in the receiving
  chat.

### Push HTTP route

- `POST /reach/api/push` is registered **only** when `pushToken` is non-empty.
  With the default empty token no HTTP route exists at all; the in-process
  `ctx.reachPush.notify()` service remains available to other plugins.
- When registered, the route accepts loopback source addresses only, requires a
  matching `Authorization: Bearer <pushToken>` (constant-time comparison), is
  POST-only, and rejects bodies larger than 64 KiB.
- If the host sits behind a local reverse proxy (Tailscale / Cloudflare tunnel),
  `remoteAddress` can still be `127.0.0.1`; the Bearer token is then the only
  barrier. Keep the proxy authenticated or leave `pushToken` unset.

### Outbound "files" (`reach_send`)

- The tool sends **text only**. An optional `filePath` is checked lexically
  against the allowed roots (workspace / plugin storage) and its absolute path
  is appended to the message; the file is never uploaded.
- That check is lexical (`relative` / `..`), not `realpath`; symlinks are not
  resolved. Because no file content is sent, this is a path-disclosure boundary,
  not a file-exfiltration one.

### Group chats

Telegram, Feishu, QQ, DingTalk, and WeCom identify the sender by
chat/conversation id, not by individual member. In a group chat every member
shares one identity: if a group is allowlisted or paired as owner, any member of
that group can approve/deny cards and drive the session. Configure the
allowlist per chat and only add chats you trust. WeChat iLink direct chats use
the user's own id.

## Supported versions

Only the latest release line receives security fixes (currently the `0.1.x`
line, latest `0.1.29`).
