import type { Clock, Logger } from '@repo/core'

/** Looks up a user's display name; null when Slack has none to offer. */
export type UserNameLookup = (slackUserId: string) => Promise<string | null>

export interface UserDirectoryDeps {
  readonly clock: Clock
  readonly logger: Logger
  readonly lookup: UserNameLookup
}

interface Entry {
  readonly name: Promise<string>
  readonly expiresAt: number
}

export const USER_NAME_TTL_MS = 3_600_000
const CAPACITY = 1000

/**
 * Message events carry only user ids, so names come from `users.info`, cached for an hour and
 * bounded in size. A failed lookup falls back to the id and is not cached.
 */
export class UserDirectory {
  readonly #deps: UserDirectoryDeps
  readonly #entries = new Map<string, Entry>()

  constructor(deps: UserDirectoryDeps) {
    this.#deps = deps
  }

  name(slackUserId: string): Promise<string> {
    const now = this.#deps.clock.now()
    const cached = this.#entries.get(slackUserId)
    if (cached && cached.expiresAt > now) return cached.name
    const name = this.#fetch(slackUserId)
    this.#entries.delete(slackUserId)
    this.#entries.set(slackUserId, { name, expiresAt: now + USER_NAME_TTL_MS })
    for (const oldest of this.#entries.keys()) {
      if (this.#entries.size <= CAPACITY) break
      this.#entries.delete(oldest)
    }
    return name
  }

  async #fetch(slackUserId: string): Promise<string> {
    try {
      const name = await this.#deps.lookup(slackUserId)
      return name === null || name.trim() === '' ? slackUserId : name
    } catch (error) {
      this.#entries.delete(slackUserId)
      this.#deps.logger.debug({ err: error, slackUserId }, 'user name lookup failed; using the id')
      return slackUserId
    }
  }
}
