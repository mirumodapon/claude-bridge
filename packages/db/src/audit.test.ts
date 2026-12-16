import { describe, expect, it } from 'vitest'

import { createAuditRepository } from './audit.js'
import { openTestConnection } from './test-connection.js'

describe('AuditRepository', () => {
  it('returns an empty list when nothing was logged', () => {
    const audit = createAuditRepository(openTestConnection().db)

    expect(audit.list(10)).toEqual([])
  })

  it('stores structured detail and lists the newest entries first', () => {
    const audit = createAuditRepository(openTestConnection().db)
    audit.insert({ at: 1, actorId: 'discord:1', action: 'command:cwd', detail: { path: '/a' } })
    audit.insert({ at: 2, actorId: 'discord:1', action: 'access:pair', detail: ['x', 1, null] })
    audit.insert({ at: 3, actorId: 'discord:2', action: 'permission:allow', detail: 'Bash' })

    const entries = audit.list(2)

    expect(entries).toEqual([
      { at: 3, actorId: 'discord:2', action: 'permission:allow', detail: 'Bash' },
      { at: 2, actorId: 'discord:1', action: 'access:pair', detail: ['x', 1, null] },
    ])
  })

  it('stores undefined detail as null', () => {
    const audit = createAuditRepository(openTestConnection().db)

    audit.insert({ at: 1, actorId: 'discord:1', action: 'command:reset', detail: undefined })

    expect(audit.list(1)[0]?.detail).toBeNull()
  })

  it('throws a descriptive error when stored detail is not valid JSON', () => {
    const { sqlite, db } = openTestConnection()
    const audit = createAuditRepository(db)
    audit.insert({ at: 1, actorId: 'discord:1', action: 'command:cwd', detail: {} })
    sqlite.prepare(`UPDATE audit_log SET detail_json = '{'`).run()

    expect(() => audit.list(1)).toThrow(/corrupt JSON in audit_log\.detail_json \(id 1\)/)
  })
})
