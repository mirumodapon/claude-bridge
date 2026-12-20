# Command reference

All commands live under a single root command: `/coffee` by default. You can rename it with `commands.name` in `config.yaml`; for example, after changing it to `claude` you'd use `/claude new` and `/claude session list`. The examples on this page all use `/coffee`.

If you forget a command:

- `/coffee help` lists the commands **you can use here**.
- Typing a partial command such as `/coffee` or `/coffee session` also lists what can come next.
- If you make a typo, the bot tells you it couldn't find the command and shows the list.

## How to type commands

This page writes commands as `/coffee command <required> [optional]`.

| Platform | How to enter commands |
|---|---|
| Discord | Type `/coffee`, pick the subcommand from the menu (e.g. `session` → `assign`), then fill in the argument fields |
| Telegram, Slack | Type the whole line: `/coffee session assign aaaa1111`, `/coffee stop all` |

Argument rules for Telegram and Slack:

- Write the main argument directly: `/coffee model claude-opus-5-5`, `/coffee system set Reply in English`
- For on/off flags, writing the name turns it on: `/coffee stop all`, `/coffee session list all`
- Write other arguments as `name:value`: `/coffee new title:"Refactor login"`

## Roles

The role next to each command is the **minimum** role required. The Owner can use everything.

| Role | Who |
|---|---|
| Owner | `owners` in `config.yaml` |
| Admin | People the Owner appointed with `/coffee member admin`, in that channel only |
| User | People who can use the bot in a channel once it's open |

See [Access control](./access) for details.

## Basics

Talk to Claude and manage the channel's current conversation.

