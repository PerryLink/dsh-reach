/**
 * The `dsh-reach` bridge: wires the channel adapter, per-user security, the
 * decision module, session routing, and the outbound ordered queue together.
 *
 * Official seams used: `approval/request` / `user-questions/request`
 * waterfalls (deferred answerer), `agent.followup` / `agent.inject` inbound,
 * `session/event` + `agent/error` + `agent/status` outbound observation,
 * `ctx.commands.execute` passthrough, `ctx.systemPrompt.context` channel
 * hint, `ctx.agents.create` session creation.
 */

import type { Context } from '@deepseek-ai/cordis'
import crypto from 'node:crypto'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { ContextFormed } from '@deepseek-ai/dsh-llm'

type WorkspaceLike = {
  readonly id?: string
  readonly title?: string
  readonly path?: string
  readonly paths?: readonly string[]
  readonly defaultEnvironmentId?: string
}

type RegistryLike = {
  list(): readonly WorkspaceLike[]
  environments?: { mainDirectory?(environmentId: string): string | undefined }
}

function workspaceDirectory(registry: RegistryLike, workspace: WorkspaceLike): string | undefined {
  const env = registry.environments
  if (env !== undefined && typeof env.mainDirectory === 'function' && typeof workspace.defaultEnvironmentId === 'string') {
    try {
      const directory = env.mainDirectory(workspace.defaultEnvironmentId)
      if (typeof directory === 'string' && directory.length > 0) return directory
    } catch {
      // Older hosts lack `environments`; keep the legacy path fallback below.
    }
  }
  return workspace.path ?? workspace.paths?.[0]
}

/**
 * Producer-owned message attribution for the messages this bridge injects into
 * a session.
 *
 * The harness's `MessageSourceMap` is a merge-extensible sum type: each
 * producer declares its own `kind` in its own module, and the retired
 * catch-all `{ kind: 'plugin', plugin }` shape no longer exists. It is gone
 * from BOTH layers that used to accept it — the type layer
 * (`packages/llm/llm/src/message.ts`) and the persistence layer
 * (`session-format-v3-to-v4/src/message-sources.ts`), which refuses a physical
 * row whose source `kind` is `'plugin'`, so a cast cannot smuggle one past
 * admission. The host's own producers do exactly this (`tool-jobs` declares
 * `{ kind: 'tool-jobs' } & ContextFormed`).
 *
 * Nothing in this package folds messages by source, so the retired spelling
 * only has to stay LOADABLE, which the host's own V3-to-V4 migration supplies.
 */
declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    /** Messages this bridge injects on behalf of an inbound chat message. */
    'dsh-reach': { kind: 'dsh-reach' } & ContextFormed
  }
}

// DSH 0.4.0-alpha.3 / 0.4.0-rc.1 moved MessageSourceMap augmentation to '@deepseek-ai/dsh-llm/types'.
declare module '@deepseek-ai/dsh-llm/types' {
  interface MessageSourceMap {
    /** Messages this bridge injects on behalf of an inbound chat message. */
    'dsh-reach': { kind: 'dsh-reach' } & ContextFormed
  }
}
import type { ApprovalOutcome, ApprovalRequest } from '@deepseek-ai/dsh-user-approval'
import type { AskUserQuestionAnswer, AskUserQuestionRequest } from '@deepseek-ai/dsh-user-questions'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { SessionId } from '@deepseek-ai/dsh-session'
import type { ChannelAdapter, ChannelStatus, InboundMessage } from './channel.ts'
import type { ChannelRegistration, ChannelRegistry } from './registry.ts'
import {
  isDecisionShaped,
  parseNaturalDecision,
  parseDecisionReply,
  rejectAllApprovals,
  rejectAllQuestions,
  renderApprovalCard,
  renderQuestionCard,
  resolveApprovalValue,
  resolveQuestionValue,
  shortToken,
  verifyDecisionAuth,
  type PendingApproval,
  type PendingCard,
  type PendingQuestion,
} from './decision.ts'
import {
  admitSender,
  appendAudit,
  emptySecurity,
  isAuthorized,
  withAllowFrom,
  type AuditEntry,
  type SecurityState,
} from './security.ts'
import type { ResolvedConfig } from './config.ts'

/**
 * Runtime state. Only `security` (owner/allowlist) is persisted to disk; every
 * other field is in-memory and resets with the process.
 */
export interface ReachRuntimeState {
  readonly security: SecurityState | undefined
  readonly chatSessions: Record<string, string> | undefined
  readonly workspaceCwd: Record<string, string> | undefined
  readonly delivered: readonly string[] | undefined
  readonly audit: readonly AuditEntry[] | undefined
  readonly silent: boolean | undefined
  readonly crossSessionNotify: boolean | undefined
  readonly notifyTaskEvents: boolean | undefined
  readonly queueMode: 'queue' | 'steer' | undefined
}

