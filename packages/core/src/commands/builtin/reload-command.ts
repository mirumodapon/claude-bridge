import { z } from 'zod'

import { MESSAGES } from '../../messages.js'
import { defineCommand } from '../define.js'
import type { CommandSpec } from '../spec.js'
import type { BuiltinCommandDeps } from './deps.js'

/** Reads config.yaml again without restarting the bot. */
export function reloadCommand(deps: BuiltinCommandDeps): CommandSpec {
  return defineCommand({
    name: 'reload',
    description: '重新讀取 config.yaml，不用重啟 bot（部分設定仍要重啟才會生效）',
    level: 'owner',
    args: z.object({}),
    async handler(ctx) {
      const result = deps.reloadConfig()
      switch (result.kind) {
        case 'reloaded':
          await ctx.reply(MESSAGES.reloaded(result.applied, result.pending), { ephemeral: true })
          return
        case 'invalid':
          await ctx.reply(MESSAGES.reloadInvalid(result.issues), { ephemeral: true })
          return
        case 'unavailable':
          await ctx.reply(MESSAGES.reloadUnavailable, { ephemeral: true })
          return
      }
    },
  })
}
