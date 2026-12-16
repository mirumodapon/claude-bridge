import type { Logger, ReplyOptions } from '@repo/core'
import { chunkMarkdown } from './chunk.js'
import { toSlackMrkdwn } from './mrkdwn.js'

/** Posts to the slash command's `response_url` (bolt's `respond`). */
export type CommandResponder = (text: string, isEphemeral: boolean) => Promise<void>

export interface CommandReplierDeps {
  readonly respond: CommandResponder
  readonly logger: Logger
  readonly maxLength: number
}

export type CommandReplier = (text: string, opts?: ReplyOptions) => Promise<void>

/** Slack accepts at most five messages per `response_url`. */
export const MAX_RESPONSES = 5

/**
 * The bolt layer acks the command right away (Slack wants it within 3 s); every reply then goes to
 * `response_url`, which stays valid for 30 minutes. The returned function always resolves; Slack
 * errors are logged.
 */
export function createCommandReplier(deps: CommandReplierDeps): CommandReplier {
  const { respond, logger } = deps
  let sent = 0
  let chain: Promise<void> = Promise.resolve()

  const sendOne = async (text: string, isEphemeral: boolean): Promise<void> => {
    if (sent >= MAX_RESPONSES) {
      logger.warn({ length: text.length }, 'response_url budget used up; reply dropped')
      return
    }
    sent += 1
    try {
      await respond(text, isEphemeral)
    } catch (error) {
      logger.warn({ err: error }, 'slash command reply failed')
    }
  }

  return (text, opts) => {
    const isEphemeral = opts?.ephemeral ?? false
    for (const chunk of chunkMarkdown(text, { maxLength: deps.maxLength })) {
      const converted = toSlackMrkdwn(chunk)
      chain = chain.then(() => sendOne(converted, isEphemeral))
    }
    return chain
  }
}
