# Changelog

## [Unreleased]

## [0.3.2] - 2027-01-02

- Docs: standardize the 11-language READMEs, market docs, and documentation gate.
- Release: patch version bump.

## [0.3.1] - 2026-12-31

- Security: compare pairing codes with `crypto.timingSafeEqual`, lock pairing for 5 minutes after 5 consecutive failures, and satisfy `exactOptionalPropertyTypes` for `pairingLockedUntil`.
- Docs: standardize 11-language READMEs and add the 11-language README sync gate.

## [0.3.0] - 2026-12-31

- Feature: add unified multi-channel IM webhook & interactive approval card adapter (`src/adapters/unified-im.ts`) covering Slack, Discord, WeCom, DingTalk, and Telegram with `${credential:REF}` secret enforcement.

## [0.2.1] - 2026-12-24

- Compatibility: align with DeepSeek Harness 0.4.0-alpha.1 (`dsh-v0.4.0-alpha.1`); refresh devDependencies/toolchain pins, append-only peer/engines clauses, and the five-language README verification stamps.

## [0.2.0] - 2026-12-24

### Changed

- feat(compat): support DSH 0.4.0 multi-folder workspace paths[] fallback
- style(theme): adapt client UI to DSH dark mode (--dsw-alias-* tokens)

## [0.1.38] - 2026-12-23

- Maintenance release: sync the latest repository state, metadata and documentation.

## [0.1.37] - 2026-12-21

- Maintenance release: sync the latest repository state, metadata and documentation.

## [0.1.36] - 2026-12-20

- Add v2 modules, tests and main-entry wiring.

## [0.1.35] - 2026-12-18

- Compatibility: verify against DeepSeek Harness 0.3.0-rc.4 and refresh the README verification stamps; devDependencies/toolchain pins are aligned to 0.3.0-rc.4 (engines.dsh/peers only append >=0.3.0-0 <0.4.0-0 where the previous range did not already admit it).

## [0.1.34] - 2026-12-15

### Fixed

- Security, correctness, documentation, and DSH 0.3.x compatibility fixes from the 2026-12-14 audit; peer dependencies aligned to the 0.3 line.
- Docs: all five READMEs now carry the "current version" line under the title (`0.1.34`, matching `package.json`). No code/API change.

## [0.1.33] - 2026-12-13

### Fixed

- **Settings → IM Bridge renders again on `dsh-v0.3.0-rc.1`.** The host renders a slot entry by spreading the registration's `inject` face into the component props; `ReachSettingsTab` read `props.api`, so the face was `undefined` and its first effect threw `TypeError: Cannot read properties of undefined (reading 'status')` (host console: `slot entry crashed in 'settings.section'`). The tab now resolves the face from either shape — the 0.3.x spread props and the legacy `api` wrapper (which it still accepts, so older registration shims keep working) — and renders a visible failure state instead of an empty page when a composition carries no face at all. Regression tests: `tests/settings-tab.spec.ts` and `tests/settings-slot.spec.ts`.
- **The slash-command surface (including `/reach`) registers and executes again.** Two independent causes were confirmed on fresh isolated profiles: (1) activation order — `apply()` read the command registry with a synchronous `ctx.get('commands')`, but row activation is service-availability driven, so when this row activated before the registry the whole command set was silently skipped; registration now waits through `ctx.inject(['commands'])`, and the `reach_send` tool registration moved to `ctx.inject(['tools'])` for the same reason. (2) name collision — the plugin owned `/model`, which collides with the client's `/model` popupSelect contribution; one collision makes the host's command synthesis throw, which rejects the entire `/` candidate list (so `/reach` could not be picked and was submitted as a normal model message). The plugin command is now `/model-status`; all five READMEs and `/help` follow. Regression test: `tests/commands.spec.ts`.
- **Real-device evidence refreshed.** `docs/assets/dsh-reach-settings-real.png` (1440×900) replaces the previous hero: Settings → IM Bridge with the live panel on `dsh-v0.3.0-rc.1`, no console or page errors. `capture.json` records the surface as resolved (previously blocked), `screenshots.json` points at the new asset (the 0.1.32 Plugins-page capture is kept as a superseded real capture), and the five READMEs update the visual note and version stamps to 0.1.33.

