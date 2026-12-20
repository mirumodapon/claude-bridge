import type { Options, SDKMessage } from '@anthropic-ai/claude-agent-sdk'
import { describe, expect, it } from 'vitest'

import type { AgentFactory, AgentQuery } from '../agent/factory.js'
import type { IncomingMessage } from '../platform.js'
import { FakeAdapter } from '../testing/fake-adapter.js'
import { FakeAgent, type FakeAgentScript } from '../testing/fake-agent.js'
import { FakeClock } from '../testing/fake-clock.js'
import { sdkInit, sdkResult, sdkTextDelta } from '../testing/sdk-messages.js'
import { SequentialIds, TestLogger } from '../testing/test-logger.js'
import { err, ok } from '../shared/result.js'
import { TurnGate } from './turn-gate.js'
import {
  type FinishedTurn,
  Session,
  type SessionData,
  type SessionDeps,
  type SessionSnapshot,
} from './session.js'

const INTERRUPT_GRACE_MS = 10_000
const PERMISSION_TIMEOUT_MS = 300_000
const STALL_WARNING_MS = 90_000
const TURN_TIMEOUT_MS = 1_800_000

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

type Timeouts = Partial<
  Pick<SessionDeps, 'permissionTimeoutMs' | 'stallWarningMs' | 'turnTimeoutMs'>
>

function setup(
  scripts: readonly FakeAgentScript[],
  data: Partial<SessionData> = {},
  timeouts: Timeouts = {},
) {
  return setupWith(new FakeAgent(scripts), data, timeouts)
}

function setupWith<A extends AgentFactory>(
  agent: A,
  data: Partial<SessionData> = {},
  timeouts: Timeouts = {},
) {
  const adapter = new FakeAdapter()
  const clock = new FakeClock()
  const logger = new TestLogger()
  const changes: SessionSnapshot[] = []
  const turns: FinishedTurn[] = []
  const options: Options[] = []
  const transcript: { mark: string | null } = { mark: null }
  const session = new Session(
    { ...baseData, ...data },
    {
      agent,
      platform: adapter,
      clock,
      ids: new SequentialIds('turn'),
      logger,
      interruptGraceMs: INTERRUPT_GRACE_MS,
      permissionTimeoutMs: PERMISSION_TIMEOUT_MS,
      stallWarningMs: STALL_WARNING_MS,
      turnTimeoutMs: TURN_TIMEOUT_MS,
      ...timeouts,
      gate: new TurnGate(Number.POSITIVE_INFINITY),
      approversFor: (initiatorId) => [initiatorId, 'discord:admin'],
      showFooter: () => true,
      replyStyle: () => 'live',
      transcriptMark: () => transcript.mark,
      checkSendable: (path) =>
        Promise.resolve(path.startsWith('/work/') ? ok(path) : err('forbidden' as const)),
      buildOptions: (current) => {
        const built: Options = current.agentSessionId ? { resume: current.agentSessionId } : {}
        options.push(built)
        return built
      },
      onChange: (snapshot) => changes.push(snapshot),
      onTurnFinished: (turn) => turns.push(turn),
    },
  )
  return { session, agent, adapter, clock, logger, changes, turns, options, transcript }
}

async function running(timeouts: Timeouts = {}) {
  const ctx = setup([[[sdkInit('agent-1')]]], {}, timeouts)
  ctx.session.enqueue(message('hi'), 'hi')
  await flush()
  return ctx
}

