import { describe, expect, it } from 'vitest'

import { TurnGate } from './turn-gate.js'

describe('TurnGate', () => {
  it('admits up to the limit and queues the rest in order', () => {
    const gate = new TurnGate(1)
    const woken: string[] = []

    expect(gate.tryAcquire('a', () => woken.push('a'))).toBe(true)
    expect(gate.tryAcquire('b', () => woken.push('b'))).toBe(false)
    expect(gate.tryAcquire('c', () => woken.push('c'))).toBe(false)
    expect(gate.position('c')).toBe(2)

    gate.release('a')

    expect(woken).toEqual(['b'])
    expect(gate.tryAcquire('b', () => {})).toBe(true)
    expect(gate.position('c')).toBe(1)
  })

  it('does not let newcomers overtake waiting sessions', () => {
    const gate = new TurnGate(1)
    gate.tryAcquire('a', () => {})
    gate.tryAcquire('b', () => {})
    gate.release('a')

    expect(gate.tryAcquire('c', () => {})).toBe(false)
  })

  it('forgets cancelled waiters', () => {
    const gate = new TurnGate(1)
    const woken: string[] = []
    gate.tryAcquire('a', () => {})
    gate.tryAcquire('b', () => woken.push('b'))

    gate.cancel('b')
    gate.release('a')

    expect(woken).toEqual([])
    expect(gate.runningCount).toBe(0)
  })
})
