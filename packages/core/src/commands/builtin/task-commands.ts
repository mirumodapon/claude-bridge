import { comparableLimit } from '@repo/config'
import type { TaskRecord } from '@repo/db'
import { z } from 'zod'

import { MESSAGES } from '../../messages.js'
import { scopeKey } from '../../platform.js'
import {
  checkSchedule,
  formatTime,
  MIN_SCHEDULE_INTERVAL_MS,
  nextScheduleRun,
  parseWhen,
} from '../../scheduler/time.js'
import { defineCommand } from '../define.js'
import type { CommandContext, CommandSpec } from '../spec.js'
import type { BuiltinCommandDeps } from './deps.js'
import { REMIND_GROUP, SCHEDULE_GROUP } from './groups.js'

const MAX_PROMPT_LENGTH = 4000
const ID_ARG = z.object({ id: z.string().min(1).describe('排程或提醒的 ID（list 裡看得到）') })
const PROMPT = z
  .string()
  .min(1)
  .max(MAX_PROMPT_LENGTH)
  .describe('時間到時要 Claude 做的事，例如「整理今天的科技新聞」「提醒大家開會」')

/** The creator or an admin of the chat. */
const canChange = (ctx: CommandContext, task: TaskRecord): boolean =>
  task.createdBy === ctx.user.id || ctx.level !== 'user'

/**
 * Per-chat scheduled tasks (`schedule`, recurring) and reminders (`remind`, once). When one is
 * due, Claude does the task in the chat's session as the person who set it up.
 */
