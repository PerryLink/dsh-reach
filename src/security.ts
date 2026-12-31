/**
 * Per-channel security for `dsh-reach`: owner pairing, fail-closed sender
 * allowlists, and a bounded audit tail.
 *
 * Defaults: empty allowlist denies everyone (fail-closed); an owner is only
 * produced from the allowlist, or — while the allowlist is empty — by
 * presenting the one-time pairing code printed to the plugin log and the
 * settings page. The first sender alone never becomes the owner.
 */

import crypto from 'node:crypto'

/** One audit entry (bounded tail, in-memory runtime state). */
export interface AuditEntry {
  readonly at: string
  readonly kind: 'inbound' | 'command' | 'decision' | 'auth' | 'ignored'
  readonly sender: string
  readonly detail: string
}

/** Owner/allowlist state (persisted under `$DSH_HOME/dsh-reach/security.json`). */
export interface SecurityState {
  readonly owner: string | undefined
  readonly allowFrom: readonly string[]
  /** One-time bootstrap code, present only while there is no owner and no allowlist entry. */
  readonly pairingCode?: string
  /** Consecutive failed pairing attempts (used for brute-force lockout). */
  readonly failedPairingAttempts?: number
  /** Epoch ms until which pairing attempts are temporarily locked out. */
  readonly pairingLockedUntil?: number
}

const MAX_PAIRING_ATTEMPTS = 5
const PAIRING_LOCKOUT_MS = 5 * 60_000

function safeCodeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

export const AUDIT_TAIL_LIMIT = 200

/** The empty, fail-closed state. */
export function emptySecurity(): SecurityState {
  return { owner: undefined, allowFrom: [] }
}

/** Mint a fresh one-time pairing code (8 hex chars ≈ 4 billion candidates). */
export function generatePairingCode(): string {
  return crypto.randomBytes(4).toString('hex')
}

/**
 * Build the startup state from the persisted file plus the row-config
 * allowlist. A configured allowlist is unioned into the persisted one (both
 * are operator intent); a pairing code exists only while both the owner and
 * the allowlist are empty.
 * @param persisted - state loaded from disk, when present.
 * @param configured - `allowFrom` from the resolved row config.
 * @returns the seed state for the bridge runtime.
 */
export function seedSecurity(
  persisted: SecurityState | undefined,
  configured: readonly string[],
): SecurityState {
  const owner = persisted?.owner
  const allowed = configured.map((entry) => entry.trim()).filter(Boolean)
  const allowFrom = [...new Set([...(persisted?.allowFrom ?? []), ...allowed])]
  if (owner !== undefined) return { owner, allowFrom }
  return allowFrom.length === 0
    ? { owner: undefined, allowFrom, pairingCode: persisted?.pairingCode ?? generatePairingCode() }
    : { owner: undefined, allowFrom }
}

/** Replace the allowlist while preserving the owner (and minting a code when both stay empty). */
export function withAllowFrom(state: SecurityState, users: readonly string[]): SecurityState {
  const allowFrom = [...new Set(users.map((user) => user.trim()).filter(Boolean))]
  if (state.owner !== undefined) return { owner: state.owner, allowFrom }
  if (allowFrom.length > 0) return { owner: undefined, allowFrom }
  return { owner: undefined, allowFrom, pairingCode: state.pairingCode ?? generatePairingCode() }
}

/** Assert a sender is authorized: owner or allowlisted. */
export function isAuthorized(sender: string, state: SecurityState): boolean {
  return sender === state.owner || state.allowFrom.includes(sender)
}

/** One admission decision for a non-authorized sender. */
export interface Admission {
  readonly state: SecurityState
  readonly authorized: boolean
  /** Operator-facing reply (empty only when the sender was already authorized). */
  readonly notice: string
  /** Audit detail for this attempt. */
  readonly audit: string
  /** True when the inbound text itself was the credential and must not reach the agent. */
  readonly consume: boolean
}

