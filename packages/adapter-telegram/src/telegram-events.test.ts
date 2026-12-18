import { FakeClock } from '@repo/core'
import { describe, expect, it } from 'vitest'
import type { AttachmentDeps } from './attachments.js'
import {
  type TelegramMessage,
  displayName,
  toChatLocation,
  toGateMessage,
} from './telegram-events.js'

const DEPS: AttachmentDeps = {
  clock: new FakeClock(),
  files: {
    getFilePath: () => Promise.resolve('x'),
    download: () => Promise.resolve(new Response('')),
  },
}

const USER = { id: 42, is_bot: false, first_name: '小明', last_name: '王' }

function message(overrides: Partial<TelegramMessage> = {}): TelegramMessage {
  return {
    message_id: 5,
    date: 1_800_000_000,
    chat: { id: -100, type: 'supergroup' },
    from: USER,
    text: 'hi',
    ...overrides,
  }
}

describe('toChatLocation', () => {
  it('keeps the thread only for forum topic messages', () => {
    expect(toChatLocation(message({ is_topic_message: true, message_thread_id: 9 }))).toEqual({
      chatId: -100,
      chatType: 'supergroup',
      topicId: 9,
    })
    expect(toChatLocation(message({ message_thread_id: 9 })).topicId).toBeNull()
  })
})

describe('displayName', () => {
  it('prefers the full name, then the username, then the id', () => {
    expect(displayName(USER)).toBe('小明 王')
    expect(displayName({ id: 1, is_bot: false, first_name: ' ', username: 'ming' })).toBe('ming')
    expect(displayName({ id: 1, is_bot: false, first_name: '' })).toBe('1')
  })
})

describe('toGateMessage', () => {
  it('maps text, author, entities and the date', () => {
    const gate = toGateMessage(
      message({
        text: '@bot hi',
        entities: [{ type: 'mention', offset: 0, length: 4 }],
      }),
      DEPS,
    )

    expect(gate).toEqual({
      id: 5,
      location: { chatId: -100, chatType: 'supergroup', topicId: null },
      author: { id: 42, name: '小明 王', isBot: false },
      text: '@bot hi',
      entities: [{ type: 'mention', offset: 0, length: 4 }],
      replyToAuthorId: null,
      replyTo: null,
      attachments: [],
      createdAt: new Date(1_800_000_000_000),
    })
  })

  it('reads captions, caption entities, text mentions and attachments of media messages', () => {
    const { text, entities, attachments } = toGateMessage(
      {
        message_id: 6,
        date: 1_800_000_000,
        chat: { id: -100, type: 'supergroup' },
        from: USER,
        caption: 'look Claude',
        caption_entities: [{ type: 'text_mention', offset: 5, length: 6, user: { id: 999 } }],
        document: { file_id: 'd', file_unique_id: 'ud', file_name: 'a.txt' },
      },
      DEPS,
    )

    expect(text).toBe('look Claude')
    expect(entities).toEqual([{ type: 'text_mention', offset: 5, length: 6, userId: 999 }])
    expect(attachments.map((a) => a.name)).toEqual(['a.txt'])
  })

  it('records who an explicit reply answers, but not the forum topic root', () => {
    const bot = { id: 999, is_bot: true, first_name: 'Claude' }
    expect(toGateMessage(message({ reply_to_message: { from: bot } }), DEPS).replyToAuthorId).toBe(
      999,
    )
    expect(
      toGateMessage(message({ reply_to_message: { from: bot, forum_topic_created: {} } }), DEPS)
        .replyToAuthorId,
    ).toBeNull()
  })

  it('keeps the replied-to message, but not the forum topic root', () => {
    const replied = {
      message_id: 5,
      date: 2,
      from: { id: 7, is_bot: false, first_name: 'Bob' },
      caption: 'the build is red',
      document: { file_id: 'd', file_unique_id: 'ud', file_name: 'log.txt' },
    }

    expect(toGateMessage(message({ reply_to_message: replied }), DEPS).replyTo).toEqual({
      id: 5,
      author: { id: 7, name: 'Bob', isBot: false },
      text: 'the build is red',
      createdAt: new Date(2000),
      attachmentNames: ['log.txt'],
    })
    expect(
      toGateMessage(message({ reply_to_message: { ...replied, forum_topic_created: {} } }), DEPS)
        .replyTo,
    ).toBeNull()
  })

  it('has no author for messages without a sender', () => {
    const { from: _ignored, ...anonymous } = message()

    expect(toGateMessage(anonymous, DEPS).author).toBeNull()
  })
})
