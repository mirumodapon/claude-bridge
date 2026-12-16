import type { AccessRecord, ScopeRecord } from '@repo/db'
import { z } from 'zod'

import { approvePairing } from '../../access/pairing.js'
import { MESSAGES } from '../../messages.js'
import { type Platform, scopeKey } from '../../platform.js'
import { defineCommand } from '../define.js'
import type { CommandSpec } from '../spec.js'
import type { BuiltinCommandDeps } from './deps.js'
import { defaultScope } from './scope.js'

const ACTIONS = [
  'show',
  'enable',
  'disable',
  'require_mention',
  'no_mention',
  'allow',
  'disallow',
  'admin',
  'unadmin',
  'dm_policy',
  'dm_allow',
  'dm_disallow',
  'pair',
] as const

const USER_ACTIONS: ReadonlySet<string> = new Set([
  'allow',
  'disallow',
  'admin',
  'unadmin',
  'dm_allow',
  'dm_disallow',
])

const MENTION = /^<@!?(\d+)>$/
const QUALIFIED = /^(discord|slack|telegram):\S+$/
const RAW_ID = /^\S+$/

export function parseUserId(input: string, platform: Platform): string | null {
  const trimmed = input.trim()
  const mention = MENTION.exec(trimmed)
  if (mention?.[1]) return `${platform}:${mention[1]}`
  if (QUALIFIED.test(trimmed)) return trimmed
  if (RAW_ID.test(trimmed)) return `${platform}:${trimmed}`
  return null
}

const withEntry = (list: readonly string[], entry: string): readonly string[] =>
  list.includes(entry) ? list : [...list, entry]

const withoutEntry = (list: readonly string[], entry: string): readonly string[] =>
  list.filter((item) => item !== entry)

const describeScope = (scope: ScopeRecord, access: AccessRecord): string =>
  [
    `**頻道**：${scope.enabled ? '已開放' : '未開放'}，${scope.requireMention ? '需要 @bot' : '不需要 @bot'}`,
    `**可使用的人**：${scope.allowFrom.length > 0 ? scope.allowFrom.join(', ') : '頻道裡任何人'}`,
    `**Admin**：${scope.admins.length > 0 ? scope.admins.join(', ') : '無'}`,
    `**私訊**：${access.dmPolicy}，名單：${access.dmAllowFrom.length > 0 ? access.dmAllowFrom.join(', ') : '無'}`,
  ].join('\n')

export function accessCommand(deps: BuiltinCommandDeps): CommandSpec {
  const currentAccess = (): AccessRecord =>
    deps.db.access.get() ?? {
      dmPolicy: deps.config.access.dm.policy,
      dmAllowFrom: deps.config.access.dm.allowFrom,
    }

  return defineCommand({
    name: 'access',
    description: '管理這個頻道的開放設定、使用者與私訊政策',
    level: 'owner',
    args: z.object({
      action: z.enum(ACTIONS).describe('要執行的動作'),
      user: z.string().min(1).optional().describe('使用者（@提及、ID 或 platform:id）'),
      policy: z.enum(['pairing', 'allowlist', 'disabled']).optional().describe('私訊政策'),
      code: z.string().min(1).max(20).optional().describe('配對驗證碼'),
    }),
    async handler(ctx, args) {
      if (args.action === 'pair') {
        if (!args.code) {
          await ctx.reply(MESSAGES.pairCodeRequired, { ephemeral: true })
          return
        }
        const paired = approvePairing(args.code, {
          db: deps.db,
          now: deps.clock.now(),
          defaultAccess: currentAccess(),
        })
        if (!paired) {
          await ctx.reply(MESSAGES.pairCodeInvalid, { ephemeral: true })
          return
        }
        await deps.notify(paired.dmRef, MESSAGES.paired).catch(() => undefined)
        await ctx.reply(MESSAGES.pairApproved(paired.userId), { ephemeral: true })
        return
      }

      const key = scopeKey(ctx.ref)
      const scope = deps.db.scopes.get(key) ?? defaultScope(key)
      const access = currentAccess()

      let userId: string | null = null
      if (USER_ACTIONS.has(args.action)) {
        userId = args.user ? parseUserId(args.user, ctx.ref.platform) : null
        if (!userId) {
          await ctx.reply(MESSAGES.accessUserRequired, { ephemeral: true })
          return
        }
      }

      const nextScope = ((): ScopeRecord => {
        switch (args.action) {
          case 'enable':
            return { ...scope, enabled: true }
          case 'disable':
            return { ...scope, enabled: false }
          case 'require_mention':
            return { ...scope, requireMention: true }
          case 'no_mention':
            return { ...scope, requireMention: false }
          case 'allow':
            return userId ? { ...scope, allowFrom: withEntry(scope.allowFrom, userId) } : scope
          case 'disallow':
            return userId ? { ...scope, allowFrom: withoutEntry(scope.allowFrom, userId) } : scope
          case 'admin':
            return userId ? { ...scope, admins: withEntry(scope.admins, userId) } : scope
          case 'unadmin':
            return userId ? { ...scope, admins: withoutEntry(scope.admins, userId) } : scope
          default:
            return scope
        }
      })()

      if (args.action === 'dm_policy' && !args.policy) {
        await ctx.reply(MESSAGES.accessPolicyRequired, { ephemeral: true })
        return
      }
      const nextAccess = ((): AccessRecord => {
        switch (args.action) {
          case 'dm_policy':
            return args.policy ? { ...access, dmPolicy: args.policy } : access
          case 'dm_allow':
            return userId
              ? { ...access, dmAllowFrom: withEntry(access.dmAllowFrom, userId) }
              : access
          case 'dm_disallow':
            return userId
              ? { ...access, dmAllowFrom: withoutEntry(access.dmAllowFrom, userId) }
              : access
          default:
            return access
        }
      })()

      if (args.action !== 'show') {
        if (nextScope !== scope) deps.db.scopes.upsert(nextScope)
        if (nextAccess !== access) deps.db.access.save(nextAccess)
      }
      const header = args.action === 'show' ? '' : `${MESSAGES.accessUpdated}\n`
      await ctx.reply(`${header}${describeScope(nextScope, nextAccess)}`, { ephemeral: true })
    },
  })
}
