import type { Config } from '@repo/config'
import type { Database } from '@repo/db'

import type { ConversationRef, IncomingMessage } from '../../platform.js'
import type { Clock } from '../../shared/clock.js'
import type { SessionManager } from '../../session/manager.js'
import type { RealPath } from '../../workspace/paths.js'

export interface BuiltinCommandDeps {
  readonly config: Config
  readonly db: Database
  readonly clock: Clock
  readonly sessions: SessionManager
  /** Returns the queue position (0 = started right away). */
  readonly submit: (msg: IncomingMessage) => number
  /** Asks `userId` to confirm in the conversation; false on cancel or timeout. */
  readonly realpath: RealPath
  readonly confirm: (ref: ConversationRef, userId: string, text: string) => Promise<boolean>
}
