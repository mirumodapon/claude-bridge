import type { AccessRecord } from '@repo/db'
import { z } from 'zod'

import { approvePairing } from '../../access/pairing.js'
import { MESSAGES } from '../../messages.js'
import { defineCommand } from '../define.js'
import type { CommandContext, CommandSpec } from '../spec.js'
import { accessStore, describeDm, parseUserId, withEntry, withoutEntry } from './access-shared.js'
import type { BuiltinCommandDeps } from './deps.js'
import { DM_GROUP } from './groups.js'

const POLICIES = ['pairing', 'allowlist', 'off'] as const
const USER_ARG = z.object({
  user: z.string().min(1).describe('使用者：@提及、使用者 ID，或 platform:id'),
})

export function dmCommands(deps: BuiltinCommandDeps): readonly CommandSpec[] {
  const store = accessStore(deps)
  const base = { group: DM_GROUP, level: 'owner' } as const

  const updateList = async (
    ctx: CommandContext,
    user: string,
    change: (list: readonly string[], userId: string) => readonly string[],
  ): Promise<void> => {
    const userId = parseUserId(user, ctx.ref.platform)
    if (!userId) {
      await ctx.reply(MESSAGES.accessUserRequired, { ephemeral: true })
      return
    }
    const current = store.access()
    const access: AccessRecord = { ...current, dmAllowFrom: change(current.dmAllowFrom, userId) }
    store.saveAccess(access)
    await ctx.reply(`${MESSAGES.accessUpdated}\n${describeDm(access)}`, { ephemeral: true })
  }

  const show = defineCommand({
    ...base,
    name: 'show',
    description: '查看私訊政策與名單',
    args: z.object({}),
    async handler(ctx) {
      await ctx.reply(describeDm(store.access()), { ephemeral: true })
    },
  })

  const policy = defineCommand({
    ...base,
    name: 'policy',
    description: '誰可以私訊 bot：pairing 驗證碼配對、allowlist 只限名單、off 只有 Owner',
    args: z.object({ policy: z.enum(POLICIES).describe('私訊政策') }),
    async handler(ctx, args) {
      const access: AccessRecord = {
        ...store.access(),
        dmPolicy: args.policy === 'off' ? 'disabled' : args.policy,
      }
      store.saveAccess(access)
      await ctx.reply(`${MESSAGES.accessUpdated}\n${describeDm(access)}`, { ephemeral: true })
    },
  })

  const allow = defineCommand({
    ...base,
    name: 'allow',
    description: '允許某人私訊 bot',
    args: USER_ARG,
    async handler(ctx, args) {
      await updateList(ctx, args.user, withEntry)
    },
  })

  const remove = defineCommand({
    ...base,
    name: 'remove',
    description: '取消某人的私訊權限',
    args: USER_ARG,
    async handler(ctx, args) {
      await updateList(ctx, args.user, withoutEntry)
    },
  })

  const pair = defineCommand({
    ...base,
    name: 'pair',
    description: '核准陌生人私訊時收到的驗證碼',
    args: z.object({ code: z.string().min(1).max(20).describe('6 碼驗證碼') }),
    async handler(ctx, args) {
      const paired = approvePairing(args.code, {
        db: deps.db,
        now: deps.clock.now(),
        defaultAccess: store.access(),
      })
      if (!paired) {
        await ctx.reply(MESSAGES.pairCodeInvalid, { ephemeral: true })
        return
      }
      await deps.notify(paired.dmRef, MESSAGES.paired).catch(() => undefined)
      await ctx.reply(MESSAGES.pairApproved(paired.userId), { ephemeral: true })
    },
  })

  return [show, policy, allow, remove, pair]
}
