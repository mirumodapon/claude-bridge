import { FakeClock, type RendererOptions, TestLogger } from '@repo/core'
import { describe, expect, it } from 'vitest'
import { type MessageSink, type OutgoingMessage, createLiveRenderer } from './renderer.js'

interface SinkCall {
  readonly kind: 'send' | 'edit'
  readonly at: number
  readonly id: string
  readonly content: string
  readonly message?: OutgoingMessage
}

class FakeSink implements MessageSink {
  readonly calls: SinkCall[] = []
  typingCount = 0
  isFailing = false
  readonly #clock: FakeClock
  #nextId = 1

  constructor(clock: FakeClock) {
    this.#clock = clock
  }

  get sends(): readonly SinkCall[] {
    return this.calls.filter((call) => call.kind === 'send')
  }

  get edits(): readonly SinkCall[] {
    return this.calls.filter((call) => call.kind === 'edit')
  }

  latest(id: string): string | undefined {
    return this.calls.findLast((call) => call.id === id)?.content
  }

  send(message: OutgoingMessage): Promise<string> {
    if (this.isFailing) throw new Error('discord down')
    const id = `msg-${this.#nextId}`
    this.#nextId += 1
    this.calls.push({ kind: 'send', at: this.#clock.now(), id, content: message.content, message })
    return Promise.resolve(id)
  }

  edit(id: string, content: string): Promise<void> {
    if (this.isFailing) return Promise.reject(new Error('discord down'))
    this.calls.push({ kind: 'edit', at: this.#clock.now(), id, content })
    return Promise.resolve()
  }

  sendTyping(): Promise<void> {
    this.typingCount += 1
    return this.isFailing ? Promise.reject(new Error('discord down')) : Promise.resolve()
  }
}

async function settle(): Promise<void> {
  for (let i = 0; i < 50; i += 1) await Promise.resolve()
}

function setup(options: RendererOptions = {}, maxMessageLength = 2000) {
  const clock = new FakeClock()
  const sink = new FakeSink(clock)
  const logger = new TestLogger()
  const renderer = createLiveRenderer({
    sink,
    clock,
    logger,
    options,
    maxMessageLength,
    minEditIntervalMs: 1000,
    doneMentionThresholdMs: 30_000,
  })
  const advance = async (ms: number): Promise<void> => {
    await settle()
    clock.advance(ms)
    await settle()
  }
  return { clock, sink, logger, renderer, advance }
}

describe('live renderer', () => {
  it('sends a visible reply and starts typing as soon as it is acked', async () => {
    const { sink, renderer } = setup({ replyToMessageId: 'user-msg' })

    renderer.push({ type: 'ack' })
    await settle()

    expect(sink.sends).toHaveLength(1)
    expect(sink.sends[0]?.content).toBe('⏳ 思考中…')
    expect(sink.sends[0]?.message?.replyToMessageId).toBe('user-msg')
    expect(sink.sends[0]?.message?.mentionUserIds).toEqual([])
    expect(sink.typingCount).toBe(1)
  })

  it('keeps the banner above the status line', async () => {
    const { sink, renderer } = setup({ banner: '⚠️ 全部允許模式' })

    renderer.push({ type: 'ack' })
    await settle()

    expect(sink.sends[0]?.content).toBe('⚠️ 全部允許模式\n⏳ 思考中…')
  })

  it('shows the queue position on ack', async () => {
    const { sink, renderer } = setup()

    renderer.push({ type: 'ack', queuePosition: 2 })
    await settle()

    expect(sink.sends[0]?.content).toBe('⏳ 排隊中（第 2 位）')
  })

  it('refreshes typing every 8 seconds until done', async () => {
    const { sink, renderer, advance } = setup()
    renderer.push({ type: 'ack' })
    await settle()

    await advance(16_000)
    renderer.push({ type: 'done', durationMs: 16_000, model: 'm' })
    await advance(16_000)

    expect(sink.typingCount).toBe(3)
  })

  it('coalesces rapid text into at most one edit per second', async () => {
    const { sink, renderer, advance } = setup()
    renderer.push({ type: 'ack' })
    await settle()

    renderer.push({ type: 'text_delta', text: 'Hel' })
    renderer.push({ type: 'text_delta', text: 'lo' })
    await advance(500)
    renderer.push({ type: 'text_delta', text: ' world' })
    await advance(499)

    expect(sink.edits).toHaveLength(0)

    await advance(1)

    expect(sink.edits).toHaveLength(1)
    expect(sink.edits[0]?.content).toBe('⏳ 思考中…\n\nHello world')

    renderer.push({ type: 'text_delta', text: '!' })
    await advance(999)

    expect(sink.edits).toHaveLength(1)

    await advance(1)

    expect(sink.edits).toHaveLength(2)
    expect(sink.edits.map((edit) => edit.at)).toEqual([1000, 2000])
  })

  it('separates text blocks with a blank line', async () => {
    const { sink, renderer } = setup()
    renderer.push({ type: 'ack' })
    renderer.push({ type: 'text_delta', text: 'one' })
    renderer.push({ type: 'text_block_end' })
    renderer.push({ type: 'text_delta', text: 'two' })

    await renderer.close()

    expect(sink.latest('msg-1')).toBe('⏳ 思考中…\n\none\n\ntwo')
  })

  it('renders tool lines and updates them when tools finish', async () => {
    const { sink, renderer, advance } = setup()
    renderer.push({ type: 'ack' })
    renderer.push({ type: 'tool_start', id: 't1', name: 'Read', summary: '📖 src/a.ts' })
    renderer.push({ type: 'tool_start', id: 't2', name: 'Bash', summary: '🔧 $ pnpm test' })
    await advance(1000)

    expect(sink.latest('msg-1')).toBe('⏳ 思考中…\n⏳ 📖 src/a.ts\n⏳ 🔧 $ pnpm test')

    renderer.push({ type: 'tool_end', id: 't1', ok: true })
    renderer.push({ type: 'tool_end', id: 't2', ok: false })
    await advance(1000)

    expect(sink.latest('msg-1')).toBe('⏳ 思考中…\n✅ 📖 src/a.ts\n❌ 🔧 $ pnpm test')
  })

  it('shows permission and stall states in the status line', async () => {
    const { sink, renderer, advance } = setup()
    renderer.push({ type: 'ack' })
    renderer.push({ type: 'permission_wait', tool: 'Bash' })
    await advance(1000)

    expect(sink.latest('msg-1')).toBe('🔐 等待確認：Bash')

    renderer.push({ type: 'stalled', sinceMs: 120_000 })
    await advance(1000)

    expect(sink.latest('msg-1')).toBe('⚠️ 似乎卡住了（120 秒沒有進展）')
  })

  it('continues in a new message when the text overflows', async () => {
    const { sink, renderer, advance } = setup({}, 400)
    renderer.push({ type: 'ack' })
    await settle()

    renderer.push({ type: 'text_delta', text: 'word '.repeat(200) })
    await settle()

    expect(sink.sends.length).toBeGreaterThan(1)
    expect(sink.sends.slice(1).every((send) => send.message?.replyToMessageId === undefined)).toBe(
      true,
    )

    await advance(1000)

    for (const send of sink.sends) {
      expect(sink.latest(send.id)?.length).toBeLessThanOrEqual(300)
    }
    const shown = sink.sends.map((send) => sink.latest(send.id) ?? '').join(' ')
    expect(shown.match(/word/g)).toHaveLength(200)
  })

  it('shows the summary on done without a mention for short turns', async () => {
    const { sink, renderer } = setup({ mentionUserIdOnDone: 'discord:42' })
    renderer.push({ type: 'ack' })
    renderer.push({ type: 'text_delta', text: 'answer' })
    renderer.push({ type: 'done', durationMs: 12_000, costUsd: 0.1234, model: 'm' })

    await renderer.close()

    expect(sink.latest('msg-1')).toBe('✅ 完成 · 12 秒 · $0.12\n\nanswer')
    expect(sink.sends).toHaveLength(1)
  })

  it('sends a new mention message when a long turn finishes', async () => {
    const { sink, renderer } = setup({ mentionUserIdOnDone: 'discord:42' })
    renderer.push({ type: 'ack' })
    renderer.push({ type: 'done', durationMs: 42_000, model: 'm' })

    await renderer.close()

    expect(sink.latest('msg-1')).toBe('✅ 完成 · 42 秒')
    expect(sink.sends[1]?.content).toBe('<@42> 完成了（42 秒）')
    expect(sink.sends[1]?.message?.mentionUserIds).toEqual(['42'])
  })

  it('does not mention anyone on a long turn without a mention target', async () => {
    const { sink, renderer } = setup()
    renderer.push({ type: 'ack' })
    renderer.push({ type: 'done', durationMs: 60_000, model: 'm' })

    await renderer.close()

    expect(sink.sends).toHaveLength(1)
  })

  it('shows errors in the status line and as a separate message', async () => {
    const { sink, renderer, clock } = setup()
    renderer.push({ type: 'ack' })
    renderer.push({ type: 'error', kind: 'timeout', message: '超過時間上限', retryable: false })

    await renderer.close()

    expect(sink.latest('msg-1')).toBe('❌ 超過時間上限')
    expect(sink.sends[1]?.content).toBe('❌ 超過時間上限')
    expect(clock.pendingTimers).toBe(0)
  })

  it('flushes pending edits on close and clears every timer', async () => {
    const { sink, renderer, clock } = setup()
    renderer.push({ type: 'ack' })
    await settle()
    renderer.push({ type: 'text_delta', text: 'pending' })
    await settle()

    await renderer.close()

    expect(sink.latest('msg-1')).toBe('⏳ 思考中…\n\npending')
    expect(clock.pendingTimers).toBe(0)
  })

  it('resolves close and logs when the sink keeps failing', async () => {
    const { sink, renderer, logger, clock } = setup()
    sink.isFailing = true

    renderer.push({ type: 'ack' })
    renderer.push({ type: 'text_delta', text: 'lost' })
    renderer.push({ type: 'done', durationMs: 50_000, model: 'm' })
    await renderer.close()

    expect(logger.entries.some((entry) => entry.msg === 'failed to send message')).toBe(true)
    expect(clock.pendingTimers).toBe(0)
  })

  it('logs edit failures without retrying the same content', async () => {
    const { sink, renderer, logger, advance } = setup()
    renderer.push({ type: 'ack' })
    await settle()
    sink.isFailing = true

    renderer.push({ type: 'text_delta', text: 'x' })
    await advance(5000)

    expect(
      logger.entries.filter((entry) => entry.msg === 'failed to edit live message'),
    ).toHaveLength(1)
  })

  it('ignores events after close', async () => {
    const { sink, renderer } = setup()
    renderer.push({ type: 'ack' })
    await renderer.close()

    renderer.push({ type: 'text_delta', text: 'late' })
    await settle()

    expect(sink.calls).toHaveLength(1)
  })
})
