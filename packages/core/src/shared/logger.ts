export type LogBindings = Readonly<Record<string, unknown>>

export interface Logger {
  debug(fields: object, msg: string): void
  info(fields: object, msg: string): void
  warn(fields: object, msg: string): void
  error(fields: object, msg: string): void
  child(bindings: LogBindings): Logger
}
