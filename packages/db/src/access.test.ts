import { describe, expect, it } from 'vitest'

import { createAccessRepository } from './access.js'
import { openTestConnection } from './test-connection.js'

describe('AccessRepository', () => {
  it('returns undefined before anything is saved', () => {
    const access = createAccessRepository(openTestConnection().db)

    expect(access.get()).toBeUndefined()
  })

  it('saves and reads back the access settings', () => {
    const access = createAccessRepository(openTestConnection().db)

    access.save({ dmPolicy: 'pairing', dmAllowFrom: ['discord:1'] })

    expect(access.get()).toEqual({ dmPolicy: 'pairing', dmAllowFrom: ['discord:1'] })
  })

  it('overwrites the single row on every save', () => {
    const { sqlite, db } = openTestConnection()
    const access = createAccessRepository(db)
    access.save({ dmPolicy: 'pairing', dmAllowFrom: ['discord:1'] })

    access.save({ dmPolicy: 'disabled', dmAllowFrom: [] })

    expect(access.get()).toEqual({ dmPolicy: 'disabled', dmAllowFrom: [] })
    expect(sqlite.prepare('SELECT count(*) AS n FROM access').get()).toEqual({ n: 1 })
  })

  it('throws a descriptive error when the stored policy is unknown', () => {
    const { sqlite, db } = openTestConnection()
    const access = createAccessRepository(db)
    access.save({ dmPolicy: 'pairing', dmAllowFrom: [] })
    sqlite.prepare(`UPDATE access SET dm_policy = 'open'`).run()

    expect(() => access.get()).toThrow(/corrupt value in access\.dm_policy/)
  })
})
