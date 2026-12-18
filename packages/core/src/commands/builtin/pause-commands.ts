import { z } from 'zod'

import { MESSAGES } from '../../messages.js'
import { formatTime } from '../../scheduler/time.js'
import { defineCommand } from '../define.js'
import type { CommandSpec } from '../spec.js'
import type { BuiltinCommandDeps } from './deps.js'

/** Stops and restarts handing new messages to Claude in every chat at once. */
export function pauseCommands(deps: BuiltinCommandDeps): readonly CommandSpec[] {
  const root = deps.config.commands.name
  const since = (at: number): string => formatTime(at, deps.config.scheduler.timezone)

  const pause = defineCommand({
    name: 'pause',
    description: '暫停 bot：所有頻道和私訊的新訊息都不交給 Claude，直到 resume',
    level: 'owner',
    args: z.object({}),
    async handler(ctx) {
      const current = deps.pause.current
      if (current) {
        await ctx.reply(MESSAGES.alreadyPaused(current.pausedBy, since(current.pausedAt), root), {
          ephemeral: true,
        })
        return
      }
      deps.pause.pause({ pausedBy: ctx.user.id, pausedAt: deps.clock.now() })
      await ctx.reply(MESSAGES.paused(root))
    },
  })

  const resume = defineCommand({
    name: 'resume',
    description: '恢復 bot，繼續回應訊息',
    level: 'owner',
    args: z.object({}),
    async handler(ctx) {
      if (!deps.pause.resume()) {
        await ctx.reply(MESSAGES.notPaused, { ephemeral: true })
        return
      }
      await ctx.reply(MESSAGES.resumed)
    },
  })

  return [pause, resume]
}
