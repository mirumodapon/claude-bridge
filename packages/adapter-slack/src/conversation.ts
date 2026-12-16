import type { ConversationRef } from '@repo/core'

export const DM_SPACE_ID = 'dm'
const USER_ID_PREFIX = 'slack:'

/** Where a Slack message lives, as far as the bridge cares. */
export interface SlackLocation {
  readonly teamId: string
  readonly channelId: string
  readonly isDirect: boolean
  /** The parent message ts when the message is a thread reply. */
  readonly threadTs: string | null
}

/** Where to post a message: Slack's `channel` and optional `thread_ts`. */
export interface SlackTarget {
  readonly channel: string
  readonly threadTs?: string
}

export function toConversationRef(location: SlackLocation): ConversationRef {
  const spaceId = location.isDirect ? DM_SPACE_ID : location.teamId
  const base: ConversationRef = { platform: 'slack', spaceId, channelId: location.channelId }
  return location.threadTs === null ? base : { ...base, threadId: location.threadTs }
}

export function toSlackTarget(ref: ConversationRef): SlackTarget {
  return ref.threadId === undefined
    ? { channel: ref.channelId }
    : { channel: ref.channelId, threadTs: ref.threadId }
}

/**
 * IM channel ids start with `D`. Events also carry `channel_type`, but interactivity and slash
 * command payloads do not, so every entry point uses the id to agree on the session key.
 */
export function isDirectChannelId(channelId: string): boolean {
  return channelId.startsWith('D')
}

/** The thread a message belongs to, or null for a top-level message (or a thread parent). */
export function threadOf(ts: string, threadTs: string | undefined): string | null {
  return threadTs === undefined || threadTs === ts ? null : threadTs
}

export function toCoreUserId(slackUserId: string): string {
  return `${USER_ID_PREFIX}${slackUserId}`
}

export function toSlackUserId(coreUserId: string): string | null {
  return coreUserId.startsWith(USER_ID_PREFIX) ? coreUserId.slice(USER_ID_PREFIX.length) : null
}
