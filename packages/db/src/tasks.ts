import { and, asc, eq, isNotNull, lte } from 'drizzle-orm'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { index, integer, type SQLiteTable, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { z } from 'zod'

import { parseColumn, parseJsonColumn } from './columns.js'
import { StoredRefSchema } from './sessions.js'
import type { StoredTaskKind, TaskRecord, TaskRepository } from './types.js'

const tasks = sqliteTable(
  'tasks',
  {
    id: text('id').primaryKey(),
    scopeKey: text('scope_key').notNull(),
    refJson: text('ref_json').notNull(),
    kind: text('kind').notNull(),
    cron: text('cron'),
    prompt: text('prompt').notNull(),
    createdBy: text('created_by').notNull(),
    createdAt: integer('created_at').notNull(),
    nextRunAt: integer('next_run_at'),
    lastRunAt: integer('last_run_at'),
  },
  (table) => [
    index('tasks_scope_key_idx').on(table.scopeKey),
    index('tasks_next_run_at_idx').on(table.nextRunAt),
  ],
)

export const tasksTable: SQLiteTable = tasks

type TaskRow = typeof tasks.$inferSelect

const StoredTaskKindSchema: z.ZodType<StoredTaskKind> = z.enum(['schedule', 'reminder'])

export function createTaskRepository(db: BetterSQLite3Database): TaskRepository {
  return {
    get: (id) => {
      const row = db.select().from(tasks).where(eq(tasks.id, id)).get()
      return row === undefined ? undefined : toRecord(row)
    },
    listByScope: (scopeKey) =>
      db
        .select()
        .from(tasks)
        .where(eq(tasks.scopeKey, scopeKey))
        .orderBy(asc(tasks.createdAt), asc(tasks.id))
        .all()
        .map(toRecord),
    due: (time) =>
      db
        .select()
        .from(tasks)
        .where(and(isNotNull(tasks.nextRunAt), lte(tasks.nextRunAt, time)))
        .orderBy(asc(tasks.nextRunAt), asc(tasks.id))
        .all()
        .map(toRecord),
    upsert: (record) => {
      const row = toRow(record)
      db.insert(tasks).values(row).onConflictDoUpdate({ target: tasks.id, set: row }).run()
    },
    delete: (id) => db.delete(tasks).where(eq(tasks.id, id)).run().changes > 0,
  }
}

function toRow(record: TaskRecord): TaskRow {
  return {
    id: record.id,
    scopeKey: record.scopeKey,
    refJson: JSON.stringify(record.ref),
    kind: record.kind,
    cron: record.cron,
    prompt: record.prompt,
    createdBy: record.createdBy,
    createdAt: record.createdAt,
    nextRunAt: record.nextRunAt,
    lastRunAt: record.lastRunAt,
  }
}

function toRecord(row: TaskRow): TaskRecord {
  return {
    id: row.id,
    scopeKey: row.scopeKey,
    ref: parseJsonColumn(StoredRefSchema, row.refJson, 'tasks.ref_json'),
    kind: parseColumn(StoredTaskKindSchema, row.kind, 'tasks.kind'),
    cron: row.cron,
    prompt: row.prompt,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    nextRunAt: row.nextRunAt,
    lastRunAt: row.lastRunAt,
  }
}
