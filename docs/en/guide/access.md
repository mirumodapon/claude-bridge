# Access control

By default the bot listens only to the Owner, and every channel is closed. This page explains how to open channels, let other people use the bot, allow direct messages, and deal with other bots and troublemakers.

- All of this is done with commands and stored in the database, so it survives restarts.
- Only the Owner can use the commands on this page (`channel`, `member`, `dm`, `ban`), and their replies are visible only to you.
- For the full list of commands and arguments, see the [command reference](./commands#channel-opening-channels).

## Three roles

| Role | How you get it | Scope |
|---|---|---|
| **Owner** | `owners` in `config.yaml` | All channels on all platforms |
| **Admin** | `/coffee member admin @someone` | Only the channel where the command was run |
| **User** | On the user list once the channel is open; if the list is empty, everyone in the channel | Only that channel |

For which commands each role can use, see the [command reference](./commands#roles).

## Opening a channel

Run this in the channel you want to open:

```
/coffee channel on
```

**The bot doesn't respond to any conversation in a channel that isn't open.** Only the Owner's management commands work there. `/coffee channel show` displays all of the channel's current settings.

Once it's open, you can adjust:

| To | Command |
|---|---|
| Send every message to Claude without needing @bot | `/coffee channel mention off` |
| Hide the `✅ 完成 · 時間 · 費用` ("done · time · cost") line at the end of replies | `/coffee channel footer off` |
| Send the reply in one go when it's done instead of editing it as it goes | `/coffee channel reply final` or `quiet` (see [Changing how replies appear](./usage#changing-how-replies-appear)) |
| Stop Claude from reading and writing memory | `/coffee channel memory off` |
| Stop Claude from reading the chat history | `/coffee channel history off` |
| Let Claude leave some messages unanswered | `/coffee channel skip on` (see [Letting Claude skip a reply](./usage#letting-claude-skip-a-reply)) |
| Close the channel | `/coffee channel off` |

## Deciding who can use it

**When the user list is empty, anyone in the channel can use the bot.** Once you add the first person, only people on the list (plus Admins and the Owner) can use it.

| To | Command |
|---|---|
| Add someone to the user list | `/coffee member add @someone` |
| Remove someone from the list | `/coffee member remove @someone` |
| Make someone an Admin of this channel | `/coffee member admin @someone` |
| Remove someone's Admin role | `/coffee member unadmin @someone` |
| Show the list | `/coffee member list` |

Instead of `@someone` you can also give a user ID (`123456789012345678`) or the full form (`discord:123456789012345678`). On Telegram, use the numeric ID.

### Common setups

**Just you**: open the channel, then add yourself to the list. The Owner can always use the bot; adding yourself just makes the list non-empty, so nobody else can:

```
/coffee channel on
/coffee member add @yourself
```

**Shared by a team**: just open the channel and everyone can talk to Claude. Make people you trust Admins.

**A channel dedicated to the bot**: open it, then run `/coffee channel mention off` so you don't need to @ every time.

## Direct messages

The same rules apply to DMs on every platform, controlled by the **DM policy**. The Owner can always DM the bot, and each person's DM with the bot is a separate conversation.

| Policy | Who can DM the bot |
|---|---|
| `allowlist` (default) | Only people on the DM allowlist |
| `pairing` | People on the allowlist; strangers get a pairing code and are added to the list once the Owner approves |
| `off` | Only the Owner |

| To | Command |
|---|---|
| Change the policy | `/coffee dm policy pairing` |
| Allow someone to DM the bot | `/coffee dm allow @someone` |
| Revoke someone's DM access | `/coffee dm remove @someone` |
| Show the policy and list | `/coffee dm show` |

### Approving with a pairing code

Useful when you don't know the other person's user ID, for example on Telegram:

1. The Owner runs `/coffee dm policy pairing`.
2. The other person DMs the bot, and the bot replies with a 6-character pairing code, e.g. `ABC234`.
3. They tell you the code.
4. You run `/coffee dm pair ABC234` anywhere, and they're added to the DM allowlist.

Codes expire after 1 hour. At most 3 unapproved codes can exist at once, and the same person gets at most two replies, to prevent spam.

`access.dm` in `config.yaml` only sets the initial values. Once you've changed anything with `/coffee dm`, the database takes over and further edits to `config.yaml` have no effect.

## Other bots and apps

By default the bot ignores messages from other bots, apps, and webhooks. To let them call Claude too (for example, so another bot can forward notifications to Claude), run this in that channel:

```
/coffee channel bots on
```

Once it's on:

- Other bots **must @ the bot or reply to it** to get a response, even if the channel has `mention off`. This keeps two bots from replying to each other forever.
- After 5 bot messages in a row, the bot waits for a human to say something before it responds to bots again. Set the number with `/coffee channel bots on 10` (1–9999, or `-1` for no limit; with no limit two bots may keep answering each other, so use it with care); the default comes from `defaults.botMessagesInARow` in `config.yaml`.
- Bots are always treated as the User role and can't use management commands, even if they've been made Admin.
- If the channel has a user list, bots must be on it too: `/coffee member add @some-bot`.
- Other bots are never accepted in DMs.
- **Telegram**: Telegram doesn't deliver other bots' messages to bots, so this setting has no effect.
- **Slack**: the bot must be invited to the channel to receive messages from other apps.

## ban: ignoring someone completely

```
/coffee ban add @someone
```

The bot ignores a banned person (or bot) completely: their messages, commands, and button presses in **every channel and DM** get no response at all, even if they're on the user list or are an Admin. Schedules and reminders they created don't run either.

- Lift a ban with `/coffee ban remove @someone`; see the list with `/coffee ban list`.
- The Owner can't be banned.
- On Discord, when a banned person runs a command, they see "The application did not respond".

## Audit log

Every change to access settings, every management command, and the result of every permission prompt (who allowed or denied what) is written to the `audit_log` table in the database.