export interface BridgeDeps {
  readonly ctx: Context
  readonly config: ResolvedConfig
  /**
   * Channel adapters in priority order; weixin is the default fallback.
   * Optional once a {@link ChannelRegistry} is supplied: the registry wins
   * for routing, this list only backstops registry-less constructions.
   */
  readonly adapters: readonly ChannelAdapter[]
  /** Open channel registry (the `reachChannels` service); monitors for its entries are owned by the bridge. */
  readonly registry?: ChannelRegistry
  /** read/write the persisted runtime state. */
  readonly readState: () => ReachRuntimeState
  readonly writeState: (next: ReachRuntimeState) => void
  readonly log: (message: string) => void
}

interface OutboundEntry {
  readonly chatId: string
  readonly text: string
}

/** ES2022-safe deferred (Promise.withResolvers needs lib ES2024). */
interface Deferred<T> {
  readonly promise: Promise<T>
  readonly resolve: (value: T) => void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((resolver) => { resolve = resolver })
  return { promise, resolve }
}

/** Deferred-answerer waterfall listener — returns the held promise. */
export type ApprovalAnswerer = (
  request: ApprovalRequest,
  next: () => Promise<ApprovalOutcome>,
) => Promise<ApprovalOutcome>

export type QuestionAnswerer = (
  request: AskUserQuestionRequest,
  next: () => Promise<AskUserQuestionAnswer>,
) => Promise<AskUserQuestionAnswer>

export class Bridge {
  private readonly pendingByUser = new Map<string, PendingCard[]>()
  /** Latest assistant text per session held back for turn-end delivery in silent mode. */
  private readonly silentFinal = new Map<string, string>()
  private cardSeq = 0
  private readonly runningAgents = new Set<Agent>()
  private readonly imSessions = new Set<string>()
  private readonly chatQueues = new Map<string, string[]>()
  private readonly outbound = new Map<string, OutboundEntry[]>()
  private budgetWindowStart = Date.now()
  private budgetUsed = 0
  /** Monitor disposers per registered channel (startMonitor results). */
  private readonly monitorDisposers = new Map<ChannelRegistration, () => void>()
  private stopWatchingRegistry: (() => void) | undefined

  constructor(private readonly deps: BridgeDeps) {
    if (deps.registry !== undefined) {
      for (const entry of deps.registry.list()) this.attachChannel(entry)
      this.stopWatchingRegistry = deps.registry.watch((entry, event) => {
        if (event === 'add') this.attachChannel(entry)
        else this.detachChannel(entry)
      })
    }
  }

  /** Start one channel's monitor (no-op without `startMonitor`) and keep its disposer. */
  private attachChannel(entry: ChannelRegistration): void {
    if (this.monitorDisposers.has(entry)) return
    const dispose = entry.startMonitor?.((message) => this.handleInbound(message))
    this.monitorDisposers.set(entry, dispose ?? (() => {}))
  }

  private detachChannel(entry: ChannelRegistration): void {
    const dispose = this.monitorDisposers.get(entry)
    if (!dispose) return
    this.monitorDisposers.delete(entry)
    dispose()
  }

  private state(): ReachRuntimeState {
    return this.deps.readState()
  }

  private persist(patch: Partial<ReachRuntimeState>): void {
    this.deps.writeState({ ...this.state(), ...patch })
  }

  private authorizedUsers(): string[] {
    const security = this.state().security ?? emptySecurity()
    const users = new Set<string>(security.allowFrom)
    if (security.owner) users.add(security.owner)
    return [...users]
  }

  /** First authorized user (single-user deployments: the owner). */
  firstUser(): string | undefined {
    return this.authorizedUsers()[0]
  }

  /** Route one chat id to its channel adapter (registry first, then the legacy heuristics). */
  adapterFor(chatId: string): ChannelAdapter {
    const viaRegistry = this.deps.registry?.resolve(chatId)?.adapter
    if (viaRegistry) return viaRegistry
    const feishu = this.deps.adapters.find((adapter) => adapter.id === 'feishu')
    if (feishu && chatId.startsWith('oc_')) return feishu
    const telegram = this.deps.adapters.find((adapter) => adapter.id === 'telegram')
    if (telegram && /^[-0-9]+$/u.test(chatId)) return telegram
    return this.deps.adapters.find((adapter) => adapter.id === 'weixin') ?? this.deps.adapters[0] ?? this.fallbackAdapter
  }

  private readonly fallbackAdapter: ChannelAdapter = {
    id: 'null',
    capabilities: { text: true, image: false, file: false, voice: false, typing: false, cards: false },
    status: () => ({ phase: 'unconfigured', accountId: undefined, userId: undefined, monitorRunning: false, lastError: undefined }),
    start: () => {},
    send: async () => {},
    login: async () => '',
    logout: async () => {},
    typing: async () => {},
  }

  /** Whether one sender is currently authorized (owner or allowlisted). */
  isAuthorized(user: string): boolean {
    return isAuthorized(user, this.state().security ?? emptySecurity())
  }

  /** Number of agents currently running a turn (busy-digest driver). */
  busyCount(): number {
    return this.runningAgents.size
  }

