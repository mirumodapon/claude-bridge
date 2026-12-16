import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'
import { describe, expect, it } from 'vitest'

import { InputStream } from './input-stream.js'

const message = (text: string): SDKUserMessage => ({
  type: 'user',
  message: { role: 'user', content: text },
  parent_tool_use_id: null,
})

describe('InputStream', () => {
  it('yields messages pushed before iteration starts', async () => {
    const stream = new InputStream()
    stream.push(message('a'))
    stream.push(message('b'))
    stream.close()

    const texts: unknown[] = []
    for await (const m of stream) texts.push(m.message.content)

    expect(texts).toEqual(['a', 'b'])
  })

  it('wakes a waiting consumer when a message is pushed later', async () => {
    const stream = new InputStream()
    const iterator = stream[Symbol.asyncIterator]()
    const pending = iterator.next()

    stream.push(message('late'))

    await expect(pending).resolves.toMatchObject({
      done: false,
      value: { message: { content: 'late' } },
    })
  })

  it('ends a waiting consumer on close and ignores later pushes', async () => {
    const stream = new InputStream()
    const iterator = stream[Symbol.asyncIterator]()
    const pending = iterator.next()

    stream.close()
    stream.push(message('ignored'))

    await expect(pending).resolves.toEqual({ value: undefined, done: true })
    await expect(iterator.next()).resolves.toEqual({ value: undefined, done: true })
  })

  it('closes itself when the consumer stops early', async () => {
    const stream = new InputStream()
    stream.push(message('a'))

    for await (const m of stream) {
      expect(m.message.content).toBe('a')
      break
    }

    expect(stream.isClosed).toBe(true)
  })
})
