import { describe, expect, it } from 'vitest'

import { FakeClock } from '../testing/fake-clock.js'
import { TestLogger } from '../testing/test-logger.js'
import type { AvailableModel } from './factory.js'
import { findModel, ModelCatalog } from './models.js'

const MODELS: readonly AvailableModel[] = [
  { id: 'default', resolvedId: 'claude-opus-5-5', displayName: 'Default (recommended)' },
  { id: 'opus', resolvedId: 'claude-opus-5-5', displayName: 'Opus 5.5' },
  { id: 'sonnet', resolvedId: 'claude-sonnet-5-5', displayName: 'Sonnet 5.5' },
  { id: 'claude-opus-4-8', resolvedId: 'claude-opus-4-8', displayName: 'Opus 4.8' },
]

const catalog = (
  list: (() => Promise<readonly AvailableModel[]>) | undefined,
  clock = new FakeClock(1_000),
  logger = new TestLogger(),
) => new ModelCatalog({ list, cwd: '/sandbox', clock, logger })

describe('findModel', () => {
  it('matches an alias or a full id', () => {
    expect(findModel(MODELS, 'opus')).toBe('opus')
    expect(findModel(MODELS, 'claude-opus-4-8')).toBe('claude-opus-4-8')
  })

  it('matches the full id an alias stands for', () => {
    expect(findModel(MODELS, 'claude-sonnet-5-5')).toBe('claude-sonnet-5-5')
  })

  it('ignores case and surrounding spaces', () => {
    expect(findModel(MODELS, ' Claude-Opus-5-5 ')).toBe('claude-opus-5-5')
    expect(findModel(MODELS, 'SONNET')).toBe('sonnet')
  })

  it('keeps a context-window suffix', () => {
    expect(findModel(MODELS, 'opus[1m]')).toBe('opus[1m]')
    expect(findModel(MODELS, 'claude-sonnet-5-5[1m]')).toBe('claude-sonnet-5-5[1m]')
  })

  it('returns null for a model that is not offered', () => {
    expect(findModel(MODELS, 'claude-opus-9')).toBeNull()
    expect(findModel(MODELS, 'opus-5')).toBeNull()
    expect(findModel(MODELS, '[1m]')).toBeNull()
  })
})

describe('ModelCatalog', () => {
  it('says whether a model is known', async () => {
    const models = catalog(() => Promise.resolve(MODELS))

    expect(await models.check('Sonnet')).toEqual({ kind: 'known', id: 'sonnet' })
    expect(await models.check('gpt-5')).toEqual({ kind: 'unknown', available: MODELS })
  })

  it('leaves names unchecked without a way to list models', async () => {
    expect(await catalog(undefined).check('anything')).toEqual({ kind: 'unverified' })
  })

  it('leaves names unchecked and logs when listing fails', async () => {
    const logger = new TestLogger()
    const models = catalog(
      () => Promise.reject(new Error('spawn failed')),
      new FakeClock(0),
      logger,
    )

    expect(await models.check('opus')).toEqual({ kind: 'unverified' })
    expect(logger.entries.some((e) => e.level === 'warn')).toBe(true)
  })

  it('treats an empty list as unknown availability', async () => {
    expect(await catalog(() => Promise.resolve([])).check('opus')).toEqual({ kind: 'unverified' })
  })

  it('keeps the list for ten minutes', async () => {
    const clock = new FakeClock(0)
    let calls = 0
    const models = catalog(() => {
      calls += 1
      return Promise.resolve(MODELS)
    }, clock)

    await models.check('opus')
    clock.advance(9 * 60_000)
    await models.check('sonnet')
    expect(calls).toBe(1)

    clock.advance(2 * 60_000)
    await models.check('opus')
    expect(calls).toBe(2)
  })

  it('asks again after a failed lookup', async () => {
    let calls = 0
    const models = catalog(() => {
      calls += 1
      return calls === 1 ? Promise.reject(new Error('busy')) : Promise.resolve(MODELS)
    })

    expect(await models.check('opus')).toEqual({ kind: 'unverified' })
    expect(await models.check('opus')).toEqual({ kind: 'known', id: 'opus' })
  })
})
