/**
 * The reach settings tab: status card + live switches + QR/logout actions.
 * All data flows through the `remote.reach` namespace; all copy is locale
 * bound; the stylesheet is scoped inline (standalone bundles cannot use the
 * in-repo CSS-module pipeline).
 *
 * Prop shape — the host spreads a registration's `inject` face into the
 * component props (`<Comp {...kit} {...injected} {...ownerProps}>`), so the
 * face members (`status`, `applyConfig`, `relogin`, `logout`) arrive at the
 * top level, next to the kit's `t`. The pre-0.3 settings surfaces are read
 * through the same spread in every host line this plugin supports; the
 * `api`-wrapper shape is still accepted so a host (or an older registration
 * shim) that nests the face under `api` keeps working. Missing both is a
 * broken composition: render the failure instead of throwing, so the host's
 * slot isolation is not the only thing standing between the user and an
 * empty page.
 */

import { createElement, useEffect, useState, type ChangeEvent, type ReactElement, type ReactNode } from 'react'
import type { ReachConfigInput, ReachStatus } from '../wire.ts'
import type { ReachLocaleKey } from './locales.ts'

/** The data/actions face the settings section consumes. */
export interface ReachSettingsTabInjected {
  readonly status: () => Promise<ReachStatus>
  readonly applyConfig: (input: ReachConfigInput) => Promise<{ ok: boolean; reason?: string }>
  readonly relogin: () => Promise<{ ok: boolean; reason?: string }>
  readonly logout: () => Promise<{ ok: boolean; reason?: string }>
}

/**
 * Props of one rendered settings section.
 *
 * The host composes these by spreading the registration's `inject` face over
 * the standard kit (which supplies `t` from the registration's `locale`
 * option) and then the owner props. `api` is the legacy nested shape.
 */
export interface ReachSettingsTabProps {
  /** Locale-bound translator handed down by the host kit. */
  readonly t: (key: ReachLocaleKey) => string
  /** Legacy nested inject face (host lines that wrapped instead of spreading). */
  readonly api?: ReachSettingsTabInjected
  /** Spread inject face: status read. */
  readonly status?: ReachSettingsTabInjected['status']
  /** Spread inject face: configuration write. */
  readonly applyConfig?: ReachSettingsTabInjected['applyConfig']
  /** Spread inject face: QR relogin. */
  readonly relogin?: ReachSettingsTabInjected['relogin']
  /** Spread inject face: logout. */
  readonly logout?: ReachSettingsTabInjected['logout']
  /** Owner prop handed by the settings shell; the panel needs no leave action. */
  readonly close?: () => void
}

/** Copy used when neither prop shape carries the injected face. */
const MISSING_FACE = 'dsh-reach: the host passed no settings face (expected the spread inject props or a legacy `api` wrapper).'

/** @returns whether all four injected entry points are callable. */
function isInjectedFace(value: Partial<ReachSettingsTabInjected> | undefined): value is ReachSettingsTabInjected {
  return value !== undefined
    && typeof value.status === 'function'
    && typeof value.applyConfig === 'function'
    && typeof value.relogin === 'function'
    && typeof value.logout === 'function'
}

/**
 * Resolve the injected face from either host shape.
 *
 * @param props - rendered props, flat (0.3+) or `api`-wrapped (legacy).
 * @returns the face, or `undefined` in a broken composition.
 */
export function resolveReachApi(props: ReachSettingsTabProps): ReachSettingsTabInjected | undefined {
  if (isInjectedFace(props.api)) return props.api
  if (isInjectedFace(props)) {
    return {
      status: props.status,
      applyConfig: props.applyConfig,
      relogin: props.relogin,
      logout: props.logout,
    }
  }
  return undefined
}

