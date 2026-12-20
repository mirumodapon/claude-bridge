import { randomBytes } from 'node:crypto'
import { realpath, stat } from 'node:fs/promises'
import { join } from 'node:path'

import { comparableLimit, type Config, type LoadConfigResult, UNLIMITED } from '@repo/config'
import type { Database } from '@repo/db'

import { issuePairingCode, randomPairingCode } from './access/pairing.js'
import { type AccessContext, checkMessage, isDirectMessage, resolveLevel } from './access/policy.js'
import type { AgentFactory } from './agent/factory.js'
import { parsePassthrough } from './agent/passthrough.js'
import { markForResume } from './agent/resume-listing.js'
import { lastCliEntryId } from './agent/transcript-mark.js'
import { ModelCatalog } from './agent/models.js'
import { PauseControl } from './pause.js'
import { createLiveConfig } from './live-config.js'
import { findTranscripts, type TranscriptInfo } from './agent/transcripts.js'
import { createFileAttachmentStore } from './attachments/file-store.js'
import { type AttachmentStore, prepareContent } from './attachments/prepare.js'
import { builtinCommands } from './commands/builtin/index.js'
import { CommandRegistry } from './commands/registry.js'
import type { ReloadResult, SubmitResult } from './commands/builtin/deps.js'
import type { CommandSet } from './commands/spec.js'
import { MESSAGES } from './messages.js'
import { type Firing, Scheduler } from './scheduler/scheduler.js'
import { formatTime } from './scheduler/time.js'
import {
  type ConversationRef,
  type IncomingMessage,
  type Platform,
  type ConnectionStatus,
  type PlatformAdapter,
  type TurnAction,
  scopeKey,
  sessionKey,
} from './platform.js'
import { SessionManager } from './session/manager.js'
import type { Clock } from './shared/clock.js'
import { assertNever } from './shared/assert.js'
import { AppError } from './shared/errors.js'
import type { IdGenerator } from './shared/ids.js'
import type { Logger } from './shared/logger.js'
import { withTimeout } from './shared/timeout.js'
import type { RealPath } from './workspace/paths.js'
import { assertSendable, type SendableFs } from './workspace/sendable.js'

const CONFIRM_TIMEOUT_MS = 60_000
const SHUTDOWN_POLL_MS = 500

/** A task that fires later than this after it was due says so in its notice. */
const LATE_TASK_MS = 2 * 60_000

const randomTaskId = (): string => randomBytes(3).toString('hex')

export interface CoreDeps {
  readonly config: Config
  readonly db: Database
  readonly agent: AgentFactory
  readonly adapters: readonly PlatformAdapter[]
  readonly clock: Clock
  readonly ids: IdGenerator
  readonly logger: Logger
  readonly realpath?: RealPath
  readonly fs?: SendableFs
  readonly attachments?: AttachmentStore
  readonly pairingCode?: () => string
  /** Looks up Claude Code transcripts by id prefix; defaults to scanning `config.claudeDir`. */
  readonly findTranscripts?: (prefix: string) => Promise<readonly TranscriptInfo[]>
  /** Defaults to patching the transcript on disk (see agent/resume-listing.ts). */
  readonly markForResume?: (transcriptPath: string) => Promise<boolean>
  /** Ids for new scheduled tasks; defaults to 6 random hex digits. */
  readonly taskId?: () => string
  /** Defaults to reading the transcript's tail (see agent/transcript-mark.ts). */
  readonly readTranscriptMark?: (transcriptPath: string) => string | null
  /** Reads and checks `config.yaml` again for /reload; without it the command says it can't. */
  readonly reloadConfig?: () => LoadConfigResult
}

const nodeSendableFs: SendableFs = { realpath, stat }

export interface HealthReport {
  readonly ok: boolean
  readonly adapters: readonly { readonly platform: Platform; readonly status: ConnectionStatus }[]
  readonly warmSessions: number
  readonly runningTurns: number
  readonly waitingSessions: number
  /** An owner paused the bot (/coffee pause); it still counts as healthy. */
  readonly paused: boolean
}

export interface StopOptions {
  /** How long running turns may keep going before they are interrupted (spec N-4.3). */
  readonly graceMs?: number
}

