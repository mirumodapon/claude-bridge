import { z } from 'zod'

import { MESSAGES } from '../../messages.js'
import { defineCommand } from '../define.js'
import type { CommandSpec } from '../spec.js'
import { accessStore } from './access-shared.js'
import type { BuiltinCommandDeps } from './deps.js'
import { SYSTEM_GROUP } from './groups.js'

const MAX_SYSTEM_PROMPT_LENGTH = 4000

export function systemCommands(deps: BuiltinCommandDeps): readonly CommandSpec[] {
  const store = accessStore(deps)
  const base = { group: SYSTEM_GROUP, level: 'admin' } as const

  const show = defineCommand({
    ...base,
    name: 'show',
    description: '查看這個頻道的固定指示',
    args: z.object({}),
    async handler(ctx) {
      await ctx.reply(
        MESSAGES.systemShown(store.scope(ctx).systemPrompt, deps.config.defaults.systemPrompt),
        { ephemeral: true },
      )
    },
  })

  const set = defineCommand({
    ...base,
    name: 'set',
    description: '設定這個頻道給 Claude 的固定指示，例如回答語言或風格',
    args: z.object({
      content: z.string().min(1).max(MAX_SYSTEM_PROMPT_LENGTH).describe('指示內容'),
    }),
    async handler(ctx, args) {
      store.saveScope({ ...store.scope(ctx), systemPrompt: args.content })
      await ctx.reply(MESSAGES.systemSaved, { ephemeral: true })
    },
  })

  const clear = defineCommand({
    ...base,
    name: 'clear',
    description: '清除這個頻道的固定指示',
    args: z.object({}),
    async handler(ctx) {
      store.saveScope({ ...store.scope(ctx), systemPrompt: null })
      await ctx.reply(MESSAGES.systemCleared, { ephemeral: true })
    },
  })

  return [show, set, clear]
}
