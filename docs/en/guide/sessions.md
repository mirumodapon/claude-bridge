# Past conversations and the `claude` CLI

The bot runs Claude Code under the hood. Every conversation (session) in a chat can be found again, moved to another channel, or continued in the `claude` CLI on your computer. Memory is shared too.

## Finding past conversations

Each `/coffee new` (or change of working directory) starts a new conversation. The old one doesn't disappear; it stays in the list:

```
/coffee session list
```

```
**Session**（3 個）
`bbbb2222` Write tests · 📁 my-app · 剛剛 · ▶ 這個頻道
`aaaa1111` Look at the login error · 📁 my-app · 2 小時前
`cccc3333` Weekly report · 💬 聊天 · 3 天前 · ▶ #general
```

The bot prints its labels in Traditional Chinese: 剛剛 (just now), 2 小時前 (2 hours ago), 3 天前 (3 days ago), 這個頻道 (this channel), 聊天 (chat).

- **ID**: the first 8 characters. When typing one, 4 or more characters are enough as long as they're unambiguous.
- **Title**: the name given with `/coffee new`; if there isn't one, the first message is used.
- **📁 / 💬**: has a working directory / chat-only.
- **▶**: the channel currently using it.

| Command | Who can use it | Effect |
|---|---|---|
| `/coffee session list` | User | Recent conversations in this server (in a DM, only your own) |
| `/coffee session list all` | Owner | Conversations across all servers and DMs |
| `/coffee session show <id>` | User | The full session ID and the command to continue it on your computer |
| `/coffee session assign <id>` | Admin | Attach that conversation to this channel; the next message continues where it left off |
| `/coffee session delete <id>` | Admin | Remove it from the list |

### Rules for attaching a conversation

- **This channel's own** past conversations with the same working directory: an Admin can attach them.
- Conversations **from other channels**, **with a different working directory**, or **started in the `claude` CLI on your computer**: only the Owner can attach them.
- The channel's current conversation goes back into the list, so you can attach it again later.
- If the conversation is in use in another channel, it **moves** here. The other channel gets a notice, and its next message starts a new conversation.
- If the working directory differs, this channel temporarily uses the conversation's working directory until the next `/coffee new`.
- A chat-only conversation can't be attached to a channel that has a working directory (run `/coffee cwd clear` first).
- The request is refused while either side has a turn running or queued. Wait for it to finish, or run `/coffee stop` first.

### Automatic cleanup

Conversations idle for more than 3 days (`limits.sessionRetentionDays`; `0` or `-1` disables cleanup) are removed from the list, and the channel using one starts a new conversation with its next message. This only affects the list: Claude Code's transcript files in `~/.claude/projects/` are not deleted, and you can still open them on your computer with the full ID.

## Continuing a chat conversation on your computer

Claude Code stores conversations by **the directory it runs in**:

- Channel with a working directory → that working directory
- Chat-only channel → `chatSandboxDir` in `config.yaml` (the sandbox)

So on your computer, `cd` to the same directory first, or `claude --resume` won't find the conversation. The easiest way is to run `/coffee session show <id>` in the channel. It gives you a line you can copy as is:

```sh
cd '/home/you/projects/app' && claude --resume aaaa1111-2222-3333-4444-555555555555
```

`/coffee status` also shows the full ID of the current conversation.

::: info Why the claude --resume list shows the bot's conversations
Claude Code's list normally shows only conversations started from the CLI. With `defaults.showInClaudeResume` in `config.yaml` (on by default), the bot marks the conversation's transcript as CLI-started after every turn. So any conversation the bot has replied in at least once shows up in the list.
:::

## Attaching a conversation from your computer to a chat

The Owner can attach a conversation started with the `claude` CLI to a channel:

```
/coffee session assign 1a2b3c4d
```

The first few characters of the ID are enough. The IDs are shown in the `claude --resume` list and are the file names in `~/.claude/projects/`. The conversation's directory must be under `workspaceRoots`; a conversation started in the sandbox is treated as chat-only.

## Taking turns on the same conversation

The chat and the `claude` CLI on your computer are two separate programs, each holding the conversation in memory. They **don't sync in real time**:

| Direction | How it syncs |
|---|---|
| Computer → chat | **Automatically**. Before every turn, the bot checks the transcript. If there is new conversation from your computer, it reloads it before replying, and the chat shows `🔄 這個 session 在別處有新的對話，已重新載入後再回答` ("this session has new messages elsewhere; reloaded before replying") |
| Chat → computer | **Manually**. An open `claude` can't see later messages from the chat. Exit `claude` and reopen it with `claude --resume <ID>` (or use `/resume` inside `claude`) |

::: warning Take turns, don't use both at once
Each side has to continue from the other's latest message. If you type into an old, still-open `claude`, it continues from where it was and the conversation forks. The bot then loads whichever branch was written last and can't see the other one.
:::

## Memory

Claude Code writes things worth remembering to memory (`~/.claude/projects/<directory>/memory/`), and later conversations read it automatically. By default the bot reads and writes the same memory:

- A channel with a working directory shares memory with `claude` runs in that directory.
- Chat-only channels share the sandbox's memory. In this case Claude can **only** read and write memory files, nothing else.
- Reading and writing memory doesn't trigger permission prompts.
- To have it remember something, just say so, e.g. "Remember: this project uses pnpm".

Turn memory off for a channel with `/coffee channel memory off`; `default` goes back to `defaults.memory` in `config.yaml`. Changing this starts a new conversation.

::: warning Only turn on memory in channels you trust
Anything anyone says in the channel can end up in memory, and that also affects the `claude` CLI you use on your computer.
:::
