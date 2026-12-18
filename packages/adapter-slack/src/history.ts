import type { ChatMessage, HistoryQuery } from '@repo/core'
import { z } from 'zod'
import { toCoreUserId } from './conversation.js'
import type { SlackTarget } from './conversation.js'

const HistoryMessageSchema = z.object({
  ts: z.string(),
  subtype: z.string().optional(),
  user: z.string().optional(),
  bot_id: z.string().optional(),
  username: z.string().optional(),
  text: z.string().default(''),
  files: z.array(z.object({ name: z.string().nullish(), title: z.string().nullish() })).default([]),
})

const HistoryResponseSchema = z.object({
  messages: z.array(z.unknown()).default([]),
  response_metadata: z.object({ next_cursor: z.string().optional() }).optional(),
})

type HistoryMessage = z.infer<typeof HistoryMessageSchema>

/** Subtypes that are someone talking; joins, topic changes and the like are left out. */
const TALK_SUBTYPES = new Set([undefined, 'file_share', 'bot_message', 'thread_broadcast'])

/** Thread replies come oldest first, so reaching the newest ones means paging through. */
const THREAD_PAGE_SIZE = 200
const MAX_THREAD_PAGES = 5

const MS_PER_SECOND = 1000
const MENTION = /<@([A-Z0-9]+)(?:\|[^>]*)?>/g

/** The two Slack Web API calls history needs; `WebClient.conversations` fits this shape. */
export interface SlackHistoryApi {
  history(args: {
    channel: string
    limit: number
    latest?: string
    inclusive?: boolean
  }): Promise<unknown>
  replies(args: { channel: string; ts: string; limit: number; cursor?: string }): Promise<unknown>
}

export interface HistoryContext {
  readonly botUserId: string
  readonly botId?: string
  userName(slackUserId: string): Promise<string>
}

/** Earlier messages of a channel or thread, oldest first. */
export async function readSlackHistory(
  api: SlackHistoryApi,
  target: SlackTarget,
  query: HistoryQuery,
  context: HistoryContext,
): Promise<readonly ChatMessage[]> {
  const raw =
    target.threadTs === undefined
      ? await readChannel(api, target.channel, query)
      : await readThread(api, target.channel, target.threadTs, query)
  const messages = raw
    .filter((message) => TALK_SUBTYPES.has(message.subtype))
    .toSorted((a, b) => Number(a.ts) - Number(b.ts))
    .slice(-query.limit)
  return Promise.all(messages.map((message) => toChatMessage(message, context)))
}

async function readChannel(
  api: SlackHistoryApi,
  channel: string,
  query: HistoryQuery,
): Promise<readonly HistoryMessage[]> {
  const response = await api.history({
    channel,
    limit: query.limit,
    ...(query.beforeMessageId === undefined
      ? {}
      : { latest: query.beforeMessageId, inclusive: false }),
  })
  return parseMessages(response).messages
}

async function readThread(
  api: SlackHistoryApi,
  channel: string,
  threadTs: string,
  query: HistoryQuery,
): Promise<readonly HistoryMessage[]> {
  const before = query.beforeMessageId === undefined ? Infinity : Number(query.beforeMessageId)
  const collected: HistoryMessage[] = []
  let cursor: string | undefined
  for (let page = 0; page < MAX_THREAD_PAGES; page += 1) {
    const response = parseMessages(
      await api.replies({
        channel,
        ts: threadTs,
        limit: THREAD_PAGE_SIZE,
        ...(cursor === undefined ? {} : { cursor }),
      }),
    )
    collected.push(...response.messages.filter((message) => Number(message.ts) < before))
    cursor = response.nextCursor
    if (cursor === undefined || cursor === '') break
  }
  return collected
}

function parseMessages(response: unknown): {
  messages: readonly HistoryMessage[]
  nextCursor: string | undefined
} {
  const parsed = HistoryResponseSchema.safeParse(response)
  if (!parsed.success) return { messages: [], nextCursor: undefined }
  const messages = parsed.data.messages.flatMap((item) => {
    const message = HistoryMessageSchema.safeParse(item)
    return message.success ? [message.data] : []
  })
  return { messages, nextCursor: parsed.data.response_metadata?.next_cursor }
}

async function toChatMessage(
  message: HistoryMessage,
  context: HistoryContext,
): Promise<ChatMessage> {
  const isSelf =
    (message.user !== undefined && message.user === context.botUserId) ||
    (message.bot_id !== undefined && message.bot_id === context.botId)
  const isBot = message.bot_id !== undefined
  const authorId = message.user ?? message.bot_id ?? 'unknown'
  const name =
    message.user === undefined
      ? (message.username ?? authorId)
      : await context.userName(message.user)
  return {
    messageId: message.ts,
    author: { id: toCoreUserId(authorId), name },
    text: await withMentionNames(message.text, context),
    sentAt: new Date(Number(message.ts) * MS_PER_SECOND),
    attachmentNames: message.files.map((file) => file.name ?? file.title ?? 'file'),
    ...(isSelf ? { fromSelf: true } : isBot ? { fromBot: true } : {}),
  }
}

/** Writes `<@U123>` as `@name`, as people see it in Slack. */
async function withMentionNames(text: string, context: HistoryContext): Promise<string> {
  const ids = [...new Set([...text.matchAll(MENTION)].map((match) => match[1] ?? ''))]
  const names = new Map(
    await Promise.all(ids.map(async (id) => [id, await context.userName(id)] as const)),
  )
  return text.replaceAll(MENTION, (_whole, id: string) => `@${names.get(id) ?? id}`)
}
