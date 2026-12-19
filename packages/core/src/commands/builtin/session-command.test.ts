import { type Database, openDatabase, type ScopeRecord } from '@repo/db'
import { afterEach, describe, expect, it } from 'vitest'

import type { TranscriptInfo } from '../../agent/transcripts.js'
import { createCore } from '../../core.js'
import type { ConversationRef, IncomingMessage } from '../../platform.js'
import { autoTitle } from '../../session/session.js'
import { FakeAdapter } from '../../testing/fake-adapter.js'
import { FakeAgent, type FakeAgentScript } from '../../testing/fake-agent.js'
import { FakeClock } from '../../testing/fake-clock.js'
import { sdkInit, sdkResult } from '../../testing/sdk-messages.js'
import { testConfig } from '../../testing/test-config.js'
import { SequentialIds, TestLogger } from '../../testing/test-logger.js'
import type { CommandInvocation } from '../spec.js'
import { formatAgo } from './session-command.js'

const flush = async (): Promise<void> => {
  for (let i = 0; i < 50; i += 1) await Promise.resolve()
}

const OWNER = 'discord:owner'
const USER = 'discord:u1'
const A = 'aaaa1111-0000-4000-8000-000000000001'
const B = 'bbbb2222-0000-4000-8000-000000000002'
const C = 'cccc3333-0000-4000-8000-000000000003'

const c1: ConversationRef = { platform: 'discord', spaceId: 'g1', channelId: 'c1' }
const c2: ConversationRef = { platform: 'discord', spaceId: 'g1', channelId: 'c2' }
const other: ConversationRef = { platform: 'discord', spaceId: 'g2', channelId: 'c9' }