  /**
   * Unload cleanup: settle every held decision promise so unloading the
   * plugin never strands a pending approval (the answerer chain must keep
   * flowing — settle `'unavailable'` and let the service fail closed), clear
   * card timers, stop every channel monitor, and drop the in-memory
   * outbound/inbound queues.
   */
  dispose(): void {
    for (const cards of this.pendingByUser.values()) {
      for (const card of cards) {
        if (card.timer) clearTimeout(card.timer)
        if (card.kind === 'approval') card.resolve('unavailable')
        else card.resolve({ answers: [] })
      }
    }
    this.pendingByUser.clear()
    this.silentFinal.clear()
    this.outbound.clear()
    this.chatQueues.clear()
    this.runningAgents.clear()
    for (const dispose of this.monitorDisposers.values()) dispose()
    this.monitorDisposers.clear()
    this.stopWatchingRegistry?.()
    this.stopWatchingRegistry = undefined
  }

  /** One registered channel by id (registry-backed). */
  channelById(id: string): ChannelAdapter | undefined {
    return this.deps.registry?.get(id)?.adapter
      ?? this.deps.adapters.find((adapter) => adapter.id === id)
  }

  /** Status rows for every registered channel (settings page multi-channel view). */
  channelStatuses(): readonly { id: string; phase: ChannelStatus['phase']; accountId: string | undefined; monitorRunning: boolean; lastError: string | undefined }[] {
    const entries = this.deps.registry !== undefined
      ? this.deps.registry.list().map((entry) => entry.adapter)
      : this.deps.adapters
    return entries.map((adapter) => {
      const status = adapter.status()
      return {
        id: adapter.id,
        phase: status.phase,
        accountId: status.accountId,
        monitorRunning: status.monitorRunning,
        lastError: status.lastError,
      }
    })
  }

  /** Replace the sender allowlist (settings page write path). */
  patchSecurity(users: readonly string[]): void {
    const security = this.state().security ?? emptySecurity()
    const next = withAllowFrom(security, users)
    if (next.owner === undefined && next.allowFrom.length === 0 && next.pairingCode !== undefined) {
      this.deps.log(`pairing required — send this one-time code from the first IM chat: ${next.pairingCode}`)
    }
    this.persist({ security: next })
  }

  // ── Console data accessors (Phase 2 command surface) ─────────────────────

  /** /workspace list — registered workspaces with their session counts. */
  workspaceList(): string {
    const registry = this.deps.ctx.get('workspaceRegistry') as
      | RegistryLike
      | undefined
    if (!registry) return '工作区服务未挂载。'
    const list = registry.list()
    if (list.length === 0) return '暂无工作区。'
    return list.map((workspace, index) => `${index + 1}. ${workspace.title ?? workspaceDirectory(registry, workspace) ?? '?'}`).join('\n')
  }

  /** /workspace switch — bind the chat's future sessions to a workspace path or index. */
  switchWorkspace(sender: string, arg: string): string {
    const registry = this.deps.ctx.get('workspaceRegistry') as
      | RegistryLike
      | undefined
    if (!registry) return '工作区服务未挂载。'
    const list = registry.list()
    const index = Number(arg)
    const target = Number.isInteger(index) && index >= 1 && index <= list.length
      ? list[index - 1]
      : list.find((workspace) => workspaceDirectory(registry, workspace) === arg || workspace.paths?.includes(arg) || workspace.title === arg)
    if (!target) return '未找到该工作区（用 /workspace 查看编号）。'
    const pathValue = workspaceDirectory(registry, target)
    if (!pathValue) return '该工作区没有可用路径。'
    const workspaceCwd = { ...(this.state().workspaceCwd ?? {}), [sender]: pathValue }
    this.persist({ workspaceCwd })
    return `已切换工作区: ${pathValue}（新会话生效；/session new 可立即创建）。`
  }

  /** /session list — live agents only (cold-session wake is a Phase 2 TODO over sessionQuery). */
  sessionList(): string {
    const agents = this.deps.ctx.agents.list() as readonly { readonly session: { readonly id: string } }[]
    if (agents.length === 0) return '暂无活跃会话。'
    return agents.map((agent, index) => `${index + 1}. ${agent.session.id.slice(0, 8)}`).join('\n')
  }

  /** /session new — forget the chat binding so the next inbound creates a fresh session. */
  newChatSession(sender: string): string {
    const chatSessions = { ...(this.state().chatSessions ?? {}) }
    delete chatSessions[sender]
    this.persist({ chatSessions })
    return '下一条消息将在当前工作区创建新会话。'
  }

  /** /preset list — agent presets available to the user's bound agent. */
  async presetList(): Promise<string> {
    const presets = this.deps.ctx.get('agentPresets') as
      | { list(): Promise<readonly { readonly id?: string; readonly name?: string }[]> }
      | undefined
    if (!presets) return 'Preset 服务未挂载。'
    const list = await presets.list()
    if (list.length === 0) return '暂无 Preset。'
    return list.map((preset, index) => `${index + 1}. ${preset.name ?? preset.id ?? '?'}`).join('\n')
  }

