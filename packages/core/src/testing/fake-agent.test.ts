import type { SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'
import { describe, expect, it } from 'vitest'

import { FakeAgent } from './fake-agent.js'

const userMessage = (text: string): SDKUserMessage => ({
  type: 'user',
  message: { role: 'user', content: text },
  parent_tool_use_id: null,
})

async function* inputOf(...texts: string[]): AsyncGenerator<SDKUserMessage> {
  for (const text of texts) yield userMessage(text)
}

async function collect(iterable: AsyncIterable<SDKMessage>): Promise<SDKMessage[]> {
  const messages: SDKMessage[] = []
  for await (const message of iterable) messages.push(message)
  return messages
}

describe('FakeAgent', () => {
  it('answers each input message with the next scripted batch', async () => {
    const replyA = userMessage('reply a')
    const replyB = userMessage('reply b')
    const agent = new FakeAgent([[[replyA], [replyB]]])

    const query = agent.start({ input: inputOf('first', 'second'), options: {} })
    const messages = await collect(query)

    expect(messages).toEqual([replyA, replyB])
    expect(agent.queries[0]?.received.map((m) => m.message.content)).toEqual(['first', 'second'])
  })

  it('uses a fresh script for every start()', () => {
    const agent = new FakeAgent([[], []])

    agent.start({ input: inputOf(), options: {} })
    agent.start({ input: inputOf(), options: {} })

    expect(agent.queries).toHaveLength(2)
  })

  it('fails to start once the scripts run out', () => {
    const agent = new FakeAgent([])

    const act = (): unknown => agent.start({ input: inputOf(), options: {} })

    expect(act).toThrow(expect.objectContaining({ code: 'AGENT_START_FAILED' }))
  })

  it('drops the rest of the current batch after interrupt()', async () => {
    const agent = new FakeAgent([[[userMessage('one'), userMessage('two')]]])
    const query = agent.start({ input: inputOf('go'), options: {} })
    const messages: SDKMessage[] = []

    for await (const message of query) {
      messages.push(message)
      await query.interrupt()
    }

    expect(messages).toHaveLength(1)
    expect(agent.queries[0]?.interruptCount).toBe(1)
  })

  it('records model and permission mode changes', async () => {
    const agent = new FakeAgent([[]])
    const query = agent.start({ input: inputOf(), options: {} })

    await query.setModel('claude-opus-5-5')
    await query.setPermissionMode('plan')

    expect(agent.queries[0]?.model).toBe('claude-opus-5-5')
    expect(agent.queries[0]?.permissionMode).toBe('plan')
  })
})
