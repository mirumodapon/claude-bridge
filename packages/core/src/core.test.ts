import { type Database, openDatabase, type ScopeRecord } from '@repo/db'
import { afterEach, describe, expect, it } from 'vitest'

import { type CommandInvocation, commandPath } from './commands/spec.js'
import { READ_HISTORY_TOOL, SKIP_REPLY_TOOL } from './agent/options.js'
import type { AvailableModel } from './agent/factory.js'
import { createCore } from './core.js'
import type { ChatMessage, ConversationRef, IncomingMessage } from './platform.js'
import { FakeAdapter, type FakeAdapterOptions } from './testing/fake-adapter.js'
import { FakeAgent, type FakeAgentOptions, type FakeAgentScript } from './testing/fake-agent.js'
import { FakeClock } from './testing/fake-clock.js'
import { sdkInit, sdkResult, sdkTextDelta } from './testing/sdk-messages.js'
import { loadTestConfig, testConfig } from './testing/test-config.js'
import { SequentialIds, TestLogger } from './testing/test-logger.js'

const flush = async (): Promise<void> => {
  for (let i = 0; i < 50; i += 1) await Promise.resolve()
}

const channel: ConversationRef = { platform: 'discord', spaceId: 'g1', channelId: 'c1' }
const dm: ConversationRef = { platform: 'discord', spaceId: 'dm', channelId: 'd1' }

const message = (overrides: Partial<IncomingMessage> = {}): IncomingMessage => ({
  ref: channel,
  messageId: 'm1',
  author: { id: 'discord:u1', name: 'miru' },
  text: 'hello',
  attachments: [],
  addressedToBot: true,
  receivedAt: new Date(0),
  ...overrides,
})

