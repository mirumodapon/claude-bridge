import { type ConversationRef, FakeClock, TestLogger, type TurnAction } from '@repo/core'
import { describe, expect, it } from 'vitest'
import { ANSWER_GRACE_MS, type TurnPress, handleTurnPress } from './turn-action.js'

const REF: ConversationRef = { platform: 'telegram', spaceId: '-1', channelId: '-1', threadId: '3' }

interface RecordedPress extends TurnPress {
  readonly answers: (string | undefined)[]
  readonly later: string[]
}

function press(): RecordedPress {
  const answers: (string | undefined)[] = []
  const later: string[] = []
  return {
    userId: 42,
    userName: '小明',
    ref: REF,
    answers,
    later,
    answer: (alert) => {
      answers.push(alert)
      return Promise.resolve()
    },
    replyLater: (text) => {
      later.push(text)
      return Promise.resolve()
    },
  }
}

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await Promise.resolve()
}

function setup() {
  const clock = new FakeClock()
  const logger = new TestLogger()
  const actions: TurnAction[] = []
  const deps = { clock, logger, onAction: (action: TurnAction) => actions.push(action) }
  return { clock, logger, actions, deps }
}

describe('handleTurnPress', () => {
  it('passes the action to core with the clicked location and user', () => {
    const { deps, actions } = setup()

    handleTurnPress(press(), { kind: 'stop', turnId: 't1' }, deps)

    expect(actions).toHaveLength(1)
    expect(actions[0]).toMatchObject({
      kind: 'stop',
      turnId: 't1',
      ref: REF,
      user: { id: 'telegram:42', name: '小明' },
    })
  })

  it('shows a quick short reply as the pop-up answer', async () => {
    const { deps, actions, clock } = setup()
    const click = press()
    handleTurnPress(click, { kind: 'retry', turnId: 't1' }, deps)

    await actions[0]?.reply('重試中')

    expect(click.answers).toEqual(['重試中'])
    expect(click.later).toEqual([])
    expect(clock.pendingTimers).toBe(0)
  })

  it('answers silently after the grace period and sends later replies separately', async () => {
    const { deps, actions, clock } = setup()
    const click = press()
    handleTurnPress(click, { kind: 'stop', turnId: 't1' }, deps)

    clock.advance(ANSWER_GRACE_MS)
    await settle()
    await actions[0]?.reply('已中斷')

    expect(click.answers).toEqual([undefined])
    expect(click.later).toEqual(['已中斷'])
  })

  it('sends long replies separately even when they come quickly', async () => {
    const { deps, actions } = setup()
    const click = press()
    handleTurnPress(click, { kind: 'stop', turnId: 't1' }, deps)

    await actions[0]?.reply('x'.repeat(201))

    expect(click.answers).toEqual([undefined])
    expect(click.later).toEqual(['x'.repeat(201)])
  })

  it('answers only once across several replies', async () => {
    const { deps, actions } = setup()
    const click = press()
    handleTurnPress(click, { kind: 'stop', turnId: 't1' }, deps)

    void actions[0]?.reply('one')
    await actions[0]?.reply('two')

    expect(click.answers).toEqual(['one'])
    expect(click.later).toEqual(['two'])
  })

  it('answers and logs when the handler throws', async () => {
    const { deps, logger } = setup()
    const click = press()

    handleTurnPress(
      click,
      { kind: 'stop', turnId: 't1' },
      {
        ...deps,
        onAction: () => {
          throw new Error('boom')
        },
      },
    )
    await settle()

    expect(click.answers).toEqual([undefined])
    expect(logger.entries.some((entry) => entry.msg === 'turn action handler failed')).toBe(true)
  })

  it('logs answer failures without throwing', async () => {
    const { deps, actions, logger } = setup()
    const click: TurnPress = {
      ...press(),
      answer: () => Promise.reject(new Error('query is too old')),
    }
    handleTurnPress(click, { kind: 'stop', turnId: 't1' }, deps)

    await expect(actions[0]?.reply('x')).resolves.toBeUndefined()
    expect(logger.entries.some((entry) => entry.msg === 'failed to answer turn button')).toBe(true)
  })
})
