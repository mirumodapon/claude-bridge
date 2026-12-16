import {
  type AskChoiceStyle,
  type Clock,
  type Logger,
  type OutgoingFile,
  type RenderEvent,
  type RendererOptions,
  type ResponseRenderer,
  assertNever,
  withTimeout,
} from '@repo/core'
import { toDiscordUserId } from './conversation.js'
import {
  type LayoutLimits,
  MAX_VISIBLE_TOOLS,
  type ToolLine,
  formatCost,
  formatDuration,
  layoutMessages,
} from './live-view.js'
import { MESSAGES } from './messages.js'

export interface MessageButton {
  readonly customId: string
  readonly label: string
  readonly style: AskChoiceStyle
}

export interface OutgoingMessage {
  readonly content: string
  readonly replyToMessageId?: string
  readonly mentionUserIds: readonly string[]
  readonly files?: readonly OutgoingFile[]
  readonly buttons?: readonly MessageButton[]
}

export interface MessageSink {
  send(message: OutgoingMessage): Promise<string>
  /** `buttons` replaces the message's buttons; `[]` removes them, omitted leaves them as they are. */
  edit(messageId: string, content: string, buttons?: readonly MessageButton[]): Promise<void>
  sendTyping(): Promise<void>
}

export interface LiveRendererDeps {
  readonly sink: MessageSink
  readonly clock: Clock
  readonly logger: Logger
  readonly options: RendererOptions
  readonly maxMessageLength: number
  readonly minEditIntervalMs: number
  readonly doneMentionThresholdMs: number
}

interface LiveMessage {
  readonly id: string | null
  rendered: string
  lastWriteAt: number
}

export const SAFETY_MARGIN_CHARS = 100
export const HEADER_MAX_LENGTH = 600
const HEADER_SHARE_DIVISOR = 3
export const TYPING_REFRESH_MS = 8000
export const CLOSE_TIMEOUT_MS = 10_000
const MS_PER_SECOND = 1000

export function createLiveRenderer(deps: LiveRendererDeps): ResponseRenderer {
  return new LiveRenderer(deps)
}

function runningTool(id: string, summary: string): ToolLine {
  return { id, summary, state: 'running' }
}

class LiveRenderer implements ResponseRenderer {
  readonly #deps: LiveRendererDeps
  readonly #limits: LayoutLimits
  #status: string = MESSAGES.statusThinking
  #tools: readonly ToolLine[] = []
  #text = ''
  #hasPendingBreak = false
  #isFinished = false
  #isClosed = false
  readonly #messages: LiveMessage[] = []
  readonly #outbox: OutgoingMessage[] = []
  #typing: Disposable | null = null
  #timer: Disposable | null = null
  #flushing: Promise<void> | null = null
  #needsAnotherPass = false
  #closing: Promise<void> | null = null

