import type { ConversationRef } from '@repo/core'

export const DM_SPACE_ID = 'dm'
const USER_ID_PREFIX = 'discord:'

export interface ChannelLocation {
  readonly guildId: string | null
  readonly channelId: string
  readonly threadParentId: string | null
}

export function toConversationRef(location: ChannelLocation): ConversationRef {
  if (location.guildId === null) {
    return { platform: 'discord', spaceId: DM_SPACE_ID, channelId: location.channelId }
  }
  if (location.threadParentId !== null) {
    return {
      platform: 'discord',
      spaceId: location.guildId,
      channelId: location.threadParentId,
      threadId: location.channelId,
    }
  }
  return { platform: 'discord', spaceId: location.guildId, channelId: location.channelId }
}

export function targetChannelId(ref: ConversationRef): string {
  return ref.threadId ?? ref.channelId
}

export function toCoreUserId(discordUserId: string): string {
  return `${USER_ID_PREFIX}${discordUserId}`
}

export function toDiscordUserId(coreUserId: string): string {
  return coreUserId.startsWith(USER_ID_PREFIX)
    ? coreUserId.slice(USER_ID_PREFIX.length)
    : coreUserId
}
