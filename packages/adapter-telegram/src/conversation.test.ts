import { describe, expect, it } from 'vitest'
import {
  isPrivateChat,
  toChatTarget,
  toConversationRef,
  toCoreUserId,
  toTelegramUserId,
} from './conversation.js'

describe('toConversationRef', () => {
  it('maps a private chat to the dm space', () => {
    const ref = toConversationRef({ chatId: 42, chatType: 'private', topicId: null })

    expect(ref).toEqual({ platform: 'telegram', spaceId: 'dm', channelId: '42' })
    expect(isPrivateChat(ref)).toBe(true)
  })

  it('maps a group to one session keyed by the chat', () => {
    const ref = toConversationRef({ chatId: -100123, chatType: 'supergroup', topicId: null })

    expect(ref).toEqual({ platform: 'telegram', spaceId: '-100123', channelId: '-100123' })
    expect(isPrivateChat(ref)).toBe(false)
  })

  it('keeps the forum topic as the thread so replies land in the topic', () => {
    const ref = toConversationRef({ chatId: -100123, chatType: 'supergroup', topicId: 7 })

    expect(ref).toEqual({
      platform: 'telegram',
      spaceId: '-100123',
      channelId: '-100123',
      threadId: '7',
    })
  })
})

describe('toChatTarget', () => {
  it('turns a ref back into a chat and topic', () => {
    expect(
      toChatTarget({ platform: 'telegram', spaceId: '-1', channelId: '-1', threadId: '7' }),
    ).toEqual({ chatId: -1, topicId: 7 })
    expect(toChatTarget({ platform: 'telegram', spaceId: 'dm', channelId: '42' })).toEqual({
      chatId: 42,
    })
  })

  it('rejects channel ids that are not Telegram chat ids', () => {
    expect(() => toChatTarget({ platform: 'telegram', spaceId: 'dm', channelId: 'abc' })).toThrow(
      'not a Telegram chat id',
    )
  })
})

describe('user ids', () => {
  it('prefixes Telegram user ids and parses them back', () => {
    expect(toCoreUserId(42)).toBe('telegram:42')
    expect(toTelegramUserId('telegram:42')).toBe(42)
  })

  it('returns null for ids of other platforms or malformed ids', () => {
    expect(toTelegramUserId('discord:42')).toBeNull()
    expect(toTelegramUserId('telegram:abc')).toBeNull()
    expect(toTelegramUserId('telegram:99999999999999999')).toBeNull()
  })
})
