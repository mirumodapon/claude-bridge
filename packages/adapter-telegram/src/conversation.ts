import type { ConversationRef } from '@repo/core'

export const DM_SPACE_ID = 'dm'
const USER_ID_PREFIX = 'telegram:'

export type ChatType = 'private' | 'group' | 'supergroup' | 'channel'

/** Where a Telegram message lives; `topicId` is set only for messages inside a forum topic. */
export interface ChatLocation {
  readonly chatId: number
  readonly chatType: ChatType
  readonly topicId: number | null
}

/** Where to send a message: a chat, optionally inside a forum topic. */
export interface ChatTarget {
  readonly chatId: number
  readonly topicId?: number
}

/** Private chats are DMs; a group is one session, and forum topics only change where replies go. */
export function toConversationRef(location: ChatLocation): ConversationRef {
  const chatId = String(location.chatId)
  if (location.chatType === 'private') {
    return { platform: 'telegram', spaceId: DM_SPACE_ID, channelId: chatId }
  }
  return location.topicId === null
    ? { platform: 'telegram', spaceId: chatId, channelId: chatId }
    : {
        platform: 'telegram',
        spaceId: chatId,
        channelId: chatId,
        threadId: String(location.topicId),
      }
}

export function toChatTarget(ref: ConversationRef): ChatTarget {
  const chatId = toSafeInteger(ref.channelId)
  if (chatId === null) throw new TypeError(`not a Telegram chat id: ${ref.channelId}`)
  const topicId = ref.threadId === undefined ? null : toSafeInteger(ref.threadId)
  return topicId === null ? { chatId } : { chatId, topicId }
}

export function isPrivateChat(ref: ConversationRef): boolean {
  return ref.spaceId === DM_SPACE_ID
}

export function toCoreUserId(telegramUserId: number): string {
  return `${USER_ID_PREFIX}${telegramUserId}`
}

/** The numeric Telegram user id, or null when `coreUserId` is not a Telegram user. */
export function toTelegramUserId(coreUserId: string): number | null {
  if (!coreUserId.startsWith(USER_ID_PREFIX)) return null
  return toSafeInteger(coreUserId.slice(USER_ID_PREFIX.length))
}

function toSafeInteger(text: string): number | null {
  if (!/^-?\d{1,16}$/.test(text)) return null
  const value = Number(text)
  return Number.isSafeInteger(value) ? value : null
}
