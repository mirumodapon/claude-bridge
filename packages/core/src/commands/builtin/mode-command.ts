import type { PermissionMode } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'

import { hasLevel } from '../../access/policy.js'
import { MESSAGES } from '../../messages.js'
import { defineCommand } from '../define.js'
import type { CommandSpec, PermissionLevel } from '../spec.js'
import type { BuiltinCommandDeps } from './deps.js'

type ModeOption = 'default' | 'acceptEdits' | 'plan' | 'auto' | 'bypassPermissions'

const MODES: readonly [ModeOption, ...ModeOption[]] = [
  'default',
  'acceptEdits',
  'plan',
  'auto',
  'bypassPermissions',
]

/** spec §5.6 */
export const MODE_LEVELS: Readonly<Record<ModeOption, PermissionLevel>> = {
  default: 'user',
  plan: 'user',
  acceptEdits: 'admin',
  auto: 'admin',
  bypassPermissions: 'owner',
}

export const MODE_LABELS: Readonly<Record<PermissionMode, string>> = {
  default: '預設',
  acceptEdits: '自動允許編輯',
  plan: '規劃',
  bypassPermissions: '全部允許',
  dontAsk: '不詢問（全部拒絕）',
  auto: '自動（Claude 判斷安全的動作直接執行）',
}

export function modeCommand(deps: BuiltinCommandDeps): CommandSpec {
  return defineCommand({
    name: 'mode',
    description: 'Claude 動手前要不要先問你（不帶參數時顯示目前的模式）',
    level: 'user',
    args: z.object({
      mode: z
        .enum(MODES)
        .optional()
        .describe(
          'default 逐一確認、plan 只規劃、acceptEdits 自動允許編輯、auto 自動判斷、bypassPermissions 全部允許',
        ),
    }),
    async handler(ctx, args) {
      if (args.mode === undefined) {
        const current = deps.sessions.get(ctx.ref).snapshot().permissionMode
        await ctx.reply(MESSAGES.modeShown(MODE_LABELS[current]), { ephemeral: true })
        return
      }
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
