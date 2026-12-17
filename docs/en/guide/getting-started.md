# Getting started

Follow this page to get the bot running on Discord on your own machine, starting from nothing. It takes about 15 minutes. For Telegram or Slack, preparing the machine and building (steps 1 and 3) are the same; for creating the bot and filling in the settings, follow [Telegram](./telegram) or [Slack](./slack) instead.

::: tip When you're done you'll have
- A Claude in your Discord server that answers when you @mention it
- (Optional) A channel where Claude can read and write files in your project
:::

## 1. Prepare your environment

You need a Linux or macOS machine (on Windows, use WSL) that stays on while the bot runs.

| Requirement | How to check |
|---|---|
| Node.js 26 or later | `node --version` |
| pnpm 12 | `pnpm --version`. If it's missing, run `corepack enable` or `npm install --global pnpm@12` |
| git | `git --version` |
| A way for Claude to sign in (pick one) | See below |

**How Claude signs in** — pick one:

- **Claude account (subscription)**: [install Claude Code](https://code.claude.com/docs) on this machine, run `claude` once, and follow the prompts to sign in. The bot reuses that sign-in, and usage counts against your subscription
- **API key**: create an API key in the [Claude Console](https://platform.claude.com/) and put it in `ANTHROPIC_API_KEY` in `.env` in step 4. You pay per use

## 2. Create a Discord bot

1. Open the [Discord Developer Portal](https://discord.com/developers/applications), click **New Application**, and give it a name
2. On the **General Information** page, copy the **Application ID** and keep it handy
3. On the **Bot** page:
   - Click **Reset Token**, copy the token, and keep it handy (it's shown only once)
   - Scroll down to **Privileged Gateway Intents**, turn on **Message Content Intent**, and click **Save Changes**. Without it, the bot can't see message content
4. On the **Installation** page, under **Installation Contexts**, check **Guild Install** (you can uncheck User Install) and click **Save Changes**. If only User Install is checked, the commands show up as "Unknown Integration" in your server
5. On the **OAuth2** page → **OAuth2 URL Generator**:
   - Under Scopes, check `bot` and `applications.commands`
   - Under Bot Permissions, check: View Channels, Send Messages, Send Messages in Threads, Read Message History, Attach Files, Use Application Commands
   - Copy the generated URL at the bottom, open it in your browser, choose your server, and click **Authorize**
6. Turn on Developer Mode in Discord (**User Settings → Advanced → Developer Mode**), then:
   - Right-click your server name → **Copy Server ID**, and keep it handy
   - Right-click your own avatar → **Copy User ID**, and keep it handy

You should now have four values: the token, the Application ID, the server ID, and your user ID.

## 3. Get the source and build it

```sh
git clone <repo URL> claude-chat-bridge
cd claude-chat-bridge
pnpm install
pnpm build
```

## 4. Fill in the configuration

```sh
cp .env.example .env && chmod 600 .env
cp config.example.yaml config.yaml
```

Edit `.env` and fill in the values from step 2:

```sh
DISCORD_BOT_TOKEN=token from step 2
DISCORD_APP_ID=Application ID from step 2
DISCORD_DEV_GUILD_ID=server ID from step 2
# Only needed when signing in with an API key
ANTHROPIC_API_KEY=
```

`DISCORD_DEV_GUILD_ID` registers the slash commands in this one server only, so they work right away. If you leave it empty, the commands are registered globally and may take a while to appear.

Edit `config.yaml` and change these three values (leave the rest for now):

```yaml
owners:
  - discord:123456789012345678   # replace with your user ID from step 2, prefixed with discord:
workspaceRoots:
  - /home/you/projects           # directories Claude may work in; start with wherever you keep your projects
chatSandboxDir: /home/you/.local/share/claude-bridge/sandbox   # empty directory used in chat-only mode; created if missing
```

For what each field means, see [Configuration](./configuration).

## 5. Start the bot

```sh
pnpm start
```

This line means it started successfully:

```json
{"level":30,...,"platforms":["discord"],"msg":"bridge started"}
```

If you see `invalid configuration`, every problematic setting is listed below it. Fix them and start again. For other errors, see [Troubleshooting](./troubleshooting).

Press `Ctrl+C` to stop the bot.

## 6. Open a channel and start talking

By default the bot doesn't respond in any channel. Go to the channel you want to use:

1. Type `/coffee`, pick `channel` → `on` from the menu, and send it. The bot replies 「✅ 已開放這個頻道。」 ("This channel is now open", visible only to you)
2. Send `@YourBot Hi, please introduce yourself`

The bot first shows 「⏳ 思考中…」 ("Thinking…"), then updates the same message as the answer is generated. When it's done, the status line shows the time taken and the cost.

::: info Bot messages are in Traditional Chinese
The bot's own status messages and button labels, like the ones above, are only in Traditional Chinese. This guide adds an English gloss next to each one.
:::

::: tip Don't want to @mention the bot every time?
Run `/coffee channel mention` in that channel and set `state` to `off`. From then on, every message in the channel goes to Claude. This works well for channels dedicated to the bot.
:::

## 7. Let Claude work in a project (optional)

Run this in the channel:

```
/coffee cwd set path:/home/you/projects/my-app
```

The path must be under `workspaceRoots` in `config.yaml`. From then on, Claude can read code, edit files, and run commands in this channel. Before editing files or running commands, the bot posts confirmation buttons:

- **允許** (Allow): allow this once
- **這個 session 都允許** (Allow for this session): don't ask again for the same kind of action (resets after `/coffee new`)
- **拒絕** (Deny)

Try it: `@YourBot What does this project do?`

## Done! What's next

- [Talking to Claude](./usage): everyday use, attachments, and what to do when something goes wrong
- [Working directories and permissions](./workspace): permission prompts and permission modes
- [Old conversations and the claude CLI](./sessions): find old conversations, continue on your computer, share memory
- [Access control](./access): let others use the bot, appoint Admins, open up DMs
- [Command reference](./commands): every command
- Keep the bot running long-term: [deploy with Docker](./docker) or [run it with systemd](./operations#running-with-systemd)
- Add [Telegram](./telegram) or [Slack](./slack)
