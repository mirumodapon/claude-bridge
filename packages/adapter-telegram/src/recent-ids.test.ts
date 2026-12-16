import { describe, expect, it } from 'vitest'
import { RecentIds } from './recent-ids.js'

describe('RecentIds', () => {
  it('forgets the oldest id once over capacity', () => {
    const ids = new RecentIds(2)

    ids.add('a')
    ids.add('b')
    ids.add('c')

    expect(ids.has('a')).toBe(false)
    expect(ids.has('b')).toBe(true)
    expect(ids.has('c')).toBe(true)
  })

  it('refreshes an id that is added again', () => {
    const ids = new RecentIds(2)

    ids.add('a')
    ids.add('b')
    ids.add('a')
    ids.add('c')

    expect(ids.has('a')).toBe(true)
    expect(ids.has('b')).toBe(false)
  })
})
