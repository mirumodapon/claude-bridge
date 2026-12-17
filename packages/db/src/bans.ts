import { asc, eq } from 'drizzle-orm'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { integer, type SQLiteTable, sqliteTable, text } from 'drizzle-orm/sqlite-core'

import type { BanRecord, BanRepository } from './types.js'

const bans = sqliteTable('bans', {
  userId: text('user_id').primaryKey(),
  bannedBy: text('banned_by').notNull(),
  bannedAt: integer('banned_at').notNull(),
})

export const bansTable: SQLiteTable = bans

export function createBanRepository(db: BetterSQLite3Database): BanRepository {
  return {
    list: (): readonly BanRecord[] => db.select().from(bans).orderBy(asc(bans.bannedAt)).all(),
    has: (userId) => db.select().from(bans).where(eq(bans.userId, userId)).get() !== undefined,
    add: (record) => {
      db.insert(bans).values(record).onConflictDoNothing().run()
    },
    remove: (userId) => db.delete(bans).where(eq(bans.userId, userId)).run().changes > 0,
  }
}