  constructor(deps: LiveRendererDeps) {
    this.#deps = deps
    const maxLength = deps.maxMessageLength - SAFETY_MARGIN_CHARS
    this.#limits = {
      maxLength,
      headerMaxLength: Math.min(HEADER_MAX_LENGTH, Math.floor(maxLength / HEADER_SHARE_DIVISOR)),
    }
  }

  push(event: RenderEvent): void {
    if (this.#isClosed) {
      this.#deps.logger.debug({ type: event.type }, 'render event after close ignored')
      return
    }
    try {
      this.#apply(event)
      this.#schedule()
    } catch (error) {
      this.#deps.logger.error({ err: error, type: event.type }, 'renderer push failed')
    }
  }

  close(): Promise<void> {
    if (this.#closing) return this.#closing
    this.#isClosed = true
    this.#stopTyping()
    this.#disposeTimer()
    this.#closing = withTimeout(
      async () => {
        await this.#flushing
        await this.#runPasses(true)
      },
      CLOSE_TIMEOUT_MS,
      { clock: this.#deps.clock },
    ).catch((error: unknown) => {
      this.#deps.logger.warn({ err: error }, 'renderer final flush did not complete')
    })
    return this.#closing
  }

  #apply(event: RenderEvent): void {
    switch (event.type) {
      case 'ack':
        this.#status =
          event.queuePosition === undefined
            ? MESSAGES.statusThinking
            : MESSAGES.statusQueued(event.queuePosition)
        this.#startTyping()
        return
      case 'text_delta':
        if (this.#hasPendingBreak && this.#text !== '') this.#text += '\n\n'
        this.#hasPendingBreak = false
        this.#text += event.text
        this.#markWorking()
        return
      case 'text_block_end':
        this.#hasPendingBreak = true
        return
      case 'tool_start':
        this.#tools = [...this.#tools, runningTool(event.id, event.summary)].slice(
          -MAX_VISIBLE_TOOLS,
        )
        this.#markWorking()
        return
      case 'tool_end':
        this.#tools = this.#tools.map((tool) =>
          tool.id === event.id ? { ...tool, state: event.ok ? 'ok' : 'failed' } : tool,
        )
        this.#markWorking()
        return
      case 'permission_wait':
        this.#status = MESSAGES.statusPermissionWait(event.tool)
        return
      case 'stalled':
        this.#status = MESSAGES.statusStalled(Math.round(event.sinceMs / MS_PER_SECOND))
        return
      case 'done':
        this.#finish(
          MESSAGES.statusDone(formatDuration(event.durationMs), formatCost(event.costUsd)),
        )
        this.#queueDoneMention(event.durationMs)
        return
      case 'error':
        this.#finish(MESSAGES.statusError(event.message))
        this.#outbox.push({ content: MESSAGES.statusError(event.message), mentionUserIds: [] })
        return
      default:
        assertNever(event)
    }
  }

  #markWorking(): void {
    if (!this.#isFinished) this.#status = MESSAGES.statusThinking
  }

  #finish(status: string): void {
    this.#status = status
    this.#isFinished = true
    this.#stopTyping()
  }

  #queueDoneMention(durationMs: number): void {
    const userId = this.#deps.options.mentionUserIdOnDone
    if (userId === undefined || durationMs < this.#deps.doneMentionThresholdMs) return
    const discordUserId = toDiscordUserId(userId)
    this.#outbox.push({
      content: MESSAGES.doneMention(`<@${discordUserId}>`, formatDuration(durationMs)),
      mentionUserIds: [discordUserId],
    })
  }

  #schedule(): void {
    if (this.#flushing) {
      this.#needsAnotherPass = true
      return
    }
    this.#disposeTimer()
    this.#flushing = this.#flushThenArm()
  }

  async #flushThenArm(): Promise<void> {
    await this.#runPasses(false)
    this.#flushing = null
    if (!this.#isClosed) this.#armTimer()
  }

  async #runPasses(isForced: boolean): Promise<void> {
    try {
      do {
        this.#needsAnotherPass = false
        await this.#syncOnce(isForced)
      } while (this.#needsAnotherPass)
    } catch (error) {
      this.#deps.logger.error({ err: error }, 'renderer flush failed')
    }
  }

  async #syncOnce(isForced: boolean): Promise<void> {
    const layout = this.#layout()
    for (const [index, desired] of layout.entries()) {
      const existing = this.#messages[index]
      if (!existing) {
        await this.#sendLive(index, desired)
      } else if (existing.id !== null && existing.rendered !== desired) {
        if (isForced || this.#isEditDue(existing))
          await this.#editLive(existing.id, existing, desired)
      }
    }
    for (let next = this.#outbox.shift(); next; next = this.#outbox.shift()) {
      await this.#send(next)
    }
  }

  #layout(): readonly string[] {
    return layoutMessages(
      {
        status: this.#deps.options.banner
          ? `${this.#deps.options.banner}\n${this.#status}`
          : this.#status,
        tools: this.#tools,
        text: this.#text,
      },
      this.#limits,
    )
  }

  #isEditDue(message: LiveMessage): boolean {
    return this.#deps.clock.now() - message.lastWriteAt >= this.#deps.minEditIntervalMs
  }

  async #sendLive(index: number, content: string): Promise<void> {
    const replyTo = index === 0 ? this.#deps.options.replyToMessageId : undefined
    const id = await this.#send(
      replyTo === undefined
        ? { content, mentionUserIds: [] }
        : { content, replyToMessageId: replyTo, mentionUserIds: [] },
    )
    this.#messages[index] = { id, rendered: content, lastWriteAt: this.#deps.clock.now() }
  }

  async #editLive(id: string, message: LiveMessage, content: string): Promise<void> {
    message.rendered = content
    message.lastWriteAt = this.#deps.clock.now()
    try {
      await this.#deps.sink.edit(id, content)
    } catch (error) {
      this.#deps.logger.warn({ err: error, messageId: id }, 'failed to edit live message')
    }
  }

  async #send(message: OutgoingMessage): Promise<string | null> {
    try {
      return await this.#deps.sink.send(message)
    } catch (error) {
      this.#deps.logger.warn(
        { err: error, length: message.content.length },
        'failed to send message',
      )
      return null
    }
  }

  #armTimer(): void {
    this.#disposeTimer()
    const layout = this.#layout()
    let dueAt = Number.POSITIVE_INFINITY
    for (const [index, message] of this.#messages.entries()) {
      if (message.id === null || message.rendered === layout[index]) continue
      dueAt = Math.min(dueAt, message.lastWriteAt + this.#deps.minEditIntervalMs)
    }
    if (dueAt === Number.POSITIVE_INFINITY) return
    const delayMs = Math.max(0, dueAt - this.#deps.clock.now())
    this.#timer = this.#deps.clock.setTimeout(() => {
      this.#timer = null
      this.#schedule()
    }, delayMs)
  }

  #disposeTimer(): void {
    this.#timer?.[Symbol.dispose]()
    this.#timer = null
  }

  #startTyping(): void {
    if (this.#typing || this.#isFinished) return
    this.#sendTyping()
    this.#typing = this.#deps.clock.setInterval(() => this.#sendTyping(), TYPING_REFRESH_MS)
  }

  #stopTyping(): void {
    this.#typing?.[Symbol.dispose]()
    this.#typing = null
  }

  #sendTyping(): void {
    Promise.try(() => this.#deps.sink.sendTyping()).catch((error: unknown) => {
      this.#deps.logger.debug({ err: error }, 'typing indicator failed; it is cosmetic only')
    })
  }
}
