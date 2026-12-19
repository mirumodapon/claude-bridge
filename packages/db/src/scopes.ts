import { asc, eq } from 'drizzle-orm'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { integer, type SQLiteTable, sqliteTable, text } from 'drizzle-orm/sqlite-core'

import { z } from 'zod'

import { parseColumn, parseJsonColumn, StringListSchema } from './columns.js'
import type { ScopeRecord, ScopeRepository, StoredReplyStyle } from './types.js'

const StoredReplyStyleSchema: z.ZodType<StoredReplyStyle> = z.enum(['live', 'final', 'quiet'])

const scopes = sqliteTable('scopes', {
  scopeKey: text('scope_key').primaryKey(),
  enabled: integer('enabled', { mode: 'boolean' }).notNull(),
  requireMention: integer('require_mention', { mode: 'boolean' }).notNull(),
  allowFromJson: text('allow_from_json').notNull(),
  adminsJson: text('admins_json').notNull(),
  cwd: text('cwd'),
  allowedToolsJson: text('allowed_tools_json'),
  systemPrompt: text('system_prompt'),
  defaultModel: text('default_model'),
  loadProjectSettings: integer('load_project_settings', { mode: 'boolean' }),
  allowBots: integer('allow_bots', { mode: 'boolean' }).notNull().default(false),
  memory: integer('memory', { mode: 'boolean' }),
  showFooter: integer('show_footer', { mode: 'boolean' }),
  botMessageLimit: integer('bot_message_limit'),
  chatHistory: integer('chat_history', { mode: 'boolean' }),
  replyStyle: text('reply_style'),
  skipReply: integer('skip_reply', { mode: 'boolean' }),
})

export const scopesTable: SQLiteTable = scopes

type ScopeRow = typeof scopes.$inferSelect

export function createScopeRepository(db: BetterSQLite3Database): ScopeRepository {
  return {
    get: (scopeKey) => {
      const row = db.select().from(scopes).where(eq(scopes.scopeKey, scopeKey)).get()
      return row === undefined ? undefined : toRecord(row)
    },
    upsert: (record) => {
      const row = toRow(record)
      db.insert(scopes).values(row).onConflictDoUpdate({ target: scopes.scopeKey, set: row }).run()
    },
    list: () => db.select().from(scopes).orderBy(asc(scopes.scopeKey)).all().map(toRecord),
  }
}

function toRow(record: ScopeRecord): ScopeRow {
  return {
    scopeKey: record.scopeKey,
    enabled: record.enabled,
    requireMention: record.requireMention,
    allowBots: record.allowBots,
    memory: record.memory,
    showFooter: record.showFooter,
    replyStyle: record.replyStyle,
    botMessageLimit: record.botMessageLimit,
    chatHistory: record.chatHistory,
    skipReply: record.skipReply,
    allowFromJson: JSON.stringify(record.allowFrom),
    adminsJson: JSON.stringify(record.admins),
    cwd: record.cwd,
    allowedToolsJson: record.allowedTools === null ? null : JSON.stringify(record.allowedTools),
    systemPrompt: record.systemPrompt,
    defaultModel: record.defaultModel,
    loadProjectSettings: record.loadProjectSettings,
  }
}

function toRecord(row: ScopeRow): ScopeRecord {
  const location = (column: string): string => `scopes.${column} (scope ${row.scopeKey})`
  return {
    scopeKey: row.scopeKey,
    enabled: row.enabled,
    requireMention: row.requireMention,
    allowBots: row.allowBots,
    memory: row.memory,
    showFooter: row.showFooter,
    replyStyle:
      row.replyStyle === null
        ? null
        : parseColumn(StoredReplyStyleSchema, row.replyStyle, location('reply_style')),
    botMessageLimit: row.botMessageLimit,
    chatHistory: row.chatHistory,
    skipReply: row.skipReply,
    allowFrom: parseJsonColumn(StringListSchema, row.allowFromJson, location('allow_from_json')),
    admins: parseJsonColumn(StringListSchema, row.adminsJson, location('admins_json')),
    cwd: row.cwd,
    allowedTools:
      row.allowedToolsJson === null
        ? null
        : parseJsonColumn(StringListSchema, row.allowedToolsJson, location('allowed_tools_json')),
    systemPrompt: row.systemPrompt,
    defaultModel: row.defaultModel,
    loadProjectSettings: row.loadProjectSettings,
  }
}
