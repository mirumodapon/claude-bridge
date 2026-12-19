import {
  AppError,
  type AdapterHandlers,
  type AskAnswer,
  type AskPrompt,
  type Clock,
  type CommandSet,
  commandPath,
  splitCommandPath,
  type ConnectionStatus,
  type ConversationRef,
  type IdGenerator,
  type Logger,
  type OutgoingFile,
  type PlatformAdapter,
  type PlatformCapabilities,
  type RendererOptions,
  type ResponseRenderer,
  withTimeout,
} from '@repo/core'
import { Bot } from 'grammy'
import type { CallbackQuery } from 'grammy/types'
import { AskRegistry, type CallbackPress } from './ask.js'
import type { AttachmentDeps } from './attachments.js'
import { CallbackIds, parseCallbackData } from './callback-data.js'
import { chunkMarkdown } from './chunk.js'
import {
  type ArgsShape,
  describeArgs,
  parseCommandArgs,
  parseCommandText,
  toBotCommands,
} from './command-args.js'
import { type ChatTarget, toChatTarget, toConversationRef, toCoreUserId } from './conversation.js'
import { type BotIdentity, toIncomingMessage } from './gate.js'
import { MESSAGES } from './messages.js'
import { type Replier, createReplier } from './reply.js'
import { SAFETY_MARGIN_CHARS, createLiveRenderer } from './renderer.js'
import {
  type TelegramMessage,
  type TelegramMessageLocation,
  type TelegramUser,
  displayName,
  messageEntities,
  messageText,
  toChatLocation,
  toGateMessage,
} from './telegram-events.js'
import {
  type TelegramIo,
  createChatChannel,
  editText,
  sendDocument,
  sendText,
} from './telegram-io.js'
import { handleTurnPress } from './turn-action.js'

export interface TelegramAdapterOptions {
  readonly token: string
  readonly logger: Logger
  readonly clock: Clock
  readonly ids: IdGenerator
  readonly doneMentionThresholdMs: number
  /** Let links in the bot's messages unfurl into previews (`defaults.linkPreviews`). Default true. */
  readonly linkPreviews?: boolean
}

export const TELEGRAM_CAPABILITIES: PlatformCapabilities = {
  threads: false,
  buttons: true,
  editMessages: true,
  maxMessageLength: 4096,
  minEditIntervalMs: 1500,
  typingIndicator: true,
}

type Lifecycle = 'idle' | 'connecting' | 'polling' | 'stopped'

const READY_TIMEOUT_MS = 30_000
const API_TIMEOUT_MS = 30_000
const CALLBACK_ID_MEMORY = 1000
const NAME_MEMORY = 1000
const CHUNK_LENGTH = TELEGRAM_CAPABILITIES.maxMessageLength - SAFETY_MARGIN_CHARS
const FILE_API_ROOT = 'https://api.telegram.org/file/bot'

export function createTelegramAdapter(options: TelegramAdapterOptions): PlatformAdapter {
  return new TelegramAdapter(options)
}

class TelegramAdapter implements PlatformAdapter {
  readonly platform = 'telegram'
  readonly capabilities: PlatformCapabilities = TELEGRAM_CAPABILITIES
  readonly #options: TelegramAdapterOptions
  readonly #logger: Logger
  readonly #bot: Bot
  readonly #io: TelegramIo
  readonly #attachments: AttachmentDeps
  readonly #callbackIds = new CallbackIds(CALLBACK_ID_MEMORY)
  readonly #asks: AskRegistry
  readonly #commandShapes = new Map<string, ArgsShape>()
  #commands: CommandSet | null = null
  /** Display names of recent users, for the done mention. */
  readonly #names = new Map<string, string>()
  #lifecycle: Lifecycle = 'idle'
  #identity: BotIdentity | null = null
  #handlers: AdapterHandlers | null = null

