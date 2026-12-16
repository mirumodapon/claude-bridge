import { describe, expect, it } from 'vitest'

import { openDatabase } from './database.js'

describe('openDatabase', () => {
  it('opens a migrated in-memory database with working repositories', () => {
    const database = openDatabase(':memory:')

    database.access.save({ dmPolicy: 'allowlist', dmAllowFrom: [] })
    database.audit.insert({ at: 1, actorId: 'discord:1', action: 'boot', detail: null })

    expect(database.access.get()).toEqual({ dmPolicy: 'allowlist', dmAllowFrom: [] })
    expect(database.audit.list(1)).toHaveLength(1)
    expect(database.sessions.resetActiveStates()).toEqual([])
    expect(database.scopes.list()).toEqual([])
    expect(database.turns.totalCostSince(0)).toBe(0)
    database.close()
  })

  it('rejects use after close', () => {
    const database = openDatabase(':memory:')

    database.close()

    expect(() => database.scopes.list()).toThrow(/not open/)
  })
})
