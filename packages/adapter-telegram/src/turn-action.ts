import type { Clock, ConversationRef, Logger, TurnAction, TurnActionKind } from '@repo/core'
import { ALERT_MAX_LENGTH } from './ask.js'
import { toCoreUserId } from './conversation.js'

export interface TurnPress {
  readonly userId: number
  readonly userName: string
  /** Where the button was clicked: the turn's reply location. */
  readonly ref: ConversationRef
  /** `answerCallbackQuery`, with `alert` shown as a pop-up; Telegram accepts only one answer. */
  answer(alert?: string): Promise<void>
  /** Sends text meant for the clicking user only, once the click has been answered. */
  replyLater(text: string): Promise<void>
}

export interface TurnPressDeps {
  readonly clock: Clock
  readonly logger: Logger
  onAction(action: TurnAction): void
}

/** How long a click waits for core's reply before it is answered without one. */
export const ANSWER_GRACE_MS = 2000

/**
 * Routes a turn button click to `onAction`. Core's first reply, when it comes quickly and is
 * short, becomes the click's pop-up; otherwise the click is answered silently after
 * `ANSWER_GRACE_MS` and replies go through `replyLater`. Never throws; failures are logged.
 */
export function handleTurnPress(
  press: TurnPress,
  action: { readonly kind: TurnActionKind; readonly turnId: string },
  deps: TurnPressDeps,
): void {
  const logger = deps.logger.child({ turnId: action.turnId, action: action.kind })
  let isAnswered = false
  const answer = async (alert?: string): Promise<void> => {
    if (isAnswered) return
    isAnswered = true
    grace[Symbol.dispose]()
    try {
      await press.answer(alert)
    } catch (error) {
      logger.warn({ err: error }, 'failed to answer turn button')
    }
  }
  const grace = deps.clock.setTimeout(() => void answer(), ANSWER_GRACE_MS)

  let chain: Promise<void> = Promise.resolve()
  const send = async (text: string): Promise<void> => {
    if (!isAnswered && text.length <= ALERT_MAX_LENGTH) {
      await answer(text)
      return
    }
    await answer()
    try {
      await press.replyLater(text)
    } catch (error) {
      logger.warn({ err: error }, 'turn button reply failed')
    }
  }
  const reply = (text: string): Promise<void> => {
    chain = chain.then(() => send(text))
    return chain
  }

  try {
    deps.onAction({
      kind: action.kind,
      turnId: action.turnId,
      ref: press.ref,
      user: { id: toCoreUserId(press.userId), name: press.userName },
      reply,
    })
  } catch (error) {
    logger.error({ err: error }, 'turn action handler failed')
    void answer()
  }
}
