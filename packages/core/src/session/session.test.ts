import type { Options, SDKMessage } from '@anthropic-ai/claude-agent-sdk'
import { describe, expect, it } from 'vitest'

import type { AgentFactory, AgentQuery } from '../agent/factory.js'
import type { IncomingMessage } from '../platform.js'
import { FakeAdapter } from '../testing/fake-adapter.js'
import { FakeAgent, type FakeAgentScript } from '../testing/fake-agent.js'
import { FakeClock } from '../testing/fake-clock.js'
import { sdkInit, sdkResult, sdkTextDelta } from '../testing/sdk-messages.js'
import { SequentialIds, TestLogger } from '../testing/test-logger.js'
import { type FinishedTurn, Session, type SessionData, type SessionSnapshot } from './session.js'

const INTERRUPT_GRACE_MS = 10_000

const flush = async (): Promise<void> => {
  for (let i = 0; i < 50; i += 1) await Promise.resolve()
}

const message = (text: string, id = text): IncomingMessage => ({
  ref: { platform: 'discord', spaceId: 'g1', channelId: 'c1', threadId: 't1' },
  messageId: id,
  author: { id: 'discord:u1', name: 'miru' },
  text,
  attachments: [],
  addressedToBot: true,
  receivedAt: new Date(0),
})

const baseData: SessionData = {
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
}

function crashingAgent(messages: readonly SDKMessage[]): AgentFactory {
  return {
    start: (): AgentQuery => ({
      async *[Symbol.asyncIterator]() {
        yield* messages
        throw new Error('claude code exited with code 1')
      },
      interrupt: () => Promise.resolve(),
      setModel: () => Promise.resolve(),
      setPermissionMode: () => Promise.resolve(),
      close: () => {},
    }),
  }
}

function setup(scripts: readonly FakeAgentScript[], data: Partial<SessionData> = {}) {
  return setupWith(new FakeAgent(scripts), data)
}

function setupWith<A extends AgentFactory>(agent: A, data: Partial<SessionData> = {}) {
  const adapter = new FakeAdapter()
  const clock = new FakeClock()
  const logger = new TestLogger()
  const changes: SessionSnapshot[] = []
  const turns: FinishedTurn[] = []
  const options: Options[] = []
  const session = new Session(
    { ...baseData, ...data },
    {
      agent,
      platform: adapter,
      clock,
      ids: new SequentialIds('turn'),
      logger,
      interruptGraceMs: INTERRUPT_GRACE_MS,
      buildOptions: (current) => {
        const built: Options = current.agentSessionId ? { resume: current.agentSessionId } : {}
        options.push(built)
        return built
      },
      onChange: (snapshot) => changes.push(snapshot),
      onTurnFinished: (turn) => turns.push(turn),
    },
  )
  return { session, agent, adapter, clock, logger, changes, turns, options }
}

const eventTypes = (adapter: FakeAdapter, index: number): string[] =>
  adapter.renderers[index]?.events.map((e) => e.type) ?? []

