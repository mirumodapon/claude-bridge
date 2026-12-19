import { describe, expect, it } from 'vitest'

import {
  changedPaths,
  createLiveConfig,
  keepRestartOnly,
  RESTART_ONLY_PATHS,
} from './live-config.js'
import { testConfig } from './testing/test-config.js'

const BASE = testConfig()
const withChanges = testConfig(`
defaults:
  footer: false
  linkPreviews: false
limits:
  maxTurns: 7
  maxConcurrentTurns: 9
commands:
  name: tea
`)

describe('createLiveConfig', () => {
  it('serves the latest values through the same object', () => {
    const live = createLiveConfig(BASE)
    const { config } = live
    const defaults = (): boolean => config.defaults.footer

    live.reload(withChanges)

    expect(defaults()).toBe(false)
    expect(config.limits.maxTurns).toBe(7)
    expect({ ...config.defaults }.footer).toBe(false)
  })

  it('keeps restart-only settings and reports them as pending', () => {
    const live = createLiveConfig(BASE)

    const outcome = live.reload(withChanges)

    expect(outcome.applied).toEqual(['defaults.footer', 'limits.maxTurns'])
    expect(outcome.pending).toEqual([
      'defaults.linkPreviews',
      'limits.maxConcurrentTurns',
      'commands.name',
    ])
    expect(live.config.commands.name).toBe('coffee')
    expect(live.config.defaults.linkPreviews).toBe(true)
    expect(live.config.limits.maxConcurrentTurns).toBe(BASE.limits.maxConcurrentTurns)
  })

  it('applies owner changes right away', () => {
    const live = createLiveConfig(BASE)

    const outcome = live.reload({ ...BASE, owners: ['discord:owner', 'discord:new'] })

    expect(outcome).toEqual({ applied: ['owners'], pending: [] })
    expect(live.config.owners).toContain('discord:new')
  })

  it('reports nothing when the file did not change', () => {
    expect(createLiveConfig(BASE).reload(testConfig())).toEqual({ applied: [], pending: [] })
  })
})

describe('keepRestartOnly', () => {
  it('takes every restart-only path from the running config', () => {
    const changedEverywhere = testConfig(`
defaults:
  linkPreviews: false
limits:
  maxConcurrentTurns: 9
  doneMentionThresholdMs: 1
commands:
  name: tea
scheduler:
  enabled: true
`)
    const merged = keepRestartOnly(changedEverywhere, BASE)

    const leftover = changedPaths(BASE, merged).filter((path) =>
      RESTART_ONLY_PATHS.some((root) => path === root || path.startsWith(`${root}.`)),
    )
    expect(leftover).toEqual([])
  })
})
