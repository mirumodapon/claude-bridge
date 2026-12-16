import BetterSqlite3 from 'better-sqlite3'
import { type BetterSQLite3Database, drizzle } from 'drizzle-orm/better-sqlite3'

import { migrate } from './migrations.js'

export interface TestConnection {
  readonly sqlite: BetterSqlite3.Database
  readonly db: BetterSQLite3Database
}

export function openTestConnection(): TestConnection {
  const sqlite = new BetterSqlite3(':memory:')
  migrate(sqlite)
  return { sqlite, db: drizzle({ client: sqlite }) }
}
