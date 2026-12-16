import { type AskPrompt, FakeClock, SequentialIds, TestLogger } from '@repo/core'
import { describe, expect, it } from 'vitest'
import {
  ASK_MAX_WAIT_MS,
  type AskPressAction,
  AskRegistry,
  type AskSink,
  type CallbackPress,
} from './ask.js'
import { CallbackIds } from './callback-data.js'
import type { MessageButton } from './renderer.js'

const PROMPT: AskPrompt = {
  title: '要執行指令嗎？',
  body: '`rm -rf dist`',
  detail: 'full command',
  choices: [
    { id: 'allow', label: '允許', style: 'primary' },
    { id: 'deny', label: '拒絕', style: 'danger' },
  ],
  allowedUserIds: ['telegram:42'],
}

class FakeAskSink implements AskSink {
  content = ''
  buttons: readonly MessageButton[] = []
  finishedWith: string | null = null
  isFailing = false

  send(content: string, buttons: readonly MessageButton[]) {
    if (this.isFailing) return Promise.reject(new Error('chat not found'))
    this.content = content
    this.buttons = buttons
    return Promise.resolve({
      finish: (text: string) => {
        this.finishedWith = text
        return Promise.resolve()
      },
    })
  }
}

interface RecordedPress extends CallbackPress {
  readonly answers: (string | undefined)[]
  readonly updates: string[]
  readonly chat: string[]
}

function press(userId = 42, userName = '小明'): RecordedPress {
  const answers: (string | undefined)[] = []
  const updates: string[] = []
  const chat: string[] = []
  return {
    userId,
    userName,
    answers,
    updates,
    chat,
    answer: (alert) => {
      answers.push(alert)
      return Promise.resolve()
    },
    update: (text) => {
      updates.push(text)
      return Promise.resolve()
    },
    replyInChat: (text) => {
      chat.push(text)
      return Promise.resolve()
    },
  }
}

const choose = (index: number, ref = 'req-1'): AskPressAction => ({ kind: 'choice', ref, index })
const detail = (ref = 'req-1'): AskPressAction => ({ kind: 'detail', ref })

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await Promise.resolve()
}

function setup(ids = new SequentialIds('req')) {
  const clock = new FakeClock()
  const registry = new AskRegistry({
    clock,
    logger: new TestLogger(),
    ids,
    callbackIds: new CallbackIds(10),
    maxMessageLength: 4000,
  })
  return { clock, registry, sink: new FakeAskSink() }
}

