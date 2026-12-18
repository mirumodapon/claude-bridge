import type { CommandInvocation, CommandSet } from './commands/spec.js'
import type { RendererOptions, ResponseRenderer } from './render.js'

export type Platform = 'discord' | 'slack' | 'telegram'

export interface ConversationRef {
  readonly platform: Platform
  readonly spaceId: string
  readonly channelId: string
  readonly threadId?: string
}

export const sessionKey = (ref: ConversationRef): string =>
  [ref.platform, ref.spaceId, ref.channelId].join(':')

export const scopeKey = (ref: ConversationRef): string =>
  [ref.platform, ref.spaceId, ref.channelId].join(':')

export interface UserRef {
  readonly id: string
  readonly name: string
}

export interface AttachmentRef {
  readonly id: string
  readonly name: string
  readonly contentType?: string
  readonly sizeBytes: number
  fetch(): Promise<Buffer>
}

/** An earlier chat message shown to Claude: the one being replied to, or one read from history. */
export interface ChatMessage {
  readonly messageId: string
  readonly author: UserRef
  readonly text: string
  readonly sentAt: Date
  readonly attachmentNames: readonly string[]
  /** Sent by another bot or app. */
  readonly fromBot?: boolean
  /** Sent by this bot. */
  readonly fromSelf?: boolean
}

export interface HistoryQuery {
  readonly limit: number
  /** Only messages older than this one; omitted for the most recent. */
  readonly beforeMessageId?: string
}

export interface IncomingMessage {
  readonly ref: ConversationRef
  readonly messageId: string
  readonly author: UserRef
  readonly text: string
  readonly attachments: readonly AttachmentRef[]
  readonly addressedToBot: boolean
  readonly receivedAt: Date
  /** Sent by another bot or app. Adapters never pass on this bot's own messages. */
  readonly fromBot?: boolean
  /** The message this one replies to, when the platform says so. */
  readonly replyTo?: ChatMessage
}

export interface PlatformCapabilities {
  readonly threads: boolean
  readonly buttons: boolean
  readonly editMessages: boolean
  readonly maxMessageLength: number
  readonly minEditIntervalMs: number
  readonly typingIndicator: boolean
}

export type TurnActionKind = 'retry' | 'stop'

/** A click on a button that a renderer attached to a turn's reply (spec F-2.7, F-2.8). */
export interface TurnAction {
  readonly kind: TurnActionKind
  readonly turnId: string
  /** Where the button was clicked: the turn's reply location. */
  readonly ref: ConversationRef
  readonly user: UserRef
  /** Answers only the clicking user. */
  reply(text: string): Promise<void>
}

export interface AdapterHandlers {
  onMessage(msg: IncomingMessage): void
  onCommand(inv: CommandInvocation): void
  onAction(action: TurnAction): void
}

export type AskChoiceStyle = 'primary' | 'danger' | 'neutral'

export interface AskChoice {
  readonly id: string
  readonly label: string
  readonly style: AskChoiceStyle
}

export interface AskPrompt {
  readonly title: string
  readonly body: string
  readonly detail?: string
  readonly choices: readonly AskChoice[]
  readonly allowedUserIds?: readonly string[]
}

export interface AskAnswer {
  readonly choiceId: string
  readonly userId: string
}

export interface OutgoingFile {
  /** Absolute path, already checked with assertSendable. */
  readonly path: string
  readonly name: string
}

export type ConnectionStatus = 'connected' | 'connecting' | 'disconnected'

export interface PlatformAdapter {
  readonly platform: Platform
  readonly capabilities: PlatformCapabilities

  start(handlers: AdapterHandlers): Promise<void>
  connectionStatus(): ConnectionStatus
  stop(): Promise<void>
  createRenderer(ref: ConversationRef, opts: RendererOptions): ResponseRenderer
  /** Rejects when the prompt times out or `signal` aborts. */
  ask(ref: ConversationRef, prompt: AskPrompt, signal: AbortSignal): Promise<AskAnswer>
  notify(ref: ConversationRef, text: string): Promise<void>
  sendFile(ref: ConversationRef, file: OutgoingFile, caption?: string): Promise<void>
  /**
   * Earlier messages of a chat, oldest first, without the bot's pending replies. Absent where the
   * platform cannot read history (Telegram).
   */
  readHistory?(ref: ConversationRef, query: HistoryQuery): Promise<readonly ChatMessage[]>
  /** Registers the root command with every command under it. */
  registerCommands(commands: CommandSet): Promise<void>
}
