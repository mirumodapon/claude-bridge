# Schedules and reminders

Every chat (channel or DM) can have its own **schedules** and **reminders**. When the time comes, the bot posts a `⏰ 時間到` ("time's up") notice in that chat, then has Claude carry out the task you set. The reply goes straight to the chat.

- **Schedule**: a recurring task, e.g. summarize the news every morning, or remind everyone to submit their weekly report every Monday.
- **Reminder**: a one-time task, e.g. remind you about a meeting in 30 minutes, or check the deployment on the morning of December 20.

This feature is off by default. Turn it on in `config.yaml` first:

```yaml
scheduler:
  enabled: true
  timezone: Asia/Taipei # leave empty to use the system time zone (or the TZ env var)
  maxTasksPerChannel: 20 # per chat (1-200, or -1 for no limit)
```

Restart the bot and reload Discord once (`Ctrl+R` on Windows and Linux, `Cmd+R` on Mac, or reopen the mobile app). You'll then see `/coffee schedule` and `/coffee remind`.

## Reminders (one-time)

```
/coffee remind add when:30m task:Remind everyone about the meeting
/coffee remind add when:09:00 task:Summarize yesterday's issues
/coffee remind add when:2026-12-20 14:00 task:Check the deployment status
```

`when` can be:

| Format | Meaning |
|---|---|
| `30m`, `2h`, `1d`, `1h30m` | That long from now |
| `09:00` | The next 9:00 (tomorrow if it has already passed today) |
| `2026-12-20 09:00` | A specific date and time |

You can set a reminder up to one year ahead. A reminder is deleted automatically after it runs once.

## Schedules (recurring)

```
/coffee schedule add when:weekdays 09:00 task:Summarize today's top tech news
/coffee schedule add when:weekly mon 10:00 task:Remind everyone to fill in the weekly report
/coffee schedule add when:0 */4 * * * task:Check whether the website is up
```

`when` can be:

| Format | Meaning |
|---|---|
| `daily 09:00` (`每天 09:00`) | Every day at 9:00 |
| `weekdays 09:00` (`平日 09:00`) | Monday to Friday at 9:00 |
| `weekly mon 09:00` (`每週一 09:00`) | Every Monday at 9:00; Chinese forms `每週日` to `每週六` cover Sunday to Saturday |
| `hourly` (`每小時`) | Every hour, on the hour |
| cron, e.g. `0 9 * * 1-5` | Five fields: minute, hour, day of month, month, day of week |

The Chinese forms in parentheses work too.

Each run is a paid Claude turn, so a schedule can run at most once every 5 minutes.

## Commands

| Command | Role | What it does |
|---|---|---|
| `/coffee remind add <when> <task>` | User | Add a reminder |
| `/coffee remind list` | User | Show this chat's reminders |
| `/coffee remind remove <id>` | Creator or Admin | Cancel a reminder |
| `/coffee schedule add <when> <task>` | Admin | Add a schedule |
| `/coffee schedule list` | User | Show this chat's schedules and their next run time |
| `/coffee schedule remove <id>` | Creator or Admin | Delete a schedule |
| `/coffee schedule pause <id>` | Admin | Pause a schedule |
| `/coffee schedule resume <id>` | Admin | Resume a schedule |
| `/coffee schedule run <id>` | Admin | Run it once right now (doesn't change its regular times) |

IDs are 6 alphanumeric characters, shown when you add a task and in `list`. Each chat can only see and change its own schedules and reminders.

When you type commands as text in Telegram and Slack, write `when` and `task` as `key:"..."`, for example:

```
/coffee remind add when:"2026-12-20 14:00" task:"Check the deployment status"
/coffee schedule add when:"0 9 * * 1-5" task:"Summarize today's news"
```

## How tasks run

- **In the chat's session**: just like talking to Claude in the chat, the task continues the existing conversation and uses the chat's working directory, model, and permission mode.
- **As the person who created it**: if a permission prompt is needed, the buttons appear in the chat, and the creator or an Admin can press them. If nobody does, the action is denied when it times out.
- **When it won't run**: the channel has been closed, or the creator can no longer use the channel or has been banned. The schedule keeps advancing on time and resumes once the channel is opened again.
- **Times missed while the bot wasn't running**: after a restart, the task runs once to catch up (not once for every missed time), and the notice mentions the originally scheduled time.
- **Time zone**: all times use `scheduler.timezone`. If it isn't set, the `TZ` env var is used, and failing that, the system time zone.
