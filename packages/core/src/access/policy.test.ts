import type { ScopeRecord } from '@repo/db'
import { describe, expect, it } from 'vitest'

import type { IncomingMessage } from '../platform.js'
import { type AccessContext, checkMessage, hasLevel, resolveLevel } from './policy.js'

const scope = (overrides: Partial<ScopeRecord> = {}): ScopeRecord => ({
  scopeKey: 'discord:g1:c1',
  enabled: true,
  requireMention: true,
  allowBots: false,
  memory: null,
  showFooter: null,
  replyStyle: null,
  botMessageLimit: null,
  chatHistory: null,
  skipReply: null,
  allowFrom: [],
  admins: [],
  cwd: null,
  allowedTools: null,
  systemPrompt: null,
  defaultModel: null,
  loadProjectSettings: null,
  ...overrides,
})

const ctx = (overrides: Partial<AccessContext> = {}): AccessContext => ({
  owners: ['discord:owner'],
  dm: { policy: 'allowlist', allowFrom: [] },
  scope: scope(),
  ...overrides,
})

const channelMessage = (author: string, addressedToBot = true): IncomingMessage => ({
  ref: { platform: 'discord', spaceId: 'g1', channelId: 'c1' },
  messageId: 'm1',
  author: { id: author, name: author },
  text: 'hi',
  attachments: [],
  addressedToBot,
  receivedAt: new Date(0),
})

const dmMessage = (author: string): IncomingMessage => ({
  ...channelMessage(author),
  ref: { platform: 'discord', spaceId: 'dm', channelId: 'd1' },
})

describe('checkMessage in channels', () => {
  it('ignores channels that are not enabled, even for owners', () => {
    expect(checkMessage(channelMessage('discord:owner'), ctx({ scope: undefined }))).toEqual({
      allowed: false,
      reason: 'channel_disabled',
    })
    expect(
      checkMessage(channelMessage('discord:owner'), ctx({ scope: scope({ enabled: false }) })),
    ).toEqual({
      allowed: false,
      reason: 'channel_disabled',
    })
  })

  it('ignores messages that do not address the bot when a mention is required', () => {
    expect(checkMessage(channelMessage('discord:u1', false), ctx())).toEqual({
      allowed: false,
      reason: 'not_addressed',
    })
  })

  it('accepts unaddressed messages when the channel does not require a mention', () => {
    const decision = checkMessage(
      channelMessage('discord:u1', false),
      ctx({ scope: scope({ requireMention: false }) }),
    )

    expect(decision).toEqual({ allowed: true, level: 'user' })
  })

  it('lets anyone in when the allowlist is empty', () => {
    expect(checkMessage(channelMessage('discord:anyone'), ctx())).toEqual({
      allowed: true,
      level: 'user',
    })
  })

  it('rejects users missing from a non-empty allowlist', () => {
    const decision = checkMessage(
      channelMessage('discord:u2'),
      ctx({ scope: scope({ allowFrom: ['discord:u1'] }) }),
    )

    expect(decision).toEqual({ allowed: false, reason: 'user_not_allowed' })
  })

  it('grants admins and owners their level', () => {
    const context = ctx({ scope: scope({ allowFrom: ['discord:u1'], admins: ['discord:admin'] }) })

    expect(checkMessage(channelMessage('discord:admin'), context)).toEqual({
      allowed: true,
      level: 'admin',
    })
    expect(checkMessage(channelMessage('discord:owner'), context)).toEqual({
      allowed: true,
      level: 'owner',
    })
  })
})

const fromBot = (addressedToBot: boolean, ref = channelMessage('discord:bot').ref) => ({
  ...channelMessage('discord:bot', addressedToBot),
  ref,
  fromBot: true,
})

describe('checkMessage from bots', () => {
  it('ignores bots unless the channel allows them', () => {
    expect(checkMessage(fromBot(true), ctx())).toEqual({
      allowed: false,
      reason: 'bots_not_allowed',
    })
  })

  it('lets bots in as users, by mention or reply only', () => {
    const allowing = ctx({ scope: scope({ allowBots: true, requireMention: false }) })

    expect(checkMessage(fromBot(true), allowing)).toEqual({ allowed: true, level: 'user' })
    expect(checkMessage(fromBot(false), allowing)).toEqual({
      allowed: false,
      reason: 'not_addressed',
    })
  })

  it('holds bots to the user list, and never above user level', () => {
    const listed = scope({ allowBots: true, allowFrom: ['discord:bot'], admins: ['discord:bot'] })
    const unlisted = scope({ allowBots: true, allowFrom: ['discord:someone'] })

    expect(checkMessage(fromBot(true), ctx({ scope: listed }))).toEqual({
      allowed: true,
      level: 'user',
    })
    expect(checkMessage(fromBot(true), ctx({ scope: unlisted }))).toEqual({
      allowed: false,
      reason: 'user_not_allowed',
    })
  })

  it('never takes bots in direct messages', () => {
    const dm = { platform: 'discord' as const, spaceId: 'dm', channelId: 'd1' }
    expect(
      checkMessage(
        fromBot(true, dm),
        ctx({ dm: { policy: 'allowlist', allowFrom: ['discord:bot'] } }),
      ),
    ).toEqual({
      allowed: false,
      reason: 'bots_not_allowed',
    })
  })
})

describe('checkMessage in direct messages', () => {
  it('always accepts owners', () => {
    expect(checkMessage(dmMessage('discord:owner'), ctx())).toEqual({
      allowed: true,
      level: 'owner',
    })
  })

  it('accepts allowlisted users only', () => {
    const context = ctx({ dm: { policy: 'allowlist', allowFrom: ['discord:u1'] } })

    expect(checkMessage(dmMessage('discord:u1'), context)).toEqual({ allowed: true, level: 'user' })
    expect(checkMessage(dmMessage('discord:u2'), context)).toEqual({
      allowed: false,
      reason: 'user_not_allowed',
    })
  })

  it('rejects everyone but owners when DMs are disabled', () => {
    const context = ctx({ dm: { policy: 'disabled', allowFrom: ['discord:u1'] } })

    expect(checkMessage(dmMessage('discord:u1'), context)).toEqual({
      allowed: false,
      reason: 'dm_disabled',
    })
  })
})

describe('resolveLevel', () => {
  it('lets owners act in channels that are not enabled', () => {
    const ref = { platform: 'discord' as const, spaceId: 'g1', channelId: 'c1' }

    expect(resolveLevel('discord:owner', ref, ctx({ scope: undefined }))).toBe('owner')
    expect(resolveLevel('discord:u1', ref, ctx({ scope: undefined }))).toBeNull()
  })
})

describe('hasLevel', () => {
  it('orders user < admin < owner', () => {
    expect(hasLevel('owner', 'admin')).toBe(true)
    expect(hasLevel('admin', 'admin')).toBe(true)
    expect(hasLevel('user', 'admin')).toBe(false)
  })
})
