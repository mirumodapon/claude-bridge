import type { ScopeRecord } from '@repo/db'
import { z } from 'zod'

import { MESSAGES } from '../../messages.js'
import { defineCommand } from '../define.js'
import type { CommandContext, CommandSpec } from '../spec.js'
import {
  accessStore,
  describeChannel,
  parseUserId,
  withEntry,
  withoutEntry,
} from './access-shared.js'
import type { BuiltinCommandDeps } from './deps.js'
import { MEMBER_GROUP } from './groups.js'

const USER_ARG = z.object({
  user: z.string().min(1).describe('使用者：@提及、使用者 ID，或 platform:id'),
})

export function memberCommands(deps: BuiltinCommandDeps): readonly CommandSpec[] {
  const store = accessStore(deps)
  const base = { group: MEMBER_GROUP, level: 'owner', args: USER_ARG } as const

  const update = async (
    ctx: CommandContext,
    user: string,
    change: (scope: ScopeRecord, userId: string) => ScopeRecord,
  ): Promise<void> => {
    const userId = parseUserId(user, ctx.ref.platform)
    if (!userId) {
      await ctx.reply(MESSAGES.accessUserRequired, { ephemeral: true })
      return
    }
    const scope = change(store.scope(ctx), userId)
    store.saveScope(scope)
    await ctx.reply(`${MESSAGES.accessUpdated}\n${describeChannel(scope, deps.config)}`, {
      ephemeral: true,
    })
  }

  const list = defineCommand({
    ...base,
    name: 'list',
    description: '查看這個頻道的使用者名單與 Admin',
    args: z.object({}),
    async handler(ctx) {
      await ctx.reply(describeChannel(store.scope(ctx), deps.config), { ephemeral: true })
    },
  })

  const add = defineCommand({
    ...base,
    name: 'add',
    description: '加入使用者名單（名單有人之後，只有名單上的人能用）',
    async handler(ctx, args) {
      await update(ctx, args.user, (scope, id) => ({
        ...scope,
        allowFrom: withEntry(scope.allowFrom, id),
      }))
    },
  })

  const remove = defineCommand({
    ...base,
    name: 'remove',
    description: '從使用者名單移除',
    async handler(ctx, args) {
      await update(ctx, args.user, (scope, id) => ({
        ...scope,
        allowFrom: withoutEntry(scope.allowFrom, id),
      }))
    },
  })

  const admin = defineCommand({
    ...base,
    name: 'admin',
    description: '指定為這個頻道的 Admin',
    async handler(ctx, args) {
      await update(ctx, args.user, (scope, id) => ({
        ...scope,
        admins: withEntry(scope.admins, id),
      }))
    },
  })

  const unadmin = defineCommand({
    ...base,
    name: 'unadmin',
    description: '取消這個頻道的 Admin',
    async handler(ctx, args) {
      await update(ctx, args.user, (scope, id) => ({
        ...scope,
        admins: withoutEntry(scope.admins, id),
      }))
    },
  })

  return [list, add, remove, admin, unadmin]
}
