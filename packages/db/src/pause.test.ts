import { describe, expect, it } from 'vitest'

import { createPauseRepository } from './pause.js'
import { openTestConnection } from './test-connection.js'

describe('PauseRepository', () => {
  it('records a pause, keeps the first one and clears it', () => {
    const pause = createPauseRepository(openTestConnection().db)

    expect(pause.get()).toBeUndefined()
    pause.set({ pausedBy: 'discord:owner', pausedAt: 1 })
    pause.set({ pausedBy: 'discord:other', pausedAt: 2 })

    expect(pause.get()).toEqual({ pausedBy: 'discord:owner', pausedAt: 1 })
    expect(pause.clear()).toBe(true)
    expect(pause.clear()).toBe(false)
    expect(pause.get()).toBeUndefined()
  })
})
