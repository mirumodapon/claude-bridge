import { describe, expect, it } from 'vitest'

import { createBanRepository } from './bans.js'
import { openTestConnection } from './test-connection.js'

describe('BanRepository', () => {
  it('adds, lists oldest first, checks and removes bans', () => {
    const bans = createBanRepository(openTestConnection().db)

    bans.add({ userId: 'discord:b', bannedBy: 'discord:owner', bannedAt: 2 })
    bans.add({ userId: 'discord:a', bannedBy: 'discord:owner', bannedAt: 1 })
    bans.add({ userId: 'discord:a', bannedBy: 'discord:other', bannedAt: 9 })

    expect(bans.list().map((b) => [b.userId, b.bannedBy])).toEqual([
      ['discord:a', 'discord:owner'],
      ['discord:b', 'discord:owner'],
    ])
    expect(bans.has('discord:a')).toBe(true)
    expect(bans.remove('discord:a')).toBe(true)
    expect(bans.remove('discord:a')).toBe(false)
    expect(bans.has('discord:a')).toBe(false)
  })
})
