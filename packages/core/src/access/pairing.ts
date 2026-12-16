import { randomInt } from 'node:crypto'

import type { AccessRecord, Database, PairingRecord } from '@repo/db'

import type { IncomingMessage } from '../platform.js'

/** spec F-8.6 */
export const PAIRING_TTL_MS: number = 60 * 60 * 1000
export const MAX_PENDING_CODES = 3
export const MAX_CODE_REPLIES = 2

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const CODE_LENGTH = 6

export function randomPairingCode(): string {
  return Array.from(
    { length: CODE_LENGTH },
    () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
  ).join('')
}

export interface PairingDeps {
  readonly db: Database
  readonly now: number
  readonly newCode: () => string
}

/**
 * Called for DMs from strangers while the DM policy is `pairing`. Returns the code to show,
 * or null when the user must not get another reply (limits of spec F-8.6).
 */
export function issuePairingCode(msg: IncomingMessage, deps: PairingDeps): string | null {
  const { db, now } = deps
  db.pairing.deleteExpired(now)
  const existing = db.pairing.findByUser(msg.author.id)
  if (existing) {
    if (existing.replies >= MAX_CODE_REPLIES) return null
    db.pairing.save({ ...existing, replies: existing.replies + 1 })
    return existing.code
  }
  if (db.pairing.listActive(now).length >= MAX_PENDING_CODES) return null
  let code = deps.newCode()
  while (db.pairing.get(code)) code = deps.newCode()
  db.pairing.save({
    code,
    userId: msg.author.id,
    dmRef: msg.ref,
    replies: 1,
    expiresAt: now + PAIRING_TTL_MS,
  })
  return code
}

/** Adds the code's user to the DM allowlist. Returns null for unknown or expired codes. */
export interface ApproveDeps {
  readonly db: Database
  readonly now: number
  /** Used when access was never saved: the initial values from config.yaml. */
  readonly defaultAccess: AccessRecord
}

export function approvePairing(code: string, deps: ApproveDeps): PairingRecord | null {
  const { db, now } = deps
  const record = db.pairing.get(code.trim().toUpperCase())
  if (!record) return null
  db.pairing.delete(record.code)
  if (record.expiresAt <= now) return null
  const access = db.access.get() ?? deps.defaultAccess
  if (!access.dmAllowFrom.includes(record.userId)) {
    db.access.save({ ...access, dmAllowFrom: [...access.dmAllowFrom, record.userId] })
  }
  return record
}
