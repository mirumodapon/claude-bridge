import { AppError, type AttachmentRef, type Clock, withTimeout } from '@repo/core'

export interface AttachmentSource {
  readonly id: string
  readonly name: string
  readonly contentType: string | null
  readonly size: number
  /** `url_private_download`; only reachable with the bot token. */
  readonly url: string
}

export type FetchLike = (
  url: string,
  init: { readonly signal: AbortSignal; readonly headers: Readonly<Record<string, string>> },
) => Promise<Response>

export interface AttachmentDeps {
  readonly clock: Clock
  readonly fetch: FetchLike
  readonly botToken: string
}

export const ATTACHMENT_DOWNLOAD_TIMEOUT_MS = 60_000

export function toAttachmentRef(source: AttachmentSource, deps: AttachmentDeps): AttachmentRef {
  const base = {
    id: source.id,
    name: source.name,
    sizeBytes: source.size,
    fetch: () => download(source, deps),
  }
  return source.contentType === null ? base : { ...base, contentType: source.contentType }
}

/** Errors carry the file id only: never the URL's auth header or the token. */
function download(source: AttachmentSource, deps: AttachmentDeps): Promise<Buffer> {
  return withTimeout(
    async (signal) => {
      let response: Response
      try {
        response = await deps.fetch(source.url, {
          signal,
          headers: { Authorization: `Bearer ${deps.botToken}` },
        })
      } catch (error) {
        throw new AppError('PLATFORM_API', `attachment ${source.id} download failed`, {
          cause: error,
        })
      }
      if (!response.ok) {
        throw new AppError(
          'PLATFORM_API',
          `attachment ${source.id} download returned ${response.status}`,
        )
      }
      // Without files:read Slack answers 200 with its HTML login page instead of the file.
      if (response.headers.get('content-type')?.startsWith('text/html') === true) {
        throw new AppError(
          'PLATFORM_API',
          `attachment ${source.id} download returned HTML; is the files:read scope granted?`,
        )
      }
      return Buffer.from(await response.arrayBuffer())
    },
    ATTACHMENT_DOWNLOAD_TIMEOUT_MS,
    { clock: deps.clock },
  )
}
