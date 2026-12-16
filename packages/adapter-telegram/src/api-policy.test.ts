import { FakeClock } from '@repo/core'
import { GrammyError } from 'grammy'
import { describe, expect, it } from 'vitest'
import {
  MAX_RETRY_WAIT_MS,
  type TextFormat,
  isEntityError,
  isNotModifiedError,
  retryAfterMs,
  withFloodRetry,
  withFormatFallback,
} from './api-policy.js'

function apiError(code: number, description: string, retryAfter?: number): GrammyError {
  return new GrammyError(
    `Call to 'sendMessage' failed! (${code}: ${description})`,
    {
      ok: false,
      error_code: code,
      description,
      ...(retryAfter === undefined ? {} : { parameters: { retry_after: retryAfter } }),
    },
    'sendMessage',
    {},
  )
}

const ENTITY = apiError(400, "Bad Request: can't parse entities: Unsupported start tag")
const NOT_MODIFIED = apiError(400, 'Bad Request: message is not modified')
const NOT_FOUND = apiError(400, 'Bad Request: chat not found')

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await Promise.resolve()
}

describe('error classification', () => {
  it('recognises entity errors', () => {
    expect(isEntityError(ENTITY)).toBe(true)
    expect(isEntityError(NOT_FOUND)).toBe(false)
    expect(isEntityError(new Error("can't parse entities"))).toBe(false)
  })

  it('recognises edits that change nothing', () => {
    expect(isNotModifiedError(NOT_MODIFIED)).toBe(true)
    expect(isNotModifiedError(ENTITY)).toBe(false)
  })

  it('reads retry_after from flood-control errors', () => {
    expect(retryAfterMs(apiError(429, 'Too Many Requests: retry after 3', 3))).toBe(3000)
    expect(retryAfterMs(apiError(429, 'Too Many Requests'))).toBeNull()
    expect(retryAfterMs(NOT_FOUND)).toBeNull()
  })
})

describe('withFormatFallback', () => {
  it('sends HTML when Telegram accepts it', async () => {
    const formats: TextFormat[] = []

    const result = await withFormatFallback((format) => {
      formats.push(format)
      return Promise.resolve('ok')
    })

    expect(result).toBe('ok')
    expect(formats).toEqual(['html'])
  })

  it('resends as plain text when the entities are rejected', async () => {
    const formats: TextFormat[] = []

    await withFormatFallback((format) => {
      formats.push(format)
      return format === 'html' ? Promise.reject(ENTITY) : Promise.resolve('ok')
    })

    expect(formats).toEqual(['html', 'plain'])
  })

  it('passes other errors through without retrying', async () => {
    const formats: TextFormat[] = []

    const sending = withFormatFallback((format) => {
      formats.push(format)
      return Promise.reject(NOT_FOUND)
    })

    await expect(sending).rejects.toBe(NOT_FOUND)
    expect(formats).toEqual(['html'])
  })
})

describe('withFloodRetry', () => {
  it('waits out a short flood-control error through the clock and retries once', async () => {
    const clock = new FakeClock()
    let calls = 0
    const call = (): Promise<string> => {
      calls += 1
      return calls === 1
        ? Promise.reject(apiError(429, 'Too Many Requests', 2))
        : Promise.resolve('ok')
    }

    const pending = withFloodRetry(call, clock)
    await settle()
    clock.advance(1999)
    await settle()

    expect(calls).toBe(1)

    clock.advance(1)

    await expect(pending).resolves.toBe('ok')
    expect(calls).toBe(2)
  })

  it('gives up on long waits and other errors', async () => {
    const clock = new FakeClock()
    const long = apiError(429, 'Too Many Requests', MAX_RETRY_WAIT_MS / 1000 + 1)

    await expect(withFloodRetry(() => Promise.reject(long), clock)).rejects.toBe(long)
    await expect(withFloodRetry(() => Promise.reject(NOT_FOUND), clock)).rejects.toBe(NOT_FOUND)
    expect(clock.pendingTimers).toBe(0)
  })
})
