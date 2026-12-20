import { UNLIMITED } from '@repo/config'

import type { Clock } from './clock.js'
import { AppError } from './errors.js'

export interface WithTimeoutOptions {
  readonly clock: Clock
  readonly signal?: AbortSignal
}

/** Runs `work`, failing with TIMEOUT after `ms` (-1: never times out) or when `signal` aborts. */
export function withTimeout<T>(
  work: (signal: AbortSignal) => Promise<T>,
  ms: number,
  options: WithTimeoutOptions,
): Promise<T> {
  const { clock, signal } = options
  if (signal?.aborted) {
    return Promise.reject(abortedError(signal))
  }

  const controller = new AbortController()
  return new Promise<T>((resolve, reject) => {
    let isSettled = false

    const settle = (finish: () => void): void => {
      if (isSettled) return
      isSettled = true
      timer?.[Symbol.dispose]()
      signal?.removeEventListener('abort', onAbort)
      finish()
    }

    const fail = (error: AppError): void => {
      settle(() => {
        controller.abort(error)
        reject(error)
      })
    }

    const onAbort = (): void => {
      if (signal) fail(abortedError(signal))
    }

    const timer =
      ms === UNLIMITED
        ? null
        : clock.setTimeout(() => {
            fail(new AppError('TIMEOUT', `operation timed out after ${ms}ms`))
          }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })

    Promise.try(() => work(controller.signal)).then(
      (value) => settle(() => resolve(value)),
      (error: unknown) => settle(() => reject(error)),
    )
  })
}

function abortedError(signal: AbortSignal): AppError {
  return new AppError('ABORTED', 'operation aborted', { cause: signal.reason })
}
