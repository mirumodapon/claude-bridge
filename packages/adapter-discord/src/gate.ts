import type { AttachmentRef, IncomingMessage, Logger } from '@repo/core'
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
  readonly threadOwnerId: string | null
  readonly referencedMessageId: string | null
  readonly attachments: readonly AttachmentRef[]
  readonly createdAt: Date
}

export interface GateContext {
  readonly botUserId: string
  readonly recentIds: RecentIds
  readonly logger: Logger
  fetchMessageAuthorId(messageId: string): Promise<string | null>
}

export async function toIncomingMessage(
  message: GateMessage,
  context: GateContext,
): Promise<IncomingMessage | null> {
  if (message.isAuthorBot || message.authorId === context.botUserId) return null
  if (message.isThreadStarter) return null

  const mention = new RegExp(`<@!?${context.botUserId}>`, 'g')
  const isMentioned = message.content.match(mention) !== null
  const isAddressed =
    isMentioned ||
    message.location.guildId === null ||
    message.threadOwnerId === context.botUserId ||
    (await isReplyToBot(message, context))

  return {
    ref: toConversationRef(message.location),
    messageId: message.id,
    author: { id: toCoreUserId(message.authorId), name: message.authorName },
    text: message.content.replaceAll(mention, '').trim(),
    attachments: message.attachments,
    addressedToBot: isAddressed,
    receivedAt: message.createdAt,
  }
}

async function isReplyToBot(message: GateMessage, context: GateContext): Promise<boolean> {
  const referencedId = message.referencedMessageId
  if (referencedId === null) return false
  if (context.recentIds.has(referencedId)) return true
  try {
    return (await context.fetchMessageAuthorId(referencedId)) === context.botUserId
  } catch (error) {
    context.logger.debug(
      { error, messageId: referencedId },
      'referenced message lookup failed; treating it as not addressed to the bot',
    )
    return false
  }
}
