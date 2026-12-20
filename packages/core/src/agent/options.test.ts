import type { ScopeRecord } from '@repo/db'
import { describe, expect, it } from 'vitest'

import type { SessionData } from '../session/session.js'
import { testConfig } from '../testing/test-config.js'
import {
  type BridgeTools,
  READ_HISTORY_TOOL,
  SKIP_REPLY_TOOL,
  SEND_FILE_TOOL,
  buildQueryOptions,
} from './options.js'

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
})

const build = (s: SessionData, sc: ScopeRecord | undefined, yaml = '') =>
  buildQueryOptions({
    config: testConfig(yaml),
    scope: sc,
    session: s,
    canUseTool: () => Promise.resolve({ behavior: 'deny', message: 'test' }),
  })

const ask = { signal: new AbortController().signal, toolUseID: 't1', requestId: 'r1' }

describe('buildQueryOptions memory', () => {
  it('lets chat-only scopes touch their memory and nothing else, without asking', async () => {
    const { canUseTool } = build(session(), scope())
    const memory = '/home/bot/.claude/projects/-srv-chat-sandbox/memory/MEMORY.md'

    expect(await canUseTool?.('Write', { file_path: memory }, ask)).toMatchObject({
      behavior: 'allow',
    })
    expect(await canUseTool?.('Read', { file_path: '/etc/passwd' }, ask)).toMatchObject({
      behavior: 'deny',
      message: expect.stringContaining('chat-only'),
    })
  })

  it('uses the memory of the working directory and still asks for other files', async () => {
    const { canUseTool, settings } = build(session(), scope({ cwd: '/home/bot/projects/app' }))
    const memory = '/home/bot/.claude/projects/-home-bot-projects-app/memory/x.md'

    expect(settings).toMatchObject({ autoMemoryDirectory: memory.replace('/x.md', '') })
    expect(await canUseTool?.('Edit', { file_path: memory }, ask)).toMatchObject({
      behavior: 'allow',
    })
    expect(
      await canUseTool?.('Edit', { file_path: '/home/bot/projects/app/a.ts' }, ask),
    ).toMatchObject({ behavior: 'deny', message: 'test' })
  })

  it('turns memory off by default setting or per channel', () => {
    const off = build(session(), scope(), 'defaults:\n  memory: false\n')
    expect(off.tools).toEqual(['WebSearch', 'WebFetch'])
    expect(off.settings).toEqual({ autoMemoryEnabled: false })

    const channelOff = build(session(), scope({ memory: false }))
    expect(channelOff.settings).toEqual({ autoMemoryEnabled: false })

    const channelOn = build(session(), scope({ memory: true }), 'defaults:\n  memory: false\n')
    expect(channelOn.settings).toMatchObject({ autoMemoryEnabled: true })
  })
})

describe('buildQueryOptions defaults', () => {
  it('falls back to the default system prompt from config.yaml', () => {
    const options = build(session(), scope(), 'defaults:\n  systemPrompt: 用英文回答\n')
    expect(JSON.stringify(options.systemPrompt)).toContain('用英文回答')
  })
})

