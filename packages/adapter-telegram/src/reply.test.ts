import { TestLogger } from '@repo/core'
import { describe, expect, it } from 'vitest'
import { type ReplyTarget, createReplier } from './reply.js'

interface RecordingTarget extends ReplyTarget {
  readonly sent: string[]
}

function target(isPrivateChat: boolean, canWritePrivately = true): RecordingTarget {
  const sent: string[] = []
  return {
    sent,
    isPrivateChat,
    inChat: (text) => {
      sent.push(`chat:${text}`)
      return Promise.resolve()
    },
    privately: (text) => {
      if (!canWritePrivately) return Promise.reject(new Error('Forbidden: bot was blocked'))
      sent.push(`dm:${text}`)
      return Promise.resolve()
    },
  }
}

describe('createReplier', () => {
  it('replies in the chat by default', async () => {
    const group = target(false)

    await createReplier({ target: group, logger: new TestLogger(), maxLength: 100 })('hi')

    expect(group.sent).toEqual(['chat:hi'])
  })

  it('sends ephemeral replies in a group privately', async () => {
    const group = target(false)

    await createReplier({ target: group, logger: new TestLogger(), maxLength: 100 })('secret', {
      ephemeral: true,
    })

    expect(group.sent).toEqual(['dm:secret'])
  })

  it('keeps ephemeral replies in a private chat where they are', async () => {
    const dm = target(true)

    await createReplier({ target: dm, logger: new TestLogger(), maxLength: 100 })('x', {
      ephemeral: true,
    })

    expect(dm.sent).toEqual(['chat:x'])
  })

  it('falls back to the group when the user cannot be reached privately', async () => {
    const group = target(false, false)
    const logger = new TestLogger()
    const reply = createReplier({ target: group, logger, maxLength: 100 })

    await reply('one', { ephemeral: true })
    await reply('two', { ephemeral: true })

    expect(group.sent).toEqual(['chat:one', 'chat:two'])
    expect(logger.entries.filter((entry) => entry.level === 'info')).toHaveLength(1)
  })

  it('chunks long replies and keeps their order', async () => {
    const group = target(false)
    const reply = createReplier({ target: group, logger: new TestLogger(), maxLength: 10 })

    void reply('aaaa bbbb cccc')
    await reply('last')

    expect(group.sent).toEqual(['chat:aaaa', 'chat:bbbb cccc', 'chat:last'])
  })

  it('resolves and logs when sending fails', async () => {
    const logger = new TestLogger()
    const broken: ReplyTarget = {
      isPrivateChat: true,
      inChat: () => Promise.reject(new Error('down')),
      privately: () => Promise.reject(new Error('down')),
    }

    await expect(
      createReplier({ target: broken, logger, maxLength: 100 })('x'),
    ).resolves.toBeUndefined()
    expect(logger.entries.some((entry) => entry.msg === 'reply failed')).toBe(true)
  })
})
