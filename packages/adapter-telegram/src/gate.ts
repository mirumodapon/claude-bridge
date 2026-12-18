import type { AttachmentRef, ChatMessage, IncomingMessage } from '@repo/core'
import { type ChatLocation, toConversationRef, toCoreUserId } from './conversation.js'

export interface TextEntity {
  readonly type: string
  /** UTF-16 code units, like JavaScript string indices. */
  readonly offset: number
  readonly length: number
  /** Set on `text_mention` entities. */
  readonly userId?: number
}

export interface GateAuthor {
  readonly id: number
  readonly name: string
  readonly isBot: boolean
}

export interface GateMessage {
  readonly id: number
  readonly location: ChatLocation
  /** Null for messages sent on behalf of a channel or an anonymous admin. */
  readonly author: GateAuthor | null
  /** The text, or the caption of a media message. */
  readonly text: string
  readonly entities: readonly TextEntity[]
  /** Author of the message this one explicitly replies to. */
  readonly replyToAuthorId: number | null
  /** The message this one replies to, shown to Claude with it. */
  readonly replyTo?: GateReply | null
  readonly attachments: readonly AttachmentRef[]
  readonly createdAt: Date
}

export interface GateReply {
  readonly id: number
  /** Null for messages sent on behalf of a channel or an anonymous admin. */
  readonly author: GateAuthor | null
  readonly text: string
  readonly createdAt: Date
  readonly attachmentNames: readonly string[]
}

const ANONYMOUS_AUTHOR = 'anonymous'

function toChatMessage(reply: GateReply, bot: BotIdentity): ChatMessage {
  const author = reply.author
  const isSelf = author?.id === bot.id
  return {
    messageId: String(reply.id),
    author: author
      ? { id: toCoreUserId(author.id), name: author.name }
      : { id: ANONYMOUS_AUTHOR, name: ANONYMOUS_AUTHOR },
    text: reply.text,
    sentAt: reply.createdAt,
    attachmentNames: reply.attachmentNames,
    ...(isSelf ? { fromSelf: true } : author?.isBot === true ? { fromBot: true } : {}),
  }
}

export interface BotIdentity {
  readonly id: number
  readonly username: string
}

/**
 * Decides whether a message reaches core and whether it is addressed to the bot: private chats,
 * `@bot` mentions and replies to the bot are. Commands, the bot's own messages and channel posts
 * never reach core through here. Other bots are passed on marked, though Telegram only shows a bot
 * other bots' messages in channels, which are skipped anyway.
 */
export function toIncomingMessage(message: GateMessage, bot: BotIdentity): IncomingMessage | null {
  const { author } = message
  if (author === null || author.id === bot.id) return null
  if (message.location.chatType === 'channel') return null
  if (startsWithCommand(message)) return null
  if (message.text.trim() === '' && message.attachments.length === 0) return null

  const mentions = message.entities.filter((entity) => isBotMention(message.text, entity, bot))
  const isAddressed =
    message.location.chatType === 'private' ||
    mentions.length > 0 ||
    message.replyToAuthorId === bot.id

  return {
    ref: toConversationRef(message.location),
    messageId: String(message.id),
    author: { id: toCoreUserId(author.id), name: author.name },
    text: removeRanges(message.text, mentions),
    attachments: message.attachments,
    addressedToBot: isAddressed,
    receivedAt: message.createdAt,
    ...(author.isBot ? { fromBot: true } : {}),
    ...(message.replyTo ? { replyTo: toChatMessage(message.replyTo, bot) } : {}),
  }
}

function startsWithCommand(message: GateMessage): boolean {
  return message.entities.some((entity) => entity.type === 'bot_command' && entity.offset === 0)
}

function isBotMention(text: string, entity: TextEntity, bot: BotIdentity): boolean {
  if (entity.type === 'text_mention') return entity.userId === bot.id
  if (entity.type !== 'mention') return false
  const mention = text.slice(entity.offset, entity.offset + entity.length)
  return mention.toLowerCase() === `@${bot.username.toLowerCase()}`
}

function removeRanges(text: string, entities: readonly TextEntity[]): string {
  let result = text
  for (const entity of entities.toSorted((a, b) => b.offset - a.offset)) {
    result = `${result.slice(0, entity.offset)}${result.slice(entity.offset + entity.length)}`
  }
  return result.replaceAll(/[ \t]{2,}/g, ' ').trim()
}
