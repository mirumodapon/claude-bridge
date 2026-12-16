export type StoredPlatform = 'discord' | 'slack' | 'telegram'

export interface StoredRef {
  readonly platform: StoredPlatform
  readonly spaceId: string
  readonly channelId: string
  readonly threadId?: string
}

export type StoredSessionState = 'cold' | 'starting' | 'idle' | 'running' | 'waiting_permission'

export interface SessionRecord {
  readonly key: string
  readonly platform: StoredPlatform
  readonly scopeKey: string
  readonly ref: StoredRef
  readonly agentSessionId: string | null
  readonly model: string
  readonly cwd: string | null
  readonly permissionMode: string
  readonly allowRules: readonly string[]
  readonly state: StoredSessionState
  readonly title: string | null
  readonly createdAt: number
  readonly lastActivityAt: number
  readonly totalCostUsd: number
}

export interface ScopeRecord {
  readonly scopeKey: string
  readonly enabled: boolean
  readonly requireMention: boolean
  readonly allowFrom: readonly string[]
  readonly admins: readonly string[]
  readonly cwd: string | null
  readonly allowedTools: readonly string[] | null
  readonly systemPrompt: string | null
  readonly defaultModel: string | null
  readonly loadProjectSettings: boolean | null
}

export type StoredDmPolicy = 'pairing' | 'allowlist' | 'disabled'

export interface AccessRecord {
  readonly dmPolicy: StoredDmPolicy
  readonly dmAllowFrom: readonly string[]
}

export interface TurnRecord {
  readonly sessionKey: string
  readonly userId: string
  readonly startedAt: number
  readonly durationMs: number
  readonly outcome: string
  readonly costUsd: number | null
  readonly model: string
}

export interface AuditEntry {
  readonly at: number
  readonly actorId: string
  readonly action: string
  readonly detail: unknown
}

export interface SessionRepository {
  get(key: string): SessionRecord | undefined
  upsert(record: SessionRecord): void
  listByScope(scopeKey: string): readonly SessionRecord[]
  /** Sets every non-cold session to cold and returns them as they were before. */
  resetActiveStates(): readonly SessionRecord[]
  delete(key: string): void
}

export interface ScopeRepository {
  get(scopeKey: string): ScopeRecord | undefined
  upsert(record: ScopeRecord): void
  list(): readonly ScopeRecord[]
}

export interface AccessRepository {
  get(): AccessRecord | undefined
  save(record: AccessRecord): void
}

export interface TurnRepository {
  insert(turn: TurnRecord): void
  totalCostSince(sinceMs: number): number
}

export interface AuditRepository {
  insert(entry: AuditEntry): void
  /** Newest first. */
  list(limit: number): readonly AuditEntry[]
}

export interface Database {
  readonly sessions: SessionRepository
  readonly scopes: ScopeRepository
  readonly access: AccessRepository
  readonly turns: TurnRepository
  readonly audit: AuditRepository
  close(): void
}
