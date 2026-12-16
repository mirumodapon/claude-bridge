import { describe, expect, it } from 'vitest'

import { createPairingRepository } from './pairing-codes.js'
import { openTestConnection } from './test-connection.js'
import type { PairingRecord } from './types.js'

const record = (overrides: Partial<PairingRecord> = {}): PairingRecord => ({
  code: 'ABC123',
  userId: 'discord:9',
  dmRef: { platform: 'discord', spaceId: 'dm', channelId: 'd9' },
  replies: 1,
  expiresAt: 10_000,
  ...overrides,
})

describe('PairingRepository', () => {
  it('saves, finds by code and user, updates and deletes', () => {
    const pairing = createPairingRepository(openTestConnection().db)

    pairing.save(record())
    expect(pairing.get('ABC123')).toEqual(record())
    expect(pairing.findByUser('discord:9')?.code).toBe('ABC123')

    pairing.save(record({ replies: 2 }))
    expect(pairing.get('ABC123')?.replies).toBe(2)

    pairing.delete('ABC123')
    expect(pairing.get('ABC123')).toBeUndefined()
  })

  it('lists active codes and removes expired ones', () => {
    const pairing = createPairingRepository(openTestConnection().db)
    pairing.save(record({ code: 'OLD', userId: 'discord:1', expiresAt: 500 }))
    pairing.save(record({ code: 'NEW', userId: 'discord:2', expiresAt: 2_000 }))

    expect(pairing.listActive(1_000).map((r) => r.code)).toEqual(['NEW'])
    expect(pairing.deleteExpired(1_000)).toBe(1)
    expect(pairing.get('OLD')).toBeUndefined()
  })
})