  /** /preset switch — recompose the user's bound agent on the selected preset. */
  async presetSwitch(sender: string, arg: string): Promise<string> {
    const presets = this.deps.ctx.get('agentPresets') as
      | { list(): Promise<readonly { readonly id: string; readonly name?: string }[]>; select(agent: unknown, id: string): Promise<unknown> }
      | undefined
    if (!presets) return 'Preset 服务未挂载。'
    const agent = this.agentFor(sender)
    if (!agent) return '当前没有可切换的会话（先发一条消息）。'
    const list = await presets.list()
    const index = Number(arg)
    const target = Number.isInteger(index) && index >= 1 && index <= list.length
      ? list[index - 1]
      : list.find((preset) => preset.name === arg || preset.id === arg)
    if (!target) return '未找到该 Preset（用 /preset 查看编号）。'
    await presets.select(agent, target.id)
    return `已切换 Preset: ${target.name ?? target.id}。`
  }

  /** /model-status — the default model selection. */
  modelStatus(): string {
    const models = this.deps.ctx.get('agentDefaultModel') as
      | { currentSelection(): unknown }
      | undefined
    if (!models) return '模型服务未挂载。'
    try {
      return `当前默认模型: ${JSON.stringify(models.currentSelection())}`
    } catch (error: unknown) {
      return `读取失败: ${String(error)}`
    }
  }

  /** /perm status — the bound session's permission preset name. */
  permStatus(sender: string): string {
    const perms = this.deps.ctx.get('permissionPresets') as
      | { current(session: unknown): string }
      | undefined
    const agent = this.agentFor(sender)
    if (!perms || !agent) return '权限服务未挂载或当前无会话。'
    return `当前权限: ${perms.current(agent.session)}`
  }

  /** /perm switch — set the bound session's permission preset. */
  permSwitch(sender: string, name: string): string {
    const perms = this.deps.ctx.get('permissionPresets') as
      | { resolve(name: string): unknown; set(session: unknown, name: string): void }
      | undefined
    const agent = this.agentFor(sender)
    if (!perms || !agent) return '权限服务未挂载或当前无会话。'
    try {
      perms.resolve(name)
    } catch {
      return '未找到该权限预设。'
    }
    perms.set(agent.session, name)
    return `已切换权限: ${name}。`
  }

  private agentFor(sender: string): { readonly session: unknown } | undefined {
    const sessionId = this.state().chatSessions?.[sender]
    if (!sessionId) return undefined
    const agent = this.deps.ctx.agents.get(SessionId(sessionId))
    return (agent ?? undefined) as { readonly session: unknown } | undefined
  }

  // ── Decision waterfalls ─────────────────────────────────────────────────

  readonly onApproval: ApprovalAnswerer = (request, next) => {
    const agent = request.agent
    const users = this.authorizedUsers()
    if (users.length === 0) return next()
    const token = shortToken(request.callId ?? crypto.randomUUID())
    const sessionId = agent.session.id
    const bound = this.userForSession(sessionId)
    const boundUser = bound !== undefined && users.includes(bound) ? bound : undefined
    const recipient = boundUser ?? users[0]
    if (recipient === undefined) return next()
    const shouldPush = this.state().crossSessionNotify !== false || boundUser !== undefined
    if (!shouldPush) return next()
    const holder = deferred<ApprovalOutcome>()
    const card: PendingApproval = {
      kind: 'approval',
      token,
      agent,
      toolName: request.toolName,
      reason: request.reason,
      requestedAt: Date.now(),
      number: 0,
      resolve: (outcome) => {
        holder.resolve(outcome)
        this.settleCard(recipient, card)
      },
    }
    this.admit(recipient, card)
    this.deliverCard(recipient, card, sessionId)
    if (this.deps.config.cardTimeoutSec > 0 && this.deps.config.approvalOnTimeout !== 'wait') {
      card.timer = setTimeout(() => {
        this.settleCard(recipient, card)
        if (this.deps.config.approvalOnTimeout === 'delegate') {
          void next().then(card.resolve, () => card.resolve('unavailable'))
        } else {
          card.resolve('rejected')
        }
      }, this.deps.config.cardTimeoutSec * 1000)
      card.timer.unref?.()
    }
    request.signal?.addEventListener('abort', () => card.resolve('cancelled'), { once: true })
    return holder.promise
  }

