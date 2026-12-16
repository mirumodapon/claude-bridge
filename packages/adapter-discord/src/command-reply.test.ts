import { FakeClock, TestLogger } from '@repo/core'
import { describe, expect, it } from 'vitest'
import { type InteractionReplyTarget, createCommandReplier } from './command-reply.js'

class RecordingTarget implements InteractionReplyTarget {
  readonly calls: string[] = []
  failing = new Set<string>()

  reply(text: string, isEphemeral: boolean): Promise<void> {
    return this.#record(`reply:${text}:${isEphemeral}`, 'reply')
  }

  followUp(text: string, isEphemeral: boolean): Promise<void> {
    return this.#record(`followUp:${text}:${isEphemeral}`, 'followUp')
  }

  deferReply(isEphemeral: boolean): Promise<void> {
    return this.#record(`defer:${isEphemeral}`, 'defer')
  }

  editReply(text: string): Promise<void> {
    return this.#record(`editReply:${text}`, 'editReply')
  }

  #record(call: string, kind: string): Promise<void> {
    this.calls.push(call)
    return this.failing.has(kind) ? Promise.reject(new Error(kind)) : Promise.resolve()
  }
}

function setup(isDeferEphemeral = false) {
  const clock = new FakeClock()
  const target = new RecordingTarget()
  const logger = new TestLogger()
  const reply = createCommandReplier({ target, clock, logger, isDeferEphemeral, maxLength: 1900 })
  return { clock, target, logger, reply }
}

describe('createCommandReplier', () => {
  it('replies first and follows up afterwards without deferring', async () => {
    const { clock, target, reply } = setup()

    await reply('one')
    await reply('two', { ephemeral: true })
    clock.advance(10_000)

    expect(target.calls).toEqual(['reply:one:false', 'followUp:two:true'])
    expect(clock.pendingTimers).toBe(0)
  })

  it('defers after 2.5 seconds and then edits the deferred reply', async () => {
    const { clock, target, reply } = setup(true)

    clock.advance(2499)
    expect(target.calls).toEqual([])
    clock.advance(1)
    await reply('late')
    await reply('later')

    expect(target.calls).toEqual(['defer:true', 'editReply:late', 'followUp:later:false'])
  })

  it('splits long replies into a reply and follow ups', async () => {
    const { target, reply } = setup()

    await reply(`${'a'.repeat(1500)}\n\n${'b'.repeat(1500)}`)

    expect(target.calls.map((call) => call.split(':')[0])).toEqual(['reply', 'followUp'])
  })

  it('logs and resolves when Discord rejects a reply', async () => {
    const { target, logger, reply } = setup()
    target.failing.add('reply')

    await expect(reply('x')).resolves.toBeUndefined()

    expect(logger.entries.some((entry) => entry.msg === 'interaction reply failed')).toBe(true)
  })
})
