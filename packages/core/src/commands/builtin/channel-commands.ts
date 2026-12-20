import { BotMessageLimitSchema, REPLY_STYLES } from '@repo/config'
import { z } from 'zod'

import { MESSAGES } from '../../messages.js'
import { defineCommand } from '../define.js'
import type { CommandSpec } from '../spec.js'
import { accessStore, describeChannel } from './access-shared.js'
import type { BuiltinCommandDeps } from './deps.js'
import { CHANNEL_GROUP, ON_OFF, ON_OFF_DEFAULT } from './groups.js'

export function channelCommands(deps: BuiltinCommandDeps): readonly CommandSpec[] {
  const store = accessStore(deps)
  const base = { group: CHANNEL_GROUP, level: 'owner' } as const

  const show = defineCommand({
    ...base,
    name: 'show',
    description: '查看這個頻道的開放設定、使用者與 Admin',
    args: z.object({}),
    async handler(ctx) {
      await ctx.reply(describeChannel(store.scope(ctx), deps.config), { ephemeral: true })
    },
  })

  const on = defineCommand({
    ...base,
    name: 'on',
    description: '開放這個頻道，bot 開始回應',
    args: z.object({}),
    async handler(ctx) {
      const scope = { ...store.scope(ctx), enabled: true }
      store.saveScope(scope)
      await ctx.reply(`${MESSAGES.channelOn}\n${describeChannel(scope, deps.config)}`, {
        ephemeral: true,
      })
    },
  })

  const off = defineCommand({
    ...base,
    name: 'off',
    description: '關閉這個頻道，bot 不再回應',
    args: z.object({}),
    async handler(ctx) {
      const scope = { ...store.scope(ctx), enabled: false }
      store.saveScope(scope)
      await ctx.reply(MESSAGES.channelOff, { ephemeral: true })
    },
  })

  const mention = defineCommand({
    ...base,
    name: 'mention',
    description: '是否要 @bot 才回應（off：頻道裡每則訊息都回應）',
    args: z.object({ state: z.enum(ON_OFF).describe('on：要 @bot；off：不用 @bot') }),
    async handler(ctx, args) {
      const requireMention = args.state === 'on'
      store.saveScope({ ...store.scope(ctx), requireMention })
      await ctx.reply(requireMention ? MESSAGES.mentionOn : MESSAGES.mentionOff, {
        ephemeral: true,
      })
    },
  })

  const bots = defineCommand({
    ...base,
    name: 'bots',
    description: '是否回應其他 bot 與 app 的訊息（它們也要 @bot 或回覆 bot）',
    args: z.object({
      state: z.enum(ON_OFF).describe('on：回應；off：忽略（預設）'),
      limit: BotMessageLimitSchema.optional().describe(
        '連續回應幾則 bot 訊息後要等有人發言，1–9999，-1 不限制（不填照 config.yaml，預設 5）',
      ),
    }),
    async handler(ctx, args) {
      const allowBots = args.state === 'on'
      const current = store.scope(ctx)
      const botMessageLimit = args.limit ?? current.botMessageLimit
      store.saveScope({ ...current, allowBots, botMessageLimit })
      const limit = botMessageLimit ?? deps.config.defaults.botMessagesInARow
      await ctx.reply(allowBots ? MESSAGES.botsOn(limit) : MESSAGES.botsOff, { ephemeral: true })
    },
  })

  const memory = defineCommand({
    ...base,
    name: 'memory',
    description: '是否讓 Claude 讀寫 Claude Code 的記憶（~/.claude 裡這個目錄的 memory）',
    args: z.object({
      state: z.enum(ON_OFF_DEFAULT).describe('on：讀寫；off：不用；default：照 config.yaml'),
    }),
    async handler(ctx, args) {
      const setting = args.state === 'default' ? null : args.state === 'on'
      store.saveScope({ ...store.scope(ctx), memory: setting })
      // Memory is part of what a session starts with, so it applies from the next session.
      deps.sessions.get(ctx.ref).reset()
      const isOn = setting ?? deps.config.defaults.memory
      await ctx.reply(isOn ? MESSAGES.memoryOn : MESSAGES.memoryOff, { ephemeral: true })
    },
  })

  const footer = defineCommand({
    ...base,
    name: 'footer',
    description: '回答最後是否顯示「✅ 完成 · 5 秒 · $0.04」',
    args: z.object({
      state: z.enum(ON_OFF_DEFAULT).describe('on：顯示；off：不顯示；default：照 config.yaml'),
    }),
    async handler(ctx, args) {
      const setting = args.state === 'default' ? null : args.state === 'on'
      store.saveScope({ ...store.scope(ctx), showFooter: setting })
      const isOn = setting ?? deps.config.defaults.footer
      await ctx.reply(isOn ? MESSAGES.footerOn : MESSAGES.footerOff, { ephemeral: true })
    },
  })

  const reply = defineCommand({
    ...base,
    name: 'reply',
    description: '回答的顯示方式：邊寫邊顯示、完成時才放文字，或只顯示正在輸入',
    args: z.object({
      style: z
        .enum([...REPLY_STYLES, 'default'])
        .describe(
          'live：邊寫邊顯示；final：完成時才放文字；quiet：完成才送出；default：照 config.yaml',
        ),
    }),
    async handler(ctx, args) {
      const setting = args.style === 'default' ? null : args.style
      store.saveScope({ ...store.scope(ctx), replyStyle: setting })
      const style = setting ?? deps.config.defaults.replyStyle
      await ctx.reply(MESSAGES.replyStyleSet(style, setting === null), { ephemeral: true })
    },
  })

  const history = defineCommand({
    ...base,
    name: 'history',
    description: '是否讓 Claude 自己讀取這個聊天室之前的訊息（例如「總結上面的討論」）',
    args: z.object({
      state: z.enum(ON_OFF_DEFAULT).describe('on：可以讀；off：不能讀；default：照 config.yaml'),
    }),
    async handler(ctx, args) {
      const setting = args.state === 'default' ? null : args.state === 'on'
      store.saveScope({ ...store.scope(ctx), chatHistory: setting })
      // The tool list is fixed when Claude starts: restart an idle one so the change applies now.
      const session = deps.sessions.get(ctx.ref)
      const appliesNow = session.state === 'cold' || session.hibernate()
      const isOn = setting ?? deps.config.defaults.chatHistory
      const text = !isOn
        ? MESSAGES.historyOff(appliesNow)
        : deps.sessions.canReadHistory(ctx.ref)
          ? MESSAGES.historyOn(appliesNow)
          : MESSAGES.historyUnsupported
      await ctx.reply(text, { ephemeral: true })
    },
  })

  const skip = defineCommand({
    ...base,
    name: 'skip',
    description: '是否讓 Claude 自己判斷某些訊息不需要回覆（例如道謝、在跟別人說話）',
    args: z.object({
      state: z
        .enum(ON_OFF_DEFAULT)
        .describe('on：可以不回；off：每則都回；default：照 config.yaml'),
    }),
    async handler(ctx, args) {
      const setting = args.state === 'default' ? null : args.state === 'on'
      store.saveScope({ ...store.scope(ctx), skipReply: setting })
      // The tool list is fixed when Claude starts: restart an idle one so the change applies now.
      const session = deps.sessions.get(ctx.ref)
      const appliesNow = session.state === 'cold' || session.hibernate()
      const isOn = setting ?? deps.config.defaults.skipReply
      await ctx.reply(isOn ? MESSAGES.skipOn(appliesNow) : MESSAGES.skipOff(appliesNow), {
        ephemeral: true,
      })
    },
  })

  return [show, on, off, mention, bots, memory, footer, reply, history, skip]
}
