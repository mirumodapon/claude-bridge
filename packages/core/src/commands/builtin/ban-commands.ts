import { z } from 'zod'

import { MESSAGES } from '../../messages.js'
import { defineCommand } from '../define.js'
import type { CommandSpec } from '../spec.js'
import { parseUserId } from './access-shared.js'
import type { BuiltinCommandDeps } from './deps.js'
import { BAN_GROUP } from './groups.js'

const USER_ARG = z.object({
  user: z.string().min(1).describe('使用者或 bot：@提及、ID，或 platform:id'),
})

/** People the bot ignores everywhere: messages, commands and buttons (owners can't be banned). */
export function banCommands(deps: BuiltinCommandDeps): readonly CommandSpec[] {
  const base = { group: BAN_GROUP, level: 'owner' } as const

  const list = defineCommand({
    ...base,
    name: 'list',
    description: '查看被 ban 的人',
    args: z.object({}),
    async handler(ctx) {
      await ctx.reply(MESSAGES.banList(deps.db.bans.list().map((ban) => ban.userId)), {
        ephemeral: true,
      })
    },
  })

  const add = defineCommand({
    ...base,
    name: 'add',
    description: 'ban 一個人或 bot：bot 會無視他的所有訊息、指令與按鈕',
    args: USER_ARG,
    async handler(ctx, args) {
      const userId = parseUserId(args.user, ctx.ref.platform)
      if (!userId) {
        await ctx.reply(MESSAGES.accessUserRequired, { ephemeral: true })
        return
      }
      if (deps.config.owners.includes(userId)) {
        await ctx.reply(MESSAGES.banOwnerRefused, { ephemeral: true })
        return
      }
      deps.db.bans.add({ userId, bannedBy: ctx.user.id, bannedAt: deps.clock.now() })
      await ctx.reply(MESSAGES.banned(userId), { ephemeral: true })
    },
  })

  const remove = defineCommand({
    ...base,
    name: 'remove',
    description: '解除 ban',
    args: USER_ARG,
    async handler(ctx, args) {
      const userId = parseUserId(args.user, ctx.ref.platform)
      if (!userId) {
        await ctx.reply(MESSAGES.accessUserRequired, { ephemeral: true })
        return
      }
      const wasBanned = deps.db.bans.remove(userId)
      await ctx.reply(wasBanned ? MESSAGES.unbanned(userId) : MESSAGES.notBanned(userId), {
        ephemeral: true,
      })
    },
  })

  return [add, remove, list]
}
