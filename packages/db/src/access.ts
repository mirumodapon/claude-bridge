import { eq, sql } from 'drizzle-orm'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { check, integer, type SQLiteTable, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { z } from 'zod'

import { parseColumn, parseJsonColumn, StringListSchema } from './columns.js'
import type { AccessRepository, StoredDmPolicy } from './types.js'

const ACCESS_ROW_ID = 1

const access = sqliteTable(
  'access',
  {
    id: integer('id').primaryKey(),
    dmPolicy: text('dm_policy').notNull(),
    dmAllowFromJson: text('dm_allow_from_json').notNull(),
  },
  (table) => [check('access_single_row', sql`${table.id} = 1`)],
)

export const accessTable: SQLiteTable = access

const StoredDmPolicySchema: z.ZodType<StoredDmPolicy> = z.enum(['pairing', 'allowlist', 'disabled'])

export function createAccessRepository(db: BetterSQLite3Database): AccessRepository {
  return {
    get: () => {
      const row = db.select().from(access).where(eq(access.id, ACCESS_ROW_ID)).get()
      if (row === undefined) {
        return undefined
      }
      return {
        dmPolicy: parseColumn(StoredDmPolicySchema, row.dmPolicy, 'access.dm_policy'),
        dmAllowFrom: parseJsonColumn(
          StringListSchema,
          row.dmAllowFromJson,
          'access.dm_allow_from_json',
        ),
      }
    },
    save: (record) => {
      const row = {
        id: ACCESS_ROW_ID,
        dmPolicy: record.dmPolicy,
        dmAllowFromJson: JSON.stringify(record.dmAllowFrom),
      }
      db.insert(access).values(row).onConflictDoUpdate({ target: access.id, set: row }).run()
    },
  }
}
