import { z } from 'zod'

import { MESSAGES } from '../../messages.js'
import { scopeKey } from '../../platform.js'
import { defineCommand } from '../define.js'
import type { CommandSpec } from '../spec.js'
import type { BuiltinCommandDeps } from './deps.js'
import { defaultScope } from './scope.js'

const MAX_SYSTEM_PROMPT_LENGTH = 4000

export function systemCommand(deps: BuiltinCommandDeps): CommandSpec {
  return defineCommand({
    name: 'system',
    description: '設定或查看這個頻道的自訂指示',
    level: 'admin',
    args: z.object({
      content: z.string().min(1).max(MAX_SYSTEM_PROMPT_LENGTH).optional().describe('新的自訂指示'),
      clear: z.boolean().optional().describe('清除自訂指示'),
    }),
    async handler(ctx, args) {
      const key = scopeKey(ctx.ref)
      const scope = deps.db.scopes.get(key) ?? defaultScope(key)
      if (args.clear) {
        deps.db.scopes.upsert({ ...scope, systemPrompt: null })
        await ctx.reply(MESSAGES.systemCleared, { ephemeral: true })
        return
      }
      if (args.content === undefined) {
        await ctx.reply(MESSAGES.systemShown(scope.systemPrompt), { ephemeral: true })
        return
      }
      deps.db.scopes.upsert({ ...scope, systemPrompt: args.content })
      await ctx.reply(MESSAGES.systemSaved, { ephemeral: true })
    },
  })
}
