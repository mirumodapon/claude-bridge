import { describe, expect, it } from 'vitest'

import { createSessionRepository } from './sessions.js'
import { openTestConnection } from './test-connection.js'
import type { SessionRecord } from './types.js'

function session(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    key: 'discord:g1:c1:t1',
    platform: 'discord',
    scopeKey: 'discord:g1:c1',
    ref: { platform: 'discord', spaceId: 'g1', channelId: 'c1', threadId: 't1' },
    agentSessionId: null,
    model: 'claude-sonnet-5-5',
    cwd: null,
    permissionMode: 'default',
    allowRules: [],
    state: 'idle',
    title: null,
    createdAt: 1_000,
    lastActivityAt: 2_000,
    totalCostUsd: 0,
    ...overrides,
  }
}

function setup(): ReturnType<typeof openTestConnection> & {
  readonly sessions: ReturnType<typeof createSessionRepository>
} {
  const connection = openTestConnection()
  return { ...connection, sessions: createSessionRepository(connection.db) }
}

describe('SessionRepository', () => {
  it('returns undefined for an unknown key', () => {
    const { sessions } = setup()

    expect(sessions.get('missing')).toBeUndefined()
  })

  it('stores and reads back every field', () => {
    const { sessions } = setup()
    const record = session({
      agentSessionId: 'agent-1',
      cwd: '/home/bot/projects/app',
      permissionMode: 'acceptEdits',
      allowRules: ['Bash(git status)', 'Edit'],
      state: 'running',
      title: 'Fix the build',
      totalCostUsd: 1.25,
    })

    sessions.upsert(record)

    expect(sessions.get(record.key)).toEqual(record)
  })

  it('keeps a ref without a thread id free of that key', () => {
    const { sessions } = setup()
    const record = session({ ref: { platform: 'slack', spaceId: 'T1', channelId: 'C1' } })

    sessions.upsert(record)

    expect(sessions.get(record.key)?.ref).toStrictEqual({
      platform: 'slack',
      spaceId: 'T1',
      channelId: 'C1',
    })
  })

  it('updates an existing session on upsert', () => {
    const { sessions } = setup()
    sessions.upsert(session())

    sessions.upsert(session({ state: 'cold', lastActivityAt: 9_000, totalCostUsd: 3 }))

    expect(sessions.get('discord:g1:c1:t1')).toMatchObject({
      state: 'cold',
      lastActivityAt: 9_000,
      totalCostUsd: 3,
    })
    expect(sessions.listByScope('discord:g1:c1')).toHaveLength(1)
  })

  it('lists only the sessions of the given scope, oldest first', () => {
    const { sessions } = setup()
    sessions.upsert(session({ key: 'b', createdAt: 2 }))
    sessions.upsert(session({ key: 'a', createdAt: 3 }))
    sessions.upsert(session({ key: 'other', scopeKey: 'discord:g1:c2' }))

    const keys = sessions.listByScope('discord:g1:c1').map((record) => record.key)

    expect(keys).toEqual(['b', 'a'])
  })

  it('resets every non-cold session to cold and returns their previous state', () => {
    const { sessions } = setup()
    sessions.upsert(session({ key: 'cold', state: 'cold' }))
    sessions.upsert(session({ key: 'idle', state: 'idle' }))
    sessions.upsert(session({ key: 'running', state: 'running' }))
    sessions.upsert(session({ key: 'waiting', state: 'waiting_permission' }))

    const reset = sessions.resetActiveStates()

    expect(reset.map((record) => [record.key, record.state])).toEqual([
      ['idle', 'idle'],
      ['running', 'running'],
      ['waiting', 'waiting_permission'],
    ])
    expect(['cold', 'idle', 'running', 'waiting'].map((key) => sessions.get(key)?.state)).toEqual([
      'cold',
      'cold',
      'cold',
      'cold',
    ])
  })

  it('returns nothing to reset when every session is cold', () => {
    const { sessions } = setup()
    sessions.upsert(session({ state: 'cold' }))

    expect(sessions.resetActiveStates()).toEqual([])
  })

  it('finds the session holding an agent session id', () => {
    const { sessions } = setup()
    sessions.upsert(session({ agentSessionId: 'sid-9' }))

    expect(sessions.findByAgentSessionId('sid-9')?.key).toBe(session().key)
    expect(sessions.findByAgentSessionId('sid-0')).toBeUndefined()
  })

  it('deletes a session', () => {
    const { sessions } = setup()
    sessions.upsert(session())

    sessions.delete('discord:g1:c1:t1')

    expect(sessions.get('discord:g1:c1:t1')).toBeUndefined()
  })

  it('throws a descriptive error when a JSON column is corrupt', () => {
    const { sqlite, sessions } = setup()
    sessions.upsert(session())
    sqlite.prepare(`UPDATE sessions SET ref_json = '{"platform":"irc"}'`).run()

    expect(() => sessions.get('discord:g1:c1:t1')).toThrow(
      /corrupt value in sessions\.ref_json \(key discord:g1:c1:t1\)/,
    )
  })

  it('throws when a JSON column is not valid JSON', () => {
    const { sqlite, sessions } = setup()
    sessions.upsert(session())
    sqlite.prepare(`UPDATE sessions SET allow_rules_json = 'not json'`).run()

    expect(() => sessions.listByScope('discord:g1:c1')).toThrow(
      /corrupt JSON in sessions\.allow_rules_json/,
    )
  })

  it('throws when a stored state is unknown', () => {
    const { sqlite, sessions } = setup()
    sessions.upsert(session())
    sqlite.prepare(`UPDATE sessions SET state = 'zombie'`).run()

    expect(() => sessions.get('discord:g1:c1:t1')).toThrow(/corrupt value in sessions\.state/)
  })
})
