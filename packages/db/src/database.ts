import BetterSqlite3 from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'

import { createAccessRepository } from './access.js'
import { createAuditRepository } from './audit.js'
import { createBanRepository } from './bans.js'
import { createConversationRepository } from './conversations.js'
import { migrate } from './migrations.js'
import { createPairingRepository } from './pairing-codes.js'
import { createPauseRepository } from './pause.js'
import { createScopeRepository } from './scopes.js'
import { createTaskRepository } from './tasks.js'
import { createSessionRepository } from './sessions.js'
import { createTurnRepository } from './turns.js'
import type { Database } from './types.js'

const IN_MEMORY_PATH = ':memory:'

/** Opens (or creates) the database at `path` (':memory:' allowed) and applies pending migrations. */
export function openDatabase(path: string): Database {
  const sqlite = new BetterSqlite3(path)
  try {
    if (path !== IN_MEMORY_PATH) {
      sqlite.pragma('journal_mode = WAL')
    }
    sqlite.pragma('foreign_keys = ON')
    migrate(sqlite)
  } catch (error) {
    sqlite.close()
    throw error
  }

  const db = drizzle({ client: sqlite })
  return {
    sessions: createSessionRepository(db),
    conversations: createConversationRepository(db),
    scopes: createScopeRepository(db),
    access: createAccessRepository(db),
    bans: createBanRepository(db),
    pause: createPauseRepository(db),
    tasks: createTaskRepository(db),
    turns: createTurnRepository(db),
    audit: createAuditRepository(db),
    pairing: createPairingRepository(db),
    close: () => {
      sqlite.close()
    },
  }
}
