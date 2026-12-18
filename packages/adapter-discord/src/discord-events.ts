import type { Channel, Message, User } from 'discord.js'
import { MessageType } from 'discord.js'
import { type AttachmentDeps, toAttachmentRef } from './attachments.js'
import type { ChannelLocation } from './conversation.js'
import type { GateMessage, ReferencedMessage } from './gate.js'

export function toChannelLocation(
  guildId: string | null,
  channelId: string,
  channel: Channel | null,
): ChannelLocation {
  const threadParentId = channel?.isThread() ? channel.parentId : null
  return { guildId, channelId, threadParentId }
}

export function toGateMessage(message: Message, deps: AttachmentDeps): GateMessage {
  return {
    id: message.id,
    authorId: message.author.id,
    authorName: message.member?.displayName ?? userDisplayName(message.author),
    isAuthorBot: message.author.bot,
    isThreadStarter: message.type === MessageType.ThreadStarterMessage,
    content: message.content,
    location: toChannelLocation(message.guildId, message.channelId, message.channel),
    referencedMessageId: message.reference?.messageId ?? null,
    attachments: [...message.attachments.values()].map((attachment) =>
      toAttachmentRef(
        {
          id: attachment.id,
          name: attachment.name,
          contentType: attachment.contentType,
          size: attachment.size,
          url: attachment.url,
        },
        deps,
      ),
    ),
    createdAt: message.createdAt,
  }
}

/** A message shown to Claude as context; mentions are written as @names. */
export function toReferencedMessage(message: Message): ReferencedMessage {
  return {
    id: message.id,
    authorId: message.author.id,
    authorName: message.member?.displayName ?? userDisplayName(message.author),
    isAuthorBot: message.author.bot,
    content: message.cleanContent,
    createdAt: message.createdAt,
    attachmentNames: [...message.attachments.values()].map((attachment) => attachment.name),
  }
}

export function userDisplayName(user: User): string {
  return user.globalName ?? user.username
}
