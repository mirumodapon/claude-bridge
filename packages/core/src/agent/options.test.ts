import type { ScopeRecord } from '@repo/db'
import { describe, expect, it } from 'vitest'

import type { SessionData } from '../session/session.js'
import { testConfig } from '../testing/test-config.js'
import { buildQueryOptions, denyUnconfirmedTools } from './options.js'

const session = (overrides: Partial<SessionData> = {}): SessionData => ({
  key: 'discord:g1:c1',
  ref: { platform: 'discord', spaceId: 'g1', channelId: 'c1' },
  agentSessionId: null,
  model: 'claude-sonnet-5-5',
  cwd: null,
  permissionMode: 'default',
  allowRules: [],
  title: null,
  createdAt: 0,
  lastActivityAt: 0,
  totalCostUsd: 0,
  ...overrides,
})

const scope = (overrides: Partial<ScopeRecord> = {}): ScopeRecord => ({
  scopeKey: 'discord:g1:c1',
  enabled: true,
  requireMention: true,
  allowFrom: [],
  admins: [],
  cwd: null,
  allowedTools: null,
  systemPrompt: null,
  defaultModel: null,
  loadProjectSettings: null,
  ...overrides,
})

const build = (s: SessionData, sc: ScopeRecord | undefined, yaml = '') =>
  buildQueryOptions({
    config: testConfig(yaml),
    scope: sc,
    session: s,
    canUseTool: denyUnconfirmedTools,
  })

describe('buildQueryOptions', () => {
  it('runs chat-only scopes in the sandbox with only the chat tools', () => {
    const options = build(session(), scope())

    expect(options).toMatchObject({
      cwd: '/srv/chat-sandbox',
      tools: ['WebSearch', 'WebFetch'],
      allowedTools: ['WebSearch', 'WebFetch'],
      settingSources: [],
      model: 'claude-sonnet-5-5',
      permissionMode: 'default',
      includePartialMessages: true,
      maxTurns: 100,
      maxBudgetUsd: 5,
    })
    expect(options.resume).toBeUndefined()
  })

  it('resumes the saved agent session', () => {
    expect(build(session({ agentSessionId: 'agent-1' }), scope()).resume).toBe('agent-1')
  })

  it('uses the scope working directory with Claude Code tools but auto-allows read-only ones only', () => {
    const options = build(session(), scope({ cwd: '/home/bot/projects/app' }))

    expect(options.cwd).toBe('/home/bot/projects/app')
    expect(options.tools).toEqual({ type: 'preset', preset: 'claude_code' })
    expect(options.allowedTools).toEqual(['Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch'])
  })

  it('loads project settings only for workspace scopes that enable them', () => {
    const workspace = scope({ cwd: '/home/bot/projects/app', loadProjectSettings: true })

    expect(build(session(), workspace).settingSources).toEqual(['project'])
    expect(build(session(), scope({ loadProjectSettings: true })).settingSources).toEqual([])
  })

  it('appends channel instructions and chat-only notes to the system prompt', () => {
    const options = build(session(), scope({ systemPrompt: 'Answer briefly.' }))

    expect(JSON.stringify(options.systemPrompt)).toContain('Answer briefly.')
    expect(JSON.stringify(options.systemPrompt)).toContain('Chat-only mode')
  })

  it('denies tools that would need confirmation', async () => {
    const result = await denyUnconfirmedTools(
      'Bash',
      { command: 'rm -rf /' },
      {
        signal: new AbortController().signal,
        toolUseID: 't1',
        requestId: 'r1',
      },
    )

    expect(result).toMatchObject({ behavior: 'deny' })
  })
})
