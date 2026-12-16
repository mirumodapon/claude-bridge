import { describe, expect, it } from 'vitest'
import {
  isDirectChannelId,
  threadOf,
  toConversationRef,
  toCoreUserId,
  toSlackTarget,
  toSlackUserId,
} from './conversation.js'

describe('toConversationRef', () => {
  it('maps IMs to the dm space', () => {
    expect(
      toConversationRef({ teamId: 'T1', channelId: 'D1', isDirect: true, threadTs: null }),
    ).toEqual({ platform: 'slack', spaceId: 'dm', channelId: 'D1' })
  })

  it('maps channels to the team and keeps the thread', () => {
    expect(
      toConversationRef({ teamId: 'T1', channelId: 'C1', isDirect: false, threadTs: '1.2' }),
    ).toEqual({ platform: 'slack', spaceId: 'T1', channelId: 'C1', threadId: '1.2' })
    expect(
      toConversationRef({ teamId: 'T1', channelId: 'C1', isDirect: false, threadTs: null }),
    ).toEqual({ platform: 'slack', spaceId: 'T1', channelId: 'C1' })
  })
})

describe('toSlackTarget', () => {
  it('posts into the thread when the ref has one', () => {
    expect(toSlackTarget({ platform: 'slack', spaceId: 'T1', channelId: 'C1' })).toEqual({
      channel: 'C1',
    })
    expect(
      toSlackTarget({ platform: 'slack', spaceId: 'T1', channelId: 'C1', threadId: '9.9' }),
    ).toEqual({ channel: 'C1', threadTs: '9.9' })
  })
})

describe('helpers', () => {
  it('recognises IM channel ids', () => {
    expect(isDirectChannelId('D0123')).toBe(true)
    expect(isDirectChannelId('C0123')).toBe(false)
    expect(isDirectChannelId('G0123')).toBe(false)
  })

  it('treats a thread parent as top-level', () => {
    expect(threadOf('1.1', undefined)).toBeNull()
    expect(threadOf('1.1', '1.1')).toBeNull()
    expect(threadOf('1.2', '1.1')).toBe('1.1')
  })

  it('round-trips user ids and rejects foreign ones', () => {
    expect(toCoreUserId('U1')).toBe('slack:U1')
    expect(toSlackUserId('slack:U1')).toBe('U1')
    expect(toSlackUserId('discord:1')).toBeNull()
  })
})
