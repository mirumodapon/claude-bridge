import {
  AppError,
  type AdapterHandlers,
  type AskAnswer,
  type AskPrompt,
  type ChatMessage,
  type Clock,
  type CommandInvocation,
  type CommandSet,
  type CommandSpec,
  commandPath,
  splitCommandPath,
  type ConnectionStatus,
  type ConversationRef,
  type HistoryQuery,
  type IdGenerator,
  type Logger,
  type OutgoingFile,
  type PlatformAdapter,
  type PlatformCapabilities,
  type RendererOptions,
  type ResponseRenderer,
  withTimeout,
} from '@repo/core'
import { App, SocketModeReceiver, webApi } from '@slack/bolt'
import { z } from 'zod'
import { ACTION_ID_PATTERN } from './action-id.js'
import { AskRegistry } from './ask.js'
import { BoltLoggerAdapter } from './bolt-logger.js'
import { chunkMarkdown } from './chunk.js'
import { parseCommandText } from './command-args.js'
import { type CommandShape, describeCommandArgs } from './command-schema.js'
import { createCommandReplier } from './command-reply.js'
import { toConversationRef, toCoreUserId, toSlackTarget } from './conversation.js'
import { toIncomingMessage } from './gate.js'
import { readSlackHistory } from './history.js'
import { usageHint } from './manifest.js'
import { MESSAGES } from './messages.js'
import { toSlackMrkdwn } from './mrkdwn.js'
import { RecentIds } from './recent-ids.js'
import { SAFETY_MARGIN_CHARS, createLiveRenderer } from './renderer.js'
import { type ButtonClick, toButtonClick, toGateMessage, toSlashCommand } from './slack-events.js'
import {
  type SlackChannel,
  createSlackChannel,
  postEphemeral,
  updateMessage,
  uploadFile,
} from './slack-io.js'
import { handleTurnPress } from './turn-action.js'
import { UserDirectory } from './user-directory.js'

export interface SlackAdapterOptions {
  /** Bot token (`xoxb-…`). */
  readonly botToken: string
  /** App-level token with `connections:write` (`xapp-…`), for Socket Mode. */
  readonly appToken: string
  readonly logger: Logger
  readonly clock: Clock
  readonly ids: IdGenerator
  readonly doneMentionThresholdMs: number
  /** Let links in the bot's messages unfurl into previews (`defaults.linkPreviews`). Default true. */
  readonly linkPreviews?: boolean
}

export const SLACK_CAPABILITIES: PlatformCapabilities = {
  threads: true,
  buttons: true,
  editMessages: true,
  maxMessageLength: 3600,
  minEditIntervalMs: 1500,
  typingIndicator: false,
}

const START_TIMEOUT_MS = 30_000
const REQUEST_TIMEOUT_MS = 30_000
const REQUEST_RETRIES = 2
const RECENT_BOT_MESSAGES = 500
const RECENT_DELIVERED = 500
const CHUNK_LENGTH = SLACK_CAPABILITIES.maxMessageLength - SAFETY_MARGIN_CHARS

const IdentitySchema = z.object({
  user_id: z.string().min(1),
  team_id: z.string().min(1),
  bot_id: z.string().min(1).optional(),
})

const UserInfoSchema = z.object({
  user: z
    .object({
      name: z.string().optional(),
      real_name: z.string().optional(),
      profile: z
        .object({ display_name: z.string().optional(), real_name: z.string().optional() })
        .optional(),
    })
    .optional(),
})

interface Identity {
  readonly botUserId: string
  readonly botId?: string
  readonly teamId: string
}

interface RegisteredCommand {
  readonly spec: CommandSpec
  readonly shape: CommandShape
}

type SocketState = 'connecting' | 'connected' | 'reconnecting' | 'disconnecting' | 'disconnected'

const SOCKET_STATES: readonly SocketState[] = [
  'connecting',
  'connected',
  'reconnecting',
  'disconnecting',
  'disconnected',
]

const SOCKET_STATUS: Readonly<Record<SocketState, ConnectionStatus>> = {
  connecting: 'connecting',
  connected: 'connected',
  reconnecting: 'connecting',
  disconnecting: 'disconnected',
  disconnected: 'disconnected',
}

export function createSlackAdapter(options: SlackAdapterOptions): PlatformAdapter {
  return new SlackAdapter(options)
}

