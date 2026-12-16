import { describe, expect, it } from 'vitest'

import type { AttachmentRef, IncomingMessage } from '../platform.js'
import { TestLogger } from '../testing/test-logger.js'
import { type AttachmentStore, prepareContent } from './prepare.js'

const file = (
  overrides: Partial<AttachmentRef> & Pick<AttachmentRef, 'id' | 'name'>,
): AttachmentRef => ({
  sizeBytes: 3,
  fetch: () => Promise.resolve(Buffer.from('abc')),
  ...overrides,
})

const message = (attachments: readonly AttachmentRef[]): IncomingMessage => ({
  ref: { platform: 'discord', spaceId: 'g1', channelId: 'c1' },
  messageId: 'm1',
  author: { id: 'discord:u1', name: 'miru' },
  text: 'see attached',
  attachments,
  addressedToBot: true,
  receivedAt: new Date(0),
})

const saved: string[] = []
const store: AttachmentStore = {
  save: (sessionKey, name) => {
    const path = `/data/inbox/${sessionKey}/${name}`
    saved.push(path)
    return Promise.resolve(path)
  },
}

const prepare = (msg: IncomingMessage) =>
  prepareContent(msg, {
    sessionKey: 'discord_g1_c1',
    store,
    maxBytes: 10,
    logger: new TestLogger(),
  })

describe('prepareContent', () => {
  it('keeps plain text when there are no attachments', async () => {
    expect(await prepare(message([]))).toContain('see attached')
  })

  it('attaches images as base64 blocks', async () => {
    const content = await prepare(
      message([file({ id: 'a', name: 'shot.png', contentType: 'image/png' })]),
    )

    expect(content).toEqual([
      { type: 'text', text: expect.stringContaining('status="image"') },
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'YWJj' } },
    ])
  })

  it('saves other files and tells Claude where they are', async () => {
    const content = await prepare(
      message([file({ id: 'b', name: 'log.txt', contentType: 'text/plain' })]),
    )

    expect(content).toEqual(expect.stringContaining('path="/data/inbox/discord_g1_c1/log.txt"'))
    expect(saved).toContain('/data/inbox/discord_g1_c1/log.txt')
  })

  it('skips files over the limit and reports failed downloads', async () => {
    const content = await prepare(
      message([
        file({ id: 'c', name: 'huge.zip', sizeBytes: 11 }),
        file({ id: 'd', name: 'gone.txt', fetch: () => Promise.reject(new Error('404')) }),
      ]),
    )

    expect(content).toEqual(
      expect.stringContaining('name="huge.zip" size_kb="1" status="too_large"'),
    )
    expect(content).toEqual(expect.stringContaining('name="gone.txt" size_kb="1" status="failed"'))
  })
})
