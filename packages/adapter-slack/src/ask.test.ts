import { type AskPrompt, FakeClock, SequentialIds, TestLogger } from '@repo/core'
import { describe, expect, it } from 'vitest'
import { AskRegistry, type AskSink, type ButtonPress } from './ask.js'
import type { MessageButton } from './blocks.js'

const PROMPT: AskPrompt = {
  title: '要執行指令嗎？',
  body: '`rm -rf dist`',
  detail: 'full command',
  choices: [
    { id: 'allow', label: '允許', style: 'primary' },
    { id: 'deny', label: '拒絕', style: 'danger' },
  ],
  allowedUserIds: ['slack:U42'],
}

class FakeAskSink implements AskSink {
  content = ''
  buttons: readonly MessageButton[] = []
  finishedWith: string | null = null
  isFailing = false

  send(content: string, buttons: readonly MessageButton[]) {
    if (this.isFailing) return Promise.reject(new Error('missing access'))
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

interface RecordedPress extends ButtonPress {
  readonly ephemeral: string[]
  readonly updates: string[]
}

function press(actionId: string, userId = 'U42', userName = '小明'): RecordedPress {
  const ephemeral: string[] = []
  const updates: string[] = []
  return {
    actionId,
    userId,
    userName,
    ephemeral,
    updates,
    replyEphemeral: (text) => {
      ephemeral.push(text)
      return Promise.resolve()
    },
    update: (text) => {
      updates.push(text)
      return Promise.resolve()
    },
  }
}

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await Promise.resolve()
}

function setup() {
  const clock = new FakeClock()
  const registry = new AskRegistry({
    clock,
    logger: new TestLogger(),
    ids: new SequentialIds('req'),
    maxMessageLength: 2000,
  })
  return { clock, registry, sink: new FakeAskSink() }
}

describe('AskRegistry', () => {
  it('sends the prompt with one button per choice plus a detail button', async () => {
    const { registry, sink } = setup()

    void registry.ask(sink, PROMPT, new AbortController().signal).catch(() => undefined)
    await settle()

    expect(sink.content).toBe('*要執行指令嗎？*\n\n`rm -rf dist`')
    expect(sink.buttons).toEqual([
      { actionId: 'ask:req-1:allow', label: '允許', style: 'primary' },
      { actionId: 'ask:req-1:deny', label: '拒絕', style: 'danger' },
      { actionId: 'askdetail:req-1', label: '看更多', style: 'neutral' },
    ])
  })

  it('resolves with the choice of an allowed user and replaces the buttons', async () => {
    const { registry, sink, clock } = setup()
    const pending = registry.ask(sink, PROMPT, new AbortController().signal)
    await settle()
    const click = press('ask:req-1:deny')

    await registry.handlePress(click)

    await expect(pending).resolves.toEqual({ choiceId: 'deny', userId: 'slack:U42' })
    expect(click.updates).toEqual(['✅ 小明 選擇了「拒絕」'])
    expect(clock.pendingTimers).toBe(0)
  })

  it('refuses users who are not allowed', async () => {
    const { registry, sink } = setup()
    const pending = registry.ask(sink, PROMPT, new AbortController().signal)
    await settle()
    const stranger = press('ask:req-1:allow', 'U7')

    await registry.handlePress(stranger)
    await registry.handlePress(press('ask:req-1:allow'))

    expect(stranger.ephemeral).toEqual(['你沒有權限回答這個確認。'])
    await expect(pending).resolves.toMatchObject({ choiceId: 'allow' })
  })

  it('lets anyone answer when no allow list is given', async () => {
    const { registry, sink } = setup()
    const { allowedUserIds: _ignored, ...open } = PROMPT
    const pending = registry.ask(sink, open, new AbortController().signal)
    await settle()

    await registry.handlePress(press('ask:req-1:allow', 'U7'))

    await expect(pending).resolves.toEqual({ choiceId: 'allow', userId: 'slack:U7' })
  })

  it('shows the detail ephemerally without answering', async () => {
    const { registry, sink } = setup()
    void registry.ask(sink, PROMPT, new AbortController().signal).catch(() => undefined)
    await settle()
    const click = press('askdetail:req-1', 'U7')

    await registry.handlePress(click)

    expect(click.ephemeral).toEqual(['full command'])
    expect(click.updates).toEqual([])
  })

  it('tells late clicks that the prompt was already answered', async () => {
    const { registry, sink } = setup()
    const pending = registry.ask(sink, PROMPT, new AbortController().signal)
    await settle()
    await registry.handlePress(press('ask:req-1:allow'))
    const late = press('ask:req-1:deny')

    await registry.handlePress(late)

    await expect(pending).resolves.toMatchObject({ choiceId: 'allow' })
    expect(late.ephemeral).toEqual(['已經回答過了。'])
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

  it('marks the prompt expired when the signal aborts while sending', async () => {
    const { registry, sink } = setup()
    const controller = new AbortController()

    const pending = registry.ask(sink, PROMPT, controller.signal)
    controller.abort('cancelled')

    await expect(pending).rejects.toMatchObject({ code: 'ABORTED' })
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

  it('escapes the prompt and the answer so model text cannot ping', async () => {
    const { registry, sink } = setup()
    const prompt: AskPrompt = {
      title: 'Run <!here>?',
      body: '**cmd** `echo <!channel>`',
      choices: [{ id: 'allow', label: 'OK <@U1>', style: 'primary' }],
    }
    void registry.ask(sink, prompt, new AbortController().signal)
    await settle()
    const click = press('ask:req-1:allow', 'U7', 'a<b')

    await registry.handlePress(click)

    expect(sink.content).toBe('*Run &lt;!here&gt;?*\n\n*cmd* `echo &lt;!channel&gt;`')
    expect(click.updates).toEqual(['✅ a&lt;b 選擇了「OK &lt;@U1&gt;」'])
  })

  it('expires the prompt after the internal maximum wait', async () => {
    const { registry, sink, clock } = setup()
    const pending = registry.ask(sink, PROMPT, new AbortController().signal)
    await settle()

    clock.advance(3_600_000)

    await expect(pending).rejects.toMatchObject({ code: 'TIMEOUT' })
    expect(sink.finishedWith).toBe('⌛ 已逾時或已取消')
  })

  it('answers unknown buttons ephemerally', async () => {
    const { registry } = setup()
    const click = press('ask:nope:allow')

    await registry.handlePress(click)

    expect(click.ephemeral).toEqual(['這個確認已經失效了。'])
  })
})
