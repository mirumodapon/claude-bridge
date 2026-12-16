import { describe, expect, it } from 'vitest'

import { openTestConnection } from './test-connection.js'
import { createTurnRepository } from './turns.js'
import type { TurnRecord } from './types.js'

function turn(overrides: Partial<TurnRecord> = {}): TurnRecord {
  return {
    sessionKey: 'discord:g1:c1:t1',
    userId: 'discord:1',
    startedAt: 1_000,
    durationMs: 5_000,
    outcome: 'done',
    costUsd: 0.5,
    model: 'claude-sonnet-5-5',
    ...overrides,
  }
}

describe('TurnRepository', () => {
  it('reports zero cost when no turns exist', () => {
    const turns = createTurnRepository(openTestConnection().db)

    expect(turns.totalCostSince(0)).toBe(0)
  })

  it('stores every field of a turn', () => {
    const { sqlite, db } = openTestConnection()
    const turns = createTurnRepository(db)

    turns.insert(turn({ outcome: 'timeout', costUsd: null }))

    expect(sqlite.prepare('SELECT * FROM turns').all()).toEqual([
      {
        id: 1,
        session_key: 'discord:g1:c1:t1',
        user_id: 'discord:1',
        started_at: 1_000,
        duration_ms: 5_000,
        outcome: 'timeout',
        cost_usd: null,
        model: 'claude-sonnet-5-5',
      },
    ])
  })

  it('sums the cost of turns started at or after the given time', () => {
    const turns = createTurnRepository(openTestConnection().db)
    turns.insert(turn({ startedAt: 999, costUsd: 10 }))
    turns.insert(turn({ startedAt: 1_000, costUsd: 0.25 }))
    turns.insert(turn({ startedAt: 2_000, costUsd: 0.5 }))
    turns.insert(turn({ startedAt: 3_000, costUsd: null }))

    expect(turns.totalCostSince(1_000)).toBe(0.75)
  })

  it('summarises cost and turn count since a time', () => {
    const turns = createTurnRepository(openTestConnection().db)
    turns.insert(turn({ startedAt: 1_000, costUsd: 0.5 }))
    turns.insert(turn({ startedAt: 2_000, costUsd: null }))
    turns.insert(turn({ startedAt: 3_000, costUsd: 0.25 }))

    expect(turns.summarySince(2_000)).toEqual({ costUsd: 0.25, turns: 2 })
  })
})
