import { TestLogger } from '@repo/core'
import { describe, expect, it } from 'vitest'
import { createCommandReplier } from './command-reply.js'

function setup(isFailing = false) {
  const sent: { readonly text: string; readonly isEphemeral: boolean }[] = []
  const logger = new TestLogger()
  const reply = createCommandReplier({
    respond: (text, isEphemeral) => {
      if (isFailing) return Promise.reject(new Error('expired_url'))
      sent.push({ text, isEphemeral })
      return Promise.resolve()
    },
    logger,
    maxLength: 20,
  })
  return { sent, logger, reply }
}

describe('createCommandReplier', () => {
  it('sends public replies by default and ephemeral on request, as mrkdwn', async () => {
    const { sent, reply } = setup()

    await reply('**ok**')
    await reply('secret', { ephemeral: true })

    expect(sent).toEqual([
      { text: '*ok*', isEphemeral: false },
      { text: 'secret', isEphemeral: true },
    ])
  })

  it('chunks long replies in order', async () => {
    const { sent, reply } = setup()

    await reply('one two three four five six seven eight')

    expect(sent.length).toBeGreaterThan(1)
    expect(sent.map((s) => s.text).join(' ')).toBe('one two three four five six seven eight')
  })

  it('stops after five responses and logs the drop', async () => {
    const { sent, logger, reply } = setup()

    for (let i = 0; i < 7; i += 1) void reply(`r${i}`)
    await reply('last')

    expect(sent).toHaveLength(5)
    expect(logger.entries.filter((e) => e.msg.startsWith('response_url budget'))).toHaveLength(3)
  })

  it('never rejects when Slack fails', async () => {
    const { logger, reply } = setup(true)

    await expect(reply('x')).resolves.toBeUndefined()
    expect(logger.entries.some((e) => e.msg === 'slash command reply failed')).toBe(true)
  })
})