  constructor(options: TelegramAdapterOptions) {
    this.#options = options
    this.#logger = options.logger.child({ adapter: 'telegram' })
    this.#bot = new Bot(options.token)
    this.#io = {
      api: this.#bot.api,
      clock: options.clock,
      linkPreviews: options.linkPreviews ?? true,
    }
    this.#attachments = {
      clock: options.clock,
      files: {
        getFilePath: async (fileId) => (await this.#bot.api.getFile(fileId)).file_path,
        // The URL holds the token: it is built here and never logged or put in an error.
        download: (filePath, signal) =>
          fetch(`${FILE_API_ROOT}${options.token}/${filePath}`, { signal }),
      },
    }
    this.#asks = new AskRegistry({
      clock: options.clock,
      logger: this.#logger,
      ids: options.ids,
      callbackIds: this.#callbackIds,
      maxMessageLength: CHUNK_LENGTH,
    })
  }

  async start(handlers: AdapterHandlers): Promise<void> {
    if (this.#handlers) throw new AppError('INVALID_STATE', 'telegram adapter already started')
    this.#handlers = handlers
    this.#lifecycle = 'connecting'
    const bot = this.#bot
    bot.on('message', (ctx) => {
      void this.#onMessage(ctx.message)
    })
    bot.on('callback_query:data', (ctx) => {
      void this.#onCallback(ctx.callbackQuery, ctx.callbackQuery.data)
    })
    bot.catch((error) => {
      this.#logger.error({ err: error.error }, 'telegram update handler failed')
    })

    try {
      await withTimeout(
        async (signal) => {
          await bot.init()
          // Gave up waiting while getMe was in flight: do not start polling behind the caller's back.
          if (signal.aborted) throw signal.reason
          // Set before polling starts so the first updates are not dropped.
          this.#identity = { id: bot.botInfo.id, username: bot.botInfo.username ?? '' }
          await new Promise<void>((resolve, reject) => {
            signal.addEventListener('abort', () => reject(signal.reason), { once: true })
            bot
              .start({
                allowed_updates: ['message', 'callback_query'],
                drop_pending_updates: true,
                onStart: () => resolve(),
              })
              .then(
                () => this.#onPollingEnded(null),
                (error: unknown) => {
                  reject(error)
                  this.#onPollingEnded(error)
                },
              )
          })
        },
        READY_TIMEOUT_MS,
        { clock: this.#options.clock },
      )
    } catch (error) {
      await this.stop()
      throw new AppError('PLATFORM_API', 'failed to connect to Telegram', { cause: error })
    }
    this.#lifecycle = 'polling'
    this.#logger.info(
      { botUserId: bot.botInfo.id, username: bot.botInfo.username },
      'telegram adapter ready',
    )
  }

  #onPollingEnded(error: unknown): void {
    if (this.#lifecycle === 'stopped') return
    this.#lifecycle = 'stopped'
    this.#logger.error({ err: error }, 'telegram polling stopped unexpectedly')
  }

  connectionStatus(): ConnectionStatus {
    switch (this.#lifecycle) {
      case 'polling':
        return this.#bot.isRunning() ? 'connected' : 'disconnected'
      case 'connecting':
        return 'connecting'
      case 'idle':
      case 'stopped':
      default:
        return 'disconnected'
    }
  }

  async stop(): Promise<void> {
    this.#lifecycle = 'stopped'
    if (!this.#bot.isRunning()) return
    try {
      await this.#bot.stop()
    } catch (error) {
      this.#logger.warn({ err: error }, 'telegram polling stop failed')
    }
  }

  createRenderer(ref: ConversationRef, opts: RendererOptions): ResponseRenderer {
    return createLiveRenderer({
      sink: createChatChannel(this.#io, ref).messages,
      clock: this.#options.clock,
      logger: this.#logger.child({ chatId: ref.channelId, topicId: ref.threadId }),
      options: opts,
      callbackIds: this.#callbackIds,
      displayName: (userId) => this.#names.get(userId),
      maxMessageLength: TELEGRAM_CAPABILITIES.maxMessageLength,
      minEditIntervalMs: TELEGRAM_CAPABILITIES.minEditIntervalMs,
      doneMentionThresholdMs: this.#options.doneMentionThresholdMs,
    })
  }

  ask(ref: ConversationRef, prompt: AskPrompt, signal: AbortSignal): Promise<AskAnswer> {
    return this.#asks.ask(createChatChannel(this.#io, ref).asks, prompt, signal)
  }

  async sendFile(ref: ConversationRef, file: OutgoingFile, caption?: string): Promise<void> {
    try {
      await sendDocument(this.#io, toChatTarget(ref), file, caption)
    } catch (error) {
      throw new AppError('PLATFORM_API', 'failed to send file', { cause: error })
    }
  }

  async notify(ref: ConversationRef, text: string): Promise<void> {
    try {
      const target = toChatTarget(ref)
      for (const chunk of chunkMarkdown(text, { maxLength: CHUNK_LENGTH })) {
        await sendText(this.#io, target, chunk)
      }
    } catch (error) {
      throw new AppError('PLATFORM_API', 'failed to send notification', { cause: error })
    }
  }

  async registerCommands(set: CommandSet): Promise<void> {
    const list = toBotCommands(set)
    try {
      await withTimeout(() => this.#bot.api.setMyCommands(list), API_TIMEOUT_MS, {
        clock: this.#options.clock,
      })
    } catch (error) {
      throw new AppError('PLATFORM_API', 'failed to register bot commands', { cause: error })
    }
    this.#commandShapes.clear()
    for (const command of set.commands) {
      const path = commandPath(command)
      this.#commandShapes.set(path, describeArgs(path, command.args))
    }
    this.#commands = set
    this.#logger.info(
      { root: set.root.name, count: set.commands.length },
      'bot commands registered',
    )
  }

  async #onMessage(message: TelegramMessage): Promise<void> {
    try {
      const identity = this.#identity
      const handlers = this.#handlers
      if (!identity || !handlers) return
      if (message.from) this.#rememberName(message.from)
      if (this.#tryCommand(message, identity, handlers)) return
      const incoming = toIncomingMessage(toGateMessage(message, this.#attachments), identity)
      if (incoming) handlers.onMessage(incoming)
    } catch (error) {
      this.#logger.error({ err: error, messageId: message.message_id }, 'message handler failed')
    }
  }

  /** Handles `/command` messages; returns false when the message is not a command for this bot. */
  #tryCommand(message: TelegramMessage, identity: BotIdentity, handlers: AdapterHandlers): boolean {
    const isCommand = messageEntities(message).some(
      (entity) => entity.type === 'bot_command' && entity.offset === 0,
    )
    const parsed = isCommand ? parseCommandText(messageText(message)) : null
    const author = message.from
    if (!parsed || !author || author.is_bot) return isCommand
    const location = toChatLocation(message)
    const commands = this.#commands
    const isOurs = commands !== null && parsed.name === commands.root.name
    const isForUs =
      parsed.target === null
        ? location.chatType === 'private' || isOurs
        : parsed.target.toLowerCase() === identity.username.toLowerCase()
    if (!isForUs) return true

    const ref = toConversationRef(location)
    // A DM or an @-addressed command the root does not match still gets the help listing.
    const path = isOurs ? splitCommandPath(parsed.rest, commands.commands) : { name: '', rest: '' }
    const key = path.group === undefined ? path.name : `${path.group} ${path.name}`
    handlers.onCommand({
      ref,
      ...(path.group === undefined ? {} : { group: path.group }),
      name: path.name,
      rawArgs: parseCommandArgs(path.rest, this.#commandShapes.get(key) ?? null),
      user: { id: toCoreUserId(author.id), name: displayName(author) },
      reply: this.#replier(ref, message.message_id, author.id, { command: key }),
    })
    return true
  }

  async #onCallback(query: CallbackQuery, data: string): Promise<void> {
    const answer = async (alert?: string): Promise<void> => {
      await this.#bot.api.answerCallbackQuery(
        query.id,
        alert === undefined ? {} : { text: alert, show_alert: true },
      )
    }
    try {
      this.#rememberName(query.from)
      const action = parseCallbackData(data)
      const message = query.message
      if (!action || !message) {
        await answer(MESSAGES.buttonUnknown)
        return
      }
      const ref = toConversationRef(toChatLocation(message))
      const userName = displayName(query.from)
      if (action.kind === 'turn') {
        const turnId = this.#callbackIds.fromRef(action.ref)
        if (turnId === null) {
          await answer(MESSAGES.buttonUnknown)
          return
        }
        const replyLater = this.#replier(ref, message.message_id, query.from.id, { turnId })
        handleTurnPress(
          {
            userId: query.from.id,
            userName,
            ref,
            answer,
            replyLater: (text) => replyLater(text, { ephemeral: true }),
          },
          { kind: action.action, turnId },
          {
            clock: this.#options.clock,
            logger: this.#logger,
            onAction: (turnAction) => this.#handlers?.onAction(turnAction),
          },
        )
        return
      }
      await this.#asks.handlePress(
        this.#callbackPress(query.from, userName, message, answer),
        action,
      )
    } catch (error) {
      this.#logger.error({ err: error }, 'callback query handler failed')
      await answer().catch((answerError: unknown) => {
        this.#logger.debug({ err: answerError }, 'callback query answer failed')
      })
    }
  }

  #callbackPress(
    user: TelegramUser,
    userName: string,
    message: TelegramMessageLocation,
    answer: (alert?: string) => Promise<void>,
  ): CallbackPress {
    const target = toChatTarget(toConversationRef(toChatLocation(message)))
    return {
      userId: user.id,
      userName,
      answer,
      update: (content) => editText(this.#io, target.chatId, message.message_id, content, []),
      replyInChat: async (text) => {
        for (const chunk of chunkMarkdown(text, { maxLength: CHUNK_LENGTH })) {
          await sendText(this.#io, target, chunk, { replyToMessageId: message.message_id })
        }
      },
    }
  }

  /** Replies in the chat as replies to `messageId`; ephemeral ones go to the user privately. */
  #replier(
    ref: ConversationRef,
    messageId: number,
    userId: number,
    bindings: Readonly<Record<string, unknown>>,
  ): Replier {
    const chat: ChatTarget = toChatTarget(ref)
    return createReplier({
      target: {
        isPrivateChat: ref.spaceId === 'dm',
        inChat: async (text) => {
          await sendText(this.#io, chat, text, { replyToMessageId: messageId })
        },
        privately: async (text) => {
          await sendText(this.#io, { chatId: userId }, text)
        },
      },
      logger: this.#logger.child(bindings),
      maxLength: CHUNK_LENGTH,
    })
  }

  #rememberName(user: TelegramUser): void {
    const id = toCoreUserId(user.id)
    this.#names.delete(id)
    this.#names.set(id, displayName(user))
    for (const oldest of this.#names.keys()) {
      if (this.#names.size <= NAME_MEMORY) break
      this.#names.delete(oldest)
    }
  }
}
