import { describe, expect, it } from 'vitest'

import type { ChatMessage, HistoryQuery } from '../platform.js'
import { readHistoryTool } from './manager.js'
import type { ReadHistoryResult } from './session.js'

const chat = (id: string, authorId: string): ChatMessage => ({
  messageId: id,
  author: { id: authorId, name: authorId },
  text: `said ${id}`,
  sentAt: new Date(0),
  attachmentNames: [],
})

const sessionWith = (result: ReadHistoryResult) => {
  const queries: HistoryQuery[] = []
  return {
    queries,
    session: {
      readHistory: (query: HistoryQuery) => {
        queries.push(query)
        return Promise.resolve(result)
      },
    },
  }
}

const deps = { maxHistory: 50, isBanned: (id: string) => id === 'discord:troll' }

describe('readHistoryTool', () => {
  it('reads 20 messages by default, capped by the limit, paging back on request', async () => {
    const { session, queries } = sessionWith({ ok: true, messages: [] })

    await readHistoryTool(session, {}, deps)
    await readHistoryTool(session, { limit: 80, before_message_id: 'm9' }, deps)

    expect(queries).toEqual([{ limit: 20 }, { limit: 50, beforeMessageId: 'm9' }])
  })

  it('leaves out what banned people wrote', async () => {
    const { session } = sessionWith({
      ok: true,
      messages: [chat('m1', 'discord:u1'), chat('m2', 'discord:troll'), chat('m3', 'discord:u2')],
    })

    const result = await readHistoryTool(session, {}, deps)

    expect(result.isError).toBe(false)
    expect(result.text).toContain('said m1')
    expect(result.text).toContain('said m3')
    expect(result.text).not.toContain('said m2')
  })

  it('explains why history is unavailable', async () => {
    const unsupported = await readHistoryTool(
      sessionWith({ ok: false, reason: 'unsupported' }).session,
      {},
      deps,
    )
    const noTurn = await readHistoryTool(undefined, {}, deps)

    expect(unsupported).toEqual({ text: expect.stringContaining('platform'), isError: true })
    expect(noTurn.isError).toBe(true)
  })
})
