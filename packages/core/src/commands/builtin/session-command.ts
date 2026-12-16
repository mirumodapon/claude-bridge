import { basename } from 'node:path'

import type { ConversationRecord } from '@repo/db'
import { z } from 'zod'

import { hasLevel, isDirectMessage } from '../../access/policy.js'
import type { TranscriptInfo } from '../../agent/transcripts.js'
import { MESSAGES } from '../../messages.js'
import { type ConversationRef, scopeKey, sessionKey } from '../../platform.js'
import { assertNever } from '../../shared/assert.js'
import { autoTitle } from '../../session/session.js'
import { resolveWorkspacePath } from '../../workspace/paths.js'
import { defineCommand } from '../define.js'
import type { CommandContext, CommandSpec } from '../spec.js'
import type { BuiltinCommandDeps } from './deps.js'
import { SESSION_GROUP } from './groups.js'

const LIST_LIMIT = 15
/** How many conversations to scan when DMs must be filtered to the caller's own. */
const SCAN_LIMIT = 200
const SHORT_ID_LENGTH = 8
const MIN_ID_LENGTH = 4

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

export const shortId = (id: string): string => id.slice(0, SHORT_ID_LENGTH)

/** "3 小時前" style, falling back to the date after 30 days. */
export function formatAgo(thenMs: number, nowMs: number): string {
  const elapsed = Math.max(0, nowMs - thenMs)
  if (elapsed < MINUTE_MS) return '剛剛'
  if (elapsed < HOUR_MS) return `${Math.floor(elapsed / MINUTE_MS)} 分鐘前`
  if (elapsed < DAY_MS) return `${Math.floor(elapsed / HOUR_MS)} 小時前`
  if (elapsed < 30 * DAY_MS) return `${Math.floor(elapsed / DAY_MS)} 天前`
  return new Date(thenMs).toISOString().slice(0, 10)
}

/** POSIX single-quoting, so a copied command works whatever the path holds. */
const shellQuote = (text: string): string => `'${text.replaceAll("'", `'\\''`)}'`

const channelLabel = (ref: ConversationRef): string =>
  ref.platform === 'discord' ? `<#${ref.channelId}>` : `#${ref.channelId}`

/** Conversations of this server; in DMs only the caller's own; everything for an owner's `all`. */
function isVisible(
  conversation: ConversationRecord,
  ref: ConversationRef,
  isAll: boolean,
): boolean {
  if (isAll) return true
  if (conversation.platform !== ref.platform || conversation.spaceId !== ref.spaceId) return false
  return !isDirectMessage(ref) || conversation.originKey === sessionKey(ref)
}

