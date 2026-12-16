import { gte, sql } from 'drizzle-orm'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { index, integer, real, type SQLiteTable, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { z } from 'zod'

import { parseColumn } from './columns.js'
import type { TurnRepository } from './types.js'

const turns = sqliteTable(
  'turns',
  {
    id: integer('id').primaryKey(),
    sessionKey: text('session_key').notNull(),
    userId: text('user_id').notNull(),
    startedAt: integer('started_at').notNull(),
    durationMs: integer('duration_ms').notNull(),
    outcome: text('outcome').notNull(),
    costUsd: real('cost_usd'),
    model: text('model').notNull(),
  },
  (table) => [index('turns_started_at_idx').on(table.startedAt)],
)

export const turnsTable: SQLiteTable = turns

export function createTurnRepository(db: BetterSQLite3Database): TurnRepository {
  return {
    insert: (turn) => {
      db.insert(turns)
        .values({
          sessionKey: turn.sessionKey,
          userId: turn.userId,
          startedAt: turn.startedAt,
          durationMs: turn.durationMs,
          outcome: turn.outcome,
          costUsd: turn.costUsd,
          model: turn.model,
        })
        .run()
    },
    totalCostSince: (sinceMs) => {
      const row = db
        .select({ total: sql<unknown>`coalesce(sum(${turns.costUsd}), 0)` })
        .from(turns)
        .where(gte(turns.startedAt, sinceMs))
        .get()
      return parseColumn(z.number(), row?.total, 'turns.cost_usd sum')
    },
    summarySince: (sinceMs) => {
      const row = db
        .select({
          total: sql<unknown>`coalesce(sum(${turns.costUsd}), 0)`,
          count: sql<unknown>`count(*)`,
        })
        .from(turns)
        .where(gte(turns.startedAt, sinceMs))
        .get()
      return {
        costUsd: parseColumn(z.number(), row?.total, 'turns.cost_usd sum'),
        turns: parseColumn(z.number().int(), row?.count, 'turns count'),
      }
    },
  }
}
