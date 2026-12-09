import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { Bridge, type ReachRuntimeState } from '../src/bridge.ts'
import type { ChannelAdapter, ChannelCapabilities, ChannelStatus, OutboundRequest } from '../src/channel.ts'
import { resolveConfig } from '../src/config.ts'
import { admitSender, generatePairingCode, seedSecurity, withAllowFrom } from '../src/security.ts'
import { FileSecurityStore } from '../src/security-store.ts'

class FakeAdapter implements ChannelAdapter {
  readonly id = 'fake'
  readonly capabilities: ChannelCapabilities = { text: true, image: false, file: false, voice: false, typing: false, cards: false }
  readonly sent: OutboundRequest[] = []
  status(): ChannelStatus { return { phase: 'logged-in', accountId: 'b', userId: 'u1', monitorRunning: true, lastError: undefined } }
  start(): void {}
  async send(request: OutboundRequest): Promise<void> { this.sent.push(request) }
  async login(): Promise<string> { return 'b' }
  async logout(): Promise<void> {}
  async typing(): Promise<void> {}
}

/** One bridge over a mutable state holder; optional store mirrors the plugin's writeState. */
function makeBridge(state: { current: ReachRuntimeState }, adapter: FakeAdapter, store?: FileSecurityStore): Bridge {
  const ctx = new Context()
  ctx.provide('agents', { get: () => undefined, list: () => [], create: async () => ({ dispose: () => {} }) })
  return new Bridge({
    ctx: ctx as never,
    config: resolveConfig({}),
    adapters: [adapter],
    readState: () => state.current,
    writeState: (next) => {
      state.current = next
      if (store !== undefined && next.security !== undefined) store.save(next.security)
    },
    log: () => {},
  })
}

function emptyState(security: ReachRuntimeState['security']): ReachRuntimeState {
  return {
    security,
    chatSessions: undefined,
    workspaceCwd: undefined,
    delivered: undefined,
    audit: undefined,
    silent: undefined,
    crossSessionNotify: true,
    notifyTaskEvents: false,
    queueMode: undefined,
  }
}

describe('security state — pairing and allowlist', () => {
  it('mints a pairing code only when both owner and allowlist are empty', () => {
    expect(seedSecurity(undefined, [])).toMatchObject({ owner: undefined, allowFrom: [], pairingCode: expect.any(String) })
    expect(seedSecurity(undefined, ['u1'])).toEqual({ owner: undefined, allowFrom: ['u1'] })
    expect(seedSecurity({ owner: 'u1', allowFrom: [] }, [])).toEqual({ owner: 'u1', allowFrom: [] })
  })

  it('merges the persisted allowlist with the configured one', () => {
    expect(seedSecurity({ owner: undefined, allowFrom: ['persisted'] }, ['configured']))
      .toEqual({ owner: undefined, allowFrom: ['persisted', 'configured'] })
  })

  it('never lets a stranger claim the owner role', () => {
    const state = { owner: undefined, allowFrom: [], pairingCode: 'abcd1234' }
    const admission = admitSender('stranger', 'hello', state)
    expect(admission.authorized).toBe(false)
    expect(admission.state.owner).toBeUndefined()
  })

  it('accepts the pairing code exactly once and drops it from the new state', () => {
    const state = { owner: undefined, allowFrom: [], pairingCode: 'abcd1234' }
    const admission = admitSender('stranger', 'abcd1234', state)
    expect(admission.authorized).toBe(true)
    expect(admission.consume).toBe(true)
    expect(admission.state.owner).toBe('stranger')
    expect(admission.state.pairingCode).toBeUndefined()
  })

  it('keeps a code newly minted after the allowlist is cleared', () => {
    const code = generatePairingCode()
    const state = { owner: undefined, allowFrom: ['u1'], pairingCode: code }
    expect(withAllowFrom(state, [])).toEqual({ owner: undefined, allowFrom: [], pairingCode: code })
    expect(withAllowFrom({ owner: 'u1', allowFrom: ['u1'] }, [])).toEqual({ owner: 'u1', allowFrom: [] })
  })
})

describe('security state — file persistence across restarts', () => {
  let dir: string

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'dsh-reach-security-'))
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('writes owner/allowlist with owner-only permissions and reads them back', () => {
    const store = new FileSecurityStore(dir)
    store.save({ owner: 'u9@im.wechat', allowFrom: ['u9@im.wechat', 'u2'] })
    expect(store.load()).toEqual({ owner: 'u9@im.wechat', allowFrom: ['u9@im.wechat', 'u2'] })
    if (process.platform !== 'win32') {
      expect(statSync(path.join(dir, 'security.json')).mode & 0o777).toBe(0o600)
    }
  })

  it('treats a corrupt file as absent instead of granting access', () => {
    writeFileSync(path.join(dir, 'security.json'), '{not json', 'utf8')
    expect(new FileSecurityStore(dir).load()).toBeUndefined()
    expect(new FileSecurityStore(path.join(dir, 'missing')).load()).toBeUndefined()
  })

  it('keeps the paired owner across a bridge restart', () => {
    const store = new FileSecurityStore(dir)
    const state = { current: emptyState(seedSecurity(undefined, [])) }
    const code = state.current.security?.pairingCode
    expect(code).toBeDefined()
    const first = makeBridge(state, new FakeAdapter(), store)
    first.handleInbound({ sender: 'u9', chatId: 'u9', parts: [{ type: 'text', text: code ?? '' }] })
    expect(state.current.security?.owner).toBe('u9')
    expect(store.load()).toEqual({ owner: 'u9', allowFrom: [] })

    // Restart: the new bridge seeds from the persisted file, not from scratch.
    const restarted = { current: emptyState(seedSecurity(store.load(), [])) }
    const second = makeBridge(restarted, new FakeAdapter())
    expect(second.isAuthorized('u9')).toBe(true)
    expect(second.firstUser()).toBe('u9')
    // A restart with a persisted owner must not re-arm the pairing code.
    expect(restarted.current.security?.pairingCode).toBeUndefined()
  })

  it('carries the one-time code across a restart before pairing', () => {
    const store = new FileSecurityStore(dir)
    const seeded = seedSecurity(undefined, [])
    store.save(seeded)
    const reloaded = store.load()
    expect(reloaded?.pairingCode).toBe(seeded.pairingCode)
    expect(seedSecurity(reloaded, []).pairingCode).toBe(seeded.pairingCode)
  })
})
