import { basename } from 'node:path'

import type { Options, PermissionMode, PermissionResult } from '@anthropic-ai/claude-agent-sdk'
import { type ReplyStyle, UNLIMITED } from '@repo/config'

import type { AgentFactory, AgentQuery } from '../agent/factory.js'
import {
  buildPermissionPrompt,
  DENIED_BY_USER,
  DENIED_NO_TURN,
  DENIED_TIMEOUT,
  isPermissionChoice,
  permissionRuleFor,
} from '../agent/permission.js'
import { toUserMessage } from '../agent/prompt.js'
import { SdkTranslator, type TurnResult } from '../agent/translate.js'
import { MESSAGES } from '../messages.js'
import type { UserContent } from '../attachments/prepare.js'
import type {
  AskAnswer,
  AskPrompt,
  ChatMessage,
  ConversationRef,
  HistoryQuery,
  IncomingMessage,
  OutgoingFile,
} from '../platform.js'
import type { ErrorKind, RenderEvent, ResponseRenderer, RendererOptions } from '../render.js'
import { assertNever } from '../shared/assert.js'
import type { Clock } from '../shared/clock.js'
import { AppError } from '../shared/errors.js'
import type { IdGenerator } from '../shared/ids.js'
import type { Logger } from '../shared/logger.js'
import type { Result } from '../shared/result.js'
import { withTimeout } from '../shared/timeout.js'
import type { NotSendable } from '../workspace/sendable.js'
import { InputStream } from './input-stream.js'
import type { TurnGate } from './turn-gate.js'

export type SessionState = 'cold' | 'starting' | 'idle' | 'running' | 'waiting_permission'

const TRANSITIONS: Readonly<Record<SessionState, readonly SessionState[]>> = {
  cold: ['starting'],
  starting: ['running', 'idle', 'cold'],
  idle: ['running', 'cold'],
  running: ['idle', 'cold', 'waiting_permission'],
  waiting_permission: ['running', 'cold'],
}

const OVERLOADED_STATUSES: ReadonlySet<number> = new Set([429, 529])
const MAX_RETRYABLE_TURNS = 10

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

/** An earlier Claude Code conversation to continue in this channel (/session assign). */
export interface AttachedConversation {
  readonly agentSessionId: string
  /** Overrides the channel's directory while this conversation is attached. */
  readonly cwd: string | null
  readonly title: string | null
  readonly model: string
}

const AUTO_TITLE_LENGTH = 40
const GRAPHEMES = new Intl.Segmenter('zh-TW', { granularity: 'grapheme' })

/** A title from the first message of a conversation, so /session list can tell them apart. */
export function autoTitle(text: string): string | null {
  const line = text
    .split('\n')
    .map((part) => part.trim())
    .find((part) => part !== '')
  if (line === undefined) return null
  const collapsed = line.replaceAll(/\s+/g, ' ')
  const graphemes = Array.from(GRAPHEMES.segment(collapsed), (part) => part.segment)
  return graphemes.length > AUTO_TITLE_LENGTH
    ? `${graphemes.slice(0, AUTO_TITLE_LENGTH).join('')}…`
    : collapsed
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
  ask(ref: ConversationRef, prompt: AskPrompt, signal: AbortSignal): Promise<AskAnswer>
  sendFile(ref: ConversationRef, file: OutgoingFile, caption?: string): Promise<void>
  readHistory?(ref: ConversationRef, query: HistoryQuery): Promise<readonly ChatMessage[]>
}

export type SendFileResult =
  | { readonly ok: true; readonly path: string }
  | { readonly ok: false; readonly reason: NotSendable | 'no_turn' | 'platform_error' }

export type ReadHistoryResult =
  | { readonly ok: true; readonly messages: readonly ChatMessage[] }
  | { readonly ok: false; readonly reason: 'no_turn' | 'unsupported' | 'platform_error' }

export type PermissionDecision = 'allow' | 'allow_session' | 'deny' | 'timeout' | 'by_rule'

export interface PermissionDecisionRecord {
  readonly turnId: string
  readonly toolName: string
  readonly rule: string
  readonly decision: PermissionDecision
  /** Who answered; null when nobody did (timeout, abort) or a session rule applied. */
  readonly userId: string | null
}

