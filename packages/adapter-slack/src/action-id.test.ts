import { describe, expect, it } from 'vitest'
import {
  ACTION_ID_PATTERN,
  formatChoiceActionId,
  formatDetailActionId,
  formatTurnActionId,
  parseAskActionId,
  parseTurnActionId,
} from './action-id.js'

describe('ask action ids', () => {
  it('round-trips choice and detail ids', () => {
    expect(parseAskActionId(formatChoiceActionId('req-1', 'allow_session'))).toEqual({
      kind: 'choice',
      requestId: 'req-1',
      choiceId: 'allow_session',
    })
    expect(parseAskActionId(formatDetailActionId('req-1'))).toEqual({
      kind: 'detail',
      requestId: 'req-1',
    })
  })

  it('accepts uuid request ids', () => {
    const id = formatChoiceActionId('0b6c3c5e-6f1a-4b8e-9a51-1f0f6f2b8c11', 'deny')

    expect(parseAskActionId(id)).toMatchObject({ kind: 'choice', choiceId: 'deny' })
  })

  it('rejects malformed or foreign ids', () => {
    expect(parseAskActionId('perm:allow:1')).toBeNull()
    expect(parseAskActionId('ask:req-1')).toBeNull()
    expect(parseAskActionId('ask::allow')).toBeNull()
    expect(parseAskActionId('ask:req 1:allow')).toBeNull()
    expect(parseAskActionId('askdetail:')).toBeNull()
    expect(parseAskActionId('ask:req-1:allow:extra')).toBeNull()
  })

  it('refuses to format ids that would not parse back', () => {
    expect(() => formatChoiceActionId('req-1', 'has space')).toThrow(
      expect.objectContaining({ code: 'INVALID_STATE' }),
    )
    expect(() => formatDetailActionId('x'.repeat(65))).toThrow(
      expect.objectContaining({ code: 'INVALID_STATE' }),
    )
  })
})

describe('turn action ids', () => {
  it('round-trips retry and stop', () => {
    expect(parseTurnActionId(formatTurnActionId('retry', 'turn-1'))).toEqual({
      kind: 'retry',
      turnId: 'turn-1',
    })
    expect(parseTurnActionId('turn:stop:abc')).toEqual({ kind: 'stop', turnId: 'abc' })
  })

  it('rejects unknown kinds and malformed ids', () => {
    expect(parseTurnActionId('turn:pause:abc')).toBeNull()
    expect(parseTurnActionId('turn:retry:')).toBeNull()
    expect(parseTurnActionId('turn:retry:a b')).toBeNull()
    expect(() => formatTurnActionId('stop', 'a/b')).toThrow(
      expect.objectContaining({ code: 'INVALID_STATE' }),
    )
  })

  it('is covered by the listener pattern', () => {
    expect(ACTION_ID_PATTERN.test('turn:retry:x')).toBe(true)
    expect(ACTION_ID_PATTERN.test('ask:r:c')).toBe(true)
    expect(ACTION_ID_PATTERN.test('askdetail:r')).toBe(true)
    expect(ACTION_ID_PATTERN.test('other')).toBe(false)
  })
})
