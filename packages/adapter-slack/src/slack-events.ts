import type { AttachmentRef } from '@repo/core'
import { z } from 'zod'
import { type AttachmentDeps, toAttachmentRef } from './attachments.js'
import { type SlackLocation, isDirectChannelId, threadOf } from './conversation.js'
import type { GateMessage } from './gate.js'

/**
 * Bolt types its payloads loosely (and differently per event subtype); everything that crosses
 * into the adapter is narrowed here with zod instead.
 */

const FileSchema = z.object({
  id: z.string(),
  name: z.string().nullish(),
  title: z.string().nullish(),
  mimetype: z.string().nullish(),
  size: z.number().nonnegative().default(0),
  url_private_download: z.string().nullish(),
})

const MessageEventSchema = z.object({
  type: z.enum(['message', 'app_mention']),
  subtype: z.string().optional(),
  user: z.string().optional(),
  bot_id: z.string().optional(),
  text: z.string().default(''),
  ts: z.string(),
  thread_ts: z.string().optional(),
  channel: z.string(),
  channel_type: z.string().optional(),
  parent_user_id: z.string().optional(),
  files: z.array(z.unknown()).default([]),
})

/** Subtypes that are still someone (a person, or another app) talking to the channel. */
const USER_SUBTYPES = new Set([undefined, 'file_share', 'bot_message'])

export interface EventContext {
  /** The workspace the bot is installed in; every ref uses it so session keys stay stable. */
  readonly teamId: string
  readonly attachments: AttachmentDeps
  /** This app's own `bot_id`, so its messages are dropped even when they carry no user. */
  readonly botId?: string
}

/**
 * Narrows a `message` / `app_mention` event to a plain message from a person or another app.
 * Returns null for this app's own messages, edits, deletions, joins and every other subtype.
 */
export function toGateMessage(event: unknown, context: EventContext): GateMessage | null {
  const parsed = MessageEventSchema.safeParse(event)
  if (!parsed.success) return null
  const data = parsed.data
  if (data.bot_id !== undefined && data.bot_id === context.botId) return null
  // Apps with a bot user post as that user; older integrations only have a bot id.
  const userId = data.user ?? data.bot_id
  if (userId === undefined) return null
  if (!USER_SUBTYPES.has(data.subtype)) return null
  return {
    source: data.type,
    ts: data.ts,
    userId,
    isBot: data.bot_id !== undefined,
    text: data.text,
    location: {
      teamId: context.teamId,
      channelId: data.channel,
      isDirect: data.channel_type === 'im' || isDirectChannelId(data.channel),
      threadTs: threadOf(data.ts, data.thread_ts),
    },
    parentUserId: data.parent_user_id ?? null,
    attachments: toAttachments(data.files, context.attachments),
    createdAt: new Date(Number.parseFloat(data.ts) * MS_PER_SECOND),
  }
}

const MS_PER_SECOND = 1000

function toAttachments(files: readonly unknown[], deps: AttachmentDeps): readonly AttachmentRef[] {
  const refs: AttachmentRef[] = []
  for (const file of files) {
    const parsed = FileSchema.safeParse(file)
    // Files without a download URL (external, tombstoned, Slack Connect "check_file_info").
    if (!parsed.success || !parsed.data.url_private_download) continue
    const { id, name, title, mimetype, size, url_private_download: url } = parsed.data
    refs.push(
      toAttachmentRef(
        { id, name: name ?? title ?? id, contentType: mimetype ?? null, size, url },
        deps,
      ),
    )
  }
  return refs
}

const BlockActionsSchema = z.object({
  user: z.object({
    id: z.string(),
    name: z.string().optional(),
    username: z.string().optional(),
  }),
  channel: z.object({ id: z.string() }).optional(),
  message: z.object({ ts: z.string(), thread_ts: z.string().optional() }).optional(),
  container: z
    .object({
      channel_id: z.string().optional(),
      message_ts: z.string().optional(),
      thread_ts: z.string().optional(),
    })
    .default({}),
  actions: z.array(z.object({ action_id: z.string() })).min(1),
})

/** One button click from a `block_actions` payload. */
export interface ButtonClick {
  readonly actionId: string
  readonly userId: string
  /** Slack's own name for the user; a fallback until the directory answers. */
  readonly userName: string
  readonly channelId: string
  /** The clicked message. */
  readonly messageTs: string
  readonly location: SlackLocation
}

export function toButtonClick(body: unknown, teamId: string): ButtonClick | null {
  const parsed = BlockActionsSchema.safeParse(body)
  if (!parsed.success) return null
  const { user, channel, message, container, actions } = parsed.data
  const channelId = channel?.id ?? container.channel_id
  const messageTs = message?.ts ?? container.message_ts
  const [action] = actions
  if (channelId === undefined || messageTs === undefined || !action) return null
  return {
    actionId: action.action_id,
    userId: user.id,
    userName: user.name ?? user.username ?? user.id,
    channelId,
    messageTs,
    location: {
      teamId,
      channelId,
      isDirect: isDirectChannelId(channelId),
      threadTs: threadOf(messageTs, message?.thread_ts ?? container.thread_ts),
    },
  }
}

const SlashCommandSchema = z.object({
  command: z.string().startsWith('/'),
  text: z.string().default(''),
  user_id: z.string(),
  user_name: z.string().optional(),
  channel_id: z.string(),
})

export interface SlashCommand {
  readonly name: string
  readonly text: string
  readonly userId: string
  readonly userName: string
  readonly location: SlackLocation
}

/** Slash commands carry no thread, so they always address the channel's session. */
export function toSlashCommand(payload: unknown, teamId: string): SlashCommand | null {
  const parsed = SlashCommandSchema.safeParse(payload)
  if (!parsed.success) return null
  const { command, text, user_id: userId, user_name: userName, channel_id: channelId } = parsed.data
  return {
    name: command.slice(1),
    text,
    userId,
    userName: userName ?? userId,
    location: { teamId, channelId, isDirect: isDirectChannelId(channelId), threadTs: null },
  }
}
