import type { PermissionMode } from '@anthropic-ai/claude-agent-sdk'
import type { Config } from '@repo/config'
import type { Database, SessionRecord } from '@repo/db'
import { z } from 'zod'

import type { AgentFactory } from '../agent/factory.js'
import { buildQueryOptions } from '../agent/options.js'
import { DENIED_NO_TURN } from '../agent/permission.js'
import { type ConversationRef, scopeKey, sessionKey } from '../platform.js'
import type { Clock } from '../shared/clock.js'
import type { IdGenerator } from '../shared/ids.js'
import type { Logger } from '../shared/logger.js'
import { type RendererFactory, Session, type SessionData, type SessionSnapshot } from './session.js'

const INTERRUPT_GRACE_MS = 10_000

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
  readonly platformFor: (ref: ConversationRef) => RendererFactory
}

export const channelRef = (ref: ConversationRef): ConversationRef => ({
  platform: ref.platform,
  spaceId: ref.spaceId,
  channelId: ref.channelId,
})

export class SessionManager {
  readonly #deps: SessionManagerDeps
  readonly #sessions = new Map<string, Session>()

  constructor(deps: SessionManagerDeps) {
    this.#deps = deps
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
      permissionTimeoutMs: config.limits.permissionTimeoutMs,
      approversFor: (initiatorId) => {
        const admins = db.scopes.get(scopeKey(data.ref))?.admins ?? []
        return [...new Set([initiatorId, ...admins, ...config.owners])]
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
        }),
      onChange: (snapshot) => this.#persist(snapshot),
      onTurnFinished: (turn) =>
        db.turns.insert({
          sessionKey: turn.sessionKey,
          userId: turn.userId,
          startedAt: turn.startedAt,
          durationMs: turn.durationMs,
          outcome: turn.outcome,
          costUsd: turn.costUsd,
          model: turn.model,
        }),
    })
    holder.session = session
    return session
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
    this.#deps.db.sessions.upsert({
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
