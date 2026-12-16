import { describe, expect, it } from 'vitest'
import { formatChoiceCustomId, formatDetailCustomId, parseAskCustomId } from './custom-id.js'

describe('ask custom ids', () => {
  it('round-trips choice and detail ids', () => {
    expect(parseAskCustomId(formatChoiceCustomId('req-1', 'allow_session'))).toEqual({
      kind: 'choice',
      requestId: 'req-1',
      choiceId: 'allow_session',
    })
    expect(parseAskCustomId(formatDetailCustomId('req-1'))).toEqual({
      kind: 'detail',
      requestId: 'req-1',
    })
  })

  it('accepts uuid request ids', () => {
    const id = formatChoiceCustomId('0b6c3c5e-6f1a-4b8e-9a51-1f0f6f2b8c11', 'deny')

    expect(parseAskCustomId(id)).toMatchObject({ kind: 'choice', choiceId: 'deny' })
  })

  it('rejects malformed or foreign ids', () => {
    expect(parseAskCustomId('perm:allow:1')).toBeNull()
    expect(parseAskCustomId('ask:req-1')).toBeNull()
    expect(parseAskCustomId('ask::allow')).toBeNull()
    expect(parseAskCustomId('ask:req 1:allow')).toBeNull()
    expect(parseAskCustomId('askdetail:')).toBeNull()
  })

  it('refuses to format ids that would not parse back', () => {
    expect(() => formatChoiceCustomId('req-1', 'has space')).toThrow(
      expect.objectContaining({ code: 'INVALID_STATE' }),
    )
  })
})
