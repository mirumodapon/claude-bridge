import { FakeClock } from '@repo/core'
import { describe, expect, it } from 'vitest'
import { type AttachmentSource, type FetchLike, toAttachmentRef } from './attachments.js'

const SOURCE: AttachmentSource = {
  id: 'a1',
  name: 'log.txt',
  contentType: 'text/plain',
  size: 5,
  url: 'https://cdn.example/log.txt',
}

describe('toAttachmentRef', () => {
  it('describes the attachment and downloads it on demand', async () => {
    const requested: string[] = []
    const fetch: FetchLike = (url) => {
      requested.push(url)
      return Promise.resolve(new Response('hello'))
    }

    const ref = toAttachmentRef(SOURCE, { clock: new FakeClock(), fetch })

    expect(ref).toMatchObject({
      id: 'a1',
      name: 'log.txt',
      contentType: 'text/plain',
      sizeBytes: 5,
    })
    expect(requested).toEqual([])
    expect((await ref.fetch()).toString()).toBe('hello')
    expect(requested).toEqual(['https://cdn.example/log.txt'])
  })

  it('omits an unknown content type', () => {
    const ref = toAttachmentRef(
      { ...SOURCE, contentType: null },
      { clock: new FakeClock(), fetch: () => Promise.resolve(new Response('')) },
    )

    expect('contentType' in ref).toBe(false)
  })

  it('rejects with PLATFORM_API on a non-2xx response', async () => {
    const ref = toAttachmentRef(SOURCE, {
      clock: new FakeClock(),
      fetch: () => Promise.resolve(new Response('gone', { status: 404 })),
    })

    await expect(ref.fetch()).rejects.toMatchObject({ code: 'PLATFORM_API' })
  })

  it('rejects with PLATFORM_API when the request fails', async () => {
    const ref = toAttachmentRef(SOURCE, {
      clock: new FakeClock(),
      fetch: () => Promise.reject(new TypeError('network')),
    })

    await expect(ref.fetch()).rejects.toMatchObject({ code: 'PLATFORM_API' })
  })
})
