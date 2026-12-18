# Discord

[Getting started](./getting-started) already walks through a full Discord setup. This page fills in the details: what each setting is for, DMs, and command registration when you go live.

## Create the application

1. [Discord Developer Portal](https://discord.com/developers/applications) → **New Application**
2. **General Information**: copy the **Application ID** → `DISCORD_APP_ID` in `.env`
3. **Bot**:
   - **Reset Token** → `DISCORD_BOT_TOKEN` in `.env`. The token is the bot's password; if it leaks, reset it immediately
   - **Privileged Gateway Intents** → turn on **Message Content Intent** (required)
   - If you don't want others to add the bot to their servers, turn off **Public Bot**
4. **Installation**: under **Installation Contexts**, check **Guild Install**. The bot is used by adding it to a server, so User Install isn't needed
5. **OAuth2 → OAuth2 URL Generator**: generate the invite URL (see the table below), open it, and choose your server

| Setting | Value | Purpose |
|---|---|---|
| Scopes | `bot`, `applications.commands` | Join the server, register slash commands |
| View Channels, Read Message History | Required | Read channel messages, replied-to messages and chat history |
| Send Messages, Send Messages in Threads | Required | Reply (including in threads) |
| Attach Files | Required | Send files Claude produces |
| Use Application Commands | Required | Slash commands |

The bot doesn't need Administrator permission, the Server Members Intent, or the Presence Intent.

## `.env`

```sh
DISCORD_BOT_TOKEN=...
DISCORD_APP_ID=...
DISCORD_DEV_GUILD_ID=...   # optional
```

`adapters.discord.enabled` in `config.yaml` is `true` by default.

### Slash command registration

| `DISCORD_DEV_GUILD_ID` | Commands registered in | Takes effect |
|---|---|---|
| Set | That server only | Immediately |
| Not set | Every server the bot is in | May take a while |

If you use the bot in only one server, setting `DISCORD_DEV_GUILD_ID` is simplest. To use the commands in several servers, leave it empty. The bot re-registers its commands on every start, so added or removed commands update automatically.

## Usage

- In an opened channel, either @mentioning the bot or **replying** to one of its messages counts as talking to it
- @mentioning the bot in a thread uses the parent channel's session; the reply stays in the thread
- All commands live under a single slash command: type `/coffee`, pick a subcommand from the menu (for example `cwd` → `set`), then fill in the option fields
- Replies only you can see (for example the result of `/coffee channel show`) are marked "Only you can see this"

## Direct messages

Users can DM the bot directly, but:

- Discord only lets people who share a server with the bot DM it
- Who can DM the bot is decided by the DM policy; by default only the Owner and people on the list. See [Access control](./access#direct-messages)
- Each person's DMs with the bot are a separate session
