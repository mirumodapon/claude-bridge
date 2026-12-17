# Docker deployment

For running long-term on a server, Docker Compose is the easiest option: it restarts the bot if it crashes, and all data is kept in volumes.

You need Docker and Docker Compose (check with `docker compose version`).

## 1. Get the source

```sh
git clone <repo URL> claude-chat-bridge
cd claude-chat-bridge
mkdir -p projects
```

`projects/` is mounted at `/home/bot/projects` in the container. Put the projects you want Claude to work on here.

## 2. Set up the platform bot

Follow the [Discord](./discord), [Telegram](./telegram) or [Slack](./slack) guide to create a bot and get its token and your user ID.

## 3. How Claude signs in

The container doesn't have your Claude Code login, so provide one of the following in `.env`:

| Method | How to get it | `.env` |
|---|---|---|
| API key (pay per use) | Create one in the [Claude Console](https://platform.claude.com/) | `ANTHROPIC_API_KEY=sk-ant-...` |
| Claude account (subscription usage) | On a computer with Claude Code installed, run `claude setup-token` and sign in as prompted; it prints a token | `CLAUDE_CODE_OAUTH_TOKEN=...` |

## 4. Configure

```sh
cp .env.example .env && chmod 600 .env
cp config.example.yaml config.yaml
```

Fill in `.env` with the platform token and the sign-in details from the previous step, for example:

```sh
DISCORD_BOT_TOKEN=...
DISCORD_APP_ID=...
ANTHROPIC_API_KEY=sk-ant-...
```

`BRIDGE_CONFIG`, `BRIDGE_DATA_DIR` and `BRIDGE_HEALTH_PORT` are set by the image. Values for them in `.env` are ignored, so leave them alone.

Paths in `config.yaml` must be **paths inside the container**:

```yaml
owners:
  - discord:123456789012345678
workspaceRoots:
  - /home/bot/projects
chatSandboxDir: /home/bot/chat-sandbox
```

::: warning Create config.yaml before starting
If `config.yaml` doesn't exist, Docker creates a **folder** with that name in its place, and the bot can't start. If that happens, delete the folder and run `cp config.example.yaml config.yaml` again.
:::

## 5. Start

```sh
docker compose up -d --build
docker compose logs -f
```

When you see `bridge started`, it worked. Press `Ctrl+C` to leave the log (the bot keeps running). Then run `/coffee channel on` in your chat to open a channel; see [Getting started, step 6](./getting-started#_6-open-a-channel-and-start-talking).

## File permissions

The container runs as user `bot` (UID 1001). For Claude to edit files in `projects/`, those files must be owned by UID 1001:

```sh
sudo chown -R 1001:1001 projects
```

## Where data is stored

| Path in container | Source | Contents |
|---|---|---|
| `/config/config.yaml` | `./config.yaml` (read-only) | Configuration |
| `/data` | volume `bridge-data` | Database (channel settings, sessions, costs, audit log) and attachments |
| `/home/bot/.claude` | volume `claude-home` | Claude Code's conversation transcripts and memory. **Always keep this**, or conversations can't continue after a restart. To share it with `claude` on the host, mount the host's `~/.claude` instead (the path inside the container must match too, so sessions can be found) |
| `/home/bot/projects` | `./projects` | Working directories |

`docker compose down` doesn't delete volumes; `docker compose down -v` does, and all data is lost.

## Day-to-day operations

| Task | Command |
|---|---|
| View logs | `docker compose logs -f` |
| Restart (after changing `config.yaml` or `.env`) | `docker compose up -d --force-recreate` |
| Stop | `docker compose stop` (running turns get 30 seconds to finish) |
| Update to a new version | `git pull && docker compose up -d --build` |
| Check health | `docker compose ps` (the STATUS column shows `healthy`) |

See [Operations](./operations) for backups and other maintenance.
