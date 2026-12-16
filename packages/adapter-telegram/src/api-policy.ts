import type { Clock } from '@repo/core'
import { GrammyError } from 'grammy'

export type TextFormat = 'html' | 'plain'

const HTTP_BAD_REQUEST = 400
const HTTP_TOO_MANY_REQUESTS = 429
const MS_PER_SECOND = 1000
/** Longest `retry_after` the adapter waits out itself; longer waits fail the call. */
export const MAX_RETRY_WAIT_MS = 10_000
const ENTITY_ERROR =
  /can't parse entities|can't find end|unsupported start tag|unexpected end tag|entity/i
const NOT_MODIFIED = /message is not modified/i

/** Telegram rejected the formatting of the text, not the request as a whole. */
export function isEntityError(error: unknown): boolean {
  return (
    error instanceof GrammyError &&
    error.error_code === HTTP_BAD_REQUEST &&
    ENTITY_ERROR.test(error.description)
  )
}

/** An edit that would not change the message; Telegram reports it as an error. */
export function isNotModifiedError(error: unknown): boolean {
  return (
    error instanceof GrammyError &&
    error.error_code === HTTP_BAD_REQUEST &&
    NOT_MODIFIED.test(error.description)
  )
}

export function retryAfterMs(error: unknown): number | null {
  if (!(error instanceof GrammyError) || error.error_code !== HTTP_TOO_MANY_REQUESTS) return null
  const seconds = error.parameters.retry_after
  return seconds === undefined ? null : seconds * MS_PER_SECOND
}

/**
 * Sends as HTML first and resends as plain text when Telegram rejects the entities, so Claude's
 * Markdown can never make a message fail.
 */
export async function withFormatFallback<T>(send: (format: TextFormat) => Promise<T>): Promise<T> {
  try {
    return await send('html')
  } catch (error) {
    if (!isEntityError(error)) throw error
    return send('plain')
  }
}

/** Waits out one flood-control error (429) of at most `MAX_RETRY_WAIT_MS` and tries again. */
export async function withFloodRetry<T>(call: () => Promise<T>, clock: Clock): Promise<T> {
  try {
    return await call()
  } catch (error) {
    const waitMs = retryAfterMs(error)
    if (waitMs === null || waitMs > MAX_RETRY_WAIT_MS) throw error
    await new Promise<void>((resolve) => {
      clock.setTimeout(resolve, waitMs)
    })
    return call()
  }
}
