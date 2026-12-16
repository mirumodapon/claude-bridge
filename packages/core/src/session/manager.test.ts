import { type Database, openDatabase } from '@repo/db'
import { afterEach, describe, expect, it } from 'vitest'

import { denyUnconfirmedTools } from '../agent/options.js'
import type { ConversationRef, IncomingMessage } from '../platform.js'
import { FakeAdapter } from '../testing/fake-adapter.js'
import { FakeAgent, type FakeAgentScript } from '../testing/fake-agent.js'
import { FakeClock } from '../testing/fake-clock.js'
import { sdkInit, sdkResult } from '../testing/sdk-messages.js'
import { testConfig } from '../testing/test-config.js'
import { SequentialIds, TestLogger } from '../testing/test-logger.js'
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

function setup(scripts: readonly FakeAgentScript[] = [], db = openDatabase(':memory:')) {
  databases.push(db)
  const adapter = new FakeAdapter()
  const clock = new FakeClock(1_000)
  const manager = new SessionManager({
    config: testConfig(),
    db,
    agent: new FakeAgent(scripts),
    clock,
    ids: new SequentialIds('turn'),
    logger: new TestLogger(),
    canUseTool: denyUnconfirmedTools,
    platformFor: () => adapter,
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
})
