import type { Options, PermissionMode } from '@anthropic-ai/claude-agent-sdk'

import type { AgentFactory, AgentQuery } from '../agent/factory.js'
import { toUserMessage } from '../agent/prompt.js'
import { SdkTranslator, type TurnResult } from '../agent/translate.js'
import { MESSAGES } from '../messages.js'
import type { ConversationRef, IncomingMessage } from '../platform.js'
import type { ErrorKind, RenderEvent, ResponseRenderer, RendererOptions } from '../render.js'
import { assertNever } from '../shared/assert.js'
import type { Clock } from '../shared/clock.js'
import type { IdGenerator } from '../shared/ids.js'
import type { Logger } from '../shared/logger.js'
import { InputStream } from './input-stream.js'

export type SessionState = 'cold' | 'starting' | 'idle' | 'running' | 'waiting_permission'

const TRANSITIONS: Readonly<Record<SessionState, readonly SessionState[]>> = {
  cold: ['starting'],
  starting: ['running', 'idle', 'cold'],
  idle: ['running', 'cold'],
  running: ['idle', 'cold', 'waiting_permission'],
  waiting_permission: ['running', 'cold'],
}

const OVERLOADED_STATUSES: ReadonlySet<number> = new Set([429, 529])

export interface SessionData {
  readonly key: string
  readonly ref: ConversationRef
  readonly agentSessionId: string | null
  readonly model: string
  readonly cwd: string | null
  readonly permissionMode: PermissionMode
  readonly allowRules: readonly string[]
  readonly title: string | null
  readonly createdAt: number
  readonly lastActivityAt: number
  readonly totalCostUsd: number
}

export interface SessionSnapshot extends SessionData {
  readonly state: SessionState
  readonly queueLength: number
}

export interface FinishedTurn {
  readonly sessionKey: string
  readonly turnId: string
  readonly userId: string
  readonly startedAt: number
  readonly durationMs: number
  readonly outcome: 'done' | ErrorKind
  readonly costUsd: number | null
  readonly model: string
}

export interface RendererFactory {
  createRenderer(ref: ConversationRef, opts: RendererOptions): ResponseRenderer
  notify(ref: ConversationRef, text: string): Promise<void>
}

export interface SessionDeps {
  readonly agent: AgentFactory
  readonly platform: RendererFactory
  readonly clock: Clock
  readonly ids: IdGenerator
  readonly logger: Logger
  readonly interruptGraceMs: number
  readonly buildOptions: (session: SessionData) => Options
  readonly onChange: (snapshot: SessionSnapshot) => void
  readonly onTurnFinished: (turn: FinishedTurn) => void
}

interface QueuedMessage {
  readonly msg: IncomingMessage
  readonly text: string
  readonly renderer: ResponseRenderer
}

interface Turn {
  readonly id: string
  readonly msg: IncomingMessage
  readonly renderer: ResponseRenderer
  readonly startedAt: number
  readonly log: Logger
  isInterruptRequested: boolean
  forceStop: Disposable | null
}

interface Run {
  readonly query: AgentQuery
  readonly input: InputStream
  readonly translator: SdkTranslator
  hasInit: boolean
}

export class Session {
  readonly key: string
  readonly ref: ConversationRef
  readonly #deps: SessionDeps
  readonly #log: Logger
  #data: SessionData
  #state: SessionState = 'cold'
  #run: Run | null = null
  #turn: Turn | null = null
  #queue: QueuedMessage[] = []
  #costBaselineUsd: number

  constructor(data: SessionData, deps: SessionDeps) {
    this.key = data.key
    this.ref = data.ref
    this.#data = data
    this.#deps = deps
    this.#log = deps.logger.child({ sessionKey: data.key })
    this.#costBaselineUsd = data.totalCostUsd
  }

  get state(): SessionState {
    return this.#state
  }

  get queueLength(): number {
    return this.#queue.length
  }

  get isBusy(): boolean {
    return this.#turn !== null
  }

  snapshot(): SessionSnapshot {
    return { ...this.#data, state: this.#state, queueLength: this.#queue.length }
  }

  /** Returns the queue position: 0 when the turn starts right away. */
  enqueue(msg: IncomingMessage, text: string): number {
    const position = this.#turn ? this.#queue.length + 1 : 0
    const renderer = this.#deps.platform.createRenderer(msg.ref, {
      ...(msg.messageId ? { replyToMessageId: msg.messageId } : {}),
      mentionUserIdOnDone: msg.author.id,
    })
    this.#queue.push({ msg, text, renderer })
    this.#touch()
    if (position > 0) {
      safePush(renderer, { type: 'ack', queuePosition: position }, this.#log)
      this.#emitChange()
      return position
    }
    this.#startNextTurn()
    return 0
  }