describe('AskRegistry', () => {
  it('sends the prompt with one button per choice plus a detail button', async () => {
    const { registry, sink } = setup()

    void registry.ask(sink, PROMPT, new AbortController().signal).catch(() => undefined)
    await settle()

    expect(sink.content).toBe('**要執行指令嗎？**\n\n`rm -rf dist`')
    expect(sink.buttons).toEqual([
      { data: 'a:req-1:0', label: '允許', style: 'primary' },
      { data: 'a:req-1:1', label: '拒絕', style: 'danger' },
      { data: 'a:req-1:d', label: '看更多', style: 'neutral' },
    ])
  })

  it('uses a short token when the request id does not fit in callback data', async () => {
    const { registry, sink } = setup(
      new SequentialIds('a-very-long-request-id-prefix-that-overflows'),
    )

    const pending = registry.ask(sink, PROMPT, new AbortController().signal)
    await settle()
    await registry.handlePress(press(), choose(0, '~0'))

    expect(sink.buttons[0]?.data).toBe('a:~0:0')
    await expect(pending).resolves.toMatchObject({ choiceId: 'allow' })
  })

  it('resolves with the choice of an allowed user and replaces the buttons', async () => {
    const { registry, sink, clock } = setup()
    const pending = registry.ask(sink, PROMPT, new AbortController().signal)
    await settle()
    const click = press()

    await registry.handlePress(click, choose(1))

    await expect(pending).resolves.toEqual({ choiceId: 'deny', userId: 'telegram:42' })
    expect(click.answers).toEqual([undefined])
    expect(click.updates).toEqual(['✅ 小明 選擇了「拒絕」'])
    expect(clock.pendingTimers).toBe(0)
  })

  it('refuses users who are not allowed with a pop-up', async () => {
    const { registry, sink } = setup()
    const pending = registry.ask(sink, PROMPT, new AbortController().signal)
    await settle()
    const stranger = press(7)

    await registry.handlePress(stranger, choose(0))
    await registry.handlePress(press(), choose(0))

    expect(stranger.answers).toEqual(['你沒有權限回答這個確認。'])
    expect(stranger.updates).toEqual([])
    await expect(pending).resolves.toMatchObject({ choiceId: 'allow' })
  })

  it('lets anyone answer when no allow list is given', async () => {
    const { registry, sink } = setup()
    const { allowedUserIds: _ignored, ...open } = PROMPT
    const pending = registry.ask(sink, open, new AbortController().signal)
    await settle()

    await registry.handlePress(press(7), choose(0))

    await expect(pending).resolves.toEqual({ choiceId: 'allow', userId: 'telegram:7' })
  })

  it('shows a short detail in a pop-up without answering', async () => {
    const { registry, sink } = setup()
    void registry.ask(sink, PROMPT, new AbortController().signal).catch(() => undefined)
    await settle()
    const click = press(7)

    await registry.handlePress(click, detail())

    expect(click.answers).toEqual(['full command'])
    expect(click.updates).toEqual([])
  })

  it('posts a long detail in the chat', async () => {
    const { registry, sink } = setup()
    const long = 'x'.repeat(201)
    void registry
      .ask(sink, { ...PROMPT, detail: long }, new AbortController().signal)
      .catch(() => undefined)
    await settle()
    const click = press(7)

    await registry.handlePress(click, detail())

    expect(click.answers).toEqual([undefined])
    expect(click.chat).toEqual([long])
  })

  it('tells late clicks that the prompt was already answered', async () => {
    const { registry, sink } = setup()
    const pending = registry.ask(sink, PROMPT, new AbortController().signal)
    await settle()
    await registry.handlePress(press(), choose(0))
    const late = press()

    await registry.handlePress(late, choose(1))

    await expect(pending).resolves.toMatchObject({ choiceId: 'allow' })
    expect(late.answers).toEqual(['已經回答過了。'])
  })

  it('rejects out-of-range choices', async () => {
    const { registry, sink } = setup()
    void registry.ask(sink, PROMPT, new AbortController().signal).catch(() => undefined)
    await settle()
    const click = press()

    await registry.handlePress(click, choose(5))

    expect(click.answers).toEqual(['這個確認已經失效了。'])
  })

  it('marks the prompt expired and rejects with ABORTED when the signal aborts', async () => {
    const { registry, sink } = setup()
    const controller = new AbortController()
    const pending = registry.ask(sink, PROMPT, controller.signal)
    await settle()

    controller.abort('permission timeout')

    await expect(pending).rejects.toMatchObject({ code: 'ABORTED', cause: 'permission timeout' })
    expect(sink.finishedWith).toBe('⌛ 已逾時或已取消')
  })

  it('gives up after its own maximum wait', async () => {
    const { registry, sink, clock } = setup()
    const pending = registry.ask(sink, PROMPT, new AbortController().signal)
    await settle()

    clock.advance(ASK_MAX_WAIT_MS)

    await expect(pending).rejects.toMatchObject({ code: 'TIMEOUT' })
    expect(sink.finishedWith).toBe('⌛ 已逾時或已取消')
  })

  it('rejects immediately when the signal is already aborted', async () => {
    const { registry, sink } = setup()
    const controller = new AbortController()
    controller.abort()

    await expect(registry.ask(sink, PROMPT, controller.signal)).rejects.toMatchObject({
      code: 'ABORTED',
    })
    expect(sink.content).toBe('')
  })

  it('wraps send failures as PLATFORM_API errors', async () => {
    const { registry, sink } = setup()
    sink.isFailing = true

    await expect(registry.ask(sink, PROMPT, new AbortController().signal)).rejects.toMatchObject({
      code: 'PLATFORM_API',
    })
  })

  it('answers unknown buttons and expired tokens', async () => {
    const { registry } = setup()
    const unknown = press()
    const expired = press()

    await registry.handlePress(unknown, choose(0, 'nope'))
    await registry.handlePress(expired, detail('~9'))

    expect(unknown.answers).toEqual(['這個確認已經失效了。'])
    expect(expired.answers).toEqual(['這個確認已經失效了。'])
  })
})
