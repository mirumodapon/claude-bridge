import { z } from 'zod'

import { workingDirectoryOf } from '../../agent/options.js'
import { MESSAGES, STATE_LABELS } from '../../messages.js'
import { scopeKey } from '../../platform.js'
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
    description: '把內容送進這個頻道的 session（不需要 @bot）',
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
      await ctx.reply(
        result.position > 0 ? MESSAGES.chatQueued(result.position) : MESSAGES.chatSubmitted,
        { ephemeral: true },
      )
    },
  })

  const newSession = defineCommand({
    name: 'new',
    description: '清除上下文，在這個頻道開始新的 session',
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
    description: '中斷目前的回合',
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
    description: '顯示這個頻道 session 的狀態',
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
      ]
      if (snapshot.title) lines.unshift(`**標題**：${snapshot.title}`)
      await ctx.reply(lines.join('\n'), { ephemeral: true })
    },
  })

  const model = defineCommand({
    name: 'model',
    description: '切換這個頻道 session 使用的模型',
    level: 'user',
    args: z.object({
      name: z.string().min(1).max(MAX_MODEL_LENGTH).describe('模型名稱，例如 claude-sonnet-5-5'),
    }),
    async handler(ctx, args) {
      await deps.sessions.get(ctx.ref).setModel(args.name)
      await ctx.reply(MESSAGES.modelChanged(args.name))
    },
  })

  const sessions = defineCommand({
    name: 'sessions',
    description: '列出這個伺服器中各頻道的 session',
    level: 'user',
    args: z.object({}),
    async handler(ctx) {
      const lines = deps.sessions
        .loaded()
        .map((s) => s.snapshot())
        .filter((s) => s.ref.platform === ctx.ref.platform && s.ref.spaceId === ctx.ref.spaceId)
        .map(
          (s) =>
            `- ${s.title || s.ref.channelId}：${STATE_LABELS[s.state]}，排隊 ${s.queueLength}，${formatUsd(s.totalCostUsd)}`,
        )
      await ctx.reply(lines.length > 0 ? lines.join('\n') : MESSAGES.noSessions, {
        ephemeral: true,
      })
    },
  })

  return [chat, newSession, stop, status, model, sessions]
}
