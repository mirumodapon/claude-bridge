import { z } from 'zod'

import { MESSAGES } from '../../messages.js'
import { defineCommand } from '../define.js'
import type { CommandSpec } from '../spec.js'
import { accessStore, describeChannel } from './access-shared.js'
import type { BuiltinCommandDeps } from './deps.js'
import { CHANNEL_GROUP, ON_OFF } from './groups.js'

export function channelCommands(deps: BuiltinCommandDeps): readonly CommandSpec[] {
  const store = accessStore(deps)
  const base = { group: CHANNEL_GROUP, level: 'owner' } as const

  const show = defineCommand({
    ...base,
    name: 'show',
    description: '查看這個頻道的開放設定、使用者與 Admin',
    args: z.object({}),
    async handler(ctx) {
      await ctx.reply(describeChannel(store.scope(ctx)), { ephemeral: true })
    },
  })

  const on = defineCommand({
    ...base,
    name: 'on',
    description: '開放這個頻道，bot 開始回應',
    args: z.object({}),
    async handler(ctx) {
      const scope = { ...store.scope(ctx), enabled: true }
      store.saveScope(scope)
      await ctx.reply(`${MESSAGES.channelOn}\n${describeChannel(scope)}`, { ephemeral: true })
    },
  })

  const off = defineCommand({
    ...base,
    name: 'off',
    description: '關閉這個頻道，bot 不再回應',
    args: z.object({}),
    async handler(ctx) {
      const scope = { ...store.scope(ctx), enabled: false }
      store.saveScope(scope)
      await ctx.reply(MESSAGES.channelOff, { ephemeral: true })
    },
  })

  const mention = defineCommand({
    ...base,
    name: 'mention',
    description: '是否要 @bot 才回應（off：頻道裡每則訊息都回應）',
    args: z.object({ state: z.enum(ON_OFF).describe('on：要 @bot；off：不用 @bot') }),
    async handler(ctx, args) {
      const requireMention = args.state === 'on'
      store.saveScope({ ...store.scope(ctx), requireMention })
      await ctx.reply(requireMention ? MESSAGES.mentionOn : MESSAGES.mentionOff, {
        ephemeral: true,
      })
    },
  })

  return [show, on, off, mention]
}
