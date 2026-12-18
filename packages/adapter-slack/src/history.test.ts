import { describe, expect, it } from 'vitest'
import { type HistoryContext, type SlackHistoryApi, readSlackHistory } from './history.js'

const CONTEXT: HistoryContext = {
  botUserId: 'UBOT',
  botId: 'BBOT',
  userName: (id) => Promise.resolve(id === 'U1' ? 'Alice' : id === 'UBOT' ? 'Claude' : id),
}

function api(overrides: Partial<SlackHistoryApi> = {}): SlackHistoryApi & {
  calls: unknown[]
} {
  const calls: unknown[] = []
  return {
    calls,
    history: (args) => {
      calls.push(['history', args])
      return Promise.resolve({ messages: [] })
    },
    replies: (args) => {
      calls.push(['replies', args])
      return Promise.resolve({ messages: [] })
    },
    ...overrides,
  }
}

describe('readSlackHistory', () => {
  it('reads a channel newest first from Slack and returns it oldest first', async () => {
    const slack = api({
      history: (args) => {
        expect(args).toEqual({ channel: 'C1', limit: 3, latest: '30.0', inclusive: false })
        return Promise.resolve({
          messages: [
            { ts: '20.0', user: 'UBOT', text: 'done' },
            { ts: '15.0', subtype: 'channel_join', user: 'U2', text: 'joined' },
            { ts: '10.0', user: 'U1', text: 'hi <@UBOT>', files: [{ name: 'a.txt' }] },
            { ts: '5.0', bot_id: 'B9', username: 'CI', subtype: 'bot_message', text: 'red' },
          ],
        })
      },
    })

    const messages = await readSlackHistory(
      slack,
      { channel: 'C1' },
      { limit: 3, beforeMessageId: '30.0' },
      CONTEXT,
    )

    expect(messages).toEqual([
      {
        messageId: '5.0',
        author: { id: 'slack:B9', name: 'CI' },
        text: 'red',
        sentAt: new Date(5000),
        attachmentNames: [],
        fromBot: true,
      },
      {
        messageId: '10.0',
        author: { id: 'slack:U1', name: 'Alice' },
        text: 'hi @Claude',
        sentAt: new Date(10_000),
        attachmentNames: ['a.txt'],
      },
      {
        messageId: '20.0',
        author: { id: 'slack:UBOT', name: 'Claude' },
        text: 'done',
        sentAt: new Date(20_000),
        attachmentNames: [],
        fromSelf: true,
      },
    ])
  })

  it('pages through a thread and keeps the newest replies before the given one', async () => {
    const pages: Record<string, unknown> = {
      first: {
        messages: [
          { ts: '1.0', user: 'U1', text: 'question' },
          { ts: '2.0', user: 'U1', text: 'more' },
        ],
        response_metadata: { next_cursor: 'next' },
      },
      next: {
        messages: [
          { ts: '3.0', user: 'U1', text: 'even more' },
          { ts: '4.0', user: 'U1', text: 'latest' },
        ],
      },
    }
    const slack = api({
      replies: (args) => Promise.resolve(pages[args.cursor ?? 'first']),
    })

    const messages = await readSlackHistory(
      slack,
      { channel: 'C1', threadTs: '1.0' },
      { limit: 2, beforeMessageId: '4.0' },
      CONTEXT,
    )

    expect(messages.map((message) => message.text)).toEqual(['more', 'even more'])
  })

  it('returns nothing for a response it cannot read', async () => {
    const slack = api({ history: () => Promise.resolve({ ok: false, messages: 'nope' }) })

    expect(await readSlackHistory(slack, { channel: 'C1' }, { limit: 5 }, CONTEXT)).toEqual([])
  })
})