export function taskCommands(deps: BuiltinCommandDeps): readonly CommandSpec[] {
  if (!deps.config.scheduler.enabled) return []
  const { db, clock, config } = deps
  const { timezone, maxTasksPerChannel } = config.scheduler
  const at = (ms: number | null): string => (ms === null ? '—' : formatTime(ms, timezone))

  const inChat = (ctx: CommandContext, id: string): TaskRecord | undefined => {
    const task = db.tasks.get(id.trim().toLowerCase())
    return task?.scopeKey === scopeKey(ctx.ref) ? task : undefined
  }

  /** Finds a task of this chat the caller may change, or replies why not. */
  const editable = async (
    ctx: CommandContext,
    id: string,
    kind?: TaskRecord['kind'],
  ): Promise<TaskRecord | null> => {
    const task = inChat(ctx, id)
    if (!task || (kind !== undefined && task.kind !== kind)) {
      await ctx.reply(MESSAGES.taskNotFound(id), { ephemeral: true })
      return null
    }
    if (!canChange(ctx, task)) {
      await ctx.reply(MESSAGES.taskNotYours, { ephemeral: true })
      return null
    }
    return task
  }

  const create = async (
    ctx: CommandContext,
    fields: Pick<TaskRecord, 'kind' | 'cron' | 'prompt' | 'nextRunAt'>,
  ): Promise<string | null> => {
    const key = scopeKey(ctx.ref)
    if (db.tasks.listByScope(key).length >= comparableLimit(maxTasksPerChannel)) {
      await ctx.reply(MESSAGES.taskLimit(maxTasksPerChannel), { ephemeral: true })
      return null
    }
    let id = deps.tasks.newId()
    while (db.tasks.get(id)) id = deps.tasks.newId()
    db.tasks.upsert({
      id,
      scopeKey: key,
      ref: ctx.ref,
      createdBy: ctx.user.id,
      createdAt: clock.now(),
      lastRunAt: null,
      ...fields,
    })
    return id
  }

  const listOf = (ctx: CommandContext, kind: TaskRecord['kind']): readonly string[] =>
    db.tasks
      .listByScope(scopeKey(ctx.ref))
      .filter((task) => task.kind === kind)
      .map((task) => {
        const when =
          task.kind === 'schedule'
            ? `\`${task.cron ?? ''}\`，${task.nextRunAt === null ? '已暫停' : `下一次 ${at(task.nextRunAt)}`}`
            : at(task.nextRunAt)
        return `- \`${task.id}\` ${when}：${task.prompt.slice(0, 60)}（${task.createdBy}）`
      })

  const scheduleAdd = defineCommand({
    group: SCHEDULE_GROUP,
    name: 'add',
    description: '新增週期性的排程',
    level: 'admin',
    args: z.object({
      when: z
        .string()
        .min(1)
        .describe('多久一次：每天 09:00、平日 09:00、每週一 09:00、每小時，或 cron（0 9 * * 1-5）'),
      task: PROMPT,
    }),
    async handler(ctx, args) {
      const checked = checkSchedule(args.when, timezone, clock.now())
      if (!checked.ok) {
        await ctx.reply(
          checked.error === 'too_frequent'
            ? MESSAGES.scheduleTooFrequent(MIN_SCHEDULE_INTERVAL_MS / 60_000)
            : MESSAGES.scheduleInvalid,
          { ephemeral: true },
        )
        return
      }
      const { cron, nextRunAt } = checked.value
      const id = await create(ctx, { kind: 'schedule', cron, prompt: args.task, nextRunAt })
      if (id) await ctx.reply(MESSAGES.scheduleAdded(id, cron, at(nextRunAt)))
    },
  })

  const scheduleList = defineCommand({
    group: SCHEDULE_GROUP,
    name: 'list',
    description: '查看這個聊天室的排程',
    level: 'user',
    args: z.object({}),
    async handler(ctx) {
      await ctx.reply(MESSAGES.taskList('schedule', listOf(ctx, 'schedule')), { ephemeral: true })
    },
  })

  const scheduleRemove = defineCommand({
    group: SCHEDULE_GROUP,
    name: 'remove',
    description: '刪除排程（建立的人或 Admin）',
    level: 'user',
    args: ID_ARG,
    async handler(ctx, args) {
      const task = await editable(ctx, args.id, 'schedule')
      if (!task) return
      db.tasks.delete(task.id)
      await ctx.reply(MESSAGES.taskRemoved(task.id))
    },
  })

  const schedulePause = defineCommand({
    group: SCHEDULE_GROUP,
    name: 'pause',
    description: '暫停排程',
    level: 'admin',
    args: ID_ARG,
    async handler(ctx, args) {
      const task = await editable(ctx, args.id, 'schedule')
      if (!task) return
      db.tasks.upsert({ ...task, nextRunAt: null })
      await ctx.reply(MESSAGES.taskPaused(task.id))
    },
  })

  const scheduleResume = defineCommand({
    group: SCHEDULE_GROUP,
    name: 'resume',
    description: '恢復暫停的排程',
    level: 'admin',
    args: ID_ARG,
    async handler(ctx, args) {
      const task = await editable(ctx, args.id, 'schedule')
      if (!task) return
      const nextRunAt = nextScheduleRun(task.cron ?? '', timezone, clock.now())
      db.tasks.upsert({ ...task, nextRunAt })
      await ctx.reply(MESSAGES.taskResumed(task.id, at(nextRunAt)))
    },
  })

  const scheduleRun = defineCommand({
    group: SCHEDULE_GROUP,
    name: 'run',
    description: '馬上執行一次排程（不影響原本的時間）',
    level: 'admin',
    args: ID_ARG,
    async handler(ctx, args) {
      const task = await editable(ctx, args.id, 'schedule')
      if (!task) return
      await ctx.reply(MESSAGES.taskRunNow(task.id), { ephemeral: true })
      await deps.tasks.runNow(task)
    },
  })

  const remindAdd = defineCommand({
    group: REMIND_GROUP,
    name: 'add',
    description: '新增單次提醒',
    level: 'user',
    args: z.object({
      when: z
        .string()
        .min(1)
        .describe('什麼時候：30m、2h、1d、1h30m、09:00（下一個 9 點）、2026-12-20 09:00'),
      task: PROMPT,
    }),
    async handler(ctx, args) {
      const when = parseWhen(args.when, timezone, clock.now())
      if (!when.ok) {
        const message = {
          invalid: MESSAGES.whenInvalid,
          past: MESSAGES.whenPast,
          too_far: MESSAGES.whenTooFar,
        }[when.error]
        await ctx.reply(message, { ephemeral: true })
        return
      }
      const id = await create(ctx, {
        kind: 'reminder',
        cron: null,
        prompt: args.task,
        nextRunAt: when.value,
      })
      if (id) await ctx.reply(MESSAGES.reminderAdded(id, at(when.value)))
    },
  })

  const remindList = defineCommand({
    group: REMIND_GROUP,
    name: 'list',
    description: '查看這個聊天室的提醒',
    level: 'user',
    args: z.object({}),
    async handler(ctx) {
      await ctx.reply(MESSAGES.taskList('reminder', listOf(ctx, 'reminder')), { ephemeral: true })
    },
  })

  const remindRemove = defineCommand({
    group: REMIND_GROUP,
    name: 'remove',
    description: '取消提醒（建立的人或 Admin）',
    level: 'user',
    args: ID_ARG,
    async handler(ctx, args) {
      const task = await editable(ctx, args.id, 'reminder')
      if (!task) return
      db.tasks.delete(task.id)
      await ctx.reply(MESSAGES.taskRemoved(task.id))
    },
  })

  return [
    scheduleAdd,
    scheduleList,
    scheduleRemove,
    schedulePause,
    scheduleResume,
    scheduleRun,
    remindAdd,
    remindList,
    remindRemove,
  ]
}
