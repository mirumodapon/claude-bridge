import { describe, expect, it } from 'vitest'
import { type GateContext, type GateMessage, toIncomingMessage } from './gate.js'
import { RecentIds } from './recent-ids.js'

const BOT = 'UBOT'

function message(overrides: Partial<GateMessage> = {}): GateMessage {
  return {
    source: 'message',
    ts: '1700000000.000100',
    userId: 'U1',
    isBot: false,
    text: 'hello',
    location: { teamId: 'T1', channelId: 'C1', isDirect: false, threadTs: null },
    parentUserId: null,
    attachments: [],
    createdAt: new Date(1_700_000_000_000),
    ...overrides,
  }
}

function context(): GateContext {
  return {
    botUserId: BOT,
    botMessages: new RecentIds(10),
    delivered: new RecentIds(10),
    userName: (id) => Promise.resolve(`name-${id}`),
  }
}

describe('toIncomingMessage', () => {
  it('maps a channel message without addressing the bot', async () => {
    expect(await toIncomingMessage(message(), context())).toEqual({
      ref: { platform: 'slack', spaceId: 'T1', channelId: 'C1' },
      messageId: '1700000000.000100',
      author: { id: 'slack:U1', name: 'name-U1' },
      text: 'hello',
      attachments: [],
      addressedToBot: false,
      receivedAt: new Date(1_700_000_000_000),
    })
  })

  it('treats a mention as addressed and strips it', async () => {
    const incoming = await toIncomingMessage(
      message({ text: `<@${BOT}> fix it <@${BOT}|bot>` }),
      context(),
    )

    expect(incoming).toMatchObject({ addressedToBot: true, text: 'fix it' })
  })

  it('treats IMs and app_mention events as addressed', async () => {
    const im = await toIncomingMessage(
      message({ location: { teamId: 'T1', channelId: 'D1', isDirect: true, threadTs: null } }),
      context(),
    )
    const mention = await toIncomingMessage(message({ source: 'app_mention' }), context())

    expect(im).toMatchObject({
      addressedToBot: true,
      ref: { platform: 'slack', spaceId: 'dm', channelId: 'D1' },
    })
    expect(mention?.addressedToBot).toBe(true)
  })

  it('treats replies in a thread started by the bot as addressed', async () => {
    const inThread = { teamId: 'T1', channelId: 'C1', isDirect: false, threadTs: '1.0' }
    const byParent = await toIncomingMessage(
      message({ location: inThread, parentUserId: BOT }),
      context(),
    )
    const known = context()
    known.botMessages.add('1.0')
    const byRecent = await toIncomingMessage(message({ location: inThread }), known)
    const other = await toIncomingMessage(
      message({ location: inThread, parentUserId: 'U2' }),
      context(),
    )

    expect(byParent).toMatchObject({ addressedToBot: true, ref: { threadId: '1.0' } })
    expect(byRecent?.addressedToBot).toBe(true)
    expect(other?.addressedToBot).toBe(false)
  })

  it('delivers a message once although message and app_mention both arrive', async () => {
    const ctx = context()
    const results = await Promise.all([
      toIncomingMessage(message({ text: `<@${BOT}> hi` }), ctx),
      toIncomingMessage(message({ source: 'app_mention', text: `<@${BOT}> hi` }), ctx),
    ])

    expect(results.filter((result) => result !== null)).toHaveLength(1)
  })

  it('ignores the bot itself', async () => {
    expect(await toIncomingMessage(message({ userId: BOT }), context())).toBeNull()
  })

  it('decodes Slack escapes for the agent', async () => {
    const incoming = await toIncomingMessage(
      message({ text: 'a &lt; b &amp;&amp; <@U2|ann> see <https://x.dev|x>' }),
      context(),
    )

    expect(incoming?.text).toBe('a < b && @ann see https://x.dev')
  })
})
