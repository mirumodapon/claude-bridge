import type { Logger, ReplyOptions } from '@repo/core'
import { chunkMarkdown } from './chunk.js'

export interface ReplyTarget {
  readonly isPrivateChat: boolean
  /** Sends to the chat the command or button came from. */
  inChat(text: string): Promise<void>
  /** Sends to the user's private chat; fails when the user has never started the bot. */
  privately(text: string): Promise<void>
}

export interface ReplierDeps {
  readonly target: ReplyTarget
  readonly logger: Logger
  readonly maxLength: number
}

export type Replier = (text: string, opts?: ReplyOptions) => Promise<void>

/**
 * Telegram has no ephemeral messages. An ephemeral reply in a group goes to the user's private
 * chat instead; when the bot cannot write there, it falls back to the group. Replies are sent in
 * order, and the returned function always resolves; Telegram errors are logged.
 */
export function createReplier(deps: ReplierDeps): Replier {
  const { target, logger } = deps
  let canWritePrivately = true
  let chain: Promise<void> = Promise.resolve()

  const sendChunk = async (chunk: string, isEphemeral: boolean): Promise<void> => {
    if (isEphemeral && !target.isPrivateChat && canWritePrivately) {
      try {
        await target.privately(chunk)
        return
      } catch (error) {
        canWritePrivately = false
        logger.info({ err: error }, 'private reply failed; replying in the group instead')
      }
    }
    try {
      await target.inChat(chunk)
    } catch (error) {
      logger.warn({ err: error }, 'reply failed')
    }
  }

  return (text, opts) => {
    const isEphemeral = opts?.ephemeral ?? false
    for (const chunk of chunkMarkdown(text, { maxLength: deps.maxLength })) {
      chain = chain.then(() => sendChunk(chunk, isEphemeral))
    }
    return chain
  }
}
