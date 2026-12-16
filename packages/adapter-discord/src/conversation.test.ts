import { describe, expect, it } from 'vitest'
import {
  targetChannelId,
  toConversationRef,
  toCoreUserId,
  toDiscordUserId,
} from './conversation.js'

describe('toConversationRef', () => {
  it('maps a guild channel message to the guild and channel', () => {
    const ref = toConversationRef({ guildId: 'g1', channelId: 'c1', threadParentId: null })

    expect(ref).toEqual({ platform: 'discord', spaceId: 'g1', channelId: 'c1' })
    expect(targetChannelId(ref)).toBe('c1')
  })

  it('maps a thread to its parent channel and keeps the thread id', () => {
    const ref = toConversationRef({ guildId: 'g1', channelId: 't1', threadParentId: 'c1' })

    expect(ref).toEqual({ platform: 'discord', spaceId: 'g1', channelId: 'c1', threadId: 't1' })
    expect(targetChannelId(ref)).toBe('t1')
  })

  it('maps a DM to the dm space without a thread', () => {
    const ref = toConversationRef({ guildId: null, channelId: 'd1', threadParentId: null })

    expect(ref).toEqual({ platform: 'discord', spaceId: 'dm', channelId: 'd1' })
  })
})

describe('user ids', () => {
  it('prefixes discord ids for core and strips the prefix back', () => {
    expect(toCoreUserId('42')).toBe('discord:42')
    expect(toDiscordUserId('discord:42')).toBe('42')
    expect(toDiscordUserId('42')).toBe('42')
  })
})
