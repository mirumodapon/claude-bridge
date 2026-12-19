import { AppError, type OutgoingFile } from '@repo/core'
import type { webApi } from '@slack/bolt'
import type { AskMessageHandle, AskSink } from './ask.js'
import { type MessageButton, toMessagePayload } from './blocks.js'
import type { SlackTarget } from './conversation.js'
import type { RecentIds } from './recent-ids.js'
import type { MessageSink } from './renderer.js'

/** Thin Web API wrappers; all text arriving here is final mrkdwn. */
export interface SlackChannel {
  readonly messages: MessageSink
  readonly asks: AskSink
}

/** `chat.postMessage` options for `defaults.linkPreviews`. */
export function unfurlOptions(linkPreviews: boolean): {
  readonly unfurl_links: boolean
  readonly unfurl_media: boolean
} {
  return { unfurl_links: linkPreviews, unfurl_media: linkPreviews }
}

export function createSlackChannel(
  web: webApi.WebClient,
  target: SlackTarget,
  botMessages: RecentIds,
  linkPreviews: boolean,
): SlackChannel {
  const thread = target.threadTs === undefined ? {} : { thread_ts: target.threadTs }

  const post = async (content: string, buttons?: readonly MessageButton[]): Promise<string> => {
    const message = {
      channel: target.channel,
      ...thread,
      ...toMessagePayload(content, buttons),
      ...unfurlOptions(linkPreviews),
    }
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- Slack Web API, not window.postMessage
    const response = await web.chat.postMessage(message)
    if (response.ts === undefined) {
      throw new AppError('PLATFORM_API', 'chat.postMessage returned no ts', {
        cause: target.channel,
      })
    }
    botMessages.add(response.ts)
    return response.ts
  }

  const update = async (
    ts: string,
    content: string,
    buttons?: readonly MessageButton[],
  ): Promise<void> => {
    await web.chat.update({ channel: target.channel, ts, ...toMessagePayload(content, buttons) })
  }

  const messages: MessageSink = {
    send: (message) => post(message.content, message.buttons),
    edit: update,
    async delete(ts) {
      await web.chat.delete({ channel: target.channel, ts })
    },
  }

  const asks: AskSink = {
    async send(content, buttons): Promise<AskMessageHandle> {
      const ts = await post(content, buttons)
      return { finish: (text) => update(ts, text) }
    },
  }

  return { messages, asks }
}

export async function updateMessage(
  web: webApi.WebClient,
  channel: string,
  ts: string,
  content: string,
): Promise<void> {
  await web.chat.update({ channel, ts, ...toMessagePayload(content) })
}

export async function postEphemeral(
  web: webApi.WebClient,
  target: SlackTarget,
  user: string,
  text: string,
): Promise<void> {
  await web.chat.postEphemeral({
    channel: target.channel,
    user,
    text,
    ...(target.threadTs === undefined ? {} : { thread_ts: target.threadTs }),
  })
}

export async function uploadFile(
  web: webApi.WebClient,
  target: SlackTarget,
  file: OutgoingFile,
  comment: string | null,
): Promise<void> {
  const base = {
    file: file.path,
    filename: file.name,
    ...(comment === null ? {} : { initial_comment: comment }),
  }
  await (target.threadTs === undefined
    ? web.files.uploadV2({ ...base, channel_id: target.channel })
    : web.files.uploadV2({ ...base, channel_id: target.channel, thread_ts: target.threadTs }))
}
