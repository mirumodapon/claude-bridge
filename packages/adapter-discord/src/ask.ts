import {
  AppError,
  type AskAnswer,
  type AskChoiceStyle,
  type AskPrompt,
  type Clock,
  type IdGenerator,
  type Logger,
  withTimeout,
} from '@repo/core'
import { toCoreUserId } from './conversation.js'
import { formatChoiceCustomId, formatDetailCustomId, parseAskCustomId } from './custom-id.js'
import { truncate } from './live-view.js'
import { MESSAGES } from './messages.js'
import { RecentIds } from './recent-ids.js'

export interface AskButton {
  readonly customId: string
  readonly label: string
  readonly style: AskChoiceStyle
}

export interface AskMessageHandle {
  /** Replaces the message content and removes its buttons. */
  finish(content: string): Promise<void>
}

export interface AskSink {
  send(content: string, buttons: readonly AskButton[]): Promise<AskMessageHandle>
}

export interface ButtonPress {
  readonly customId: string
  readonly userId: string
  readonly userName: string
  replyEphemeral(text: string): Promise<void>
  /** Acknowledges the press by replacing the message content and removing its buttons. */
  update(content: string): Promise<void>
}

export interface AskRegistryDeps {
  readonly clock: Clock
  readonly logger: Logger
  readonly ids: IdGenerator
  readonly maxMessageLength: number
}

interface PendingAsk {
  readonly prompt: AskPrompt
  resolve(answer: AskAnswer): void
}

export const ASK_MAX_WAIT_MS = 3_600_000
const ANSWERED_MEMORY = 500
const BUTTON_LABEL_MAX_LENGTH = 80

export class AskRegistry {
  readonly #deps: AskRegistryDeps
  readonly #pending = new Map<string, PendingAsk>()
  readonly #finished = new RecentIds(ANSWERED_MEMORY)

  constructor(deps: AskRegistryDeps) {
    this.#deps = deps
  }

  async ask(sink: AskSink, prompt: AskPrompt, signal: AbortSignal): Promise<AskAnswer> {
    if (signal.aborted) {
      throw new AppError('ABORTED', 'ask aborted before sending', { cause: signal.reason })
    }
    const requestId = this.#deps.ids.next()
    const buttons = toButtons(requestId, prompt)
    const content = truncate(`**${prompt.title}**\n\n${prompt.body}`, this.#deps.maxMessageLength)

    let handle: AskMessageHandle
    try {
      handle = await sink.send(content, buttons)
    } catch (error) {
      throw new AppError('PLATFORM_API', 'failed to send ask prompt', { cause: error })
    }

    const answer = new Promise<AskAnswer>((resolve) => {
      this.#pending.set(requestId, { prompt, resolve })
    })
    try {
      return await withTimeout(() => answer, ASK_MAX_WAIT_MS, { clock: this.#deps.clock, signal })
    } catch (error) {
      if (this.#pending.delete(requestId)) {
        this.#finished.add(requestId)
        await this.#finishQuietly(handle, requestId)
      }
      throw error
    }
  }

  /** Always resolves; failures are logged. */
  async handlePress(press: ButtonPress): Promise<void> {
    try {
      await this.#handlePress(press)
    } catch (error) {
      this.#deps.logger.error(
        { err: error, customId: press.customId },
        'ask button handling failed',
      )
    }
  }

  async #handlePress(press: ButtonPress): Promise<void> {
    const action = parseAskCustomId(press.customId)
    if (!action) {
      await press.replyEphemeral(MESSAGES.askUnknown)
      return
    }
    const pending = this.#pending.get(action.requestId)
    if (!pending) {
      const isFinished = this.#finished.has(action.requestId)
      await press.replyEphemeral(isFinished ? MESSAGES.askAlreadyAnswered : MESSAGES.askUnknown)
      return
    }
    if (action.kind === 'detail') {
      await press.replyEphemeral(pending.prompt.detail ?? MESSAGES.askNoDetail)
      return
    }
    const userId = toCoreUserId(press.userId)
    const allowed = pending.prompt.allowedUserIds
    if (allowed !== undefined && !allowed.includes(userId)) {
      await press.replyEphemeral(MESSAGES.askNotAllowed)
      return
    }
    const choice = pending.prompt.choices.find((c) => c.id === action.choiceId)
    if (!choice) {
      await press.replyEphemeral(MESSAGES.askUnknown)
      return
    }
    this.#pending.delete(action.requestId)
    this.#finished.add(action.requestId)
    pending.resolve({ choiceId: choice.id, userId })
    await press.update(MESSAGES.askAnswered(press.userName, choice.label))
  }

  async #finishQuietly(handle: AskMessageHandle, requestId: string): Promise<void> {
    try {
      await handle.finish(MESSAGES.askExpired)
    } catch (error) {
      this.#deps.logger.warn({ err: error, requestId }, 'failed to mark ask prompt as expired')
    }
  }
}

function toButtons(requestId: string, prompt: AskPrompt): readonly AskButton[] {
  const choices = prompt.choices.map((choice): AskButton => ({
    customId: formatChoiceCustomId(requestId, choice.id),
    label: truncate(choice.label, BUTTON_LABEL_MAX_LENGTH),
    style: choice.style,
  }))
  if (prompt.detail === undefined) return choices
  return [
    ...choices,
    {
      customId: formatDetailCustomId(requestId),
      label: MESSAGES.askDetailButton,
      style: 'neutral',
    },
  ]
}
