import { describe, expect, it } from 'vitest'

import { createScopeRepository } from './scopes.js'
import { openTestConnection } from './test-connection.js'
import type { ScopeRecord } from './types.js'

function scope(overrides: Partial<ScopeRecord> = {}): ScopeRecord {
  return {
    scopeKey: 'discord:g1:c1',
    enabled: true,
    requireMention: false,
    allowBots: false,
    memory: null,
    showFooter: null,
    replyStyle: null,
    botMessageLimit: null,
    chatHistory: null,
    skipReply: null,
    allowFrom: [],
    admins: [],
    cwd: null,
    allowedTools: null,
    systemPrompt: null,
    defaultModel: null,
    loadProjectSettings: null,
    ...overrides,
  }
}

describe('ScopeRepository', () => {
  it('returns undefined for an unknown scope', () => {
    const scopes = createScopeRepository(openTestConnection().db)

    expect(scopes.get('discord:g1:c1')).toBeUndefined()
  })

  it('stores and reads back null overrides', () => {
    const scopes = createScopeRepository(openTestConnection().db)
    const record = scope()

    scopes.upsert(record)

    expect(scopes.get(record.scopeKey)).toEqual(record)
  })

  it('stores and reads back every override', () => {
    const scopes = createScopeRepository(openTestConnection().db)
    const record = scope({
      enabled: false,
      requireMention: true,
      allowBots: true,
      memory: false,
      showFooter: null,
      replyStyle: 'quiet',
      botMessageLimit: null,
      chatHistory: null,
      skipReply: null,
      allowFrom: ['discord:1', 'discord:2'],
      admins: ['discord:3'],
      cwd: '/home/bot/projects/app',
      allowedTools: [],
      systemPrompt: 'Be brief.',
      defaultModel: 'claude-opus-5-5',
      loadProjectSettings: false,
    })

    scopes.upsert(record)

    expect(scopes.get(record.scopeKey)).toEqual(record)
  })

  it('updates an existing scope on upsert', () => {
    const scopes = createScopeRepository(openTestConnection().db)
    scopes.upsert(scope())

    scopes.upsert(scope({ enabled: false, allowedTools: ['Read'] }))

    expect(scopes.list()).toEqual([scope({ enabled: false, allowedTools: ['Read'] })])
  })

  it('lists every scope ordered by key', () => {
    const scopes = createScopeRepository(openTestConnection().db)
    scopes.upsert(scope({ scopeKey: 'slack:T1:C1' }))
    scopes.upsert(scope({ scopeKey: 'discord:g1:c1' }))

    expect(scopes.list().map((record) => record.scopeKey)).toEqual(['discord:g1:c1', 'slack:T1:C1'])
  })

  it('throws a descriptive error when a JSON column is corrupt', () => {
    const { sqlite, db } = openTestConnection()
    const scopes = createScopeRepository(db)
    scopes.upsert(scope())
    sqlite.prepare(`UPDATE scopes SET admins_json = '[1, 2]'`).run()

    expect(() => scopes.list()).toThrow(
      /corrupt value in scopes\.admins_json \(scope discord:g1:c1\)/,
    )
  })
})
