import { type ConversationRef, FakeClock, SequentialIds, TestLogger } from '@repo/core'
import { describe, expect, it } from 'vitest'
import { createTelegramAdapter } from './adapter.js'

// A syntactically valid token; nothing in these tests reaches Telegram.
const TOKEN = '123456:test-token'
const BAD_REF: ConversationRef = { platform: 'telegram', spaceId: 'dm', channelId: 'not-a-chat' }

function adapter() {
  return createTelegramAdapter({
    token: TOKEN,
    logger: new TestLogger(),
    clock: new FakeClock(),
    ids: new SequentialIds(),
    doneMentionThresholdMs: 30_000,
  })
}

describe('createTelegramAdapter', () => {
  it('declares Telegram capabilities without connecting', () => {
    const telegram = adapter()

    expect(telegram.platform).toBe('telegram')
    expect(telegram.capabilities).toEqual({
      threads: false,
      buttons: true,
      editMessages: true,
      maxMessageLength: 4096,
      minEditIntervalMs: 1500,
      typingIndicator: true,
    })
    expect(telegram.connectionStatus()).toBe('disconnected')
  })

  it('stops cleanly even when never started', async () => {
    const telegram = adapter()

    await expect(telegram.stop()).resolves.toBeUndefined()
    expect(telegram.connectionStatus()).toBe('disconnected')
  })

  it('reports notify and sendFile failures as PLATFORM_API errors', async () => {
    const telegram = adapter()

    await expect(telegram.notify(BAD_REF, 'hi')).rejects.toMatchObject({ code: 'PLATFORM_API' })
    await expect(
      telegram.sendFile(BAD_REF, { path: '/tmp/a.txt', name: 'a.txt' }),
    ).rejects.toMatchObject({ code: 'PLATFORM_API' })
  })

  it('creates a renderer that logs rather than throws for a bad ref', async () => {
    const logger = new TestLogger()
    const telegram = createTelegramAdapter({
      token: TOKEN,
      logger,
      clock: new FakeClock(),
      ids: new SequentialIds(),
      doneMentionThresholdMs: 30_000,
    })
    const renderer = telegram.createRenderer(BAD_REF, {})

    renderer.push({ type: 'done', durationMs: 1, model: 'm' })
    await renderer.close()

    expect(logger.entries.some((entry) => entry.msg === 'failed to send message')).toBe(true)
  })
})
