import {
  AppError,
  type AskAnswer,
  type AskPrompt,
  type Clock,
  type IdGenerator,
  type Logger,
  withTimeout,
} from '@repo/core'
import { type CallbackIds, formatChoiceData, formatDetailData } from './callback-data.js'
import { toCoreUserId } from './conversation.js'
import { truncate } from './live-view.js'
import { MESSAGES } from './messages.js'
import { RecentIds } from './recent-ids.js'
import type { MessageButton } from './renderer.js'

export interface AskMessageHandle {
  /** Replaces the message text and removes its inline keyboard. */
  finish(content: string): Promise<void>
}

export interface AskSink {
  send(content: string, buttons: readonly MessageButton[]): Promise<AskMessageHandle>
}

/** A click on an inline keyboard button. */
export interface CallbackPress {
  readonly userId: number
  readonly userName: string
  /** `answerCallbackQuery`, with `alert` shown as a pop-up; Telegram accepts only one answer. */
  answer(alert?: string): Promise<void>
  /** Replaces the clicked message's text and removes its inline keyboard. */
  update(content: string): Promise<void>
  /** Sends a message to the clicked message's chat, as a reply to it. */
  replyInChat(text: string): Promise<void>
}

export type AskPressAction =
  | { readonly kind: 'choice'; readonly ref: string; readonly index: number }
  | { readonly kind: 'detail'; readonly ref: string }

export interface AskRegistryDeps {
  readonly clock: Clock
  readonly logger: Logger
  readonly ids: IdGenerator
  readonly callbackIds: CallbackIds
  readonly maxMessageLength: number
}

interface PendingAsk {
  readonly prompt: AskPrompt
  resolve(answer: AskAnswer): void
}

export const ASK_MAX_WAIT_MS = 3_600_000
/** Telegram's limit for the text of a callback query answer. */
export const ALERT_MAX_LENGTH = 200
const ANSWERED_MEMORY = 500
const BUTTON_LABEL_MAX_LENGTH = 64
const MAX_CHOICES = 100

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
    const buttons = toButtons(this.#deps.callbackIds.toRef(requestId), prompt)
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

  /** Answers every press exactly once. Always resolves; failures are logged. */
  async handlePress(press: CallbackPress, action: AskPressAction): Promise<void> {
    try {
      await this.#handlePress(press, action)
    } catch (error) {
      this.#deps.logger.error({ err: error, ref: action.ref }, 'ask button handling failed')
    }
  }

  async #handlePress(press: CallbackPress, action: AskPressAction): Promise<void> {
    const requestId = this.#deps.callbackIds.fromRef(action.ref)
    const pending = requestId === null ? undefined : this.#pending.get(requestId)
    if (requestId === null || !pending) {
      const isFinished = requestId !== null && this.#finished.has(requestId)
      await press.answer(isFinished ? MESSAGES.askAlreadyAnswered : MESSAGES.askUnknown)
      return
    }
    if (action.kind === 'detail') {
      await showDetail(press, pending.prompt.detail ?? MESSAGES.askNoDetail)
      return
    }
    const userId = toCoreUserId(press.userId)
    const allowed = pending.prompt.allowedUserIds
    if (allowed !== undefined && !allowed.includes(userId)) {
      await press.answer(MESSAGES.askNotAllowed)
      return
    }
    const choice = pending.prompt.choices[action.index]
    if (!choice) {
      await press.answer(MESSAGES.askUnknown)
      return
    }
    this.#pending.delete(requestId)
    this.#finished.add(requestId)
    pending.resolve({ choiceId: choice.id, userId })
    await press.answer()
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

/** Short details fit in a pop-up; longer ones are posted in the chat below the prompt. */
async function showDetail(press: CallbackPress, detail: string): Promise<void> {
  if (detail.length <= ALERT_MAX_LENGTH) {
    await press.answer(detail)
    return
  }
  await press.answer()
  await press.replyInChat(detail)
}

function toButtons(ref: string, prompt: AskPrompt): readonly MessageButton[] {
  const choices = prompt.choices.slice(0, MAX_CHOICES).map((choice, index): MessageButton => ({
    data: formatChoiceData(ref, index),
    label: truncate(choice.label, BUTTON_LABEL_MAX_LENGTH),
    style: choice.style,
  }))
  if (prompt.detail === undefined) return choices
  return [
    ...choices,
    { data: formatDetailData(ref), label: MESSAGES.askDetailButton, style: 'neutral' },
  ]
}
