import type { UsageSummary } from '@repo/db'
import { z } from 'zod'

import { MESSAGES } from '../../messages.js'
import { defineCommand } from '../define.js'
import type { CommandSpec } from '../spec.js'
import type { BuiltinCommandDeps } from './deps.js'

const DAYS_PER_WEEK = 7

/** Local-time starts of today, this week (Monday) and this month. */
export function periodStarts(nowMs: number): { day: number; week: number; month: number } {
  const now = new Date(nowMs)
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const daysSinceMonday = (day.getDay() + DAYS_PER_WEEK - 1) % DAYS_PER_WEEK
  const week = new Date(day.getFullYear(), day.getMonth(), day.getDate() - daysSinceMonday)
  const month = new Date(now.getFullYear(), now.getMonth(), 1)
  return { day: day.getTime(), week: week.getTime(), month: month.getTime() }
}

const line = (label: string, usage: UsageSummary): string =>
  `**${label}**：$${usage.costUsd.toFixed(2)}（${usage.turns} 個回合）`

export function usageCommand(deps: BuiltinCommandDeps): CommandSpec {
  return defineCommand({
    name: 'usage',
    description: '查看今天、本週、本月的費用',
    level: 'owner',
    args: z.object({}),
    async handler(ctx) {
      const starts = periodStarts(deps.clock.now())
      const lines = [
        line('今天', deps.db.turns.summarySince(starts.day)),
        line('本週', deps.db.turns.summarySince(starts.week)),
        line('本月', deps.db.turns.summarySince(starts.month)),
        MESSAGES.usageNote,
      ]
      await ctx.reply(lines.join('\n'), { ephemeral: true })
    },
  })
}
