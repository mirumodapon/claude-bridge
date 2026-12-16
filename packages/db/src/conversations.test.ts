import { describe, expect, it } from 'vitest'

import { createConversationRepository } from './conversations.js'
import { migrate } from './migrations.js'
import { openTestConnection } from './test-connection.js'
import type { ConversationRecord } from './types.js'

const record = (overrides: Partial<ConversationRecord> = {}): ConversationRecord => ({
  id: 'aaaa1111-0000-4000-8000-000000000001',
  platform: 'discord',
  spaceId: 'g1',
  originKey: 'discord:g1:c1',
  title: '修 bug',
  cwd: '/home/bot/projects/app',
  model: 'claude-sonnet-5-5',
  createdAt: 1_000,
  lastActivityAt: 2_000,
  ...overrides,
})

describe('ConversationRepository', () => {
  it('upserts without moving the origin or creation time', () => {
    const conversations = createConversationRepository(openTestConnection().db)

    conversations.upsert(record())
    conversations.upsert(
      record({
        originKey: 'discord:g1:c2',
        createdAt: 9_000,
        title: '新標題',
        lastActivityAt: 5_000,
      }),
    )

    expect(conversations.get(record().id)).toEqual(
      record({ title: '新標題', lastActivityAt: 5_000 }),
    )
  })

  it('lists by space, most recent first, and counts', () => {
    const conversations = createConversationRepository(openTestConnection().db)
    conversations.upsert(record({ id: 'a1', lastActivityAt: 1 }))
    conversations.upsert(record({ id: 'a2', lastActivityAt: 3 }))
    conversations.upsert(record({ id: 'a3', spaceId: 'g2', lastActivityAt: 2 }))
    conversations.upsert(record({ id: 'a4', platform: 'slack', lastActivityAt: 4 }))

    const ids = (filter: Parameters<typeof conversations.list>[0], limit = 10) =>
      conversations.list(filter, limit).map((c) => c.id)
    expect(ids({ platform: 'discord', spaceId: 'g1' })).toEqual(['a2', 'a1'])
    expect(ids({ platform: 'discord' })).toEqual(['a2', 'a3', 'a1'])
    expect(ids({}, 2)).toEqual(['a4', 'a2'])
    expect(conversations.count({ platform: 'discord', spaceId: 'g1' })).toBe(2)
    expect(conversations.count({})).toBe(4)
  })

  it('finds by id prefix, ignoring case and rejecting wildcards', () => {
    const conversations = createConversationRepository(openTestConnection().db)
    conversations.upsert(record({ id: 'abcd1234-0000' }))
    conversations.upsert(record({ id: 'abce5678-0000' }))

    expect(conversations.findByPrefix('ABCD').map((c) => c.id)).toEqual(['abcd1234-0000'])
    expect(conversations.findByPrefix('abc')).toHaveLength(2)
    expect(conversations.findByPrefix('%')).toEqual([])
    expect(conversations.findByPrefix('ab_d')).toEqual([])
  })

  it('finds conversations idle since before a time, oldest first', () => {
    const conversations = createConversationRepository(openTestConnection().db)
    conversations.upsert(record({ id: 'a', lastActivityAt: 3_000 }))
    conversations.upsert(record({ id: 'b', lastActivityAt: 1_000 }))
    conversations.upsert(record({ id: 'c', lastActivityAt: 9_000 }))

    expect(conversations.idleBefore(5_000).map((c) => c.id)).toEqual(['b', 'a'])
  })

  it('deletes', () => {
    const conversations = createConversationRepository(openTestConnection().db)
    conversations.upsert(record())
    conversations.delete(record().id)
    expect(conversations.get(record().id)).toBeUndefined()
  })
})

describe('migration 2', () => {
  it('copies conversations that channels already hold, with the scope directory', async () => {
    const { default: BetterSqlite3 } = await import('better-sqlite3')
    const sqlite = new BetterSqlite3(':memory:')
    const { MIGRATIONS } = await import('./migrations.js')
    sqlite.exec(MIGRATIONS[0] ?? '')
    sqlite.pragma('user_version = 1')
    sqlite.exec(`
      INSERT INTO scopes VALUES ('discord:g1:c1', 1, 1, '[]', '[]', '/srv/app', NULL, NULL, NULL, NULL);
      INSERT INTO sessions VALUES
        ('discord:g1:c1', 'discord', 'discord:g1:c1', '{"platform":"discord","spaceId":"g1","channelId":"c1"}',
         'sid-1', 'claude-sonnet-5-5', NULL, 'default', '[]', 'cold', '', 10, 20, 0),
        ('discord:g1:c2', 'discord', 'discord:g1:c2', '{"platform":"discord","spaceId":"g1","channelId":"c2"}',
         NULL, 'claude-sonnet-5-5', NULL, 'default', '[]', 'cold', NULL, 10, 20, 0);
    `)

    migrate(sqlite)

    expect(sqlite.prepare('SELECT * FROM conversations').all()).toEqual([
      {
        id: 'sid-1',
        platform: 'discord',
        space_id: 'g1',
        origin_key: 'discord:g1:c1',
        title: null,
        cwd: '/srv/app',
        model: 'claude-sonnet-5-5',
        created_at: 10,
        last_activity_at: 20,
      },
    ])
  })
})
