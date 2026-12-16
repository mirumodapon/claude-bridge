import type { PermissionMode } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'

import { hasLevel } from '../../access/policy.js'
import { MESSAGES } from '../../messages.js'
import { defineCommand } from '../define.js'
import type { CommandSpec, PermissionLevel } from '../spec.js'
import type { BuiltinCommandDeps } from './deps.js'

type ModeOption = 'default' | 'acceptEdits' | 'plan' | 'bypassPermissions'

const MODES: readonly [ModeOption, ...ModeOption[]] = [
  'default',
  'acceptEdits',
  'plan',
  'bypassPermissions',
]

/** spec §5.6 */
export const MODE_LEVELS: Readonly<Record<ModeOption, PermissionLevel>> = {
  default: 'user',
  plan: 'user',
  acceptEdits: 'admin',
  bypassPermissions: 'owner',
}

export const MODE_LABELS: Readonly<Record<PermissionMode, string>> = {
  default: '預設',
  acceptEdits: '自動允許編輯',
  plan: '規劃',
  bypassPermissions: '全部允許',
  dontAsk: '不詢問（全部拒絕）',
  auto: '自動',
}

export function modeCommand(deps: BuiltinCommandDeps): CommandSpec {
  return defineCommand({
    name: 'mode',
    description: '切換這個頻道 session 的權限模式',
    level: 'user',
    args: z.object({ mode: z.enum(MODES).describe('權限模式') }),
    async handler(ctx, args) {
      if (!hasLevel(ctx.level, MODE_LEVELS[args.mode])) {
        await ctx.reply(MESSAGES.modeForbidden(MODE_LABELS[args.mode]), { ephemeral: true })
        return
      }
      if (args.mode === 'bypassPermissions') {
        const isConfirmed = await deps.confirm(ctx.ref, ctx.user.id, MESSAGES.bypassConfirm)
        if (!isConfirmed) {
          await ctx.reply(MESSAGES.modeCancelled, { ephemeral: true })
          return
        }
      }
      await deps.sessions.get(ctx.ref).setPermissionMode(args.mode)
      await ctx.reply(MESSAGES.modeChanged(MODE_LABELS[args.mode]))
    },
  })
}
