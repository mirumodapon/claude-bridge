import { AppError, type AttachmentRef, type Clock, withTimeout } from '@repo/core'

export interface AttachmentSource {
  readonly id: string
  readonly name: string
  readonly contentType: string | null
  readonly size: number
  readonly url: string
}

export type FetchLike = (url: string, init: { readonly signal: AbortSignal }) => Promise<Response>

export interface AttachmentDeps {
  readonly clock: Clock
  readonly fetch: FetchLike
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

function download(source: AttachmentSource, deps: AttachmentDeps): Promise<Buffer> {
  return withTimeout(
    async (signal) => {
      let response: Response
      try {
        response = await deps.fetch(source.url, { signal })
      } catch (error) {
        throw new AppError('PLATFORM_API', 'attachment download failed', { cause: error })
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
