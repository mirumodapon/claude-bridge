import { AppError, type AskChoiceStyle } from '@repo/core'
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  type Client,
  type MessageCreateOptions,
  type MessageEditOptions,
  MessageFlags,
  type SendableChannels,
} from 'discord.js'
import type { AskMessageHandle, AskSink } from './ask.js'
import type { RecentIds } from './recent-ids.js'
import type { MessageButton, MessageSink, OutgoingMessage } from './renderer.js'

export interface DiscordChannel {
  readonly messages: MessageSink
  readonly asks: AskSink
}

const BUTTONS_PER_ROW = 5
/** Message flags for `defaults.linkPreviews`: none, or the one that keeps links from unfurling. */
export function previewFlags(linkPreviews: boolean): readonly MessageFlags.SuppressEmbeds[] {
  return linkPreviews ? [] : [MessageFlags.SuppressEmbeds]
}

const BUTTON_STYLES: Readonly<Record<AskChoiceStyle, ButtonStyle>> = {
  primary: ButtonStyle.Primary,
  danger: ButtonStyle.Danger,
  neutral: ButtonStyle.Secondary,
}

export function createDiscordChannel(
  client: Client,
  channelId: string,
  recentIds: RecentIds,
  linkPreviews: boolean,
): DiscordChannel {
  const flags = previewFlags(linkPreviews)
  let cached: Promise<SendableChannels> | null = null
  const resolve = (): Promise<SendableChannels> => {
    cached ??= fetchSendable(client, channelId).catch((error: unknown) => {
      cached = null
      throw error
    })
    return cached
  }

  const messages: MessageSink = {
    async send(message) {
      const channel = await resolve()
      const sent = await channel.send(toCreateOptions(message, linkPreviews))
      recentIds.add(sent.id)
      return sent.id
    },
    async edit(messageId, content, buttons) {
      const channel = await resolve()
      const options: MessageEditOptions = {
        content,
        ...(flags.length > 0 ? { flags } : {}),
        ...(buttons === undefined ? {} : { components: toButtonRows(buttons) }),
      }
      await channel.messages.edit(messageId, options)
    },
    async delete(messageId) {
      const channel = await resolve()
      await channel.messages.delete(messageId)
    },
    async sendTyping() {
      const channel = await resolve()
      await channel.sendTyping()
    },
  }

  const asks: AskSink = {
    async send(content, buttons): Promise<AskMessageHandle> {
      const channel = await resolve()
      const sent = await channel.send({
        content,
        components: toButtonRows(buttons),
        allowedMentions: { parse: [] },
        flags,
      })
      recentIds.add(sent.id)
      return {
        async finish(text) {
          await sent.edit({
            content: text,
            components: [],
            ...(flags.length > 0 ? { flags } : {}),
          })
        },
      }
    },
  }

  return { messages, asks }
}

async function fetchSendable(client: Client, channelId: string): Promise<SendableChannels> {
  const channel = await client.channels.fetch(channelId)
  if (!channel?.isSendable()) {
    throw new AppError('PLATFORM_API', 'channel is missing or not sendable', { cause: channelId })
  }
  return channel
}

export function toCreateOptions(
  message: OutgoingMessage,
  linkPreviews: boolean,
): MessageCreateOptions {
  const options: MessageCreateOptions = {
    content: message.content,
    allowedMentions: { parse: [], users: [...message.mentionUserIds], repliedUser: false },
    flags: previewFlags(linkPreviews),
    ...(message.files
      ? { files: message.files.map((file) => ({ attachment: file.path, name: file.name })) }
      : {}),
    ...(message.buttons ? { components: toButtonRows(message.buttons) } : {}),
  }
  if (message.replyToMessageId === undefined) return options
  return {
    ...options,
    reply: { messageReference: message.replyToMessageId, failIfNotExists: false },
  }
}

function toButtonRows(buttons: readonly MessageButton[]): ActionRowBuilder<ButtonBuilder>[] {
  const rows: ActionRowBuilder<ButtonBuilder>[] = []
  for (let start = 0; start < buttons.length; start += BUTTONS_PER_ROW) {
    const row = new ActionRowBuilder<ButtonBuilder>()
    for (const button of buttons.slice(start, start + BUTTONS_PER_ROW)) {
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(button.customId)
          .setLabel(button.label)
          .setStyle(BUTTON_STYLES[button.style]),
      )
    }
    rows.push(row)
  }
  return rows
}