  readonly onQuestion: QuestionAnswerer = (request, next) => {
    const agent = request.agent
    if (!agent) return next()
    const users = this.authorizedUsers()
    if (users.length === 0) return next()
    const token = shortToken(crypto.randomUUID())
    const sessionId = agent.session.id
    const bound = this.userForSession(sessionId)
    const boundUser = bound !== undefined && users.includes(bound) ? bound : undefined
    const recipient = boundUser ?? users[0]
    if (recipient === undefined) return next()
    const shouldPush = this.state().crossSessionNotify !== false || boundUser !== undefined
    if (!shouldPush) return next()
    const holder = deferred<AskUserQuestionAnswer>()
    const card: PendingQuestion = {
      kind: 'question',
      token,
      agent,
      request,
      requestedAt: Date.now(),
      number: 0,
      resolve: (answer) => {
        holder.resolve(answer ?? { answers: [] })
        this.settleCard(recipient, card)
      },
    }
    this.admit(recipient, card)
    this.deliverCard(recipient, card, sessionId)
    if (this.deps.config.cardTimeoutSec > 0 && this.deps.config.approvalOnTimeout !== 'wait') {
      card.timer = setTimeout(() => {
        this.settleCard(recipient, card)
        if (this.deps.config.approvalOnTimeout === 'delegate') {
          void next().then(card.resolve, () => card.resolve({ answers: [] }))
        } else {
          card.resolve({ answers: [] })
        }
      }, this.deps.config.cardTimeoutSec * 1000)
      card.timer.unref?.()
    }
    request.signal?.addEventListener('abort', () => card.resolve({ answers: [] }), { once: true })
    return holder.promise
  }

  private admit(user: string, card: PendingCard): void {
    this.cardSeq += 1
    card.number = this.cardSeq
    const pendings = this.pendingByUser.get(user) ?? []
    pendings.push(card)
    this.pendingByUser.set(user, pendings)
    // Persist the delivered marker so replays never re-push an answered card.
    const delivered = this.state().delivered ?? []
    if (!delivered.includes(card.token)) this.persist({ delivered: [...delivered, card.token].slice(-1000) })
  }

  private settleCard(user: string, card: PendingCard): void {
    if (card.timer) clearTimeout(card.timer)
    const pendings = (this.pendingByUser.get(user) ?? []).filter((entry) => entry !== card)
    this.pendingByUser.set(user, pendings)
  }

  private deliverCard(user: string, card: PendingCard, sessionId: string): void {
    const label = { workspaceLabel: '任意工作区', sessionLabel: sessionId.slice(0, 8) }
    const text = card.kind === 'approval'
      ? renderApprovalCard(card, label)
      : renderQuestionCard(card, label)
    const authHint = this.deps.config.authCode
      ? `\n🔑 已启用授权码：回复末尾追加 :<授权码>（例：1:<授权码>）。`
      : ''
    void this.sendText(user, `${text}${authHint}`)
  }

  // ── Inbound ─────────────────────────────────────────────────────────────

  /** Handle one normalized inbound message. */
  handleInbound(message: InboundMessage): void {
    const sender = message.sender
    const textPart = message.parts.find((part): part is Extract<(typeof message.parts)[number], { type: 'text' }> => part.type === 'text')
    const text = textPart?.text ?? ''

    // Fail-closed admission. An owner is only produced from the allowlist, or
    // (while the allowlist is empty) by presenting the one-time pairing code;
    // the first sender alone never becomes the owner.
    const current = this.state().security ?? emptySecurity()
    const admission = admitSender(sender, text.trim(), current)
    if (admission.state !== current) this.persist({ security: admission.state })
    if (!admission.authorized) {
      this.persist({
        audit: appendAudit(this.state().audit ?? [], {
          at: new Date().toISOString(),
          kind: 'ignored',
          sender,
          detail: admission.audit,
        }),
      })
      if (!this.deps.config.denyUnauthorized) void this.sendText(sender, admission.notice)
      return
    }
    if (admission.notice) {
      this.persist({
        audit: appendAudit(this.state().audit ?? [], {
          at: new Date().toISOString(),
          kind: 'auth',
          sender,
          detail: admission.audit,
        }),
      })
      void this.sendText(sender, admission.notice)
      // The pairing code itself is the credential; never forward it to the agent.
      if (admission.consume) return
    }
    this.persist({ audit: appendAudit(this.state().audit ?? [], { at: new Date().toISOString(), kind: 'inbound', sender, detail: message.parts.map((part) => part.type).join(',') }) })

    // Decision capture (narrowed): only decision-shaped replies are consumed.
    const pendings = this.pendingByUser.get(sender) ?? []
    const trimmed = text.trim()
    if (isDecisionShaped(trimmed)) {
      if (pendings.length === 0) {
        void this.sendText(sender, '⚠️ 该卡片不存在或已处理。')
        return
      }
      // Single gate for every decision shape: no code, no decision.
      const verified = verifyDecisionAuth(trimmed, this.deps.config.authCode)
      if (!verified.ok) {
        void this.sendText(sender, '⚠️ 需要授权码：请在回复末尾追加 :<授权码>（例：1:<授权码> / P1=1:<授权码> / /rp:<授权码>）。')
        return
      }
      if (/^[12]$/u.test(verified.text) && pendings.length > 1) {
        void this.sendText(sender, `⚠️ 当前有 ${pendings.length} 张卡待处理，裸回复已拦截。请用编号指定，例如 P1=1 或 P1=Q1=2（/history 可重看）。`)
        return
      }
      if (this.applyDecision(sender, pendings, verified.text)) return
      void this.sendText(sender, '⚠️ 该卡片不存在或已处理。')
      return
    }

    if (text.startsWith('/')) {
      void this.dispatchSlash(sender, text)
      return
    }
    this.submitToAgent(sender, message)
  }

