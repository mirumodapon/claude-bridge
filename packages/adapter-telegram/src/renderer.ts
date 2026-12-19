import {
  type AskChoiceStyle,
  type Clock,
  type Logger,
  type RenderEvent,
  type RendererOptions,
  type ResponseRenderer,
  type TurnActionKind,
  assertNever,
  withTimeout,
} from '@repo/core'

type ReplyStyle = NonNullable<RendererOptions['replyStyle']>
import { type CallbackIds, formatTurnData } from './callback-data.js'
import { toTelegramUserId } from './conversation.js'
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
  /** `callback_data`, at most 64 bytes. */
  readonly data: string
  readonly label: string
  readonly style: AskChoiceStyle
}

export interface OutgoingMessage {
  readonly content: string
  readonly replyToMessageId?: string
  /** Sends without a notification sound; the live message is silent, mentions and errors are not. */
  readonly isSilent: boolean
  readonly buttons?: readonly MessageButton[]
}

export interface MessageSink {
  send(message: OutgoingMessage): Promise<string>
  /**
   * `buttons` replaces the message's inline keyboard; `[]` removes it. Always given, because
   * Telegram drops the keyboard of a message edited without one.
   */
  edit(messageId: string, content: string, buttons: readonly MessageButton[]): Promise<void>
  delete(messageId: string): Promise<void>
  sendTyping(): Promise<void>
}

export interface LiveRendererDeps {
  readonly sink: MessageSink
  readonly clock: Clock
  readonly logger: Logger
  readonly options: RendererOptions
  readonly callbackIds: CallbackIds
  /** The display name for a core user id, used as the text of the done mention. */
  displayName(userId: string): string | undefined
  readonly maxMessageLength: number
  readonly minEditIntervalMs: number
  readonly doneMentionThresholdMs: number
}

interface LiveMessage {
  readonly id: string | null
  rendered: string
  renderedButtons: string
  lastWriteAt: number
}

type TurnButtons = Readonly<Record<TurnActionKind, MessageButton>>

export const SAFETY_MARGIN_CHARS = 96
export const HEADER_MAX_LENGTH = 600
const HEADER_SHARE_DIVISOR = 3
/** Telegram shows a chat action for at most 5 seconds. */
export const TYPING_REFRESH_MS = 4000
export const CLOSE_TIMEOUT_MS = 10_000
const MS_PER_SECOND = 1000

export function createLiveRenderer(deps: LiveRendererDeps): ResponseRenderer {
  return new LiveRenderer(deps)
}

function runningTool(id: string, summary: string): ToolLine {
  return { id, summary, state: 'running' }
}

function buttonsKey(buttons: readonly MessageButton[]): string {
  return buttons.map((button) => button.data).join(' ')
}

/** Link text for a mention; brackets and parentheses would break the Markdown link. */
function mentionText(name: string): string {
  const cleaned = name.replaceAll(/[[\]()\n\r]/g, '').trim()
  return cleaned === '' ? MESSAGES.doneMentionFallbackName : cleaned
}

function toTurnButtons(turnRef: string): TurnButtons {
  return {
    stop: {
      data: formatTurnData('stop', turnRef),
      label: MESSAGES.turnStopButton,
      style: 'danger',
    },
    retry: {
      data: formatTurnData('retry', turnRef),
      label: MESSAGES.turnRetryButton,
      style: 'primary',
    },
  }
}

