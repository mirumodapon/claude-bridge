import { and, asc, desc, eq, like, lt, type SQL, sql } from 'drizzle-orm'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { index, integer, type SQLiteTable, sqliteTable, text } from 'drizzle-orm/sqlite-core'

import { z } from 'zod'

import { parseColumn, StoredPlatformSchema } from './columns.js'
import type { ConversationFilter, ConversationRecord, ConversationRepository } from './types.js'

const conversations = sqliteTable(
  'conversations',
  {
    id: text('id').primaryKey(),
    platform: text('platform').notNull(),
    spaceId: text('space_id').notNull(),
    originKey: text('origin_key').notNull(),
    title: text('title'),
    cwd: text('cwd'),
    model: text('model').notNull(),
    createdAt: integer('created_at').notNull(),
    lastActivityAt: integer('last_activity_at').notNull(),
  },
  (table) => [index('conversations_space_idx').on(table.platform, table.spaceId)],
)

export const conversationsTable: SQLiteTable = conversations

type ConversationRow = typeof conversations.$inferSelect

/** Agent session ids are UUIDs, so a prefix never needs LIKE escaping. */
const ID_PREFIX = /^[0-9a-f-]+$/i

const where = (filter: ConversationFilter): SQL | undefined =>
  filter.platform === undefined
    ? undefined
    : and(
        eq(conversations.platform, filter.platform),
        filter.spaceId === undefined ? undefined : eq(conversations.spaceId, filter.spaceId),
      )

export function createConversationRepository(db: BetterSQLite3Database): ConversationRepository {
  return {
    get: (id) => {
      const row = db.select().from(conversations).where(eq(conversations.id, id)).get()
      return row === undefined ? undefined : toRecord(row)
    },
    upsert: (record) => {
      db.insert(conversations)
        .values(record)
        .onConflictDoUpdate({
          target: conversations.id,
          set: {
            title: record.title,
            cwd: record.cwd,
            model: record.model,
            lastActivityAt: record.lastActivityAt,
          },
        })
        .run()
    },
    list: (filter, limit) =>
      db
        .select()
        .from(conversations)
        .where(where(filter))
        .orderBy(desc(conversations.lastActivityAt), desc(conversations.id))
        .limit(limit)
        .all()
        .map(toRecord),
    count: (filter) => {
      const row = db
        .select({ count: sql<unknown>`count(*)` })
        .from(conversations)
        .where(where(filter))
        .get()
      return parseColumn(z.number().int(), row?.count, 'conversations count')
    },
    findByPrefix: (prefix) => {
      if (!ID_PREFIX.test(prefix)) return []
      return db
        .select()
        .from(conversations)
        .where(like(conversations.id, `${prefix.toLowerCase()}%`))
        .orderBy(desc(conversations.lastActivityAt))
        .limit(10)
        .all()
        .map(toRecord)
    },
    idleBefore: (time) =>
      db
        .select()
        .from(conversations)
        .where(lt(conversations.lastActivityAt, time))
        .orderBy(asc(conversations.lastActivityAt))
        .all()
        .map(toRecord),
    delete: (id) => {
      db.delete(conversations).where(eq(conversations.id, id)).run()
    },
  }
}

function toRecord(row: ConversationRow): ConversationRecord {
  return {
    ...row,
    platform: parseColumn(
      StoredPlatformSchema,
      row.platform,
      `conversations.platform (id ${row.id})`,
    ),
  }
}