  /**
   * Apply one already-authorized decision text: the rule-based natural
   * language table first, then the structured `P{n}=` / `#token=` / bare /
   * `/rp` / `/rq` parser. Returns true when the text was consumed.
   */
  private applyDecision(sender: string, pendings: PendingCard[], text: string): boolean {
    const natural = parseNaturalDecision(text)
    if (natural?.kind === 'reject-all') {
      const count = rejectAllApprovals(pendings) + rejectAllQuestions(pendings)
      void this.sendText(sender, `已拒绝全部 ${count} 张卡。`)
      this.persist({ audit: appendAudit(this.state().audit ?? [], { at: new Date().toISOString(), kind: 'decision', sender, detail: `nl reject-all ${count}` }) })
      return true
    }
    if (natural?.kind === 'approve-all') {
      let count = 0
      for (const card of pendings) {
        if (card.kind === 'approval') {
          card.resolve('allowed-once')
          count++
        }
      }
      void this.sendText(sender, `已批准全部 ${count} 张权限卡。`)
      return true
    }
    if (natural?.kind === 'numbered') {
      const card = pendings.find((entry) => entry.number === natural.number)
      if (!card) {
        void this.sendText(sender, `⚠️ 第 ${natural.number} 张卡不存在或已处理。`)
        return true
      }
      if (card.kind === 'approval') card.resolve(natural.approve ? 'allowed-once' : 'rejected')
      else card.resolve(natural.approve ? { answers: [] } : undefined)
      void this.sendText(sender, `${natural.approve ? '✅ 已批准' : '🚫 已拒绝'} P${card.number}。`)
      return true
    }
    if (natural?.kind === 'approve-single' && pendings.length === 1) {
      const card = pendings[0]
      if (!card) return false
      if (card.kind === 'approval') card.resolve('allowed-once')
      void this.sendText(sender, '✅ 已批准。')
      return true
    }
    const reply = parseDecisionReply(text)
    if (reply === undefined) return false
    this.handleDecisionReply(sender, pendings, reply)
    return true
  }

  private handleDecisionReply(sender: string, pendings: PendingCard[], reply: ReturnType<typeof parseDecisionReply>): void {
    if (!reply) return
    if (reply.kind === 'rp') {
      const count = rejectAllApprovals(pendings)
      this.persist({ audit: appendAudit(this.state().audit ?? [], { at: new Date().toISOString(), kind: 'decision', sender, detail: `rp rejected ${count} approval(s)` }) })
      void this.sendText(sender, `已拒绝 ${count} 张权限卡。`)
      return
    }
    if (reply.kind === 'rq') {
      const count = rejectAllQuestions(pendings)
      this.persist({ audit: appendAudit(this.state().audit ?? [], { at: new Date().toISOString(), kind: 'decision', sender, detail: `rq rejected ${count} question(s)` }) })
      void this.sendText(sender, `已拒绝 ${count} 张提问卡。`)
      return
    }
    let target: PendingCard | undefined
    if (reply.kind === 'by-token') {
      target = pendings.find((card) => card.token === reply.token)
    } else if (reply.kind === 'by-number') {
      target = pendings.find((card) => card.number === reply.number && (reply.question ? card.kind === 'question' : card.kind === 'approval'))
    } else if (reply.kind === 'bare') {
      target = pendings.length === 1 ? pendings[0] : undefined
    } else {
      return
    }
    if (!target) {
      void this.sendText(sender, '⚠️ 该卡片不存在或已处理。')
      return
    }
    // The auth code was already enforced (and stripped) by the single gate in
    // `handleInbound`; by the time a reply reaches here it is authorized.
    const value = reply.value
    if (target.kind === 'approval') {
      const outcome = resolveApprovalValue(target, value)
      if (outcome === undefined) {
        void this.sendText(sender, '⚠️ 无法识别该决策（1 允许一次 / 2 拒绝）。')
        return
      }
      target.resolve(outcome)
      void this.sendText(sender, outcome === 'allowed-once' ? `✅ 已允许 ${target.toolName}（一次）。` : `🚫 已拒绝 ${target.toolName}。`)
    } else {
      const questionIndex = 0
      const answer = resolveQuestionValue(target, questionIndex, value)
      target.resolve(answer)
      void this.sendText(sender, '✅ 已作答提问卡。')
    }
    this.persist({ audit: appendAudit(this.state().audit ?? [], { at: new Date().toISOString(), kind: 'decision', sender, detail: `${target.token} decided` }) })
  }

  private async dispatchSlash(sender: string, line: string): Promise<void> {
    const sessionId = this.state().chatSessions?.[sender]
    const agent = sessionId ? this.deps.ctx.agents.get(SessionId(sessionId)) : undefined
    const commands = this.deps.ctx.get('commands')
    if (agent && commands) {
      const parsed = /^\/([a-z][a-z0-9_-]*)(.*)$/iu.exec(line)
      const name = parsed?.[1]
      if (name && commands.find(agent, name) !== undefined) {
        const result = await commands.execute(agent, line, [], new AbortController().signal)
        if (result !== undefined) {
          const text = result.result.kind === 'success' ? (result.result.text ?? 'ok') : `⚠️ ${result.result.text}`
          void this.sendText(sender, text)
          return
        }
      }
    }
    // Unknown slash command: forward to the agent as text (pan17 semantics).
    this.submitToAgent(sender, { sender, chatId: sender, parts: [{ type: 'text', text: line }] })
  }

