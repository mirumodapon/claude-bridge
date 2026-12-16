import { TestLogger, type TurnAction } from '@repo/core'
import { describe, expect, it } from 'vitest'
import { type TurnButtonPress, handleTurnPress } from './turn-action.js'

interface RecordedPress extends TurnButtonPress {
  readonly log: string[]
}

function press(
  customId: string,
  overrides: Partial<Pick<TurnButtonPress, 'location' | 'deferUpdate'>> = {},
): RecordedPress {
  const log: string[] = []
  return {
    customId,
    userId: '42',
    userName: '小明',
    location: { guildId: 'g1', channelId: 'th1', threadParentId: 'c1' },
    deferUpdate: () => {
      log.push('defer')
      return Promise.resolve()
    },
    followUpEphemeral: (text) => {
      log.push(`followUp:${text}`)
      return Promise.resolve()
    },
    ...overrides,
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
  it('acknowledges the click and routes it to onAction', async () => {
    const { actions, deps } = setup()
    const clicked = press('turn:retry:turn-1')

    expect(await handleTurnPress(clicked, deps)).toBe(true)

    expect(clicked.log).toEqual(['defer'])
    expect(actions).toHaveLength(1)
    expect(actions[0]).toMatchObject({
      kind: 'retry',
      turnId: 'turn-1',
      ref: { platform: 'discord', spaceId: 'g1', channelId: 'c1', threadId: 'th1' },
      user: { id: 'discord:42', name: '小明' },
    })
  })

  it('maps a click in a DM to the DM conversation', async () => {
    const { actions, deps } = setup()

    await handleTurnPress(
      press('turn:stop:t1', { location: { guildId: null, channelId: 'd1', threadParentId: null } }),
      deps,
    )

    expect(actions[0]?.kind).toBe('stop')
    expect(actions[0]?.ref).toEqual({ platform: 'discord', spaceId: 'dm', channelId: 'd1' })
  })

  it('replies only to the clicking user, in order and in chunks', async () => {
    const { actions, deps } = setup()
    const clicked = press('turn:stop:t1')
    await handleTurnPress(clicked, deps)

    await Promise.all([actions[0]?.reply('已中斷'), actions[0]?.reply('word '.repeat(6))])

    expect(clicked.log[0]).toBe('defer')
    expect(clicked.log[1]).toBe('followUp:已中斷')
    expect(clicked.log.length).toBeGreaterThan(3)
    expect(clicked.log.slice(2).join('')).toMatch(/word/)
  })

  it('leaves other buttons untouched', async () => {
    const { actions, deps } = setup()
    const clicked = press('ask:req-1:allow')

    expect(await handleTurnPress(clicked, deps)).toBe(false)

    expect(clicked.log).toEqual([])
    expect(actions).toEqual([])
  })

  it('still routes the click when the acknowledgement fails', async () => {
    const { actions, deps, logger } = setup()
    const clicked = press('turn:retry:t1', {
      deferUpdate: () => Promise.reject(new Error('unknown interaction')),
    })

    expect(await handleTurnPress(clicked, deps)).toBe(true)

    expect(actions).toHaveLength(1)
    expect(logger.entries.some((e) => e.msg === 'failed to acknowledge turn button')).toBe(true)
  })

  it('logs instead of throwing when the handler fails', async () => {
    const { deps, logger } = setup(() => {
      throw new Error('boom')
    })

    await expect(handleTurnPress(press('turn:retry:t1'), deps)).resolves.toBe(true)

    expect(logger.entries.some((e) => e.msg === 'turn action handler failed')).toBe(true)
  })

  it('resolves reply and logs when the follow-up fails', async () => {
    const { actions, deps, logger } = setup()
    const clicked: TurnButtonPress = {
      ...press('turn:retry:t1'),
      followUpEphemeral: () => Promise.reject(new Error('expired')),
    }
    await handleTurnPress(clicked, deps)

    await expect(actions[0]?.reply('重試中')).resolves.toBeUndefined()

    expect(logger.entries.some((e) => e.msg === 'turn button reply failed')).toBe(true)
  })
})
