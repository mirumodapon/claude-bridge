import {
  AppError,
  type AskAnswer,
  type AskPrompt,
  type Clock,
  type IdGenerator,
  type Logger,
  withTimeout,
} from '@repo/core'
import { formatChoiceActionId, formatDetailActionId, parseAskActionId } from './action-id.js'
import type { MessageButton } from './blocks.js'
import { toCoreUserId } from './conversation.js'
import { truncate } from './live-view.js'
import { MESSAGES } from './messages.js'
import { escapeSlackText, toSlackMrkdwn } from './mrkdwn.js'
import { RecentIds } from './recent-ids.js'

export interface AskMessageHandle {
  /** Replaces the message content (mrkdwn) and removes its buttons. */
  finish(content: string): Promise<void>
}

export interface AskSink {
  send(content: string, buttons: readonly MessageButton[]): Promise<AskMessageHandle>
}

/** A click on an ask button; the bolt layer has already acked it. */
export interface ButtonPress {
  readonly actionId: string
  /** Slack user id (`U…`). */
  readonly userId: string
  readonly userName: string
  /** Shows mrkdwn only to the clicking user. */
  replyEphemeral(text: string): Promise<void>
  /** Replaces the clicked message's content (mrkdwn) and removes its buttons. */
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
const TITLE_MAX_LENGTH = 200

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

    let handle: AskMessageHandle
    try {
      handle = await sink.send(this.#content(prompt), buttons)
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
        { err: error, actionId: press.actionId },
        'ask button handling failed',
      )
    }
  }

  #content(prompt: AskPrompt): string {
    const title = `*${escapeSlackText(truncate(prompt.title, TITLE_MAX_LENGTH))}*`
    const bodyLength = this.#deps.maxMessageLength - TITLE_MAX_LENGTH - 2
    return `${title}\n\n${toSlackMrkdwn(truncate(prompt.body, bodyLength))}`
  }

  async #handlePress(press: ButtonPress): Promise<void> {
    const action = parseAskActionId(press.actionId)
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
      const { detail } = pending.prompt
      await press.replyEphemeral(
        detail === undefined ? MESSAGES.askNoDetail : toSlackMrkdwn(detail),
      )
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
    await press.update(
      MESSAGES.askAnswered(escapeSlackText(press.userName), escapeSlackText(choice.label)),
    )
  }

  async #finishQuietly(handle: AskMessageHandle, requestId: string): Promise<void> {
    try {
      await handle.finish(MESSAGES.askExpired)
    } catch (error) {
      this.#deps.logger.warn({ err: error, requestId }, 'failed to mark ask prompt as expired')
    }
  }
}

function toButtons(requestId: string, prompt: AskPrompt): readonly MessageButton[] {
  const choices = prompt.choices.map((choice): MessageButton => ({
    actionId: formatChoiceActionId(requestId, choice.id),
    label: choice.label,
    style: choice.style,
  }))
  if (prompt.detail === undefined) return choices
  return [
    ...choices,
    {
      actionId: formatDetailActionId(requestId),
      label: MESSAGES.askDetailButton,
      style: 'neutral',
    },
  ]
}
