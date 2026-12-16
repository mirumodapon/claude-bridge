import { FakeClock } from '@repo/core'
import { describe, expect, it } from 'vitest'
import { type AttachmentSource, type FetchLike, toAttachmentRef } from './attachments.js'

const SOURCE: AttachmentSource = {
  id: 'F1',
  name: 'log.txt',
  contentType: 'text/plain',
  size: 5,
  url: 'https://files.slack.com/files-pri/T1-F1/download/log.txt',
}
const TOKEN = 'xoxb-test-token'

const deps = (fetch: FetchLike) => ({ clock: new FakeClock(), fetch, botToken: TOKEN })

describe('toAttachmentRef', () => {
  it('describes the file and downloads it on demand with the bot token', async () => {
    const requested: { url: string; auth: string | undefined }[] = []
    const fetch: FetchLike = (url, init) => {
      requested.push({ url, auth: init.headers['Authorization'] })
      return Promise.resolve(new Response('hello'))
    }

    const ref = toAttachmentRef(SOURCE, deps(fetch))

    expect(ref).toMatchObject({
      id: 'F1',
      name: 'log.txt',
      contentType: 'text/plain',
      sizeBytes: 5,
    })
    expect(requested).toEqual([])
    expect((await ref.fetch()).toString()).toBe('hello')
    expect(requested).toEqual([{ url: SOURCE.url, auth: `Bearer ${TOKEN}` }])
  })

  it('omits an unknown content type', () => {
    const ref = toAttachmentRef(
      { ...SOURCE, contentType: null },
      deps(() => Promise.resolve(new Response(''))),
    )

    expect('contentType' in ref).toBe(false)
  })

  it('rejects with PLATFORM_API on a non-2xx response without leaking the token', async () => {
    const ref = toAttachmentRef(
      SOURCE,
      deps(() => Promise.resolve(new Response('gone', { status: 404 }))),
    )

    const error: unknown = await ref.fetch().catch((caught: unknown) => caught)
    expect(error).toMatchObject({ code: 'PLATFORM_API' })
    expect(JSON.stringify(error, Object.getOwnPropertyNames(error))).not.toContain(TOKEN)
  })

  it('rejects when Slack serves its HTML login page instead of the file', async () => {
    const ref = toAttachmentRef(
      SOURCE,
      deps(() =>
        Promise.resolve(new Response('<html>', { headers: { 'content-type': 'text/html' } })),
      ),
    )

    await expect(ref.fetch()).rejects.toMatchObject({ code: 'PLATFORM_API' })
  })

  it('rejects with PLATFORM_API when the request fails', async () => {
    const ref = toAttachmentRef(
      SOURCE,
      deps(() => Promise.reject(new TypeError('network'))),
    )

    await expect(ref.fetch()).rejects.toMatchObject({ code: 'PLATFORM_API' })
  })
})
