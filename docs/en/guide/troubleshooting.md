# Troubleshooting

First set `LOG_LEVEL` in `.env` to `debug` and restart. Most problems show their cause in the log.

## Startup fails

| Log message | Cause and fix |
|---|---|
| `invalid configuration` | The configuration is wrong. `issues` lists each problem, for example `owners: ...` or `DISCORD_BOT_TOKEN is required when adapters.discord.enabled is true`. Fix them as listed |
| `config file not found: ./config.yaml` | There is no `config.yaml`, or the bot isn't running from the repo root. Start it with `pnpm start`, or set `BRIDGE_CONFIG` in `.env` to the full path |
| `config.yaml: unknown key ...` | `config.yaml` has a mistyped or nonexistent key. Compare with [Configuration](./configuration) |
| `no platform adapter is enabled` | No platform under `adapters` has `enabled: true` |
| Platform connection failed (`PLATFORM_API`) | The token is wrong or expired. Generate a new token and update `.env` |
| Database version is newer than the code | You switched back to older code. Update the code, or restore a database backup from the matching version |

## The bot doesn't respond

Check these in order:

1. **Is it working but not done yet?** When the channel's reply style is `quiet`, the bot shows only the typing indicator until it's done (on Slack, not even that), then sends the reply. Check the reply style in `/coffee channel show`; to see progress, run `/coffee channel reply live`
2. **Did Claude choose not to reply?** With `/coffee channel skip on`, Claude leaves messages it thinks need no reply unanswered and deletes its "thinking" message. Check the skip setting in `/coffee channel show`; the log records `reply skipped by Claude` with the reason. To get a reply every time, run `/coffee channel skip off`
3. **Is the bot paused?** If `/coffee status` shows it's paused, ask an Owner to run `/coffee resume` (see [Pausing every channel](./operations#pausing-every-channel))
4. **Is the channel open?** Run `/coffee channel show` in the channel. If it isn't open, run `/coffee channel on`
5. **Did you @mention the bot?** By default you have to @mention the bot or reply to one of its messages. To skip the @mention, run `/coffee channel mention off`
6. **Is another bot calling it?** By default the bot ignores other bots. Run `/coffee channel bots on` in the channel, and the other bot still has to @mention or reply to the bot
7. **Are you on the user list?** When the list isn't empty, only people on it can use the bot. `/coffee member list` shows the list
8. **Can the bot see messages?**
   - Discord: turn on **Message Content Intent** in the Developer Portal
   - Telegram: turn off privacy mode for groups (then remove the bot from the group and add it back), or make the bot an admin
   - Slack: add the bot to the channel with `/invite` first
9. **Check the log**: with `LOG_LEVEL=debug`, ignored messages are logged as `message ignored` with a reason:

| `reason` | Meaning |
|---|---|
| `channel_disabled` | The channel isn't open |
| `not_addressed` | The bot wasn't @mentioned |
| `user_not_allowed` | Not on the user list (or DM allowlist) |
| `dm_disabled` | The DM policy is `disabled` |
| `bots_not_allowed` | Sent by another bot, but the channel doesn't have `channel bots on` (or it's a DM) |

Also, messages from banned users are logged as `message ignored: banned`, and when another bot sends too many messages in a row the log shows `bot message ignored: too many in a row`.

## The bot responds, but Claude fails

