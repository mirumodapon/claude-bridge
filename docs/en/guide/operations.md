# Operations

## Running with systemd

See [Running with systemd](./systemd): an install script registers the bot as a service that runs as its own account, `claude-bridge`. You can also run it as a user service under your own account.

## Stopping and restarting

When the bot receives a stop signal (`Ctrl+C`, `systemctl stop`, `docker compose stop`), it:

1. Stops accepting new messages
2. Gives running turns up to 30 more seconds
3. Interrupts any remaining turns and closes the database

After a restart, the bot posts a notice in each channel whose turn was interrupted. Each channel's conversation continues automatically; nothing needs to start over.

Changes to `.env` take effect only after a restart. Changes to `config.yaml` can be applied with [`/coffee reload`](#reloading-the-config-file) without a restart. Settings changed with commands (`/coffee channel`, `/coffee cwd`, `/coffee model` and so on) take effect immediately.

## Reloading the config file

After editing `config.yaml`, an Owner can run `/coffee reload` to have the bot read it again without restarting:

- If the file has errors (broken YAML or invalid values), **none of it is applied**. The reply lists what's wrong, and the bot keeps its current settings
- On success, the reply lists the settings that were applied, such as `defaults.footer` or `owners`
- The settings below are fixed at startup, so changing them still **requires a restart**. `reload` keeps their current values and lists them in the reply:

| Setting | Why |
|---|---|
| `adapters`, tokens in `.env` | Platform connections are made at startup |
| `chatSandboxDir`, the data directory, `CLAUDE_CONFIG_DIR` | Directories created and used at startup |
| `commands.name` | Commands are registered with each platform at startup |
| `scheduler` | The scheduler is created at startup |
| `defaults.linkPreviews`, `limits.doneMentionThresholdMs` | Set when the platform connections are made |
| `limits.maxConcurrentTurns` | The limit on simultaneous turns is fixed at startup |
| `LOG_LEVEL`, `HEALTH_PORT` | They come from environment variables, not `config.yaml` |

Everything else applies after `reload`, with a few things to keep in mind:

- Settings Claude reads when it starts, such as the model, tools and system prompt, apply the **next time Claude starts** in each channel. To apply them right away, run `/coffee new` in that channel, or wait for it to go idle and hibernate
- Timeouts in `limits` (`stallWarningMs`, `turnTimeoutMs`, `permissionTimeoutMs`) keep their old values for sessions already in memory; new sessions use the new values
- `defaults.requireMention` and `defaults.allowBots` only ever affect channels opened later

## Pausing every channel

To stop the bot from answering anyone for a while without stopping the program (for example when you're close to your usage limit, or while you adjust settings), an Owner can run `/coffee pause`:

- New messages in every channel and DM are no longer passed to Claude. The first time someone calls the bot in a channel, it replies once with 「⏸️ Bot 暫停中，暫時不會回應。」 ("The bot is paused and won't reply for now.") and doesn't repeat it
- `/coffee chat` and the **Retry** button on failed replies are blocked too
- Schedules and reminders that fall due are skipped and not run after resuming; a one-time reminder that was skipped is gone
- Turns already running or queued finish as usual; use `/coffee stop` to interrupt them
- Commands keep working, and each channel's own on/off settings are left alone
- The pause is stored in the database, so the bot is still paused after a restart
- `/coffee status` shows the pause; the [health check](#health-check) reports `paused: true` but still returns 200

Run `/coffee resume` to resume.

## Updating to a new version

```sh
git pull
pnpm install
pnpm build
# then restart the bot
```

If you registered the service with the install script, run `deploy/systemd/install.sh` again after `git pull`. It rebuilds the program and restarts the service.

If the database schema changed, it is upgraded automatically at startup. If the database is newer than the code (for example after switching back to an older version), the bot refuses to start so it doesn't damage your data.

## Backups

Data to keep:

| Data | Location (running locally) | Location (systemd service) | Location (Docker) |
|---|---|---|---|
| Configuration | `.env`, `config.yaml` | `/etc/claude-bridge/` | Same as running locally |
| Database: channel permissions, sessions, costs, audit log | `data/bridge.db` | `/var/lib/claude-bridge/data/bridge.db` | volume `bridge-data` |
| Claude Code's conversation transcripts | `~/.claude/projects/` | `/var/lib/claude-bridge/.claude/projects/` | volume `claude-home` |

The database is SQLite. The simplest backup is to stop the bot and copy the whole `data/` folder. To back up without downtime, use `sqlite3 data/bridge.db ".backup bridge-backup.db"`.

## Health check

After setting `BRIDGE_HEALTH_PORT=8080` in `.env` (already on by default in the Docker image):

```sh
curl http://127.0.0.1:8080/healthz
```

```json
{"ok":true,"adapters":[{"platform":"discord","status":"connected"}],"warmSessions":2,"runningTurns":1,"waitingSessions":0,"paused":false}
```

It returns 200 when every platform is connected and 503 when any platform is disconnected. `paused` means an Owner paused the bot with `/coffee pause`; it doesn't affect the status code, so you can hook it up to monitoring tools such as Uptime Kuma. Only expose this port locally or on your internal network.

## Logs

Logs are JSON, written to standard output; secret fields such as tokens are masked. `LOG_LEVEL` in `.env` controls the detail level; set it to `debug` when investigating problems.

For a more readable format:

```sh
pnpm start | npx pino-pretty
```

## Costs and auditing

- `/coffee usage` (Owner): costs for today, this week and this month
- `/coffee status`: total cost of this channel's session
- Each turn's cost, changes to access settings and the results of permission prompts are all recorded in the database (the `turns` and `audit_log` tables)
