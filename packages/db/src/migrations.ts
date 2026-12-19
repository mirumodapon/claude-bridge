import type BetterSqlite3 from 'better-sqlite3'

export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE sessions (
    key TEXT PRIMARY KEY NOT NULL,
    platform TEXT NOT NULL,
    scope_key TEXT NOT NULL,
    ref_json TEXT NOT NULL,
    agent_session_id TEXT,
    model TEXT NOT NULL,
    cwd TEXT,
    permission_mode TEXT NOT NULL,
    allow_rules_json TEXT NOT NULL,
    state TEXT NOT NULL,
    title TEXT,
    created_at INTEGER NOT NULL,
    last_activity_at INTEGER NOT NULL,
    total_cost_usd REAL NOT NULL DEFAULT 0
  );
  CREATE INDEX sessions_scope_key_idx ON sessions (scope_key);

  CREATE TABLE scopes (
    scope_key TEXT PRIMARY KEY NOT NULL,
    enabled INTEGER NOT NULL,
    require_mention INTEGER NOT NULL,
    allow_from_json TEXT NOT NULL,
    admins_json TEXT NOT NULL,
    cwd TEXT,
    allowed_tools_json TEXT,
    system_prompt TEXT,
    default_model TEXT,
    load_project_settings INTEGER
  );

  CREATE TABLE access (
    id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
    dm_policy TEXT NOT NULL,
    dm_allow_from_json TEXT NOT NULL
  );

  CREATE TABLE pairing_codes (
    code TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL,
    dm_ref_json TEXT NOT NULL,
    replies INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE turns (
    id INTEGER PRIMARY KEY NOT NULL,
    session_key TEXT NOT NULL,
    user_id TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    duration_ms INTEGER NOT NULL,
    outcome TEXT NOT NULL,
    cost_usd REAL,
    model TEXT NOT NULL
  );
  CREATE INDEX turns_started_at_idx ON turns (started_at);

  CREATE TABLE audit_log (
    id INTEGER PRIMARY KEY NOT NULL,
    at INTEGER NOT NULL,
    actor_id TEXT NOT NULL,
    action TEXT NOT NULL,
    detail_json TEXT NOT NULL
  );
  `,
  // 2: every Claude Code conversation a channel has had, for /session list, assign and delete.
  `
  CREATE TABLE conversations (
    id TEXT PRIMARY KEY NOT NULL,
    platform TEXT NOT NULL,
    space_id TEXT NOT NULL,
    origin_key TEXT NOT NULL,
    title TEXT,
    cwd TEXT,
    model TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    last_activity_at INTEGER NOT NULL
  );
  CREATE INDEX conversations_space_idx ON conversations (platform, space_id);

  INSERT INTO conversations
  SELECT
    s.agent_session_id,
    s.platform,
    json_extract(s.ref_json, '$.spaceId'),
    s.key,
    NULLIF(s.title, ''),
    COALESCE(s.cwd, sc.cwd),
    s.model,
    s.created_at,
    s.last_activity_at
  FROM sessions s
  LEFT JOIN scopes sc ON sc.scope_key = s.scope_key
  WHERE s.agent_session_id IS NOT NULL;
  `,
  // 3: whether a channel answers other bots and apps.
  `
  ALTER TABLE scopes ADD COLUMN allow_bots INTEGER NOT NULL DEFAULT 0;
  `,
  // 4: whether Claude may use Claude Code's auto-memory here; null follows defaults.memory.
  `
  ALTER TABLE scopes ADD COLUMN memory INTEGER;
  `,
  // 5: whether replies end with the done line; null follows defaults.footer.
  `
  ALTER TABLE scopes ADD COLUMN show_footer INTEGER;
  `,
  // 6: bot messages answered in a row before waiting for a person; null follows the default.
  `
  ALTER TABLE scopes ADD COLUMN bot_message_limit INTEGER;
  `,
  // 7: people the bot ignores everywhere (/ban).
  `
  CREATE TABLE bans (
    user_id TEXT PRIMARY KEY NOT NULL,
    banned_by TEXT NOT NULL,
    banned_at INTEGER NOT NULL
  );
  `,
  // 8: scheduled tasks and reminders per chat; next_run_at is null while paused.
  `
  CREATE TABLE tasks (
    id TEXT PRIMARY KEY NOT NULL,
    scope_key TEXT NOT NULL,
    ref_json TEXT NOT NULL,
    kind TEXT NOT NULL,
    cron TEXT,
    prompt TEXT NOT NULL,
    created_by TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    next_run_at INTEGER,
    last_run_at INTEGER
  );
  CREATE INDEX tasks_scope_key_idx ON tasks (scope_key);
  CREATE INDEX tasks_next_run_at_idx ON tasks (next_run_at);
  `,
  // 9: whether Claude may read the chat's earlier messages; null follows defaults.chatHistory.
  `
  ALTER TABLE scopes ADD COLUMN chat_history INTEGER;
  `,
  // 10: one row while an owner has paused the bot everywhere (/coffee pause).
  `
  CREATE TABLE pause (
    id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
    paused_by TEXT NOT NULL,
    paused_at INTEGER NOT NULL
  );
  `,
  // 11: how replies appear (live, final, quiet); null follows defaults.replyStyle.
  `
  ALTER TABLE scopes ADD COLUMN reply_style TEXT;
  `,
  // 12: whether Claude may leave a message unanswered; null follows defaults.skipReply.
  `
  ALTER TABLE scopes ADD COLUMN skip_reply INTEGER;
  `,
]

/** Applies pending migrations in one transaction; a no-op when the schema is current. */
export function migrate(sqlite: BetterSqlite3.Database): void {
  const current = readUserVersion(sqlite)
  if (current > MIGRATIONS.length) {
    throw new Error(
      `database schema version ${current} is newer than this build supports (${MIGRATIONS.length})`,
    )
  }
  const pending = MIGRATIONS.slice(current)
  if (pending.length === 0) {
    return
  }
  sqlite.transaction(() => {
    for (const sql of pending) {
      sqlite.exec(sql)
    }
    sqlite.pragma(`user_version = ${MIGRATIONS.length}`)
  })()
}

export function readUserVersion(sqlite: BetterSqlite3.Database): number {
  const version: unknown = sqlite.pragma('user_version', { simple: true })
  if (typeof version !== 'number') {
    throw new Error(`unexpected PRAGMA user_version result: ${String(version)}`)
  }
  return version
}