const enabledScope = (overrides: Partial<ScopeRecord> = {}): ScopeRecord => ({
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

const quoteBy = (authorId: string): ChatMessage => ({
  messageId: 'q1',
  author: { id: authorId, name: 'Bob' },
  text: 'the build is red',
  sentAt: new Date(0),
  attachmentNames: [],
})

const MODELS: readonly AvailableModel[] = [
  { id: 'opus', resolvedId: 'claude-opus-5-5', displayName: 'Opus 5.5' },
  { id: 'sonnet', resolvedId: 'claude-sonnet-5-5', displayName: 'Sonnet 5.5' },
  { id: 'claude-opus-4-8', resolvedId: 'claude-opus-4-8', displayName: 'Opus 4.8' },
]

const databases: Database[] = []

afterEach(() => {
  for (const db of databases.splice(0)) db.close()
})

async function setup(
  scripts: readonly FakeAgentScript[] = [],
  db = openDatabase(':memory:'),
  clock = new FakeClock(1_000),
  yaml = '',
  adapterOptions: FakeAdapterOptions = {},
  agentOptions: FakeAgentOptions = {},
) {
  databases.push(db)
  const adapter = new FakeAdapter(adapterOptions)
  const agent = new FakeAgent(scripts, agentOptions)
  const logger = new TestLogger()
  const core = createCore({
    config: testConfig(yaml),
    db,
    agent,
    adapters: [adapter],
    clock,
    ids: new SequentialIds('turn'),
    logger,
    pairingCode: () => 'PAIR23',
    taskId: () => 'abc123',
    realpath: (path) =>
      path.startsWith('/home/bot/projects')
        ? Promise.resolve(path)
        : Promise.reject(new Error('ENOENT')),
  })
  await core.start()
  return { core, db, adapter, agent, clock, logger }
}

interface Invocation {
  readonly replies: { text: string; ephemeral: boolean }[]
  readonly inv: CommandInvocation
}

const invoke = (
  name: string,
  rawArgs: Record<string, unknown> = {},
  userId = 'discord:u1',
  ref: ConversationRef = channel,
): Invocation => {
  const replies: { text: string; ephemeral: boolean }[] = []
  // 'session assign' names a grouped command; a trailing space names only the group.
  const [first = '', ...rest] = name.split(' ')
  const isGrouped = rest.length > 0
  return {
    replies,
    inv: {
      ref,
      ...(isGrouped ? { group: first } : {}),
      name: isGrouped ? rest.join(' ') : first,
      rawArgs,
      user: { id: userId, name: userId },
      reply: (text, opts) => {
        replies.push({ text, ephemeral: opts?.ephemeral ?? false })
        return Promise.resolve()
      },
    },
  }
}

const run = async (
  adapter: FakeAdapter,
  ...args: Parameters<typeof invoke>
): Promise<Invocation['replies']> => {
  const { inv, replies } = invoke(...args)
  adapter.emitCommand(inv)
  await flush()
  return replies
}

describe('createCore message routing', () => {
  it('registers the built-in commands with every adapter', async () => {
    const { adapter } = await setup()

    expect(adapter.root).toBe('coffee')
    expect(adapter.commands.map(commandPath)).toEqual([
      'chat',
      'new',
      'stop',
      'status',
      'model',
      'mode',
      'session list',
      'session show',
      'session assign',
      'session delete',
      'system show',
      'system set',
      'system clear',
      'cwd show',
      'cwd set',
      'cwd clear',
      'cwd project',
      'channel show',
      'channel on',
      'channel off',
      'channel mention',
      'channel bots',
      'channel memory',
      'channel footer',
      'channel reply',
      'channel history',
      'channel skip',
      'member list',
      'member add',
      'member remove',
      'member admin',
      'member unadmin',
      'dm show',
      'dm policy',
      'dm allow',
      'dm remove',
      'dm pair',
      'ban add',
      'ban remove',
      'ban list',
      'usage',
      'pause',
      'resume',
      'reload',
      'help',
    ])
  })

  it('answers the bare root or a group with the commands the caller may use', async () => {
    const { adapter, db } = await setup()
    db.scopes.upsert(enabledScope())

    const [root] = await run(adapter, '')
    expect(root?.text).toContain('**/coffee 指令**')
    expect(root?.text).toContain('`/coffee session assign <id>`')
    expect(root?.text).not.toContain('channel on')

    const [owner] = await run(adapter, 'help', {}, 'discord:owner')
    expect(owner?.text).toContain('`/coffee channel mention <state>`')

    const [group] = await run(adapter, 'session ')
    expect(group?.text).toContain('session list')
    expect(group?.text).not.toContain('/coffee new')
  })

  it('shows the current model and mode when given no argument', async () => {
    const { adapter, db } = await setup()
    db.scopes.upsert(enabledScope())

    expect((await run(adapter, 'model'))[0]?.text).toContain('`claude-sonnet-5-5`')
    expect((await run(adapter, 'mode'))[0]?.text).toContain('目前的權限模式：「預設」')
  })

  it('ignores messages in channels that are not enabled', async () => {
    const { adapter, agent } = await setup()

    adapter.emitMessage(message())
    await flush()

    expect(adapter.renderers).toHaveLength(0)
    expect(agent.queries.flatMap((q) => q.received)).toHaveLength(0)
  })

  it('answers other bots only where allowed, and stops after a run of them', async () => {
    const { adapter, db, agent, logger } = await setup([[[sdkInit(), sdkResult('success')]]])
    db.scopes.upsert(enabledScope())
    const fromBot = message({ author: { id: 'discord:otherbot', name: 'bot' }, fromBot: true })
    const ignoredInARow = (): number =>
      logger.entries.filter((e) => e.msg === 'bot message ignored: too many in a row').length

    adapter.emitMessage(fromBot)
    await flush()
    expect(agent.queries).toHaveLength(0)

    const [reply] = await run(adapter, 'channel bots', { state: 'on' }, 'discord:owner')
    expect(reply?.text).toContain('其他 bot')
    expect(db.scopes.get('discord:g1:c1')?.allowBots).toBe(true)

    for (let i = 0; i < 6; i += 1) adapter.emitMessage({ ...fromBot, messageId: `b${i}` })
    await flush()
    expect(agent.queries).toHaveLength(1)
    expect(ignoredInARow()).toBe(1)

    adapter.emitMessage(message({ messageId: 'human' }))
    adapter.emitMessage({ ...fromBot, messageId: 'b6' })
    await flush()
    expect(ignoredInARow()).toBe(1)
  })

  it('lets a channel set how many bot messages in a row it answers', async () => {
    const { adapter, db, logger } = await setup([[[sdkInit(), sdkResult('success')]]])
    db.scopes.upsert(enabledScope())
    const fromBot = message({ author: { id: 'discord:otherbot', name: 'bot' }, fromBot: true })

    const [reply] = await run(adapter, 'channel bots', { state: 'on', limit: 2 }, 'discord:owner')
    for (let i = 0; i < 3; i += 1) adapter.emitMessage({ ...fromBot, messageId: `b${i}` })
    await flush()

    expect(reply?.text).toContain('連續 2 則')
    expect(db.scopes.get('discord:g1:c1')?.botMessageLimit).toBe(2)
    expect(
      logger.entries.filter((e) => e.msg === 'bot message ignored: too many in a row'),
    ).toHaveLength(1)
  })

  it('answers any number of bot messages in a row when the limit is -1', async () => {
    const { adapter, db, logger } = await setup([[[sdkInit(), sdkResult('success')]]])
    db.scopes.upsert(enabledScope())
    const fromBot = message({ author: { id: 'discord:otherbot', name: 'bot' }, fromBot: true })

    const [reply] = await run(adapter, 'channel bots', { state: 'on', limit: -1 }, 'discord:owner')
    for (let i = 0; i < 20; i += 1) adapter.emitMessage({ ...fromBot, messageId: `b${i}` })
    await flush()

    expect(reply?.text).toContain('不限制連續則數')
    expect(db.scopes.get('discord:g1:c1')?.botMessageLimit).toBe(-1)
    expect(
      logger.entries.filter((e) => e.msg === 'bot message ignored: too many in a row'),
    ).toHaveLength(0)
    expect(await run(adapter, 'channel show', {}, 'discord:owner')).toEqual([
      expect.objectContaining({ text: expect.stringContaining('不限連續則數') }),
    ])
  })

  it('refuses a bot message limit of 0 and accepts up to 9999', async () => {
    const { adapter, db } = await setup()

    const [zero] = await run(adapter, 'channel bots', { state: 'on', limit: 0 }, 'discord:owner')
    expect(zero?.text).toContain('參數不正確')
    const [max] = await run(adapter, 'channel bots', { state: 'on', limit: 9999 }, 'discord:owner')

    expect(max?.text).toContain('連續 9999 則')
    expect(db.scopes.get('discord:g1:c1')?.botMessageLimit).toBe(9999)
  })

  it('ignores banned people everywhere until they are unbanned', async () => {
    const { adapter, db, agent } = await setup([[[sdkInit(), sdkResult('success')]]])
    db.scopes.upsert(enabledScope())

    const [banned] = await run(adapter, 'ban add', { user: 'discord:u1' }, 'discord:owner')
    adapter.emitMessage(message())
    const commandReplies = await run(adapter, 'status', {}, 'discord:u1')
    await flush()

    expect(banned?.text).toContain('discord:u1')
    expect(agent.queries).toHaveLength(0)
    expect(commandReplies).toHaveLength(0)

    const [refused] = await run(adapter, 'ban add', { user: 'discord:owner' }, 'discord:owner')
    expect(refused?.text).toContain('Owner')
    expect(db.bans.has('discord:owner')).toBe(false)

    await run(adapter, 'ban remove', { user: 'discord:u1' }, 'discord:owner')
    adapter.emitMessage(message({ messageId: 'again' }))
    await flush()
    expect(agent.queries).toHaveLength(1)
  })

  it('pauses every chat until an owner resumes, telling each chat once', async () => {
    const { adapter, db, agent, core } = await setup([[[sdkInit(), sdkResult('success')]]])
    db.scopes.upsert(enabledScope())
    const pausedNotices = (): number =>
      adapter.notifications.filter((n) => n.text.includes('暫停中')).length

    const [denied] = await run(adapter, 'pause')
    expect(denied?.text).toContain('權限')
    expect(db.pause.get()).toBeUndefined()

    const [paused] = await run(adapter, 'pause', {}, 'discord:owner')
    expect(paused?.text).toContain('已暫停')
    expect(paused?.ephemeral).toBe(false)
    expect(db.pause.get()?.pausedBy).toBe('discord:owner')
    expect(core.health()).toMatchObject({ ok: true, paused: true })

    adapter.emitMessage(message())
    adapter.emitMessage(message({ messageId: 'm2' }))
    adapter.emitMessage(
      message({ messageId: 'b1', author: { id: 'discord:bot', name: 'bot' }, fromBot: true }),
    )
    await flush()
    expect(agent.queries).toHaveLength(0)
    expect(pausedNotices()).toBe(1)

    const [chat] = await run(adapter, 'chat', { content: 'hi' })
    expect(chat?.text).toContain('暫停中')
    expect(chat?.ephemeral).toBe(true)
    const [status] = await run(adapter, 'status')
    expect(status?.text).toContain('暫停中')
    const [again] = await run(adapter, 'pause', {}, 'discord:owner')
    expect(again?.text).toContain('已經')
    expect(agent.queries).toHaveLength(0)

    const [resumed] = await run(adapter, 'resume', {}, 'discord:owner')
    expect(resumed?.text).toContain('已恢復')
    expect(core.health().paused).toBe(false)
    adapter.emitMessage(message({ messageId: 'm3' }))
    await flush()
    expect(agent.queries).toHaveLength(1)

    const [notPaused] = await run(adapter, 'resume', {}, 'discord:owner')
    expect(notPaused?.text).toContain('沒有暫停')
  })

  it('stays paused after a restart', async () => {
    const db = openDatabase(':memory:')
    db.pause.set({ pausedBy: 'discord:owner', pausedAt: 1 })
    const { adapter, agent } = await setup([], db)
    db.scopes.upsert(enabledScope())

    adapter.emitMessage(message())
    await flush()

    expect(agent.queries).toHaveLength(0)
    expect(adapter.notifications.at(-1)?.text).toContain('暫停中')
  })

  it('lets turns already running finish when paused', async () => {
    const { adapter, db, agent } = await setup([[[sdkInit()], [sdkResult('success')]]])
    db.scopes.upsert(enabledScope())
    adapter.emitMessage(message())
    await flush()

    await run(adapter, 'pause', {}, 'discord:owner')
    await flush()

    expect(agent.queries).toHaveLength(1)
    expect(agent.queries[0]?.interruptCount).toBe(0)
    expect(agent.queries[0]?.isClosed).toBe(false)
  })

  it('shows Claude the replied-to message, unless a banned person wrote it', async () => {
    const { adapter, db, agent } = await setup([
      [
        [sdkInit(), sdkResult('success')],
        [sdkInit(), sdkResult('success')],
      ],
    ])
    db.scopes.upsert(enabledScope())
    await run(adapter, 'ban add', { user: 'discord:troll' }, 'discord:owner')
    adapter.emitMessage(message({ replyTo: quoteBy('discord:u2') }))
    await flush()
    adapter.emitMessage(message({ messageId: 'm2', replyTo: quoteBy('discord:troll') }))
    await flush()

    const [first, second] = agent.queries[0]?.received ?? []
    expect(JSON.stringify(first)).toContain('the build is red')
    expect(JSON.stringify(second)).not.toContain('the build is red')
  })

  it('lets owners turn chat history on and off per channel', async () => {
    const history = [
      {
        messageId: 'h1',
        author: { id: 'discord:u2', name: 'Bob' },
        text: 'earlier',
        sentAt: new Date(0),
        attachmentNames: [],
      },
    ]
    const { adapter, db, agent } = await setup(
      [[[sdkInit(), sdkResult('success')]], [[sdkInit(), sdkResult('success')]]],
      undefined,
      undefined,
      '',
      { history },
    )
    db.scopes.upsert(enabledScope())

    adapter.emitMessage(message())
    await flush()
    const [off] = await run(adapter, 'channel history', { state: 'off' }, 'discord:owner')
    adapter.emitMessage(message({ messageId: 'm2' }))
    await flush()

    expect(agent.queries[0]?.params.options.allowedTools).toContain(READ_HISTORY_TOOL)
    expect(db.scopes.get('discord:g1:c1')?.chatHistory).toBe(false)
    expect(off?.text).toContain('不會讀取')
    expect(agent.queries[1]?.params.options.allowedTools).not.toContain(READ_HISTORY_TOOL)
    expect(await run(adapter, 'channel show', {}, 'discord:owner')).toEqual([
      expect.objectContaining({ text: expect.stringContaining('**聊天記錄**：不讀取') }),
    ])
  })

  it('lets Claude skip replies in channels that turn it on', async () => {
    const { adapter, db, agent } = await setup([
      [[sdkInit(), sdkResult('success')]],
      [[sdkInit(), sdkResult('success')]],
    ])
    db.scopes.upsert(enabledScope())

    adapter.emitMessage(message())
    await flush()
    const [on] = await run(adapter, 'channel skip', { state: 'on' }, 'discord:owner')
    adapter.emitMessage(message({ messageId: 'm2' }))
    await flush()

    expect(agent.queries[0]?.params.options.allowedTools).not.toContain(SKIP_REPLY_TOOL)
    expect(db.scopes.get('discord:g1:c1')?.skipReply).toBe(true)
    expect(on?.text).toContain('可以不回')
    expect(on?.ephemeral).toBe(true)
    expect(agent.queries[1]?.params.options.allowedTools).toContain(SKIP_REPLY_TOOL)
    expect(await run(adapter, 'channel show', {}, 'discord:owner')).toEqual([
      expect.objectContaining({ text: expect.stringContaining('**不回覆**：Claude 可以選擇不回') }),
    ])
  })

  it('says when the platform cannot read chat history', async () => {
    const { adapter } = await setup()

    const [reply] = await run(adapter, 'channel history', { state: 'on' }, 'discord:owner')

    expect(reply?.text).toContain('Telegram')
    expect(reply?.ephemeral).toBe(true)
  })

  it('hides the done line in channels that turn the footer off', async () => {
    const { adapter, db } = await setup([[[sdkInit(), sdkResult('success')]]])
    db.scopes.upsert(enabledScope())

    await run(adapter, 'channel footer', { state: 'off' }, 'discord:owner')
    adapter.emitMessage(message())
    await flush()

    expect(db.scopes.get('discord:g1:c1')?.showFooter).toBe(false)
    expect(adapter.renderers[0]?.options.showFooter).toBe(false)
  })

  it('sets how replies appear per channel and falls back to the config default', async () => {
    const { adapter, db } = await setup([
      [[sdkInit(), sdkResult('success')]],
      [[sdkResult('success')]],
    ])
    db.scopes.upsert(enabledScope())

    const [set] = await run(adapter, 'channel reply', { style: 'quiet' }, 'discord:owner')
    adapter.emitMessage(message())
    await flush()

    expect(set?.text).toContain('完成時才送出')
    expect(set?.ephemeral).toBe(true)
    expect(db.scopes.get('discord:g1:c1')?.replyStyle).toBe('quiet')
    expect(adapter.renderers[0]?.options.replyStyle).toBe('quiet')
    expect(await run(adapter, 'channel show', {}, 'discord:owner')).toEqual([
      expect.objectContaining({
        text: expect.stringContaining('**回答方式**：只顯示「正在輸入」'),
      }),
    ])

    const [reset] = await run(adapter, 'channel reply', { style: 'default' }, 'discord:owner')
    adapter.emitMessage(message({ messageId: 'm2' }))
    await flush()

    expect(reset?.text).toContain('照 config.yaml')
    expect(db.scopes.get('discord:g1:c1')?.replyStyle).toBeNull()
    expect(adapter.renderers[1]?.options.replyStyle).toBe('live')
  })

  it('answers in an enabled channel and streams the reply', async () => {
    const { adapter, db, agent } = await setup([
      [[sdkInit(), sdkTextDelta('hi!'), sdkResult('success')]],
    ])
    db.scopes.upsert(enabledScope())

    adapter.emitMessage(message())
    await flush()

    expect(agent.queries.flatMap((q) => q.received)).toHaveLength(1)
    expect(adapter.renderers[0]?.events).toContainEqual({ type: 'text_delta', text: 'hi!' })
    expect(adapter.renderers[0]?.isClosed).toBe(true)
  })

  it('accepts DMs from allowlisted users', async () => {
    const { adapter, db, agent } = await setup([[[sdkInit(), sdkResult('success')]]])
    db.access.save({ dmPolicy: 'allowlist', dmAllowFrom: ['discord:u1'] })

    adapter.emitMessage(message({ ref: dm }))
    await flush()

    expect(agent.queries.flatMap((q) => q.received)).toHaveLength(1)
  })

  it('tells users of interrupted sessions after a restart', async () => {
    const first = await setup([[[sdkInit()]]])
    first.db.scopes.upsert(enabledScope())
    first.adapter.emitMessage(message())
    await flush()

    const restarted = await setup([], first.db)

    expect(restarted.adapter.notifications).toEqual([
      { ref: channel, text: expect.stringContaining('重新啟動') },
    ])
  })
})

describe('built-in commands', () => {
  it('rejects unknown commands and users without the required level', async () => {
    const { adapter, db } = await setup()
    db.scopes.upsert(enabledScope())

    const [unknown] = await run(adapter, 'nope')
    expect(unknown?.text).toContain('找不到 `nope` 這個指令。')
    expect(unknown?.text).toContain('`/coffee new [title]`')
    expect(await run(adapter, 'channel show')).toEqual([
      { text: '你沒有使用這個指令的權限。', ephemeral: true },
    ])
  })

  it('reports invalid arguments', async () => {
    const { adapter, db } = await setup()
    db.scopes.upsert(enabledScope())

    const [reply] = await run(adapter, 'mode', { mode: 'bogus' })

    expect(reply?.text).toContain('參數不正確')
  })

  it('lets the owner enable a channel with channel on and audits it', async () => {
    const { adapter, db } = await setup()

    const [reply] = await run(adapter, 'channel on', {}, 'discord:owner')

    expect(reply?.text).toContain('已開放')
    expect(db.scopes.get('discord:g1:c1')?.enabled).toBe(true)
    expect(db.audit.list(10)[0]).toMatchObject({
      actorId: 'discord:owner',
      action: 'command:channel on',
    })
  })

  it('adds users to the channel allowlist from a mention', async () => {
    const { adapter, db } = await setup()

    await run(adapter, 'member add', { user: '<@42>' }, 'discord:owner')

    expect(db.scopes.get('discord:g1:c1')?.allowFrom).toEqual(['discord:42'])
  })

  it('sends /chat content to the channel session without a mention', async () => {
    const { adapter, db, agent } = await setup([[[sdkInit(), sdkResult('success')]]])
    db.scopes.upsert(enabledScope())

    const replies = await run(adapter, 'chat', { content: 'from slash' })

    expect(replies).toEqual([{ text: '已送出。', ephemeral: true }])
    expect(JSON.stringify(agent.queries[0]?.received[0])).toContain('from slash')
    expect(adapter.renderers[0]?.options.replyToMessageId).toBeUndefined()
  })

  it('starts a new session with /new, dropping the saved context', async () => {
    const { adapter, db, core } = await setup([[[sdkInit('agent-1'), sdkResult('success')]]])
    db.scopes.upsert(enabledScope())
    adapter.emitMessage(message())
    await flush()

    await run(adapter, 'new', { title: '重構' })

    expect(core.sessions.get(channel).snapshot()).toMatchObject({
      agentSessionId: null,
      title: '重構',
    })
  })

  it('switches the model and shows it in /status', async () => {
    const { adapter, db } = await setup([], undefined, undefined, '', {}, { models: MODELS })
    db.scopes.upsert(enabledScope())

    const [reply] = await run(adapter, 'model', { name: 'claude-opus-5-5' })
    const [status] = await run(adapter, 'status')

    expect(reply?.text).toBe('🧠 模型已切換為 `claude-opus-5-5`')
    expect(status?.text).toContain('claude-opus-5-5')
    expect(status?.text).toContain('純聊天模式')
  })

  it('spells a model the way Claude Code lists it', async () => {
    const { adapter, db, core } = await setup([], undefined, undefined, '', {}, { models: MODELS })
    db.scopes.upsert(enabledScope())

    const [reply] = await run(adapter, 'model', { name: 'Opus' })

    expect(reply?.text).toBe('🧠 模型已切換為 `opus`')
    expect(core.sessions.get(channel).snapshot().model).toBe('opus')
  })

  it('refuses a model that does not exist and lists the ones that do', async () => {
    const { adapter, db, core } = await setup([], undefined, undefined, '', {}, { models: MODELS })
    db.scopes.upsert(enabledScope())

    const [reply] = await run(adapter, 'model', { name: 'claude-opus-9' })

    expect(reply?.ephemeral).toBe(true)
    expect(reply?.text).toContain('找不到 `claude-opus-9` 這個模型，模型沒有變更')
    expect(reply?.text).toContain('- `opus`：Opus 5.5（`claude-opus-5-5`）')
    expect(reply?.text).toContain('- `claude-opus-4-8`：Opus 4.8')
    expect(core.sessions.get(channel).snapshot().model).toBe('claude-sonnet-5-5')
  })

  it('switches without checking when the model list is unavailable', async () => {
    const { adapter, db, core } = await setup()
    db.scopes.upsert(enabledScope())

    const [reply] = await run(adapter, 'model', { name: 'claude-opus-9' })

    expect(reply?.text).toContain('沒有確認這個模型是否存在')
    expect(core.sessions.get(channel).snapshot().model).toBe('claude-opus-9')
  })

  it('says there is nothing to stop when idle', async () => {
    const { adapter, db } = await setup()
    db.scopes.upsert(enabledScope())

    expect(await run(adapter, 'stop')).toEqual([
      { text: '目前沒有進行中的回合。', ephemeral: false },
    ])
  })

  it('lets admins set channel instructions with /system', async () => {
    const { adapter, db } = await setup()
    db.scopes.upsert(enabledScope({ admins: ['discord:admin'] }))

    await run(adapter, 'system set', { content: '用英文回答' }, 'discord:admin')

    expect(db.scopes.get('discord:g1:c1')?.systemPrompt).toBe('用英文回答')
  })

  it('switches to plan mode for any user but acceptEdits only for admins', async () => {
    const { adapter, db, core } = await setup()
    db.scopes.upsert(enabledScope({ admins: ['discord:admin'] }))

    await run(adapter, 'mode', { mode: 'plan' })
    expect(core.sessions.get(channel).snapshot().permissionMode).toBe('plan')

    const [denied] = await run(adapter, 'mode', { mode: 'acceptEdits' })
    expect(denied?.text).toContain('沒有權限')

    await run(adapter, 'mode', { mode: 'acceptEdits' }, 'discord:admin')
    expect(core.sessions.get(channel).snapshot().permissionMode).toBe('acceptEdits')
  })

  it('needs the owner to confirm bypass mode', async () => {
    const { adapter, db, core } = await setup()
    db.scopes.upsert(enabledScope())

    const { inv, replies } = invoke('mode', { mode: 'bypassPermissions' }, 'discord:owner')
    adapter.emitCommand(inv)
    await flush()
    expect(adapter.asks[0]?.prompt.allowedUserIds).toEqual(['discord:owner'])
    adapter.asks[0]?.answer('yes', 'discord:owner')
    await flush()

    expect(core.sessions.get(channel).snapshot().permissionMode).toBe('bypassPermissions')
    expect(replies[0]?.text).toContain('全部允許')
  })

  it('keeps the mode when the bypass confirmation is cancelled', async () => {
    const { adapter, db, core } = await setup()
    db.scopes.upsert(enabledScope())

    const { inv, replies } = invoke('mode', { mode: 'bypassPermissions' }, 'discord:owner')
    adapter.emitCommand(inv)
    await flush()
    adapter.asks[0]?.answer('no', 'discord:owner')
    await flush()

    expect(core.sessions.get(channel).snapshot().permissionMode).toBe('default')
    expect(replies[0]?.text).toContain('已取消')
  })

  it('sets the working directory inside the workspace roots and starts a new session', async () => {
    const { adapter, db, core } = await setup([[[sdkInit('agent-1'), sdkResult('success')]]])
    db.scopes.upsert(enabledScope())
    adapter.emitMessage(message())
    await flush()

    const [reply] = await run(
      adapter,
      'cwd set',
      { path: '/home/bot/projects/app' },
      'discord:owner',
    )

    expect(reply?.text).toContain('/home/bot/projects/app')
    expect(db.scopes.get('discord:g1:c1')?.cwd).toBe('/home/bot/projects/app')
    expect(core.sessions.get(channel).snapshot().agentSessionId).toBeNull()
  })

  it('refuses working directories outside the roots', async () => {
    const { adapter, db } = await setup()
    db.scopes.upsert(enabledScope())

    const [reply] = await run(adapter, 'cwd set', { path: '/etc' }, 'discord:owner')

    expect(reply?.text).toContain('找不到')
    expect(db.scopes.get('discord:g1:c1')?.cwd).toBeNull()
  })

  it('passes !commands through to Claude Code as slash commands', async () => {
    const { adapter, db, agent } = await setup([[[sdkInit(), sdkResult('success')]]])
    db.scopes.upsert(enabledScope())

    adapter.emitMessage(message({ text: '!compact keep tests' }))
    await flush()

    expect(agent.queries[0]?.received[0]?.message.content).toBe('/compact keep tests')
  })

  it('keeps messages in arrival order while attachments download', async () => {
    const { adapter, db, agent } = await setup([
      [[sdkInit(), sdkResult('success')], [sdkResult('success')]],
    ])
    db.scopes.upsert(enabledScope({ requireMention: false }))
    const download = Promise.withResolvers<Buffer>()
    const attachments = [
      {
        id: 'f',
        name: 'a.png',
        contentType: 'image/png',
        sizeBytes: 1,
        fetch: () => download.promise,
      },
    ]

    adapter.emitMessage(message({ messageId: 'm1', text: 'first', attachments }))
    adapter.emitMessage(message({ messageId: 'm2', text: 'second' }))
    await flush()
    expect(agent.queries).toHaveLength(0)
    download.resolve(Buffer.from('x'))
    await flush()

    const texts = agent.queries[0]?.received.map((m) => JSON.stringify(m.message.content)) ?? []
    expect(texts[0]).toContain('first')
    expect(texts[1]).toContain('second')
  })

  it('retries a failed turn from its retry button', async () => {
    const { adapter, db, agent } = await setup([
      [[sdkInit(), sdkResult('error_during_execution')], [sdkResult('success')]],
    ])
    db.scopes.upsert(enabledScope())
    adapter.emitMessage(message())
    await flush()
    const turnId = adapter.renderers[0]?.options.turnId ?? ''

    const replies: string[] = []
    adapter.emitAction({
      kind: 'retry',
      turnId,
      ref: channel,
      user: { id: 'discord:u1', name: 'miru' },
      reply: (text) => {
        replies.push(text)
        return Promise.resolve()
      },
    })
    await flush()

    expect(replies).toEqual(['🔁 重新送出了。'])
    expect(agent.queries[0]?.received).toHaveLength(2)
  })

  it('stops the current turn from its stop button, but not with a stale id', async () => {
    const { adapter, db, agent } = await setup([[[sdkInit()]]])
    db.scopes.upsert(enabledScope())
    adapter.emitMessage(message())
    await flush()
    const replies: string[] = []
    const click = (turnId: string): void =>
      adapter.emitAction({
        kind: 'stop',
        turnId,
        ref: channel,
        user: { id: 'discord:u1', name: 'miru' },
        reply: (text) => {
          replies.push(text)
          return Promise.resolve()
        },
      })

    click('turn-old')
    click(adapter.renderers[0]?.options.turnId ?? '')
    await flush()

    expect(replies).toEqual(['這個按鈕已經失效了。', '⏹️ 已要求中斷目前的回合。'])
    expect(agent.queries[0]?.interruptCount).toBe(1)
  })

  it('pairs strangers who DM the bot once the owner approves the code', async () => {
    const { adapter, db, agent } = await setup([[[sdkInit(), sdkResult('success')]]])
    db.access.save({ dmPolicy: 'pairing', dmAllowFrom: [] })
    const stranger = message({ ref: dm, author: { id: 'discord:9', name: 'new' } })

    adapter.emitMessage(stranger)
    await flush()
    expect(adapter.notifications.at(-1)).toEqual({
      ref: dm,
      text: expect.stringContaining('PAIR23'),
    })
    expect(agent.queries).toHaveLength(0)

    const [reply] = await run(adapter, 'dm pair', { code: 'pair23' }, 'discord:owner')
    expect(reply?.text).toContain('discord:9')
    expect(adapter.notifications.at(-1)?.text).toContain('配對完成')

    adapter.emitMessage(stranger)
    await flush()
    expect(agent.queries).toHaveLength(1)
  })

  it('stays silent to strangers when DMs use an allowlist', async () => {
    const { adapter } = await setup()

    adapter.emitMessage(message({ ref: dm, author: { id: 'discord:9', name: 'new' } }))
    await flush()

    expect(adapter.notifications).toHaveLength(0)
  })

  it('shows usage for today, this week and this month to owners', async () => {
    const { adapter, db } = await setup()
    db.turns.insert({
      sessionKey: 'discord:g1:c1',
      userId: 'discord:u1',
      startedAt: 1_000,
      durationMs: 10,
      outcome: 'done',
      costUsd: 1.5,
      model: 'm',
    })

    const [reply] = await run(adapter, 'usage', {}, 'discord:owner')

    expect(reply?.text).toContain('$1.50（1 個回合）')
    expect(reply?.ephemeral).toBe(true)
  })

  it('reports health with adapter status and load', async () => {
    const { core } = await setup()

    expect(core.health()).toEqual({
      ok: true,
      adapters: [{ platform: 'discord', status: 'connected' }],
      warmSessions: 0,
      runningTurns: 0,
      waitingSessions: 0,
      paused: false,
    })
  })

  it('lets running turns finish during the shutdown grace period and ignores new messages', async () => {
    const { core, adapter, db, agent, clock } = await setup([[[sdkInit()], [sdkResult('success')]]])
    db.scopes.upsert(enabledScope({ requireMention: false }))
    adapter.emitMessage(message())
    await flush()

    const stopping = core.stop({ graceMs: 30_000 })
    await flush()
    adapter.emitMessage(message({ messageId: 'm2', text: 'late' }))
    await flush()
    expect(core.health().ok).toBe(false)
    expect(agent.queries[0]?.received).toHaveLength(1)

    clock.advance(30_000)
    await flush()
    await stopping

    expect(core.health().runningTurns).toBe(0)
    expect(adapter.renderers[0]?.isClosed).toBe(true)
  })

  it('audits permission answers', async () => {
    const { core, db, adapter } = await setup([[[sdkInit()]]])
    db.scopes.upsert(enabledScope())
    adapter.emitMessage(message())
    await flush()

    const result = core.sessions
      .get(channel)
      .requestPermission('Bash', { command: 'npm test' }, new AbortController().signal)
    await flush()
    adapter.asks[0]?.answer('allow_session', 'discord:u1')
    await result

    expect(db.audit.list(5)[0]).toMatchObject({
      actorId: 'discord:u1',
      action: 'permission:allow_session',
      detail: { toolName: 'Bash', rule: 'Bash(npm:*)' },
    })
  })
})

describe('createCore scheduler', () => {
  const SCHEDULER_ON = 'scheduler:\n  enabled: true\n  timezone: Asia/Taipei\n'

  it('leaves the schedule and remind commands out unless scheduler.enabled', async () => {
    const off = await setup()
    const on = await setup([], openDatabase(':memory:'), new FakeClock(1_000), SCHEDULER_ON)

    expect(off.adapter.commands.map(commandPath)).not.toContain('remind add')
    expect(on.adapter.commands.map(commandPath)).toEqual(
      expect.arrayContaining(['schedule add', 'schedule run', 'remind add', 'remind remove']),
    )
  })

  it('runs a reminder in its chat when it is due, as the person who set it', async () => {
    const clock = new FakeClock(1_000)
    const { adapter, db, agent } = await setup(
      [[[sdkInit(), sdkResult('success')]]],
      openDatabase(':memory:'),
      clock,
      SCHEDULER_ON,
    )
    db.scopes.upsert(enabledScope())

    const [added] = await run(adapter, 'remind add', { when: '30m', task: '提醒大家開會' })
    expect(added?.text).toContain('abc123')
    expect(db.tasks.get('abc123')).toMatchObject({ kind: 'reminder', createdBy: 'discord:u1' })

    clock.advance(29 * 60_000)
    await flush()
    expect(agent.queries).toHaveLength(0)

    clock.advance(60_000)
    await flush()

    expect(adapter.notifications.at(-1)?.text).toContain('提醒 `abc123` 時間到')
    const sent = agent.queries[0]?.received[0]?.message.content
    expect(JSON.stringify(sent)).toContain('提醒大家開會')
    expect(adapter.renderers[0]?.ref).toMatchObject({ channelId: 'c1' })
    expect(db.tasks.get('abc123')).toBeUndefined()
  })

  it.each([
    { limit: 1, reply: '已經有 1 個', count: 1 },
    { limit: -1, reply: 'abc123', count: 2 },
  ])('caps tasks per chat at maxTasksPerChannel: $limit', async ({ limit, reply, count }) => {
    const { adapter, db } = await setup(
      [],
      openDatabase(':memory:'),
      new FakeClock(1_000),
      `${SCHEDULER_ON}  maxTasksPerChannel: ${limit}\n`,
    )
    db.scopes.upsert(enabledScope())
    db.tasks.upsert({
      id: 'old111',
      scopeKey: 'discord:g1:c1',
      ref: channel,
      kind: 'reminder',
      cron: null,
      prompt: '交報告',
      createdBy: 'discord:u1',
      createdAt: 0,
      nextRunAt: 1_000_000,
      lastRunAt: null,
    })

    const [added] = await run(adapter, 'remind add', { when: '30m', task: '開會' })

    expect(added?.text).toContain(reply)
    expect(db.tasks.listByScope('discord:g1:c1')).toHaveLength(count)
  })

  it('skips a reminder that falls due while the bot is paused', async () => {
    const clock = new FakeClock(1_000)
    const { adapter, db, agent, logger } = await setup(
      [[[sdkInit(), sdkResult('success')]]],
      openDatabase(':memory:'),
      clock,
      SCHEDULER_ON,
    )
    db.scopes.upsert(enabledScope())

    await run(adapter, 'remind add', { when: '30m', task: '提醒大家開會' })
    await run(adapter, 'pause', {}, 'discord:owner')
    clock.advance(30 * 60_000)
    await flush()

    expect(agent.queries).toHaveLength(0)
    expect(adapter.notifications.some((n) => n.text.includes('時間到'))).toBe(false)
    expect(logger.entries.some((e) => e.msg === 'task skipped: bot paused')).toBe(true)
  })

  it('fires a run missed while the bot was down once on start-up, saying so', async () => {
    const db = openDatabase(':memory:')
    db.scopes.upsert(enabledScope())
    db.tasks.upsert({
      id: 'old111',
      scopeKey: 'discord:g1:c1',
      ref: channel,
      kind: 'reminder',
      cron: null,
      prompt: '交報告',
      createdBy: 'discord:u1',
      createdAt: 0,
      nextRunAt: 1_000,
      lastRunAt: null,
    })

    const { adapter, agent } = await setup(
      [[[sdkInit(), sdkResult('success')]]],
      db,
      new FakeClock(1_000 + 60 * 60_000),
      SCHEDULER_ON,
    )
    await flush()

    expect(agent.queries).toHaveLength(1)
    expect(adapter.notifications.at(-1)?.text).toContain('現在補上')
  })

  it('moves a schedule to its next run and skips it once the chat closes', async () => {
    const clock = new FakeClock(Date.parse('2026-12-17T03:00:00Z'))
    const { adapter, db, agent, logger } = await setup(
      [[[sdkInit(), sdkResult('success')]]],
      openDatabase(':memory:'),
      clock,
      SCHEDULER_ON,
    )
    db.scopes.upsert(enabledScope())

    const [denied] = await run(adapter, 'schedule add', { when: '每天 12:00', task: '午報' })
    expect(denied?.text).not.toContain('abc123')

    await run(adapter, 'schedule add', { when: '每天 12:00', task: '午報' }, 'discord:owner')
    clock.advance(60 * 60_000)
    await flush()

    expect(agent.queries).toHaveLength(1)
    expect(db.tasks.get('abc123')?.nextRunAt).toBe(Date.parse('2026-12-18T04:00:00Z'))

    db.scopes.upsert({ ...enabledScope(), enabled: false })
    clock.advance(24 * 60 * 60_000)
    await flush()
    expect(agent.queries).toHaveLength(1)
    expect(logger.entries.some((e) => e.msg.startsWith('task skipped'))).toBe(true)
  })
})

async function setupReloadable() {
  const db = openDatabase(':memory:')
  databases.push(db)
  const adapter = new FakeAdapter()
  const file = { yaml: '' }
  const core = createCore({
    config: testConfig(),
    db,
    agent: new FakeAgent([[[sdkInit(), sdkResult('success')]]]),
    adapters: [adapter],
    clock: new FakeClock(1_000),
    ids: new SequentialIds('turn'),
    logger: new TestLogger(),
    reloadConfig: () => loadTestConfig(file.yaml),
  })
  await core.start()
  db.scopes.upsert(enabledScope())
  return { adapter, file }
}

describe('/coffee reload', () => {
  it('applies changed settings and lists the ones that need a restart', async () => {
    const { adapter, file } = await setupReloadable()
    file.yaml = 'defaults:\n  footer: false\ncommands:\n  name: tea\n'

    const [reply] = await run(adapter, 'reload', {}, 'discord:owner')
    adapter.emitMessage(message())
    await flush()

    expect(reply?.ephemeral).toBe(true)
    expect(reply?.text).toContain('`defaults.footer`')
    expect(reply?.text).toContain('重啟')
    expect(reply?.text).toContain('`commands.name`')
    expect(adapter.renderers[0]?.options.showFooter).toBe(false)
    expect(adapter.root).toBe('coffee')
  })

  it('keeps the running settings when the file has errors', async () => {
    const { adapter, file } = await setupReloadable()
    file.yaml = 'defaults:\n  footer: maybe\n'

    const [reply] = await run(adapter, 'reload', {}, 'discord:owner')
    adapter.emitMessage(message())
    await flush()

    expect(reply?.text).toContain('沒有套用任何變更')
    expect(reply?.text).toContain('defaults.footer')
    expect(adapter.renderers[0]?.options.showFooter).toBe(true)
  })

  it('says when nothing changed', async () => {
    const { adapter } = await setupReloadable()

    const [reply] = await run(adapter, 'reload', {}, 'discord:owner')

    expect(reply?.text).toContain('沒有變更')
  })

  it('is for owners only', async () => {
    const { adapter } = await setupReloadable()

    const [reply] = await run(adapter, 'reload', {}, 'discord:u1')

    expect(reply?.text).toBe('你沒有使用這個指令的權限。')
  })

  it('says so when the bot cannot read the file again', async () => {
    const { adapter } = await setup()

    const [reply] = await run(adapter, 'reload', {}, 'discord:owner')

    expect(reply?.text).toContain('不支援')
  })
})
