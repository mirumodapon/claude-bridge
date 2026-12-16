import { integer, type SQLiteTable, sqliteTable, text } from 'drizzle-orm/sqlite-core'

const pairingCodes = sqliteTable('pairing_codes', {
  code: text('code').primaryKey(),
  userId: text('user_id').notNull(),
  dmRefJson: text('dm_ref_json').notNull(),
  replies: integer('replies').notNull().default(0),
  expiresAt: integer('expires_at').notNull(),
})

export const pairingCodesTable: SQLiteTable = pairingCodes
