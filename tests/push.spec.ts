import { describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Bridge, type ReachRuntimeState } from '../src/bridge.ts'
import type { ChannelAdapter, ChannelCapabilities, ChannelStatus, OutboundRequest } from '../src/channel.ts'
import { resolveConfig } from '../src/config.ts'
import { createReachPush, MAX_PUSH_BODY_BYTES, registerPushRoute } from '../src/push.ts'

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

function makeBridge(adapter: FakeAdapter): { bridge: Bridge; ctx: Context } {
  const ctx = new Context()
  ctx.provide('agents', { get: () => undefined, list: () => [], create: async () => ({ dispose: () => {} }) })
  let current: ReachRuntimeState = {
    security: { owner: 'u1', allowFrom: [] },
    chatSessions: { u1: 'session-1' },
    workspaceCwd: undefined,
    delivered: undefined,
    audit: undefined,
    silent: undefined,
    crossSessionNotify: true,
    notifyTaskEvents: false,
    queueMode: undefined,
  }
  const bridge = new Bridge({
    ctx: ctx as never,
    config: resolveConfig({}),
    adapters: [adapter],
    readState: () => current,
    writeState: (next) => { current = next },
    log: () => {},
  })
  return { bridge, ctx }
}

describe('dsh-reach open push surface', () => {
  it('notify() pushes to the first authorized user and emits reach/sent', async () => {
    const adapter = new FakeAdapter()
    const { bridge, ctx } = makeBridge(adapter)
    const sent: unknown[] = []
    ctx.on('reach/sent', (payload) => sent.push(payload))
    const service = createReachPush(ctx, { bridge, pushToken: '' })
    const result = await service.notify(undefined, 'hello from a plugin')
    expect(result.ok).toBe(true)
    expect(adapter.sent.at(-1)?.parts[0]).toMatchObject({ type: 'text', text: 'hello from a plugin' })
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ user: 'u1', text: 'hello from a plugin', ok: true })
  })

  it('notify() fails cleanly without an authorized user', async () => {
    const adapter = new FakeAdapter()
    const { bridge, ctx } = makeBridge(adapter)
    bridge.patchSecurity([])
    const service = createReachPush(ctx, { bridge, pushToken: '' })
    // Owner still paired in state; simulate unpaired by denying the target.
    const result = await service.notify('nobody', 'ping')
    expect(result.ok).toBe(false)
  })

  it('rejects empty text', async () => {
    const adapter = new FakeAdapter()
    const { bridge, ctx } = makeBridge(adapter)
    const service = createReachPush(ctx, { bridge, pushToken: '' })
    const result = await service.notify(undefined, '   ')
    expect(result.ok).toBe(false)
    expect(result.reason).toContain('empty')
  })
})

describe('dsh-reach push route guards', () => {
  interface Route {
    readonly path: string
    readonly auth?: string
    readonly handler: (req: IncomingMessage, res: ServerResponse) => Promise<void>
  }

  function fakeWebServer(): { register: ReturnType<typeof vi.fn>; routes: Route[] } {
    const routes: Route[] = []
    const register = vi.fn((route: Route) => {
      routes.push(route)
      return () => {}
    })
    return { register, routes }
  }

  function fakeRequest(body: string, options: { remote?: string; auth?: string; method?: string } = {}): IncomingMessage {
    return {
      socket: { remoteAddress: options.remote ?? '127.0.0.1' },
      headers: options.auth === undefined ? {} : { authorization: options.auth },
      method: options.method ?? 'POST',
      async *[Symbol.asyncIterator](): AsyncGenerator<Buffer> {
        yield Buffer.from(body)
      },
    } as unknown as IncomingMessage
  }

  function fakeResponse(): { res: ServerResponse; status: () => number; body: () => string } {
    let status = 0
    let body = ''
    const res = {
      writeHead(code: number): unknown { status = code; return res },
      end(chunk?: unknown): void { if (chunk !== undefined) body += String(chunk) },
    } as unknown as ServerResponse
    return { res, status: () => status, body: () => body }
  }

  it('registers nothing when the webServer service is absent', () => {
    const adapter = new FakeAdapter()
    const { bridge, ctx } = makeBridge(adapter)
    const service = createReachPush(ctx, { bridge, pushToken: '' })
    const dispose = registerPushRoute(ctx, service, 'token')
    expect(typeof dispose).toBe('function')
    expect(typeof service.notify).toBe('function')
  })

  it('disables the route when pushToken is empty and logs why', () => {
    const adapter = new FakeAdapter()
    const { bridge, ctx } = makeBridge(adapter)
    const webServer = fakeWebServer()
    ctx.provide('webServer', webServer as never)
    const logs: string[] = []
    // The empty default is the shipped configuration: no HTTP route at all.
    const dispose = registerPushRoute(ctx, createReachPush(ctx, { bridge, pushToken: '' }), '', (line) => logs.push(line))
    expect(webServer.register).not.toHaveBeenCalled()
    expect(logs.join('\n')).toContain('disabled')
    dispose()
  })

  it('requires the bearer token and loopback source on the registered route', async () => {
    const adapter = new FakeAdapter()
    const { bridge, ctx } = makeBridge(adapter)
    const webServer = fakeWebServer()
    ctx.provide('webServer', webServer as never)
    const dispose = registerPushRoute(ctx, createReachPush(ctx, { bridge, pushToken: 'secret' }), 'secret')
    const route = webServer.routes[0]
    expect(route?.path).toBe('/reach/api/push')
    expect(route?.auth).toBe('anonymous') // token is checked inside the handler

    const remote = fakeResponse()
    await route!.handler(fakeRequest('{"text":"x"}', { remote: '10.0.0.1', auth: 'Bearer secret' }), remote.res)
    expect(remote.status()).toBe(403)

    const anonymous = fakeResponse()
    await route!.handler(fakeRequest('{"text":"x"}'), anonymous.res)
    expect(anonymous.status()).toBe(401)

    const wrong = fakeResponse()
    await route!.handler(fakeRequest('{"text":"x"}', { auth: 'Bearer nope' }), wrong.res)
    expect(wrong.status()).toBe(401)

    const get = fakeResponse()
    await route!.handler(fakeRequest('', { auth: 'Bearer secret', method: 'GET' }), get.res)
    expect(get.status()).toBe(405)

    const ok = fakeResponse()
    await route!.handler(fakeRequest('{"text":"hello"}', { auth: 'Bearer secret' }), ok.res)
    expect(ok.status()).toBe(200)
    expect(adapter.sent.at(-1)?.parts[0]).toMatchObject({ type: 'text', text: 'hello' })
    dispose()
  })

  it('rejects push bodies above the size cap', async () => {
    const adapter = new FakeAdapter()
    const { bridge, ctx } = makeBridge(adapter)
    const webServer = fakeWebServer()
    ctx.provide('webServer', webServer as never)
    registerPushRoute(ctx, createReachPush(ctx, { bridge, pushToken: 'secret' }), 'secret')
    const response = fakeResponse()
    const oversized = `{"text":"${'a'.repeat(MAX_PUSH_BODY_BYTES)}"}`
    await webServer.routes[0]!.handler(fakeRequest(oversized, { auth: 'Bearer secret' }), response.res)
    expect(response.status()).toBe(413)
    expect(adapter.sent).toHaveLength(0)
  })
})
