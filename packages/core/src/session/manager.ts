import { join } from 'node:path'

import { createSdkMcpServer, type PermissionMode, tool } from '@anthropic-ai/claude-agent-sdk'
import type { Config } from '@repo/config'
import type { ConversationRecord, Database, SessionRecord } from '@repo/db'
import { z } from 'zod'

import { projectDirFor } from '../agent/claude-home.js'
import type { AgentFactory } from '../agent/factory.js'
import { BRIDGE_SERVER_NAME, buildQueryOptions, workingDirectoryOf } from '../agent/options.js'
import { DENIED_NO_TURN } from '../agent/permission.js'
import { type ConversationRef, scopeKey, sessionKey } from '../platform.js'
import type { Clock } from '../shared/clock.js'
import type { IdGenerator } from '../shared/ids.js'
import type { Logger } from '../shared/logger.js'
import {
  type RendererFactory,
  Session,
  type SessionData,
  type SessionDeps,
  type SessionSnapshot,
} from './session.js'
import { TurnGate } from './turn-gate.js'

const INTERRUPT_GRACE_MS = 10_000
const SWEEP_INTERVAL_MS = 60_000
const DAY_MS = 24 * 60 * 60 * 1000

const PermissionModeSchema = z.enum([
  'default',
  'acceptEdits',
  'bypassPermissions',
  'plan',
  'dontAsk',
  'auto',
])

export interface SessionManagerDeps {
  readonly config: Config
  readonly db: Database
  readonly agent: AgentFactory
  readonly clock: Clock
  readonly ids: IdGenerator
  readonly logger: Logger
  readonly checkSendable: SessionDeps['checkSendable']
  readonly platformFor: (ref: ConversationRef) => RendererFactory
  /** Lets `claude --resume` list a transcript (defaults.showInClaudeResume). */
  readonly markForResume?: (transcriptPath: string) => Promise<boolean>
  /** Reads the last conversation entry of a transcript (see Session's transcriptMark). */
  readonly readTranscriptMark?: (transcriptPath: string) => string | null
}

export type AssignResult =
  | { readonly kind: 'assigned'; readonly movedFrom: ConversationRef | null }
  | { readonly kind: 'already_here' }
  | { readonly kind: 'busy'; readonly ref: ConversationRef }

export type ReleaseResult =
  | { readonly kind: 'released'; readonly from: ConversationRef | null }
  | { readonly kind: 'busy'; readonly ref: ConversationRef }

/** A session running or waiting to run a turn is neither moved nor emptied. */
const isOccupied = (session: Session): boolean => session.isBusy || session.queueLength > 0

export const channelRef = (ref: ConversationRef): ConversationRef => ({
  platform: ref.platform,
  spaceId: ref.spaceId,
  channelId: ref.channelId,
})

const SEND_FILE_DESCRIPTION =
  'Send a file from the working directory to the chat as an attachment, for example a generated report, image or patch. The bot refuses its own configuration, database and secret files.'

function bridgeServerFor(holder: { session?: Session }): ReturnType<typeof createSdkMcpServer> {
  return createSdkMcpServer({
    name: BRIDGE_SERVER_NAME,
    version: '1.0.0',
    tools: [
      tool(
        'send_file',
        SEND_FILE_DESCRIPTION,
        {
          path: z.string().min(1).describe('Absolute path of the file to send'),
          caption: z.string().max(1000).optional().describe('Short message shown with the file'),
        },
        async (args) => {
          const result = holder.session
            ? await holder.session.sendFile(args.path, args.caption)
            : ({ ok: false, reason: 'no_turn' } as const)
          return result.ok
            ? { content: [{ type: 'text', text: `Sent ${result.path} to the chat.` }] }
            : { content: [{ type: 'text', text: `Not sent: ${result.reason}.` }], isError: true }
        },
      ),
    ],
  })
}

export class SessionManager {
  readonly #deps: SessionManagerDeps
  readonly #sessions = new Map<string, Session>()
  readonly #gate: TurnGate

  constructor(deps: SessionManagerDeps) {
    this.#deps = deps
    this.#gate = new TurnGate(deps.config.limits.maxConcurrentTurns)
  }

  get runningTurns(): number {
    return this.#gate.runningCount
  }

  get waitingSessions(): number {
    return this.#gate.waitingCount
  }

  /** Starts the periodic idle sweep (tech §5.5); dispose the result to stop it. */
  startSweeper(): Disposable {
    return this.#deps.clock.setInterval(() => this.sweep(), SWEEP_INTERVAL_MS)
  }

  /** Hibernates idle sessions past idleTimeoutMs, then the least recently used beyond maxWarmSessions. */
  sweep(): number {
    const { idleTimeoutMs, maxWarmSessions } = this.#deps.config.limits
    const now = this.#deps.clock.now()
    let hibernated = 0
    for (const session of this.#sessions.values()) {
      const snapshot = session.snapshot()
      if (snapshot.state === 'idle' && now - snapshot.lastActivityAt >= idleTimeoutMs) {
        if (session.hibernate()) hibernated += 1
      }
    }
    this.expireConversations()
    return hibernated + this.#enforceWarmLimit(maxWarmSessions)
  }

