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
import {
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  Client,
  Events,
  GatewayIntentBits,
  type Interaction,
  type InteractionReplyOptions,
  type Message,
  MessageFlags,
  Partials,
  REST,
  Routes,
} from 'discord.js'
import { AskRegistry, type ButtonPress } from './ask.js'
import { chunkMarkdown } from './chunk.js'
import { toCommandData, toReceivedPath } from './command-options.js'
import { createCommandReplier } from './command-reply.js'
import { targetChannelId, toConversationRef, toCoreUserId } from './conversation.js'
import { type DiscordChannel, createDiscordChannel, previewFlags } from './discord-io.js'
import {
  toChannelLocation,
  toGateMessage,
  toReferencedMessage,
  userDisplayName,
} from './discord-events.js'
import { type ReferencedMessage, toChatMessage, toIncomingMessage } from './gate.js'
import { RecentIds } from './recent-ids.js'
import { SAFETY_MARGIN_CHARS, createLiveRenderer } from './renderer.js'
import { type TurnButtonPress, handleTurnPress } from './turn-action.js'

export interface DiscordAdapterOptions {
  readonly token: string
  readonly appId: string
  readonly devGuildId?: string
  readonly logger: Logger
  readonly clock: Clock
  readonly ids: IdGenerator
  readonly doneMentionThresholdMs: number
  /** Let links in the bot's messages unfurl into previews (`defaults.linkPreviews`). Default true. */
  readonly linkPreviews?: boolean
}

export const DISCORD_CAPABILITIES: PlatformCapabilities = {
  threads: true,
  buttons: true,
  editMessages: true,
  maxMessageLength: 2000,
  minEditIntervalMs: 1000,
  typingIndicator: true,
}

const READY_TIMEOUT_MS = 30_000
const REST_TIMEOUT_MS = 30_000
const REFERENCE_FETCH_TIMEOUT_MS = 5000
const HISTORY_FETCH_TIMEOUT_MS = 10_000
const RECENT_SENT_IDS = 200
const CHUNK_LENGTH = DISCORD_CAPABILITIES.maxMessageLength - SAFETY_MARGIN_CHARS

export function createDiscordAdapter(options: DiscordAdapterOptions): PlatformAdapter {
  return new DiscordAdapter(options)
}

class DiscordAdapter implements PlatformAdapter {
  readonly platform = 'discord'
  readonly capabilities: PlatformCapabilities = DISCORD_CAPABILITIES
  readonly #options: DiscordAdapterOptions
  readonly #linkPreviews: boolean
  readonly #logger: Logger
  readonly #client: Client
  #isStopped = false
  readonly #recentIds = new RecentIds(RECENT_SENT_IDS)
  readonly #asks: AskRegistry
  readonly #commandLevels = new Map<string, CommandSpec['level']>()
  #handlers: AdapterHandlers | null = null