  /** Returns false when no turn was running. */
  async interrupt(options: { readonly clearQueue: boolean }): Promise<boolean> {
    if (options.clearQueue) this.#cancelQueue()
    const turn = this.#turn
    const run = this.#run
    if (!turn || !run) return false
    if (turn.isInterruptRequested) return true
    turn.isInterruptRequested = true
    turn.forceStop = this.#deps.clock.setTimeout(() => {
      if (this.#turn === turn && this.#run === run) {
        turn.log.warn({ graceMs: this.#deps.interruptGraceMs }, 'interrupt ignored, closing query')
        this.#endRun(run, null, 'interrupted')
      }
    }, this.#deps.interruptGraceMs)
    try {
      await run.query.interrupt()
    } catch (error) {
      turn.log.warn({ err: error }, 'interrupt request failed, closing query')
      if (this.#run === run) this.#endRun(run, null, 'interrupted')
    }
    return true
  }

  async setModel(model: string): Promise<void> {
    this.#data = { ...this.#data, model }
    this.#emitChange()
    const run = this.#run
    if (run) await run.query.setModel(model)
  }

  /** Drops the agent context; queued messages continue in a fresh conversation. */
  reset(): void {
    const run = this.#run
    if (run) this.#endRun(run, null, 'interrupted')
    this.#data = { ...this.#data, agentSessionId: null, allowRules: [] }
    this.#costBaselineUsd = 0
    this.#emitChange()
  }

  rename(title: string): void {
    this.#data = { ...this.#data, title }
    this.#emitChange()
  }

  dispose(): void {
    this.#cancelQueue()
    const run = this.#run
    if (run) this.#endRun(run, null, 'interrupted')
  }

  #startNextTurn(): void {
    if (this.#turn) return
    const next = this.#queue.shift()
    if (!next) return
    const id = this.#deps.ids.next()
    const turn: Turn = {
      id,
      msg: next.msg,
      renderer: next.renderer,
      startedAt: this.#deps.clock.now(),
      log: this.#log.child({ turnId: id }),
      isInterruptRequested: false,
      forceStop: null,
    }
    this.#turn = turn
    safePush(turn.renderer, { type: 'ack' }, turn.log)
    turn.log.info({ textLength: next.text.length, queued: this.#queue.length }, 'turn started')

    if (this.#run) {
      this.#transition('running')
    } else if (!this.#startRun()) {
      return
    }
    this.#run?.input.push(toUserMessage(next.text))
  }

  #startRun(): boolean {
    const input = new InputStream()
    let query: AgentQuery
    try {
      query = this.#deps.agent.start({ input, options: this.#deps.buildOptions(this.#data) })
    } catch (error) {
      this.#log.error({ err: error }, 'agent start failed')
      this.#failTurn('process_crash', MESSAGES.startFailed, true)
      this.#emitChange()
      this.#startNextTurn()
      return false
    }
    const run: Run = { query, input, translator: new SdkTranslator(), hasInit: false }
    this.#run = run
    this.#transition('starting')
    void this.#pump(run)
    return true
  }

  async #pump(run: Run): Promise<void> {
    try {
      for await (const message of run.query) {
        if (this.#run !== run) return
        this.#handle(run, run.translator.translate(message))
      }
      if (this.#run === run) this.#endRun(run, null, 'process_crash')
    } catch (error) {
      if (this.#run === run) this.#endRun(run, error, 'process_crash')
    }
  }

  #handle(run: Run, translation: ReturnType<SdkTranslator['translate']>): void {
    const { init, result, events } = translation
    if (init) {
      run.hasInit = true
      this.#data = { ...this.#data, agentSessionId: init.sessionId }
      if (this.#state === 'starting') this.#transition(this.#turn ? 'running' : 'idle')
      this.#emitChange()
    }
    const turn = this.#turn
    if (turn) {
      for (const event of events) safePush(turn.renderer, event, turn.log)
    }
    if (result) this.#finishTurn(result)
  }

  #finishTurn(result: TurnResult): void {
    const costUsd = this.#takeTurnCost(result.cumulativeCostUsd)
    const turn = this.#turn
    if (!turn) return
    const durationMs = this.#deps.clock.now() - turn.startedAt
    const event = this.#resultEvent(turn, result, durationMs, costUsd)
    if (event.type === 'error') {
      turn.log.warn({ kind: event.kind, errors: result.errors }, 'turn failed')
    }
    this.#closeTurn(turn, event, costUsd)
    if (this.#state === 'running' || this.#state === 'starting') this.#transition('idle')
    this.#emitChange()
    this.#startNextTurn()
  }

  #resultEvent(turn: Turn, result: TurnResult, durationMs: number, costUsd: number): RenderEvent {
    switch (result.kind) {
      case 'success':
        return { type: 'done', durationMs, costUsd, model: this.#data.model }
      case 'max_turns':
        return errorEvent('max_turns', MESSAGES.maxTurns, false)
      case 'budget':
        return errorEvent('budget', MESSAGES.budget, false)
      case 'execution_error':
        return turn.isInterruptRequested
          ? errorEvent('interrupted', MESSAGES.interrupted, false)
          : errorEvent('internal', MESSAGES.executionError, true)
      case 'api_error':
        return result.apiErrorStatus !== null && OVERLOADED_STATUSES.has(result.apiErrorStatus)
          ? errorEvent('overloaded', MESSAGES.overloaded, true)
          : errorEvent('internal', MESSAGES.executionError, true)
      default:
        return assertNever(result.kind)
    }
  }

  #takeTurnCost(cumulativeCostUsd: number): number {
    const cost =
      cumulativeCostUsd >= this.#costBaselineUsd
        ? cumulativeCostUsd - this.#costBaselineUsd
        : cumulativeCostUsd
    this.#costBaselineUsd = cumulativeCostUsd
    return cost
  }

  #endRun(run: Run, error: unknown, kind: 'process_crash' | 'interrupted'): void {
    this.#run = null
    run.input.close()
    closeQuietly(run.query, this.#log)
    const isInterrupt = kind === 'interrupted' || this.#turn?.isInterruptRequested === true
    if (error !== null) this.#log.error({ err: error }, 'agent query failed')
    const isContextLost = !run.hasInit && this.#data.agentSessionId !== null && !isInterrupt
    if (isContextLost) {
      this.#data = { ...this.#data, agentSessionId: null }
      void this.#deps.platform
        .notify(this.ref, MESSAGES.contextLost)
        .catch((notifyError: unknown) => {
          this.#log.warn({ err: notifyError }, 'context lost notice failed')
        })
    }
    if (isInterrupt) {
      this.#failTurn('interrupted', MESSAGES.interrupted, false)
    } else {
      this.#failTurn('process_crash', MESSAGES.processCrash, true)
    }
    this.#costBaselineUsd = 0
    if (this.#state !== 'cold') this.#transition('cold')
    this.#emitChange()
    this.#startNextTurn()
  }

  #failTurn(kind: ErrorKind, message: string, retryable: boolean): void {
    const turn = this.#turn
    if (!turn) return
    this.#closeTurn(turn, errorEvent(kind, message, retryable), null)
  }

  #closeTurn(turn: Turn, event: RenderEvent, costUsd: number | null): void {
    this.#turn = null
    turn.forceStop?.[Symbol.dispose]()
    safePush(turn.renderer, event, turn.log)
    closeRenderer(turn.renderer, turn.log)
    const durationMs = this.#deps.clock.now() - turn.startedAt
    const outcome = event.type === 'error' ? event.kind : 'done'
    turn.log.info({ outcome, durationMs, costUsd }, 'turn finished')
    this.#data = {
      ...this.#data,
      totalCostUsd: this.#data.totalCostUsd + (costUsd ?? 0),
      lastActivityAt: this.#deps.clock.now(),
    }
    try {
      this.#deps.onTurnFinished({
        sessionKey: this.key,
        turnId: turn.id,
        userId: turn.msg.author.id,
        startedAt: turn.startedAt,
        durationMs,
        outcome,
        costUsd,
        model: this.#data.model,
      })
    } catch (error) {
      turn.log.error({ err: error }, 'recording finished turn failed')
    }
  }

