# Configuration

The bot's settings live in two files, both in the repo root. Do not commit either of them.

| File | What goes in it | Template |
|---|---|---|
| `.env` | Secrets such as tokens, the data directory, the log level | `.env.example` |
| `config.yaml` | Who the Owners are, working directories, the default model, limits | `config.example.yaml` |

```sh
cp .env.example .env && chmod 600 .env
cp config.example.yaml config.yaml
```

Both files are checked at startup. If anything is wrong (a missing required value, a mistyped key, an invalid value), the bot lists **every** problem and exits. It never runs with a broken configuration.

## Minimal setup (Discord only)

`.env`:

```sh
DISCORD_BOT_TOKEN=your bot token
DISCORD_APP_ID=your Application ID
```

`config.yaml`:

```yaml
owners:
  - discord:123456789012345678   # your own Discord user ID
workspaceRoots:
  - /home/you/projects           # cwd set can only point inside these directories
chatSandboxDir: /home/you/.cache/claude-bridge/sandbox
```

Everything else has a default. After editing, run `pnpm build && pnpm start`, then run `/coffee channel on` in each channel where you want to use the bot.

## Finding user IDs

`owners` and all user lists use the format `<platform>:<user ID>`.

| Platform | Format | How to find it |
|---|---|---|
| Discord | `discord:123456789012345678` | Settings → Advanced → turn on "Developer Mode", then right-click your avatar → "Copy User ID" |
| Telegram | `telegram:12345678` | DM [@userinfobot](https://t.me/userinfobot); or set `LOG_LEVEL=debug` and DM the bot: the `message ignored` log entry includes your `userId` |
| Slack | `slack:U0123ABCD` | Click your avatar → "Profile" → ⋮ → "Copy member ID" |

When you use commands like `/coffee member add` in a channel, you can just @mention the person instead of looking up their ID.

## `.env`

| Variable | Required | Description |
|---|---|---|
| `DISCORD_BOT_TOKEN`, `DISCORD_APP_ID` | When Discord is enabled | Bot token and Application ID from the Developer Portal |
| `DISCORD_DEV_GUILD_ID` | | Register slash commands only in this server so updates take effect immediately (for development) |
| `TELEGRAM_BOT_TOKEN` | When Telegram is enabled | Token from @BotFather |
| `SLACK_BOT_TOKEN`, `SLACK_APP_TOKEN` | When Slack is enabled | The `xoxb-` and `xapp-` (Socket Mode) tokens |
| `ANTHROPIC_API_KEY` | | Claude API key. If empty, the bot uses the Claude Code login on this machine (run `claude` and sign in first) |
| `BRIDGE_CONFIG` | | Path to `config.yaml`, default `./config.yaml` |
| `BRIDGE_DATA_DIR` | | Directory for the database and attachments, default `./data` |
| `CLAUDE_CONFIG_DIR` | | Where Claude Code stores sessions and memory, default `~/.claude`. Same variable Claude Code itself uses |
| `LOG_LEVEL` | | `trace`, `debug`, `info` (default), `warn`, `error`, `fatal` |
| `BRIDGE_HEALTH_PORT` | | If set, serves `GET /healthz` on this port |

An empty value is the same as not set. Relative paths are resolved from the repo root (both `pnpm start` and `pnpm dev` run the bot from there).

## `config.yaml`

Unknown keys are rejected, so typos don't go unnoticed.

After editing it, an Owner can run `/coffee reload` to have the bot read it again; most settings take effect without a restart (see [Reloading the config file](./operations#reloading-the-config-file) for the ones that need one).

### Required

| Key | Description |
|---|---|
| `owners` | Users with full permissions. They can use every command in every channel |
| `chatSandboxDir` | Directory used by channels without a working directory (chat-only). Created automatically if missing |

### Working directories

| Key | Default | Description |
|---|---|---|
| `workspaceRoots` | `[]` | `/coffee cwd set` can only point inside these directories (symlinks are resolved before the check). Empty means no working directories can be set, and every channel is chat-only |

### `defaults`: Claude Code defaults

| Key | Default | Description |
|---|---|---|
| `model` | `claude-sonnet-5-5` | Default model. Change it per channel with `/coffee model` |
| `permissionMode` | `default` | `default` (ask every time), `acceptEdits` (allow file edits automatically), `plan` (plan only, don't execute), `auto` (Claude Code's auto mode: runs actions it judges safe), `bypassPermissions` (allow everything automatically; dangerous) |
| `allowedTools` | Read, Glob, Grep, Edit, Write, Bash, WebSearch, WebFetch | Tools available in channels with a working directory. Read-only tools are allowed automatically; the rest ask every time |
| `chatAllowedTools` | WebSearch, WebFetch | Tools available in chat-only channels |
| `loadProjectSettings` | `false` | Whether to load `CLAUDE.md` and `.claude/` settings from the working directory |
| `memory` | `true` | Whether Claude can read and write Claude Code's memory (shared with the `claude` CLI on your computer). Change it per channel with `/coffee channel memory`. See [Memory](./sessions#memory) |
| `footer` | `true` | Whether to show `✅ 完成 · 5 秒 · $0.04` ("done · 5 s · $0.04") at the end of each reply. Change it per channel with `/coffee channel footer` |
| `linkPreviews` | `true` | Whether links in the bot's messages unfurl into preview cards (Discord, Telegram and Slack). It applies to every channel, has no channel command, and takes effect after a restart (`/coffee reload` doesn't apply it) |
| `replyStyle` | `live` | How replies appear: `live` edits the reply as Claude writes, `final` keeps updating the progress but writes the text out at the end, `quiet` shows only the typing indicator and sends the reply when done. Change it per channel with `/coffee channel reply` |
| `requireMention` | `true` | Whether channels opened **from now on** require an @mention of the bot. Channels already set up are not affected; change those with `/coffee channel mention` |
| `allowBots` | `false` | Whether channels opened **from now on** respond to other bots. For channels already set up, use `/coffee channel bots` |
| `systemPrompt` | `null` | Standing instructions for channels that haven't set their own with `/coffee system set` |
| `botMessagesInARow` | `5` | In channels that allow other bots, how many bot messages in a row the bot answers before waiting for a human to speak (1–9999; `-1` means no limit, but two bots may then keep answering each other). Change it per channel with `/coffee channel bots on <count>` |
| `chatHistory` | `true` | Let Claude read the chat's earlier messages when it needs to (Discord and Slack; Telegram can't). Change it per channel with `/coffee channel history`. A replied-to message is always passed to Claude |
| `skipReply` | `false` | Let Claude leave a message unanswered when a reply would add nothing (see [Letting Claude skip a reply](./usage#letting-claude-skip-a-reply)). Change it per channel with `/coffee channel skip` |
| `showInClaudeResume` | `true` | Also list the bot's conversations in `claude --resume` on your computer. See [Continuing a chat conversation on your computer](./sessions#continuing-a-chat-conversation-on-your-computer) |

Every channel setting has a default here. `memory`, `footer`, `replyStyle`, `systemPrompt`, `model`, `permissionMode` and `loadProjectSettings` use these values whenever the channel hasn't set its own. `requireMention` and `allowBots` are fixed when the channel is first set up. Whether a channel is open has no default: an Owner always has to open it with `/coffee channel on`, so the bot doesn't start answering in every channel the moment it starts.

### `limits`: limits and timeouts

All times are in milliseconds. Every key except `chatHistoryMaxMessages` can be set to `-1` for no limit; the last column says what `-1` does.

| Key | Default | Description | Set to `-1` |
|---|---|---|---|
| `maxWarmSessions` | `8` | Sessions kept running at once. Beyond this, the least recently used one goes to sleep | No session sleeps because of the count |
| `maxConcurrentTurns` | `4` | Turns running at once. Extra turns wait in a queue | No queue; every turn runs at once |
| `idleTimeoutMs` | `900000` (15 min) | How long a session can sit idle before it sleeps (it resumes automatically on the next message) | Idle sessions never sleep |
| `stallWarningMs` | `90000` (90 s) | How long without progress before showing `似乎卡住了` ("seems stuck") and a **中斷** (Stop) button | No stall warning |
| `turnTimeoutMs` | `1800000` (30 min) | Maximum duration of a single turn | Turns never time out |
| `permissionTimeoutMs` | `300000` (5 min) | How long a permission prompt waits for an answer before it counts as denied | Waits until someone answers |
| `doneMentionThresholdMs` | `30000` (30 s) | Only turns longer than this @mention the person who asked when they finish | Never @mentions on finish |
| `maxTurns` | `100` | Maximum rounds of tool calls Claude can make within one turn | No round limit |
| `maxBudgetUsdPerTurn` | `5` | Cost limit in USD, as estimated by Claude Code. It counts everything one Claude Code process has spent since it started, so messages in a busy channel that never idles long enough to sleep add up together; see below | No cost limit |
| `attachmentMaxBytes` | `26214400` (25 MB) | Maximum size of attachments people upload and of files Claude sends | No size limit, though each platform's own upload limit still applies |
| `chatHistoryMaxMessages` | `50` | The most chat messages Claude reads at a time (1–100); it pages further back when it needs older ones | Not supported: the platforms return at most 100 at a time |
| `sessionRetentionDays` | `3` | Sessions idle for more than this many days are removed from the list automatically; the channel that used it starts a new conversation on its next message. Claude Code's conversation transcript files are not deleted | Never removed (`0` does the same) |

The `maxBudgetUsdPerTurn` total goes back to zero whenever the Claude Code process restarts: when the session sleeps after `idleTimeoutMs`, on `/coffee new`, when the working directory changes, when the bot restarts, or when someone sends `!clear` in the channel. With `idleTimeoutMs` at `-1` the process never restarts for being idle and the total keeps growing, so set `maxBudgetUsdPerTurn` to `-1` or raise it as well.

### `passthrough`: Claude Code commands

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Whether a prefix can pass commands straight to Claude Code (for example `!compact`) |
| `prefix` | `!` | The prefix |
| `allow` | `[]` | Allowed command names. Empty means all are allowed |

### `commands`: command name

| Key | Default | Description |
|---|---|---|
| `name` | `coffee` | All commands live under `/<name>`. For example, set it to `claude` and you get `/claude new`. 1–32 lowercase letters, digits or underscores. Requires a restart (`/coffee reload` doesn't apply it); on Slack you also need to change the command name in the app manifest |

### `scheduler`: schedules and reminders

| Key | Default | Description |
|---|---|---|
| `enabled` | `false` | Whether schedules and reminders (`/coffee schedule`, `/coffee remind`) are on. When off, the commands don't appear and existing tasks don't run |
| `timezone` | `null` | Time zone for task times, for example `Asia/Taipei`. If empty, the `TZ` environment variable is used, then the system time zone |
| `maxTasksPerChannel` | `20` | Maximum schedules plus reminders per chat (1–200; `-1` for no limit) |

See [Schedules and reminders](./scheduler) for how to use them.

### `access`: initial DM settings

| Key | Default | Description |
|---|---|---|
| `dm.policy` | `allowlist` | `pairing` (strangers get a pairing code for an Owner to approve), `allowlist` (only people on the list), `disabled` (no DMs) |
| `dm.allowFrom` | `[]` | Users allowed to send DMs |

These are initial values: they apply until DM settings are changed with `/coffee dm`. After that the database wins, and further edits to `config.yaml` have no effect. `disabled` corresponds to `dm policy off` in the command. Channel permissions are always managed with `/coffee channel` and `/coffee member`. Owners can always send DMs.

### `adapters`: platforms to connect

| Key | Default |
|---|---|
| `discord.enabled` | `true` |
| `telegram.enabled` | `false` |
| `slack.enabled` | `false` |

Every enabled platform needs its token in `.env`. At least one platform must be enabled.

## With Docker

Paths inside the container differ from your machine, so fill in `config.yaml` like this:

```yaml
workspaceRoots:
  - /home/bot/projects
chatSandboxDir: /home/bot/chat-sandbox
```

`BRIDGE_CONFIG`, `BRIDGE_DATA_DIR` and `BRIDGE_HEALTH_PORT` are set by the image, so you don't need them in `.env`. See [Docker deployment](./docker) for details.
