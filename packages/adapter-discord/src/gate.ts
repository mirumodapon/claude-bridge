import type { AttachmentRef, ChatMessage, IncomingMessage, Logger } from '@repo/core'
import { type ChannelLocation, toConversationRef, toCoreUserId } from './conversation.js'
import type { RecentIds } from './recent-ids.js'

export interface GateMessage {
  readonly id: string
  readonly authorId: string
  readonly authorName: string
  readonly isAuthorBot: boolean
  readonly isThreadStarter: boolean
  readonly content: string
  readonly location: ChannelLocation
  readonly referencedMessageId: string | null
  readonly attachments: readonly AttachmentRef[]
  readonly createdAt: Date
}

/** The message a reply points at, as fetched from Discord. */
export interface ReferencedMessage {
  readonly id: string
  readonly authorId: string
  readonly authorName: string
  readonly isAuthorBot: boolean
  readonly content: string
  readonly createdAt: Date
  readonly attachmentNames: readonly string[]
}

export interface GateContext {
  readonly botUserId: string
  readonly recentIds: RecentIds
  readonly logger: Logger
  fetchReferencedMessage(messageId: string): Promise<ReferencedMessage | null>
}

export async function toIncomingMessage(
  message: GateMessage,
  context: GateContext,
): Promise<IncomingMessage | null> {
  if (message.authorId === context.botUserId) return null
  if (message.isThreadStarter) return null

  const mention = new RegExp(`<@!?${context.botUserId}>`, 'g')
  const isMentioned = message.content.match(mention) !== null
  const referenced = await fetchReferenced(message, context)
  const isReplyToBot =
    message.referencedMessageId !== null &&
    (context.recentIds.has(message.referencedMessageId) ||
      referenced?.authorId === context.botUserId)
  const isAddressed = isMentioned || message.location.guildId === null || isReplyToBot

  return {
    ref: toConversationRef(message.location),
    messageId: message.id,
    author: { id: toCoreUserId(message.authorId), name: message.authorName },
    text: message.content.replaceAll(mention, '').trim(),
    attachments: message.attachments,
    addressedToBot: isAddressed,
    receivedAt: message.createdAt,
    ...(message.isAuthorBot ? { fromBot: true } : {}),
    ...(referenced ? { replyTo: toChatMessage(referenced, context.botUserId) } : {}),
  }
}

export function toChatMessage(message: ReferencedMessage, botUserId: string): ChatMessage {
  const isSelf = message.authorId === botUserId
  return {
    messageId: message.id,
    author: { id: toCoreUserId(message.authorId), name: message.authorName },
    text: message.content,
    sentAt: message.createdAt,
    attachmentNames: message.attachmentNames,
    ...(isSelf ? { fromSelf: true } : message.isAuthorBot ? { fromBot: true } : {}),
  }
}

async function fetchReferenced(
  message: GateMessage,
  context: GateContext,
): Promise<ReferencedMessage | null> {
  const referencedId = message.referencedMessageId
  if (referencedId === null) return null
  try {
    return await context.fetchReferencedMessage(referencedId)
  } catch (error) {
    context.logger.debug(
      { err: error, messageId: referencedId },
      'referenced message lookup failed; the reply goes without it',
    )
    return null
  }
}
