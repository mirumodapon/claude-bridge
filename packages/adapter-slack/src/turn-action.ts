import type { Logger, TurnAction } from '@repo/core'
import { parseTurnActionId } from './action-id.js'
import { chunkMarkdown } from './chunk.js'
import { type SlackLocation, toConversationRef, toCoreUserId } from './conversation.js'
import { toSlackMrkdwn } from './mrkdwn.js'

/** A click on a turn button; the bolt layer has already acked it. */
export interface TurnButtonPress {
  readonly actionId: string
  /** Slack user id (`U…`). */
  readonly userId: string
  readonly userName: string
  /** The clicked message's location, so the action's ref is the turn's reply location. */
  readonly location: SlackLocation
  /** Shows mrkdwn only to the clicking user (`chat.postEphemeral`). */
  replyEphemeral(text: string): Promise<void>
}

export interface TurnPressDeps {
  readonly logger: Logger
  readonly maxLength: number
  onAction(action: TurnAction): void
}

/**
 * Routes a turn button click to `onAction`. Returns false, without touching the press, when it is
 * not a turn button. Always resolves; failures are logged.
 */
export function handleTurnPress(press: TurnButtonPress, deps: TurnPressDeps): boolean {
  const parsed = parseTurnActionId(press.actionId)
  if (!parsed) return false
  const logger = deps.logger.child({ actionId: press.actionId })

  const send = async (text: string): Promise<void> => {
    try {
      for (const chunk of chunkMarkdown(text, { maxLength: deps.maxLength })) {
        await press.replyEphemeral(toSlackMrkdwn(chunk))
      }
    } catch (error) {
      logger.warn({ err: error }, 'turn button reply failed')
    }
  }
  let chain: Promise<void> = Promise.resolve()
  const reply = (text: string): Promise<void> => {
    chain = chain.then(() => send(text))
    return chain
  }

  try {
    deps.onAction({
      kind: parsed.kind,
      turnId: parsed.turnId,
      ref: toConversationRef(press.location),
      user: { id: toCoreUserId(press.userId), name: press.userName },
      reply,
    })
  } catch (error) {
    logger.error({ err: error }, 'turn action handler failed')
  }
  return true
}
