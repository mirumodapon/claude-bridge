import {
  type AttachmentDeps,
  type MediaFields,
  toAttachmentRef,
  toFileSources,
} from './attachments.js'
import type { ChatLocation, ChatType } from './conversation.js'
import type { GateMessage, GateReply, TextEntity } from './gate.js'

/** The parts of a Telegram user the adapter reads; a grammy `User` fits this shape. */
export interface TelegramUser {
  readonly id: number
  readonly is_bot: boolean
  readonly first_name: string
  readonly last_name?: string
  readonly username?: string
}

/** Where a message is; grammy's `Message` and `InaccessibleMessage` both fit this shape. */
export interface TelegramMessageLocation {
  readonly message_id: number
  readonly chat: { readonly id: number; readonly type: ChatType }
  readonly is_topic_message?: boolean
  readonly message_thread_id?: number
}

interface TelegramEntity {
  readonly type: string
  readonly offset: number
  readonly length: number
  readonly user?: { readonly id: number }
}

/** The parts of a Telegram message the adapter reads; a grammy `Message` fits this shape. */
export interface TelegramMessage extends TelegramMessageLocation, MediaFields {
  readonly date: number
  readonly from?: TelegramUser
  readonly text?: string
  readonly caption?: string
  readonly entities?: readonly TelegramEntity[]
  readonly caption_entities?: readonly TelegramEntity[]
  readonly reply_to_message?: TelegramRepliedMessage
}

/** The message a reply points at, as Telegram includes it in the update. */
export interface TelegramRepliedMessage extends MediaFields {
  readonly message_id?: number
  readonly date?: number
  readonly from?: TelegramUser
  readonly text?: string
  readonly caption?: string
  readonly forum_topic_created?: unknown
}

const MS_PER_SECOND = 1000

export function toChatLocation(message: TelegramMessageLocation): ChatLocation {
  const topicId =
    message.is_topic_message === true && message.message_thread_id !== undefined
      ? message.message_thread_id
      : null
  return { chatId: message.chat.id, chatType: message.chat.type, topicId }
}

export function displayName(user: TelegramUser): string {
  const fullName = [user.first_name, user.last_name ?? ''].join(' ').trim()
  return fullName === '' ? (user.username ?? String(user.id)) : fullName
}

export function messageText(message: TelegramMessage): string {
  return message.text ?? message.caption ?? ''
}

export function messageEntities(message: TelegramMessage): readonly TextEntity[] {
  return (message.entities ?? message.caption_entities ?? []).map((entity) => ({
    type: entity.type,
    offset: entity.offset,
    length: entity.length,
    ...(entity.user ? { userId: entity.user.id } : {}),
  }))
}

function toGateReply(reply: TelegramRepliedMessage): GateReply | null {
  if (reply.message_id === undefined || reply.date === undefined) return null
  return {
    id: reply.message_id,
    author: reply.from
      ? { id: reply.from.id, name: displayName(reply.from), isBot: reply.from.is_bot }
      : null,
    text: reply.text ?? reply.caption ?? '',
    createdAt: new Date(reply.date * MS_PER_SECOND),
    attachmentNames: toFileSources(reply).map((source) => source.name),
  }
}

export function toGateMessage(message: TelegramMessage, deps: AttachmentDeps): GateMessage {
  const author = message.from
  const reply = message.reply_to_message
  // In forum topics every message replies to the topic's creation message; that is no reply.
  const replyToAuthorId =
    reply && reply.forum_topic_created === undefined ? (reply.from?.id ?? null) : null
  return {
    id: message.message_id,
    location: toChatLocation(message),
    author: author ? { id: author.id, name: displayName(author), isBot: author.is_bot } : null,
    text: messageText(message),
    entities: messageEntities(message),
    replyToAuthorId,
    replyTo: reply && reply.forum_topic_created === undefined ? toGateReply(reply) : null,
    attachments: toFileSources(message).map((source) => toAttachmentRef(source, deps)),
    createdAt: new Date(message.date * MS_PER_SECOND),
  }
}
