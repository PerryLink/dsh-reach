/**
 * The settings-section prop-shape gate (regression for the 0.3.0-rc.1
 * "empty IM Bridge page" defect).
 *
 * The host renders a slot entry as `<Comp {...kit} {...injected} {...owner}>`
 * — the registration's inject face is SPREAD into props, there is no `api`
 * wrapper. `ReachSettingsTab` used to destructure `props.api`, so on the real
 * host `api` was undefined and the first effect threw
 * `TypeError: Cannot read properties of undefined (reading 'status')`; the
 * host caught it (`slot entry crashed in 'settings.section'`) and the page
 * stayed blank.
 *
 * These tests pin both accepted shapes and the broken-composition fallback:
 * 1. flat props (the real 0.3.x host) render the panel and use the face;
 * 2. `api`-wrapped props (the legacy nested registration shape) also render;
 * 3. missing both renders the panel's error state instead of throwing, so the
 *    page is never silently empty.
 */

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { ReachStatus } from '../src/wire.ts'
import type { ReachLocaleKey } from '../src/client/locales.ts'
import { ReachSettingsTab, resolveReachApi, type ReachSettingsTabInjected } from '../src/client/ReachSettingsTab.tsx'

const t = (key: ReachLocaleKey): string => `t:${key}`

const status: ReachStatus = {
  phase: 'logged-in',
  monitorRunning: true,
  pendingCards: 2,
  outboundQueue: 0,
  silent: false,
  crossSessionNotify: true,
  notifyTaskEvents: false,
  queueMode: 'queue',
  channels: [{ id: 'wechat', phase: 'logged-in', monitorRunning: true }],
  accountId: 'bot-1',
  userId: 'user-1',
  owner: 'user-1',
}

function injected(): ReachSettingsTabInjected {
  return {
    status: async () => status,
    applyConfig: async () => ({ ok: true }),
    relogin: async () => ({ ok: true }),
    logout: async () => ({ ok: true }),
  }
}

describe('resolveReachApi — both host prop shapes', () => {
  it('reads the spread inject face used by 0.3.x hosts', () => {
    const api = injected()
    const resolved = resolveReachApi({ t, ...api })
    expect(resolved).toBeDefined()
    expect(resolved?.status).toBe(api.status)
    expect(resolved?.applyConfig).toBe(api.applyConfig)
    expect(resolved?.relogin).toBe(api.relogin)
    expect(resolved?.logout).toBe(api.logout)
  })

  it('reads the legacy nested `api` face', () => {
    const api = injected()
    expect(resolveReachApi({ t, api })).toBe(api)
  })

  it('prefers the nested legacy face when a host supplies both', () => {
    const legacy = injected()
    const flat = injected()
    expect(resolveReachApi({ t, api: legacy, ...flat })).toBe(legacy)
  })

  it('returns undefined when the composition carries no face at all', () => {
    expect(resolveReachApi({ t })).toBeUndefined()
    expect(resolveReachApi({ t, status: async () => status })).toBeUndefined()
  })
})

describe('ReachSettingsTab — real-host rendering', () => {
  it('renders the panel when props carry the spread inject face', () => {
    const markup = renderToStaticMarkup(createElement(ReachSettingsTab, { t, ...injected() }))
    expect(markup).toContain('reach-panel')
    expect(markup).toContain('t:title')
    // Empty initial state: no status read yet (effects do not run in SSR), but
    // the switches and actions are present — the page is not blank.
    expect(markup).toContain('reach-switches')
    expect(markup).toContain('t:silent')
    expect(markup).toContain('t:save')
    expect(markup).not.toContain('reach-error')
  })

  it('renders the panel for the legacy nested `api` face too', () => {
    const markup = renderToStaticMarkup(createElement(ReachSettingsTab, { t, api: injected() }))
    expect(markup).toContain('reach-panel')
    expect(markup).toContain('reach-switches')
    expect(markup).not.toContain('reach-error')
  })

  it('renders the failure state instead of throwing when no face is injected', () => {
    const markup = renderToStaticMarkup(createElement(ReachSettingsTab, { t }))
    expect(markup).toContain('reach-panel')
    expect(markup).toContain('reach-error')
    expect(markup).toContain('no settings face')
    // No actionable chrome without a face: the panel never calls undefined.
    expect(markup).not.toContain('reach-switches')
  })

  it('calls the face status read exactly once per refresh (direct face contract)', async () => {
    const api = injected()
    const statusSpy = vi.spyOn(api, 'status')
    const resolved = resolveReachApi({ t, ...api })
    await resolved?.status()
    expect(statusSpy).toHaveBeenCalledTimes(1)
    await expect(resolved?.status()).resolves.toBe(status)
    expect(statusSpy).toHaveBeenCalledTimes(2)
  })
})
