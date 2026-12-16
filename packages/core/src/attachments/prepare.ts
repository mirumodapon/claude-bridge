import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'

import { type AttachmentNote, formatMessageText } from '../agent/prompt.js'
import type { AttachmentRef, IncomingMessage } from '../platform.js'
import type { Logger } from '../shared/logger.js'

export type UserContent = SDKUserMessage['message']['content']

type ImageMediaType = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp'

const IMAGE_TYPES: ReadonlySet<string> = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
])

const isImageType = (type: string | undefined): type is ImageMediaType =>
  type !== undefined && IMAGE_TYPES.has(type)

export interface AttachmentStore {
  /** Saves the file under the session's inbox and returns its absolute path. */
  save(sessionKey: string, name: string, data: Buffer): Promise<string>
}

export interface PrepareOptions {
  readonly sessionKey: string
  readonly store: AttachmentStore
  readonly maxBytes: number
  readonly logger: Logger
}

interface ImageBlock {
  readonly type: 'image'
  readonly source: {
    readonly type: 'base64'
    readonly media_type: ImageMediaType
    readonly data: string
  }
}

interface Prepared {
  readonly note: AttachmentNote
  readonly image?: ImageBlock
}

async function prepareOne(file: AttachmentRef, options: PrepareOptions): Promise<Prepared> {
  if (file.sizeBytes > options.maxBytes) return { note: { status: 'too_large' } }
  try {
    const data = await file.fetch()
    if (data.byteLength > options.maxBytes) return { note: { status: 'too_large' } }
    if (isImageType(file.contentType)) {
      return {
        note: { status: 'image' },
        image: {
          type: 'image',
          source: { type: 'base64', media_type: file.contentType, data: data.toString('base64') },
        },
      }
    }
    const path = await options.store.save(options.sessionKey, file.name, data)
    return { note: { status: 'saved', path } }
  } catch (error) {
    options.logger.warn({ err: error, attachment: file.name }, 'attachment download failed')
    return { note: { status: 'failed' } }
  }
}

/** Images become image blocks (spec F-9.1); other files are saved for Claude to read (F-9.2). */
export async function prepareContent(
  msg: IncomingMessage,
  options: PrepareOptions,
): Promise<UserContent> {
  if (msg.attachments.length === 0) return formatMessageText(msg)
  const prepared = await Promise.all(msg.attachments.map((file) => prepareOne(file, options)))
  const notes = new Map(msg.attachments.map((file, index) => [file.id, prepared[index]?.note]))
  const text = formatMessageText(msg, notes)
  const images = prepared.flatMap((p) => (p.image ? [p.image] : []))
  if (images.length === 0) return text
  return [{ type: 'text', text }, ...images]
}
