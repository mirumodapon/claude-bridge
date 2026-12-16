import { describe, expect, it } from 'vitest'

import { parsePassthrough } from './passthrough.js'

const config = { enabled: true, prefix: '!', allow: [] }

describe('parsePassthrough', () => {
  it('turns prefixed messages into slash commands', () => {
    expect(parsePassthrough('  !compact keep the tests ', config)).toEqual({
      kind: 'command',
      name: 'compact',
      text: '/compact keep the tests',
    })
  })

  it('accepts namespaced project commands', () => {
    expect(parsePassthrough('!frontend:review', config)).toMatchObject({ text: '/frontend:review' })
  })

  it('ignores ordinary messages, a bare prefix and exclamations', () => {
    expect(parsePassthrough('hello!', config)).toEqual({ kind: 'none' })
    expect(parsePassthrough('!', config)).toEqual({ kind: 'none' })
    expect(parsePassthrough('!!!', config)).toEqual({ kind: 'none' })
  })

  it('blocks commands missing from a non-empty allowlist', () => {
    expect(parsePassthrough('!review', { ...config, allow: ['compact'] })).toEqual({
      kind: 'blocked',
      name: 'review',
    })
  })

  it('does nothing when disabled', () => {
    expect(parsePassthrough('!compact', { ...config, enabled: false })).toEqual({ kind: 'none' })
  })
})
