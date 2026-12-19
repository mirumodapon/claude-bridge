import type { ReplyStyle } from '@repo/config'

export type ErrorKind =
  | 'interrupted'
  | 'timeout'
  | 'overloaded'
  | 'max_turns'
  | 'budget'
  | 'process_crash'
  | 'internal'

export type RenderEvent =
  | { readonly type: 'ack'; readonly queuePosition?: number }
  | { readonly type: 'text_delta'; readonly text: string }
  | { readonly type: 'text_block_end' }
  | {
      readonly type: 'tool_start'
      readonly id: string
      readonly name: string
      readonly summary: string
    }
  | { readonly type: 'tool_end'; readonly id: string; readonly ok: boolean }
  | { readonly type: 'permission_wait'; readonly tool: string }
  | { readonly type: 'stalled'; readonly sinceMs: number }
  | {
      readonly type: 'done'
      readonly durationMs: number
      readonly costUsd?: number
      readonly model: string
    }
  /** Claude chose not to reply: remove what the turn posted and send nothing more. */
  | { readonly type: 'skipped' }
  | {
      readonly type: 'error'
      readonly kind: ErrorKind
      readonly message: string
      readonly retryable: boolean
    }

export interface RendererOptions {
  readonly replyToMessageId?: string
  readonly mentionUserIdOnDone?: string
  /** Shown above the status line for the whole turn, e.g. a bypass-permissions warning. */
  readonly banner?: string
  /**
   * Enables turn buttons: a stop button while `stalled` is shown, and a retry button on an
   * `error` with `retryable: true`. Clicks arrive as `AdapterHandlers.onAction` with this id.
   */
  readonly turnId?: string
  /** Whether the reply ends with the status line, e.g. `✅ 完成 · 5 秒 · $0.04`. Default true. */
  readonly showFooter?: boolean
  /**
   * How the reply appears. Default `live`: the reply is edited as Claude writes. `final`: status
   * and tools update as usual, the text appears when the turn ends. `quiet`: nothing is posted but
   * the typing indicator until the turn ends, unless it stalls and needs a stop button.
   */
  readonly replyStyle?: ReplyStyle
}

export interface ResponseRenderer {
  /** Never blocks; the renderer queues and throttles platform calls itself. */
  push(event: RenderEvent): void
  /** Always resolves; platform errors are logged, never thrown. */
  close(): Promise<void>
}
