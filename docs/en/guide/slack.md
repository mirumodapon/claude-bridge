# Slack

Slack connects over Socket Mode, so you don't need a public URL or open firewall ports. First prepare your environment by following [Getting started](./getting-started) (steps 1 and 3), then come back here.

## 1. Create the Slack app from a manifest

1. Open <https://api.slack.com/apps> → **Create New App** → **From a manifest**
2. Choose the workspace to install it in
3. Choose **YAML**, paste in the whole block below (you can change `name` and `display_name`), then click **Next** → **Create**

```yaml
display_information:
  name: Claude
features:
  bot_user:
    display_name: Claude
    always_online: true
  app_home:
    messages_tab_enabled: true
    messages_tab_read_only_enabled: false
  slash_commands:
    - command: /coffee
      description: Talk to Claude and manage this bot
      usage_hint: "help | chat | new | stop | status | model | mode | session | system | cwd | channel | member | dm | ban | schedule | remind | usage | pause | resume | reload"
      should_escape: true
oauth_config:
  scopes:
    bot:
      - app_mentions:read
      - channels:history
      - groups:history
      - im:history
      - mpim:history
      - chat:write
      - files:read
      - files:write
      - commands
      - users:read
settings:
  event_subscriptions:
    bot_events:
      - app_mention
      - message.channels
      - message.groups
      - message.im
      - message.mpim
  interactivity:
    is_enabled: true
  socket_mode_enabled: true
  token_rotation_enabled: false
```

::: warning The command name must match config.yaml
`/coffee` in the manifest must match `commands.name` in `config.yaml` (default: `coffee`). For example, if you change it to `claude`, the manifest must say `command: /claude` too.
:::

## 2. Get the two tokens

1. **Basic Information** → **App-Level Tokens** → **Generate Token and Scopes**:
   - Use any name and pick the `connections:write` scope
   - The generated `xapp-...` token is your `SLACK_APP_TOKEN`
2. **Install App** → **Install to Workspace** → Allow
   - The **Bot User OAuth Token** (`xoxb-...`) is your `SLACK_BOT_TOKEN`

## 3. Find your member ID

In Slack, click your avatar → **Profile** → **⋮** → **Copy member ID**. It looks like `U0123ABCD`.

## 4. Configure

`.env`:

```sh
SLACK_BOT_TOKEN=xoxb-...
SLACK_APP_TOKEN=xapp-...
```

`config.yaml`:

```yaml
owners:
  - slack:U0123ABCD          # your member ID, prefixed with slack:

adapters:
  discord:
    enabled: false           # turn off if you don't use Discord
  slack:
    enabled: true
```

Run `pnpm build && pnpm start`. When the log shows `"platforms":["slack"]` and `bridge started`, you're set.

## 5. Start using it

1. In the channel you want to use, type `/invite @Claude` (your bot's name) to add the bot
2. The Owner runs `/coffee channel on`
3. Send `@Claude hello`

You can also find the bot under **Apps** in the sidebar and DM it directly.

## Writing commands

Slack has only the `/coffee` command. Write the subcommand and arguments right after it, following the same rules as Telegram:

| Form | Examples |
|---|---|
| The rest of the text is the main argument | `/coffee chat take a look at this error`, `/coffee mode plan`, `/coffee cwd set /home/you/projects/app` |
| `name:value`; quote values that contain spaces | `/coffee new title:"weekly report bot"` |
| Switches: writing the name turns it on | `/coffee stop all`, `/coffee session list all` |
| You can @mention users directly | `/coffee member add @alice` |

If you get the syntax wrong, the bot replies with usage help instead of running anything. `/coffee help` lists every command you can use; see the [Command reference](./commands).

## Differences from Discord

- The bot doesn't "reply" to your message: a message in the channel gets an answer in the channel, and a message in a thread gets an answer in the thread
- Posting in a thread under a bot message counts as talking to the bot, even without an @mention
- Slash commands run in a thread are treated as channel-level (Slack doesn't provide thread information)
- Slack has no "typing" indicator; progress is shown in the reply's status line
- `@channel` and `@here` in Claude's replies don't actually notify everyone
