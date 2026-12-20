import { describe, expect, it } from 'vitest'

import { type ConfigInput, loadConfig, type LoadConfigResult } from './load.js'
import { comparableLimit } from './schema.js'

const TOKEN = 'secret-bot-token-value'
const API_KEY = 'secret-anthropic-key-value'

const MINIMAL_YAML = `
owners:
  - discord:123
chatSandboxDir: /srv/sandbox
`

const BASE_ENV = {
  DISCORD_BOT_TOKEN: TOKEN,
  DISCORD_APP_ID: 'app-1',
  ANTHROPIC_API_KEY: API_KEY,
  HOME: '/home/bot',
  TZ: 'Asia/Taipei',
}

function inputWith(
  files: Readonly<Record<string, string>>,
  env: ConfigInput['env'] = BASE_ENV,
): ConfigInput {
  return { env, readFile: (path) => files[path] }
}

function issuesOf(result: LoadConfigResult): readonly string[] {
  return result.ok ? [] : result.issues
}

function loadYaml(yaml: string, env: ConfigInput['env'] = BASE_ENV): LoadConfigResult {
  return loadConfig(inputWith({ './config.yaml': yaml }, env))
}

describe('loadConfig', () => {
  it('applies every default to a minimal config', () => {
    const result = loadYaml(MINIMAL_YAML)

    expect(result).toEqual({
      ok: true,
      config: {
        configPath: './config.yaml',
        dataDir: './data',
        claudeDir: '/home/bot/.claude',
        logLevel: 'info',
        healthPort: null,
        secrets: { discordBotToken: TOKEN, discordAppId: 'app-1', anthropicApiKey: API_KEY },
        owners: ['discord:123'],
        workspaceRoots: [],
        chatSandboxDir: '/srv/sandbox',
        defaults: {
          model: 'claude-sonnet-5-5',
          permissionMode: 'default',
          allowedTools: ['Read', 'Glob', 'Grep', 'Edit', 'Write', 'Bash', 'WebSearch', 'WebFetch'],
          chatAllowedTools: ['WebSearch', 'WebFetch'],
          loadProjectSettings: false,
          memory: true,
          footer: true,
          replyStyle: 'live',
          linkPreviews: true,
          requireMention: true,
          allowBots: false,
          systemPrompt: null,
          showInClaudeResume: true,
          botMessagesInARow: 5,
          chatHistory: true,
          skipReply: false,
        },
        limits: {
          maxWarmSessions: 8,
          maxConcurrentTurns: 4,
          idleTimeoutMs: 900_000,
          stallWarningMs: 90_000,
          turnTimeoutMs: 1_800_000,
          permissionTimeoutMs: 300_000,
          doneMentionThresholdMs: 30_000,
          maxTurns: 100,
          maxBudgetUsdPerTurn: 5,
          attachmentMaxBytes: 25 * 1024 * 1024,
          sessionRetentionDays: 3,
          chatHistoryMaxMessages: 50,
        },
        passthrough: { enabled: true, prefix: '!', allow: [] },
        commands: { name: 'coffee' },
        scheduler: { enabled: false, timezone: 'Asia/Taipei', maxTasksPerChannel: 20 },
        access: { dm: { policy: 'allowlist', allowFrom: [] } },
        adapters: {
          discord: { enabled: true },
          telegram: { enabled: false },
          slack: { enabled: false },
        },
      },
    })
  })

  it('keeps explicit values over defaults', () => {
    const yaml = `${MINIMAL_YAML}
workspaceRoots: [/home/bot/projects]
defaults:
  model: claude-opus-5-5
  permissionMode: plan
  allowedTools: [Read]
  loadProjectSettings: true
limits:
  maxTurns: 10
  maxBudgetUsdPerTurn: 0.5
passthrough:
  enabled: false
  prefix: "$"
  allow: [git]
commands:
  name: coffee
access:
  dm:
    policy: pairing
    allowFrom: [telegram:42]
`

    const result = loadYaml(yaml)

    expect(result).toMatchObject({
      ok: true,
      config: {
        workspaceRoots: ['/home/bot/projects'],
        defaults: {
          model: 'claude-opus-5-5',
          permissionMode: 'plan',
          allowedTools: ['Read'],
          chatAllowedTools: ['WebSearch', 'WebFetch'],
          loadProjectSettings: true,
        },
        limits: { maxTurns: 10, maxBudgetUsdPerTurn: 0.5, maxWarmSessions: 8 },
        passthrough: { enabled: false, prefix: '$', allow: ['git'] },
        commands: { name: 'coffee' },
        access: { dm: { policy: 'pairing', allowFrom: ['telegram:42'] } },
      },
    })
  })

  it('accepts 1-9999 bot messages in a row, or -1 for no limit', () => {
    const limitOf = (value: string): number | undefined => {
      const result = loadYaml(`${MINIMAL_YAML}defaults:\n  botMessagesInARow: ${value}\n`)
      return result.ok ? result.config.defaults.botMessagesInARow : undefined
    }

    expect(limitOf('9999')).toBe(9999)
    expect(limitOf('-1')).toBe(-1)
    expect(limitOf('0')).toBeUndefined()
    expect(limitOf('10000')).toBeUndefined()
    expect(limitOf('-2')).toBeUndefined()
    expect(issuesOf(loadYaml(`${MINIMAL_YAML}defaults:\n  botMessagesInARow: 0\n`))).toEqual([
      expect.stringContaining('-1 for no limit'),
    ])
  })

  it('rejects command names the platforms would not accept', () => {
    const result = loadYaml(`${MINIMAL_YAML}commands:\n  name: Coffee-Bot\n`)

    expect(result).toEqual({
      ok: false,
      issues: [expect.stringContaining('commands.name: expected 1-32 lowercase letters')],
    })
  })

  it('reads env overrides and treats empty strings as unset', () => {
    const env = {
      ...BASE_ENV,
      BRIDGE_CONFIG: '/etc/bridge.yaml',
      BRIDGE_DATA_DIR: '/var/bridge',
      LOG_LEVEL: 'debug',
      DISCORD_DEV_GUILD_ID: '',
      ANTHROPIC_API_KEY: '',
      CLAUDE_CONFIG_DIR: '/srv/claude',
    }

    const result = loadConfig(inputWith({ '/etc/bridge.yaml': MINIMAL_YAML }, env))

    expect(result).toMatchObject({
      ok: true,
      config: {
        configPath: '/etc/bridge.yaml',
        dataDir: '/var/bridge',
        claudeDir: '/srv/claude',
        logLevel: 'debug',
      },
    })
    expect(result.ok && result.config.secrets).toEqual({
      discordBotToken: TOKEN,
      discordAppId: 'app-1',
    })
  })

  it('falls back to the default paths when env paths are empty strings', () => {
    const env = { ...BASE_ENV, BRIDGE_CONFIG: '', BRIDGE_DATA_DIR: '', LOG_LEVEL: '' }

    const result = loadYaml(MINIMAL_YAML, env)

    expect(result).toMatchObject({
      ok: true,
      config: { configPath: './config.yaml', dataDir: './data', logLevel: 'info' },
    })
  })

  it('requires the tokens of every enabled adapter', () => {
    const yaml = `${MINIMAL_YAML}\nadapters:\n  discord:\n    enabled: false\n  telegram:\n    enabled: true\n  slack:\n    enabled: true\n`
    const result = loadYaml(yaml, { ...BASE_ENV, SLACK_BOT_TOKEN: 'xoxb-1' })

    expect(result).toEqual({
      ok: false,
      issues: [
        expect.stringContaining('TELEGRAM_BOT_TOKEN is required when adapters.telegram.enabled'),
        expect.stringContaining('SLACK_APP_TOKEN is required when adapters.slack.enabled'),
      ],
    })
  })

  it('reads the health check port, unset by default', () => {
    expect(loadYaml(MINIMAL_YAML, { ...BASE_ENV, BRIDGE_HEALTH_PORT: '8080' })).toMatchObject({
      ok: true,
      config: { healthPort: 8080 },
    })
    expect(loadYaml(MINIMAL_YAML, BASE_ENV)).toMatchObject({
      ok: true,
      config: { healthPort: null },
    })
    expect(loadYaml(MINIMAL_YAML, { ...BASE_ENV, BRIDGE_HEALTH_PORT: '99999' }).ok).toBe(false)
  })

  it('rejects an unknown log level', () => {
    const result = loadYaml(MINIMAL_YAML, { ...BASE_ENV, LOG_LEVEL: 'verbose' })

    expect(issuesOf(result)).toEqual([
      'env: LOG_LEVEL: expected one of trace, debug, info, warn, error, fatal',
    ])
  })

  it('reports a missing config file with its path', () => {
    const result = loadConfig(inputWith({}))

    expect(issuesOf(result)).toEqual(['config file not found: ./config.yaml'])
  })

  it('reports a config file that cannot be read instead of throwing', () => {
    const input: ConfigInput = {
      env: BASE_ENV,
      readFile: () => {
        throw new Error('EACCES: permission denied')
      },
    }

    const result = loadConfig(input)

    expect(issuesOf(result)).toEqual([
      'cannot read config file: ./config.yaml: EACCES: permission denied',
    ])
  })

  it('reports invalid YAML instead of throwing', () => {
    const result = loadYaml('owners: [discord:1\nchatSandboxDir: /x\n')

    expect(issuesOf(result).length).toBeGreaterThan(0)
    expect(issuesOf(result)[0]).toMatch(/^config\.yaml: invalid YAML: /)
  })

  it('requires owners and chatSandboxDir in an empty file', () => {
    const result = loadYaml('')

    expect(issuesOf(result)).toEqual([
      'config.yaml: owners: is required',
      'config.yaml: chatSandboxDir: is required',
    ])
  })

  it('rejects a document that is not a mapping', () => {
    const result = loadYaml('- just\n- a list\n')

    expect(issuesOf(result)).toEqual(['config.yaml: expected object'])
  })

  it('requires at least one owner', () => {
    const result = loadYaml('owners: []\nchatSandboxDir: /srv/sandbox\n')

    expect(issuesOf(result)).toEqual(['config.yaml: owners: at least one owner is required'])
  })

  it('rejects owners without a known platform prefix', () => {
    const result = loadYaml('owners: [discord:1, irc:2, "discord:"]\nchatSandboxDir: /s\n')

    expect(issuesOf(result)).toEqual([
      'config.yaml: owners[1]: expected "<platform>:<userId>" with platform discord, slack or telegram',
      'config.yaml: owners[2]: expected "<platform>:<userId>" with platform discord, slack or telegram',
    ])
  })

  it('rejects an empty chatSandboxDir', () => {
    const result = loadYaml('owners: [discord:1]\nchatSandboxDir: ""\n')

    expect(issuesOf(result)).toEqual(['config.yaml: chatSandboxDir: must not be empty'])
  })

  it('rejects unknown keys at any level', () => {
    const yaml = `${MINIMAL_YAML}
owner: discord:1
limits:
  maxTurn: 5
`

    const result = loadYaml(yaml)

    expect(issuesOf(result)).toHaveLength(2)
    expect(issuesOf(result)).toContain('config.yaml: unknown key owner')
    expect(issuesOf(result)).toContain('config.yaml: limits: unknown key maxTurn')
  })

  it('reports wrongly typed values with their path', () => {
    const yaml = `${MINIMAL_YAML}
limits:
  maxTurns: many
passthrough:
  enabled: "yes"
`

    const result = loadYaml(yaml)

    expect(issuesOf(result)).toEqual([
      'config.yaml: limits.maxTurns: expected number',
      'config.yaml: passthrough.enabled: expected boolean',
    ])
  })

  it('rejects zero, negative and fractional limits other than -1', () => {
    const yaml = `${MINIMAL_YAML}
limits:
  maxWarmSessions: 0
  idleTimeoutMs: 1.5
  maxBudgetUsdPerTurn: -2
  sessionRetentionDays: -2
scheduler:
  maxTasksPerChannel: 201
`

    const result = loadYaml(yaml)

    expect(issuesOf(result).map((issue) => issue.split(':').slice(0, 2).join(':'))).toEqual([
      'config.yaml: limits.maxWarmSessions',
      'config.yaml: limits.idleTimeoutMs',
      'config.yaml: limits.maxBudgetUsdPerTurn',
      'config.yaml: limits.sessionRetentionDays',
      'config.yaml: scheduler.maxTasksPerChannel',
    ])
  })

  it('compares -1 as no limit at all', () => {
    expect(comparableLimit(-1)).toBe(Number.POSITIVE_INFINITY)
    expect(comparableLimit(25)).toBe(25)
  })

  it('accepts -1 for every limit that can be turned off', () => {
    const yaml = `${MINIMAL_YAML}
limits:
  maxWarmSessions: -1
  maxConcurrentTurns: -1
  idleTimeoutMs: -1
  stallWarningMs: -1
  turnTimeoutMs: -1
  permissionTimeoutMs: -1
  doneMentionThresholdMs: -1
  maxTurns: -1
  maxBudgetUsdPerTurn: -1
  attachmentMaxBytes: -1
  sessionRetentionDays: -1
scheduler:
  maxTasksPerChannel: -1
`

    const result = loadYaml(yaml)

    expect(result.ok && result.config.limits).toEqual({
      maxWarmSessions: -1,
      maxConcurrentTurns: -1,
      idleTimeoutMs: -1,
      stallWarningMs: -1,
      turnTimeoutMs: -1,
      permissionTimeoutMs: -1,
      doneMentionThresholdMs: -1,
      maxTurns: -1,
      maxBudgetUsdPerTurn: -1,
      attachmentMaxBytes: -1,
      sessionRetentionDays: -1,
      chatHistoryMaxMessages: 50,
    })
    expect(result.ok && result.config.scheduler.maxTasksPerChannel).toBe(-1)
  })

  it('takes the scheduler time zone from config, then TZ, and rejects unknown zones', () => {
    const fromFile = loadYaml(
      `${MINIMAL_YAML}scheduler:\n  enabled: true\n  timezone: Europe/Paris\n`,
    )
    const bad = loadYaml(`${MINIMAL_YAML}scheduler:\n  timezone: Mars/Base\n`)

    expect(fromFile.ok && fromFile.config.scheduler).toEqual({
      enabled: true,
      timezone: 'Europe/Paris',
      maxTasksPerChannel: 20,
    })
    expect(bad).toMatchObject({
      ok: false,
      issues: [expect.stringContaining('scheduler.timezone: expected an IANA time zone')],
    })
  })

  it('rejects unknown enum values', () => {
    const yaml = `${MINIMAL_YAML}
defaults:
  permissionMode: yolo
access:
  dm:
    policy: open
`

    const result = loadYaml(yaml)

    expect(issuesOf(result)).toEqual([
      'config.yaml: defaults.permissionMode: expected one of default, acceptEdits, plan, auto, bypassPermissions',
      'config.yaml: access.dm.policy: expected one of pairing, allowlist, disabled',
    ])
  })

  it('rejects malformed dm allowFrom entries', () => {
    const yaml = `${MINIMAL_YAML}
access:
  dm:
    allowFrom: ["12345"]
`

    const result = loadYaml(yaml)

    expect(issuesOf(result)).toEqual([
      'config.yaml: access.dm.allowFrom[0]: expected "<platform>:<userId>" with platform discord, slack or telegram',
    ])
  })

  it('requires discord credentials when the discord adapter is enabled', () => {
    const result = loadYaml(MINIMAL_YAML, { DISCORD_BOT_TOKEN: '' })

    expect(issuesOf(result)).toEqual([
      'env: DISCORD_BOT_TOKEN is required when adapters.discord.enabled is true',
      'env: DISCORD_APP_ID is required when adapters.discord.enabled is true',
    ])
  })

  it('does not require discord credentials when the discord adapter is disabled', () => {
    const yaml = `${MINIMAL_YAML}
adapters:
  discord:
    enabled: false
`

    const result = loadYaml(yaml, {})

    expect(result).toMatchObject({ ok: true, config: { secrets: {} } })
  })

  it('never includes secret values in issues', () => {
    const env = { ...BASE_ENV, DISCORD_APP_ID: '', LOG_LEVEL: TOKEN }
    const yaml = `owners: [${TOKEN}]\nchatSandboxDir: ${API_KEY}\nlimits: { maxTurns: ${API_KEY} }\n`

    const envIssues = issuesOf(loadYaml(yaml, env))
    const fileIssues = issuesOf(loadYaml(yaml))
    const credentialIssues = issuesOf(loadYaml(MINIMAL_YAML, { ...BASE_ENV, DISCORD_APP_ID: '' }))

    const allIssues = [...envIssues, ...fileIssues, ...credentialIssues]
    expect(envIssues.length).toBeGreaterThan(0)
    expect(fileIssues.length).toBeGreaterThan(0)
    expect(credentialIssues.length).toBeGreaterThan(0)
    expect(allIssues.join('\n')).not.toContain(TOKEN)
    expect(allIssues.join('\n')).not.toContain(API_KEY)
  })
})