  constructor(options: DiscordAdapterOptions) {
    this.#options = options
    this.#linkPreviews = options.linkPreviews ?? true
    this.#logger = options.logger.child({ adapter: 'discord' })
    // DMs arrive on partial channels; messageCreate never fires for them without Partials.Channel.
    this.#client = new Client({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.DirectMessages,
      ],
      partials: [Partials.Channel],
    })
    this.#asks = new AskRegistry({
      clock: options.clock,
      logger: this.#logger,
      ids: options.ids,
      maxMessageLength: CHUNK_LENGTH,
    })
  }

  async start(handlers: AdapterHandlers): Promise<void> {
    if (this.#handlers) throw new AppError('INVALID_STATE', 'discord adapter already started')
    this.#handlers = handlers
    const client = this.#client
    client.on(Events.MessageCreate, (message) => {
      void this.#onMessage(message)
    })
    client.on(Events.InteractionCreate, (interaction) => {
      void this.#onInteraction(interaction)
    })
    client.on(Events.Error, (error) => {
      this.#logger.error({ err: error }, 'discord client error')
    })

    try {
      await withTimeout(
        async (signal) => {
          const ready = new Promise<void>((resolve, reject) => {
            client.once(Events.ClientReady, () => resolve())
            signal.addEventListener('abort', () => reject(signal.reason), { once: true })
          })
          await client.login(this.#options.token)
          await ready
        },
        READY_TIMEOUT_MS,
        { clock: this.#options.clock },
      )
    } catch (error) {
      await this.stop()
      throw new AppError('PLATFORM_API', 'failed to connect to Discord', { cause: error })
    }
    this.#logger.info({ botUserId: client.user?.id }, 'discord adapter ready')
  }

  connectionStatus(): ConnectionStatus {
    if (this.#isStopped || !this.#handlers) return 'disconnected'
    return this.#client.isReady() ? 'connected' : 'connecting'
  }

  async stop(): Promise<void> {
    this.#isStopped = true
    try {
      await this.#client.destroy()
    } catch (error) {
      this.#logger.warn({ err: error }, 'discord client destroy failed')
    }
  }

  createRenderer(ref: ConversationRef, opts: RendererOptions): ResponseRenderer {
    return createLiveRenderer({
      sink: this.#channel(ref).messages,
      clock: this.#options.clock,
      logger: this.#logger.child({ channelId: targetChannelId(ref) }),
      options: opts,
      maxMessageLength: DISCORD_CAPABILITIES.maxMessageLength,
      minEditIntervalMs: DISCORD_CAPABILITIES.minEditIntervalMs,
      doneMentionThresholdMs: this.#options.doneMentionThresholdMs,
    })
  }

  ask(ref: ConversationRef, prompt: AskPrompt, signal: AbortSignal): Promise<AskAnswer> {
    return this.#asks.ask(this.#channel(ref).asks, prompt, signal)
  }

  async sendFile(ref: ConversationRef, file: OutgoingFile, caption?: string): Promise<void> {
    try {
      await this.#channel(ref).messages.send({
        content: caption ?? '',
        files: [file],
        mentionUserIds: [],
      })
    } catch (error) {
      throw new AppError('PLATFORM_API', 'failed to send file', { cause: error })
    }
  }

  async readHistory(ref: ConversationRef, query: HistoryQuery): Promise<readonly ChatMessage[]> {
    const botUserId = this.#client.user?.id ?? ''
    try {
      const channel = await this.#client.channels.fetch(targetChannelId(ref))
      if (!channel?.isTextBased()) {
        throw new AppError('PLATFORM_API', 'channel is missing or has no messages')
      }
      const fetched = await withTimeout(
        () =>
          channel.messages.fetch({
            limit: query.limit,
            ...(query.beforeMessageId === undefined ? {} : { before: query.beforeMessageId }),
          }),
        HISTORY_FETCH_TIMEOUT_MS,
        { clock: this.#options.clock },
      )
      return [...fetched.values()]
        .filter((message) => !message.system)
        .map((message) => toChatMessage(toReferencedMessage(message), botUserId))
        .toSorted((a, b) => a.sentAt.getTime() - b.sentAt.getTime())
    } catch (error) {
      throw new AppError('PLATFORM_API', 'failed to read chat history', { cause: error })
    }
  }

  async notify(ref: ConversationRef, text: string): Promise<void> {
    const sink = this.#channel(ref).messages
    try {
      for (const chunk of chunkMarkdown(text, { maxLength: CHUNK_LENGTH })) {
        await sink.send({ content: chunk, mentionUserIds: [] })
      }
    } catch (error) {
      throw new AppError('PLATFORM_API', 'failed to send notification', { cause: error })
    }
  }

  async registerCommands(set: CommandSet): Promise<void> {
    const body = [toCommandData(set)]
    const { appId, devGuildId, token } = this.#options
    const route =
      devGuildId === undefined
        ? Routes.applicationCommands(appId)
        : Routes.applicationGuildCommands(appId, devGuildId)
    const rest = new REST({ version: '10' }).setToken(token)
    try {
      await withTimeout((signal) => rest.put(route, { body, signal }), REST_TIMEOUT_MS, {
        clock: this.#options.clock,
      })
    } catch (error) {
      throw new AppError('PLATFORM_API', 'failed to register slash commands', { cause: error })
    }
    this.#commandLevels.clear()
    for (const command of set.commands) this.#commandLevels.set(commandPath(command), command.level)
    this.#logger.info(
      { root: set.root.name, count: set.commands.length, guildId: devGuildId },
      'slash commands registered',
    )
  }

  #channel(ref: ConversationRef): DiscordChannel {
    return createDiscordChannel(
      this.#client,
      targetChannelId(ref),
      this.#recentIds,
      this.#linkPreviews,
    )
  }

  async #onMessage(message: Message): Promise<void> {
    try {
      const botUserId = this.#client.user?.id
      const handlers = this.#handlers
      if (botUserId === undefined || !handlers) return
      const incoming = await toIncomingMessage(
        toGateMessage(message, {
          clock: this.#options.clock,
          fetch: (url, init) => fetch(url, init),
        }),
        {
          botUserId,
          recentIds: this.#recentIds,
          logger: this.#logger,
          fetchReferencedMessage: (messageId) => this.#fetchReferenced(message, messageId),
        },
      )
      if (incoming) handlers.onMessage(incoming)
    } catch (error) {
      this.#logger.error({ err: error, messageId: message.id }, 'message handler failed')
    }
  }

  async #fetchReferenced(message: Message, messageId: string): Promise<ReferencedMessage> {
    const referenced = await withTimeout(
      () => message.channel.messages.fetch(messageId),
      REFERENCE_FETCH_TIMEOUT_MS,
      { clock: this.#options.clock },
    )
    return toReferencedMessage(referenced)
  }

  async #onInteraction(interaction: Interaction): Promise<void> {
    try {
      if (interaction.isChatInputCommand()) {
        this.#onCommand(interaction)
      } else if (interaction.isButton()) {
        const isTurnPress = await handleTurnPress(
          toTurnButtonPress(interaction, this.#linkPreviews),
          {
            logger: this.#logger,
            maxLength: CHUNK_LENGTH,
            onAction: (action) => this.#handlers?.onAction(action),
          },
        )
        if (!isTurnPress)
          await this.#asks.handlePress(toButtonPress(interaction, this.#linkPreviews))
      }
    } catch (error) {
      this.#logger.error(
        { err: error, interactionId: interaction.id },
        'interaction handler failed',
      )
    }
  }

  #onCommand(interaction: ChatInputCommandInteraction): void {
    const handlers = this.#handlers
    if (!handlers) return
    const path = toReceivedPath(interaction.options.data)
    const pathName = path.group === undefined ? path.name : `${path.group} ${path.name}`
    const level = this.#commandLevels.get(pathName)
    const reply = createCommandReplier({
      target: {
        reply: async (text, isEphemeral) => {
          await interaction.reply(replyPayload(text, isEphemeral, this.#linkPreviews))
        },
        followUp: async (text, isEphemeral) => {
          await interaction.followUp(replyPayload(text, isEphemeral, this.#linkPreviews))
        },
        deferReply: async (isEphemeral) => {
          await interaction.deferReply(isEphemeral ? { flags: MessageFlags.Ephemeral } : {})
        },
        editReply: async (text) => {
          await interaction.editReply({
            content: text,
            allowedMentions: { parse: [] },
            ...(this.#linkPreviews ? {} : { flags: previewFlags(false) }),
          })
        },
      },
      clock: this.#options.clock,
      logger: this.#logger.child({ command: pathName }),
      isDeferEphemeral: level !== 'user',
      maxLength: CHUNK_LENGTH,
    })
    const invocation: CommandInvocation = {
      ref: toConversationRef(
        toChannelLocation(interaction.guildId, interaction.channelId, interaction.channel),
      ),
      ...(path.group === undefined ? {} : { group: path.group }),
      name: path.name,
      rawArgs: path.rawArgs,
      user: {
        id: toCoreUserId(interaction.user.id),
        name: interaction.inCachedGuild()
          ? interaction.member.displayName
          : userDisplayName(interaction.user),
      },
      reply,
    }
    handlers.onCommand(invocation)
  }
}

function replyPayload(
  text: string,
  isEphemeral: boolean,
  linkPreviews: boolean,
): InteractionReplyOptions {
  const flags = previewFlags(linkPreviews)
  return {
    content: text,
    allowedMentions: { parse: [] },
    flags: isEphemeral ? [MessageFlags.Ephemeral, ...flags] : flags,
  }
}

function pressUserName(interaction: ButtonInteraction): string {
  return interaction.inCachedGuild()
    ? interaction.member.displayName
    : userDisplayName(interaction.user)
}

function toTurnButtonPress(interaction: ButtonInteraction, linkPreviews: boolean): TurnButtonPress {
  return {
    customId: interaction.customId,
    userId: interaction.user.id,
    userName: pressUserName(interaction),
    location: toChannelLocation(interaction.guildId, interaction.channelId, interaction.channel),
    deferUpdate: async (): Promise<void> => {
      await interaction.deferUpdate()
    },
    followUpEphemeral: async (text: string): Promise<void> => {
      await interaction.followUp(replyPayload(text, true, linkPreviews))
    },
  }
}

function toButtonPress(interaction: ButtonInteraction, linkPreviews: boolean): ButtonPress {
  return {
    customId: interaction.customId,
    userId: interaction.user.id,
    userName: pressUserName(interaction),
    replyEphemeral: async (text: string): Promise<void> => {
      const [first = '', ...rest] = chunkMarkdown(text, { maxLength: CHUNK_LENGTH })
      await interaction.reply(replyPayload(first, true, linkPreviews))
      for (const chunk of rest) await interaction.followUp(replyPayload(chunk, true, linkPreviews))
    },
    update: async (content: string): Promise<void> => {
      await interaction.update({
        content,
        components: [],
        allowedMentions: { parse: [] },
        ...(linkPreviews ? {} : { flags: previewFlags(false) }),
      })
    },
  }
}
