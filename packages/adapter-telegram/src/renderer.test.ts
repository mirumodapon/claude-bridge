import { FakeClock, type RendererOptions, TestLogger } from '@repo/core'
import { describe, expect, it } from 'vitest'
import { CallbackIds } from './callback-data.js'
import {
  type MessageButton,
  type MessageSink,
  type OutgoingMessage,
  createLiveRenderer,
} from './renderer.js'

interface SinkCall {
  readonly kind: 'send' | 'edit'
  readonly at: number
  readonly id: string
  readonly content: string
  readonly message?: OutgoingMessage
  readonly buttons?: readonly MessageButton[]
}

class FakeSink implements MessageSink {
  readonly calls: SinkCall[] = []
  readonly deleted: string[] = []
  typingCount = 0
  isFailing = false
  readonly #clock: FakeClock
  /** What Discord would show: the buttons currently attached to each message. */
  readonly #buttons = new Map<string, readonly MessageButton[]>()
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

  buttonsOf(id: string): readonly MessageButton[] {
    return this.#buttons.get(id) ?? []
  }

  send(message: OutgoingMessage): Promise<string> {
    if (this.isFailing) throw new Error('telegram down')
    const id = `msg-${this.#nextId}`
    this.#nextId += 1
    this.calls.push({ kind: 'send', at: this.#clock.now(), id, content: message.content, message })
    this.#buttons.set(id, message.buttons ?? [])
    return Promise.resolve(id)
  }

  delete(id: string): Promise<void> {
    if (this.isFailing) return Promise.reject(new Error('platform down'))
    this.deleted.push(id)
    return Promise.resolve()
  }

  edit(id: string, content: string, buttons: readonly MessageButton[]): Promise<void> {
    if (this.isFailing) return Promise.reject(new Error('telegram down'))
    this.calls.push({
      kind: 'edit',
      at: this.#clock.now(),
      id,
      content,
      buttons,
    })
    this.#buttons.set(id, buttons)
    return Promise.resolve()
  }

  sendTyping(): Promise<void> {
    this.typingCount += 1
    return this.isFailing ? Promise.reject(new Error('telegram down')) : Promise.resolve()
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
    callbackIds: new CallbackIds(10),
    displayName: (userId) => (userId === 'telegram:42' ? '小明 [admin]' : undefined),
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
    expect(sink.sends[0]?.message?.isSilent).toBe(true)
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

  it('refreshes typing every 4 seconds until done', async () => {
    const { sink, renderer, advance } = setup()
    renderer.push({ type: 'ack' })
    await settle()

    await advance(8000)
    renderer.push({ type: 'done', durationMs: 8000, model: 'm' })
    await advance(8000)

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
    const { sink, renderer } = setup({ mentionUserIdOnDone: 'telegram:42' })
    renderer.push({ type: 'ack' })
    renderer.push({ type: 'text_delta', text: 'answer' })
    renderer.push({ type: 'done', durationMs: 12_000, costUsd: 0.1234, model: 'm' })

    await renderer.close()

    expect(sink.latest('msg-1')).toBe('✅ 完成 · 12 秒 · $0.12\n\nanswer')
    expect(sink.sends).toHaveLength(1)
  })

  it('sends a new mention message when a long turn finishes', async () => {
    const { sink, renderer } = setup({ mentionUserIdOnDone: 'telegram:42' })
    renderer.push({ type: 'ack' })
    renderer.push({ type: 'done', durationMs: 42_000, model: 'm' })

    await renderer.close()

    expect(sink.latest('msg-1')).toBe('✅ 完成 · 42 秒')
    expect(sink.sends[1]?.content).toBe('[小明 admin](tg://user?id=42) 完成了（42 秒）')
    expect(sink.sends[1]?.message?.isSilent).toBe(false)
  })

  it('falls back to a generic name when the user is unknown', async () => {
    const { sink, renderer } = setup({ mentionUserIdOnDone: 'telegram:7' })
    renderer.push({ type: 'ack' })
    renderer.push({ type: 'done', durationMs: 42_000, model: 'm' })

    await renderer.close()

    expect(sink.sends[1]?.content).toBe('[你](tg://user?id=7) 完成了（42 秒）')
  })

  it('does not mention users of other platforms', async () => {
    const { sink, renderer } = setup({ mentionUserIdOnDone: 'discord:42' })
    renderer.push({ type: 'ack' })
    renderer.push({ type: 'done', durationMs: 42_000, model: 'm' })

    await renderer.close()

    expect(sink.sends).toHaveLength(1)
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
    expect(sink.sends[1]?.message?.isSilent).toBe(false)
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

describe('live renderer turn buttons', () => {
  const STOP: MessageButton = { data: 't:s:t1', label: '中斷', style: 'danger' }
  const RETRY: MessageButton = { data: 't:r:t1', label: '重試', style: 'primary' }

  it('shows a stop button while stalled and removes it on progress', async () => {
    const { sink, renderer, advance } = setup({ turnId: 't1' })
    renderer.push({ type: 'ack' })
    await settle()

    expect(sink.sends[0]?.message?.buttons).toBeUndefined()

    renderer.push({ type: 'stalled', sinceMs: 120_000 })
    await advance(1000)

    expect(sink.buttonsOf('msg-1')).toEqual([STOP])

    renderer.push({ type: 'text_delta', text: 'back' })
    await advance(1000)

    expect(sink.latest('msg-1')).toBe('⏳ 思考中…\n\nback')
    expect(sink.buttonsOf('msg-1')).toEqual([])
  })

  it.each([
    { type: 'tool_start', id: 'x', name: 'Read', summary: '📖 a' },
    { type: 'tool_end', id: 'x', ok: true },
    { type: 'permission_wait', tool: 'Bash' },
  ] as const)('ends the stall on $type', async (event) => {
    const { sink, renderer, advance } = setup({ turnId: 't1' })
    renderer.push({ type: 'ack' })
    renderer.push({ type: 'stalled', sinceMs: 60_000 })
    await advance(1000)

    expect(sink.buttonsOf('msg-1')).toEqual([STOP])

    renderer.push(event)
    await advance(1000)

    expect(sink.buttonsOf('msg-1')).toEqual([])
  })

  it('puts the stop button on the first message only', async () => {
    const { sink, renderer, advance } = setup({ turnId: 't1' }, 400)
    renderer.push({ type: 'ack' })
    renderer.push({ type: 'text_delta', text: 'word '.repeat(200) })
    await settle()
    renderer.push({ type: 'stalled', sinceMs: 60_000 })
    await advance(1000)

    expect(sink.sends.length).toBeGreaterThan(1)
    expect(sink.buttonsOf('msg-1')).toEqual([STOP])
    for (const send of sink.sends.slice(1)) expect(sink.buttonsOf(send.id)).toEqual([])
  })

  it('throttles button changes with the content edits', async () => {
    const { sink, renderer, advance } = setup({ turnId: 't1' })
    renderer.push({ type: 'ack' })
    await settle()

    renderer.push({ type: 'stalled', sinceMs: 60_000 })
    await advance(999)

    expect(sink.edits).toHaveLength(0)

    await advance(1)

    expect(sink.edits).toHaveLength(1)
    expect(sink.edits[0]?.buttons).toEqual([STOP])
  })

  it('removes the stop button when the turn finishes while stalled', async () => {
    const { sink, renderer, advance } = setup({ turnId: 't1' })
    renderer.push({ type: 'ack' })
    renderer.push({ type: 'stalled', sinceMs: 60_000 })
    await advance(1000)
    renderer.push({ type: 'done', durationMs: 70_000, model: 'm' })

    await renderer.close()

    expect(sink.latest('msg-1')).toBe('✅ 完成 · 1 分 10 秒')
    expect(sink.buttonsOf('msg-1')).toEqual([])
  })

  it('shows a retry button on a retryable error that survives close', async () => {
    const { sink, renderer, clock } = setup({ turnId: 't1' })
    renderer.push({ type: 'ack' })
    await settle()
    renderer.push({ type: 'text_delta', text: 'partial' })
    await settle()
    renderer.push({ type: 'error', kind: 'overloaded', message: '服務忙碌', retryable: true })

    await renderer.close()

    expect(sink.latest('msg-1')).toBe('❌ 服務忙碌\n\npartial')
    expect(sink.buttonsOf('msg-1')).toEqual([RETRY])
    expect(sink.sends[1]?.message?.buttons).toBeUndefined()
    expect(clock.pendingTimers).toBe(0)
  })

  it('sends the retry button with the first message when the turn fails immediately', async () => {
    const { sink, renderer } = setup({ turnId: 't1' })
    renderer.push({ type: 'error', kind: 'overloaded', message: '服務忙碌', retryable: true })

    await renderer.close()

    expect(sink.sends[0]?.message?.buttons).toEqual([RETRY])
  })

  it('replaces the stop button with retry on a retryable error', async () => {
    const { sink, renderer, advance } = setup({ turnId: 't1' })
    renderer.push({ type: 'ack' })
    renderer.push({ type: 'stalled', sinceMs: 60_000 })
    await advance(1000)
    renderer.push({ type: 'error', kind: 'timeout', message: '超過時間上限', retryable: true })
    renderer.push({ type: 'stalled', sinceMs: 90_000 })

    await renderer.close()

    expect(sink.buttonsOf('msg-1')).toEqual([RETRY])
  })

  it('leaves no buttons on a non-retryable error or done', async () => {
    for (const final of [
      { type: 'error', kind: 'budget', message: '超過預算', retryable: false },
      { type: 'done', durationMs: 1000, model: 'm' },
    ] as const) {
      const { sink, renderer, advance } = setup({ turnId: 't1' })
      renderer.push({ type: 'ack' })
      renderer.push({ type: 'stalled', sinceMs: 60_000 })
      await advance(1000)
      renderer.push(final)

      await renderer.close()

      expect(sink.buttonsOf('msg-1')).toEqual([])
    }
  })

  it('never touches buttons without a turn id', async () => {
    const { sink, renderer, advance } = setup()
    renderer.push({ type: 'ack' })
    renderer.push({ type: 'stalled', sinceMs: 60_000 })
    await advance(1000)
    renderer.push({ type: 'error', kind: 'overloaded', message: '服務忙碌', retryable: true })

    await renderer.close()

    expect(sink.calls.every((call) => (call.buttons ?? []).length === 0)).toBe(true)
    expect(sink.calls.every((call) => call.message?.buttons === undefined)).toBe(true)
  })

  it('uses a short token for turn ids that do not fit in callback data', async () => {
    const { sink, renderer } = setup({ turnId: 'turn id with spaces' })
    renderer.push({ type: 'error', kind: 'overloaded', message: '服務忙碌', retryable: true })

    await renderer.close()

    expect(sink.sends[0]?.message?.buttons).toEqual([{ ...RETRY, data: 't:r:~0' }])
  })
})

describe('reply styles', () => {
  const STOP: MessageButton = { data: 't:s:t1', label: '中斷', style: 'danger' }

  it('final keeps the text back until the turn ends, while status and tools update', async () => {
    const { sink, renderer, advance } = setup({ replyStyle: 'final' })
    renderer.push({ type: 'ack' })
    renderer.push({ type: 'text_delta', text: 'partial answer' })
    renderer.push({ type: 'tool_start', id: 'x', name: 'Read', summary: '📖 a.ts' })
    await advance(1000)

    expect(sink.sends).toHaveLength(1)
    expect(sink.latest('msg-1')).toContain('📖 a.ts')
    expect(sink.latest('msg-1')).not.toContain('partial answer')

    renderer.push({ type: 'tool_end', id: 'x', ok: true })
    renderer.push({ type: 'done', durationMs: 12_000, costUsd: 0.1234, model: 'm' })
    await renderer.close()

    expect(sink.latest('msg-1')).toContain('✅ 完成 · 12 秒 · $0.12')
    expect(sink.latest('msg-1')).toContain('partial answer')
  })

  it('quiet posts nothing until the turn ends, then sends the whole reply', async () => {
    const { sink, renderer, advance } = setup({ replyStyle: 'quiet' })
    renderer.push({ type: 'ack' })
    renderer.push({ type: 'text_delta', text: 'answer' })
    renderer.push({ type: 'tool_start', id: 'x', name: 'Read', summary: '📖 a.ts' })
    await advance(5000)

    expect(sink.calls).toHaveLength(0)

    renderer.push({ type: 'tool_end', id: 'x', ok: true })
    renderer.push({ type: 'done', durationMs: 12_000, costUsd: 0.1234, model: 'm' })
    await renderer.close()

    expect(sink.sends).toHaveLength(1)
    expect(sink.edits).toHaveLength(0)
    expect(sink.sends[0]?.content).toContain('✅ 完成 · 12 秒 · $0.12')
    expect(sink.sends[0]?.content).toContain('answer')
  })

  it('quiet shows the reply once it stalls so the stop button can appear', async () => {
    const { sink, renderer, advance } = setup({ replyStyle: 'quiet', turnId: 't1' })
    renderer.push({ type: 'ack' })
    renderer.push({ type: 'text_delta', text: 'answer' })
    await advance(1000)
    expect(sink.calls).toHaveLength(0)

    renderer.push({ type: 'stalled', sinceMs: 120_000 })
    await advance(1000)

    expect(sink.sends).toHaveLength(1)
    expect(sink.buttonsOf('msg-1')).toEqual([STOP])
    expect(sink.latest('msg-1')).not.toContain('answer')
  })

  it('quiet still sends the reply when the renderer closes without a done event', async () => {
    const { sink, renderer } = setup({ replyStyle: 'quiet' })
    renderer.push({ type: 'ack' })
    renderer.push({ type: 'text_delta', text: 'answer' })

    await renderer.close()

    expect(sink.sends).toHaveLength(1)
    expect(sink.sends[0]?.content).toContain('answer')
  })
})

describe('skipped replies', () => {
  it('removes what was posted and sends nothing more, not even the done mention', async () => {
    const { sink, renderer, advance } = setup({ mentionUserIdOnDone: 'telegram:42' })
    renderer.push({ type: 'ack' })
    renderer.push({ type: 'text_delta', text: 'not needed' })
    await advance(1000)
    expect(sink.sends).toHaveLength(1)

    renderer.push({ type: 'skipped' })
    await renderer.close()

    expect(sink.deleted).toEqual(['msg-1'])
    expect(sink.sends).toHaveLength(1)
  })

  it('quiet posts nothing at all', async () => {
    const { sink, renderer, advance } = setup({ replyStyle: 'quiet' })
    renderer.push({ type: 'ack' })
    renderer.push({ type: 'text_delta', text: 'not needed' })
    await advance(5000)
    renderer.push({ type: 'skipped' })
    await renderer.close()

    expect(sink.calls).toHaveLength(0)
    expect(sink.deleted).toEqual([])
  })

  it('logs a failed delete instead of throwing', async () => {
    const { sink, renderer, logger, advance } = setup()
    renderer.push({ type: 'ack' })
    await advance(1000)
    sink.isFailing = true
    renderer.push({ type: 'skipped' })
    await renderer.close()

    expect(logger.entries.some((entry) => entry.msg === 'failed to delete message')).toBe(true)
  })
})