  /**
   * Forgets conversations idle longer than `limits.sessionRetentionDays`; a channel holding one
   * starts afresh. Conversations in use are left for a later sweep. Transcripts stay on disk for
   * Claude Code's own cleanup.
   */
  expireConversations(): number {
    const { config, db, clock, logger } = this.#deps
    const days = config.limits.sessionRetentionDays
    if (days === 0) return 0
    let expired = 0
    for (const conversation of db.conversations.idleBefore(clock.now() - days * DAY_MS)) {
      const result = this.release(conversation.id)
      if (result.kind !== 'released') continue
      expired += 1
      logger.info({ conversationId: conversation.id, days }, 'idle conversation expired')
    }
    return expired
  }

  #enforceWarmLimit(limit: number): number {
    const warm = [...this.#sessions.values()].filter((s) => s.state !== 'cold')
    let excess = warm.length - limit
    if (excess <= 0) return 0
    const idle = warm
      .filter((s) => s.state === 'idle')
      .toSorted((a, b) => a.snapshot().lastActivityAt - b.snapshot().lastActivityAt)
    let hibernated = 0
    for (const session of idle) {
      if (excess <= 0) break
      if (session.hibernate()) {
        hibernated += 1
        excess -= 1
      }
    }
    return hibernated
  }

  get(ref: ConversationRef): Session {
    const key = sessionKey(ref)
    const existing = this.#sessions.get(key)
    if (existing) return existing
    const record = this.#deps.db.sessions.get(key)
    const data = record ? this.#fromRecord(record) : this.#newData(ref)
    const session = this.#create(data)
    this.#sessions.set(key, session)
    if (!record) this.#persist(session.snapshot())
    return session
  }

  find(key: string): Session | undefined {
    return this.#sessions.get(key)
  }

  loaded(): readonly Session[] {
    return [...this.#sessions.values()]
  }

  /** Marks sessions left active by a previous process as cold and returns them. */
  recoverAfterRestart(): readonly SessionRecord[] {
    return this.#deps.db.sessions.resetActiveStates()
  }

  /** The channel session holding this Claude Code conversation, loading it if needed. */
  holderOf(agentSessionId: string): Session | undefined {
    for (const session of this.#sessions.values()) {
      if (session.snapshot().agentSessionId === agentSessionId) return session
    }
    const record = this.#deps.db.sessions.findByAgentSessionId(agentSessionId)
    // A loaded session is authoritative: its stored row may lag behind only if persisting failed.
    if (!record || this.#sessions.has(record.key)) return undefined
    return this.get(record.ref)
  }

  /**
   * Moves a conversation into the channel at `ref`; the channel it leaves starts afresh.
   * `cwd` is the directory override the conversation needs (null when the channel's own fits).
   */
  assign(ref: ConversationRef, conversation: ConversationRecord, cwd: string | null): AssignResult {
    const target = this.get(ref)
    const holder = this.holderOf(conversation.id)
    if (holder === target) return { kind: 'already_here' }
    if (isOccupied(target)) return { kind: 'busy', ref: target.ref }
    if (holder && isOccupied(holder)) return { kind: 'busy', ref: holder.ref }
    holder?.reset()
    target.attach({
      agentSessionId: conversation.id,
      cwd,
      title: conversation.title,
      model: conversation.model,
    })
    return { kind: 'assigned', movedFrom: holder?.ref ?? null }
  }

  /** Forgets a conversation; the channel holding it starts afresh. */
  release(agentSessionId: string): ReleaseResult {
    const holder = this.holderOf(agentSessionId)
    if (holder && isOccupied(holder)) return { kind: 'busy', ref: holder.ref }
    holder?.reset()
    this.#deps.db.conversations.delete(agentSessionId)
    return { kind: 'released', from: holder?.ref ?? null }
  }

  disposeAll(): void {
    for (const session of this.#sessions.values()) session.dispose()
  }

  #create(data: SessionData): Session {
    const { config, db, agent, clock, ids, logger, platformFor } = this.#deps
    const holder: { session?: Session } = {}
    const session = new Session(data, {
      agent,
      platform: platformFor(data.ref),
      clock,
      ids,
      logger,
      interruptGraceMs: INTERRUPT_GRACE_MS,
      stallWarningMs: config.limits.stallWarningMs,
      turnTimeoutMs: config.limits.turnTimeoutMs,
      gate: this.#gate,
      permissionTimeoutMs: config.limits.permissionTimeoutMs,
      checkSendable: this.#deps.checkSendable,
      showFooter: () => db.scopes.get(scopeKey(data.ref))?.showFooter ?? config.defaults.footer,
      approversFor: (initiatorId) => {
        const admins = db.scopes.get(scopeKey(data.ref))?.admins ?? []
        const approvers = [...new Set([initiatorId, ...admins, ...config.owners])]
        return approvers.filter((id) => config.owners.includes(id) || !db.bans.has(id))
      },
      buildOptions: (current) =>
        buildQueryOptions({
          config,
          scope: db.scopes.get(scopeKey(current.ref)),
          session: current,
          canUseTool: (toolName, input, options) =>
            holder.session
              ? holder.session.requestPermission(toolName, input, options.signal)
              : Promise.resolve({ behavior: 'deny', message: DENIED_NO_TURN }),
          bridgeServer: bridgeServerFor(holder),
        }),
      onChange: (snapshot) => {
        this.#persist(snapshot)
        if (snapshot.state === 'starting') {
          this.#enforceWarmLimit(this.#deps.config.limits.maxWarmSessions)
        }
      },
      onPermissionDecision: (record) =>
        db.audit.insert({
          at: clock.now(),
          actorId: record.userId ?? 'system',
          action: `permission:${record.decision}`,
          detail: {
            sessionKey: data.key,
            turnId: record.turnId,
            toolName: record.toolName,
            rule: record.rule,
          },
        }),
      transcriptMark: () => this.#transcriptMark(session),
      onTurnFinished: (turn) => {
        this.#markForResume(session)
        db.turns.insert({
          sessionKey: turn.sessionKey,
          userId: turn.userId,
          startedAt: turn.startedAt,
          durationMs: turn.durationMs,
          outcome: turn.outcome,
          costUsd: turn.costUsd,
          model: turn.model,
        })
      },
    })
    holder.session = session
    return session
  }

  /** Where Claude Code keeps the transcript of a session, or null before its first turn. */
  #transcriptPath(snapshot: SessionData): string | null {
    const { config, db } = this.#deps
    if (snapshot.agentSessionId === null) return null
    const cwd =
      workingDirectoryOf(snapshot, db.scopes.get(scopeKey(snapshot.ref))) ?? config.chatSandboxDir
    return join(projectDirFor(config.claudeDir, cwd), `${snapshot.agentSessionId}.jsonl`)
  }

  #transcriptMark(session: Session): string | null {
    const read = this.#deps.readTranscriptMark
    const path = this.#transcriptPath(session.snapshot())
    return read === undefined || path === null ? null : read(path)
  }

