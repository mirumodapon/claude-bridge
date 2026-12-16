import { describe, expect, it } from 'vitest'

import { FakeClock } from './fake-clock.js'

describe('FakeClock', () => {
  it('starts at the given time and moves only when advanced', () => {
    const clock = new FakeClock(1_000)

    clock.advance(250)

    expect(clock.now()).toBe(1_250)
  })

  it('fires timeouts once they are due, in due order', () => {
    const clock = new FakeClock()
    const fired: string[] = []
    clock.setTimeout(() => fired.push('late'), 200)
    clock.setTimeout(() => fired.push('early'), 100)

    clock.advance(150)
    const afterFirst = [...fired]
    clock.advance(100)

    expect(afterFirst).toEqual(['early'])
    expect(fired).toEqual(['early', 'late'])
    expect(clock.pendingTimers).toBe(0)
  })

  it('reports the due time as now inside a callback', () => {
    const clock = new FakeClock()
    let seenAt = -1
    clock.setTimeout(() => {
      seenAt = clock.now()
    }, 40)

    clock.advance(100)

    expect(seenAt).toBe(40)
  })

  it('repeats intervals until disposed', () => {
    const clock = new FakeClock()
    let ticks = 0
    const interval = clock.setInterval(() => {
      ticks += 1
    }, 10)

    clock.advance(35)
    interval[Symbol.dispose]()
    clock.advance(100)

    expect(ticks).toBe(3)
  })

  it('does not fire a disposed timeout', () => {
    const clock = new FakeClock()
    let hasFired = false
    const timeout = clock.setTimeout(() => {
      hasFired = true
    }, 10)

    timeout[Symbol.dispose]()
    clock.advance(20)

    expect(hasFired).toBe(false)
  })

  it('runs timers scheduled by callbacks when they fall inside the advanced window', () => {
    const clock = new FakeClock()
    const fired: number[] = []
    clock.setTimeout(() => {
      fired.push(clock.now())
      clock.setTimeout(() => fired.push(clock.now()), 10)
    }, 10)

    clock.advance(30)

    expect(fired).toEqual([10, 20])
  })
})
