import { type Database, openDatabase } from '@repo/db'
import { afterEach, describe, expect, it } from 'vitest'

import type { ConversationRef, IncomingMessage } from '../platform.js'
import { projectFolderName } from '../agent/claude-home.js'
import { FakeAdapter } from '../testing/fake-adapter.js'
import { FakeAgent, type FakeAgentScript } from '../testing/fake-agent.js'
import { FakeClock } from '../testing/fake-clock.js'
import { sdkInit, sdkResult } from '../testing/sdk-messages.js'
import { testConfig } from '../testing/test-config.js'
import { SequentialIds, TestLogger } from '../testing/test-logger.js'
import { ok } from '../shared/result.js'
import { SessionManager } from './manager.js'

const flush = async (): Promise<void> => {
  for (let i = 0; i < 50; i += 1) await Promise.resolve()
}

const channel: ConversationRef = { platform: 'discord', spaceId: 'g1', channelId: 'c1' }
const thread: ConversationRef = { ...channel, threadId: 't1' }

const message = (ref: ConversationRef): IncomingMessage => ({
  ref,
  messageId: 'm1',
  author: { id: 'discord:u1', name: 'miru' },
  text: 'hi',
  attachments: [],
  addressedToBot: true,
  receivedAt: new Date(0),
})

const databases: Database[] = []

afterEach(() => {
  for (const db of databases.splice(0)) db.close()
})

function setup(
  scripts: readonly FakeAgentScript[] = [],
  db = openDatabase(':memory:'),
  yaml = '',
  markForResume?: (path: string) => Promise<boolean>,
) {
  databases.push(db)
  const adapter = new FakeAdapter()
  const clock = new FakeClock(1_000)
  const manager = new SessionManager({
    config: testConfig(yaml),
    db,
    agent: new FakeAgent(scripts),
    clock,
    ids: new SequentialIds('turn'),
    logger: new TestLogger(),
    platformFor: () => adapter,
    checkSendable: (path) => Promise.resolve(ok(path)),
    ...(markForResume === undefined ? {} : { markForResume }),
  })
  return { manager, db, adapter, clock }
}

