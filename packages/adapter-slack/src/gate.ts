import type { AttachmentRef, IncomingMessage } from '@repo/core'
import { type SlackLocation, toConversationRef, toCoreUserId } from './conversation.js'
import { decodeSlackText } from './mrkdwn.js'
import type { RecentIds } from './recent-ids.js'

/** A plain user message (or `file_share`), already filtered from Slack's event zoo. */
export interface GateMessage {
  readonly source: 'message' | 'app_mention'
  readonly ts: string
  readonly userId: string
  /** Posted by an app rather than a person. */
  readonly isBot: boolean
  /** Raw Slack text: escaped, with `<@U…>` mentions. */
  readonly text: string
  readonly location: SlackLocation
  /** Author of the thread's parent message, when Slack says so. */
  readonly parentUserId: string | null
  readonly attachments: readonly AttachmentRef[]
  readonly createdAt: Date
}

export interface GateContext {
  readonly botUserId: string
  /** `ts` of messages this bot posted recently, to recognise replies in its threads. */
  readonly botMessages: RecentIds
  /** `channel:ts` of messages already delivered; `message` and `app_mention` both arrive. */
  readonly delivered: RecentIds
  userName(slackUserId: string): Promise<string>
}

/**
 * Turns a user message into an `IncomingMessage`, or null when it is the bot's own or was already
 * delivered by the twin event. The duplicate check runs before any await, so the twin events
 * cannot race past it.
 */
export async function toIncomingMessage(
  message: GateMessage,
  context: GateContext,
): Promise<IncomingMessage | null> {
  if (message.userId === context.botUserId) return null
  const key = `${message.location.channelId}:${message.ts}`
  if (context.delivered.has(key)) return null
  context.delivered.add(key)

  const mention = new RegExp(`<@${context.botUserId}(?:\\|[^>]*)?>`, 'g')
  const isMentioned = message.text.match(mention) !== null
  const isAddressed =
    message.source === 'app_mention' ||
    isMentioned ||
    message.location.isDirect ||
    isReplyInBotThread(message, context)

  return {
    ref: toConversationRef(message.location),
    messageId: message.ts,
    author: { id: toCoreUserId(message.userId), name: await context.userName(message.userId) },
    text: decodeSlackText(message.text.replaceAll(mention, '')).trim(),
    attachments: message.attachments,
    addressedToBot: isAddressed,
    receivedAt: message.createdAt,
    ...(message.isBot ? { fromBot: true } : {}),
  }
}

function isReplyInBotThread(message: GateMessage, context: GateContext): boolean {
  const { threadTs } = message.location
  if (threadTs === null) return false
  return message.parentUserId === context.botUserId || context.botMessages.has(threadTs)
}
