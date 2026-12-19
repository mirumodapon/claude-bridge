import type { ModelCatalog } from '../../agent/models.js'
import type { PauseControl } from '../../pause.js'
import type { TranscriptInfo } from '../../agent/transcripts.js'
import type { Config } from '@repo/config'
import type { Database, TaskRecord } from '@repo/db'

import type { ConversationRef, IncomingMessage } from '../../platform.js'
import type { CommandSet } from '../spec.js'
import type { Clock } from '../../shared/clock.js'
import type { SessionManager } from '../../session/manager.js'
import type { RealPath } from '../../workspace/paths.js'

export type SubmitResult =
  | { readonly kind: 'queued'; readonly position: number }
  | { readonly kind: 'blocked'; readonly name: string }
  /** An owner paused the bot (/coffee pause); nothing was queued. */
  | { readonly kind: 'paused' }

export type ReloadResult =
  /** The file was read; `applied` took effect, `pending` waits for a restart. */
  | {
      readonly kind: 'reloaded'
      readonly applied: readonly string[]
      readonly pending: readonly string[]
    }
  /** The file has errors; nothing changed. */
  | { readonly kind: 'invalid'; readonly issues: readonly string[] }
  /** This build can't read the file again (tests, embedders). */
  | { readonly kind: 'unavailable' }

export interface BuiltinCommandDeps {
  readonly config: Config
  readonly db: Database
  readonly clock: Clock
  readonly sessions: SessionManager
  /** Whether the bot is paused everywhere. */
  readonly pause: PauseControl
  /** Checks names given to /model. */
  readonly models: ModelCatalog
  readonly submit: (msg: IncomingMessage) => Promise<SubmitResult>
  /** Asks `userId` to confirm in the conversation; false on cancel or timeout. */
  readonly realpath: RealPath
  readonly findTranscripts: (prefix: string) => Promise<readonly TranscriptInfo[]>
  readonly notify: (ref: ConversationRef, text: string) => Promise<void>
  readonly confirm: (ref: ConversationRef, userId: string, text: string) => Promise<boolean>
  /** Every registered command, for /help. */
  readonly commandSet: () => CommandSet
  /** Reads config.yaml again and applies what can change without a restart. */
  readonly reloadConfig: () => ReloadResult
  /** Scheduled tasks and reminders (the commands appear only when scheduler.enabled). */
  readonly tasks: {
    readonly newId: () => string
    /** Runs a task now without moving its schedule. */
    readonly runNow: (task: TaskRecord) => Promise<void>
  }
}
