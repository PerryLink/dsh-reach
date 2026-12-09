/**
 * The decision bridge: the deferred-answerer core of `dsh-reach`.
 *
 * Listens to the official `approval/request` / `user-questions/request`
 * Cordis waterfalls (Agent-scoped) and mirrors every pending card into IM,
 * then answers from chat by resolving the held promise. Timeout policy:
 * `delegate` calls `next()` (the GUI answerer chain continues), `reject`
 * fails closed, `wait` keeps the card open. The request's own signal aborts
 * to `'cancelled'`.
 *
 * Design rules (the 19-patch behavior, now first-class):
 * - Every pending card gets a stable short token (`#ab12cd` from the request
 *   id) plus a per-user arrival number `P{n}` / `Q{n}`.
 * - Capture is narrowed: only decision-shaped text is consumed while cards
 *   are pending; bare `1`/`2` decides only when exactly one card exists.
 * - Multiple cards always require `P{n}=`/`Q{n}=` targeting (bare replies
 *   are blocked with guidance) — including same-session multi-cards.
 * - `/rp` / `/rq` reject every pending card of their kind; `/history`
 *   re-renders all pending cards.
 */

import type { ApprovalOutcome } from '@deepseek-ai/dsh-user-approval'
import type { AskUserQuestionAnswer, AskUserQuestionRequest } from '@deepseek-ai/dsh-user-questions'
import type { Agent } from '@deepseek-ai/dsh-agent'

/** A pending approval card mirrored from `approval/request`. */
export interface PendingApproval {
  readonly kind: 'approval'
  /** Stable short token: first 6 chars of the request id. */
  readonly token: string
  readonly agent: Agent
  readonly toolName: string
  readonly reason: string | undefined
  readonly requestedAt: number
  /** Arrival number among this user's pending cards of any kind. */
  number: number
  resolve: (outcome: ApprovalOutcome) => void
  timer?: ReturnType<typeof setTimeout>
}

/** A pending question card mirrored from `user-questions/request`. */
export interface PendingQuestion {
  readonly kind: 'question'
  readonly token: string
  readonly agent: Agent
  readonly request: AskUserQuestionRequest
  readonly requestedAt: number
  number: number
  resolve: (answer: AskUserQuestionAnswer | undefined) => void
  timer?: ReturnType<typeof setTimeout>
}

export type PendingCard = PendingApproval | PendingQuestion

export interface DecisionBridgeOptions {
  /** Seconds before the timeout policy applies (0 = wait forever). */
  readonly cardTimeoutSec: number
  readonly onTimeout: 'delegate' | 'reject' | 'wait'
  readonly log: (message: string) => void
}

export interface RenderCardOptions {
  readonly workspaceLabel: string
  readonly sessionLabel: string
}

/** Derive the stable short token from a request id (uuid string). */
export function shortToken(id: string): string {
  const hex = id.replace(/-/gu, '')
  return `#${hex.slice(0, 6)}`
}

/** Render one pending approval card for IM. */
export function renderApprovalCard(card: PendingApproval, options: RenderCardOptions): string {
  const reason = card.reason ? `\n原因: ${card.reason}` : ''
  const target = `\n工作区: ${options.workspaceLabel} · 会话: ${options.sessionLabel}`
  return `🔐 P${card.number} 权限卡待处理${target}\n工具: ${card.toolName}${reason}\n回复: 1 允许一次 / 2 拒绝（多卡请用 P${card.number}=1 指定；卡号 ${card.token}）`
}

/** Render one pending question card for IM. */
export function renderQuestionCard(card: PendingQuestion, options: RenderCardOptions): string {
  const target = `\n工作区: ${options.workspaceLabel} · 会话: ${options.sessionLabel}`
  const lines = card.request.questions.map((question, index) => {
    const options = (question.options ?? []).map((option, optionIndex) => `  ${optionIndex + 1}. ${option.label}`).join('\n')
    return `Q${card.number}-${index + 1} ${question.question}${options ? `\n${options}` : ''}`
  })
  return `❓ P${card.number} 提问卡待处理${target}\n${lines.join('\n')}\n回复: 答案或编号（多卡请用 P${card.number}=Q1=2 指定；卡号 ${card.token}）`
}

/**
 * Whether a text is decision-shaped (`P{n}=`, `Q{n}=`, `#token=`, a bare
 * `1`/`2`, `/rp`/`/rq`, or a natural-language decision). A trailing
 * `:<auth-code>` is allowed so a missing/wrong code still reaches the
 * authorization check instead of being forwarded to the agent as chat.
 */