export function sessionCommands(deps: BuiltinCommandDeps): readonly CommandSpec[] {
  const root = deps.config.commands.name
  const holderLabel = (conversation: ConversationRecord, here: string): string => {
    const holder = deps.db.sessions.findByAgentSessionId(conversation.id)
    if (!holder) return ''
    return holder.key === here ? ` · ▶ ${MESSAGES.thisChannel}` : ` · ▶ ${channelLabel(holder.ref)}`
  }

  const describe = (conversation: ConversationRecord, here: string): string => {
    const place = conversation.cwd ? `📁 ${basename(conversation.cwd)}` : MESSAGES.chatOnlyShort
    const ago = formatAgo(conversation.lastActivityAt, deps.clock.now())
    const title = conversation.title ?? MESSAGES.untitled
    return `\`${shortId(conversation.id)}\` ${title} · ${place} · ${ago}${holderLabel(conversation, here)}`
  }

  async function list(ctx: CommandContext, wantsAll: boolean): Promise<void> {
    if (wantsAll && !hasLevel(ctx.level, 'owner')) {
      await ctx.reply(MESSAGES.forbidden, { ephemeral: true })
      return
    }
    const filter = wantsAll ? {} : { platform: ctx.ref.platform, spaceId: ctx.ref.spaceId }
    const visible = deps.db.conversations
      .list(filter, SCAN_LIMIT)
      .filter((conversation) => isVisible(conversation, ctx.ref, wantsAll))
    if (visible.length === 0) {
      await ctx.reply(MESSAGES.noSessions, { ephemeral: true })
      return
    }
    const here = sessionKey(ctx.ref)
    const lines = [
      MESSAGES.sessionListHeader(visible.length, Math.min(visible.length, LIST_LIMIT)),
      ...visible.slice(0, LIST_LIMIT).map((conversation) => describe(conversation, here)),
      '',
      MESSAGES.sessionListHint(root),
    ]
    await ctx.reply(lines.join('\n'), { ephemeral: true })
  }

  /** A Claude Code session the bot has not seen, e.g. one started in the CLI, as a conversation. */
  const fromTranscript = (ctx: CommandContext, info: TranscriptInfo): ConversationRecord => ({
    id: info.id,
    platform: ctx.ref.platform,
    spaceId: ctx.ref.spaceId,
    // Not this channel's, so bringing it in takes an owner.
    originKey: '',
    title: info.firstPrompt === null ? null : autoTitle(info.firstPrompt),
    cwd: info.cwd === deps.config.chatSandboxDir ? null : info.cwd,
    model: deps.sessions.get(ctx.ref).snapshot().model,
    createdAt: info.createdAt,
    lastActivityAt: info.lastActivityAt,
  })

  /**
   * Finds the one conversation `id` names among those the caller may see, or replies why not.
   * Owners also reach Claude Code sessions the bot never ran, found in `~/.claude/projects`.
   */
  async function resolve(ctx: CommandContext, id: string): Promise<ConversationRecord | null> {
    const prefix = id.trim()
    if (prefix.length < MIN_ID_LENGTH) {
      await ctx.reply(MESSAGES.sessionIdTooShort(MIN_ID_LENGTH), { ephemeral: true })
      return null
    }
    const isOwner = hasLevel(ctx.level, 'owner')
    const known = deps.db.conversations
      .findByPrefix(prefix)
      .filter((conversation) => isVisible(conversation, ctx.ref, isOwner))
    const matches =
      known.length === 0 && isOwner
        ? (await deps.findTranscripts(prefix)).map((info) => fromTranscript(ctx, info))
        : known
    const [first, ...rest] = matches
    if (first === undefined) {
      await ctx.reply(MESSAGES.sessionNotFound(prefix), { ephemeral: true })
      return null
    }
    if (rest.length > 0) {
      await ctx.reply(MESSAGES.sessionAmbiguous(matches.map((c) => shortId(c.id))), {
        ephemeral: true,
      })
      return null
    }
    return first
  }

  function audit(ctx: CommandContext, action: string, conversation: ConversationRecord): void {
    deps.db.audit.insert({
      at: deps.clock.now(),
      actorId: ctx.user.id,
      action: `session:${action}`,
      detail: { conversationId: conversation.id, sessionKey: sessionKey(ctx.ref) },
    })
  }

  async function assign(ctx: CommandContext, id: string): Promise<void> {
    const conversation = await resolve(ctx, id)
    if (!conversation) return
    const here = sessionKey(ctx.ref)
    const channelCwd = deps.db.scopes.get(scopeKey(ctx.ref))?.cwd ?? null
    const isSameDirectory = conversation.cwd === channelCwd
    // Bringing in another channel's conversation, or another directory, is an owner decision.
    const required = conversation.originKey === here && isSameDirectory ? 'admin' : 'owner'
    if (!hasLevel(ctx.level, required)) {
      await ctx.reply(MESSAGES.sessionForbidden, { ephemeral: true })
      return
    }
    if (conversation.cwd === null && channelCwd !== null) {
      await ctx.reply(MESSAGES.sessionChatOnly(root), { ephemeral: true })
      return
    }
    if (conversation.cwd !== null && !isSameDirectory) {
      const checked = await resolveWorkspacePath(
        conversation.cwd,
        deps.config.workspaceRoots,
        deps.realpath,
      )
      if (!checked.ok) {
        await ctx.reply(MESSAGES.sessionCwdUnavailable(conversation.cwd), { ephemeral: true })
        return
      }
    }
    const result = deps.sessions.assign(
      ctx.ref,
      conversation,
      isSameDirectory ? null : conversation.cwd,
    )
    switch (result.kind) {
      case 'already_here':
        await ctx.reply(MESSAGES.sessionAlreadyHere, { ephemeral: true })
        return
      case 'busy':
        await ctx.reply(MESSAGES.sessionBusy(sessionKey(result.ref) === here, root), {
          ephemeral: true,
        })
        return
      case 'assigned':
        audit(ctx, 'assign', conversation)
        await ctx.reply(
          MESSAGES.sessionAssigned(
            shortId(conversation.id),
            conversation.title,
            isSameDirectory ? null : conversation.cwd,
            root,
          ),
        )
        if (result.movedFrom) {
          await deps.notify(result.movedFrom, MESSAGES.sessionMovedAway(channelLabel(ctx.ref)))
        }
        return
      default:
        assertNever(result)
    }
  }

  async function remove(ctx: CommandContext, id: string): Promise<void> {
    const conversation = await resolve(ctx, id)
    if (!conversation) return
    const here = sessionKey(ctx.ref)
    if (!hasLevel(ctx.level, conversation.originKey === here ? 'admin' : 'owner')) {
      await ctx.reply(MESSAGES.sessionForbidden, { ephemeral: true })
      return
    }
    const result = deps.sessions.release(conversation.id)
    switch (result.kind) {
      case 'busy':
        await ctx.reply(MESSAGES.sessionBusy(sessionKey(result.ref) === here, root), {
          ephemeral: true,
        })
        return
      case 'released':
        audit(ctx, 'delete', conversation)
        await ctx.reply(MESSAGES.sessionDeleted(shortId(conversation.id)), { ephemeral: true })
        if (result.from && sessionKey(result.from) !== here) {
          await deps.notify(result.from, MESSAGES.sessionDeletedNotice)
        }
        return
      default:
        assertNever(result)
    }
  }

  async function show(ctx: CommandContext, id: string): Promise<void> {
    const conversation = await resolve(ctx, id)
    if (!conversation) return
    const dir = conversation.cwd ?? deps.config.chatSandboxDir
    await ctx.reply(
      MESSAGES.sessionShown({
        id: conversation.id,
        title: conversation.title,
        dir,
        isChatOnly: conversation.cwd === null,
        command: `cd ${shellQuote(dir)} && claude --resume ${conversation.id}`,
      }),
      { ephemeral: true },
    )
  }

  const base = { group: SESSION_GROUP, level: 'user' } as const
  const ID_ARG = z.object({
    id: z
      .string()
      .min(1)
      .max(64)
      .describe('session ID（session list 顯示的 8 碼，前 4 碼以上即可）'),
  })

  const listCommand = defineCommand({
    ...base,
    name: 'list',
    description: '列出這個伺服器最近的對話',
    args: z.object({
      all: z.boolean().optional().describe('列出所有伺服器與私訊的對話（Owner）'),
    }),
    async handler(ctx, args) {
      await list(ctx, args.all ?? false)
    },
  })

  const assignCommand = defineCommand({
    ...base,
    name: 'assign',
    description: '把一段舊對話接回到這個頻道（Admin；其他頻道或電腦上 claude 開的需要 Owner）',
    args: ID_ARG,
    async handler(ctx, args) {
      await assign(ctx, args.id)
    },
  })

  const deleteCommand = defineCommand({
    ...base,
    name: 'delete',
    description: '從清單刪除一段對話（Admin；其他頻道的對話需要 Owner）',
    args: ID_ARG,
    async handler(ctx, args) {
      await remove(ctx, args.id)
    },
  })

  const showCommand = defineCommand({
    ...base,
    name: 'show',
    description: '顯示完整的 session ID，以及在電腦上用 claude 接續的指令',
    args: ID_ARG,
    async handler(ctx, args) {
      await show(ctx, args.id)
    },
  })

  return [listCommand, showCommand, assignCommand, deleteCommand]
}