  #cancelQueue(): void {
    const cancelled = this.#queue
    this.#queue = []
    for (const item of cancelled) {
      safePush(
        item.renderer,
        errorEvent('interrupted', MESSAGES.cancelledInQueue, false),
        this.#log,
      )
      closeRenderer(item.renderer, this.#log)
    }
    if (cancelled.length > 0) this.#emitChange()
  }

  #transition(to: SessionState): void {
    const from = this.#state
    if (!TRANSITIONS[from].includes(to)) {
      this.#log.error({ from, to }, 'invalid session state transition')
      return
    }
    this.#state = to
    this.#log.info({ from, to }, 'session state transition')
  }

  #touch(): void {
    this.#data = { ...this.#data, lastActivityAt: this.#deps.clock.now() }
  }

  #emitChange(): void {
    try {
      this.#deps.onChange(this.snapshot())
    } catch (error) {
      this.#log.error({ err: error }, 'persisting session failed')
    }
  }
}

function errorEvent(kind: ErrorKind, message: string, retryable: boolean): RenderEvent {
  return { type: 'error', kind, message, retryable }
}

function safePush(renderer: ResponseRenderer, event: RenderEvent, log: Logger): void {
  try {
    renderer.push(event)
  } catch (error) {
    log.error({ err: error, event: event.type }, 'renderer push failed')
  }
}

function closeRenderer(renderer: ResponseRenderer, log: Logger): void {
  renderer.close().catch((error: unknown) => {
    log.error({ err: error }, 'renderer close failed')
  })
}

function closeQuietly(query: AgentQuery, log: Logger): void {
  try {
    query.close()
  } catch (error) {
    log.debug({ err: error }, 'closing an already finished query failed, safe to ignore')
  }
}
