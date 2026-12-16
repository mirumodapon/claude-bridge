import { FakeClock } from '@repo/core'
import { describe, expect, it } from 'vitest'
import { type FileApi, toAttachmentRef, toFileSources } from './attachments.js'

function files(overrides: Partial<FileApi> = {}): FileApi & { readonly downloads: string[] } {
  const downloads: string[] = []
  return {
    downloads,
    getFilePath: (fileId) => Promise.resolve(`documents/${fileId}.bin`),
    download: (filePath) => {
      downloads.push(filePath)
      return Promise.resolve(new Response('data'))
    },
    ...overrides,
  }
}

describe('toFileSources', () => {
  it('picks the largest photo size', () => {
    const sources = toFileSources({
      photo: [
        { file_id: 's', file_unique_id: 'us', width: 90, height: 90, file_size: 1000 },
        { file_id: 'l', file_unique_id: 'ul', width: 1280, height: 960, file_size: 90_000 },
        { file_id: 'm', file_unique_id: 'um', width: 320, height: 240, file_size: 9000 },
      ],
    })

    expect(sources).toEqual([
      {
        fileId: 'l',
        uniqueId: 'ul',
        name: 'photo-ul.jpg',
        contentType: 'image/jpeg',
        sizeBytes: 90_000,
      },
    ])
  })

  it('maps documents, audio, video and voice with names and types', () => {
    const sources = toFileSources({
      document: {
        file_id: 'd',
        file_unique_id: 'ud',
        file_name: 'report.pdf',
        mime_type: 'application/pdf',
        file_size: 10,
      },
      audio: { file_id: 'a', file_unique_id: 'ua', mime_type: 'audio/mpeg' },
      video: { file_id: 'v', file_unique_id: 'uv' },
      voice: { file_id: 'o', file_unique_id: 'uo', mime_type: 'audio/ogg', file_size: 5 },
    })

    expect(sources.map((s) => [s.name, s.contentType, s.sizeBytes])).toEqual([
      ['report.pdf', 'application/pdf', 10],
      ['audio-ua.mp3', 'audio/mpeg', 0],
      ['video-uv.mp4', null, 0],
      ['voice-uo.ogg', 'audio/ogg', 5],
    ])
  })

  it('returns nothing for a text message', () => {
    expect(toFileSources({})).toEqual([])
  })
})

describe('toAttachmentRef', () => {
  const source = {
    fileId: 'f1',
    uniqueId: 'u1',
    name: 'a.txt',
    contentType: 'text/plain',
    sizeBytes: 4,
  }

  it('downloads lazily through getFile', async () => {
    const api = files()
    const ref = toAttachmentRef(source, { clock: new FakeClock(), files: api })

    expect(ref).toMatchObject({ id: 'u1', name: 'a.txt', contentType: 'text/plain', sizeBytes: 4 })
    expect(api.downloads).toEqual([])

    const data = await ref.fetch()

    expect(data.toString()).toBe('data')
    expect(api.downloads).toEqual(['documents/f1.bin'])
  })

  it('omits the content type when Telegram gives none', () => {
    const ref = toAttachmentRef(
      { ...source, contentType: null },
      { clock: new FakeClock(), files: files() },
    )

    expect(ref).not.toHaveProperty('contentType')
  })

  it('refuses files above the Bot API download limit without calling Telegram', async () => {
    const api = files()
    const ref = toAttachmentRef(
      { ...source, sizeBytes: 21 * 1024 * 1024 },
      { clock: new FakeClock(), files: api },
    )

    await expect(ref.fetch()).rejects.toMatchObject({ code: 'PLATFORM_API' })
    expect(api.downloads).toEqual([])
  })

  it('reports failed downloads without leaking the URL', async () => {
    const secret = 'https://api.telegram.org/file/bot123:SECRET/documents/f1.bin'
    const ref = toAttachmentRef(source, {
      clock: new FakeClock(),
      files: files({ download: () => Promise.reject(new TypeError(`fetch failed ${secret}`)) }),
    })

    const error: unknown = await ref.fetch().catch((caught: unknown) => caught)

    expect(error).toMatchObject({ code: 'PLATFORM_API' })
    expect(JSON.stringify(error)).not.toContain('SECRET')
    expect(String(error)).not.toContain('SECRET')
  })

  it('reports HTTP errors and missing file paths', async () => {
    const notFound = toAttachmentRef(source, {
      clock: new FakeClock(),
      files: files({ download: () => Promise.resolve(new Response('', { status: 404 })) }),
    })
    const noPath = toAttachmentRef(source, {
      clock: new FakeClock(),
      files: files({ getFilePath: () => Promise.resolve(undefined) }),
    })

    await expect(notFound.fetch()).rejects.toThrow('returned 404')
    await expect(noPath.fetch()).rejects.toThrow('no file path')
  })
})