export function ReachSettingsTab(props: ReachSettingsTabProps): ReactElement {
  const { t } = props
  const api = resolveReachApi(props)
  const [status, setStatus] = useState<ReachStatus | null>(null)
  const [error, setError] = useState<string | null>(api === undefined ? MISSING_FACE : null)
  const [silent, setSilent] = useState(false)
  const [crossSession, setCrossSession] = useState(true)
  const [taskEvents, setTaskEvents] = useState(false)
  const [queueMode, setQueueMode] = useState<'queue' | 'steer'>('queue')
  const [allowFrom, setAllowFrom] = useState('')

  const refresh = (): void => {
    if (api === undefined) return
    void api.status().then((next) => {
      setStatus(next)
      setSilent(next.silent)
      setCrossSession(next.crossSessionNotify)
      setTaskEvents(next.notifyTaskEvents)
      setQueueMode(next.queueMode)
    }, (reason: unknown) => setError(String(reason)))
  }
  useEffect(() => {
    refresh()
  }, [])

  const row = (label: string, value: ReactNode): ReactElement =>
    createElement('div', { className: 'reach-row' },
      createElement('span', { className: 'reach-row-label' }, label),
      createElement('span', { className: 'reach-row-value' }, value))

  const toggle = (label: string, checked: boolean, onChange: (next: boolean) => void): ReactElement =>
    createElement('label', { className: 'reach-row' },
      createElement('span', { className: 'reach-row-label' }, label),
      createElement('input', { type: 'checkbox', checked, onChange: (event: ChangeEvent<HTMLInputElement>) => onChange(event.target.checked) }))

  const save = (): void => {
    if (api === undefined) return
    const users = allowFrom.split(',').map((entry) => entry.trim()).filter(Boolean)
    void api.applyConfig({ silent, crossSessionNotify: crossSession, notifyTaskEvents: taskEvents, queueMode, allowFrom: users })
      .then((result) => { if (!result.ok) setError(result.reason ?? 'save failed') })
      .catch((reason: unknown) => setError(String(reason)))
  }

  return createElement('div', { className: 'reach-panel' },
    createElement('h3', null, t('title')),
    error ? createElement('div', { className: 'reach-error' }, String(error)) : null,
    api === undefined ? null : createElement('div', null,
      status ? createElement('div', null,
        row(t('phase'), `${status.phase}${status.monitorRunning ? ' · monitor running' : ''}`),
        status.accountId ? row(t('account'), status.accountId) : null,
        status.userId ? row(t('user'), status.userId) : null,
        row(t('owner'), status.owner ?? '—'),
        status.pairingCode ? row(t('pairingCode'), status.pairingCode) : null,
        row(t('pending'), String(status.pendingCards)),
        row(t('queue'), String(status.outboundQueue)),
        ...(status.channels ?? []).map((channel) =>
          row(`channel ${channel.id}`, `${channel.phase}${channel.monitorRunning ? ' · running' : ''}${channel.lastError ? ` · ${channel.lastError}` : ''}`)),
      ) : null,
      createElement('div', { className: 'reach-switches' },
        toggle(t('silent'), silent, setSilent),
        toggle(t('crossSession'), crossSession, setCrossSession),
        toggle(t('taskEvents'), taskEvents, setTaskEvents),
        createElement('label', { className: 'reach-row' },
          createElement('span', { className: 'reach-row-label' }, t('queueMode')),
          createElement('select', {
            value: queueMode,
            onChange: (event: ChangeEvent<HTMLSelectElement>) => setQueueMode(event.target.value === 'steer' ? 'steer' : 'queue'),
          },
            createElement('option', { value: 'queue' }, t('queueLabel')),
            createElement('option', { value: 'steer' }, t('steerLabel')),
          ),
        ),
        createElement('label', { className: 'reach-row' },
          createElement('span', { className: 'reach-row-label' }, t('allowFrom')),
          createElement('input', { type: 'text', value: allowFrom, placeholder: 'user@im.wechat', onChange: (event: ChangeEvent<HTMLInputElement>) => setAllowFrom(event.target.value) }),
        ),
      ),
      createElement('div', { className: 'reach-actions' },
        createElement('button', { type: 'button', onClick: save }, t('save')),
        createElement('button', { type: 'button', onClick: () => void api.relogin().then(refresh, (reason: unknown) => setError(String(reason))) }, t('scan')),
        createElement('button', { type: 'button', onClick: () => void api.logout().then(refresh, (reason: unknown) => setError(String(reason))) }, t('logout')),
      ),
    ),
    createElement('p', { className: 'reach-hint' }, t('hint')),
  )
}
