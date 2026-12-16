import { type Database, openDatabase } from '@repo/db'
import { afterEach, describe, expect, it } from 'vitest'

import type { IncomingMessage } from '../platform.js'
import { approvePairing, issuePairingCode, PAIRING_TTL_MS, randomPairingCode } from './pairing.js'

const databases: Database[] = []
afterEach(() => {
  for (const db of databases.splice(0)) db.close()
})

const open = (): Database => {
  const db = openDatabase(':memory:')
  databases.push(db)
  return db
}

const dm = (userId: string): IncomingMessage => ({
  ref: { platform: 'discord', spaceId: 'dm', channelId: `d-${userId}` },
  messageId: 'm1',
  author: { id: userId, name: userId },
  text: 'hi',
  attachments: [],
  addressedToBot: true,
  receivedAt: new Date(0),
})

const counter = () => {
  let n = 0
  return () => `CODE${(n += 1)}`
}

const defaultAccess = { dmPolicy: 'pairing' as const, dmAllowFrom: [] }

describe('issuePairingCode', () => {
  it('shows the same code at most twice per user', () => {
    const db = open()
    const newCode = counter()

    expect(issuePairingCode(dm('discord:1'), { db, now: 0, newCode })).toBe('CODE1')
    expect(issuePairingCode(dm('discord:1'), { db, now: 1, newCode })).toBe('CODE1')
    expect(issuePairingCode(dm('discord:1'), { db, now: 2, newCode })).toBeNull()
  })

  it('keeps at most three pending codes', () => {
    const db = open()
    const newCode = counter()
    for (const id of ['discord:1', 'discord:2', 'discord:3']) {
      expect(issuePairingCode(dm(id), { db, now: 0, newCode })).not.toBeNull()
    }

    expect(issuePairingCode(dm('discord:4'), { db, now: 0, newCode })).toBeNull()
    expect(issuePairingCode(dm('discord:4'), { db, now: PAIRING_TTL_MS, newCode })).toBe('CODE4')
  })
})

describe('approvePairing', () => {
  it('adds the user to the DM allowlist and consumes the code', () => {
    const db = open()
    issuePairingCode(dm('discord:1'), { db, now: 0, newCode: () => 'ABC234' })

    expect(approvePairing('abc234', { db, now: 10, defaultAccess })?.userId).toBe('discord:1')
    expect(db.access.get()?.dmAllowFrom).toEqual(['discord:1'])
    expect(approvePairing('ABC234', { db, now: 10, defaultAccess })).toBeNull()
  })

  it('rejects expired codes', () => {
    const db = open()
    issuePairingCode(dm('discord:1'), { db, now: 0, newCode: () => 'ABC234' })

    expect(approvePairing('ABC234', { db, now: PAIRING_TTL_MS, defaultAccess })).toBeNull()
    expect(db.access.get()).toBeUndefined()
  })
})

describe('randomPairingCode', () => {
  it('uses six unambiguous characters', () => {
    expect(randomPairingCode()).toMatch(/^[A-HJ-NP-Z2-9]{6}$/)
  })
})