| Command | Role | What it does |
|---|---|---|
| `/coffee chat <content>` | User | Talk to Claude; same as @bot |
| `/coffee new [title]` | User | Start a new conversation, optionally with a name. Find old ones with `session list` |
| `/coffee stop [all]` | User | Stop Claude's current reply; with `all`, also clear queued messages |
| `/coffee status` | User | The channel's current model, permission mode, working directory, cost, and session ID |
| `/coffee model [name]` | User | Switch models by alias (`opus`, `sonnet`, `haiku`) or full ID (`claude-opus-5-5`). A model that doesn't exist is refused, with a list of the ones you can use. With no argument, shows the current model |
| `/coffee mode [mode]` | User | Switch permission modes; with no argument, shows the current mode (see below) |
| `/coffee usage` | Owner | How much has been spent today, this week (starting Monday), and this month |
| `/coffee pause` | Owner | Pause the bot: new messages in every channel and DM are no longer passed to Claude, and schedules and reminders that fall due are skipped. Turns already running or queued finish. The pause survives a restart ([details](./operations#pausing-every-channel)) |
| `/coffee resume` | Owner | Resume the bot so it answers messages again |
| `/coffee reload` | Owner | Read `config.yaml` again without restarting the bot. If the file has errors, none of it is applied; settings fixed at startup (platforms, command name, scheduler and so on) are listed and need a restart ([details](./operations#reloading-the-config-file)) |
| `/coffee help` | User | List the commands you can use |

### Permission modes (`mode`)

Whether Claude asks you before editing files or running commands. See [Working directory and permissions](./workspace#permission-modes) for details.

| Mode | Role | Behavior |
|---|---|---|
| `default` | User | Always ask first (default) |
| `plan` | User | Claude only proposes a plan and doesn't act |
| `acceptEdits` | Admin | Edit files without asking; still ask before running commands |
| `auto` | Admin | Claude Code's auto mode: Claude runs actions it judges safe and asks only about risky ones |
| `bypassPermissions` | Owner | Never ask. You must confirm once more when setting it |

## session: past conversations

Each `new` (or change of working directory) starts a new conversation. Old ones stay in the list, and you can attach them again. See [Past conversations and the `claude` CLI](./sessions) for details.

| Command | Role | What it does |
|---|---|---|
| `/coffee session list [all]` | User | List recent conversations in this server; `all` lists every server and DM (Owner) |
| `/coffee session show <id>` | User | Show the full session ID and the `claude --resume` command to continue it on your computer |
| `/coffee session assign <id>` | Admin | Attach a past conversation to this channel. Sessions from other channels, with a different working directory, or started with the `claude` CLI on your computer need the Owner |
| `/coffee session delete <id>` | Admin | Remove a conversation from the list. Other channels' conversations need the Owner |

`id` is the 8-character ID in the list; the first 4 or more characters are enough.

## system: standing instructions

Instructions given to Claude at the start of every conversation, such as "reply in English" or "keep answers short".

| Command | Role | What it does |
|---|---|---|
| `/coffee system show` | Admin | Show this channel's standing instructions |
| `/coffee system set <content>` | Admin | Set standing instructions; they take effect from the next new conversation |
| `/coffee system clear` | Admin | Clear the standing instructions |

## cwd: working directory

A channel without a working directory is in chat-only mode, and Claude can't touch your files. Once it's set, Claude can read and write files and run commands in that directory.

| Command | Role | What it does |
|---|---|---|
| `/coffee cwd show` | Owner | Show this channel's working directory |
| `/coffee cwd set <path>` | Owner | Set the working directory (absolute path, must be under `workspaceRoots`) |
| `/coffee cwd clear` | Owner | Clear it and go back to chat-only mode |
| `/coffee cwd project <on\|off>` | Owner | Whether to load the project's `CLAUDE.md` and `.claude/` settings. Only turn on for projects you trust |

`set`, `clear`, and `project` change the environment Claude sees, so the channel starts a new conversation after you run them.

## channel: opening channels

Run these in the channel you want to configure. **The bot doesn't respond at all in a channel that isn't open.**

| Command | Role | What it does |
|---|---|---|
| `/coffee channel show` | Owner | Show this channel's settings, users, and Admins |
| `/coffee channel on` | Owner | Open this channel |
| `/coffee channel off` | Owner | Close this channel |
| `/coffee channel mention <on\|off>` | Owner | `on`: respond only when @-mentioned (default); `off`: send every message in the channel to Claude |
| `/coffee channel memory <on\|off\|default>` | Owner | Whether Claude may read and write Claude Code's memory; `default` follows `defaults.memory` in `config.yaml` (on by default) |
| `/coffee channel footer <on\|off\|default>` | Owner | Whether replies end with `✅ 完成 · 5 秒 · $0.04` ("done · 5 s · $0.04"); `default` follows `defaults.footer` in `config.yaml` |
| `/coffee channel reply <live\|final\|quiet\|default>` | Owner | How replies appear: `live` edits the reply as Claude writes, `final` writes the text out at the end, `quiet` shows only the typing indicator and sends the reply when done; `default` follows `defaults.replyStyle` (see [Changing how replies appear](./usage#changing-how-replies-appear)) |
| `/coffee channel skip <on\|off\|default>` | Owner | Whether Claude may decide some messages need no reply ([details](./usage#letting-claude-skip-a-reply)); `default` follows `defaults.skipReply` (off) |
| `/coffee channel history <on\|off\|default>` | Owner | Whether Claude may read the chat's earlier messages itself ([details](./usage#letting-claude-see-other-messages-in-the-chat)); `default` follows `defaults.chatHistory` |
| `/coffee channel bots <on\|off> [limit]` | Owner | Whether to respond to messages from other bots and apps (default `off`). `limit`: how many bot messages in a row to respond to before waiting for a human (1–9999, or `-1` for no limit; if omitted, follows `config.yaml`, default 5). See [Access control](./access#other-bots-and-apps) |

## member: who can use this channel

`user` can be an @-mention, a user ID, or the full form like `discord:123…`. On Telegram, use the numeric ID.

| Command | Role | What it does |
|---|---|---|
| `/coffee member list` | Owner | Show the user list and Admins |
| `/coffee member add <user>` | Owner | Add someone to the user list |
| `/coffee member remove <user>` | Owner | Remove someone from the user list |
| `/coffee member admin <user>` | Owner | Make someone an Admin of this channel |
| `/coffee member unadmin <user>` | Owner | Remove someone's Admin role |

**When the list is empty, anyone in the channel can use the bot.** Once you add the first person, only people on the list (plus Admins and the Owner) can use it.

## dm: direct messages

DM settings apply to DMs on every platform. The Owner can always DM the bot.

| Command | Role | What it does |
|---|---|---|
| `/coffee dm show` | Owner | Show the DM policy and allowlist |
| `/coffee dm policy <pairing\|allowlist\|off>` | Owner | `allowlist`: allowlist only (default); `pairing`: strangers can request access with a pairing code; `off`: Owner only |
| `/coffee dm allow <user>` | Owner | Allow someone to DM the bot |
| `/coffee dm remove <user>` | Owner | Revoke someone's DM access |
| `/coffee dm pair <code>` | Owner | Approve the 6-character pairing code a stranger received when they DMed the bot |

## schedule, remind: schedules and reminders

These only appear when `scheduler.enabled: true` is set in `config.yaml`.

| Command | Role | What it does |
|---|---|---|
| `/coffee remind add <when> <task>` | User | Add a one-time reminder; `when` is e.g. `30m`, `09:00`, `2026-12-20 09:00` |
| `/coffee remind list` / `remove <id>` | User / Creator or Admin | Show or cancel reminders |
| `/coffee schedule add <when> <task>` | Admin | Add a recurring schedule; `when` is e.g. `weekdays 09:00`, `weekly mon 10:00`, or cron |
| `/coffee schedule list` / `remove <id>` | User / Creator or Admin | Show or delete schedules |
| `/coffee schedule pause` / `resume` / `run <id>` | Admin | Pause, resume, or run once right now |

See [Schedules and reminders](./scheduler) for details.

## ban: people to ignore completely

The bot ignores a banned person (or bot) completely: their messages, commands, and button presses in **every channel and DM** get no response at all, even if they're on the user list or are an Admin. The Owner can't be banned. See [Access control](./access#ban-ignoring-someone-completely) for details.

| Command | Role | What it does |
|---|---|---|
| `/coffee ban add <user>` | Owner | Ban a person or bot |
| `/coffee ban remove <user>` | Owner | Lift a ban |
| `/coffee ban list` | Owner | Show banned people |

## Things that aren't bot commands

Messages that start with `!` go to Claude Code as its own commands, e.g. `!compact`, `!review`. See [Talking to Claude](./usage#claude-code-s-own-commands).
