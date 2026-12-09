/**
 * File persistence for the owner/allowlist state.
 *
 * The `reach-runtime` settings namespace that used to carry this state no
 * longer exists on the host line this package targets, so it is written to
 * `$DSH_HOME/dsh-reach/security.json` instead (the same storage dir the
 * channel adapters use). Losing this file only re-arms the pairing flow; it
 * never grants access on its own.
 */

import fs from 'node:fs'
import path from 'node:path'
import type { SecurityState } from './security.ts'

/** File name inside the plugin storage dir. */
export const SECURITY_FILE = 'security.json'

export interface SecurityStore {
  load(): SecurityState | undefined
  save(state: SecurityState): void
}

/** JSON-file store, mode 0600 (owner read/write only). */
export class FileSecurityStore implements SecurityStore {
  private readonly file: string

  constructor(storageDir: string) {
    this.file = path.join(storageDir, SECURITY_FILE)
  }

  load(): SecurityState | undefined {
    let raw: string
    try {
      raw = fs.readFileSync(this.file, 'utf8')
    } catch {
      return undefined
    }
    try {
      const data = JSON.parse(raw) as {
        readonly owner?: unknown
        readonly allowFrom?: unknown
        readonly pairingCode?: unknown
      }
      const owner = typeof data.owner === 'string' && data.owner.length > 0 ? data.owner : undefined
      const allowFrom = Array.isArray(data.allowFrom)
        ? data.allowFrom.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0)
        : []
      const pairingCode = typeof data.pairingCode === 'string' && data.pairingCode.length > 0
        ? data.pairingCode
        : undefined
      return owner === undefined
        ? (pairingCode === undefined ? { owner: undefined, allowFrom } : { owner: undefined, allowFrom, pairingCode })
        : { owner, allowFrom }
    } catch {
      // A corrupt file is treated as absent: worst case the operator re-pairs.
      return undefined
    }
  }

  save(state: SecurityState): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    const body = state.pairingCode === undefined
      ? { owner: state.owner, allowFrom: state.allowFrom }
      : { owner: state.owner, allowFrom: state.allowFrom, pairingCode: state.pairingCode }
    fs.writeFileSync(this.file, JSON.stringify(body), { encoding: 'utf8', mode: 0o600 })
    try {
      // `mode` only applies on creation; tighten an existing file too.
      fs.chmodSync(this.file, 0o600)
    } catch {
      // Windows has no POSIX mode; the profile directory ACL applies instead.
    }
  }
}