export interface SessionDeps {
  readonly agent: AgentFactory
  readonly platform: RendererFactory
  readonly clock: Clock
  readonly ids: IdGenerator
  readonly logger: Logger
  readonly interruptGraceMs: number
  readonly stallWarningMs: number
  readonly turnTimeoutMs: number
  readonly gate: TurnGate
  readonly permissionTimeoutMs: number
  /** Users who may answer a permission prompt in a turn started by `initiatorId` (spec F-6.2). */
  readonly approversFor: (initiatorId: string) => readonly string[]
  /** Whether replies here end with the done line (channel setting or `defaults.footer`). */
  readonly showFooter: () => boolean
  /** How replies here appear (channel setting or `defaults.replyStyle`). */
  readonly replyStyle: () => ReplyStyle
  readonly checkSendable: (path: string) => Promise<Result<string, NotSendable>>
  readonly buildOptions: (session: SessionData) => Options
  readonly onChange: (snapshot: SessionSnapshot) => void
  readonly onTurnFinished: (turn: FinishedTurn) => void
  /**
   * The last conversation entry in this session's transcript. When it moves between turns,
   * someone else continued the session (e.g. `claude --resume`), and the next turn resumes from
   * the transcript instead of the process's own memory.
   */
  readonly transcriptMark?: () => string | null
  readonly onPermissionDecision?: (record: PermissionDecisionRecord) => void
}

interface QueuedMessage {
  readonly id: string
  readonly msg: IncomingMessage
  readonly content: UserContent
  readonly renderer: ResponseRenderer
}

interface Turn {
  readonly id: string
  readonly msg: IncomingMessage
  readonly content: UserContent
  readonly renderer: ResponseRenderer
  readonly startedAt: number
  readonly log: Logger
  isInterruptRequested: boolean
  isTimedOut: boolean
  /** Claude called skip_reply: the turn ends without posting a reply. */
  isSkipped: boolean
  hasRetriedStart: boolean
  forceStop: Disposable | null
  stallTimer: Disposable | null
  timeoutTimer: Disposable | null
}

interface RetryableTurn {
  readonly msg: IncomingMessage
  readonly content: UserContent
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
  #pendingPermissions = 0
  /** transcriptMark() when the running process last finished a turn; undefined when cold. */
  #seenMark: string | null | undefined = undefined
  readonly #retryable = new Map<string, RetryableTurn>()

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

  get currentTurnId(): string | null {
    return this.#turn?.id ?? null
  }

  snapshot(): SessionSnapshot {
    return { ...this.#data, state: this.#state, queueLength: this.#queue.length }
  }

  /** Returns the queue position: 0 when the turn starts right away. */
  enqueue(msg: IncomingMessage, content: UserContent): number {
    const position = this.#turn ? this.#queue.length + 1 : 0
    const id = this.#deps.ids.next()
    const renderer = this.#deps.platform.createRenderer(msg.ref, {
      turnId: id,
      ...(msg.messageId ? { replyToMessageId: msg.messageId } : {}),
      mentionUserIdOnDone: msg.author.id,
      showFooter: this.#deps.showFooter(),
      replyStyle: this.#deps.replyStyle(),
      ...(this.#data.permissionMode === 'bypassPermissions'
        ? { banner: MESSAGES.bypassBanner }
        : {}),
    })
    this.#queue.push({ id, msg, content, renderer })
    if (this.#data.agentSessionId === null && !this.#data.title) {
      const title = autoTitle(msg.text)
      if (title !== null) this.#data = { ...this.#data, title }
    }
    this.#touch()
    if (position > 0) {
      safePush(renderer, { type: 'ack', queuePosition: position }, this.#log)
      this.#emitChange()
      return position
    }
    this.#startNextTurn()
    // Still queued: waiting for a global turn slot (tech §5.5).
    return this.#turn ? 0 : this.#deps.gate.position(this.key)
  }

  /** Re-sends the message of a turn that failed with a retryable error (spec F-2.7). */
  retry(turnId: string): number | null {
    const turn = this.#retryable.get(turnId)
    if (!turn) return null
    this.#retryable.delete(turnId)
    return this.enqueue(turn.msg, turn.content)
  }