class LiveRenderer implements ResponseRenderer {
  readonly #deps: LiveRendererDeps
  readonly #limits: LayoutLimits
  readonly #turnButtons: TurnButtons | null
  #action: TurnActionKind | null = null
  #status: string = MESSAGES.statusThinking
  #tools: readonly ToolLine[] = []
  #text = ''
  #hasPendingBreak = false
  #isFinished = false
  #isClosed = false
  /** A quiet reply shows up early once it stalls, so the stop button has somewhere to go. */
  #isRevealed = false
  /** Claude chose not to reply: what the turn posted is removed. */
  #isSkipped = false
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
    this.#turnButtons = this.#createTurnButtons()
  }

  #createTurnButtons(): TurnButtons | null {
    const { turnId } = this.#deps.options
    if (turnId === undefined) return null
    try {
      return toTurnButtons(this.#deps.callbackIds.toRef(turnId))
    } catch (error) {
      this.#deps.logger.warn({ err: error, turnId }, 'turn buttons disabled for this turn')
      return null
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
    // Any progress ends a stall, so the stop button only lives until the next event.
    if (!this.#isFinished) this.#action = null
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
        this.#isRevealed = true
        this.#status = MESSAGES.statusStalled(Math.round(event.sinceMs / MS_PER_SECOND))
        if (!this.#isFinished) this.#action = 'stop'
        return
      case 'done':
        // Without the footer the status line goes, unless it is all the reply has to show.
        this.#finish(
          this.#deps.options.showFooter === false && this.#text !== ''
            ? ''
            : MESSAGES.statusDone(formatDuration(event.durationMs), formatCost(event.costUsd)),
        )
        this.#queueDoneMention(event.durationMs)
        return
      case 'skipped':
        this.#isSkipped = true
        this.#action = null
        this.#finish('')
        return
      case 'error':
        this.#finish(MESSAGES.statusError(event.message))
        this.#action = event.retryable ? 'retry' : null
        this.#outbox.push({ content: MESSAGES.statusError(event.message), isSilent: false })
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
    const telegramUserId = toTelegramUserId(userId)
    if (telegramUserId === null) return
    const name = mentionText(this.#deps.displayName(userId) ?? '')
    this.#outbox.push({
      content: MESSAGES.doneMention(
        `[${name}](tg://user?id=${telegramUserId})`,
        formatDuration(durationMs),
      ),
      isSilent: false,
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
    if (this.#isSkipped) {
      await this.#removeAll()
      return
    }
    const layout = this.#isHidden() ? [] : this.#layout()
    for (const [index, desired] of layout.entries()) {
      const existing = this.#messages[index]
      const buttons = this.#buttonsFor(index)
      if (!existing) {
        await this.#sendLive(index, desired, buttons)
      } else if (existing.id !== null && this.#isStale(existing, desired, buttons)) {
        if (isForced || this.#isEditDue(existing))
          await this.#editLive(existing.id, existing, desired, buttons)
      }
    }
    for (let next = this.#outbox.shift(); next; next = this.#outbox.shift()) {
      await this.#send(next)
    }
  }

  #replyStyle(): ReplyStyle {
    return this.#deps.options.replyStyle ?? 'live'
  }

  /** `quiet` posts nothing until the turn ends, unless it stalls. */
  #isHidden(): boolean {
    return (
      this.#replyStyle() === 'quiet' && !this.#isFinished && !this.#isClosed && !this.#isRevealed
    )
  }

  /** Only `live` shows the text while Claude is still writing. */
  #showsText(): boolean {
    return this.#replyStyle() === 'live' || this.#isFinished || this.#isClosed
  }

  #layout(): readonly string[] {
    return layoutMessages(
      {
        status: this.#deps.options.banner
          ? `${this.#deps.options.banner}\n${this.#status}`
          : this.#status,
        tools: this.#tools,
        text: this.#showsText() ? this.#text : '',
      },
      this.#limits,
    )
  }

  /** Buttons for the live message at `index`; only the first message ever has any. */
  #buttonsFor(index: number): readonly MessageButton[] {
    if (index !== 0 || this.#turnButtons === null) return []
    return this.#action === null ? [] : [this.#turnButtons[this.#action]]
  }

  #isStale(
    message: LiveMessage,
    content: string | undefined,
    buttons: readonly MessageButton[],
  ): boolean {
    return message.rendered !== content || message.renderedButtons !== buttonsKey(buttons)
  }

  #isEditDue(message: LiveMessage): boolean {
    return this.#deps.clock.now() - message.lastWriteAt >= this.#deps.minEditIntervalMs
  }

  async #sendLive(
    index: number,
    content: string,
    buttons: readonly MessageButton[],
  ): Promise<void> {
    const replyTo = index === 0 ? this.#deps.options.replyToMessageId : undefined
    const message: OutgoingMessage = {
      content,
      isSilent: true,
      ...(replyTo === undefined ? {} : { replyToMessageId: replyTo }),
      ...(buttons.length > 0 ? { buttons } : {}),
    }
    const id = await this.#send(message)
    this.#messages[index] = {
      id,
      rendered: content,
      renderedButtons: buttonsKey(buttons),
      lastWriteAt: this.#deps.clock.now(),
    }
  }

  async #editLive(
    id: string,
    message: LiveMessage,
    content: string,
    buttons: readonly MessageButton[],
  ): Promise<void> {
    message.rendered = content
    message.renderedButtons = buttonsKey(buttons)
    message.lastWriteAt = this.#deps.clock.now()
    try {
      await this.#deps.sink.edit(id, content, buttons)
    } catch (error) {
      this.#deps.logger.warn({ err: error, messageId: id }, 'failed to edit live message')
    }
  }

  async #removeAll(): Promise<void> {
    for (const message of this.#messages.splice(0)) {
      if (message.id === null) continue
      try {
        await this.#deps.sink.delete(message.id)
      } catch (error) {
        this.#deps.logger.warn({ err: error, messageId: message.id }, 'failed to delete message')
      }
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
      if (message.id === null || !this.#isStale(message, layout[index], this.#buttonsFor(index)))
        continue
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
