import type { Database } from '@repo/db'

import { type AccessContext, hasLevel, resolveLevel } from '../access/policy.js'
import { MESSAGES } from '../messages.js'
import type { ConversationRef } from '../platform.js'
import type { Clock } from '../shared/clock.js'
import { AppError } from '../shared/errors.js'
import type { Logger } from '../shared/logger.js'
import { formatHelp } from './help.js'
import {
  type CommandContext,
  type CommandInvocation,
  type CommandRoot,
  type CommandSet,
  type CommandSpec,
  commandPath,
} from './spec.js'

export interface CommandRegistryDeps {
  readonly db: Database
  readonly clock: Clock
  readonly logger: Logger
  readonly accessContextFor: (ref: ConversationRef) => AccessContext
  readonly root: CommandRoot
}

const invocationPath = (inv: CommandInvocation): string =>
  inv.group === undefined ? inv.name : `${inv.group} ${inv.name}`.trim()

export class CommandRegistry {
  readonly #deps: CommandRegistryDeps
  readonly #specs = new Map<string, CommandSpec>()

  constructor(deps: CommandRegistryDeps) {
    this.#deps = deps
  }

  register(spec: CommandSpec): void {
    const path = commandPath(spec)
    if (this.#specs.has(path)) {
      throw new AppError('INVALID_STATE', `command registered twice: ${path}`)
    }
    this.#specs.set(path, spec)
  }

  specs(): readonly CommandSpec[] {
    return [...this.#specs.values()]
  }

  set(): CommandSet {
    return { root: this.#deps.root, commands: this.specs() }
  }

  /** Always resolves; failures are logged and reported to the invoking user. */
  async handle(inv: CommandInvocation): Promise<void> {
    const log = this.#deps.logger.child({ command: invocationPath(inv), userId: inv.user.id })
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
    const level = resolveLevel(inv.user.id, inv.ref, this.#deps.accessContextFor(inv.ref))
    const path = invocationPath(inv)
    const spec = this.#specs.get(path)
    if (!spec) {
      if (!level) {
        await inv.reply(MESSAGES.forbidden, { ephemeral: true })
        return
      }
      const isKnownGroup = this.specs().some((s) => s.group?.name === inv.group)
      const help = formatHelp(this.set(), level, isKnownGroup ? inv.group : undefined)
      const isBare = inv.name === '' && (inv.group === undefined || isKnownGroup)
      await inv.reply(isBare ? help : `${MESSAGES.unknownCommandNamed(path)}\n\n${help}`, {
        ephemeral: true,
      })
      return
    }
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
        action: `command:${commandPath(spec)}`,
        detail: { ref: inv.ref, args: parsed.data },
      })
    }
  }
}