describe('Session', () => {
  it('runs a turn from cold to idle and streams events to the renderer', async () => {
    const { session, adapter, turns, clock } = setup([
      [[sdkInit('agent-1'), sdkTextDelta('Hello'), sdkResult('success', 0.02)]],
    ])

    const position = session.enqueue(message('hi'), 'formatted hi')
    expect(session.state).toBe('starting')
    clock.advance(1500)
    await flush()

    expect(position).toBe(0)
    expect(eventTypes(adapter, 0)).toEqual(['ack', 'text_delta', 'done'])
    expect(adapter.renderers[0]?.events.at(-1)).toEqual({
      type: 'done',
      durationMs: 1500,
      costUsd: 0.02,
      model: 'claude-sonnet-5-5',
    })
    expect(adapter.renderers[0]?.isClosed).toBe(true)
    expect(session.state).toBe('idle')
    expect(session.snapshot()).toMatchObject({ agentSessionId: 'agent-1', totalCostUsd: 0.02 })
    expect(turns).toMatchObject([{ outcome: 'done', costUsd: 0.02, userId: 'discord:u1' }])
  })

  it('sends the formatted text to the agent and replies to the original message', async () => {
    const { session, agent, adapter } = setup([[[sdkInit(), sdkResult('success')]]])

    session.enqueue(message('hi', 'm-42'), 'formatted hi')
    await flush()

    expect(agent.queries[0]?.received[0]?.message.content).toBe('formatted hi')
    expect(adapter.renderers[0]?.options).toEqual({
      replyToMessageId: 'm-42',
      mentionUserIdOnDone: 'discord:u1',
    })
  })

  it('replies in the thread where the message was posted', async () => {
    const { session, adapter } = setup([[[sdkInit(), sdkResult('success')]]])

    session.enqueue(message('hi'), 'hi')
    await flush()

    expect(adapter.renderers[0]?.ref).toEqual({
      platform: 'discord',
      spaceId: 'g1',
      channelId: 'c1',
      threadId: 't1',
    })
  })

  it('queues messages behind the running turn and reports their position', async () => {
    const { session, adapter } = setup([
      [
        [sdkInit(), sdkTextDelta('one')],
        [sdkResult('success', 0.01)],
        [sdkResult('success', 0.03)],
      ],
    ])

    session.enqueue(message('first'), 'first')
    await flush()
    const second = session.enqueue(message('second'), 'second')
    const third = session.enqueue(message('third'), 'third')

    expect([second, third]).toEqual([1, 2])
    expect(adapter.renderers[1]?.events[0]).toEqual({ type: 'ack', queuePosition: 1 })
    expect(adapter.renderers[2]?.events[0]).toEqual({ type: 'ack', queuePosition: 2 })
    expect(session.queueLength).toBe(2)
  })

  it('starts the next queued turn when the current one finishes', async () => {
    const { session, adapter, turns } = setup([
      [[sdkInit(), sdkResult('success', 0.1)], [sdkResult('success', 0.25)]],
    ])

    session.enqueue(message('first'), 'first')
    session.enqueue(message('second'), 'second')
    await flush()

    expect(eventTypes(adapter, 1)).toEqual(['ack', 'ack', 'done'])
    expect(turns[0]?.costUsd).toBeCloseTo(0.1)
    expect(turns[1]?.costUsd).toBeCloseTo(0.15)
    expect(session.state).toBe('idle')
  })

  it('moves to cold and reports a crash when the agent stream ends unexpectedly', async () => {
    const { session, adapter, turns } = setupWith(
      crashingAgent([sdkInit('agent-1'), sdkTextDelta('partial')]),
    )

    session.enqueue(message('hi'), 'hi')
    await flush()

    expect(adapter.renderers[0]?.events.at(-1)).toMatchObject({
      type: 'error',
      kind: 'process_crash',
      retryable: true,
    })
    expect(turns[0]?.outcome).toBe('process_crash')
    expect(session.state).toBe('cold')
  })

  it('resumes the saved agent session after a crash', async () => {
    const { session, options } = setup([
      [[sdkInit('agent-1'), sdkResult('success')]],
      [[sdkInit('agent-1'), sdkResult('success')]],
    ])

    session.enqueue(message('first'), 'first')
    await flush()
    session.dispose()
    session.enqueue(message('second'), 'second')
    await flush()

    expect(options).toEqual([{}, { resume: 'agent-1' }])
    expect(session.state).toBe('idle')
  })

  it('force-stops a turn that ignores interrupt after the grace period', async () => {
    const { session, adapter, agent, clock, turns } = setup([
      [[sdkInit(), sdkTextDelta('working')]],
    ])
    session.enqueue(message('long task'), 'long task')
    await flush()

    const wasRunning = await session.interrupt({ clearQueue: false })
    clock.advance(INTERRUPT_GRACE_MS)
    await flush()

    expect(wasRunning).toBe(true)
    expect(agent.queries[0]?.interruptCount).toBe(1)
    expect(adapter.renderers[0]?.events.at(-1)).toMatchObject({
      type: 'error',
      kind: 'interrupted',
    })
    expect(turns[0]?.outcome).toBe('interrupted')
    expect(session.state).toBe('cold')
  })

  it('keeps queued messages on interrupt and drops them on interrupt with clearQueue', async () => {
    const { session, adapter } = setup([[[sdkInit(), sdkTextDelta('working')]]])
    session.enqueue(message('first'), 'first')
    await flush()
    session.enqueue(message('second'), 'second')

    await session.interrupt({ clearQueue: true })

    expect(session.queueLength).toBe(0)
    expect(adapter.renderers[1]?.events.at(-1)).toMatchObject({
      type: 'error',
      kind: 'interrupted',
    })
    expect(adapter.renderers[1]?.isClosed).toBe(true)
  })

  it('reports that nothing was interrupted when idle', async () => {
    const { session } = setup([])

    await expect(session.interrupt({ clearQueue: false })).resolves.toBe(false)
  })

  it('reports a start failure and stays cold', async () => {
    const { session, adapter, turns } = setup([])

    session.enqueue(message('hi'), 'hi')
    await flush()

    expect(adapter.renderers[0]?.events.at(-1)).toMatchObject({
      type: 'error',
      kind: 'process_crash',
    })
    expect(turns[0]?.outcome).toBe('process_crash')
    expect(session.state).toBe('cold')
  })

  it.each([
    ['error_max_turns', 'max_turns', false],
    ['error_max_budget_usd', 'budget', false],
    ['error_during_execution', 'internal', true],
  ] as const)('maps a %s result to a %s error', async (subtype, kind, retryable) => {
    const { session, adapter } = setup([[[sdkInit(), sdkResult(subtype)]]])

    session.enqueue(message('hi'), 'hi')
    await flush()

    expect(adapter.renderers[0]?.events.at(-1)).toMatchObject({ type: 'error', kind, retryable })
    expect(session.state).toBe('idle')
  })

  it('maps an overloaded API error to a retryable overloaded error', async () => {
    const { session, adapter } = setup([
      [[sdkInit(), sdkResult('success', 0, { is_error: true, api_error_status: 529 })]],
    ])

    session.enqueue(message('hi'), 'hi')
    await flush()

    expect(adapter.renderers[0]?.events.at(-1)).toMatchObject({
      kind: 'overloaded',
      retryable: true,
    })
  })

  it('forgets the agent session and tells the user when resume fails before init', async () => {
    const { session, adapter } = setupWith(crashingAgent([]), { agentSessionId: 'lost' })

    session.enqueue(message('hi'), 'hi')
    await flush()

    expect(session.snapshot().agentSessionId).toBeNull()
    expect(adapter.notifications).toHaveLength(1)
  })

  it('clears the agent session id on reset', async () => {
    const { session } = setup([[[sdkInit('agent-1'), sdkResult('success')]]])
    session.enqueue(message('hi'), 'hi')
    await flush()

    session.reset()

    expect(session.snapshot()).toMatchObject({ agentSessionId: null, state: 'cold' })
  })

  it('applies a model change to the running query and the saved data', async () => {
    const { session, agent } = setup([[[sdkInit(), sdkTextDelta('...')]]])
    session.enqueue(message('hi'), 'hi')
    await flush()

    await session.setModel('claude-opus-5-5')

    expect(agent.queries[0]?.model).toBe('claude-opus-5-5')
    expect(session.snapshot().model).toBe('claude-opus-5-5')
  })

  it('logs every state transition', async () => {
    const { session, logger } = setup([[[sdkInit(), sdkResult('success')]]])

    session.enqueue(message('hi'), 'hi')
    await flush()

    const transitions = logger.entries
      .filter((e) => e.msg === 'session state transition')
      .map((e) => `${String(e.fields['from'])}->${String(e.fields['to'])}`)
    expect(transitions).toEqual(['cold->starting', 'starting->running', 'running->idle'])
  })
})
