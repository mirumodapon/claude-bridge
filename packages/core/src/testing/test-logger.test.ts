import { describe, expect, it } from 'vitest'

import { SequentialIds, TestLogger } from './test-logger.js'

describe('TestLogger', () => {
  it('collects entries from children with merged bindings', () => {
    const logger = new TestLogger()

    logger.child({ module: 'session' }).info({ from: 'idle' }, 'session state transition')

    expect(logger.entries).toEqual([
      {
        level: 'info',
        msg: 'session state transition',
        fields: { module: 'session', from: 'idle' },
      },
    ])
  })
})

describe('SequentialIds', () => {
  it('yields predictable ids', () => {
    const ids = new SequentialIds('turn')

    expect([ids.next(), ids.next()]).toEqual(['turn-1', 'turn-2'])
  })
})
