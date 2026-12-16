import type { SQLiteTable } from 'drizzle-orm/sqlite-core'

import { accessTable } from './access.js'
import { auditLogTable } from './audit.js'
import { pairingCodesTable } from './pairing-codes.js'
import { scopesTable } from './scopes.js'
import { sessionsTable } from './sessions.js'
import { turnsTable } from './turns.js'

export const TABLES: readonly SQLiteTable[] = [
  sessionsTable,
  scopesTable,
  accessTable,
  pairingCodesTable,
  turnsTable,
  auditLogTable,
]
