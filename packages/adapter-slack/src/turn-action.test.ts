import { TestLogger, type TurnAction } from '@repo/core'
import { describe, expect, it } from 'vitest'
import { type TurnButtonPress, handleTurnPress } from './turn-action.js'

interface RecordedPress extends TurnButtonPress {
  readonly log: string[]
}

function press(actionId: string, isFailing = false): RecordedPress {
  const log: string[] = []
  return {
    actionId,
    userId: 'U42',
    userName: '小明',
    location: { teamId: 'T1', channelId: 'C1', isDirect: false, threadTs: '1.5' },
    replyEphemeral: (text) => {
      if (isFailing) return Promise.reject(new Error('channel_not_found'))
      log.push(text)
      return Promise.resolve()
    },
    log,
  }
}

function setup(onAction: (action: TurnAction) => void = () => undefined) {
  const logger = new TestLogger()
  const actions: TurnAction[] = []
  const deps = {
    logger,
    maxLength: 20,
    onAction: (action: TurnAction) => {
      actions.push(action)
      onAction(action)
    },
  }
  return { logger, actions, deps }
}

describe('handleTurnPress', () => {
  it('routes a turn button to onAction with the reply location', () => {
    const { actions, deps } = setup()

    expect(handleTurnPress(press('turn:retry:turn-1'), deps)).toBe(true)

    expect(actions).toHaveLength(1)
    expect(actions[0]).toMatchObject({
      kind: 'retry',
      turnId: 'turn-1',
      ref: { platform: 'slack', spaceId: 'T1', channelId: 'C1', threadId: '1.5' },
      user: { id: 'slack:U42', name: '小明' },
    })
  })

  it('ignores other buttons', () => {
    const { actions, deps } = setup()
    const clicked = press('ask:req-1:allow')

    expect(handleTurnPress(clicked, deps)).toBe(false)
    expect(actions).toHaveLength(0)
    expect(clicked.log).toEqual([])
  })

  it('replies ephemerally in order, chunked and converted to mrkdwn', async () => {
    const { actions, deps } = setup()
    const clicked = press('turn:stop:t')
    handleTurnPress(clicked, deps)

    const first = actions[0]?.reply('**這個回合**已經結束了，沒有東西可以中斷')
    await actions[0]?.reply('<!here>')
    await first

    expect(clicked.log.length).toBeGreaterThan(2)
    expect(clicked.log[0]?.startsWith('*這個回合*')).toBe(true)
    expect(clicked.log.at(-1)).toBe('&lt;!here&gt;')
  })

  it('logs reply failures and handler errors without throwing', async () => {
    const { logger, actions, deps } = setup(() => {
      throw new Error('boom')
    })
    const clicked = press('turn:retry:t', true)

    expect(handleTurnPress(clicked, deps)).toBe(true)
    await actions[0]?.reply('hi')

    const messages = logger.entries.map((entry) => entry.msg)
    expect(messages).toContain('turn action handler failed')
    expect(messages).toContain('turn button reply failed')
  })
})
