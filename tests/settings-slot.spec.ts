/**
 * The `settings.section` registration + face gate (regression for the
 * 0.3.0-rc.1 empty-page defect).
 *
 * `apply()` mounts the browser half: it registers the `settings.section` entry
 * (id `reach`) whose inject factory returns the live face (status / config /
 * relogin / logout over `remote.reach`). These tests mount that half against a
 * structural fake of the client context and then do what the host does:
 * spread the inject face into the component props (plus the kit's `t`) and
 * render it. The old variant — the face nested under `api` — is rendered too.
 */

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type { ReachStatus } from '../src/wire.ts'
import { en } from '../src/client/locales.ts'
import * as client from '../src/client/index.ts'
import { ReachSettingsTab, type ReachSettingsTabInjected } from '../src/client/ReachSettingsTab.tsx'

const status: ReachStatus = {
  phase: 'logged-out',
  monitorRunning: false,
  pendingCards: 0,
  outboundQueue: 0,
  silent: false,
  crossSessionNotify: true,
  notifyTaskEvents: false,
  queueMode: 'queue',
  channels: [],
  pairingCode: 'PAIR-1',
}

const calls = {
  status: 0,
  config: 0,
  relogin: 0,
  logout: 0,
}

/** The `remote.reach` face the client half calls through the mounted contribution. */
const reach = {
  status: async () => {
    calls.status += 1
    return { ok: true as const, value: status }
  },
  config: async () => {
    calls.config += 1
    return { ok: true as const, value: { ok: true } }
  },
  relogin: async () => {
    calls.relogin += 1
    return { ok: true as const, value: { ok: true, reason: 'scan started' } }
  },
  logout: async () => {
    calls.logout += 1
    return { ok: true as const, value: { ok: true } }
  },
}

interface Registration {
  readonly options: Record<string, unknown>
  readonly component: unknown
}

function fakeContext(): { ctx: Context; registrations: Registration[] } {
  const registrations: Registration[] = []
  const locale = {
    register: (): (() => void) => () => {},
    bind: (): ((key: keyof typeof en) => string) => (key) => en[key] ?? key,
  }
  const slots = {
    inject: (_slot: string, factory: () => unknown): unknown => factory(),
    register: (options: Record<string, unknown>, component: unknown): (() => void) => {
      registrations.push({ options, component })
      return () => {}
    },
  }
  const scope = { remote: { reach }, locale }
  const ctx = {
    effect: (callback: () => unknown): (() => void) => {
      const dispose = callback()
      return typeof dispose === 'function' ? dispose as () => void : () => {}
    },
    locale,
    remote: { $mount: async (): Promise<(() => void)> => () => {} },
    get: (name: string): unknown => name === 'slots' ? slots : undefined,
    inject: (_deps: readonly string[], callback: (scope: unknown) => void): void => { callback(scope) },
  }
  return { ctx: ctx as unknown as Context, registrations }
}

const styleElement = { id: '', textContent: '', remove: (): void => {} }

beforeEach(() => {
  calls.status = 0
  calls.config = 0
  calls.relogin = 0
  calls.logout = 0
  // `installReachStyles()` runs as part of apply(); the injected stylesheet is
  // the only DOM dependency of the browser half.
  ;(globalThis as unknown as { document: unknown }).document = {
    getElementById: (): null => null,
    createElement: (): typeof styleElement => styleElement,
    head: { appendChild: (): void => {} },
  }
})

afterEach(() => {
  delete (globalThis as unknown as { document?: unknown }).document
})

async function mount(): Promise<Registration[]> {
  const { ctx, registrations } = fakeContext()
  await client.apply(ctx)
  return registrations
}

describe('settings.section registration', () => {
  it('registers the reach section once, with the nav identity the shell reads', async () => {
    const registrations = await mount()
    expect(registrations).toHaveLength(1)
    const registration = registrations[0]!
    expect(registration.options['name']).toBe('settings.section')
    expect(registration.options['id']).toBe('reach')
    expect(registration.options['order']).toBe(50)
    expect(registration.options['locale']).toBe(client.NS)
    const label = registration.options['label'] as () => string
    expect(label()).toBe(en.tab)
    expect(registration.component).toBe(ReachSettingsTab)
  })

  it('ships an inject face with the flat member names the host spreads into props', async () => {
    const [registration] = await mount()
    const face = (registration!.options['inject'] as () => Record<string, unknown>)()
    expect(Object.keys(face).sort()).toEqual(['applyConfig', 'logout', 'relogin', 'status'])
    for (const member of Object.values(face)) expect(typeof member).toBe('function')
  })
})

describe('the mounted settings page under each host prop shape', () => {
  it('renders with the face spread into props (the 0.3.x host) and calls remote.status', async () => {
    const [registration] = await mount()
    const component = registration!.component as typeof ReachSettingsTab
    const face = (registration!.options['inject'] as () => ReachSettingsTabInjected)()
    const t = (key: keyof typeof en): string => en[key] ?? key
    // Exactly what the host does: kit + spread injected face + owner props.
    const markup = renderToStaticMarkup(createElement(component, { t, ...face, close: () => {} }))
    expect(markup).toContain('reach-panel')
    expect(markup).toContain(en.title)
    expect(markup).toContain('reach-switches')
    expect(markup).not.toContain('reach-error')

    await expect(face.status()).resolves.toEqual(status)
    expect(calls.status).toBe(1)
    await expect(face.relogin()).resolves.toEqual({ ok: true, reason: 'scan started' })
    await expect(face.logout()).resolves.toEqual({ ok: true })
    await expect(face.applyConfig({ silent: true })).resolves.toEqual({ ok: true })
    expect(calls.relogin).toBe(1)
    expect(calls.logout).toBe(1)
    expect(calls.config).toBe(1)
  })

  it('renders just as well when a host nests the face under `api`', async () => {
    const [registration] = await mount()
    const component = registration!.component as typeof ReachSettingsTab
    const face = (registration!.options['inject'] as () => ReachSettingsTabInjected)()
    const t = (key: keyof typeof en): string => en[key] ?? key
    const markup = renderToStaticMarkup(createElement(component, { t, api: face, close: () => {} }))
    expect(markup).toContain('reach-panel')
    expect(markup).toContain('reach-switches')
    expect(markup).not.toContain('reach-error')
  })

  it('fails soft when the host supplies no face at all', async () => {
    const [registration] = await mount()
    const component = registration!.component as typeof ReachSettingsTab
    const markup = renderToStaticMarkup(createElement(component, { t: (key: string) => key }))
    expect(markup).toContain('reach-panel')
    expect(markup).toContain('no settings face')
    // A clean empty state must never be mistaken for a rendered page.
    expect(calls.status).toBe(0)
  })
})
