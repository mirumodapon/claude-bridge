import type { Config } from '@repo/config'
import type { Database } from '@repo/db'

import { type AccessContext, checkMessage } from './access/policy.js'
import type { AgentFactory } from './agent/factory.js'
import { formatMessageText } from './agent/prompt.js'
import { builtinCommands } from './commands/builtin/index.js'
import { CommandRegistry } from './commands/registry.js'
import type { CommandSpec } from './commands/spec.js'
import { realpath } from 'node:fs/promises'
import type { RealPath } from './workspace/paths.js'
import { MESSAGES } from './messages.js'
import {
  type ConversationRef,
  type IncomingMessage,
  type Platform,
  type PlatformAdapter,
  scopeKey,
} from './platform.js'
import { SessionManager } from './session/manager.js'
import type { Clock } from './shared/clock.js'
import { AppError } from './shared/errors.js'
import type { IdGenerator } from './shared/ids.js'
import type { Logger } from './shared/logger.js'
import { withTimeout } from './shared/timeout.js'

const CONFIRM_TIMEOUT_MS = 60_000

export interface CoreDeps {
  readonly config: Config
  readonly db: Database
  readonly agent: AgentFactory
  readonly adapters: readonly PlatformAdapter[]
  readonly clock: Clock
  readonly ids: IdGenerator
  readonly logger: Logger
  readonly realpath?: RealPath
}

export interface Core {
  start(): Promise<void>
  stop(): Promise<void>
  readonly sessions: SessionManager
  readonly commands: readonly CommandSpec[]
}

export function createCore(deps: CoreDeps): Core {
  const { config, db, clock, logger } = deps
  const adapters = new Map<Platform, PlatformAdapter>(deps.adapters.map((a) => [a.platform, a]))

  const adapterFor = (ref: ConversationRef): PlatformAdapter => {
    const adapter = adapters.get(ref.platform)
    if (!adapter) throw new AppError('INVALID_STATE', `no adapter for platform ${ref.platform}`)
    return adapter
  }

  const accessContextFor = (ref: ConversationRef): AccessContext => {
    const access = db.access.get()
    return {
      owners: config.owners,
      dm: {
        policy: access?.dmPolicy ?? config.access.dm.policy,
        allowFrom: access?.dmAllowFrom ?? config.access.dm.allowFrom,
      },
      scope: db.scopes.get(scopeKey(ref)),
    }
  }

  const sessions = new SessionManager({
    config,
    db,
    agent: deps.agent,
    clock,
    ids: deps.ids,
    logger,
    platformFor: adapterFor,
  })

  const submit = (msg: IncomingMessage): number =>
    sessions.get(msg.ref).enqueue(msg, formatMessageText(msg))

  const confirm = async (ref: ConversationRef, userId: string, text: string): Promise<boolean> => {
    try {
      const answer = await withTimeout(
        (signal) =>
          adapterFor(ref).ask(
            ref,
            {
              title: text,
              body: '',
              choices: [
                { id: 'yes', label: MESSAGES.confirmYes, style: 'danger' },
                { id: 'no', label: MESSAGES.confirmNo, style: 'neutral' },
              ],
              allowedUserIds: [userId],
            },
            signal,
          ),
        CONFIRM_TIMEOUT_MS,
        { clock },
      )
      return answer.choiceId === 'yes'
    } catch (error) {
      logger.info({ err: error, userId }, 'confirmation not given')
      return false
    }
  }

  const registry = new CommandRegistry({ db, clock, logger, accessContextFor })
  for (const spec of builtinCommands({
    config,
    db,
    clock,
    sessions,
    submit,
    confirm,
    realpath: deps.realpath ?? realpath,
  })) {
    registry.register(spec)
  }

  const onMessage = (msg: IncomingMessage): void => {
    const decision = checkMessage(msg, accessContextFor(msg.ref))
    if (!decision.allowed) {
      logger.debug(
        { ref: msg.ref, userId: msg.author.id, reason: decision.reason },
        'message ignored',
      )
      return
    }
    try {
      submit(msg)
    } catch (error) {
      logger.error({ err: error, ref: msg.ref }, 'failed to submit message')
    }
  }

  return {
    sessions,
    commands: registry.specs(),
    async start() {
      for (const record of sessions.recoverAfterRestart()) {
        await adapters
          .get(record.ref.platform)
          ?.notify(record.ref, MESSAGES.restarted)
          .catch((error: unknown) => {
            logger.warn({ err: error, sessionKey: record.key }, 'restart notice failed')
          })
      }
      for (const adapter of adapters.values()) {
        await adapter.start({
          onMessage,
          onCommand: (inv) => void registry.handle(inv),
        })
        await adapter.registerCommands(registry.specs())
        logger.info({ platform: adapter.platform }, 'adapter started')
      }
    },
    async stop() {
      sessions.disposeAll()
      for (const adapter of adapters.values()) {
        await adapter.stop().catch((error: unknown) => {
          logger.warn({ err: error, platform: adapter.platform }, 'adapter stop failed')
        })
      }
    },
  }
}
