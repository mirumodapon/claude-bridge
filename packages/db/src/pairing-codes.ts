import { asc, eq, gt, lte } from 'drizzle-orm'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { integer, type SQLiteTable, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { z } from 'zod'

import { parseColumn, parseJsonColumn } from './columns.js'
import { StoredRefSchema } from './sessions.js'
import type { PairingRecord, PairingRepository } from './types.js'

const pairingCodes = sqliteTable('pairing_codes', {
  code: text('code').primaryKey(),
  userId: text('user_id').notNull(),
  dmRefJson: text('dm_ref_json').notNull(),
  replies: integer('replies').notNull().default(0),
  expiresAt: integer('expires_at').notNull(),
})

export const pairingCodesTable: SQLiteTable = pairingCodes

type PairingRow = typeof pairingCodes.$inferSelect

function toRecord(row: PairingRow): PairingRecord {
  const location = (column: string): string => `pairing_codes.${column} (code ${row.code})`
  return {
    code: row.code,
    userId: row.userId,
    dmRef: parseJsonColumn(StoredRefSchema, row.dmRefJson, location('dm_ref_json')),
    replies: parseColumn(z.number().int().nonnegative(), row.replies, location('replies')),
    expiresAt: row.expiresAt,
  }
}

export function createPairingRepository(db: BetterSQLite3Database): PairingRepository {
  return {
    get: (code) => {
      const row = db.select().from(pairingCodes).where(eq(pairingCodes.code, code)).get()
      return row === undefined ? undefined : toRecord(row)
    },
    findByUser: (userId) => {
      const row = db.select().from(pairingCodes).where(eq(pairingCodes.userId, userId)).get()
      return row === undefined ? undefined : toRecord(row)
    },
    listActive: (now) =>
      db
        .select()
        .from(pairingCodes)
        .where(gt(pairingCodes.expiresAt, now))
        .orderBy(asc(pairingCodes.expiresAt))
        .all()
        .map(toRecord),
    save: (record) => {
      const values = {
        code: record.code,
        userId: record.userId,
        dmRefJson: JSON.stringify(record.dmRef),
        replies: record.replies,
        expiresAt: record.expiresAt,
      }
      db.insert(pairingCodes)
        .values(values)
        .onConflictDoUpdate({ target: pairingCodes.code, set: values })
        .run()
    },
    delete: (code) => {
      db.delete(pairingCodes).where(eq(pairingCodes.code, code)).run()
    },
    deleteExpired: (now) =>
      db.delete(pairingCodes).where(lte(pairingCodes.expiresAt, now)).run().changes,
  }
}