const signal = (): AbortSignal => new AbortController().signal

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
      turnId: 'turn-1',
      replyToMessageId: 'm-42',
      mentionUserIdOnDone: 'discord:u1',
      showFooter: true,
      replyStyle: 'live',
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

  it('keeps the warm process while nobody else adds to the transcript', async () => {
    const { session, agent } = setup([
      [[sdkInit('agent-1'), sdkResult('success')], [sdkResult('success')]],
    ])
    session.enqueue(message('first'), 'first')
    await flush()
    session.enqueue(message('second'), 'second')
    await flush()

    expect(agent.queries).toHaveLength(1)
  })

  it('resumes from the transcript when the session was continued elsewhere', async () => {
    const { session, agent, adapter, options, transcript } = setup([
      [[sdkInit('agent-1'), sdkResult('success')]],
      [[sdkInit('agent-1'), sdkResult('success')]],
    ])
    session.enqueue(message('first'), 'first')
    await flush()

    transcript.mark = 'cli-entry'
    session.enqueue(message('second'), 'second')
    await flush()

    expect(agent.queries).toHaveLength(2)
    expect(agent.queries[0]?.isClosed).toBe(true)
    expect(options).toEqual([{}, { resume: 'agent-1' }])
    expect(adapter.notifications.at(-1)?.text).toContain('已重新載入')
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

  describe('permission requests', () => {
    it('asks the turn initiator and admins, waiting in waiting_permission', async () => {
      const { session, adapter } = await running()

      const result = session.requestPermission('Bash', { command: 'npm test' }, signal())
      await flush()

      expect(session.state).toBe('waiting_permission')
      expect(adapter.asks[0]?.prompt.allowedUserIds).toEqual(['discord:u1', 'discord:admin'])
      expect(adapter.asks[0]?.ref.threadId).toBe('t1')
      expect(adapter.renderers[0]?.events).toContainEqual({ type: 'permission_wait', tool: 'Bash' })

      adapter.asks[0]?.answer('allow', 'discord:u1')

      expect(await result).toEqual({ behavior: 'allow', updatedInput: { command: 'npm test' } })
      expect(session.state).toBe('running')
    })

    it('remembers "allow for this session" by command word until /new', async () => {
      const { session, adapter } = await running()

      const first = session.requestPermission('Bash', { command: 'npm test' }, signal())
      await flush()
      adapter.asks[0]?.answer('allow_session', 'discord:u1')
      await first

      const second = await session.requestPermission('Bash', { command: 'npm run build' }, signal())

      expect(second.behavior).toBe('allow')
      expect(adapter.asks).toHaveLength(1)
      expect(session.snapshot().allowRules).toEqual(['Bash(npm:*)'])

      session.reset()
      expect(session.snapshot().allowRules).toEqual([])
    })

    it('denies when the user refuses', async () => {
      const { session, adapter } = await running()

      const result = session.requestPermission('Edit', { file_path: 'a.ts' }, signal())
      await flush()
      adapter.asks[0]?.answer('deny', 'discord:admin')

      expect(await result).toMatchObject({ behavior: 'deny' })
    })

    it('denies after the permission timeout', async () => {
      const { session, clock } = await running()

      const result = session.requestPermission('Edit', { file_path: 'a.ts' }, signal())
      await flush()
      clock.advance(PERMISSION_TIMEOUT_MS)

      expect(await result).toEqual({
        behavior: 'deny',
        message: expect.stringContaining('in time'),
      })
      expect(session.state).toBe('running')
    })

    it('waits for an answer however long it takes when the timeout is -1', async () => {
      const { session, adapter, clock } = await running({
        permissionTimeoutMs: -1,
        turnTimeoutMs: -1,
      })

      const result = session.requestPermission('Edit', { file_path: 'a.ts' }, signal())
      await flush()
      clock.advance(PERMISSION_TIMEOUT_MS * 100)
      await flush()
      expect(session.state).toBe('waiting_permission')
      adapter.asks[0]?.answer('allow', 'discord:admin')

      expect(await result).toMatchObject({ behavior: 'allow' })
    })

    it('denies when the SDK aborts the request', async () => {
      const { session } = await running()
      const controller = new AbortController()

      const result = session.requestPermission('Edit', { file_path: 'a.ts' }, controller.signal)
      await flush()
      controller.abort()

      expect(await result).toMatchObject({ behavior: 'deny' })
    })

    it('denies outside of a turn', async () => {
      const { session } = setup([])

      expect(await session.requestPermission('Edit', {}, signal())).toMatchObject({
        behavior: 'deny',
      })
    })
  })

  describe('permission modes', () => {
    it('forwards mode changes to a running query', async () => {
      const { session, agent } = setup([[[sdkInit('agent-1')]]])
      session.enqueue(message('hi'), 'hi')
      await flush()

      await session.setPermissionMode('acceptEdits')

      expect(agent.queries[0]?.permissionMode).toBe('acceptEdits')
      expect(session.snapshot().permissionMode).toBe('acceptEdits')
    })

    it('shows a warning banner on every reply in bypass mode', () => {
      const { session, adapter } = setup([[[sdkInit()]]], { permissionMode: 'bypassPermissions' })

      session.enqueue(message('hi'), 'hi')

      expect(adapter.renderers[0]?.options.banner).toContain('全部允許')
    })
  })

  describe('sending files', () => {
    it('sends checked files to where the turn was asked', async () => {
      const { session, adapter } = await running()

      expect(await session.sendFile('/work/report.pdf', 'done')).toEqual({
        ok: true,
        path: '/work/report.pdf',
      })
      expect(adapter.files).toEqual([
        {
          ref: { platform: 'discord', spaceId: 'g1', channelId: 'c1', threadId: 't1' },
          file: { path: '/work/report.pdf', name: 'report.pdf' },
          caption: 'done',
        },
      ])
    })

    it('refuses files the policy forbids and files outside a turn', async () => {
      const { session, adapter } = await running()

      expect(await session.sendFile('/srv/bot/.env', undefined)).toEqual({
        ok: false,
        reason: 'forbidden',
      })
      expect(adapter.files).toHaveLength(0)
      expect(await setup([]).session.sendFile('/work/a', undefined)).toEqual({
        ok: false,
        reason: 'no_turn',
      })
    })
  })

  describe('skipping a reply', () => {
    it('ends the turn with skipped instead of done once Claude calls skip_reply', async () => {
      const { session, adapter, turns, logger } = setup([
        [[sdkInit('agent-1'), sdkTextDelta('ignored'), sdkResult('success', 0.01)]],
      ])

      session.enqueue(message('thanks'), 'thanks')
      expect(session.skipReply('only thanks')).toBe(true)
      await flush()

      expect(eventTypes(adapter, 0)).toEqual(['ack', 'text_delta', 'skipped'])
      expect(adapter.renderers[0]?.isClosed).toBe(true)
      expect(turns).toMatchObject([{ outcome: 'done', costUsd: 0.01 }])
      expect(logger.entries.some((entry) => entry.msg === 'reply skipped by Claude')).toBe(true)
    })

    it('still reports an error after skip_reply, and refuses outside a turn', async () => {
      const { session, adapter } = setup([
        [[sdkInit('agent-1'), sdkResult('error_max_budget_usd')]],
      ])

      expect(session.skipReply(undefined)).toBe(false)
      session.enqueue(message('hi'), 'hi')
      session.skipReply(undefined)
      await flush()

      expect(eventTypes(adapter, 0)).toEqual(['ack', 'error'])
    })
  })

  describe('watchdog', () => {
    it('warns once the turn makes no progress for stallWarningMs', async () => {
      const { session, adapter, clock } = await running()

      clock.advance(STALL_WARNING_MS - 1)
      expect(eventTypes(adapter, 0)).not.toContain('stalled')
      clock.advance(1)

      expect(adapter.renderers[0]?.events).toContainEqual({
        type: 'stalled',
        sinceMs: STALL_WARNING_MS,
      })
      expect(session.state).toBe('running')
    })

    it('does not count time spent waiting for permission', async () => {
      const { session, adapter, clock } = await running()

      void session.requestPermission('Bash', { command: 'ls' }, signal())
      await flush()
      clock.advance(STALL_WARNING_MS * 2)

      expect(eventTypes(adapter, 0)).not.toContain('stalled')
    })

    it('never warns when stallWarningMs is -1', async () => {
      const { adapter, clock } = await running({ stallWarningMs: -1 })

      clock.advance(STALL_WARNING_MS * 100)

      expect(eventTypes(adapter, 0)).not.toContain('stalled')
    })

    it('never times a turn out when turnTimeoutMs is -1', async () => {
      const { session, clock, agent } = await running({ turnTimeoutMs: -1 })

      clock.advance(TURN_TIMEOUT_MS * 100)
      await flush()

      expect(agent.queries[0]?.interruptCount).toBe(0)
      expect(session.state).toBe('running')
    })

    it('interrupts turns that exceed turnTimeoutMs and reports a timeout', async () => {
      const { session, adapter, clock, agent, turns } = await running()

      clock.advance(TURN_TIMEOUT_MS)
      await flush()
      expect(agent.queries[0]?.interruptCount).toBe(1)
      clock.advance(INTERRUPT_GRACE_MS)
      await flush()

      expect(adapter.renderers[0]?.events.at(-1)).toMatchObject({
        type: 'error',
        kind: 'timeout',
        retryable: true,
      })
      expect(turns[0]?.outcome).toBe('timeout')
      expect(session.state).toBe('cold')
    })
  })

  describe('start failures', () => {
    it('retries once when Claude Code exits before init', async () => {
      const healthy = new FakeAgent([[[sdkInit('agent-2'), sdkResult('success')]]])
      let starts = 0
      const agent: AgentFactory = {
        start: (params) => {
          starts += 1
          return starts === 1 ? crashingAgent([]).start(params) : healthy.start(params)
        },
      }
      const { session, adapter } = setupWith(agent)

      session.enqueue(message('hi'), 'hi')
      await flush()

      expect(starts).toBe(2)
      expect(healthy.queries[0]?.received[0]?.message.content).toBe('hi')
      expect(eventTypes(adapter, 0).at(-1)).toBe('done')
    })

    it('fails the turn when the retry also exits before init', async () => {
      const { session, adapter } = setupWith(crashingAgent([]))

      session.enqueue(message('hi'), 'hi')
      await flush()

      expect(adapter.renderers[0]?.events.at(-1)).toMatchObject({
        kind: 'process_crash',
        retryable: true,
      })
      expect(session.isBusy).toBe(false)
    })
  })

  describe('retry and hibernate', () => {
    it('re-sends the message of a retryable failed turn once', async () => {
      const { session, agent } = setup([
        [[sdkInit('agent-1'), sdkResult('error_during_execution')], [sdkResult('success')]],
      ])
      session.enqueue(message('hi'), 'hi')
      await flush()

      expect(session.retry('turn-1')).toBe(0)
      await flush()

      expect(agent.queries[0]?.received.map((m) => m.message.content)).toEqual(['hi', 'hi'])
      expect(session.retry('turn-1')).toBeNull()
    })

    it('releases the process of an idle session and resumes later', async () => {
      const { session, agent } = setup([
        [[sdkInit('agent-1'), sdkResult('success')]],
        [[sdkInit('agent-1'), sdkResult('success')]],
      ])
      session.enqueue(message('hi'), 'hi')
      await flush()

      expect(session.hibernate()).toBe(true)
      expect(session.state).toBe('cold')
      expect(agent.queries[0]?.isClosed).toBe(true)

      session.enqueue(message('again'), 'again')
      await flush()
      expect(agent.queries[1]?.params.options.resume).toBe('agent-1')
    })
  })
})
