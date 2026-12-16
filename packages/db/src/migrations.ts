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