  /** Releases the Claude Code process of an idle session; the next message resumes it. */
  hibernate(): boolean {
    const run = this.#run
    if (this.#state !== 'idle' || this.#turn || this.#queue.length > 0 || !run) return false
    this.#log.info({}, 'hibernating idle session')
    this.#endRun(run, null, 'interrupted')
    return true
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

  async setPermissionMode(mode: PermissionMode): Promise<void> {
    this.#data = { ...this.#data, permissionMode: mode }
    this.#emitChange()
    const run = this.#run
    if (run) await run.query.setPermissionMode(mode)
  }

  /** The SDK's canUseTool callback for this session (tech §7). Never rejects. */
  async requestPermission(
    toolName: string,
    input: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<PermissionResult> {
    const turn = this.#turn
    if (!turn) return { behavior: 'deny', message: DENIED_NO_TURN }
    const rule = permissionRuleFor(toolName, input)
    if (this.#data.allowRules.includes(rule)) {
      turn.log.info({ toolName, rule }, 'permission allowed by session rule')
      this.#recordDecision({ turnId: turn.id, toolName, rule, decision: 'by_rule', userId: null })
      return { behavior: 'allow', updatedInput: input }
    }
    const prompt = buildPermissionPrompt(
      toolName,
      input,
      this.#deps.approversFor(turn.msg.author.id),
    )
    this.#enterPermissionWait()
    safePush(turn.renderer, { type: 'permission_wait', tool: toolName }, turn.log)
    try {
      const answer = await withTimeout(
        (askSignal) => this.#deps.platform.ask(turn.msg.ref, prompt, askSignal),
        this.#deps.permissionTimeoutMs,
        { clock: this.#deps.clock, signal },
      )
      turn.log.info(
        { toolName, choice: answer.choiceId, userId: answer.userId },
        'permission answered',
      )
      const decision = isPermissionChoice(answer.choiceId) ? answer.choiceId : 'deny'
      this.#recordDecision({ turnId: turn.id, toolName, rule, decision, userId: answer.userId })
      if (decision === 'deny') {
        return { behavior: 'deny', message: DENIED_BY_USER }
      }
      if (answer.choiceId === 'allow_session' && !this.#data.allowRules.includes(rule)) {
        this.#data = { ...this.#data, allowRules: [...this.#data.allowRules, rule] }
        this.#emitChange()
      }
      return { behavior: 'allow', updatedInput: input }
    } catch (error) {
      const isTimeout = error instanceof AppError && error.code === 'TIMEOUT'
      turn.log.info({ toolName, err: error, isTimeout }, 'permission denied without an answer')
      this.#recordDecision({
        turnId: turn.id,
        toolName,
        rule,
        decision: isTimeout ? 'timeout' : 'deny',
        userId: null,
      })
      return { behavior: 'deny', message: isTimeout ? DENIED_TIMEOUT : DENIED_BY_USER }
    } finally {
      this.#leavePermissionWait()
    }
  }

  /** Sends a file from Claude to where the current turn was asked (spec F-9.4). */
  async sendFile(path: string, caption: string | undefined): Promise<SendFileResult> {
    const turn = this.#turn
    if (!turn) return { ok: false, reason: 'no_turn' }
    const checked = await this.#deps.checkSendable(path)
    if (!checked.ok) {
      turn.log.warn({ path, reason: checked.error }, 'file refused')
      return { ok: false, reason: checked.error }
    }
    const name = basename(checked.value)
    try {
      await this.#deps.platform.sendFile(turn.msg.ref, { path: checked.value, name }, caption)
      turn.log.info({ path: checked.value }, 'file sent')
      return { ok: true, path: checked.value }
    } catch (error) {
      turn.log.error({ err: error, path: checked.value }, 'sending file failed')
      return { ok: false, reason: 'platform_error' }
    }
  }

  /** Claude decided the current message needs no reply (skip_reply); false outside a turn. */
  skipReply(reason: string | undefined): boolean {
    const turn = this.#turn
    if (!turn) return false
    turn.isSkipped = true
    turn.log.info({ reason }, 'reply skipped by Claude')
    return true
  }

  /** Reads earlier messages where the current turn was asked (read_chat_history). */
  async readHistory(query: HistoryQuery): Promise<ReadHistoryResult> {
    const turn = this.#turn
    if (!turn) return { ok: false, reason: 'no_turn' }
    const platform = this.#deps.platform
    if (platform.readHistory === undefined) return { ok: false, reason: 'unsupported' }
    try {
      const messages = await platform.readHistory(turn.msg.ref, query)
      turn.log.info({ count: messages.length, before: query.beforeMessageId }, 'chat history read')
      return { ok: true, messages }
    } catch (error) {
      turn.log.error({ err: error }, 'reading chat history failed')
      return { ok: false, reason: 'platform_error' }
    }
  }

  /** Drops the agent context; queued messages continue in a fresh conversation. */
  reset(): void {
    const run = this.#run
    if (run) this.#endRun(run, null, 'interrupted')
    this.#data = { ...this.#data, agentSessionId: null, cwd: null, allowRules: [] }
    this.#costBaselineUsd = 0
    this.#emitChange()
  }

  /** Continues an earlier conversation here; the next message resumes it. */
  attach(conversation: AttachedConversation): void {
    const run = this.#run
    if (run) this.#endRun(run, null, 'interrupted')
    this.#data = { ...this.#data, ...conversation, allowRules: [] }
    this.#costBaselineUsd = 0
    this.#touch()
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
    const head = this.#queue[0]
    if (!head) {
      this.#deps.gate.release(this.key)
      return
    }
    if (!this.#deps.gate.tryAcquire(this.key, () => this.#startNextTurn())) {
      const queuePosition = this.#deps.gate.position(this.key)
      safePush(head.renderer, { type: 'ack', queuePosition }, this.#log)
      this.#log.info({ queuePosition }, 'waiting for a turn slot')
      return
    }
    const next = head
    this.#queue.shift()
    const turn: Turn = {
      id: next.id,
      msg: next.msg,
      content: next.content,
      renderer: next.renderer,
      startedAt: this.#deps.clock.now(),
      log: this.#log.child({ turnId: next.id }),
      isInterruptRequested: false,
      isTimedOut: false,
      isSkipped: false,
      hasRetriedStart: false,
      forceStop: null,
      stallTimer: null,
      timeoutTimer: null,
    }
    this.#turn = turn
    turn.timeoutTimer =
      this.#deps.turnTimeoutMs === UNLIMITED
        ? null
        : this.#deps.clock.setTimeout(() => this.#onTurnTimeout(turn), this.#deps.turnTimeoutMs)
    this.#armStallTimer(turn)
    safePush(turn.renderer, { type: 'ack' }, turn.log)
    turn.log.info(
      {
        blocks: typeof next.content === 'string' ? 1 : next.content.length,
        queued: this.#queue.length,
      },
      'turn started',
    )

    let run = this.#run
    if (run && this.#isContinuedElsewhere()) {
      turn.log.info({}, 'transcript continued elsewhere, resuming from it')
      this.#discardRun(run)
      run = null
      void this.#deps.platform
        .notify(this.ref, MESSAGES.continuedElsewhere)
        .catch((error: unknown) => {
          this.#log.warn({ err: error }, 'continued elsewhere notice failed')
        })
    }
    if (run) {
      this.#transition('running')
    } else {
      run = this.#startRun()
    }
    run?.input.push(toUserMessage(next.content))
  }

  /** Returns null when the agent could not be started (the turn is already failed). */
  #startRun(): Run | null {
    const input = new InputStream()
    let query: AgentQuery
    try {
      query = this.#deps.agent.start({ input, options: this.#deps.buildOptions(this.#data) })
    } catch (error) {
      this.#log.error({ err: error }, 'agent start failed')
      this.#failTurn('process_crash', MESSAGES.startFailed, true)
      this.#emitChange()
      this.#startNextTurn()
      return null
    }
    const run: Run = { query, input, translator: new SdkTranslator(), hasInit: false }
    this.#run = run
    this.#transition('starting')
    this.#emitChange()
    void this.#pump(run)
    return run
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
      this.#armStallTimer(turn)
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
    this.#seenMark = this.#deps.transcriptMark?.()
    if (this.#state === 'running' || this.#state === 'starting') this.#transition('idle')
    this.#emitChange()
    this.#startNextTurn()
  }

  #resultEvent(turn: Turn, result: TurnResult, durationMs: number, costUsd: number): RenderEvent {
    switch (result.kind) {
      case 'success':
        return turn.isSkipped
          ? { type: 'skipped' }
          : { type: 'done', durationMs, costUsd, model: this.#data.model }
      case 'max_turns':
        return errorEvent('max_turns', MESSAGES.maxTurns, false)
      case 'budget':
        return errorEvent('budget', MESSAGES.budget, false)
      case 'execution_error':
        if (turn.isTimedOut) return errorEvent('timeout', MESSAGES.turnTimeout, true)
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

  #isContinuedElsewhere(): boolean {
    if (this.#seenMark === undefined || this.#deps.transcriptMark === undefined) return false
    return this.#deps.transcriptMark() !== this.#seenMark
  }

  /** Closes an idle process so the next start resumes from the transcript. */
  #discardRun(run: Run): void {
    this.#run = null
    this.#seenMark = undefined
    this.#pendingPermissions = 0
    run.input.close()
    closeQuietly(run.query, this.#log)
    this.#costBaselineUsd = 0
    this.#transition('cold')
  }

  #endRun(run: Run, error: unknown, kind: 'process_crash' | 'interrupted'): void {
    this.#run = null
    this.#seenMark = undefined
    this.#pendingPermissions = 0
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
    const turn = this.#turn
    if (turn && !run.hasInit && !isInterrupt && !turn.hasRetriedStart) {
      // Exited before system/init: retry the start once (tech §5.6).
      turn.hasRetriedStart = true
      turn.log.warn({}, 'agent exited before init, retrying once')
      this.#costBaselineUsd = 0
      if (this.#state !== 'cold') this.#transition('cold')
      this.#emitChange()
      this.#startRun()?.input.push(toUserMessage(turn.content))
      return
    }
    if (turn?.isTimedOut) {
      this.#failTurn('timeout', MESSAGES.turnTimeout, true)
    } else if (isInterrupt) {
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
    turn.stallTimer?.[Symbol.dispose]()
    turn.timeoutTimer?.[Symbol.dispose]()
    if (event.type === 'error' && event.retryable) this.#rememberRetryable(turn)
    safePush(turn.renderer, event, turn.log)
    closeRenderer(turn.renderer, turn.log)
    const durationMs = this.#deps.clock.now() - turn.startedAt
    const outcome = event.type === 'error' ? event.kind : 'done'
    turn.log.info(
      { outcome: event.type === 'skipped' ? 'skipped' : outcome, durationMs, costUsd },
      'turn finished',
    )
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
    this.#deps.gate.release(this.key)
  }

  #rememberRetryable(turn: Turn): void {
    this.#retryable.set(turn.id, { msg: turn.msg, content: turn.content })
    for (const id of this.#retryable.keys()) {
      if (this.#retryable.size <= MAX_RETRYABLE_TURNS) break
      this.#retryable.delete(id)
    }
  }

  #armStallTimer(turn: Turn): void {
    turn.stallTimer?.[Symbol.dispose]()
    turn.stallTimer = null
    if (this.#state === 'waiting_permission' || this.#deps.stallWarningMs === UNLIMITED) return
    turn.stallTimer = this.#deps.clock.setTimeout(() => {
      if (this.#turn !== turn) return
      turn.log.warn({ stallWarningMs: this.#deps.stallWarningMs }, 'turn stalled')
      safePush(turn.renderer, { type: 'stalled', sinceMs: this.#deps.stallWarningMs }, turn.log)
    }, this.#deps.stallWarningMs)
  }

  #onTurnTimeout(turn: Turn): void {
    if (this.#turn !== turn) return
    turn.isTimedOut = true
    turn.log.warn({ turnTimeoutMs: this.#deps.turnTimeoutMs }, 'turn timed out, interrupting')
    void this.interrupt({ clearQueue: false })
  }

  #cancelQueue(): void {
    const cancelled = this.#queue
    this.#queue = []
    if (!this.#turn) this.#deps.gate.cancel(this.key)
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

  #recordDecision(record: PermissionDecisionRecord): void {
    try {
      this.#deps.onPermissionDecision?.(record)
    } catch (error) {
      this.#log.error({ err: error }, 'recording permission decision failed')
    }
  }

  #enterPermissionWait(): void {
    this.#pendingPermissions += 1
    this.#turn?.stallTimer?.[Symbol.dispose]()
    if (this.#state === 'running') {
      this.#transition('waiting_permission')
      this.#emitChange()
    }
  }

  #leavePermissionWait(): void {
    this.#pendingPermissions = Math.max(0, this.#pendingPermissions - 1)
    if (this.#pendingPermissions === 0 && this.#state === 'waiting_permission') {
      this.#transition('running')
      this.#emitChange()
      if (this.#turn) this.#armStallTimer(this.#turn)
    }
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
