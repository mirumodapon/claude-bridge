import type { LogBindings, Logger } from '@repo/core'
import { type Logger as PinoLogger, type LoggerOptions, pino } from 'pino'

export const REDACT_PATHS: readonly string[] = [
  'token',
  '*.token',
  'apiKey',
  '*.apiKey',
  'secrets',
  '*.secrets',
  'authorization',
  '*.authorization',
]

class PinoAdapter implements Logger {
  readonly #pino: PinoLogger

  constructor(logger: PinoLogger) {
    this.#pino = logger
  }

  debug(fields: object, msg: string): void {
    this.#pino.debug(fields, msg)
  }

  info(fields: object, msg: string): void {
    this.#pino.info(fields, msg)
  }

  warn(fields: object, msg: string): void {
    this.#pino.warn(fields, msg)
  }

  error(fields: object, msg: string): void {
    this.#pino.error(fields, msg)
  }

  fatal(fields: object, msg: string): void {
    this.#pino.fatal(fields, msg)
  }

  child(bindings: LogBindings): PinoAdapter {
    return new PinoAdapter(this.#pino.child(bindings))
  }

  flush(): void {
    this.#pino.flush()
  }
}

export type AppLogger = PinoAdapter

export function createLogger(
  level: string,
  destination?: NonNullable<Parameters<typeof pino>[1]>,
): AppLogger {
  const options: LoggerOptions = {
    level,
    base: { app: 'claude-chat-bridge' },
    redact: { paths: [...REDACT_PATHS], censor: '[redacted]' },
    serializers: { err: pino.stdSerializers.err },
  }
  return new PinoAdapter(destination ? pino(options, destination) : pino(options))
}
