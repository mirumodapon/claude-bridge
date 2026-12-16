import { asc, eq, ne } from 'drizzle-orm'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { index, integer, real, type SQLiteTable, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { z } from 'zod'

import { parseColumn, parseJsonColumn, StoredPlatformSchema, StringListSchema } from './columns.js'
import type { SessionRecord, SessionRepository, StoredRef, StoredSessionState } from './types.js'

const sessions = sqliteTable(
  'sessions',
  {
    key: text('key').primaryKey(),
    platform: text('platform').notNull(),
    scopeKey: text('scope_key').notNull(),
    refJson: text('ref_json').notNull(),
    agentSessionId: text('agent_session_id'),
    model: text('model').notNull(),
    cwd: text('cwd'),
    permissionMode: text('permission_mode').notNull(),
    allowRulesJson: text('allow_rules_json').notNull(),
    state: text('state').notNull(),
    title: text('title'),
    createdAt: integer('created_at').notNull(),
    lastActivityAt: integer('last_activity_at').notNull(),
    totalCostUsd: real('total_cost_usd').notNull().default(0),
  },
  (table) => [index('sessions_scope_key_idx').on(table.scopeKey)],
)

export const sessionsTable: SQLiteTable = sessions

type SessionRow = typeof sessions.$inferSelect

export const StoredRefSchema: z.ZodType<StoredRef> = z.object({
  platform: StoredPlatformSchema,
  spaceId: z.string(),
  channelId: z.string(),
  threadId: z.string().exactOptional(),
})

const StoredSessionStateSchema: z.ZodType<StoredSessionState> = z.enum([
  'cold',
  'starting',
  'idle',
  'running',
  'waiting_permission',
])

export function createSessionRepository(db: BetterSQLite3Database): SessionRepository {
  return {
    get: (key) => {
      const row = db.select().from(sessions).where(eq(sessions.key, key)).get()
      return row === undefined ? undefined : toRecord(row)
    },
    upsert: (record) => {
      const row = toRow(record)
      db.insert(sessions).values(row).onConflictDoUpdate({ target: sessions.key, set: row }).run()
    },
    listByScope: (scopeKey) =>
      db
        .select()
        .from(sessions)
        .where(eq(sessions.scopeKey, scopeKey))
        .orderBy(asc(sessions.createdAt), asc(sessions.key))
        .all()
        .map(toRecord),
    resetActiveStates: () =>
      db.transaction((tx) => {
        const active = tx
          .select()
          .from(sessions)
          .where(ne(sessions.state, 'cold'))
          .orderBy(asc(sessions.key))
          .all()
          .map(toRecord)
        tx.update(sessions).set({ state: 'cold' }).where(ne(sessions.state, 'cold')).run()
        return active
      }),
    delete: (key) => {
      db.delete(sessions).where(eq(sessions.key, key)).run()
    },
    findByAgentSessionId: (agentSessionId) => {
      const row = db
        .select()
        .from(sessions)
        .where(eq(sessions.agentSessionId, agentSessionId))
        .get()
      return row === undefined ? undefined : toRecord(row)
    },
  }
}

function toRow(record: SessionRecord): SessionRow {
  return {
    key: record.key,
    platform: record.platform,
    scopeKey: record.scopeKey,
    refJson: JSON.stringify(record.ref),
    agentSessionId: record.agentSessionId,
    model: record.model,
    cwd: record.cwd,
    permissionMode: record.permissionMode,
    allowRulesJson: JSON.stringify(record.allowRules),
    state: record.state,
    title: record.title,
    createdAt: record.createdAt,
    lastActivityAt: record.lastActivityAt,
    totalCostUsd: record.totalCostUsd,
  }
}

function toRecord(row: SessionRow): SessionRecord {
  const location = (column: string): string => `sessions.${column} (key ${row.key})`
  return {
    key: row.key,
    platform: parseColumn(StoredPlatformSchema, row.platform, location('platform')),
    scopeKey: row.scopeKey,
    ref: parseJsonColumn(StoredRefSchema, row.refJson, location('ref_json')),
    agentSessionId: row.agentSessionId,
    model: row.model,
    cwd: row.cwd,
    permissionMode: row.permissionMode,
    allowRules: parseJsonColumn(StringListSchema, row.allowRulesJson, location('allow_rules_json')),
    state: parseColumn(StoredSessionStateSchema, row.state, location('state')),
    title: row.title,
    createdAt: row.createdAt,
    lastActivityAt: row.lastActivityAt,
    totalCostUsd: row.totalCostUsd,
  }
}
