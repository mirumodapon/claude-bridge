import type { SQLiteTable } from 'drizzle-orm/sqlite-core'

import { accessTable } from './access.js'
import { auditLogTable } from './audit.js'
import { bansTable } from './bans.js'
import { conversationsTable } from './conversations.js'
import { pairingCodesTable } from './pairing-codes.js'
import { pauseTable } from './pause.js'
import { scopesTable } from './scopes.js'
import { sessionsTable } from './sessions.js'
import { tasksTable } from './tasks.js'
import { turnsTable } from './turns.js'

export const TABLES: readonly SQLiteTable[] = [
  sessionsTable,
  conversationsTable,
  scopesTable,
  accessTable,
  bansTable,
  pauseTable,
  pairingCodesTable,
  turnsTable,
  auditLogTable,
  tasksTable,
]
