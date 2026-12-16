import { TestLogger } from '@repo/core'
import { describe, expect, it } from 'vitest'
import { type GateContext, type GateMessage, toIncomingMessage } from './gate.js'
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

function context(overrides: Partial<GateContext> = {}): GateContext {
  return {
    botUserId: BOT_ID,
    recentIds: new RecentIds(200),
    logger: new TestLogger(),
    fetchMessageAuthorId: () => Promise.resolve(null),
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

  it('treats a reply to a recently sent bot message as addressed without fetching', async () => {
    const recentIds = new RecentIds(200)
    recentIds.add('bot-msg')
    let fetches = 0

    const result = await toIncomingMessage(
      message({ referencedMessageId: 'bot-msg' }),
      context({
        recentIds,
        fetchMessageAuthorId: () => {
          fetches += 1
          return Promise.resolve(null)
        },
      }),
    )

    expect(result?.addressedToBot).toBe(true)
    expect(fetches).toBe(0)
  })

  it('fetches the referenced message when it is not in the recent set', async () => {
    const fromBot = await toIncomingMessage(
      message({ referencedMessageId: 'old' }),
      context({ fetchMessageAuthorId: () => Promise.resolve(BOT_ID) }),
    )
    const fromHuman = await toIncomingMessage(
      message({ referencedMessageId: 'old' }),
      context({ fetchMessageAuthorId: () => Promise.resolve('7') }),
    )

    expect(fromBot?.addressedToBot).toBe(true)
    expect(fromHuman?.addressedToBot).toBe(false)
  })

  it('treats a failed reference lookup as not addressed', async () => {
    const logger = new TestLogger()

    const result = await toIncomingMessage(
      message({ referencedMessageId: 'gone' }),
      context({ logger, fetchMessageAuthorId: () => Promise.reject(new Error('404')) }),
    )

    expect(result?.addressedToBot).toBe(false)
    expect(logger.entries.some((entry) => entry.level === 'debug')).toBe(true)
  })
})