  private submitToAgent(sender: string, message: InboundMessage): void {
    const sessionId = this.ensureSession(sender)
    const agent = this.deps.ctx.agents.get(SessionId(sessionId))
    if (!agent) {
      void this.sendText(sender, '⚠️ 会话创建失败，请稍后重试。')
      return
    }
    const text = message.parts.filter((part): part is Extract<typeof message.parts[number], { type: 'text' }> => part.type === 'text')
      .map((part) => part.text)
      .join('\n')
    const attachmentLines = message.parts
      .filter((part) => part.type === 'image' || part.type === 'file')
      .map((part) => `[附件: ${part.path}]`)
    const content = [text, ...attachmentLines].filter(Boolean).join('\n')
    const userMessage = createUserMessage({
      content: [{ type: 'text', text: content }],
      source: { kind: 'dsh-reach' },
    })
    if (this.runningAgents.has(agent)) {
      const mode = this.state().queueMode ?? this.deps.config.queueMode
      if (mode === 'steer') {
        agent.inject(userMessage)
        void this.sendText(sender, '🔀 已插入当前轮次（steer）。')
      } else {
        const queue = this.chatQueues.get(sender) ?? []
        if (queue.length >= this.deps.config.maxQueue) queue.shift()
        queue.push(content)
        this.chatQueues.set(sender, queue)
        void this.sendText(sender, `⏳ agent 正在处理中，已排队（第 ${queue.length} 条）。完成后自动继续。`)
      }
      return
    }
    agent.followup(userMessage)
  }

  private ensureSession(sender: string): string {
    const existing = this.state().chatSessions?.[sender]
    if (existing && this.deps.ctx.agents.get(SessionId(existing))) return existing
    const sessionId = SessionId(crypto.randomUUID())
    const cwd = this.state().workspaceCwd?.[sender] ?? this.deps.config.cwd
    void this.deps.ctx.agents.create({
      sessionId,
      ...(cwd ? { meta: { cwd } } : {}),
    }).then((handle) => {
      this.imSessions.add(sessionId)
      void handle
    }).catch((error: unknown) => {
      this.deps.log(`session create failed: ${String(error)}`)
    })
    const chatSessions = { ...(this.state().chatSessions ?? {}), [sender]: sessionId }
    this.persist({ chatSessions })
    return sessionId
  }

  // ── Outbound ────────────────────────────────────────────────────────────

  /** Queue a text for one authorized user; the pump drains within the budget. */
  sendText(user: string, text: string): Promise<void> {
    const entries = this.outbound.get(user) ?? []
    entries.push({ chatId: user, text })
    this.outbound.set(user, entries)
    void this.pump(user)
    return Promise.resolve()
  }

  private async pump(user: string): Promise<void> {
    const entries = this.outbound.get(user) ?? []
    if (entries.length === 0) return
    const now = Date.now()
    if (now - this.budgetWindowStart >= this.deps.config.windowSec * 1000) {
      this.budgetWindowStart = now
      this.budgetUsed = 0
    }
    while (entries.length > 0 && this.budgetUsed < this.deps.config.sendBudget) {
      const entry = entries.shift()
      if (!entry) break
      this.budgetUsed += 1
      try {
        await this.adapterFor(entry.chatId).send({ chatId: entry.chatId, parts: [{ type: 'text', text: entry.text }] })
      } catch (error: unknown) {
        // Real iLink limit responses (ret -2 prepare failed) or transport
        // failures: re-queue and stop draining this window.
        entries.unshift(entry)
        this.deps.log(`send failed (queued for /next): ${String(error)}`)
        break
      }
    }
    this.outbound.set(user, entries)
  }

  /** Force an outbound drain attempt (the `/next` command). */
  drainNow(user: string): void {
    this.budgetWindowStart = Date.now()
    this.budgetUsed = 0
    void this.pump(user)
  }

  pendingCount(user: string): number {
    return this.pendingByUser.get(user)?.length ?? 0
  }

  pendingCards(user: string): readonly PendingCard[] {
    return this.pendingByUser.get(user) ?? []
  }

  /** Session-scoped view helpers (commands handlers receive the agent, not the sender). */
  private userFor(sessionId: string): string | undefined {
    return this.userForSession(sessionId)
  }

  pendingCountForSession(sessionId: string): number {
    const user = this.userFor(sessionId)
    return user ? this.pendingCount(user) : 0
  }

  outboundFor(sessionId: string): number {
    const user = this.userFor(sessionId)
    return user ? this.outboundLength(user) : 0
  }

  pendingCardsForSession(sessionId: string): readonly PendingCard[] {
    const user = this.userFor(sessionId)
    return user ? this.pendingCards(user) : []
  }