class SlackAdapter implements PlatformAdapter {
  readonly platform = 'slack'
  readonly capabilities: PlatformCapabilities = SLACK_CAPABILITIES
  readonly #options: SlackAdapterOptions
  readonly #logger: Logger
  readonly #boltLogger: BoltLoggerAdapter
  readonly #web: webApi.WebClient
  readonly #asks: AskRegistry
  readonly #users: UserDirectory
  readonly #botMessages = new RecentIds(RECENT_BOT_MESSAGES)
  readonly #delivered = new RecentIds(RECENT_DELIVERED)
  readonly #commands = new Map<string, RegisteredCommand>()
  #root = ''
  #specs: readonly CommandSpec[] = []
  #handlers: AdapterHandlers | null = null
  #app: App | null = null
  #identity: Identity | null = null
  #socketState: SocketState = 'disconnected'
  #isStopped = false

  constructor(options: SlackAdapterOptions) {
    this.#options = options
    this.#logger = options.logger.child({ adapter: 'slack' })
    this.#boltLogger = new BoltLoggerAdapter(this.#logger.child({ component: 'bolt' }))
    this.#web = new webApi.WebClient(options.botToken, {
      logger: this.#boltLogger,
      timeout: REQUEST_TIMEOUT_MS,
      retryConfig: { retries: REQUEST_RETRIES },
    })
    this.#asks = new AskRegistry({
      clock: options.clock,
      logger: this.#logger,
      ids: options.ids,
      maxMessageLength: CHUNK_LENGTH,
    })
    this.#users = new UserDirectory({
      clock: options.clock,
      logger: this.#logger,
      lookup: (userId) => this.#lookupUserName(userId),
    })
  }

  async start(handlers: AdapterHandlers): Promise<void> {
    if (this.#handlers) throw new AppError('INVALID_STATE', 'slack adapter already started')
    this.#handlers = handlers
    this.#socketState = 'connecting'
    try {
      await withTimeout(
        async (signal) => {
          const identity = await this.#authTest()
          signal.throwIfAborted()
          this.#identity = identity
          const app = this.#createApp(identity)
          this.#app = app
          await app.start()
        },
        START_TIMEOUT_MS,
        { clock: this.#options.clock },
      )
    } catch (error) {
      await this.stop()
      throw new AppError('PLATFORM_API', 'failed to connect to Slack', { cause: error })
    }
    this.#logger.info(
      { botUserId: this.#identity?.botUserId, teamId: this.#identity?.teamId },
      'slack adapter ready',
    )
  }

  connectionStatus(): ConnectionStatus {
    if (this.#isStopped || !this.#handlers) return 'disconnected'
    return SOCKET_STATUS[this.#socketState]
  }

  async stop(): Promise<void> {
    this.#isStopped = true
    const app = this.#app
    if (!app) return
    try {
      await app.stop()
    } catch (error) {
      this.#logger.warn({ err: error }, 'slack app stop failed')
    }
  }

  createRenderer(ref: ConversationRef, opts: RendererOptions): ResponseRenderer {
    return createLiveRenderer({
      sink: this.#channel(ref).messages,
      clock: this.#options.clock,
      logger: this.#logger.child({ channelId: ref.channelId, threadTs: ref.threadId }),
      options: opts,
      maxMessageLength: SLACK_CAPABILITIES.maxMessageLength,
      minEditIntervalMs: SLACK_CAPABILITIES.minEditIntervalMs,
      doneMentionThresholdMs: this.#options.doneMentionThresholdMs,
    })
  }

  ask(ref: ConversationRef, prompt: AskPrompt, signal: AbortSignal): Promise<AskAnswer> {
    return this.#asks.ask(this.#channel(ref).asks, prompt, signal)
  }

  async sendFile(ref: ConversationRef, file: OutgoingFile, caption?: string): Promise<void> {
    try {
      await uploadFile(
        this.#web,
        toSlackTarget(ref),
        file,
        caption === undefined || caption === '' ? null : toSlackMrkdwn(caption),
      )
    } catch (error) {
      throw new AppError('PLATFORM_API', 'failed to upload file', { cause: error })
    }
  }

  async readHistory(ref: ConversationRef, query: HistoryQuery): Promise<readonly ChatMessage[]> {
    const identity = this.#identity
    if (!identity) throw new AppError('INVALID_STATE', 'slack adapter is not started')
    const conversations = this.#web.conversations
    try {
      return await readSlackHistory(
        {
          history: (args) => conversations.history(args),
          replies: (args) => conversations.replies(args),
        },
        toSlackTarget(ref),
        query,
        {
          botUserId: identity.botUserId,
          ...(identity.botId === undefined ? {} : { botId: identity.botId }),
          userName: (userId) => this.#users.name(userId),
        },
      )
    } catch (error) {
      throw new AppError('PLATFORM_API', 'failed to read chat history', { cause: error })
    }
  }

  async notify(ref: ConversationRef, text: string): Promise<void> {
    const sink = this.#channel(ref).messages
    try {
      for (const chunk of chunkMarkdown(text, { maxLength: CHUNK_LENGTH })) {
        await sink.send({ content: toSlackMrkdwn(chunk) })
      }
    } catch (error) {
      throw new AppError('PLATFORM_API', 'failed to send notification', { cause: error })
    }
  }

  /**
   * Slack only delivers slash commands declared in the app config (see `slackManifestCommands`),
   * so this records the specs that the catch-all command listener parses against.
   */
  registerCommands(set: CommandSet): Promise<void> {
    const registered = set.commands.map((spec): [string, RegisteredCommand] => [
      commandPath(spec),
      { spec, shape: describeCommandArgs(commandPath(spec), spec.args) },
    ])
    this.#commands.clear()
    for (const [path, command] of registered) this.#commands.set(path, command)
    this.#root = set.root.name
    this.#specs = set.commands
    this.#logger.info(
      { command: `/${set.root.name}` },
      'slash command recorded; it must also be declared in the Slack app manifest',
    )
    return Promise.resolve()
  }

  async #authTest(): Promise<Identity> {
    const parsed = IdentitySchema.safeParse(await this.#web.auth.test())
    if (!parsed.success) {
      throw new AppError('PLATFORM_API', 'auth.test did not return the bot identity', {
        cause: parsed.error,
      })
    }
    const { user_id: botUserId, team_id: teamId, bot_id: botId } = parsed.data
    return botId === undefined ? { botUserId, teamId } : { botUserId, botId, teamId }
  }

  #createApp(identity: Identity): App {
    const receiver = new SocketModeReceiver({
      appToken: this.#options.appToken,
      logger: this.#boltLogger,
    })
    for (const state of SOCKET_STATES) {
      receiver.client.on(state, () => {
        this.#socketState = state
        this.#logger.debug({ state }, 'slack socket state changed')
      })
    }
    const app = new App({
      token: this.#options.botToken,
      botUserId: identity.botUserId,
      ...(identity.botId === undefined ? {} : { botId: identity.botId }),
      receiver,
      logger: this.#boltLogger,
      tokenVerificationEnabled: false,
    })
    app.event('message', async ({ event }) => {
      await this.#onEvent(event, identity)
    })
    app.event('app_mention', async ({ event }) => {
      await this.#onEvent(event, identity)
    })
    app.command(/^\/.+$/u, async ({ ack, command, respond }) => {
      await ack()
      this.#onCommand(command, identity, respond)
    })
    app.action(ACTION_ID_PATTERN, async ({ ack, body }) => {
      await ack()
      await this.#onAction(body, identity)
    })
    app.error((error) => {
      this.#logger.error({ err: error }, 'slack listener error')
      return Promise.resolve()
    })
    return app
  }

  #channel(ref: ConversationRef): SlackChannel {
    return createSlackChannel(
      this.#web,
      toSlackTarget(ref),
      this.#botMessages,
      this.#options.linkPreviews ?? true,
    )
  }

  async #lookupUserName(userId: string): Promise<string | null> {
    const parsed = UserInfoSchema.safeParse(await this.#web.users.info({ user: userId }))
    const user = parsed.success ? parsed.data.user : undefined
    const candidates = [
      user?.profile?.display_name,
      user?.profile?.real_name,
      user?.real_name,
      user?.name,
    ]
    return candidates.find((name) => name !== undefined && name.trim() !== '') ?? null
  }

  async #onEvent(event: unknown, identity: Identity): Promise<void> {
    try {
      const handlers = this.#handlers
      if (!handlers) return
      const message = toGateMessage(event, {
        teamId: identity.teamId,
        ...(identity.botId === undefined ? {} : { botId: identity.botId }),
        attachments: {
          clock: this.#options.clock,
          botToken: this.#options.botToken,
          fetch: (url, init) => fetch(url, init),
        },
      })
      if (!message) return
      const incoming = await toIncomingMessage(message, {
        botUserId: identity.botUserId,
        botMessages: this.#botMessages,
        delivered: this.#delivered,
        userName: (userId) => this.#users.name(userId),
      })
      if (incoming) handlers.onMessage(incoming)
    } catch (error) {
      this.#logger.error({ err: error }, 'message handler failed')
    }
  }

  #onCommand(
    payload: unknown,
    identity: Identity,
    respond: (message: {
      readonly response_type: 'in_channel' | 'ephemeral'
      readonly text: string
    }) => Promise<unknown>,
  ): void {
    try {
      const handlers = this.#handlers
      const command = toSlashCommand(payload, identity.teamId)
      if (!handlers || !command) return
      // Another slash command of this app still gets the help listing.
      const path =
        command.name === this.#root
          ? splitCommandPath(command.text, this.#specs)
          : { name: '', rest: '' }
      const key = path.group === undefined ? path.name : `${path.group} ${path.name}`
      const logger = this.#logger.child({ command: key })
      const reply = createCommandReplier({
        respond: async (text, isEphemeral) => {
          await respond({ response_type: isEphemeral ? 'ephemeral' : 'in_channel', text })
        },
        logger,
        maxLength: CHUNK_LENGTH,
      })
      const registered = this.#commands.get(key)
      let rawArgs: Readonly<Record<string, unknown>> = {}
      if (registered) {
        const parsed = parseCommandText(path.rest, registered.shape)
        if (parsed.leftover !== '') {
          void reply(
            MESSAGES.commandLeftover(
              parsed.leftover,
              `${this.#root} ${key}`,
              usageHint(registered.spec),
            ),
            { ephemeral: true },
          )
          return
        }
        rawArgs = parsed.args
      }
      void this.#dispatchCommand(handlers, {
        ref: toConversationRef(command.location),
        ...(path.group === undefined ? {} : { group: path.group }),
        name: path.name,
        rawArgs,
        userId: command.userId,
        reply,
      })
    } catch (error) {
      this.#logger.error({ err: error }, 'slash command handler failed')
    }
  }

  async #dispatchCommand(
    handlers: AdapterHandlers,
    command: Omit<CommandInvocation, 'user'> & { readonly userId: string },
  ): Promise<void> {
    try {
      const { userId, ...rest } = command
      const name = await this.#users.name(userId)
      handlers.onCommand({ ...rest, user: { id: toCoreUserId(userId), name } })
    } catch (error) {
      this.#logger.error({ err: error, command: command.name }, 'slash command dispatch failed')
    }
  }

  async #onAction(body: unknown, identity: Identity): Promise<void> {
    const click = toButtonClick(body, identity.teamId)
    if (!click) {
      this.#logger.warn({}, 'unrecognised block action payload')
      return
    }
    try {
      const userName = await this.#users.name(click.userId)
      const replyEphemeral = (text: string): Promise<void> => this.#replyEphemeral(click, text)
      const isTurnPress = handleTurnPress(
        {
          actionId: click.actionId,
          userId: click.userId,
          userName,
          location: click.location,
          replyEphemeral,
        },
        {
          logger: this.#logger,
          maxLength: CHUNK_LENGTH,
          onAction: (action) => this.#handlers?.onAction(action),
        },
      )
      if (isTurnPress) return
      await this.#asks.handlePress({
        actionId: click.actionId,
        userId: click.userId,
        userName,
        replyEphemeral,
        update: (content) => updateMessage(this.#web, click.channelId, click.messageTs, content),
      })
    } catch (error) {
      this.#logger.error({ err: error, actionId: click.actionId }, 'block action handler failed')
    }
  }

  async #replyEphemeral(click: ButtonClick, text: string): Promise<void> {
    const target = toSlackTarget(toConversationRef(click.location))
    for (const chunk of chunkMarkdown(text, { maxLength: CHUNK_LENGTH })) {
      await postEphemeral(this.#web, target, click.userId, chunk)
    }
  }
}
