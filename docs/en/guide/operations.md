# Operations

## Running with systemd

See [Running with systemd](./systemd): an install script registers the bot as a service that runs as its own account, `claude-bridge`. You can also run it as a user service under your own account.

## Stopping and restarting

When the bot receives a stop signal (`Ctrl+C`, `systemctl stop`, `docker compose stop`), it:

1. Stops accepting new messages
2. Gives running turns up to 30 more seconds
3. Interrupts any remaining turns and closes the database

After a restart, the bot posts a notice in each channel whose turn was interrupted. Each channel's conversation continues automatically; nothing needs to start over.

Changes to `config.yaml` or `.env` take effect only after a restart. Settings changed with commands (`/coffee channel`, `/coffee cwd`, `/coffee model` and so on) take effect immediately.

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
{"ok":true,"adapters":[{"platform":"discord","status":"connected"}],"warmSessions":2,"runningTurns":1,"waitingSessions":0}
```

It returns 200 when every platform is connected and 503 when any platform is disconnected, so you can hook it up to monitoring tools such as Uptime Kuma. Only expose this port locally or on your internal network.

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
