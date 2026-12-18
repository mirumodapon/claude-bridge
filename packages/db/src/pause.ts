import { eq, sql } from 'drizzle-orm'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { check, integer, type SQLiteTable, sqliteTable, text } from 'drizzle-orm/sqlite-core'

import type { PauseRecord, PauseRepository } from './types.js'

const PAUSE_ROW_ID = 1

/** One row while the bot is paused; none otherwise. */
const pause = sqliteTable(
  'pause',
  {
    id: integer('id').primaryKey(),
    pausedBy: text('paused_by').notNull(),
    pausedAt: integer('paused_at').notNull(),
  },
  (table) => [check('pause_single_row', sql`${table.id} = 1`)],
)

export const pauseTable: SQLiteTable = pause

export function createPauseRepository(db: BetterSQLite3Database): PauseRepository {
  return {
    get: (): PauseRecord | undefined => {
      const row = db.select().from(pause).where(eq(pause.id, PAUSE_ROW_ID)).get()
      return row === undefined ? undefined : { pausedBy: row.pausedBy, pausedAt: row.pausedAt }
    },
    set: (record) => {
      db.insert(pause)
        .values({ id: PAUSE_ROW_ID, ...record })
        .onConflictDoNothing()
        .run()
    },
    clear: () => db.delete(pause).where(eq(pause.id, PAUSE_ROW_ID)).run().changes > 0,
  }
}