const UNAUTHORIZED_NOTICE = '⚠️ 未授权发送者。请先由 owner 在设置页将该用户加入白名单。'

/**
 * Decide whether one inbound sender may become the owner.
 *
 * - already owner/allowlisted → authorized, no change;
 * - no owner yet and the sender is on the allowlist → claims the owner role;
 * - no owner yet, empty allowlist, and the text matches the one-time pairing
 *   code → claims the owner role (the code is consumed);
 * - anything else → denied, and a stranger is never promoted.
 * @param sender - inbound sender id.
 * @param text - inbound text (may carry the pairing code).
 * @param state - current security state.
 * @returns the (possibly updated) state plus the operator-facing outcome.
 */
export function admitSender(sender: string, text: string, state: SecurityState): Admission {
  // An allowlisted sender is the designated owner candidate: the first one to
  // speak claims the role (there is no other path to ownership but the code).
  if (state.owner === undefined && state.allowFrom.includes(sender)) {
    return {
      state: { owner: sender, allowFrom: [...state.allowFrom] },
      authorized: true,
      notice: '✅ 已配对：你是本桥接的 owner。',
      audit: 'paired-owner (allowlist)',
      consume: false,
    }
  }
  if (isAuthorized(sender, state)) {
    return { state, authorized: true, notice: '', audit: 'authorized', consume: false }
  }
  if (state.owner !== undefined) {
    return { state, authorized: false, notice: UNAUTHORIZED_NOTICE, audit: 'unauthorized: owner already paired', consume: true }
  }
  const pairingCode = state.pairingCode
  if (state.allowFrom.length === 0 && pairingCode !== undefined) {
    const now = Date.now()
    if (state.pairingLockedUntil !== undefined && now < state.pairingLockedUntil) {
      return {
        state,
        authorized: false,
        notice: '⚠️ 配对尝试次数过多，已临时锁定，请稍后再试。',
        audit: 'pairing-locked-out',
        consume: true,
      }
    }
    if (safeCodeEqual(text.trim(), pairingCode)) {
      return {
        state: { owner: sender, allowFrom: [...state.allowFrom] },
        authorized: true,
        notice: '✅ 配对成功：你是本桥接的 owner。',
        audit: 'paired-owner (pairing code)',
        consume: true,
      }
    }
    const nextAttempts = (state.failedPairingAttempts ?? 0) + 1
    const lockedUntil = nextAttempts >= MAX_PAIRING_ATTEMPTS ? now + PAIRING_LOCKOUT_MS : undefined
    const { pairingLockedUntil: _prevLock, ...baseState } = state
    const nextState: SecurityState =
      lockedUntil !== undefined
        ? { ...baseState, failedPairingAttempts: 0, pairingLockedUntil: lockedUntil }
        : { ...baseState, failedPairingAttempts: nextAttempts }
    if (text.startsWith('/')) {
      return {
        state: nextState,
        authorized: false,
        notice: '⚠️ 未配对。请先在设置页（或插件日志）读取一次性配对码，并把它作为一条消息发送给机器人。',
        audit: lockedUntil ? 'pairing-locked-out' : 'awaiting-pairing-code',
        consume: true,
      }
    }
    return {
      state: nextState,
      authorized: false,
      notice: '⚠️ 未配对。请先发送设置页（或插件日志）显示的一次性配对码；普通消息在配对前不会被处理。',
      audit: lockedUntil ? 'pairing-locked-out' : 'awaiting-pairing-code',
      consume: true,
    }
  }
  return { state, authorized: false, notice: UNAUTHORIZED_NOTICE, audit: 'unauthorized', consume: true }
}

/** Append one entry to the bounded audit tail. */
export function appendAudit(tail: readonly AuditEntry[], entry: AuditEntry): readonly AuditEntry[] {
  const next = [...tail, entry]
  return next.length > AUDIT_TAIL_LIMIT ? next.slice(next.length - AUDIT_TAIL_LIMIT) : next
}
