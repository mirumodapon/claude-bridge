import type { Database, PauseRecord } from '@repo/db'

/**
 * Whether an owner has paused the bot everywhere (/coffee pause). Stored in the database,
 * so a pause outlasts a restart. Turns already running or queued are left to finish.
 */
export class PauseControl {
  readonly #db: Database
  /** Chats told about the pause since it began, so each is told once. */
  readonly #notified = new Set<string>()

  constructor(db: Database) {
    this.#db = db
  }

  get current(): PauseRecord | undefined {
    return this.#db.pause.get()
  }

  get isPaused(): boolean {
    return this.current !== undefined
  }

  /** False when the bot was already paused. */
  pause(record: PauseRecord): boolean {
    if (this.isPaused) return false
    this.#notified.clear()
    this.#db.pause.set(record)
    return true
  }

  /** False when the bot was not paused. */
  resume(): boolean {
    this.#notified.clear()
    return this.#db.pause.clear()
  }

  /** True the first time it is asked for a chat during a pause. */
  shouldNotify(chatKey: string): boolean {
    if (this.#notified.has(chatKey)) return false
    this.#notified.add(chatKey)
    return true
  }
}