## [0.1.32] - 2026-12-13

### Changed

- **The README hero is now a real DSH Web UI screenshot.** `docs/assets/dsh-reach-hero-real.png` is a 1440×900 screenshot captured on `dsh-v0.3.0-rc.1` (2026-12-13) from a fresh isolated profile: the Plugins page → Installed plugins → dsh-reach bundle page, scrolled to the plugin's live `Components` block (`1 total · 1 running`, row `dsh-reach` / `Running`, source path, current version). All five READMEs reference the real screenshot and label it as such; the old synthetic hero WebPs/PNG stay in `docs/assets/` but are no longer referenced. `screenshots.json` and `capture.json` now record `real: true`, the capture command, the Playwright selectors and the rendered assertions.
- **Recorded blocker: Settings → IM Bridge is broken on `dsh-v0.3.0-rc.1`.** The plugin registers its `settings.section` (id `reach`), the nav row appears, but the section crashes while rendering (`ReachSettingsTab` reads `props.api` while the host spreads the injected face into props → `TypeError: Cannot read properties of undefined (reading 'status')`; the host logs `slot entry crashed in 'settings.section'`). The capture therefore uses the reachable Plugins-page component surface, and `capture.json` records the blocked surface with its console evidence and follow-up. No code/API change in this release.

## [0.1.29] - 2026-12-09

### Security

- **`allowFrom` is now enforced at startup, and the first sender can no longer
  become the owner.** `resolved.allowFrom` is seeded into the bridge security
  state; an owner is only produced from that allowlist, or — while the
  allowlist is empty — by sending the one-time pairing code printed to the
  plugin log and shown in Settings → IM Bridge. Owner and allowlist persist to
  `$DSH_HOME/dsh-reach/security.json` (mode `0600`) and survive a restart.
- **`authCode` is enforced on every decision entry point.** Natural-language
  approvals/rejections, bare `1`/`2`, `P<n>=`, `#token=`, `/rp`, and `/rq` all
  pass one gate, so "批准" can no longer bypass a configured code. Replies may
  carry the code as a suffix (`1:<code>`, `P1=1:<code>`, `/rp:<code>`).
- **`POST /reach/api/push` is disabled when `pushToken` is empty** (the default)
  instead of registering an anonymous route that accepts any loopback caller.
  When enabled it uses a constant-time Bearer comparison and rejects bodies
  larger than 64 KiB. The in-process `ctx.reachPush` service is unchanged.

### Changed

- `reach_send` is documented as **text-only**: an optional `filePath` is
  path-checked and appended to the message, but the file itself is not sent.
- `SECURITY.md` rewritten to describe the implemented behaviour: owner pairing,
  unknown senders, plaintext `authCode`/`pushToken`/`telegramToken`, the lexical
  (not `realpath`) file-path check, and the push route's actual guards.
- READMEs disclose that on Telegram/Feishu/QQ/DingTalk/WeCom the `sender` is
  the chat/conversation id, so group members share one identity — configure the
  allowlist per chat.
- Version/engines restored to the released line: `package.json` is `0.1.29`
  (main had regressed to `0.1.23` while npm/tag were `0.1.28`),
  `engines.dsh` is `>=0.2.0-0 <0.4.0-0` as on `v0.1.28`, and every README
  stamp and the compatibility table now say `0.1.29` / `dsh-v0.2.3-alpha.4`.

This entry resumes the changelog after the `0.1.24`–`0.1.28` releases; their
tag notes live on the GitHub releases page.

## [0.1.23] - 2026-10-22

### Fixed

- Sync the five README version stamps to 0.1.23. The v0.1.22 tag's Gate failed
  because its READMEs still carried v0.1.21; this patch publishes the same code
  with the stamps corrected so the release workflow can go green.

## [0.1.22] - 2026-10-18

### Fixed

- Republish the dependency-only change after npm staged 0.1.21; no code change.

## [0.1.21] - 2026-10-18

### Fixed

- 0.1.20 could not be published from the release workflow; this patch is the same dependency change, published directly from a clean tree. Version stamps synced in all five READMEs.

