import { z } from 'zod'

import { formatHelp } from '../help.js'
import { defineCommand } from '../define.js'
import type { CommandSpec } from '../spec.js'
import type { BuiltinCommandDeps } from './deps.js'

export function helpCommand(deps: BuiltinCommandDeps): CommandSpec {
  return defineCommand({
    name: 'help',
    description: '列出你在這裡可以用的指令',
    level: 'user',
    args: z.object({}),
    async handler(ctx) {
      await ctx.reply(formatHelp(deps.commandSet(), ctx.level), { ephemeral: true })
    },
  })
}
