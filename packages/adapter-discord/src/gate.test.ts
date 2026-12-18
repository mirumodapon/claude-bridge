import { TestLogger } from '@repo/core'
import { describe, expect, it } from 'vitest'
import {
  type GateContext,
  type GateMessage,
  type ReferencedMessage,
  toIncomingMessage,
} from './gate.js'
import { RecentIds } from './recent-ids.js'

const BOT_ID = '999'

function message(overrides: Partial<GateMessage> = {}): GateMessage {
  return {
    id: 'm1',
    authorId: '42',
    authorName: 'Alice',
    isAuthorBot: false,
    isThreadStarter: false,
    content: 'hello',
    location: { guildId: 'g1', channelId: 'c1', threadParentId: null },
    referencedMessageId: null,
    attachments: [],
    createdAt: new Date(0),
    ...overrides,
  }
}

function referenced(overrides: Partial<ReferencedMessage> = {}): ReferencedMessage {
  return {
    id: 'old',
    authorId: '7',
    authorName: 'Bob',
    isAuthorBot: false,
    content: 'the build is red',
    createdAt: new Date(1000),
    attachmentNames: [],
    ...overrides,
  }
}

function context(overrides: Partial<GateContext> = {}): GateContext {
  return {
    botUserId: BOT_ID,
    recentIds: new RecentIds(200),
    logger: new TestLogger(),
    fetchReferencedMessage: () => Promise.resolve(null),
    ...overrides,
  }
}

describe('toIncomingMessage', () => {
  it('ignores its own messages and marks other bots so core can decide', async () => {
    expect(
      await toIncomingMessage(message({ authorId: BOT_ID, isAuthorBot: true }), context()),
    ).toBeNull()
    expect(await toIncomingMessage(message({ isAuthorBot: true }), context())).toMatchObject({
      fromBot: true,
    })
    expect(await toIncomingMessage(message(), context())).not.toHaveProperty('fromBot')
  })

  it('ignores thread starter messages', async () => {
    const result = await toIncomingMessage(message({ isThreadStarter: true }), context())

    expect(result).toBeNull()
  })

  it('maps a plain channel message that is not addressed to the bot', async () => {
    const result = await toIncomingMessage(message(), context())

    expect(result).toEqual({
      ref: { platform: 'discord', spaceId: 'g1', channelId: 'c1' },
      messageId: 'm1',
      author: { id: 'discord:42', name: 'Alice' },
      text: 'hello',
      attachments: [],
      addressedToBot: false,
      receivedAt: new Date(0),
    })
  })

  it('treats a bot mention as addressed and strips both mention forms', async () => {
    const result = await toIncomingMessage(
      message({ content: `<@${BOT_ID}> fix it <@!${BOT_ID}> <@123>` }),
      context(),
    )

    expect(result?.addressedToBot).toBe(true)
    expect(result?.text).toBe('fix it  <@123>')
  })

  it('does not treat other mentions or @everyone as addressed', async () => {
    const result = await toIncomingMessage(message({ content: '@everyone <@123>' }), context())

    expect(result?.addressedToBot).toBe(false)
  })

  it('treats DMs as addressed', async () => {
    const result = await toIncomingMessage(
      message({ location: { guildId: null, channelId: 'd1', threadParentId: null } }),
      context(),
    )

    expect(result?.addressedToBot).toBe(true)
    expect(result?.ref).toEqual({ platform: 'discord', spaceId: 'dm', channelId: 'd1' })
  })

  it('does not treat a thread message as addressed by itself', async () => {
    const result = await toIncomingMessage(
      message({ location: { guildId: 'g1', channelId: 't1', threadParentId: 'c1' } }),
      context(),
    )

    expect(result?.addressedToBot).toBe(false)
    expect(result?.ref).toEqual({
      platform: 'discord',
      spaceId: 'g1',
      channelId: 'c1',
      threadId: 't1',
    })
  })

  it('treats a reply to a recently sent bot message as addressed even if the lookup finds nothing', async () => {
    const recentIds = new RecentIds(200)
    recentIds.add('bot-msg')

    const result = await toIncomingMessage(
      message({ referencedMessageId: 'bot-msg' }),
      context({ recentIds }),
    )

    expect(result?.addressedToBot).toBe(true)
    expect(result).not.toHaveProperty('replyTo')
  })

  it('passes the replied-to message on and marks replies to the bot as addressed', async () => {
    const toBot = await toIncomingMessage(
      message({ referencedMessageId: 'old' }),
      context({
        fetchReferencedMessage: () =>
          Promise.resolve(referenced({ authorId: BOT_ID, isAuthorBot: true })),
      }),
    )
    const toHuman = await toIncomingMessage(
      message({ referencedMessageId: 'old', content: `<@${BOT_ID}> why?` }),
      context({ fetchReferencedMessage: () => Promise.resolve(referenced()) }),
    )

    expect(toBot?.addressedToBot).toBe(true)
    expect(toBot?.replyTo).toMatchObject({ fromSelf: true })
    expect(toBot?.replyTo).not.toHaveProperty('fromBot')
    expect(toHuman?.addressedToBot).toBe(true)
    expect(toHuman?.replyTo).toEqual({
      messageId: 'old',
      author: { id: 'discord:7', name: 'Bob' },
      text: 'the build is red',
      sentAt: new Date(1000),
      attachmentNames: [],
    })
  })

  it('does not treat a reply to someone else as addressed', async () => {
    const result = await toIncomingMessage(
      message({ referencedMessageId: 'old' }),
      context({ fetchReferencedMessage: () => Promise.resolve(referenced()) }),
    )

    expect(result?.addressedToBot).toBe(false)
  })

  it('treats a failed reference lookup as not addressed', async () => {
    const logger = new TestLogger()

    const result = await toIncomingMessage(
      message({ referencedMessageId: 'gone' }),
      context({ logger, fetchReferencedMessage: () => Promise.reject(new Error('404')) }),
    )

    expect(result?.addressedToBot).toBe(false)
    expect(result).not.toHaveProperty('replyTo')
    expect(logger.entries.some((entry) => entry.level === 'debug')).toBe(true)
  })
})