export interface Core {
  start(): Promise<void>
  stop(options?: StopOptions): Promise<void>
  health(): HealthReport
  readonly sessions: SessionManager
  readonly commands: CommandSet
}

export function createCore(deps: CoreDeps): Core {
  const { db, clock, logger } = deps
  /** Every part of the bot reads this one object, so /reload reaches them all. */
  const live = createLiveConfig(deps.config)
  const { config } = live
  const inboxDir = join(config.dataDir, 'inbox')
  const attachments = deps.attachments ?? createFileAttachmentStore(inboxDir, clock)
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
    markForResume: deps.markForResume ?? markForResume,
    readTranscriptMark: deps.readTranscriptMark ?? lastCliEntryId,
    checkSendable: (path) =>
      assertSendable(
        path,
        {
          dataDir: config.dataDir,
          inboxDir,
          configPath: config.configPath,
          maxBytes: comparableLimit(config.limits.attachmentMaxBytes),
        },
        deps.fs ?? nodeSendableFs,
      ),
  })

  const pause = new PauseControl(db)

  const submitNow = async (msg: IncomingMessage): Promise<SubmitResult> => {
    if (pause.isPaused) return { kind: 'paused' }
    const passthrough = parsePassthrough(msg.text, config.passthrough)
    if (passthrough.kind === 'blocked') return passthrough
    const session = sessions.get(msg.ref)
    const content =
      passthrough.kind === 'command'
        ? passthrough.text
        : await prepareContent(msg, {
            sessionKey: session.key,
            store: attachments,
            maxBytes: comparableLimit(config.limits.attachmentMaxBytes),
            logger,
          })
    return { kind: 'queued', position: session.enqueue(msg, content) }
  }

  // Attachments download asynchronously; chain per session so messages keep their order.
  const chains = new Map<string, Promise<unknown>>()
  const submit = (msg: IncomingMessage): Promise<SubmitResult> => {
    const key = sessionKey(msg.ref)
    const result = (chains.get(key) ?? Promise.resolve()).then(() => submitNow(msg))
    const settled = result
      .catch(() => undefined)
      .finally(() => {
        if (chains.get(key) === settled) chains.delete(key)
      })
    chains.set(key, settled)
    return result
  }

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

  const registry = new CommandRegistry({
    db,
    clock,
    logger,
    accessContextFor,
    root: { name: config.commands.name, description: MESSAGES.rootDescription },
  })
  /** Banned people are ignored everywhere, without a reply (owners can't be banned). */
  const isBanned = (userId: string): boolean =>
    !config.owners.includes(userId) && db.bans.has(userId)

  /** Runs a scheduled task or reminder as its creator's message in its chat. */
  const fireTask = async ({ task, dueAt }: Firing): Promise<void> => {
    const { ref } = task
    if (pause.isPaused) {
      logger.info({ taskId: task.id, ref }, 'task skipped: bot paused')
      return
    }
    const access = accessContextFor(ref)
    const isChatOpen = isDirectMessage(ref) || access.scope?.enabled === true
    if (isBanned(task.createdBy) || !isChatOpen || !resolveLevel(task.createdBy, ref, access)) {
      logger.info({ taskId: task.id, ref }, 'task skipped: chat closed or creator not allowed')
      return
    }
    const { timezone } = config.scheduler
    const now = clock.now()
    const lateSince = now - dueAt > LATE_TASK_MS ? formatTime(dueAt, timezone) : null
    await adapterFor(ref)
      .notify(ref, MESSAGES.taskFired(task.kind, task.id, task.prompt, lateSince))
      .catch((error: unknown) => {
        logger.warn({ err: error, taskId: task.id }, 'task notice failed')
      })
    await submit({
      ref,
      messageId: '',
      author: { id: task.createdBy, name: task.createdBy },
      text: MESSAGES.taskPrompt(
        task.kind,
        task.id,
        formatTime(now, timezone),
        timezone,
        task.prompt,
      ),
      attachments: [],
      addressedToBot: true,
      receivedAt: new Date(now),
    })
  }
  const scheduler = new Scheduler({
    db,
    clock,
    logger,
    timezone: config.scheduler.timezone,
    fire: fireTask,
  })

  const models = new ModelCatalog({
    list: deps.agent.listModels?.bind(deps.agent),
    cwd: config.chatSandboxDir,
    clock,
    logger,
  })

  for (const spec of builtinCommands({
    config,
    db,
    clock,
    sessions,
    pause,
    models,
    submit,
    confirm,
    realpath: deps.realpath ?? realpath,
    findTranscripts:
      deps.findTranscripts ?? ((prefix) => findTranscripts(config.claudeDir, prefix)),
    notify: (ref, text) => adapterFor(ref).notify(ref, text),
    commandSet: () => registry.set(),
    reloadConfig: (): ReloadResult => {
      if (deps.reloadConfig === undefined) return { kind: 'unavailable' }
      const loaded = deps.reloadConfig()
      if (!loaded.ok) {
        logger.warn({ issues: loaded.issues }, 'config reload rejected')
        return { kind: 'invalid', issues: loaded.issues }
      }
      const outcome = live.reload(loaded.config)
      logger.info(outcome, 'config reloaded')
      return { kind: 'reloaded', ...outcome }
    },
    tasks: {
      newId: deps.taskId ?? randomTaskId,
      runNow: (task) => fireTask({ task, dueAt: clock.now() }),
    },
  })) {
    registry.register(spec)
  }

  const offerPairing = (msg: IncomingMessage): void => {
    if (accessContextFor(msg.ref).dm.policy !== 'pairing') return
    try {
      const code = issuePairingCode(msg, {
        db,
        now: clock.now(),
        newCode: deps.pairingCode ?? randomPairingCode,
      })
      if (!code) return
      logger.info({ userId: msg.author.id }, 'pairing code issued')
      adapterFor(msg.ref)
        .notify(msg.ref, MESSAGES.pairingCode(code))
        .catch((error: unknown) => {
          logger.warn({ err: error, userId: msg.author.id }, 'pairing code reply failed')
        })
    } catch (error) {
      logger.error({ err: error, userId: msg.author.id }, 'pairing failed')
    }
  }

  const botStreaks = new Map<string, number>()
  /** Quoted messages from people the bot ignores are not shown to Claude either. */
  const withoutBannedQuote = (msg: IncomingMessage): IncomingMessage => {
    if (msg.replyTo === undefined || !isBanned(msg.replyTo.author.id)) return msg
    const { replyTo: _hidden, ...rest } = msg
    return rest
  }

  const onMessage = (received: IncomingMessage): void => {
    if (!isAccepting) return
    const msg = withoutBannedQuote(received)
    if (isBanned(msg.author.id)) {
      logger.debug({ ref: msg.ref, userId: msg.author.id }, 'message ignored: banned')
      return
    }
    const decision = checkMessage(msg, accessContextFor(msg.ref))
    if (!decision.allowed) {
      logger.debug(
        { ref: msg.ref, userId: msg.author.id, reason: decision.reason },
        'message ignored',
      )
      if (decision.reason === 'user_not_allowed' && isDirectMessage(msg.ref)) offerPairing(msg)
      return
    }
    if (pause.isPaused) {
      logger.debug({ ref: msg.ref, userId: msg.author.id }, 'message ignored: bot paused')
      if (msg.fromBot !== true && pause.shouldNotify(sessionKey(msg.ref))) {
        void adapterFor(msg.ref)
          .notify(msg.ref, MESSAGES.pausedNotice)
          .catch((error: unknown) => {
            logger.warn({ err: error, ref: msg.ref }, 'pause notice failed')
          })
      }
      return
    }
    const key = sessionKey(msg.ref)
    if (msg.fromBot === true) {
      const streak = (botStreaks.get(key) ?? 0) + 1
      const limit =
        db.scopes.get(scopeKey(msg.ref))?.botMessageLimit ?? config.defaults.botMessagesInARow
      if (limit !== UNLIMITED && streak > limit) {
        logger.info(
          { ref: msg.ref, userId: msg.author.id },
          'bot message ignored: too many in a row',
        )
        return
      }
      botStreaks.set(key, streak)
    } else {
      botStreaks.delete(key)
    }
    void (async () => {
      try {
        const result = await submit(msg)
        if (result.kind === 'blocked') {
          await adapterFor(msg.ref).notify(msg.ref, MESSAGES.passthroughBlocked(result.name))
        }
      } catch (error) {
        logger.error({ err: error, ref: msg.ref }, 'failed to submit message')
      }
    })()
  }

  const actionReply = (action: TurnAction): string => {
    const level = resolveLevel(action.user.id, action.ref, accessContextFor(action.ref))
    if (!level) return MESSAGES.forbidden
    const session = sessions.get(action.ref)
    switch (action.kind) {
      case 'stop': {
        if (session.currentTurnId !== action.turnId) return MESSAGES.actionUnavailable
        void session.interrupt({ clearQueue: false })
        return MESSAGES.stopped
      }
      case 'retry': {
        if (pause.isPaused) return MESSAGES.pausedNotice
        const position = session.retry(action.turnId)
        if (position === null) return MESSAGES.actionUnavailable
        return position > 0 ? MESSAGES.chatQueued(position) : MESSAGES.retrying
      }
      default:
        return assertNever(action.kind)
    }
  }

  const handleAction = async (action: TurnAction): Promise<void> => {
    const log = logger.child({ action: action.kind, turnId: action.turnId, userId: action.user.id })
    let text: string
    try {
      text = actionReply(action)
      log.info({}, 'turn action handled')
    } catch (error) {
      log.error({ err: error }, 'turn action failed')
      text = MESSAGES.commandFailed
    }
    await action.reply(text).catch((error: unknown) => {
      log.warn({ err: error }, 'turn action reply failed')
    })
  }

  let sweeper: Disposable | null = null
  let schedulerTimer: Disposable | null = null
  let isAccepting = true

  const waitForRunningTurns = async (graceMs: number): Promise<void> => {
    const deadline = clock.now() + graceMs
    while (sessions.runningTurns > 0 && clock.now() < deadline) {
      await new Promise<void>((resolve) => {
        clock.setTimeout(resolve, SHUTDOWN_POLL_MS)
      })
    }
  }

  return {
    sessions,
    commands: registry.set(),
    async start() {
      sweeper = sessions.startSweeper()
      if (config.scheduler.enabled) schedulerTimer = scheduler.start()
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
          onCommand: (inv) => {
            if (isBanned(inv.user.id)) {
              logger.debug({ ref: inv.ref, userId: inv.user.id }, 'command ignored: banned')
              return
            }
            if (isAccepting) {
              void registry.handle(inv)
              return
            }
            void inv.reply(MESSAGES.shuttingDown, { ephemeral: true }).catch(() => undefined)
          },
          onAction: (action) => {
            if (isBanned(action.user.id)) {
              logger.debug({ userId: action.user.id }, 'button ignored: banned')
              return
            }
            void handleAction(action)
          },
        })
        await adapter.registerCommands(registry.set())
        logger.info({ platform: adapter.platform }, 'adapter started')
      }
    },
    health() {
      const statuses = [...adapters.values()].map((adapter) => ({
        platform: adapter.platform,
        status: adapter.connectionStatus(),
      }))
      return {
        ok: isAccepting && statuses.every((s) => s.status === 'connected'),
        adapters: statuses,
        warmSessions: sessions.loaded().filter((s) => s.state !== 'cold').length,
        runningTurns: sessions.runningTurns,
        waitingSessions: sessions.waitingSessions,
        paused: pause.isPaused,
      }
    },
    async stop(options = {}) {
      isAccepting = false
      sweeper?.[Symbol.dispose]()
      sweeper = null
      schedulerTimer?.[Symbol.dispose]()
      schedulerTimer = null
      const graceMs = options.graceMs ?? 0
      if (graceMs > 0 && sessions.runningTurns > 0) {
        logger.info({ runningTurns: sessions.runningTurns, graceMs }, 'waiting for running turns')
        await waitForRunningTurns(graceMs)
      }
      sessions.disposeAll()
      for (const adapter of adapters.values()) {
        await adapter.stop().catch((error: unknown) => {
          logger.warn({ err: error, platform: adapter.platform }, 'adapter stop failed')
        })
      }
    },
  }
}