describe('SessionManager', () => {
  it('creates and persists a channel session with the default model', () => {
    const { manager, db } = setup()

    const session = manager.get(thread)

    expect(session.key).toBe('discord:g1:c1')
    expect(db.sessions.get('discord:g1:c1')).toMatchObject({
      ref: channel,
      model: 'claude-sonnet-5-5',
      state: 'cold',
      createdAt: 1_000,
    })
  })

  it('shares one session between a channel and its threads', () => {
    const { manager } = setup()

    expect(manager.get(thread)).toBe(manager.get(channel))
  })

  it('uses the scope default model for new sessions', () => {
    const { manager, db } = setup()
    db.scopes.upsert({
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
      defaultModel: 'claude-opus-5-5',
      loadProjectSettings: null,
    })

    expect(manager.get(channel).snapshot().model).toBe('claude-opus-5-5')
  })

  it('persists the agent session id and turn usage so a restarted bot can resume', async () => {
    const first = setup([[[sdkInit('agent-1'), sdkResult('success', 0.04)]]])
    first.manager.get(channel).enqueue(message(thread), 'hi')
    await flush()

    const restarted = setup([], first.db)
    const session = restarted.manager.get(channel)

    expect(session.snapshot()).toMatchObject({ agentSessionId: 'agent-1', totalCostUsd: 0.04 })
    expect(first.db.turns.totalCostSince(0)).toBeCloseTo(0.04)
  })

  it('reports sessions that were active when the bot stopped', async () => {
    const first = setup([[[sdkInit('agent-1')]]])
    first.manager.get(channel).enqueue(message(channel), 'hi')
    await flush()

    const recovered = setup([], first.db).manager.recoverAfterRestart()

    expect(recovered.map((r) => r.key)).toEqual(['discord:g1:c1'])
    expect(first.db.sessions.get('discord:g1:c1')?.state).toBe('cold')
  })

  it('queues turns beyond maxConcurrentTurns across channels', async () => {
    const other: ConversationRef = { platform: 'discord', spaceId: 'g1', channelId: 'c2' }
    const { manager, adapter, clock } = setup(
      [[[sdkInit('a')]], [[sdkInit('b'), sdkResult('success')]]],
      openDatabase(':memory:'),
      'limits:\n  maxConcurrentTurns: 1\n',
    )
    const first = manager.get(channel)
    first.enqueue(message(channel), 'one')
    await flush()

    const position = manager.get(other).enqueue(message(other), 'two')

    expect(position).toBe(1)
    expect(adapter.renderers[1]?.events).toEqual([{ type: 'ack', queuePosition: 1 }])
    expect(manager.waitingSessions).toBe(1)

    await first.interrupt({ clearQueue: false })
    clock.advance(10_000)
    await flush()

    expect(adapter.renderers[1]?.events.map((e) => e.type)).toEqual(['ack', 'ack', 'done'])
    expect(manager.waitingSessions).toBe(0)
  })

  it('forgets conversations idle past sessionRetentionDays and frees their channel', async () => {
    const { manager, clock, db } = setup([[[sdkInit('a'), sdkResult('success')]]])
    manager.get(channel).enqueue(message(channel), 'hi')
    await flush()
    const day = 24 * 60 * 60 * 1000

    clock.advance(3 * day - 1)
    expect(manager.expireConversations()).toBe(0)
    clock.advance(2)

    expect(manager.expireConversations()).toBe(1)
    expect(db.conversations.get('a')).toBeUndefined()
    expect(manager.get(channel).snapshot().agentSessionId).toBeNull()
  })

  it('keeps conversations forever when sessionRetentionDays is -1', async () => {
    const { manager, clock } = setup(
      [[[sdkInit('a'), sdkResult('success')]]],
      openDatabase(':memory:'),
      'limits:\n  sessionRetentionDays: -1\n',
    )
    manager.get(channel).enqueue(message(channel), 'hi')
    await flush()

    clock.advance(10_000 * 24 * 60 * 60 * 1000)

    expect(manager.expireConversations()).toBe(0)
    expect(manager.get(channel).snapshot().agentSessionId).toBe('a')
  })

  it('marks the transcript for claude --resume after each turn', async () => {
    const marked: string[] = []
    const record = (path: string): Promise<boolean> => {
      marked.push(path)
      return Promise.resolve(true)
    }
    const { manager } = setup(
      [[[sdkInit('a'), sdkResult('success')]]],
      openDatabase(':memory:'),
      '',
      record,
    )
    manager.get(channel).enqueue(message(channel), 'hi')
    await flush()

    expect(marked).toEqual([
      `/home/bot/.claude/projects/${projectFolderName(testConfig('').chatSandboxDir)}/a.jsonl`,
    ])
  })

  it('hibernates sessions idle for idleTimeoutMs', async () => {
    const { manager, clock } = setup([[[sdkInit('a'), sdkResult('success')]]])
    manager.get(channel).enqueue(message(channel), 'hi')
    await flush()

    clock.advance(899_999)
    expect(manager.sweep()).toBe(0)
    clock.advance(1)

    expect(manager.sweep()).toBe(1)
    expect(manager.get(channel).state).toBe('cold')
  })

  it('hibernates the least recently used idle session beyond maxWarmSessions', async () => {
    const c2: ConversationRef = { platform: 'discord', spaceId: 'g1', channelId: 'c2' }
    const { manager, clock } = setup(
      [[[sdkInit('a'), sdkResult('success')]], [[sdkInit('b'), sdkResult('success')]]],
      openDatabase(':memory:'),
      'limits:\n  maxWarmSessions: 1\n',
    )
    manager.get(channel).enqueue(message(channel), 'one')
    await flush()
    clock.advance(1000)

    manager.get(c2).enqueue(message(c2), 'two')
    await flush()

    expect(manager.get(channel).state).toBe('cold')
    expect(manager.get(c2).state).toBe('idle')
  })

  it('keeps sessions warm with idleTimeoutMs and maxWarmSessions at -1', async () => {
    const c2: ConversationRef = { platform: 'discord', spaceId: 'g1', channelId: 'c2' }
    const { manager, clock } = setup(
      [[[sdkInit('a'), sdkResult('success')]], [[sdkInit('b'), sdkResult('success')]]],
      openDatabase(':memory:'),
      'limits:\n  idleTimeoutMs: -1\n  maxWarmSessions: -1\n',
    )
    manager.get(channel).enqueue(message(channel), 'one')
    await flush()
    manager.get(c2).enqueue(message(c2), 'two')
    await flush()

    clock.advance(24 * 60 * 60 * 1000)

    expect(manager.sweep()).toBe(0)
    expect(manager.get(channel).state).toBe('idle')
    expect(manager.get(c2).state).toBe('idle')
  })

  it('runs any number of turns at once when maxConcurrentTurns is -1', async () => {
    const c2: ConversationRef = { platform: 'discord', spaceId: 'g1', channelId: 'c2' }
    const { manager } = setup(
      [[[sdkInit('a')]], [[sdkInit('b')]]],
      openDatabase(':memory:'),
      'limits:\n  maxConcurrentTurns: -1\n',
    )
    manager.get(channel).enqueue(message(channel), 'one')
    manager.get(c2).enqueue(message(c2), 'two')
    await flush()

    expect(manager.waitingSessions).toBe(0)
    expect(manager.get(c2).state).toBe('running')
  })
})