## [0.1.20] - 2026-10-18

### Changed

- Move `tsdown`/`typescript` (and `@types/react` where present) from runtime dependencies to devDependencies. Git installs still build: pnpm installs devDependencies for a git dependency and runs `prepare`; npm tarballs ship the built `lib/`. The runtime tree no longer carries the build chain.

## [0.1.19] - 2026-10-18

### Changed

- Add a 1280×720 hero and a 960×540, 4-second terminal GIF rendered from the test run; `screenshots.json` is an object array and `capture.json` records the command.

All notable changes to this project are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the
project adheres to [Semantic Versioning](https://semver.org/).


## [0.1.18] - 2026-10-10

### Changed

- The README now carries the terminal demo and an animated version of it: the same
  real run, shown assembling line by line. The static image stays as the primary
  one, because a crawler or an assistant can read a PNG and cannot read a GIF.

  Both frames are that plugin's own output — the card is generated by running its
  code over its own fixture, not drawn by hand.


## [0.1.17] - 2026-10-05

### Changed

- Correct the release date in the previous section, which was stamped with the literal string `undefined` by the release stamper. No content or behaviour change; the version is bumped only because npm will not republish an existing version.


## [0.1.31] - 2026-12-12

- Compatibility: verify against DeepSeek Harness 0.3.0-rc.1 and refresh the five-language README verification stamps; declared ranges are aligned to 0.3.0-rc.1 (engines.dsh/peers only gain >=0.3.0-0 <0.4.0-0 where the previous range did not already admit it).

## [0.1.30] - 2026-12-12

- Compatibility: verify against DeepSeek Harness 0.3.0-alpha.1 and refresh the five-language README verification stamps; declared ranges are aligned to 0.3.0-alpha.1 (engines.dsh/peers only gain >=0.3.0-0 <0.4.0-0 where the previous range did not already admit it).

- Compatibility: declare DeepSeek Harness 0.2.3-alpha.4 support (>=0.2.3-0 <0.3.0-0 in engines.dsh and every @deepseek-ai/dsh-* peer range) and refresh README verification stamps.

## [0.1.16] - 2026-10-05

undefined

## [0.1.15] - 2026-10-05

Adds the versioned five-language **interoperability declaration** to the READMEs: the plugin records, against DSH `0.2.0-rc.2`, every injection point it owns and why none of them collide with another plugin — no tool-name, service-key, slot, HTTP-route, patch-layer or global-mutation overlap, and, for each ordering-sensitive event it listens on, that the listener delegates through `next()` so a shared waterfall chain is never short-circuited. Verified by `dsh-plugin-doctor` K10-K14 (checkset `R0-R8+K1-K14+D0-D3,D9+CC1-CC5/3`). Documentation only; no behaviour change.

## [0.1.14] - 2026-10-04


### Changed

- Host pins move to `0.2.1-alpha.1`; re-verified against that host line. Every `@deepseek-ai/dsh-*` dev/test dependency now pins `0.2.1-alpha.1`, the `dshWorkshop.compatibility.dshVersions` timeline appends `0.2.1-alpha.1`, and the compatibility baseline in every README records the `dsh-v0.2.1-alpha.1` host. The declared host ranges (`engines.dsh` and the `peerDependencies` union) gain the `|| >=0.2.0-0 <0.3.0 || >=0.2.1-0 <0.3.0` clauses: the previous upper bound was `<0.2.0`, which under semver rejects every 0.2.x host, so the probe host itself was not installable. Nothing was narrowed — the `0.1.x` clauses are unchanged, in place and in order.

## [0.1.13] - 2026-09-25

### Changed

- Host pins move to `0.1.7-rc.2`; re-verified against that host line. Every `@deepseek-ai/dsh-*` dev/test dependency now pins `0.1.7-rc.2`, the `dshWorkshop.compatibility.dshVersions` timeline appends `0.1.7-rc.2`, and the compatibility baseline in every README records the `dsh-v0.1.7-rc.2` host. The declared host ranges (`engines.dsh` and the `peerDependencies` union) are deliberately **unchanged** — they already admit `0.1.7-rc.2`, and a range is what the manifest accepts, not what has been tested.

## [0.1.12] - 2026-09-24
### Fixed

- **The plugin row could not activate on any `0.1.7` host: `apply()` threw `TypeError: settings?.register is not a function` and the whole entry was reported as `1 entry did not activate`, so no channel, tool, command, route, or settings page ever mounted.** The line targeted here composes `@deepseek-ai/dsh-settings` as `SettingsForms`, whose public surface is `configure`/`describe`/`prepareDocument`/`update`/`replace`/`mutate`; `register(ns, schema, options)` belonged to the replaced `SettingsProvider` seam and exists on no published `0.1.7` line. This was not introduced by `0.1.7-rc.1` — `packages/settings/settings` is unchanged across the `alpha.2`..`rc.1` window, so the break arrived with the `0.1.7-alpha` settings inversion and this repo had never adapted to it. `apply` now claims its page policy through `ctx.inject(['settings'], …)` with a `typeof … === 'function'` shape guard, so a composition that mounts no settings service, or a service of an unknown generation, degrades instead of failing the mount.
- **`reach-runtime` is retired rather than rehomed, and runtime state is session-scoped.** On the new contract a plugin's editable surface is its OWN `Config`, addressed by the profile entry id and projected field by field through `.volatile()`; a runtime namespace has no replacement. The fields that namespace held (`security.owner`/`allowFrom`, chat↔session and chat↔cwd mappings, delivered bookkeeping, the audit tail, and four runtime toggles) are plugin-private bookkeeping written by the plugin itself — never form-editable, and never read by the shipped settings tab, which goes through the `reach` Remote service — so promoting them to volatile `Config` fields would have invented an editable surface that never existed, and moving them into `ctx.storageDomain` would have bought durability at the price of a new hard storage dependency in a plugin whose whole design is zero hard dependencies. **User-visible consequence, stated plainly: owner pairing, chat/workspace bindings, delivery bookkeeping and the audit tail no longer survive a restart, and the `silent`/`notify`/`tasks`/`queueMode` switches fall back to the row config on restart.** What must outlive a restart already lives elsewhere — channel tokens in `ctx.credentials`, configuration in the profile patch. The removed `RuntimeStateSchema` export went with the namespace; it described a contract no host accepts.
- The A7-② ordering hazard is gone rather than fixed: registering the settings face **before** the channel adapters were constructed used to strand two registered namespaces when a constructor threw. There are no namespaces to strand now, and the pin that replaces it asserts the surviving half of the invariant — a constructor throw leaves the page policy unclaimed.
- **The gate that should have caught this, and did not.** The test fixtures handed the plugin a fabricated settings service that offered `register` and a writable scope, so `pnpm test` stayed green while every real profile failed to mount, and `typecheck` could not see it because `ctx.get('settings')` returns `any` and the old call site asserted it away with `as SettingsFace`. The fixture (`tests/fixtures/settings.ts`) now carries ONLY the real `SettingsForms` surface — `configure`, no `register` — and `tests/settings-face.spec.ts` compares it against the installed package instead of against memory: the real class must not carry `register`, every key of the fake must exist on the real class, a `register` call against the fake must throw the way a real profile does, and the plugin mounted with a REAL `SettingsForms` instance must reach `configure`. Replayed against the pre-fix `apply`, that gate fails four tests across three files.
- The CI keyless smoke could not see a dead row either: a plugin that fails to activate does not stop the harness from booting, and the `llm-deepseek` row answers `MISSING_CREDENTIAL` regardless, which the smoke treated as proof that the tree had loaded. The Compat smoke now fails on any `did not activate` warning or `TypeError` in its log before it evaluates that signal.

### Changed

- The host pins move to `0.1.7-rc.1`: every `@deepseek-ai/dsh-*` dev/test pin moves from `0.1.7-alpha.2`, and `dshWorkshop.compatibility.dshVersions` records `0.1.7-rc.1` (appended — the timeline stays append-only). Re-verified against that host line. The declared peer ranges and `engines.dsh` are deliberately **unchanged**: `0.1.7-rc.1` already satisfies their `>=0.1.7-0 <0.2.0` clause, and the family keeps peer ranges wider than the verified line rather than narrowing them to it.
- The retired A7 regressions are replaced rather than re-pointed: `reach-runtime` write failures and namespace registration ordering described surfaces that no longer exist, so the suite now pins what took their place — degrade on a foreign settings service, claim the page policy on the plugin's own fiber exactly once, claim nothing when a constructor throws, and seed runtime state from the row config.

## [0.1.11] - 2026-09-23

### Fixed

- The two inbound-message injections no longer fail to type-check on the `0.1.7` line: the host removed the shared `{ kind: 'plugin', plugin }` message-source catch-all from BOTH layers that used to accept it — the type layer (`MessageSourceMap`) and the persistence layer, which refuses a physical row whose source kind is `'plugin'`, so a cast cannot smuggle one past admission. The bridge now declares this producer's **own** message-source kind in `src/bridge.ts` through a `declare module '@deepseek-ai/dsh-llm'` augmentation — the same producer-owned pattern the host's own producers use — and uses it at both write sites, the busy-path `agent.inject` and the idle-path `agent.followup`. Both stay durable `user/message` rows, so model-visible ⟺ logged is unchanged.

### Changed

- Move the `@deepseek-ai/dsh-*` dev/test pins to `0.1.7-alpha.2` and re-verify both rulers against that line: `typecheck` resolves the local harness checkout through `tsconfig.json` `paths`, `typecheck:ci` the published `0.1.7-alpha.2` faces.
- Every declared host range — `engines.dsh` and the 26 `peerDependencies` bands — gains the `|| >=0.1.7-0 <0.2.0` arm, so the bands now admit the `0.1.7` prerelease line. Under semver's prerelease rule a range whose only prerelease comparators sit on earlier version tuples cannot admit a later alpha, so the previous three-clause form excluded the very host this release targets. No existing arm was removed or narrowed.
- `dshWorkshop.compatibility.dshVersions` gains `0.1.7-alpha.2`, and all five READMEs name the verified line.
- The compat workflow now installs the `0.1.7-alpha.2` host instead of `0.1.6-alpha.2`, so the scheduled end-to-end run exercises the line this package declares.

## [0.1.10] - 2026-09-19

### Added

- `pnpm run check:lockfile` (`scripts/check-lockfile-drift.mjs`) fails fast when `package.json` and `pnpm-lock.yaml` disagree; the probe is read-only and the documented checks chain runs it alongside the other gates.

### Changed

- The release workflow now publishes through **npm trusted publishing** (OIDC) instead of the long-lived `NPM_TOKEN` secret: `setup-node` no longer sets `registry-url` (its empty `_authToken` line made the registry answer 404 on PUT), npm is upgraded to >= 11.5.1 before publishing, and the "NPM_TOKEN is not set -> skip" guard is gone so a missing publisher cannot turn a release into a silent no-op.
## [0.1.9] - 2026-09-18

### Changed

- Carry both Typert strict-codec faces on the wire descriptors: the published `schema` field (0.1.5-rc.2 line) and the `create` factory the 0.1.6-alpha.1 checkout materializes lazily on first use. Both typecheck rulers stay green.
- Widen the 26 `@deepseek-ai/dsh-*` peer ranges with the 0.1.6 tuple clause (`|| >=0.1.6-0 <0.2.0`), so a host on the `0.1.6-alpha.*` line no longer reports an unsatisfied peer. The dev/test pins stay on the published `0.1.5-rc.2` line on purpose: that is the face the `typecheck:ci` ruler measures, while the plain `typecheck` ruler measures the checkout through the `tsconfig.json` `paths`. The five READMEs now quote the three-clause range.
- Declare `dsh.manifestVersion: 1` and `engines.dsh` (the same three-clause range as the peers), so the ecosystem index and the future enforcement face see a manifest contract instead of a bundle-only block.

### Fixed

- A refused write to the `reach-runtime` settings namespace was discarded (`void runtimeScope.replace(...)`), so silent mode, session mappings and audit entries could stop persisting with no signal at all. The rejection is now reported on the plugin logger (`dsh-reach: runtime settings write failed: …`).
- The `reach` and `reach-runtime` namespaces were registered before the channel adapters were constructed. A constructor throw therefore stranded two registered namespaces on a fiber whose mount never completed. Both registrations now happen after the last adapter is built, which a regression test pins with an injected constructor failure (plus a control case proving the normal path still registers both).
- Reading the runtime namespace crashed (`Cannot read properties of undefined (reading 'length')`) when a scope reported "no section yet": the `?? {}` fallback handed `toState` an object without the array fields. The fallback is now a well-formed empty namespace value.

## [0.1.8] - 2026-09-12

### Changed

- Rename the four translated READMEs to `README-<lang>.md`. npm selects the package-page readme as the first markdown file matching its `{README,README.*}` glob (`@npmcli/package-json`, publish path), and that glob order puts `README.<lang>.md` ahead of `README.md` — so npm was serving the Simplified-Chinese file for this package too (measured on 15/15 sampled packages of the family). The new names sit outside the glob, so the English source is served again. No content changed apart from the language-switcher link each translation holds to its siblings, and the repo readme gate still passes. Takes effect with the next release; an already-published version cannot gain a corrected readme retroactively.
- Pin the `@deepseek-ai/dsh-*` dev/test dependencies to the published `0.1.5-rc.2` line and record `0.1.5-rc.2` in `dshWorkshop.compatibility.dshVersions`; the monthly Compat workflow now runs against `0.1.5-rc.2`. The peer range `>=0.1.2-rc.1 <0.2.0 || >=0.1.5-alpha.1 <0.2.0` is unchanged, so no supported host line is dropped.

### Fixed

- The release workflow claimed provenance but never passed the flag: it runs `npm publish --access public`, and npm only attests a token-based publish when `--provenance` is given explicitly. The publish step is now `npm publish --access public --provenance`, matching `dsh-github` and `dsh-plugin-guide`. Takes effect from the next release; an already-published version cannot gain attestations retroactively.

### Docs

- Repair the CHANGELOG structure: a second `## [Unreleased]` heading sat between `[0.1.4]` and `[0.1.1]`, two version sections were out of order, and the top `[Unreleased]` entry ran straight into the next heading. The orphaned entries describe `be59114` (the open `reachChannels` registry plus the QQ/DingTalk/WeCom v2 foundations), which is an ancestor of `v0.1.2` and not of `v0.1.1`, so they now live under `[0.1.2]` where they shipped. Every other entry is unchanged and only moved; the two oldest headings now use the same `- <date>` form as the rest.

## [0.1.7] - 2026-09-10

### Fixed

- Four `@deepseek-ai/*` packages were marked optional peers while `lib/index.js` imports them statically: `dsh-credentials`, `dsh-llm`, `dsh-session` and `dsh-typert-protocol`. A static top-level import is resolved at load, so a bare install (which does not install optional peers) failed with `ERR_MODULE_NOT_FOUND: Cannot find package '@deepseek-ai/dsh-credentials'`. They are now required peers, matching `dsh-draw` and `dsh-github`, which value-import `dsh-credentials` the same way. Verified by packing the tarball into an empty project: `import('dsh-reach')` now resolves (was `ERR_MODULE_NOT_FOUND`).

- The Compat **bare-import** job could never reach its assertion: the scratch project had no `pnpm-workspace.yaml`, so `pnpm add` exited 1 with `ERR_PNPM_IGNORED_BUILDS` (the peer tree pulls in `protobufjs`, which has an install script). Its message goes to stdout, which the step redirects to `/dev/null`, so `set -e` killed the step silently. The scratch project now declares the same `allowBuilds` allowlist the sibling repos use.

## [0.1.6] - 2026-09-10

### Changed

- Pin the `@deepseek-ai/dsh-*` dev/test dependencies to the published `0.1.5-rc.1` line and record `0.1.5-rc.1` in `dshWorkshop.compatibility.dshVersions`; the monthly Compat workflow now runs against `0.1.5-rc.1`. The peer range `>=0.1.2-rc.1 <0.2.0 || >=0.1.5-alpha.1 <0.2.0` is unchanged, so no supported host line is dropped.

### Docs

- Refresh the five-language README compatibility baseline to `dsh-v0.1.5-rc.1` (verified 2026-09-10).

## [0.1.5] - 2026-09-09

### Changed

- Align the `@deepseek-ai/dsh-*` peer ranges to `>=0.1.2-rc.1 <0.2.0 || >=0.1.5-alpha.1 <0.2.0` and pin the dev/test dependencies to the published `0.1.5-alpha.1` line: adaptation to DeepSeek Harness `dsh-v0.1.5-alpha.1` (session format V3, `ctx.agent` removal, `Inbox` type-only interface); runtime behavior is unchanged for every supported host line.
- Record `0.1.5-alpha.1` in `dshWorkshop.compatibility.dshVersions`.

### Docs

- Refresh the five-language README compatibility baseline to `dsh-v0.1.5-alpha.1` (verified 2026-09-09).

## [0.1.4] - 2026-09-07

### Docs

- Fix the DSH plugin badge URL: shields.io rejects the four-segment static badge form with "404 badge not found"; the label now uses the documented double-dash form (`dsh--plugin`), rendering identically; no behavior change.

## [0.1.3] - 2026-09-07

### Fixed

- dshWorkshop manifest: declare the valid `restart-profile` lifecycle activation for omdsh hub intake.
- Align the `@deepseek-ai/dsh-*` peer ranges to `>=0.1.2-rc.1 <0.2.0`: the older `>=0.1.0-rc.8 <0.2.0` band resolved to only the `0.1.0-rc.8` prerelease under registry-driven resolution and broke fresh tarball installs; no behavior change.

### Docs

- Refresh the five-language README support-version wording (GitHub tag `dsh-v0.1.3-alpha.1` leads, npm `0.1.2-rc.1` stays the dependency-pin line) and add the DSH Desktop Market install note; no behavior change.

## [0.1.2] - 2026-09-04

### Added

- **Open channel registry (`reachChannels`)**: the v2 extension point —
  `ctx.get('reachChannels').registerChannel({ id, adapter, priority,
  ownsChatId, startMonitor })` drops a third-party channel into the bridge;
  routing (priority predicate scan over channel-normalized chat ids),
  outbound sends, and monitor lifecycle (attach on register, dispose on
  unregister/`bridge.dispose()`) are all bridge-owned. `bridge.channelStatuses()`
  feeds the settings-page multi-channel view. Verified by
  `tests/registry.spec.ts` + registry routing/monitor tests in
  `tests/bridge.spec.ts`.
- **v2 channel foundations (QQ / DingTalk / WeCom)**: drop-in adapters on the
  `ChannelAdapter` contract, each with a transport seam + fake-transport
  tests. QQ = REST + websocket OpenAPI client on Node built-ins (token +
  gateway + heartbeat + reconnect, `qq:`/`qq:g:`/`qq:c:` chat ids, CQ-tag
  stripping); DingTalk = group-robot webhook outbound with HMAC-SHA256
  signing + conversation-callback normalization (`dt:` ids); WeCom =
  group-robot webhook outbound + AES-256-CBC callback decrypt (echostr +
  message frames), XML parsing, and template-card button-click
  normalization (`wc:` ids). Credentials ride the `dsh-reach/qq-app`,
  `dsh-reach/dingtalk-webhook`, and `dsh-reach/wecom-webhook` grant records.
  Real-device verification is pending (documented). Built-in channels now
  register through the same registry path.

### Changed

- Align the devDependency pins to the published dsh `0.1.2-rc.1` line (26 `@deepseek-ai/dsh-*` packages), the `dshWorkshop` compatibility list, and the compat workflow's CLI/base/headless installs; the five-language README status lines move to v0.1.2. No behavior change (the seam re-check on the 0.1.3-alpha.1 checkout found no consumer-facing break; `Session.append` keeps its surface-only third parameter).

## [0.1.1] - 2026-09-03

### Added

- **Loose coupling & unload safety**: zero hard service dependencies
  (`inject: []`) — every feature gates on `ctx.get` and degrades (settings
  → in-memory state; tools/commands/webServer/systemPrompt → surface
  skipped; credentials → row-config tokens only); `bridge.dispose()` settles
  every pending decision on unload (approval → `'unavailable'`, question →
  empty answer) so unloading never strands the answerer chain; the
  `credentials/record-updated` monitor listener is now disposed with its
  effect. Verified by `tests/lifecycle.spec.ts` (full/minimal/no-settings
  compositions) + a `dispose()` regression test; the degradation matrix is
  documented in `ARCHITECTURE.md`.
- **Phase 3 (part 2) — Feishu adapter**: the Feishu/Lark channel adapter
  (transport seam + SDK-backed WS long connection, app credentials from the
  `dsh-reach/feishu-app` grant record, @-mention gating for groups,
  interactive decision cards with button values mapped to `P{n}=` replies,
  `oc_` chat-id routing); fake-transport tests. Real-device verification is
  pending (documented).
- **Phase 4 (local closure)**: the contract-drift gate
  (`check:contract-drift` — asserts the 10 host seams `dsh-reach` depends on
  still export their required faces against the published peers) and the
  credential-leak gate (`check:credential-leak` — scans the shipped surface
  for API-key/Telegram-token/Bearer/bot_token literals); both wired into the
  check chain and CI.
- **Phase 3 (part 1) — multi-channel validation**: the Telegram channel
  adapter (fetch-based Bot API long polling, zero SDK dependencies, token
  from the `dsh-reach/telegram-token` credential or the `telegramToken` row
  config, deleteWebhook + offset tracking, 401/409 session-invalid surfacing,
  typing actions); Bridge multi-adapter routing (`adapters` list +
  `adapterFor(chatId)`, numeric chat ids route to Telegram, everything else
  to weixin); a fake Bot API server test suite.
- **Phase 2 — decision & command enhancements**: decision auth code
  (`authCode`, replies must carry `:<code>`); rule-based natural-language
  decisions (全部拒绝 / 全部批准 / 批准第N张 / 同意 …; the LLM fallback stays a
  TODO); `/workspace list|switch` (per-chat cwd override applied to new
  sessions), `/session list|new|status` (live agents), `/preset
  list|switch`, `/model status`, `/perm status|switch`; the open push surface
  (`ctx.reachPush.notify()` + `POST /reach/api/push` loopback endpoint with
  optional bearer token + the `reach/sent` event); busy-task progress digest
  (`digestSec`, off = 0).
- Tests: 42 vitest cases (auth code, natural-language decisions, workspace
  override persistence, session reset, busy digest, push authorization +
  `reach/sent` emission).

## [0.1.0] - 2026-09-03

### Added

- **Phase 1 — WeChat single-channel MVP**: the `weixin` iLink channel adapter
  (protocol/auth/monitor/media ported from pan17/dsh-wechat 0.7.2, MIT, with
  the openclaw-weixin PR #161 `-14` recovery contract); the decision bridge
  (deferred-answerer listeners on `approval/request` / `user-questions/request`,
  stable `#token` card ids + `P{n}` numbering, narrowed decision capture,
  multi-card bare-reply guard, `/rp` `/rq`, timeout policies
  `delegate`/`reject`/`wait`, delivered-set persistence); per-user fail-closed
  security (owner bootstrap pairing + allowlist + bounded audit tail); the
  `reach` Remote service (status/config/relogin/logout) with the hand-written
  TYPERT manifest; the settings tab (settings.plugins.tab, en/zh); bridge-owned
  slash commands through the official `ctx.commands` registry; the `reach_send`
  tool with an outbound file fence; outbound ordered queue with per-window
  budget and FIFO re-queue; silent mode; `notifyTaskEvents` gate; the
  channel-source prompt section.
- Config: Schemastery schema with fail-loud `resolveConfig` (channel, security,
  budget, and policy knobs); runtime state persisted through the
  `reach-runtime` settings namespace; bot session token stored as a
  credentials grant record (`dsh-reach/weixin-session`).
- Tests: 32 vitest cases (config bounds, decision parsing, card mirroring,
  token/numbered replies, multi-card guard, `/rp`, timeout policies,
  narrowed capture, authorization, silent relay, turn/end gate, budget/FIFO
  re-queue) plus the built-artifact entry-contract check.
