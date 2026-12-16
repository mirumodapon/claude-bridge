import { describe, expect, it } from 'vitest'
import {
  CallbackIds,
  formatChoiceData,
  formatDetailData,
  formatTurnData,
  parseCallbackData,
} from './callback-data.js'

const UUID = '0b7c6f0e-3f4a-4d6e-9a43-0f6d2b8e5c11'

describe('callback data', () => {
  it('round-trips turn buttons', () => {
    expect(formatTurnData('stop', 'turn-1')).toBe('t:s:turn-1')
    expect(parseCallbackData('t:s:turn-1')).toEqual({ kind: 'turn', action: 'stop', ref: 'turn-1' })
    expect(parseCallbackData(formatTurnData('retry', UUID))).toEqual({
      kind: 'turn',
      action: 'retry',
      ref: UUID,
    })
  })

  it('round-trips ask choices and the detail button', () => {
    expect(formatChoiceData('req-1', 0)).toBe('a:req-1:0')
    expect(parseCallbackData('a:req-1:12')).toEqual({ kind: 'choice', ref: 'req-1', index: 12 })
    expect(formatDetailData('~a')).toBe('a:~a:d')
    expect(parseCallbackData('a:~a:d')).toEqual({ kind: 'detail', ref: '~a' })
  })

  it('stays within the 64 byte limit for uuid ids', () => {
    expect(Buffer.byteLength(formatChoiceData(UUID, 99))).toBeLessThanOrEqual(64)
  })

  it('rejects malformed data', () => {
    for (const data of [
      '',
      't:x:1',
      't:s:',
      't:s:a b',
      'a:req:100',
      'a:req:-1',
      'a:req',
      'a::d',
      `t:s:${'x'.repeat(41)}`,
      'ask:req-1:allow',
    ]) {
      expect(parseCallbackData(data)).toBeNull()
    }
  })

  it('refuses to format data it could not parse back', () => {
    expect(() => formatTurnData('stop', 'has space')).toThrow('not representable')
    expect(() => formatChoiceData('req', 100)).toThrow('not representable')
    expect(() => formatChoiceData('req', 1.5)).toThrow('not representable')
  })
})

describe('CallbackIds', () => {
  it('uses short plain ids as they are', () => {
    const ids = new CallbackIds(10)

    expect(ids.toRef(UUID)).toBe(UUID)
    expect(ids.fromRef(UUID)).toBe(UUID)
  })

  it('maps long or unusual ids to stable short tokens', () => {
    const ids = new CallbackIds(10)
    const long = 'x'.repeat(80)

    const ref = ids.toRef(long)

    expect(ref).toBe('~0')
    expect(ids.toRef(long)).toBe('~0')
    expect(ids.toRef('a:b')).toBe('~1')
    expect(ids.fromRef('~0')).toBe(long)
    expect(ids.fromRef('~1')).toBe('a:b')
  })

  it('forgets the oldest tokens beyond its capacity', () => {
    const ids = new CallbackIds(2)
    const [first, , third] = ['a:1', 'a:2', 'a:3'].map((id) => ids.toRef(id))

    expect(first && ids.fromRef(first)).toBeNull()
    expect(third && ids.fromRef(third)).toBe('a:3')
    expect(ids.fromRef('~zz')).toBeNull()
  })
})
