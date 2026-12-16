import { AppError, type AttachmentRef, type Clock, withTimeout } from '@repo/core'

interface FileFields {
  readonly file_id: string
  readonly file_unique_id: string
  readonly file_size?: number
  readonly file_name?: string
  readonly mime_type?: string
}

interface PhotoFields {
  readonly file_id: string
  readonly file_unique_id: string
  readonly file_size?: number
  readonly width: number
  readonly height: number
}

/** The media fields of a Telegram message; a grammy `Message` fits this shape. */
export interface MediaFields {
  readonly photo?: readonly PhotoFields[]
  readonly document?: FileFields
  readonly audio?: FileFields
  readonly video?: FileFields
  readonly voice?: FileFields
}

export interface FileSource {
  readonly fileId: string
  readonly uniqueId: string
  readonly name: string
  readonly contentType: string | null
  readonly sizeBytes: number
}

/** Telegram file downloads; the implementation keeps the bot token to itself. */
export interface FileApi {
  /** `getFile`; resolves to the file's path on Telegram's servers. */
  getFilePath(fileId: string, signal: AbortSignal): Promise<string | undefined>
  download(filePath: string, signal: AbortSignal): Promise<Response>
}

export interface AttachmentDeps {
  readonly clock: Clock
  readonly files: FileApi
}

export const ATTACHMENT_DOWNLOAD_TIMEOUT_MS = 60_000
/** Bots can only download files up to 20 MB through the Bot API. */
export const BOT_API_DOWNLOAD_LIMIT_BYTES: number = 20 * 1024 * 1024

export function toFileSources(media: MediaFields): readonly FileSource[] {
  const sources: FileSource[] = []
  const photo = largestPhoto(media.photo ?? [])
  if (photo) {
    sources.push({
      fileId: photo.file_id,
      uniqueId: photo.file_unique_id,
      name: `photo-${photo.file_unique_id}.jpg`,
      contentType: 'image/jpeg',
      sizeBytes: photo.file_size ?? 0,
    })
  }
  const files: readonly (readonly [FileFields | undefined, string, string])[] = [
    [media.document, 'file', 'application/octet-stream'],
    [media.audio, 'audio', 'audio/mpeg'],
    [media.video, 'video', 'video/mp4'],
    [media.voice, 'voice', 'audio/ogg'],
  ]
  for (const [file, kind, fallbackType] of files) {
    if (file) sources.push(toFileSource(file, kind, fallbackType))
  }
  return sources
}

function largestPhoto(sizes: readonly PhotoFields[]): PhotoFields | undefined {
  const area = (size: PhotoFields): number => size.file_size ?? size.width * size.height
  return sizes.reduce<PhotoFields | undefined>(
    (best, size) => (best === undefined || area(size) > area(best) ? size : best),
    undefined,
  )
}

function toFileSource(file: FileFields, kind: string, fallbackType: string): FileSource {
  const contentType = file.mime_type ?? null
  return {
    fileId: file.file_id,
    uniqueId: file.file_unique_id,
    name:
      file.file_name ??
      `${kind}-${file.file_unique_id}${extensionFor(contentType ?? fallbackType)}`,
    contentType,
    sizeBytes: file.file_size ?? 0,
  }
}

function extensionFor(contentType: string): string {
  const subtype = /^[a-z]+\/([a-z0-9]+)$/.exec(contentType)?.[1]
  if (subtype === undefined || subtype === 'octet') return ''
  return subtype === 'mpeg' ? '.mp3' : `.${subtype}`
}

export function toAttachmentRef(source: FileSource, deps: AttachmentDeps): AttachmentRef {
  const base = {
    id: source.uniqueId,
    name: source.name,
    sizeBytes: source.sizeBytes,
    fetch: () => download(source, deps),
  }
  return source.contentType === null ? base : { ...base, contentType: source.contentType }
}

/** Errors never carry the download URL: it contains the bot token. */
function download(source: FileSource, deps: AttachmentDeps): Promise<Buffer> {
  if (source.sizeBytes > BOT_API_DOWNLOAD_LIMIT_BYTES) {
    return Promise.reject(
      new AppError('PLATFORM_API', 'file is larger than the Bot API download limit'),
    )
  }
  return withTimeout(
    async (signal) => {
      let filePath: string | undefined
      try {
        filePath = await deps.files.getFilePath(source.fileId, signal)
      } catch (error) {
        throw new AppError('PLATFORM_API', 'getFile failed', { cause: error })
      }
      if (filePath === undefined) {
        throw new AppError('PLATFORM_API', 'getFile returned no file path')
      }
      let response: Response
      try {
        response = await deps.files.download(filePath, signal)
      } catch (error) {
        throw new AppError('PLATFORM_API', `attachment download failed: ${errorName(error)}`)
      }
      if (!response.ok) {
        throw new AppError('PLATFORM_API', `attachment download returned ${response.status}`)
      }
      return Buffer.from(await response.arrayBuffer())
    },
    ATTACHMENT_DOWNLOAD_TIMEOUT_MS,
    { clock: deps.clock },
  )
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown error'
}
