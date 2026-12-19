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
- Links in replies unfurl into preview cards the way the platform does it. If that clutters the chat, set `defaults.linkPreviews: false` in `config.yaml` to turn them off everywhere.
- If a turn takes longer than 30 seconds, the bot @-mentions you when it finishes so you get a notification.
- Messages you send while Claude is still replying are **queued**. The status line shows your place in the queue, and messages are handled in order.
- To hide the "done" line: `/coffee channel footer off`.

### Changing how replies appear

If you'd rather not watch the message being edited, an Owner can change this channel's reply style with `/coffee channel reply`:

| Style | Command | What you see |
|---|---|---|
| Live (default) | `/coffee channel reply live` | As described above: `⏳ 思考中…` first, then the message keeps being edited |
| Text at the end | `/coffee channel reply final` | `⏳ 思考中…` first and the status and tools update as usual, but the reply text appears all at once when it's done |
| Typing only | `/coffee channel reply quiet` | Nothing is posted while it works, only the typing indicator; the whole reply is sent when it's done |

- `/coffee channel reply default` goes back to `defaults.replyStyle` in `config.yaml`.
- A `quiet` reply that stalls still posts its message early, so the **中斷** (Stop) button has somewhere to go.
- Permission prompts appear as usual, whatever the reply style.
- Slack has no typing indicator, so on Slack a `quiet` reply shows no sign of activity until it's done.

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

## Letting Claude skip a reply

By default every message passed to Claude gets a reply. In a channel that doesn't need an @mention (`/coffee channel mention off`), a bot that chimes in on every line gets noisy, so you can let Claude decide:

```
/coffee channel skip on
```

Once it's on, Claude may leave a message unanswered when a reply would add nothing (a plain "thanks", a message meant for someone else, chatter that doesn't involve it):

- The "thinking" message and progress it already posted are deleted, and there's no done line or done notification
- Pair it with `/coffee channel reply quiet` for the quietest result: only the typing indicator shows until the turn ends, and a skipped message leaves nothing behind
- When someone asks it something, gives it a task, or it's unsure, it replies as usual
- A skipped turn still costs money; the log records `reply skipped by Claude` with the reason
- To turn it off: `/coffee channel skip off`. The default for all channels is `defaults.skipReply` in `config.yaml` (off)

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
