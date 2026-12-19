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
  /** Whether other bots and apps may talk to Claude here, by mention or reply only. */
  readonly allowBots: boolean
  /** Claude Code auto-memory on or off; null follows `defaults.memory`. */
  readonly memory: boolean | null
  /** Whether replies end with `✅ 完成 · 5 秒 · $0.04`; null follows `defaults.footer`. */
  readonly showFooter: boolean | null
  /** How replies appear; null follows `defaults.replyStyle`. */
  readonly replyStyle: StoredReplyStyle | null
  /** Bot messages answered in a row before waiting for a person; null follows `defaults.botMessagesInARow`. */
  readonly botMessageLimit: number | null
  /** Whether Claude may read the chat's earlier messages; null follows `defaults.chatHistory`. */
  readonly chatHistory: boolean | null
  /** Whether Claude may leave a message unanswered; null follows `defaults.skipReply`. */
  readonly skipReply: boolean | null
  readonly allowFrom: readonly string[]
  readonly admins: readonly string[]
  readonly cwd: string | null
  readonly allowedTools: readonly string[] | null
  readonly systemPrompt: string | null
  readonly defaultModel: string | null
  readonly loadProjectSettings: boolean | null
}

export type StoredReplyStyle = 'live' | 'final' | 'quiet'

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
  /** The channel session currently holding this Claude Code conversation, if any. */
  findByAgentSessionId(agentSessionId: string): SessionRecord | undefined
}

/** One Claude Code conversation (agent session), kept after /new so it can be listed and resumed. */
export interface ConversationRecord {
  /** The Claude Code session id. */
  readonly id: string
  readonly platform: StoredPlatform
  readonly spaceId: string
  /** Session key of the channel where the conversation started. */
  readonly originKey: string
  readonly title: string | null
  /** Directory Claude Code ran in; null for chat-only (the sandbox). Resuming needs the same one. */
  readonly cwd: string | null
  readonly model: string
  readonly createdAt: number
  readonly lastActivityAt: number
}

export interface ConversationFilter {
  readonly platform?: StoredPlatform
  readonly spaceId?: string
}

export interface ConversationRepository {
  get(id: string): ConversationRecord | undefined
  /** Inserts, or updates title, cwd, model and last activity (origin and creation time stay). */
  upsert(record: ConversationRecord): void
  /** Most recently active first. */
  list(filter: ConversationFilter, limit: number): readonly ConversationRecord[]
  count(filter: ConversationFilter): number
  /** Conversations whose id starts with `prefix` (at most 10). */
  findByPrefix(prefix: string): readonly ConversationRecord[]
  /** Conversations last active before `time` (epoch ms), oldest first. */
  idleBefore(time: number): readonly ConversationRecord[]
  delete(id: string): void
}

export interface ScopeRepository {
  get(scopeKey: string): ScopeRecord | undefined
  upsert(record: ScopeRecord): void
  list(): readonly ScopeRecord[]
}

export type StoredTaskKind = 'schedule' | 'reminder'

export interface TaskRecord {
  readonly id: string
  readonly scopeKey: string
  /** Where results are posted: the chat the task was created in. */
  readonly ref: StoredRef
  readonly kind: StoredTaskKind
  /** Cron pattern of a schedule; null for a reminder. */
  readonly cron: string | null
  readonly prompt: string
  readonly createdBy: string
  readonly createdAt: number
  /** Null while a schedule is paused (or after a reminder ran). */
  readonly nextRunAt: number | null
  readonly lastRunAt: number | null
}

export interface TaskRepository {
  get(id: string): TaskRecord | undefined
  /** Oldest first. */
  listByScope(scopeKey: string): readonly TaskRecord[]
  /** Tasks whose next run is at or before `time`, soonest first. */
  due(time: number): readonly TaskRecord[]
  upsert(record: TaskRecord): void
  /** False when there was no such task. */
  delete(id: string): boolean
}

export interface BanRecord {
  readonly userId: string
  readonly bannedBy: string
  readonly bannedAt: number
}

export interface BanRepository {
  /** Oldest first. */
  list(): readonly BanRecord[]
  has(userId: string): boolean
  /** Keeps the first ban of a user. */
  add(record: BanRecord): void
  /** False when the user was not banned. */
  remove(userId: string): boolean
}

export interface PauseRecord {
  readonly pausedBy: string
  readonly pausedAt: number
}

/** Whether an owner has paused the bot everywhere. */
export interface PauseRepository {
  /** Undefined while the bot is not paused. */
  get(): PauseRecord | undefined
  /** Keeps the first pause while one is in place. */
  set(record: PauseRecord): void
  /** False when the bot was not paused. */
  clear(): boolean
}

export interface AccessRepository {
  get(): AccessRecord | undefined
  save(record: AccessRecord): void
}

export interface TurnRepository {
  insert(turn: TurnRecord): void
  totalCostSince(sinceMs: number): number
  summarySince(sinceMs: number): UsageSummary
}

export interface AuditRepository {
  insert(entry: AuditEntry): void
  /** Newest first. */
  list(limit: number): readonly AuditEntry[]
}

export interface PairingRecord {
  readonly code: string
  readonly userId: string
  /** Where to tell the user that pairing succeeded. */
  readonly dmRef: StoredRef
  /** How many times the code was shown to the user (spec F-8.6: at most 2). */
  readonly replies: number
  readonly expiresAt: number
}

export interface PairingRepository {
  get(code: string): PairingRecord | undefined
  findByUser(userId: string): PairingRecord | undefined
  /** Codes not yet expired at `now`, oldest expiry first. */
  listActive(now: number): readonly PairingRecord[]
  save(record: PairingRecord): void
  delete(code: string): void
  /** Returns how many expired codes were removed. */
  deleteExpired(now: number): number
}

export interface UsageSummary {
  readonly costUsd: number
  readonly turns: number
}

export interface Database {
  readonly sessions: SessionRepository
  readonly conversations: ConversationRepository
  readonly scopes: ScopeRepository
  readonly access: AccessRepository
  readonly bans: BanRepository
  readonly pause: PauseRepository
  readonly tasks: TaskRepository
  readonly turns: TurnRepository
  readonly audit: AuditRepository
  readonly pairing: PairingRepository
  close(): void
}
