# How it works

This page takes five minutes to explain how the bot works and the terms the rest of the docs use. Read it first and the setup will make more sense.

::: info The bot speaks Traditional Chinese
These docs are in English, but the bot's own messages (command responses, status lines) and button labels are only in Traditional Chinese. Where the docs show them, an English gloss is given, for example **允許** (Allow).
:::

## Architecture

```
Discord ──┐
Telegram ─┼─> bot (a Node.js process) ──> Claude Code (one per channel)
Slack ────┘        │
                   └── SQLite: channel settings, conversation history, costs, schedules
```

The bot runs on **your own machine**. It connects to the chat platforms, passes channel messages to Claude Code, and streams the replies back into the chat. Claude Code also runs on your machine, and the files it reads and writes are on your machine.

## Terms

| Term | Meaning |
|---|---|
| **Channel** | A Discord text channel, a Telegram group or DM, or a Slack channel. A thread belongs to its parent channel |
| **Session (conversation)** | A Claude Code conversation with its own context. Each channel has one at a time; `/coffee new` switches to a new one |
| **Working directory** | The project directory Claude is allowed to read and write. Channels without one are chat-only |
| **Turn (reply)** | One round trip, from sending your message until Claude finishes replying |
| **Owner / Admin / User** | Three roles that decide who can do what (see below) |
| **`/coffee`** | The prefix for every bot command. You can rename it in `config.yaml` |

## One channel, one conversation

- @mention the bot in a channel and it replies right there, updating the same message as the answer is generated
- Conversations in the same channel keep their context. Messages sent at the same time are queued and handled in order
- Claude only receives messages addressed to it. When you reply to a message, that message goes along; Claude can also read earlier chat messages itself when it needs to ([details](./usage#letting-claude-see-other-messages-in-the-chat))
- `/coffee new` starts a new conversation. The old one stays in the list and you can [pick it up again](./sessions)
- After the bot restarts, or after an idle conversation is released, the next message resumes it automatically

## Two modes: chat-only and working directory

| | Chat-only (default) | With a working directory |
|---|---|---|
| How to get there | A channel is in this mode as soon as it's opened | The Owner runs `/coffee cwd set` |
| What Claude can do | Search the web, read web pages | Read and write files, search code, run commands |
| Good for | Q&A, discussion, organizing information | Writing code, debugging, reading logs |

A working directory must be under `workspaceRoots` in `config.yaml`; Claude can't touch anything else. See [Working directories and permissions](./workspace).

## Risky actions ask you first

Reading and searching need no confirmation. Before editing files or running commands, the bot posts buttons in the chat: **允許** (Allow), **這個 session 都允許** (Allow for this session), and **拒絕** (Deny). If nobody responds within 5 minutes, the request is denied automatically. Use `/coffee mode` to change how much gets confirmed; for example, `plan` lets Claude propose a plan without changing anything.

## Who can use it: three roles

| Role | How you get it | What you can do |
|---|---|---|
| **Owner** | Listed under `owners` in `config.yaml` | Everything: open channels, set working directories, manage lists, view costs, pause the whole bot |
| **Admin** | Appointed by the Owner with `/coffee member admin`, per channel | Everything a User can, plus standing instructions, `acceptEdits` / `auto` modes, schedules, and resuming this channel's old conversations |
| **User** | In an opened channel and on the user list (if the list is empty, everyone in the channel) | Talk, `new`, `stop`, `model`, reminders, and so on |

**Every channel is closed by default** and the bot won't respond there. The Owner has to run `/coffee channel on` in each channel they want to use. DMs have their own rules; see [Access control](./access).

## Shared with the `claude` CLI on your computer

The bot uses the same Claude Code that's on your machine, so:

- You can continue a chat conversation on your computer with `claude --resume`, and bring a conversation from your computer into the chat
- Claude Code's memory (`~/.claude/projects/<directory>/memory/`) is shared by both

See [Old conversations and the claude CLI](./sessions).

## Costs

The cost of every turn is recorded. The Owner can run `/coffee usage` to see totals for today, this week, and this month. Spending is capped by `limits.maxBudgetUsdPerTurn` (default: 5 USD, `-1` for no limit), which counts everything one Claude Code process has spent since it started; see [Configuration](./configuration#limits-limits-and-timeouts).

How you're billed depends on how Claude Code signs in: with an API key you pay per use; with a Claude subscription account, usage counts against your subscription limits.

## Next step

[Getting started](./getting-started): get the bot running on Discord.
