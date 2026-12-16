import { describe, expect, it } from 'vitest'

import { type ConversationRef, scopeKey, sessionKey } from './platform.js'

const channel: ConversationRef = { platform: 'discord', spaceId: 'g1', channelId: 'c1' }
const thread: ConversationRef = { ...channel, threadId: 't1' }

describe('sessionKey', () => {
  it('uses a dash when there is no thread', () => {
    expect(sessionKey(channel)).toBe('discord:g1:c1:-')
  })

  it('separates threads of the same channel', () => {
    expect(sessionKey(thread)).toBe('discord:g1:c1:t1')
  })
})

describe('scopeKey', () => {
  it('ignores the thread so threads share their channel settings', () => {
    expect(scopeKey(thread)).toBe(scopeKey(channel))
    expect(scopeKey(thread)).toBe('discord:g1:c1')
  })
})
