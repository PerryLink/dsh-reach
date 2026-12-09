/**
 * The open push surface: a Cordis service (`ctx.reachPush.notify`) plus a
 * loopback HTTP endpoint (`POST /reach/api/push`, bearer token REQUIRED).
 * The route is only registered when a non-empty `pushToken` is configured;
 * with the default empty token the in-process service still works but no
 * HTTP route exists at all (fail-closed).
 *
 * Other plugins can consume `reach/sent` for delivery observation — the
 * "通知中台" pattern from dsh-notifier/chicheng-push, scoped to this bridge.
 */

import type { Context } from '@deepseek-ai/cordis'
import crypto from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Bridge } from './bridge.ts'
import type { ReachPushService } from './types.ts'

/** Hard cap for one push body (64 KiB); larger bodies get 413. */
export const MAX_PUSH_BODY_BYTES = 64 * 1024

export interface PushOptions {
  readonly bridge: Bridge
  readonly pushToken: string
}

/** Build the push service instance. */
export function createReachPush(ctx: Context, options: PushOptions): ReachPushService {
  const service: ReachPushService = {
    async notify(user, text) {
      const target = user ?? options.bridge.firstUser()
      if (!target) return { ok: false, reason: 'no authorized IM user' }
      if (!options.bridge.isAuthorized(target)) return { ok: false, reason: `sender not authorized: ${target}` }
      if (text.trim().length === 0) return { ok: false, reason: 'empty text' }
      try {
        await options.bridge.sendText(target, text)
        ctx.emit('reach/sent', { user: target, text, ok: true })
        return { ok: true }
      } catch (error: unknown) {
        ctx.emit('reach/sent', { user: target, text, ok: false, reason: String(error) })
        return { ok: false, reason: String(error) }
      }
    },
  }
  return service
}

/**
 * Register the loopback HTTP push endpoint; returns the route disposer.
 *
 * Security: the route is disabled when `pushToken` is empty (the README and
 * `SECURITY.md` state this plainly), it accepts loopback callers only, and it
 * requires a matching `Authorization: Bearer <pushToken>` header.
 * @param ctx - host context (route skipped without `webServer`).
 * @param service - push service the route calls.
 * @param pushToken - non-empty bearer token; empty disables the route.
 * @param log - optional logger for the disabled-route notice.
 * @returns the route disposer (a no-op when nothing was registered).
 */
export function registerPushRoute(
  ctx: Context,
  service: ReachPushService,
  pushToken: string,
  log?: (message: string) => void,
): () => void {
  const webServer = ctx.get('webServer')
  if (!webServer) return () => {}
  if (!pushToken) {
    log?.(`POST /reach/api/push is disabled: set the dsh-reach "pushToken" config to a non-empty bearer token to enable it (the in-process ctx.reachPush service stays available)`)
    return () => {}
  }
  // 0.2.3-alpha.1 admits routes by default: this is the documented loopback
  // push ingress, called by local scripts without a browser session, so it must
  // declare anonymous admission explicitly (the host extra property is ignored
  // by earlier lines, which expose every route).
  return webServer.register({
    kind: 'exact',
    path: '/reach/api/push',
    auth: 'anonymous',
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      const address = req.socket.remoteAddress
      if (address !== '127.0.0.1' && address !== '::1' && address !== '::ffff:127.0.0.1') {
        res.writeHead(403, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, reason: 'loopback only' }))
        return
      }
      if (!matchesBearer(req.headers['authorization'], pushToken)) {
        res.writeHead(401, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, reason: 'unauthorized' }))
        return
      }
      if (req.method !== 'POST') {
        res.writeHead(405, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, reason: 'POST only' }))
        return
      }
      let body = ''
      for await (const chunk of req) {
        body += String(chunk)
        if (Buffer.byteLength(body, 'utf8') > MAX_PUSH_BODY_BYTES) {
          res.writeHead(413, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: false, reason: `body larger than ${MAX_PUSH_BODY_BYTES} bytes` }))
          return
        }
      }
      let parsed: { text?: string; user?: string }
      try {
        parsed = JSON.parse(body) as { text?: string; user?: string }
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, reason: 'invalid JSON' }))
        return
      }
      if (typeof parsed.text !== 'string') {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, reason: 'missing text' }))
        return
      }
      const result = await service.notify(parsed.user, parsed.text)
      res.writeHead(result.ok ? 200 : 502, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(result))
    },
    // The extra admission property is a 0.2.3-alpha.1 host read; earlier lines
    // type the route without it, so the assertion keeps both rulers green.
    } as never)
}

/** Constant-time bearer comparison (length leak only, which the header hides anyway). */
function matchesBearer(header: string | readonly string[] | undefined, token: string): boolean {
  const value = typeof header === 'string' ? header : ''
  const expected = `Bearer ${token}`
  const a = Buffer.from(value, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}