| Symptom | Cause and fix |
|---|---|
| Every turn fails, and the log mentions login, authentication or 401 | Claude Code has no way to sign in. When running locally, run `claude` and sign in first, or set `ANTHROPIC_API_KEY` in `.env`. For Docker, see [How Claude signs in](./docker#_3-how-claude-signs-in); for the systemd service, see [How Claude signs in](./systemd#how-claude-signs-in) |
| Nothing changes after editing `.env` | You need to restart the bot |
| 「已達單一回合的費用上限，已停止。」 ("Reached the cost limit for a single turn; stopped.") | Spending passed `limits.maxBudgetUsdPerTurn`. It counts everything the Claude Code process has spent since it started, so several messages in a busy channel add up. `/coffee new` or `!clear` starts the count over; you can also raise it, or set it to `-1` for no limit |
| 「似乎卡住了」 ("seems stuck") | Claude made no progress for a long time. Press **中斷** (Stop) or run `/coffee stop`, then try asking a different way |

## Commands

| Symptom | Cause and fix |
|---|---|
| Discord shows "Unknown Integration" when you run a command, or the invite URL shows `Install type not supported` | **Guild Install** isn't checked on the **Installation** page of the Developer Portal. Check it, save, restart the bot (to re-register commands), then press `Ctrl+R` to reload Discord |
| Slash commands don't appear in Discord | Without `DISCORD_DEV_GUILD_ID`, global commands can take a while. Set it to your server ID and restart, and they appear right away. Also make sure you checked `applications.commands` when inviting the bot |
| Slack says the command can't be found | The command is missing from the manifest. Update the app settings with the manifest from [Slack](./slack#_1-create-the-slack-app-from-a-manifest) |
| After updating, Discord still shows the old `/new`, `/access` | All commands now live under `/coffee` (or the name set in `commands.name`). Restart the bot and press `Ctrl+R` to reload Discord; the old commands disappear |
| 「你沒有使用這個指令的權限。」 ("You don't have permission to use this command.") | The command needs a higher role. See [Commands](./commands) |
| `/coffee cwd set` is rejected | The path isn't absolute, doesn't exist, or isn't under `workspaceRoots` (symlinks are resolved first). Edit `workspaceRoots` in `config.yaml` and restart |
| `/coffee model` says it can't find the model | The name isn't in the list of models Claude Code offers. Retype it from the list in the reply. Aliases and full IDs both work, case doesn't matter, and you can add `[1m]` for the 1M context window |
| `/coffee model` switches but says the model wasn't checked | The bot couldn't get the model list just then (the log shows `listing models failed; the model name goes unchecked`), so it switched without checking. If the name was wrong, Claude reports an error on the next message; switch back with `/coffee model` |
| `/coffee member add @name` doesn't work on Telegram | Telegram can't look up users by @username. Use the numeric ID instead, or [pair with a pairing code](./access#approving-with-a-pairing-code) |

## Buttons

| Symptom | Cause and fix |
|---|---|
| Pressing a button does nothing (Slack) | **Interactivity** isn't turned on in the app settings |
| 「這個按鈕已經失效了。」「這個確認已經失效了。」 ("This button has expired." / "This prompt has expired.") | The bot restarted, the prompt timed out, or the turn already ended. Send your message again |
| 「你沒有權限回答這個確認。」 ("You don't have permission to answer this prompt.") | Only the person who started the turn, an Admin or an Owner can answer a permission prompt |

## Attachments

| Symptom | Cause and fix |
|---|---|
| Attachment download fails (Slack) | The app is missing the `files:read` scope. Add it and reinstall the app |
| Attachment download fails (Telegram) | The file is over Telegram's 20 MB limit |
| File too large | The file is over `limits.attachmentMaxBytes` (25 MB by default) |

## Chat history

| Symptom | Cause and fix |
|---|---|
| Claude says it can't see earlier messages | Chat history is off in this channel (check with `/coffee channel show`, turn it on with `/coffee channel history on`), or you're on Telegram, which doesn't support it. You can also reply to the message and address the bot |
| Claude doesn't see the message you replied to | Its author is banned, or the bot can't read that message (Discord needs the Read Message History permission). The log shows `referenced message lookup failed` |
| Reading chat history fails | Discord is missing the Read Message History permission, or the Slack app is missing scopes such as `channels:history`. The log shows `reading chat history failed` |

## Schedules and reminders

| Symptom | Cause and fix |
|---|---|
| `/coffee schedule` and `/coffee remind` don't appear | `scheduler.enabled: true` isn't set in `config.yaml`. Restart after the change, and press `Ctrl+R` in Discord |
| Times are off by several hours | Wrong time zone. Set `scheduler.timezone` in `config.yaml`, for example `Asia/Taipei` |
| Nothing happens at the scheduled time | The bot was paused with `/coffee pause` (the log shows `task skipped: bot paused`), or the channel was closed, or the person who created the task can no longer use the channel or was banned (the log shows `task skipped`) |
| A task stops halfway | It's waiting on a permission prompt nobody answered. Use `acceptEdits` or `auto` mode in channels with schedules, or keep tasks to things that don't need a prompt |

## systemd service

| Symptom | Cause and fix |
|---|---|
| The install script says `node is not on PATH` | With nvm, run `source ~/.nvm/nvm.sh` before the script. Don't run the script with `sudo`: root doesn't have your nvm |
| The install script warns `claude-bridge cannot use ...` | `claude-bridge` has no access to a directory in `config.yaml`. Use a directory under `/var/lib/claude-bridge`, or grant access as in [Workspaces](./systemd#workspaces) |
| Startup fails and the log says it can't read `config.yaml` or `.env` | The file permissions changed. Run `sudo chown root:claude-bridge /etc/claude-bridge/{config.yaml,.env}` and `sudo chmod 640 /etc/claude-bridge/{config.yaml,.env}` |
| `/coffee cwd set` works, but Claude says it can't edit files | The directory is under `workspaceRoots`, but `claude-bridge` can't write to it. Grant access as in [Workspaces](./systemd#workspaces) |
| Changed settings have no effect | Edit the files in `/etc/claude-bridge`, not the `config.yaml` in the repository, then run `sudo systemctl restart claude-bridge` |

## Docker

| Symptom | Cause and fix |
|---|---|
| `config.yaml` is a folder | `config.yaml` didn't exist before startup. Delete the folder and run `cp config.example.yaml config.yaml` |
| Claude can't edit files in `projects/` | The files aren't owned by UID 1001. Run `sudo chown -R 1001:1001 projects` |
| Conversations don't continue after a restart | The `claude-home` volume was deleted (for example by `docker compose down -v`) |
| Status stays `unhealthy` | A platform isn't connected. Check `docker compose logs` for the reason |

If you still can't solve it, report the issue with a `LOG_LEVEL=debug` log attached (tokens are masked automatically).
