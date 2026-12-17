# ADR-0003: One session per channel

- Status: Accepted
- Date: 2026-12-16

## Context

Spec v0.3 used the conversation thread as the session unit: when someone @mentioned the bot in a channel, the bot opened a thread automatically, and each thread was its own session. The user corrected the requirement: **each channel has its own session**, not each thread.

## Decision

- A channel (including a DM channel) is one session. The `sessionKey` is `platform:spaceId:channelId`, the same as the `scopeKey`
- The bot doesn't open threads automatically; it replies where the user spoke
- Messages in a thread under a channel belong to the parent channel's session. Replies are posted in that thread (each Turn's renderer is created from the ref of the message that triggered it)
- `/new` clears the context and starts a new session, replacing `/reset`. `/fork` is removed from the requirements
- The rule "threads opened by the bot don't need an @mention" is removed too. `addressedToBot` looks only at @mentions, replies to the bot's messages and DMs
- `PlatformAdapter.openThread` is removed

## Alternatives considered

- **One session per thread, plus another for the channel itself**: doesn't match the user's correction, and splits the context within a single channel
- **Ignore threads entirely**: users may still @mention the bot in a thread, and ignoring them would make the bot look broken

## Consequences

- Messages from multiple people and multiple threads in the same channel share one context and are queued in order of arrival (spec §9, item 3)
- Channels used for a long time build up long context, which relies on `/new` or Claude Code's own compaction
- Sessions and scopes are one-to-one and the two keys have the same value, but the code keeps both names to express their purpose
