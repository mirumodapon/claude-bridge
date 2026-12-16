import type { Logger, TurnAction } from '@repo/core'
import { chunkMarkdown } from './chunk.js'
import { type ChannelLocation, toConversationRef, toCoreUserId } from './conversation.js'
import { parseTurnCustomId } from './custom-id.js'

export interface TurnButtonPress {
  readonly customId: string
  readonly userId: string
  readonly userName: string
  readonly location: ChannelLocation
  /** Acknowledges the click without changing the message. */
  deferUpdate(): Promise<void>
  /** Sends a message only the clicking user sees; valid once the click is acknowledged. */
  followUpEphemeral(text: string): Promise<void>
}

export interface TurnPressDeps {
  readonly logger: Logger
  readonly maxLength: number
  onAction(action: TurnAction): void
}

/**
 * Routes a turn button click to `onAction`. Returns false, without touching the press, when
 * it is not a turn button. Always resolves; failures are logged.
 */
export async function handleTurnPress(
  press: TurnButtonPress,
  deps: TurnPressDeps,
): Promise<boolean> {
  const parsed = parseTurnCustomId(press.customId)
  if (!parsed) return false
  const logger = deps.logger.child({ customId: press.customId })
  try {
    await press.deferUpdate()
  } catch (error) {
    logger.warn({ err: error }, 'failed to acknowledge turn button')
  }

  const send = async (text: string): Promise<void> => {
    try {
      for (const chunk of chunkMarkdown(text, { maxLength: deps.maxLength })) {
        await press.followUpEphemeral(chunk)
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
