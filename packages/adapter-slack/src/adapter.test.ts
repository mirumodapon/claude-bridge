import { FakeClock, SequentialIds, TestLogger } from '@repo/core'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { createSlackAdapter } from './adapter.js'

function adapter(logger = new TestLogger()) {
  return createSlackAdapter({
    botToken: 'xoxb-test',
    appToken: 'xapp-test',
    logger,
    clock: new FakeClock(),
    ids: new SequentialIds(),
    doneMentionThresholdMs: 30_000,
  })
}

describe('createSlackAdapter', () => {
  it('declares Slack capabilities without connecting', () => {
    const slack = adapter()

    expect(slack.platform).toBe('slack')
    expect(slack.capabilities).toEqual({
      threads: true,
      buttons: true,
      editMessages: true,
      maxMessageLength: 3600,
      minEditIntervalMs: 1500,
      typingIndicator: false,
    })
    expect(slack.capabilities.minEditIntervalMs).toBeGreaterThanOrEqual(1200)
  })

  it('is disconnected before start and stops cleanly when never started', async () => {
    const slack = adapter()

    expect(slack.connectionStatus()).toBe('disconnected')
    await expect(slack.stop()).resolves.toBeUndefined()
    expect(slack.connectionStatus()).toBe('disconnected')
  })

  it('records commands locally without calling Slack', async () => {
    const logger = new TestLogger()
    const slack = adapter(logger)

    await slack.registerCommands({
      root: { name: 'coffee', description: '和 Claude 對話' },
      commands: [
        {
          name: 'chat',
          description: 'chat',
          level: 'user',
          args: z.object({ content: z.string() }),
          handler: () => Promise.resolve(),
        },
      ],
    })

    expect(logger.entries.at(-1)).toMatchObject({
      level: 'info',
      fields: { command: '/coffee' },
    })
    expect(JSON.stringify(logger.entries)).not.toContain('xoxb-test')
  })
})
