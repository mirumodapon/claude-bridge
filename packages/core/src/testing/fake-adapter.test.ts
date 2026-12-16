import { describe, expect, it } from 'vitest'

import type { IncomingMessage } from '../platform.js'
import { FakeAdapter } from './fake-adapter.js'

const message: IncomingMessage = {
  ref: { platform: 'discord', spaceId: 'g1', channelId: 'c1' },
  messageId: 'm1',
  author: { id: 'u1', name: 'miru' },
  text: 'hello',
  attachments: [],
  addressedToBot: true,
  receivedAt: new Date(0),
}

describe('FakeAdapter', () => {
  it('delivers emitted messages to the handlers given to start()', async () => {
    const adapter = new FakeAdapter()
    const received: IncomingMessage[] = []
    await adapter.start({ onMessage: (msg) => received.push(msg), onCommand: () => {} })

    adapter.emitMessage(message)

    expect(received).toEqual([message])
  })

  it('refuses to emit events before start()', () => {
    const adapter = new FakeAdapter()

    const act = (): void => adapter.emitMessage(message)

    expect(act).toThrow(expect.objectContaining({ code: 'INVALID_STATE' }))
  })

  it('records render events and closing per renderer', async () => {
    const adapter = new FakeAdapter()
    const renderer = adapter.createRenderer(message.ref, { replyToMessageId: 'm1' })

    renderer.push({ type: 'ack' })
    renderer.push({ type: 'done', durationMs: 10, model: 'claude-sonnet-5-5' })
    await renderer.close()

    expect(adapter.renderers[0]?.events.map((e) => e.type)).toEqual(['ack', 'done'])
    expect(adapter.renderers[0]?.isClosed).toBe(true)
  })

  it('opens a thread named after the message when the platform supports threads', async () => {
    const adapter = new FakeAdapter()

    const ref = await adapter.openThread(message, 'hello')

    expect(ref).toEqual({ ...message.ref, threadId: 'thread-m1' })
    expect(adapter.threadTitles).toEqual(['hello'])
  })

  it('keeps the original conversation when the platform has no threads', async () => {
    const adapter = new FakeAdapter({ platform: 'telegram', capabilities: { threads: false } })

    const ref = await adapter.openThread(message, 'hello')

    expect(ref).toBe(message.ref)
  })

  it('resolves an ask when the test answers it', async () => {
    const adapter = new FakeAdapter()
    const pending = adapter.ask(
      message.ref,
      { title: 'Run tool?', body: 'Bash', choices: [] },
      new AbortController().signal,
    )

    adapter.asks[0]?.answer('allow', 'u1')

    await expect(pending).resolves.toEqual({ choiceId: 'allow', userId: 'u1' })
  })

  it('rejects an ask when its signal aborts', async () => {
    const adapter = new FakeAdapter()
    const controller = new AbortController()
    const pending = adapter.ask(
      message.ref,
      { title: 'Run tool?', body: 'Bash', choices: [] },
      controller.signal,
    )

    controller.abort('timeout')

    await expect(pending).rejects.toMatchObject({ code: 'ABORTED', cause: 'timeout' })
  })
})
