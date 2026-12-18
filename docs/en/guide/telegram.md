# Telegram

You can use Telegram on its own or alongside Discord and Slack. First prepare your environment by following [Getting started](./getting-started) (steps 1 and 3), then come back here.

## 1. Create the bot

1. Open [@BotFather](https://t.me/BotFather) in Telegram and send `/newbot`
2. Follow the prompts to enter a display name and a username (it must end in `bot`)
3. BotFather gives you a token like `123456789:AAH...`. Keep it handy

### To use it in groups: turn off privacy mode

Telegram bots have privacy mode on by default. In groups they only receive commands and replies to the bot's own messages: **they can't see ordinary group messages**, so @mentioning the bot or using `channel mention off` may get no response.

1. Send `/setprivacy` to @BotFather, choose your bot, and choose **Disable**
2. **Remove the bot from the group and add it back** for the change to take effect

Alternatively, make the bot a group admin; admins aren't restricted by privacy mode. If you'll only use the bot in DMs, you can skip this step.

You don't need to set commands with `/setcommands`; the bot registers them automatically on startup.

## 2. Find your user ID

Your Telegram user ID is a number (not your @username). DM [@userinfobot](https://t.me/userinfobot) and it replies with your ID.

## 3. Configure

`.env`:

```sh
TELEGRAM_BOT_TOKEN=123456789:AAH...
```

`config.yaml`:

```yaml
owners:
  - telegram:12345678        # your user ID, prefixed with telegram:
  # - discord:...            # list your Discord ID too if you also use Discord

adapters:
  discord:
    enabled: false           # turn off if you don't use Discord, otherwise a Discord token is required
  telegram:
    enabled: true
```

Run `pnpm build && pnpm start`. When the log shows `"platforms":["telegram"]` and `bridge started`, you're set.

## 4. Start using it

- **DMs**: the Owner can simply DM the bot
- **Groups**: add the bot to a group, have the Owner send `/coffee channel on` in the group, then send `@YourBot hello`

In groups, replying to one of the bot's messages also counts as talking to it. In forum-style groups, all topics share one session, and replies go to the topic you posted in.

## Writing commands

Telegram's command menu has only `/coffee`. Write the subcommand and arguments right after it:

| Form | Examples |
|---|---|
| The rest of the text is the main argument | `/coffee chat take a look at this error`, `/coffee model claude-opus-5-5`, `/coffee mode plan`, `/coffee cwd set /home/you/projects/app` |
| `name:value` | `/coffee new title:refactor` |
| Quote values that contain spaces | `/coffee new title:"weekly report bot"` |
| Switches: writing the name turns it on | `/coffee stop all`, `/coffee session list all` |

If a group has several bots, you can write `/coffee@YourBot new`.

To specify a user, use their numeric ID (`/coffee member add 12345678`). Telegram @usernames can't be resolved to IDs.

## Differences from Discord

- **No "only you can see this" messages**: when you run commands like `/coffee channel show` or `/coffee status` in a group, the reply is sent to you as a DM instead. If you've never DMed the bot (Telegram doesn't let bots message strangers first), the reply goes to the group. DM the bot once beforehand to avoid this
- **File size**: Telegram only lets bots download files up to 20 MB
- **No chat history**: Telegram doesn't let bots read earlier messages, so `/coffee channel history` has no effect here. To show Claude a message, reply to it and address the bot
- Messages received while the bot was offline are skipped on startup, not caught up
- After the bot restarts, buttons on old messages stop working
