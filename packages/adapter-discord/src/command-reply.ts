import type { Clock, Logger, ReplyOptions } from '@repo/core'
import { chunkMarkdown } from './chunk.js'

export interface InteractionReplyTarget {
  reply(text: string, isEphemeral: boolean): Promise<void>
  followUp(text: string, isEphemeral: boolean): Promise<void>
  deferReply(isEphemeral: boolean): Promise<void>
  editReply(text: string): Promise<void>
}

export interface CommandReplierDeps {
  readonly target: InteractionReplyTarget
  readonly clock: Clock
  readonly logger: Logger
  readonly isDeferEphemeral: boolean
  readonly maxLength: number
}

export type CommandReplier = (text: string, opts?: ReplyOptions) => Promise<void>

type ReplyState = 'fresh' | 'deferred' | 'replied'

export const AUTO_DEFER_MS = 2500

/** The returned function always resolves; Discord errors are logged. */
export function createCommandReplier(deps: CommandReplierDeps): CommandReplier {
  const { target, logger } = deps
  let state: ReplyState = 'fresh'
  let chain: Promise<void> = Promise.resolve()

  const runStep = async (label: string, step: () => Promise<void>): Promise<void> => {
    try {
      await step()
    } catch (error) {
      logger.warn({ err: error, step: label }, 'interaction reply failed')
    }
  }
  const enqueue = (label: string, step: () => Promise<void>): Promise<void> => {
    chain = chain.then(() => runStep(label, step))
    return chain
  }

  const deferTimer = deps.clock.setTimeout(() => {
    if (state !== 'fresh') return
    state = 'deferred'
    void enqueue('deferReply', () => target.deferReply(deps.isDeferEphemeral))
  }, AUTO_DEFER_MS)

  return (text, opts) => {
    deferTimer[Symbol.dispose]()
    const isEphemeral = opts?.ephemeral ?? false
    let last = chain
    for (const chunk of chunkMarkdown(text, { maxLength: deps.maxLength })) {
      if (state === 'fresh') {
        state = 'replied'
        last = enqueue('reply', () => target.reply(chunk, isEphemeral))
      } else if (state === 'deferred') {
        state = 'replied'
        last = enqueue('editReply', () => target.editReply(chunk))
      } else {
        last = enqueue('followUp', () => target.followUp(chunk, isEphemeral))
      }
    }
    return last
  }
}
