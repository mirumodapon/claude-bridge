import type { AskChoiceStyle, Clock, ConversationRef, OutgoingFile } from '@repo/core'
import { type Api, InputFile } from 'grammy'
import type { InlineKeyboardButton, InlineKeyboardMarkup, LinkPreviewOptions } from 'grammy/types'
import {
  type TextFormat,
  isNotModifiedError,
  withFloodRetry,
  withFormatFallback,
} from './api-policy.js'
import type { AskMessageHandle, AskSink } from './ask.js'
import { type ChatTarget, toChatTarget } from './conversation.js'
import { truncate } from './live-view.js'
import { markdownToTelegramHtml } from './markdown-html.js'
import type { MessageButton, MessageSink } from './renderer.js'

export interface TelegramIo {
  readonly api: Api
  readonly clock: Clock
  /** Let links in the bot's messages unfurl into previews (`defaults.linkPreviews`). */
  readonly linkPreviews: boolean
}

export interface TextOptions {
  readonly replyToMessageId?: number
  readonly isSilent?: boolean
  readonly buttons?: readonly MessageButton[]
}

export interface ChatChannel {
  readonly messages: MessageSink
  readonly asks: AskSink
}

const BUTTONS_PER_ROW = 3
const CAPTION_MAX_LENGTH = 1000
const NO_LINK_PREVIEW: LinkPreviewOptions = { is_disabled: true }

/** Send and edit options for `defaults.linkPreviews`: nothing, or previews turned off. */
export function previewOptions(linkPreviews: boolean): {
  readonly link_preview_options?: LinkPreviewOptions
} {
  return linkPreviews ? {} : { link_preview_options: NO_LINK_PREVIEW }
}

const BUTTON_STYLES: Readonly<
  Record<AskChoiceStyle, InlineKeyboardButton.CallbackButton['style']>
> = {
  primary: 'primary',
  danger: 'danger',
  neutral: undefined,
}

export function toKeyboard(buttons: readonly MessageButton[]): InlineKeyboardMarkup {
  const rows: InlineKeyboardButton[][] = []
  for (let start = 0; start < buttons.length; start += BUTTONS_PER_ROW) {
    rows.push(
      buttons.slice(start, start + BUTTONS_PER_ROW).map((button) => {
        const style = BUTTON_STYLES[button.style]
        return style === undefined
          ? { text: button.label, callback_data: button.data }
          : { text: button.label, callback_data: button.data, style }
      }),
    )
  }
  return { inline_keyboard: rows }
}

function formatted(
  text: string,
  format: TextFormat,
): { readonly text: string; readonly parse_mode?: 'HTML' } {
  return format === 'html' ? { text: markdownToTelegramHtml(text), parse_mode: 'HTML' } : { text }
}

function topicOptions(target: ChatTarget): { readonly message_thread_id?: number } {
  return target.topicId === undefined ? {} : { message_thread_id: target.topicId }
}

/** Sends Markdown as Telegram HTML, falling back to plain text; resolves to the message id. */
export async function sendText(
  io: TelegramIo,
  target: ChatTarget,
  text: string,
  options: TextOptions = {},
): Promise<number> {
  const sent = await withFloodRetry(
    () =>
      withFormatFallback((format) => {
        const body = formatted(text, format)
        return io.api.sendMessage(target.chatId, body.text, {
          ...topicOptions(target),
          ...(body.parse_mode ? { parse_mode: body.parse_mode } : {}),
          ...previewOptions(io.linkPreviews),
          ...(options.isSilent ? { disable_notification: true } : {}),
          ...(options.replyToMessageId === undefined
            ? {}
            : {
                reply_parameters: {
                  message_id: options.replyToMessageId,
                  allow_sending_without_reply: true,
                },
              }),
          ...(options.buttons && options.buttons.length > 0
            ? { reply_markup: toKeyboard(options.buttons) }
            : {}),
        })
      }),
    io.clock,
  )
  return sent.message_id
}

/** Edits a message's text and replaces its inline keyboard; an unchanged message is no error. */
export async function editText(
  io: TelegramIo,
  chatId: number,
  messageId: number,
  text: string,
  buttons: readonly MessageButton[],
): Promise<void> {
  try {
    await withFloodRetry(
      () =>
        withFormatFallback((format) => {
          const body = formatted(text, format)
          return io.api.editMessageText(chatId, messageId, body.text, {
            ...(body.parse_mode ? { parse_mode: body.parse_mode } : {}),
            ...previewOptions(io.linkPreviews),
            reply_markup: toKeyboard(buttons),
          })
        }),
      io.clock,
    )
  } catch (error) {
    if (!isNotModifiedError(error)) throw error
  }
}

export async function sendDocument(
  io: TelegramIo,
  target: ChatTarget,
  file: OutgoingFile,
  caption: string | undefined,
): Promise<void> {
  const document = new InputFile(file.path, file.name)
  await withFloodRetry(
    () =>
      withFormatFallback((format) => {
        const body =
          caption === undefined ? null : formatted(truncate(caption, CAPTION_MAX_LENGTH), format)
        return io.api.sendDocument(target.chatId, document, {
          ...topicOptions(target),
          ...(body ? { caption: body.text } : {}),
          ...(body?.parse_mode ? { parse_mode: body.parse_mode } : {}),
        })
      }),
    io.clock,
  )
}

export async function sendTyping(io: TelegramIo, target: ChatTarget): Promise<void> {
  await io.api.sendChatAction(target.chatId, 'typing', topicOptions(target))
}

/** Message and ask sinks for one conversation; the target is resolved on every call. */
export function createChatChannel(io: TelegramIo, ref: ConversationRef): ChatChannel {
  const target = (): ChatTarget => toChatTarget(ref)
  const messages: MessageSink = {
    async send(message) {
      const replyTo =
        message.replyToMessageId === undefined ? NaN : Number(message.replyToMessageId)
      const id = await sendText(io, target(), message.content, {
        isSilent: message.isSilent,
        ...(Number.isSafeInteger(replyTo) ? { replyToMessageId: replyTo } : {}),
        ...(message.buttons ? { buttons: message.buttons } : {}),
      })
      return String(id)
    },
    async edit(messageId, content, buttons) {
      await editText(io, target().chatId, Number(messageId), content, buttons)
    },
    async delete(messageId) {
      const chatId = target().chatId
      await withFloodRetry(() => io.api.deleteMessage(chatId, Number(messageId)), io.clock)
    },
    async sendTyping() {
      await sendTyping(io, target())
    },
  }
  const asks: AskSink = {
    async send(content, buttons): Promise<AskMessageHandle> {
      const chat = target()
      const id = await sendText(io, chat, content, { buttons })
      return {
        finish: (text) => editText(io, chat.chatId, id, text, []),
      }
    },
  }
  return { messages, asks }
}
