/**
 * Command-surface gate (regression for the 0.3.0-rc.1 "slash menu does not
 * open and /reach is sent to the model" defect).
 *
 * Two independent causes were confirmed on a real `dsh-v0.3.0-rc.1` profile:
 *
 * 1. activation order — the registry was read with a synchronous
 *    `ctx.get('commands')` during `apply`, so when this row activated before
 *    the command registry the whole command set was skipped (fixed in
 *    `src/index.ts` with `ctx.inject(['commands'])`);
 * 2. name collision — the client owns `/model` as a popupSelect contribution,
 *    and the host's command synthesis fails loud on "contribution /model
 *    collides with a host command"; that single throw rejects the WHOLE
 *    `/` candidate list, so not even `/reach` can be picked (fixed by
 *    renaming the plugin's model-status command to `/model-status`).
 *
 * This test pins the plugin-owned names against the command names reserved by
 * the host/client line the capture ran on.
 */

import { describe, expect, it } from 'vitest'
import type { Bridge } from '../src/bridge.ts'
import { localCommands } from '../src/commands.ts'

/** A bridge stub: `localCommands` only closes over it inside handlers. */
const bridge = {} as unknown as Bridge

/**
 * Names the 0.3.0-rc.1 composition already owns: host commands registered by
 * built-in plugins plus the client `commandUi` contributions (`file`, `model`).
 */
const RESERVED = new Set([
  'compact', 'export', 'feedback', 'file', 'goal', 'model', 'permission', 'plan', 'timeline',
])

const COMMAND_NAME = /^[a-z][a-z0-9_-]*$/u

describe('plugin slash commands', () => {
  const definitions = localCommands(bridge)
  const names = definitions.map((definition) => definition.name)

  it('never shadows a reserved host/client command name', () => {
    expect(names.filter((name) => RESERVED.has(name))).toEqual([])
  })

  it('keeps the bridge status surface under /model-status, not /model', () => {
    expect(names).toContain('model-status')
    expect(names).not.toContain('model')
  })

  it('declares unique, protocol-valid names with descriptions', () => {
    expect(new Set(names).size).toBe(names.length)
    for (const definition of definitions) {
      expect(definition.name).toMatch(COMMAND_NAME)
      expect(definition.description.length).toBeGreaterThan(0)
      expect(typeof definition.handler).toBe('function')
    }
  })

  it('covers the session console documented in the READMEs', () => {
    for (const name of ['reach', 'help', 'status', 'silent', 'notify', 'tasks', 'enter', 'workspace', 'session', 'preset', 'model-status', 'perm', 'history', 'stop', 'next']) {
      expect(names).toContain(name)
    }
  })
})