export function isDecisionShaped(text: string): boolean {
  const core = (line: string): boolean => {
    if (/^(?:P\d+=|Q\d+=|#[\da-f]{4,}=)/iu.test(line)) return true
    if (/^(?:[12]|yes|no)(?::\S+)?$/iu.test(line)) return true
    if (/^\/(?:rp|rq)(?::\S+)?$/iu.test(line)) return true
    return parseNaturalDecision(line) !== undefined
  }
  const line = text.trim()
  if (core(line)) return true
  // A trailing code we do not recognise must still reach the auth gate (and
  // be refused there) instead of being forwarded to the agent as chat.
  const base = line.replace(/:[^\s:]+$/u, '')
  return base !== line && core(base)
}

/** One parsed natural-language decision («批准第2张», «全部拒绝», …). */
export type NaturalDecision =
  | { readonly kind: 'reject-all' }
  | { readonly kind: 'approve-all' }
  | { readonly kind: 'numbered'; readonly number: number; readonly approve: boolean }
  | { readonly kind: 'approve-single' }

/**
 * Parse the rule-based natural-language decision vocabulary. The LLM fallback
 * stays a TODO; this table is the whole accepted natural-language surface.
 * @param text - raw reply text (already stripped of an auth-code suffix).
 * @returns the parsed decision, or undefined for plain chat.
 */
export function parseNaturalDecision(text: string): NaturalDecision | undefined {
  const lower = text.trim().toLowerCase()
  if (/^(全部拒绝|拒绝全部|全拒|reject all|deny all)$/iu.test(lower)) return { kind: 'reject-all' }
  if (/^(全部批准|批准全部|全部允许|approve all|allow all)$/iu.test(lower)) return { kind: 'approve-all' }
  const numbered = /^(批准|允许|同意|拒绝|approve|allow|agree|reject|decline)\s*(?:第)?(\d+)\s*(?:张|个|卡)?$/iu.exec(lower)
  if (numbered) {
    return {
      kind: 'numbered',
      number: Number(numbered[2]),
      approve: /^(批准|允许|同意|approve|allow|agree)$/iu.test(numbered[1] ?? ''),
    }
  }
  if (/^(批准|允许|同意|approve|allow|agree)$/iu.test(lower)) return { kind: 'approve-single' }
  return undefined
}

/** Result of the single auth-code gate every decision entry point passes through. */
export interface VerifiedDecision {
  readonly ok: boolean
  /** Text with a valid `:<auth-code>` suffix removed (unchanged when no code is configured). */
  readonly text: string
}

/**
 * Apply the optional decision auth code (`authCode` config, `''` = off).
 * Every decision entry point — natural language, `/rp`, `/rq`, bare `1`/`2`,
 * `P{n}=`, and `#token=` — calls this first, so a configured code cannot be
 * bypassed by choosing a different reply shape.
 * @param text - raw reply text.
 * @param authCode - configured code; empty disables the check.
 * @returns whether the reply may be acted on, plus the text to parse.
 */
export function verifyDecisionAuth(text: string, authCode: string): VerifiedDecision {
  const code = authCode.trim()
  const line = text.trim()
  if (!code) return { ok: true, text: line }
  const suffix = `:${code}`
  if (!line.endsWith(suffix)) return { ok: false, text: line }
  return { ok: true, text: line.slice(0, -suffix.length).trim() }
}

/** A parsed decision reply. */
export type DecisionReply =
  | { readonly kind: 'rp' }
  | { readonly kind: 'rq' }
  | { readonly kind: 'by-token'; readonly token: string; readonly value: string }
  | { readonly kind: 'by-number'; readonly number: number; readonly question: boolean; readonly value: string }
  | { readonly kind: 'bare'; readonly value: string }

/**
 * Parse a decision reply line.
 * @param text - reply text.
 * @param authCode - optional configured code; when set, the reply must carry
 *   a `:<code>` suffix (so a bare `1` or `P1=1` is not parseable on its own).
 * @returns the parsed reply, or undefined when it is not a decision.
 */
export function parseDecisionReply(text: string, authCode = ''): DecisionReply | undefined {
  const verified = verifyDecisionAuth(text, authCode)
  if (!verified.ok) return undefined
  const line = verified.text
  if (/^\/rp$/iu.test(line)) return { kind: 'rp' }
  if (/^\/rq$/iu.test(line)) return { kind: 'rq' }
  const tokenMatch = /^#([\da-f]{4,})=(.+)$/iu.exec(line)
  if (tokenMatch) {
    const token = tokenMatch[1] ?? ''
    const value = tokenMatch[2] ?? ''
    return { kind: 'by-token', token: `#${token.toLowerCase()}`, value: value.trim() }
  }
  const numberMatch = /^P(\d+)=(?:Q(\d+)=)?(.+)$/iu.exec(line)
  if (numberMatch) {
    const number = Number(numberMatch[1])
    const question = numberMatch[2] !== undefined
    return { kind: 'by-number', number, question, value: (numberMatch[3] ?? '').trim() }
  }
  if (/^[12]$/u.test(line) || /^(?:yes|no)$/iu.test(line)) return { kind: 'bare', value: line.toLowerCase() }
  return undefined
}

/** Reject every pending approval card of one user. */
export function rejectAllApprovals(cards: readonly PendingCard[]): number {
  let count = 0
  for (const card of cards) {
    if (card.kind === 'approval') {
      card.resolve('rejected')
      count++
    }
  }
  return count
}

/** Reject every pending question card of one user. */
export function rejectAllQuestions(cards: readonly PendingCard[]): number {
  let count = 0
  for (const card of cards) {
    if (card.kind === 'question') {
      card.resolve(undefined)
      count++
    }
  }
  return count
}

/** Resolve one approval card from a reply value (`1` allow-once, `2` reject). */
export function resolveApprovalValue(_card: PendingApproval, value: string): ApprovalOutcome | undefined {
  if (value === '1' || value === 'allow' || value === 'yes') return 'allowed-once'
  if (value === '2' || value === 'reject' || value === 'no') return 'rejected'
  return undefined
}

/** Resolve one question of a card from a reply value (option number or free text). */
export function resolveQuestionValue(
  card: PendingQuestion,
  questionIndex: number,
  value: string,
): AskUserQuestionAnswer {
  const question = card.request.questions[questionIndex]
  const answers = card.request.questions.map((item, index) => {
    if (index !== questionIndex || question === undefined) return { id: item.id, selected: [] as string[] }
    const numeric = /^\d+$/u.test(value) ? Number(value) : undefined
    if (numeric !== undefined && numeric >= 1 && numeric <= (question.options?.length ?? 0)) {
      const label = question.options?.[numeric - 1]?.label
      if (label) return { id: question.id, selected: [label] }
    }
    return { id: question.id, selected: [], custom: value }
  })
  return { answers }
}