  #markForResume(session: Session): void {
    const { config, logger, markForResume } = this.#deps
    if (!config.defaults.showInClaudeResume || markForResume === undefined) return
    const path = this.#transcriptPath(session.snapshot())
    if (path === null) return
    markForResume(path).catch((error: unknown) => {
      logger.warn({ err: error, path }, 'marking the transcript for claude --resume failed')
    })
  }

  #newData(ref: ConversationRef): SessionData {
    const channel = channelRef(ref)
    const scope = this.#deps.db.scopes.get(scopeKey(channel))
    const now = this.#deps.clock.now()
    return {
      key: sessionKey(channel),
      ref: channel,
      agentSessionId: null,
      model: scope?.defaultModel ?? this.#deps.config.defaults.model,
      cwd: null,
      permissionMode: this.#deps.config.defaults.permissionMode,
      allowRules: [],
      title: null,
      createdAt: now,
      lastActivityAt: now,
      totalCostUsd: 0,
    }
  }

  #fromRecord(record: SessionRecord): SessionData {
    const mode = PermissionModeSchema.safeParse(record.permissionMode)
    const permissionMode: PermissionMode = mode.success
      ? mode.data
      : this.#deps.config.defaults.permissionMode
    return {
      key: record.key,
      ref: channelRef(record.ref),
      agentSessionId: record.agentSessionId,
      model: record.model,
      cwd: record.cwd,
      permissionMode,
      allowRules: record.allowRules,
      title: record.title,
      createdAt: record.createdAt,
      lastActivityAt: record.lastActivityAt,
      totalCostUsd: record.totalCostUsd,
    }
  }

  #persist(snapshot: SessionSnapshot): void {
    const { db, clock } = this.#deps
    if (snapshot.agentSessionId !== null) {
      db.conversations.upsert({
        id: snapshot.agentSessionId,
        platform: snapshot.ref.platform,
        spaceId: snapshot.ref.spaceId,
        originKey: snapshot.key,
        title: snapshot.title || null,
        cwd: workingDirectoryOf(snapshot, db.scopes.get(scopeKey(snapshot.ref))),
        model: snapshot.model,
        createdAt: clock.now(),
        lastActivityAt: snapshot.lastActivityAt,
      })
    }
    db.sessions.upsert({
      key: snapshot.key,
      platform: snapshot.ref.platform,
      scopeKey: scopeKey(snapshot.ref),
      ref: snapshot.ref,
      agentSessionId: snapshot.agentSessionId,
      model: snapshot.model,
      cwd: snapshot.cwd,
      permissionMode: snapshot.permissionMode,
      allowRules: snapshot.allowRules,
      state: snapshot.state,
      title: snapshot.title,
      createdAt: snapshot.createdAt,
      lastActivityAt: snapshot.lastActivityAt,
      totalCostUsd: snapshot.totalCostUsd,
    })
  }
}
