import { type ConversationRef, FakeClock, SequentialIds, TestLogger } from '@repo/core'
import { describe, expect, it } from 'vitest'
import { createDiscordAdapter } from './adapter.js'

function adapter() {
  return createDiscordAdapter({
    token: '',
    appId: 'app',
    logger: new TestLogger(),
    clock: new FakeClock(),
    ids: new SequentialIds(),
    doneMentionThresholdMs: 30_000,
  })
}

describe('createDiscordAdapter', () => {
  it('declares Discord capabilities without connecting', () => {
    const discord = adapter()

    expect(discord.platform).toBe('discord')
    expect(discord.capabilities).toEqual({
      threads: true,
      buttons: true,
      editMessages: true,
      maxMessageLength: 2000,
      minEditIntervalMs: 1000,
      typingIndicator: true,
    })
  })

  it('stops cleanly even when never started', async () => {
    await expect(adapter().stop()).resolves.toBeUndefined()
  })

  it('reports notify failures as PLATFORM_API errors', async () => {
    const ref: ConversationRef = { platform: 'discord', spaceId: 'g', channelId: 'c' }

    await expect(adapter().notify(ref, 'hi')).rejects.toMatchObject({ code: 'PLATFORM_API' })
  })
})
