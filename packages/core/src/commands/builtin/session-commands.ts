import { z } from 'zod'

import { workingDirectoryOf } from '../../agent/options.js'
import { MESSAGES, STATE_LABELS } from '../../messages.js'
import { scopeKey } from '../../platform.js'
import { formatTime } from '../../scheduler/time.js'
import { defineCommand } from '../define.js'
import type { CommandSpec } from '../spec.js'
import type { BuiltinCommandDeps } from './deps.js'
import { MODE_LABELS } from './mode-command.js'

const MAX_TITLE_LENGTH = 100
const MAX_MODEL_LENGTH = 100

const formatUsd = (amount: number): string => `$${amount.toFixed(2)}`

export function sessionCommands(deps: BuiltinCommandDeps): readonly CommandSpec[] {
  const chat = defineCommand({
    name: 'chat',
    description: '和 Claude 說話，效果和 @bot 一樣',
    level: 'user',
    args: z.object({ content: z.string().min(1).describe('要送給 Claude 的內容') }),
    async handler(ctx, args) {
      const result = await deps.submit({
        ref: ctx.ref,
        messageId: '',
        author: ctx.user,
        text: args.content,
        attachments: [],
        addressedToBot: true,
        receivedAt: new Date(deps.clock.now()),
      })
      if (result.kind === 'blocked') {
        await ctx.reply(MESSAGES.passthroughBlocked(result.name), { ephemeral: true })
        return
      }
      if (result.kind === 'paused') {
        await ctx.reply(MESSAGES.pausedNotice, { ephemeral: true })
        return
      }
      await ctx.reply(
        result.position > 0 ? MESSAGES.chatQueued(result.position) : MESSAGES.chatSubmitted,
        { ephemeral: true },
      )
    },
  })

  const newSession = defineCommand({
    name: 'new',
    description: '開始新的對話（舊的對話可以用 session list 找回）',
    level: 'user',
    args: z.object({
      title: z.string().min(1).max(MAX_TITLE_LENGTH).optional().describe('新 session 的標題'),
    }),
    async handler(ctx, args) {
      const session = deps.sessions.get(ctx.ref)
      session.reset()
      session.rename(args.title ?? '')
      await ctx.reply(MESSAGES.newSession(args.title))
    },
  })

  const stop = defineCommand({
    name: 'stop',
    description: '中斷 Claude 目前的回覆',
    level: 'user',
    args: z.object({ all: z.boolean().optional().describe('同時清空排隊中的訊息') }),
    async handler(ctx, args) {
      const isAll = args.all ?? false
      const wasRunning = await deps.sessions.get(ctx.ref).interrupt({ clearQueue: isAll })
      if (isAll) {
        await ctx.reply(MESSAGES.stoppedAll)
        return
      }
      await ctx.reply(wasRunning ? MESSAGES.stopped : MESSAGES.nothingToStop)
    },
  })

  const status = defineCommand({
    name: 'status',
    description: '這個頻道目前的模型、模式、工作目錄與費用',
    level: 'user',
    args: z.object({}),
    async handler(ctx) {
      const snapshot = deps.sessions.get(ctx.ref).snapshot()
      const scope = deps.db.scopes.get(scopeKey(ctx.ref))
      const cwd = workingDirectoryOf(snapshot, scope)
      const lines = [
        `**狀態**：${STATE_LABELS[snapshot.state]}`,
        `**模型**：\`${snapshot.model}\``,
        `**工作目錄**：${cwd ? `\`${cwd}\`` : MESSAGES.chatOnly}`,
        `**權限模式**：${MODE_LABELS[snapshot.permissionMode]}`,
        `**排隊**：${snapshot.queueLength}`,
        `**累計費用**：${formatUsd(snapshot.totalCostUsd)}`,
        ...(snapshot.agentSessionId
          ? [
              `**Session ID**：\`${snapshot.agentSessionId}\`（\`/${deps.config.commands.name} session show\` 看怎麼在電腦上接續）`,
            ]
          : []),
      ]
      if (snapshot.title) lines.unshift(`**標題**：${snapshot.title}`)
      const pause = deps.pause.current
      if (pause) {
        lines.unshift(
          MESSAGES.statusPaused(formatTime(pause.pausedAt, deps.config.scheduler.timezone)),
        )
      }
      await ctx.reply(lines.join('\n'), { ephemeral: true })
    },
  })

  const model = defineCommand({
    name: 'model',
    description: '切換模型（不帶參數時顯示目前的模型）',
    level: 'user',
    args: z.object({
      name: z
        .string()
        .min(1)
        .max(MAX_MODEL_LENGTH)
        .optional()
        .describe('模型名稱，例如 claude-opus-5-5、claude-sonnet-5-5'),
    }),
    async handler(ctx, args) {
      if (args.name === undefined) {
        const current = deps.sessions.get(ctx.ref).snapshot().model
        await ctx.reply(MESSAGES.modelShown(current), { ephemeral: true })
        return
      }
      const check = await deps.models.check(args.name)
      if (check.kind === 'unknown') {
        await ctx.reply(MESSAGES.modelUnknown(args.name, check.available), { ephemeral: true })
        return
      }
      const name = check.kind === 'known' ? check.id : args.name
      await deps.sessions.get(ctx.ref).setModel(name)
      await ctx.reply(
        check.kind === 'known'
          ? MESSAGES.modelChanged(name)
          : MESSAGES.modelChangedUnverified(name),
      )
    },
  })

  return [chat, newSession, stop, status, model]
}
