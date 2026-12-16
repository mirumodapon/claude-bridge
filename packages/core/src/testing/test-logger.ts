import type { LogBindings, Logger } from '../shared/logger.js'

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

export interface LogEntry {
  readonly level: LogLevel
  readonly msg: string
  readonly fields: Readonly<Record<string, unknown>>
}

export class TestLogger implements Logger {
  readonly #entries: LogEntry[]
  readonly #bindings: LogBindings

  constructor(entries: LogEntry[] = [], bindings: LogBindings = {}) {
    this.#entries = entries
    this.#bindings = bindings
  }

  get entries(): readonly LogEntry[] {
    return this.#entries
  }

  debug(fields: object, msg: string): void {
    this.#write('debug', fields, msg)
  }

  info(fields: object, msg: string): void {
    this.#write('info', fields, msg)
  }

  warn(fields: object, msg: string): void {
    this.#write('warn', fields, msg)
  }

  error(fields: object, msg: string): void {
    this.#write('error', fields, msg)
  }

  child(bindings: LogBindings): Logger {
    return new TestLogger(this.#entries, { ...this.#bindings, ...bindings })
  }

  #write(level: LogLevel, fields: object, msg: string): void {
    this.#entries.push({ level, msg, fields: { ...this.#bindings, ...fields } })
  }
}

export class SequentialIds {
  #next = 1
  readonly #prefix: string

  constructor(prefix = 'id') {
    this.#prefix = prefix
  }

  next(): string {
    const id = `${this.#prefix}-${this.#next}`
    this.#next += 1
    return id
  }
}
