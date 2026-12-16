import { describe, expect, it } from 'vitest'

import { FakeClock } from '../testing/fake-clock.js'
import { AppError } from './errors.js'
import { withTimeout } from './timeout.js'

const never = <T>(signal: AbortSignal): Promise<T> =>
  new Promise<T>((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('work aborted')))
  })

describe('withTimeout', () => {
  it('resolves with the work result and clears its timer', async () => {
    const clock = new FakeClock()

    const result = await withTimeout(() => Promise.resolve('done'), 1_000, { clock })

    expect(result).toBe('done')
    expect(clock.pendingTimers).toBe(0)
  })

  it('rejects with TIMEOUT and aborts the work signal when time runs out', async () => {
    const clock = new FakeClock()
    let workSignal: AbortSignal | undefined
    const pending = withTimeout(
      (signal) => {
        workSignal = signal
        return never(signal)
      },
      1_000,
      { clock },
    )

    clock.advance(1_000)

    await expect(pending).rejects.toMatchObject({ name: 'AppError', code: 'TIMEOUT' })
    expect(workSignal?.aborted).toBe(true)
  })

  it('rejects with ABORTED when the caller signal is aborted', async () => {
    const clock = new FakeClock()
    const caller = new AbortController()
    const pending = withTimeout((signal) => never(signal), 1_000, {
      clock,
      signal: caller.signal,
    })

    caller.abort('user pressed stop')

    await expect(pending).rejects.toMatchObject({ code: 'ABORTED', cause: 'user pressed stop' })
    expect(clock.pendingTimers).toBe(0)
  })

  it('rejects without starting the work when the caller signal is already aborted', async () => {
    const clock = new FakeClock()
    const caller = new AbortController()
    caller.abort()
    let hasStarted = false

    const pending = withTimeout(
      () => {
        hasStarted = true
        return Promise.resolve()
      },
      1_000,
      { clock, signal: caller.signal },
    )

    await expect(pending).rejects.toBeInstanceOf(AppError)
    expect(hasStarted).toBe(false)
  })

  it('passes through the error when the work fails first', async () => {
    const clock = new FakeClock()
    const failure = new Error('boom')

    const pending = withTimeout(() => Promise.reject(failure), 1_000, { clock })

    await expect(pending).rejects.toBe(failure)
    expect(clock.pendingTimers).toBe(0)
  })

  it('turns a synchronous throw from the work into a rejection', async () => {
    const clock = new FakeClock()
    const failure = new Error('sync boom')

    const pending = withTimeout(
      () => {
        throw failure
      },
      1_000,
      { clock },
    )

    await expect(pending).rejects.toBe(failure)
  })
})