  stopSession(sessionId: string): void {
    const user = this.userFor(sessionId)
    if (user) this.stop(user)
  }

  drainForFirstUser(): void {
    const user = this.firstUser()
    if (user) this.drainNow(user)
  }

  /** Whether a session is IM-driven (channel prompt gate). */
  isImSession(sessionId: string): boolean {
    return this.imSessions.has(sessionId)
  }

  queueLength(user: string): number {
    return this.chatQueues.get(user)?.length ?? 0
  }

  outboundLength(user: string): number {
    return this.outbound.get(user)?.length ?? 0
  }

  isSilent(): boolean {
    return this.state().silent ?? this.deps.config.silent
  }

  notifyGate(): 'on' | 'off' {
    return this.state().crossSessionNotify ?? this.deps.config.crossSessionNotify ? 'on' : 'off'
  }

  taskEventsGate(): 'on' | 'off' {
    return this.state().notifyTaskEvents ?? this.deps.config.notifyTaskEvents ? 'on' : 'off'
  }

  queueMode(): 'queue' | 'steer' {
    return this.state().queueMode ?? this.deps.config.queueMode
  }

  /** Render one pending card for `/history`. */
  renderCard(card: PendingCard): string {
    const label = { workspaceLabel: '任意工作区', sessionLabel: card.agent.session.id.slice(0, 8) }
    return card.kind === 'approval' ? renderApprovalCard(card, label) : renderQuestionCard(card, label)
  }

  /** Request a stop of the sender's bound session. */
  stop(sender: string): void {
    const sessionId = this.state().chatSessions?.[sender]
    if (!sessionId) return
    const agent = this.deps.ctx.agents.get(SessionId(sessionId))
    const cancel = this.deps.ctx.get('sessions') as { cancel?: (id: SessionId) => unknown } | undefined
    if (agent && cancel?.cancel) cancel.cancel(SessionId(sessionId))
  }

  setSilent(value: boolean): void {
    this.persist({ silent: value })
  }

  setCrossSessionNotify(value: boolean): void {
    this.persist({ crossSessionNotify: value })
  }

  setNotifyTaskEvents(value: boolean): void {
    this.persist({ notifyTaskEvents: value })
  }

  setQueueMode(mode: 'queue' | 'steer'): void {
    this.persist({ queueMode: mode })
  }

  // ── Outbound observation ────────────────────────────────────────────────

  /** session/event listener: relay assistant replies; turn/end notifications. */
  onSessionEvent(sessionId: string, event: SessionEvent): void {
    if (event.type === 'assistant/message') {
      const user = this.userForSession(sessionId)
      if (!user) return
      const message = event.data.message as { content?: readonly { type: string; text?: string }[] }
      const text = (message.content ?? [])
        .filter((block): block is { type: 'text'; text: string } => block.type === 'text')
        .map((block) => block.text)
        .join('')
      if (!text) return
      if (this.isSilent()) {
        // Silent mode suppresses intermediate assistant steps and delivers the
        // turn's final assistant text at turn/end instead.
        this.silentFinal.set(sessionId, text)
        return
      }
      void this.sendText(user, text)
      return
    }
    if (event.type === 'turn/end') {
      const finalText = this.silentFinal.get(sessionId)
      this.silentFinal.delete(sessionId)
      if (finalText !== undefined && finalText !== '' && this.isSilent()) {
        const user = this.userForSession(sessionId)
        if (user) void this.sendText(user, finalText)
      }
      if (this.state().notifyTaskEvents === true) {
        const user = this.userForSession(sessionId)
        if (user) void this.sendText(user, `✅ 任务结束（reason: ${event.data.reason}）`)
      }
      // Drain queued inbound for this session's chat.
      this.drainQueued(sessionId)
      return
    }
  }

  onAgentError(agent: Agent): void {
    if (this.state().notifyTaskEvents !== true) return
    const user = this.userForSession(agent.session.id)
    if (user) void this.sendText(user, '⚠️ 任务出错，详情见 DSH GUI。')
  }

  onAgentStatus(agent: Agent, status: string): void {
    if (status === 'running') this.runningAgents.add(agent)
    else this.runningAgents.delete(agent)
  }

  /** The IM user bound to a session (public: command handlers map agent → sender). */
  userForSession(sessionId: string): string | undefined {
    for (const [user, id] of Object.entries(this.state().chatSessions ?? {})) {
      if (id === sessionId) return user
    }
    return undefined
  }

  private drainQueued(sessionId: string): void {
    const user = this.userForSession(sessionId)
    if (!user) return
    const queue = this.chatQueues.get(user)
    if (!queue || queue.length === 0) return
    const next = queue.shift()
    this.chatQueues.set(user, queue)
    if (next === undefined) return
    const agent = this.deps.ctx.agents.get(SessionId(sessionId))
    if (agent) {
      agent.followup(createUserMessage({
        content: [{ type: 'text', text: next }],
        source: { kind: 'dsh-reach' },
      }))
    }
  }
}
