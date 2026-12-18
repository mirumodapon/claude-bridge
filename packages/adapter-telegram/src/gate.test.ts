import { describe, expect, it } from 'vitest'
import { type BotIdentity, type GateMessage, toIncomingMessage } from './gate.js'

const BOT: BotIdentity = { id: 999, username: 'claude_bot' }
const AT = new Date('2026-12-16T00:00:00Z')

function message(overrides: Partial<GateMessage> = {}): GateMessage {
  return {
    id: 10,
    location: { chatId: -100, chatType: 'supergroup', topicId: null },
    author: { id: 42, name: '小明', isBot: false },
    text: 'hello',
    entities: [],
    replyToAuthorId: null,
    attachments: [],
    createdAt: AT,
    ...overrides,
  }
}

describe('toIncomingMessage', () => {
  it('maps a group message that does not address the bot', () => {
    expect(toIncomingMessage(message(), BOT)).toEqual({
      ref: { platform: 'telegram', spaceId: '-100', channelId: '-100' },
      messageId: '10',
      author: { id: 'telegram:42', name: '小明' },
      text: 'hello',
      attachments: [],
      addressedToBot: false,
      receivedAt: AT,
    })
  })

  it('treats every private message as addressed', () => {
    const incoming = toIncomingMessage(
      message({ location: { chatId: 42, chatType: 'private', topicId: null } }),
      BOT,
    )

    expect(incoming?.addressedToBot).toBe(true)
    expect(incoming?.ref).toEqual({ platform: 'telegram', spaceId: 'dm', channelId: '42' })
  })

  it('treats an @mention of the bot as addressed and strips it', () => {
    const incoming = toIncomingMessage(
      message({
        text: 'hey @Claude_Bot  fix this',
        entities: [{ type: 'mention', offset: 4, length: 11 }],
      }),
      BOT,
    )

    expect(incoming?.addressedToBot).toBe(true)
    expect(incoming?.text).toBe('hey fix this')
  })

  it('counts offsets in UTF-16 code units like Telegram does', () => {
    const incoming = toIncomingMessage(
      message({
        text: '😀 @claude_bot hi',
        entities: [{ type: 'mention', offset: 3, length: 11 }],
      }),
      BOT,
    )

    expect(incoming?.text).toBe('😀 hi')
  })

  it('treats a text mention of the bot as addressed', () => {
    const incoming = toIncomingMessage(
      message({
        text: 'Claude look',
        entities: [{ type: 'text_mention', offset: 0, length: 6, userId: 999 }],
      }),
      BOT,
    )

    expect(incoming?.addressedToBot).toBe(true)
    expect(incoming?.text).toBe('look')
  })

  it('ignores mentions of other users', () => {
    const incoming = toIncomingMessage(
      message({ text: '@someone hi', entities: [{ type: 'mention', offset: 0, length: 8 }] }),
      BOT,
    )

    expect(incoming?.addressedToBot).toBe(false)
    expect(incoming?.text).toBe('@someone hi')
  })

  it('treats a reply to the bot as addressed', () => {
    expect(toIncomingMessage(message({ replyToAuthorId: 999 }), BOT)?.addressedToBot).toBe(true)
    expect(toIncomingMessage(message({ replyToAuthorId: 7 }), BOT)?.addressedToBot).toBe(false)
  })

  it("passes the replied-to message on, marking the bot's own and anonymous ones", () => {
    const reply = {
      id: 5,
      author: { id: 7, name: 'Bob', isBot: false },
      text: 'the build is red',
      createdAt: AT,
      attachmentNames: ['log.txt'],
    }

    expect(toIncomingMessage(message({ replyTo: reply }), BOT)?.replyTo).toEqual({
      messageId: '5',
      author: { id: 'telegram:7', name: 'Bob' },
      text: 'the build is red',
      sentAt: AT,
      attachmentNames: ['log.txt'],
    })
    expect(
      toIncomingMessage(
        message({ replyTo: { ...reply, author: { id: 999, name: 'Claude', isBot: true } } }),
        BOT,
      )?.replyTo,
    ).toMatchObject({ fromSelf: true })
    expect(
      toIncomingMessage(message({ replyTo: { ...reply, author: null } }), BOT)?.replyTo?.author,
    ).toEqual({ id: 'anonymous', name: 'anonymous' })
    expect(toIncomingMessage(message(), BOT)).not.toHaveProperty('replyTo')
  })

  it('keeps the forum topic on the ref', () => {
    const incoming = toIncomingMessage(
      message({ location: { chatId: -100, chatType: 'supergroup', topicId: 5 } }),
      BOT,
    )

    expect(incoming?.ref.threadId).toBe('5')
  })

  it('drops the bot itself, channels and anonymous senders, and marks other bots', () => {
    expect(
      toIncomingMessage(message({ author: { id: 1, name: 'b', isBot: true } }), BOT),
    ).toMatchObject({ fromBot: true })
    expect(
      toIncomingMessage(message({ author: { id: 999, name: 'me', isBot: false } }), BOT),
    ).toBeNull()
    expect(toIncomingMessage(message({ author: null }), BOT)).toBeNull()
    expect(
      toIncomingMessage(
        message({ location: { chatId: -1, chatType: 'channel', topicId: null } }),
        BOT,
      ),
    ).toBeNull()
  })

  it('leaves commands to the command handler', () => {
    const incoming = toIncomingMessage(
      message({ text: '/status', entities: [{ type: 'bot_command', offset: 0, length: 7 }] }),
      BOT,
    )

    expect(incoming).toBeNull()
  })

  it('drops service messages without text or attachments', () => {
    expect(toIncomingMessage(message({ text: '' }), BOT)).toBeNull()
  })

  it('keeps a media message without a caption', () => {
    const attachment = {
      id: 'f1',
      name: 'photo.jpg',
      sizeBytes: 1,
      fetch: () => Promise.resolve(Buffer.from('x')),
    }

    const incoming = toIncomingMessage(message({ text: '', attachments: [attachment] }), BOT)

    expect(incoming?.attachments).toEqual([attachment])
  })
})
