import { BOT_MESSAGES_UNLIMITED, type Config } from '@repo/config'
import type { AccessRecord, ScopeRecord } from '@repo/db'

import type { Platform } from '../../platform.js'
import { scopeKey } from '../../platform.js'
import { REPLY_STYLE_LABELS } from '../../messages.js'
import type { CommandContext } from '../spec.js'
import type { BuiltinCommandDeps } from './deps.js'
import { defaultScope } from './scope.js'

const MENTION = /^<@!?(\d+)>$/
const QUALIFIED = /^(discord|slack|telegram):\S+$/
const RAW_ID = /^\S+$/

/** `<@123>`, `123` or `discord:123` → `discord:123`; null when it is not a user. */
export function parseUserId(input: string, platform: Platform): string | null {
  const trimmed = input.trim()
  const mention = MENTION.exec(trimmed)
  if (mention?.[1]) return `${platform}:${mention[1]}`
  if (QUALIFIED.test(trimmed)) return trimmed
  if (RAW_ID.test(trimmed)) return `${platform}:${trimmed}`
  return null
}

export const withEntry = (list: readonly string[], entry: string): readonly string[] =>
  list.includes(entry) ? list : [...list, entry]

export const withoutEntry = (list: readonly string[], entry: string): readonly string[] =>
  list.filter((item) => item !== entry)

const listOr = (list: readonly string[], empty: string): string =>
  list.length > 0 ? list.join(', ') : empty

const DM_POLICY_LABELS: Readonly<Record<AccessRecord['dmPolicy'], string>> = {
  pairing: '驗證碼配對',
  allowlist: '只限名單',
  disabled: '關閉（只有 Owner）',
}

const followsDefault = (
  value: boolean | null,
  fallback: boolean,
  on: string,
  off: string,
): string => `${(value ?? fallback) ? on : off}${value === null ? '（預設）' : ''}`

const describeBotLimit = (limit: number): string =>
  limit === BOT_MESSAGES_UNLIMITED ? '不限連續則數' : `連續 ${limit} 則後等人發言`

export const describeChannel = (scope: ScopeRecord, config: Config): string =>
  [
    `**頻道**：${scope.enabled ? '✅ 已開放' : '⛔ 未開放'}，${scope.requireMention ? '要 @bot 才回應' : '不用 @bot 也回應'}`,
    `**其他 bot**：${scope.allowBots ? `@bot 或回覆 bot 時回應（${describeBotLimit(scope.botMessageLimit ?? config.defaults.botMessagesInARow)}）` : '不回應'}`,
    `**記憶**：${followsDefault(scope.memory, config.defaults.memory, '讀寫 Claude Code 的記憶', '不使用')}`,
    `**完成列**：${followsDefault(scope.showFooter, config.defaults.footer, '顯示', '不顯示')}`,
    `**回答方式**：${REPLY_STYLE_LABELS[scope.replyStyle ?? config.defaults.replyStyle]}${scope.replyStyle === null ? '（預設）' : ''}`,
    `**聊天記錄**：${followsDefault(scope.chatHistory, config.defaults.chatHistory, 'Claude 可以讀取', '不讀取')}`,
    `**不回覆**：${followsDefault(scope.skipReply, config.defaults.skipReply, 'Claude 可以選擇不回', '每則都回')}`,
    `**可使用的人**：${listOr(scope.allowFrom, '頻道裡任何人')}`,
    `**Admin**：${listOr(scope.admins, '無')}`,
  ].join('\n')

export const describeDm = (access: AccessRecord): string =>
  [
    `**私訊政策**：${DM_POLICY_LABELS[access.dmPolicy]}`,
    `**私訊名單**：${listOr(access.dmAllowFrom, '無')}`,
  ].join('\n')

export interface AccessStore {
  scope(ctx: CommandContext): ScopeRecord
  saveScope(scope: ScopeRecord): void
  access(): AccessRecord
  saveAccess(access: AccessRecord): void
}

/** Reads and writes this channel's scope and the DM access record. */
export function accessStore(deps: BuiltinCommandDeps): AccessStore {
  return {
    scope(ctx: CommandContext): ScopeRecord {
      const key = scopeKey(ctx.ref)
      return deps.db.scopes.get(key) ?? defaultScope(key, deps.config.defaults)
    },
    saveScope(scope: ScopeRecord): void {
      deps.db.scopes.upsert(scope)
    },
    access(): AccessRecord {
      return (
        deps.db.access.get() ?? {
          dmPolicy: deps.config.access.dm.policy,
          dmAllowFrom: deps.config.access.dm.allowFrom,
        }
      )
    },
    saveAccess(access: AccessRecord): void {
      deps.db.access.save(access)
    },
  }
}
