import { desc } from 'drizzle-orm'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { integer, type SQLiteTable, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { z } from 'zod'

import { parseJsonColumn } from './columns.js'
import type { AuditRepository } from './types.js'

const auditLog = sqliteTable('audit_log', {
  id: integer('id').primaryKey(),
  at: integer('at').notNull(),
  actorId: text('actor_id').notNull(),
  action: text('action').notNull(),
  detailJson: text('detail_json').notNull(),
})

export const auditLogTable: SQLiteTable = auditLog

export function createAuditRepository(db: BetterSQLite3Database): AuditRepository {
  return {
    insert: (entry) => {
      db.insert(auditLog)
        .values({
          at: entry.at,
          actorId: entry.actorId,
          action: entry.action,
          detailJson: JSON.stringify(entry.detail) ?? 'null',
        })
        .run()
    },
    list: (limit) =>
      db
        .select()
        .from(auditLog)
        .orderBy(desc(auditLog.id))
        .limit(limit)
        .all()
        .map((row) => ({
          at: row.at,
          actorId: row.actorId,
          action: row.action,
          detail: parseJsonColumn(
            z.unknown(),
            row.detailJson,
            `audit_log.detail_json (id ${row.id})`,
          ),
        })),
  }
}
