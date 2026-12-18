# Talking to Claude

This page covers the day-to-day basics of talking to Claude in a chat. If you haven't set up the bot yet, start with [Getting started](./getting-started).

## How to talk to Claude

In a channel that has been **opened**, any of these counts as talking to Claude:

- **@bot**: `@Claude explain this error message`
- **Reply** to one of the bot's messages
- **Command**: `/coffee chat explain this error message`

If the channel has `/coffee channel mention off`, you don't need the @: every message goes to Claude.

A conversation in a channel keeps its context, so Claude remembers what you talked about earlier. Threads belong to the conversation of their parent channel. To change topics, start over with `/coffee new`. You can [pick up the old conversation again](./sessions) later.

## What replies look like

The bot replies in place and keeps updating the same message as it writes:

1. At first it shows `⏳ 思考中…` ("thinking…").
2. A status line above the reply shows what Claude is doing and which tools it used recently.
3. When it's done, the status line changes to `✅ 完成 · 5 秒 · $0.04` ("done · 5 s · $0.04"): how long it took and what it cost.

Also:

- Long replies are split into several messages automatically.
- If a turn takes longer than 30 seconds, the bot @-mentions you when it finishes so you get a notification.
- Messages you send while Claude is still replying are **queued**. The status line shows your place in the queue, and messages are handled in order.
- To hide the "done" line: `/coffee channel footer off`.

## Common commands

| Command | What it does |
|---|---|
| `/coffee new [title]` | Start a new conversation (optionally give it a name) |
| `/coffee stop` | Stop Claude's current reply; `/coffee stop all` also clears queued messages |
| `/coffee status` | Current model, permission mode, working directory, cost, and session ID |
| `/coffee model [name]` | Switch models, e.g. `opus` or `claude-opus-5-5`; a misspelled name gets a list of the models you can use. With no argument, shows the current model |
| `/coffee help` | List the commands you can use here |

See the [command reference](./commands) for every command.

## Letting Claude see other messages in the chat

Normally Claude only receives messages addressed to it. To let it take other messages in the chat into account, you have two options:

- **Reply to that message and @mention the bot**: the replied-to message (author, time, text, attachment names) goes to Claude along with yours. For example, reply to an error a teammate pasted and write `@Claude what's wrong here?`. This works on Discord and Telegram; Slack has no "reply to a message" feature, so use the option below there.
- **Just ask it to look at the conversation**: for example `@Claude summarise the discussion above` or `@Claude tidy up the deploy steps Alice posted earlier`. Claude reads the chat's recent messages itself (up to 50 at a time, and it can page further back), reading only what it needs.

Things to know about reading chat history:

- Discord and Slack support it. **Telegram doesn't let bots read chat history**, so use replies there.
- In a thread it reads the thread; in a channel it reads the channel.
- It reads messages from people who didn't @mention the bot. Messages from [banned](./access#ban-ignoring-someone-completely) people are never passed to Claude.
- To stop Claude from reading chat history: `/coffee channel history off` (replies still work). The default for all channels is `defaults.chatHistory` in `config.yaml`.

## Sending files to Claude

Attach files directly to your message:

- **Images** (PNG, JPEG, GIF, WebP): Claude looks at them directly.
- **Other files**: saved to the bot's data directory; Claude reads them when it needs to.
- Each file can be up to 25 MB (`limits.attachmentMaxBytes`). Telegram itself caps files at 20 MB.

It works the other way too: Claude can send files from the working directory back to the chat, for example "send me the report you generated". The bot's config file, database, `.env`, and key files are never sent out.

## Claude Code's own commands

A message that starts with `!` runs as a Claude Code slash command. For example:

- `!compact`: compact the conversation to free up context
- `!review`: ask Claude to review your current changes
- Custom project commands (the ones in `.claude/commands/`)

Use [`passthrough`](./configuration#passthrough-claude-code-commands) in `config.yaml` to turn this off, change the prefix, or limit which commands are allowed.

## When things get stuck or fail

- **No progress for 90 seconds**: the reply shows `似乎卡住了` ("seems to be stuck") and a **中斷** (Stop) button. Time spent waiting for you to answer a permission prompt doesn't count.
- **Longer than 30 minutes**: the turn is stopped automatically (`limits.turnTimeoutMs`).
- **Retryable errors**: the reply includes a **重試** (Retry) button that sends the same message again.
- **Any time**: stop the reply with `/coffee stop`.

If it still doesn't work, see [Troubleshooting](./troubleshooting).

## Next steps

- [Working directory and permissions](./workspace): let Claude read and write files and run commands in your project
- [Past conversations and the `claude` CLI](./sessions): find old conversations, continue them in the `claude` CLI on your computer, and share memory
- [Schedules and reminders](./scheduler): have Claude do things automatically on a schedule
