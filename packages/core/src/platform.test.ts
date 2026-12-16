import { describe, expect, it } from 'vitest'

import { type ConversationRef, scopeKey, sessionKey } from './platform.js'

const channel: ConversationRef = { platform: 'discord', spaceId: 'g1', channelId: 'c1' }
const thread: ConversationRef = { ...channel, threadId: 't1' }

describe('sessionKey', () => {
  it('identifies the channel', () => {
    expect(sessionKey(channel)).toBe('discord:g1:c1')
  })

  it('puts threads in the session of their parent channel', () => {
    expect(sessionKey(thread)).toBe(sessionKey(channel))
  })
})

describe('scopeKey', () => {
  it('ignores the thread so threads share their channel settings', () => {
    expect(scopeKey(thread)).toBe(scopeKey(channel))
    expect(scopeKey(thread)).toBe('discord:g1:c1')
  })
})
