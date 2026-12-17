import type { DmPolicy } from '@repo/config'
import type { ScopeRecord } from '@repo/db'

import type { PermissionLevel } from '../commands/spec.js'
import type { ConversationRef, IncomingMessage } from '../platform.js'

export const DM_SPACE_ID = 'dm'

/** Bot messages a channel takes in a row before a person must speak again: stops bot ping-pong. */

export interface AccessContext {
  readonly owners: readonly string[]
  readonly dm: { readonly policy: DmPolicy; readonly allowFrom: readonly string[] }
  readonly scope: ScopeRecord | undefined
}

export type DenyReason =
  | 'channel_disabled'
  | 'not_addressed'
  | 'user_not_allowed'
  | 'dm_disabled'
  | 'bots_not_allowed'

export type AccessDecision =
  | { readonly allowed: true; readonly level: PermissionLevel }
  | { readonly allowed: false; readonly reason: DenyReason }

const LEVEL_RANK: Readonly<Record<PermissionLevel, number>> = { user: 0, admin: 1, owner: 2 }

export const isDirectMessage = (ref: ConversationRef): boolean => ref.spaceId === DM_SPACE_ID

export function hasLevel(actual: PermissionLevel, required: PermissionLevel): boolean {
  return LEVEL_RANK[actual] >= LEVEL_RANK[required]
}

export function resolveLevel(
  userId: string,
  ref: ConversationRef,
  ctx: AccessContext,
): PermissionLevel | null {
  if (ctx.owners.includes(userId)) return 'owner'
  if (isDirectMessage(ref)) {
    if (ctx.dm.policy === 'disabled') return null
    return ctx.dm.allowFrom.includes(userId) ? 'user' : null
  }
  const { scope } = ctx
  if (!scope?.enabled) return null
  if (scope.admins.includes(userId)) return 'admin'
  if (scope.allowFrom.length === 0 || scope.allowFrom.includes(userId)) return 'user'
  return null
}

/**
 * Bots get in only where the channel allows them, only by mention or reply even in channels that
 * need neither (two bots answering every message would talk forever), only if the channel's user
 * list (when it has one) names them, and only as users: owner or admin lists never lift a bot.
 */
function checkBotMessage(msg: IncomingMessage, ctx: AccessContext): AccessDecision {
  const { scope } = ctx
  if (isDirectMessage(msg.ref) || !scope?.enabled) {
    return { allowed: false, reason: 'bots_not_allowed' }
  }
  if (!scope.allowBots) return { allowed: false, reason: 'bots_not_allowed' }
  if (!msg.addressedToBot) return { allowed: false, reason: 'not_addressed' }
  if (scope.allowFrom.length > 0 && !scope.allowFrom.includes(msg.author.id)) {
    return { allowed: false, reason: 'user_not_allowed' }
  }
  return { allowed: true, level: 'user' }
}

export function checkMessage(msg: IncomingMessage, ctx: AccessContext): AccessDecision {
  if (msg.fromBot === true) return checkBotMessage(msg, ctx)
  if (isDirectMessage(msg.ref)) {
    const level = resolveLevel(msg.author.id, msg.ref, ctx)
    if (level) return { allowed: true, level }
    return {
      allowed: false,
      reason: ctx.dm.policy === 'disabled' ? 'dm_disabled' : 'user_not_allowed',
    }
  }
  const { scope } = ctx
  if (!scope?.enabled) return { allowed: false, reason: 'channel_disabled' }
  if (scope.requireMention && !msg.addressedToBot)
    return { allowed: false, reason: 'not_addressed' }
  const level = resolveLevel(msg.author.id, msg.ref, ctx)
  return level ? { allowed: true, level } : { allowed: false, reason: 'user_not_allowed' }
}
