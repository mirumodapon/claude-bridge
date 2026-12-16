import type { Logger } from '@repo/core'
import { type Logger as BoltLogger, LogLevel } from '@slack/bolt'
import { inspect } from 'node:util'

const TOKEN = /\bx(?:ox[abpreso]|app)-[\w-]+/giu
const REDACTED = '[redacted]'

/** Removes anything shaped like a Slack token (`xoxb-…`, `xapp-…`, …). */
export function redactTokens(text: string): string {
  return text.replaceAll(TOKEN, REDACTED)
}

function formatParts(parts: readonly unknown[]): string {
  return redactTokens(
    parts.map((part) => (typeof part === 'string' ? part : inspect(part, { depth: 3 }))).join(' '),
  )
}

/**
 * Bolt and its socket-mode client log through this, so their output lands in our structured logs
 * with tokens scrubbed. Levels are left to our logger; bolt's own level is only recorded.
 */
export class BoltLoggerAdapter implements BoltLogger {
  readonly #logger: Logger
  #level: LogLevel = LogLevel.INFO
  #name = 'bolt'

  constructor(logger: Logger) {
    this.#logger = logger
  }

  debug(...parts: unknown[]): void {
    this.#logger.debug({ source: this.#name }, formatParts(parts))
  }

  info(...parts: unknown[]): void {
    this.#logger.info({ source: this.#name }, formatParts(parts))
  }

  warn(...parts: unknown[]): void {
    this.#logger.warn({ source: this.#name }, formatParts(parts))
  }

  error(...parts: unknown[]): void {
    this.#logger.error({ source: this.#name }, formatParts(parts))
  }

  setLevel(level: LogLevel): void {
    this.#level = level
  }

  getLevel(): LogLevel {
    return this.#level
  }

  setName(name: string): void {
    this.#name = name
  }
}
