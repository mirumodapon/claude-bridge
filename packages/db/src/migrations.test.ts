import BetterSqlite3 from 'better-sqlite3'
import { describe, expect, it } from 'vitest'

import { migrate, MIGRATIONS, readUserVersion } from './migrations.js'

function tableNames(sqlite: BetterSqlite3.Database): unknown[] {
  return sqlite
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`)
    .pluck()
    .all()
}

describe('migrate', () => {
  it('creates every table and records the schema version', () => {
    const sqlite = new BetterSqlite3(':memory:')

    migrate(sqlite)

    expect(tableNames(sqlite)).toEqual([
      'access',
      'audit_log',
      'bans',
      'conversations',
      'pairing_codes',
      'pause',
      'scopes',
      'sessions',
      'tasks',
      'turns',
    ])
    expect(readUserVersion(sqlite)).toBe(MIGRATIONS.length)
  })

  it('is a no-op on an already migrated database', () => {
    const sqlite = new BetterSqlite3(':memory:')
    migrate(sqlite)
    sqlite.prepare(`INSERT INTO access VALUES (1, 'pairing', '[]')`).run()

    migrate(sqlite)

    expect(readUserVersion(sqlite)).toBe(MIGRATIONS.length)
    expect(sqlite.prepare('SELECT dm_policy FROM access').pluck().get()).toBe('pairing')
  })

  it('refuses a database created by a newer build', () => {
    const sqlite = new BetterSqlite3(':memory:')
    sqlite.pragma(`user_version = ${MIGRATIONS.length + 1}`)

    expect(() => migrate(sqlite)).toThrow(/newer than this build supports/)
  })

  it('rejects a second access row', () => {
    const sqlite = new BetterSqlite3(':memory:')
    migrate(sqlite)

    expect(() => sqlite.prepare(`INSERT INTO access VALUES (2, 'pairing', '[]')`).run()).toThrow(
      /CHECK constraint failed/,
    )
  })
})
