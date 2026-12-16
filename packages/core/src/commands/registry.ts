import type { Database } from '@repo/db'

import { type AccessContext, hasLevel, resolveLevel } from '../access/policy.js'
import { MESSAGES } from '../messages.js'
import type { ConversationRef } from '../platform.js'
import type { Clock } from '../shared/clock.js'
import { AppError } from '../shared/errors.js'
import type { Logger } from '../shared/logger.js'
import type { CommandContext, CommandInvocation, CommandSpec } from './spec.js'

export interface CommandRegistryDeps {
  readonly db: Database
  readonly clock: Clock
  readonly logger: Logger
  readonly accessContextFor: (ref: ConversationRef) => AccessContext
}

export class CommandRegistry {
  readonly #deps: CommandRegistryDeps
  readonly #specs = new Map<string, CommandSpec>()

  constructor(deps: CommandRegistryDeps) {
    this.#deps = deps
  }

  register(spec: CommandSpec): void {
    if (this.#specs.has(spec.name)) {
      throw new AppError('INVALID_STATE', `command registered twice: ${spec.name}`)
    }
    this.#specs.set(spec.name, spec)
  }

  specs(): readonly CommandSpec[] {
    return [...this.#specs.values()]
  }

  /** Always resolves; failures are logged and reported to the invoking user. */
  async handle(inv: CommandInvocation): Promise<void> {
    const log = this.#deps.logger.child({ command: inv.name, userId: inv.user.id })
    try {
      await this.#dispatch(inv, log)
    } catch (error) {
      log.error({ err: error }, 'command failed')
      const userMessage = error instanceof AppError ? error.userMessage : undefined
      await inv
        .reply(userMessage ?? MESSAGES.commandFailed, { ephemeral: true })
        .catch((replyError: unknown) => {
          log.warn({ err: replyError }, 'command failure reply failed')
        })
    }
  }

  async #dispatch(inv: CommandInvocation, log: Logger): Promise<void> {
    const spec = this.#specs.get(inv.name)
    if (!spec) {
      await inv.reply(MESSAGES.unknownCommand, { ephemeral: true })
      return
    }
    const level = resolveLevel(inv.user.id, inv.ref, this.#deps.accessContextFor(inv.ref))
    if (!level || !hasLevel(level, spec.level)) {
      log.info({ level, required: spec.level }, 'command forbidden')
      await inv.reply(MESSAGES.forbidden, { ephemeral: true })
      return
    }
    const parsed = spec.args.safeParse(inv.rawArgs)
    if (!parsed.success) {
      const detail = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      await inv.reply(`${MESSAGES.invalidArgs}${detail.join('；')}`, { ephemeral: true })
      return
    }
    log.info({ level }, 'command invoked')
    const reply: CommandContext['reply'] = (text, options) => inv.reply(text, options)
    await spec.handler({ ref: inv.ref, user: inv.user, level, reply }, parsed.data)
    if (spec.level !== 'user') {
      this.#deps.db.audit.insert({
        at: this.#deps.clock.now(),
        actorId: inv.user.id,
        action: `command:${spec.name}`,
        detail: { ref: inv.ref, args: parsed.data },
      })
    }
  }
}