describe('buildQueryOptions', () => {
  it('runs chat-only scopes in the sandbox with the chat tools and memory', () => {
    const options = build(session(), scope())

    expect(options).toMatchObject({
      cwd: '/srv/chat-sandbox',
      tools: ['WebSearch', 'WebFetch', 'Read', 'Write', 'Edit', 'Glob', 'Grep'],
      allowedTools: ['WebSearch', 'WebFetch'],
      settings: {
        autoMemoryEnabled: true,
        autoMemoryDirectory: '/home/bot/.claude/projects/-srv-chat-sandbox/memory',
      },
      settingSources: [],
      model: 'claude-sonnet-5-5',
      permissionMode: 'default',
      includePartialMessages: true,
      maxTurns: 100,
      maxBudgetUsd: 5,
    })
    expect(options.resume).toBeUndefined()
  })

  it('leaves maxTurns and maxBudgetUsd out when they are -1', () => {
    const options = build(
      session(),
      scope(),
      'limits:\n  maxTurns: -1\n  maxBudgetUsdPerTurn: -1\n',
    )

    expect(options).not.toHaveProperty('maxTurns')
    expect(options).not.toHaveProperty('maxBudgetUsd')
  })

  it('resumes the saved agent session', () => {
    expect(build(session({ agentSessionId: 'agent-1' }), scope()).resume).toBe('agent-1')
  })

  it('offers the configured tools in workspaces but auto-allows read-only ones only', () => {
    const options = build(session(), scope({ cwd: '/home/bot/projects/app' }))

    expect(options.cwd).toBe('/home/bot/projects/app')
    expect(options.tools).toEqual([
      'Read',
      'Glob',
      'Grep',
      'Edit',
      'Write',
      'Bash',
      'WebSearch',
      'WebFetch',
    ])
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
})

const withBridge = (
  s: SessionData,
  sc: ScopeRecord | undefined,
  canReadHistory: boolean,
  yaml = '',
) => {
  const requested: BridgeTools[] = []
  const options = buildQueryOptions({
    config: testConfig(yaml),
    scope: sc,
    session: s,
    canUseTool: () => Promise.resolve({ behavior: 'deny', message: 'test' }),
    bridgeServer: (tools) => {
      requested.push(tools)
      return { type: 'stdio', command: 'bridge' }
    },
    canReadHistory,
  })
  return { options, requested }
}

describe('buildQueryOptions bridge tools', () => {
  it('offers chat history in chat-only channels too, without asking', () => {
    const { options, requested } = withBridge(session(), scope(), true)

    expect(requested).toEqual([{ sendFile: false, readHistory: true, skipReply: false }])
    expect(options.mcpServers).toHaveProperty('bridge')
    expect(options.allowedTools).toContain(READ_HISTORY_TOOL)
    expect(options.allowedTools).not.toContain(SEND_FILE_TOOL)
    expect(JSON.stringify(options.systemPrompt)).toContain('read_chat_history')
  })

  it('offers send_file in workspaces and history only where the platform and setting allow', () => {
    const workspace = scope({ cwd: '/srv/app' })

    expect(withBridge(session(), workspace, false).requested).toEqual([
      { sendFile: true, readHistory: false, skipReply: false },
    ])
    expect(
      withBridge(session(), scope({ cwd: '/srv/app', chatHistory: false }), true).requested,
    ).toEqual([{ sendFile: true, readHistory: false, skipReply: false }])
    expect(
      withBridge(session(), workspace, true, 'defaults:\n  chatHistory: false\n').requested,
    ).toEqual([{ sendFile: true, readHistory: false, skipReply: false }])
    expect(
      withBridge(
        session(),
        scope({ cwd: '/srv/app', chatHistory: true }),
        true,
        'defaults:\n  chatHistory: false\n',
      ).requested,
    ).toEqual([{ sendFile: true, readHistory: true, skipReply: false }])
  })

  it('offers skip_reply only where the setting allows it', () => {
    const off = withBridge(session(), scope({ chatHistory: false }), true)
    const on = withBridge(session(), scope({ chatHistory: false, skipReply: true }), true)
    const byDefault = withBridge(
      session(),
      scope({ chatHistory: false }),
      true,
      'defaults:\n  skipReply: true\n',
    )

    expect(off.options.allowedTools).not.toContain(SKIP_REPLY_TOOL)
    expect(on.requested).toEqual([{ sendFile: false, readHistory: false, skipReply: true }])
    expect(on.options.allowedTools).toContain(SKIP_REPLY_TOOL)
    expect(JSON.stringify(on.options.systemPrompt)).toContain('skip_reply')
    expect(JSON.stringify(off.options.systemPrompt)).not.toContain('skip_reply')
    expect(byDefault.options.allowedTools).toContain(SKIP_REPLY_TOOL)
  })

  it('starts no bridge server when no bridge tool applies', () => {
    const { options, requested } = withBridge(session(), scope({ chatHistory: false }), true)

    expect(requested).toEqual([])
    expect(options).not.toHaveProperty('mcpServers')
    expect(JSON.stringify(options.systemPrompt)).not.toContain('read_chat_history')
  })
})
