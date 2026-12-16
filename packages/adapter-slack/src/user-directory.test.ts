import { FakeClock, TestLogger } from '@repo/core'
import { describe, expect, it } from 'vitest'
import { USER_NAME_TTL_MS, UserDirectory, type UserNameLookup } from './user-directory.js'

function setup(lookup: UserNameLookup) {
  const clock = new FakeClock()
  const calls: string[] = []
  const directory = new UserDirectory({
    clock,
    logger: new TestLogger(),
    lookup: (id) => {
      calls.push(id)
      return lookup(id)
    },
  })
  return { clock, calls, directory }
}

describe('UserDirectory', () => {
  it('caches names and shares concurrent lookups', async () => {
    const { calls, directory } = setup((id) => Promise.resolve(`name-${id}`))

    const [a, b] = await Promise.all([directory.name('U1'), directory.name('U1')])

    expect([a, b]).toEqual(['name-U1', 'name-U1'])
    expect(await directory.name('U1')).toBe('name-U1')
    expect(calls).toEqual(['U1'])
  })

  it('looks the name up again after the TTL', async () => {
    const { clock, calls, directory } = setup(() => Promise.resolve('ann'))
    await directory.name('U1')

    clock.advance(USER_NAME_TTL_MS)
    await directory.name('U1')

    expect(calls).toEqual(['U1', 'U1'])
  })

  it('falls back to the id without caching failures', async () => {
    let isFailing = true
    const { calls, directory } = setup(() =>
      isFailing ? Promise.reject(new Error('ratelimited')) : Promise.resolve('ann'),
    )

    expect(await directory.name('U1')).toBe('U1')
    isFailing = false
    expect(await directory.name('U1')).toBe('ann')
    expect(calls).toHaveLength(2)
  })

  it('uses the id when Slack has no name', async () => {
    const { directory } = setup(() => Promise.resolve(null))

    expect(await directory.name('U9')).toBe('U9')
  })
})
