export type ErrorCode =
  | 'CONFIG_INVALID'
  | 'ACCESS_DENIED'
  | 'CWD_OUTSIDE_ROOT'
  | 'COMMAND_INVALID_ARGS'
  | 'SESSION_BUSY'
  | 'AGENT_START_FAILED'
  | 'AGENT_CRASHED'
  | 'PLATFORM_API'
  | 'TIMEOUT'
  | 'ABORTED'
  | 'INVALID_STATE'

export interface AppErrorOptions {
  readonly userMessage?: string
  readonly cause?: unknown
}

export class AppError extends Error {
  override readonly name = 'AppError'
  readonly code: ErrorCode
  readonly userMessage: string | undefined

  constructor(code: ErrorCode, message: string, options: AppErrorOptions = {}) {
    super(message, { cause: options.cause })
    this.code = code
    this.userMessage = options.userMessage
  }
}