const scope = (ref: ConversationRef, overrides: Partial<ScopeRecord> = {}): ScopeRecord => ({
  scopeKey: `${ref.platform}:${ref.spaceId}:${ref.channelId}`,
  enabled: true,
  requireMention: false,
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

const message = (ref: ConversationRef, text: string): IncomingMessage => ({
  ref,
  messageId: 'm1',
  author: { id: USER, name: 'miru' },
  text,
  attachments: [],
  addressedToBot: true,
  receivedAt: new Date(0),
})

/** One Claude Code process that answers a single message as conversation `id`. */
const answers = (id: string): FakeAgentScript => [[sdkInit(id), sdkResult('success')]]

const databases: Database[] = []

afterEach(() => {
  for (const db of databases.splice(0)) db.close()
})

async function setup(
  scripts: readonly FakeAgentScript[] = [],
  transcripts: readonly TranscriptInfo[] = [],
) {
  const db = openDatabase(':memory:')
  databases.push(db)
  const adapter = new FakeAdapter()
  const agent = new FakeAgent(scripts)
  const clock = new FakeClock(1_000)
  const core = createCore({
    config: testConfig(),
    db,
    agent,
    adapters: [adapter],
    clock,
    ids: new SequentialIds('turn'),
    logger: new TestLogger(),
    findTranscripts: (prefix) =>
      Promise.resolve(transcripts.filter((info) => info.id.startsWith(prefix))),
    realpath: (path) =>
      path.startsWith('/home/bot/projects')
        ? Promise.resolve(path)
        : Promise.reject(new Error('ENOENT')),
  })
  await core.start()
  for (const ref of [c1, c2, other]) db.scopes.upsert(scope(ref))

  const say = async (ref: ConversationRef, text: string): Promise<void> => {
    adapter.emitMessage(message(ref, text))
    await flush()
  }
  const run = async (
    path: string,
    args: Record<string, unknown> = {},
    userId = USER,
    ref: ConversationRef = c1,
  ): Promise<string> => {
    const replies: string[] = []
    const [first = '', second] = path.split(' ')
    const inv: CommandInvocation = {
      ref,
      ...(second === undefined ? {} : { group: first }),
      name: second ?? first,
      rawArgs: args,
      user: { id: userId, name: userId },
      reply: (text) => {
        replies.push(text)
        return Promise.resolve()
      },
    }
    adapter.emitCommand(inv)
    await flush()
    return replies.join('\n')
  }
  return { core, db, adapter, agent, clock, say, run }
}

const CLI = 'dddd4444-0000-4000-8000-000000000004'
const cliSession = (cwd: string): TranscriptInfo => ({
  id: CLI,
  cwd,
  firstPrompt: '在電腦上開的對話',
  createdAt: 0,
  lastActivityAt: 0,
})

describe('/session show', () => {
  it('gives the full id and the command to resume it in the CLI', async () => {
    const { say, run } = await setup([answers(A)])
    await say(c1, 'hi')

    const reply = await run('session show', { id: 'aaaa' })

    expect(reply).toContain(`\`${A}\``)
    expect(reply).toContain(`cd '/srv/chat-sandbox' && claude --resume ${A}`)
  })
})

describe('/session assign with CLI sessions', () => {
  it('brings in a session started in the CLI for an owner, in its directory', async () => {
    const { say, run, agent } = await setup([answers(CLI)], [cliSession('/home/bot/projects/app')])

    expect(await run('session assign', { id: 'dddd' }, USER)).toContain('找不到')
    const reply = await run('session assign', { id: 'dddd' }, OWNER)
    await say(c1, 'continue')

    expect(reply).toContain('在電腦上開的對話')
    expect(agent.queries.at(-1)?.params.options).toMatchObject({
      resume: CLI,
      cwd: '/home/bot/projects/app',
    })
    expect(await run('session list')).toContain('dddd4444')
  })

  it('treats a CLI session in the sandbox as chat-only', async () => {
    const { run, core } = await setup([], [cliSession('/srv/chat-sandbox')])

    await run('session assign', { id: 'dddd' }, OWNER)

    expect(core.sessions.get(c1).snapshot()).toMatchObject({ agentSessionId: CLI, cwd: null })
  })
})

describe('/session list', () => {
  it('lists this server’s conversations, newest first, with titles and holders', async () => {
    const { say, run, clock } = await setup([answers(A), answers(B), answers(C)])
    await say(c1, '幫我看登入的錯誤')
    await run('new', {}, USER, c1)
    clock.advance(60_000)
    await say(c1, '寫測試')
    await say(other, '別的伺服器')

    const text = await run('session list')

    expect(text).toContain('（2 個）')
    expect(text.indexOf('`bbbb2222` 寫測試')).toBeLessThan(
      text.indexOf('`aaaa1111` 幫我看登入的錯誤'),
    )
    expect(text).toContain('`bbbb2222` 寫測試 · 💬 聊天 · 剛剛 · ▶ 這個頻道')
    expect(text).toMatch(/^`aaaa1111` 幫我看登入的錯誤 · 💬 聊天 · 1 分鐘前$/m)
    expect(text).not.toContain('cccc3333')
  })

  it('lists every server for an owner who asks for all, and refuses others', async () => {
    const { say, run } = await setup([answers(A), answers(C)])
    await say(c1, 'one')
    await say(other, 'two')

    expect(await run('session list', { all: true }, OWNER)).toContain('cccc3333')
    expect(await run('session list', { all: true })).toContain('沒有使用這個指令的權限')
  })

  it('says so when there is nothing to list', async () => {
    const { run } = await setup()
    expect(await run('session list')).toContain('還沒有任何 session')
  })
})

describe('/session assign', () => {
  it('brings back an earlier conversation of this channel and resumes it', async () => {
    const { say, run, agent, db } = await setup([answers(A), answers(B), answers(A)])
    db.scopes.upsert(scope(c1, { admins: [USER] }))
    await say(c1, 'first topic')
    await run('new', {}, USER, c1)
    await say(c1, 'second topic')

    const reply = await run('session assign', { id: 'aaaa' })
    await say(c1, 'back to the first')

    expect(reply).toContain('已接回 session `aaaa1111`「first topic」')
    expect(agent.queries.at(-1)?.params.options.resume).toBe(A)
    expect(await run('session list')).toContain(
      '`aaaa1111` first topic · 💬 聊天 · 剛剛 · ▶ 這個頻道',
    )
  })

  it('needs an admin even for this channel’s own conversations', async () => {
    const { say, run } = await setup([answers(A), answers(B)])
    await say(c1, 'first')
    await run('new', {}, USER, c1)
    await say(c1, 'second')

    expect(await run('session assign', { id: A })).toContain('沒有權限操作這個 session')
  })

  it('moves another channel’s conversation for an owner and tells that channel', async () => {
    const { say, run, adapter, core } = await setup([answers(A)])
    await say(c2, 'started in c2')

    expect(await run('session assign', { id: 'aaaa1111' }, USER)).toContain('沒有權限')
    const reply = await run('session assign', { id: 'aaaa1111' }, OWNER)

    expect(reply).toContain('已接回')
    expect(core.sessions.get(c1).snapshot().agentSessionId).toBe(A)
    expect(core.sessions.get(c2).snapshot().agentSessionId).toBeNull()
    expect(adapter.notifications.at(-1)).toEqual({
      ref: c2,
      text: expect.stringContaining('已經移到 <#c1>'),
    })
  })

  it('runs in the conversation’s directory until /new', async () => {
    const { say, run, agent, db, core } = await setup([answers(A), answers(A), answers(B)])
    db.scopes.upsert(scope(c2, { cwd: '/home/bot/projects/app' }))
    await say(c2, 'work on app')

    const reply = await run('session assign', { id: 'aaaa' }, OWNER)
    await say(c1, 'continue')

    expect(reply).toContain('工作目錄：`/home/bot/projects/app`')
    expect(agent.queries.at(-1)?.params.options.cwd).toBe('/home/bot/projects/app')
    await run('new', {}, USER, c1)
    expect(core.sessions.get(c1).snapshot().cwd).toBeNull()
  })

  it('refuses a chat-only conversation in a channel with a working directory', async () => {
    const { say, run, db } = await setup([answers(A)])
    await say(c2, 'just chatting')
    db.scopes.upsert(scope(c1, { cwd: '/home/bot/projects/app' }))

    expect(await run('session assign', { id: 'aaaa' }, OWNER)).toContain('純聊天模式')
  })

  it('refuses a conversation whose directory left the workspace roots', async () => {
    const { say, run, db } = await setup([answers(B)])
    db.conversations.upsert({
      id: A,
      platform: 'discord',
      spaceId: 'g1',
      originKey: 'discord:g1:c2',
      title: null,
      cwd: '/srv/gone',
      model: 'claude-sonnet-5-5',
      createdAt: 0,
      lastActivityAt: 0,
    })
    await say(c1, 'warm up')

    expect(await run('session assign', { id: 'aaaa' }, OWNER)).toContain('`/srv/gone`')
  })

  it('reports ids that are missing, too short or ambiguous', async () => {
    const { run, db } = await setup()
    for (const id of ['abcd0001', 'abcd0002']) {
      db.conversations.upsert({
        id,
        platform: 'discord',
        spaceId: 'g1',
        originKey: 'discord:g1:c1',
        title: null,
        cwd: null,
        model: 'claude-sonnet-5-5',
        createdAt: 0,
        lastActivityAt: 0,
      })
    }

    expect(await run('session assign', {}, OWNER)).toContain('參數不正確')
    expect(await run('session assign', { id: 'abc' }, OWNER)).toContain('至少要 4 碼')
    expect(await run('session assign', { id: 'ffff' }, OWNER)).toContain('找不到')
    expect(await run('session assign', { id: 'abcd' }, OWNER)).toContain('`abcd0001`、`abcd0002`')
  })

  it('says when the conversation is already here', async () => {
    const { say, run } = await setup([answers(A)])
    await say(c1, 'hi')
    expect(await run('session assign', { id: 'aaaa' }, OWNER)).toContain('已經在這個頻道')
  })

  it('refuses while a turn is running in this channel', async () => {
    const { say, run } = await setup([answers(B), [[sdkInit(A)]]])
    await say(c2, 'other')
    await say(c1, 'never finishes')

    expect(await run('session assign', { id: 'bbbb' }, OWNER)).toContain('還有回合在進行')
  })
})

describe('/session delete', () => {
  it('forgets a conversation and starts its channel afresh', async () => {
    const { say, run, core, adapter, db } = await setup([answers(A)])
    await say(c2, 'to delete')

    expect(await run('session delete', { id: 'aaaa' }, USER)).toContain('沒有權限')
    const reply = await run('session delete', { id: 'aaaa' }, OWNER)

    expect(reply).toContain('已刪除 session `aaaa1111`')
    expect(db.conversations.get(A)).toBeUndefined()
    expect(core.sessions.get(c2).snapshot().agentSessionId).toBeNull()
    expect(adapter.notifications.at(-1)?.ref).toEqual(c2)
    expect(db.audit.list(1)[0]?.action).toBe('session:delete')
  })

  it('lets an admin delete this channel’s conversation without notifying it', async () => {
    const { say, run, adapter, db } = await setup([answers(A)])
    db.scopes.upsert(scope(c1, { admins: [USER] }))
    await say(c1, 'mine')

    expect(await run('session delete', { id: 'aaaa' })).toContain('已刪除')
    expect(adapter.notifications).toHaveLength(0)
  })
})

describe('autoTitle', () => {
  it('uses the first non-empty line, collapsed and shortened', () => {
    expect(autoTitle('\n  修   登入 bug \n細節')).toBe('修 登入 bug')
    expect(autoTitle('   ')).toBeNull()
    expect(autoTitle('字'.repeat(45))).toBe(`${'字'.repeat(40)}…`)
    expect(autoTitle('👍🏽'.repeat(41))).toBe(`${'👍🏽'.repeat(40)}…`)
  })
})

describe('formatAgo', () => {
  it('counts minutes, hours and days, then shows the date', () => {
    const now = Date.UTC(2026, 11, 16)
    expect(formatAgo(now - 30_000, now)).toBe('剛剛')
    expect(formatAgo(now - 5 * 60_000, now)).toBe('5 分鐘前')
    expect(formatAgo(now - 3 * 3_600_000, now)).toBe('3 小時前')
    expect(formatAgo(now - 2 * 86_400_000, now)).toBe('2 天前')
    expect(formatAgo(Date.UTC(2026, 0, 2), now)).toBe('2026-01-02')
  })
})
