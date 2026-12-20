import { homedir } from 'node:os'
import { join } from 'node:path'

import { parseDocument } from 'yaml'
import type { z } from 'zod'

import {
  type DmPolicy,
  EnvSchema,
  type Env,
  type FileConfig,
  FileConfigSchema,
  type LogLevel,
  type PermissionModeSetting,
  type ReplyStyle,
} from './schema.js'

export interface Secrets {
  readonly discordBotToken?: string
  readonly discordAppId?: string
  readonly discordDevGuildId?: string
  readonly telegramBotToken?: string
  readonly slackBotToken?: string
  /** Socket Mode app-level token (xapp-…). */
  readonly slackAppToken?: string
  readonly anthropicApiKey?: string
}

export interface Limits {
  readonly maxWarmSessions: number
  readonly maxConcurrentTurns: number
  readonly idleTimeoutMs: number
  readonly stallWarningMs: number
  readonly turnTimeoutMs: number
  readonly permissionTimeoutMs: number
  readonly doneMentionThresholdMs: number
  readonly maxTurns: number
  readonly maxBudgetUsdPerTurn: number
  readonly attachmentMaxBytes: number
  /** Sessions idle this many days are removed from the list (0 or -1 keeps them forever). */
  readonly sessionRetentionDays: number
  /** Most messages Claude may read from the chat in one call. */
  readonly chatHistoryMaxMessages: number
}

export interface Config {
  readonly configPath: string
  readonly dataDir: string
  /** Claude Code's own directory (`CLAUDE_CONFIG_DIR`, else ~/.claude): sessions and memory. */
  readonly claudeDir: string
  readonly logLevel: LogLevel
  readonly healthPort: number | null
  readonly secrets: Secrets
  readonly owners: readonly string[]
  readonly workspaceRoots: readonly string[]
  readonly chatSandboxDir: string
  readonly defaults: {
    readonly model: string
    readonly permissionMode: PermissionModeSetting
    readonly allowedTools: readonly string[]
    readonly chatAllowedTools: readonly string[]
    readonly loadProjectSettings: boolean
    /** Let Claude read and write Claude Code's auto-memory of the directory it runs in. */
    readonly memory: boolean
    /** End replies with `✅ 完成 · 5 秒 · $0.04`. */
    readonly footer: boolean
    /**
     * How replies appear: `live` edits the reply as Claude writes, `final` shows progress and
     * writes the text at the end, `quiet` sends nothing but the typing indicator until done.
     */
    readonly replyStyle: ReplyStyle
    /** Let links in the bot's messages unfurl into previews, on every platform and channel. */
    readonly linkPreviews: boolean
    /** For channels opened from now on: whether they need an @mention. */
    readonly requireMention: boolean
    /** For channels opened from now on: whether they answer other bots. */
    readonly allowBots: boolean
    /** Instructions for channels without their own `/system set`. */
    readonly systemPrompt: string | null
    /** Record the bot's sessions so `claude --resume` lists them, as if started in the CLI. */
    readonly showInClaudeResume: boolean
    /** Bot messages answered in a row in a channel before waiting for a person to speak. */
    readonly botMessagesInARow: number
    /** Let Claude read the chat's earlier messages (where the platform allows it). */
    readonly chatHistory: boolean
    /** Let Claude decide a message needs no reply and post nothing. */
    readonly skipReply: boolean
  }
  readonly limits: Limits
  readonly passthrough: {
    readonly enabled: boolean
    readonly prefix: string
    readonly allow: readonly string[]
  }
  /** Every command is a subcommand of `/<name>`. */
  readonly commands: { readonly name: string }
  /** Scheduled tasks and reminders per chat (off unless enabled). */
  readonly scheduler: {
    readonly enabled: boolean
    /** IANA zone for task times: config, else TZ, else the system's. */
    readonly timezone: string
    readonly maxTasksPerChannel: number
  }
  readonly access: {
    readonly dm: { readonly policy: DmPolicy; readonly allowFrom: readonly string[] }
  }
  readonly adapters: {
    readonly discord: { readonly enabled: boolean }
    readonly telegram: { readonly enabled: boolean }
    readonly slack: { readonly enabled: boolean }
  }
}

export interface ConfigInput {
  readonly env: Readonly<Record<string, string | undefined>>
  readonly readFile: (path: string) => string | undefined
}

export type LoadConfigResult =
  | { readonly ok: true; readonly config: Config }
  | { readonly ok: false; readonly issues: readonly string[] }

type ParseOutcome<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly issues: readonly string[] }

const ENV_LABEL = 'env'
const FILE_LABEL = 'config.yaml'

/** Never throws; every expected failure is reported in `issues`. */
export function loadConfig(input: ConfigInput): LoadConfigResult {
  const env = parseWith(EnvSchema, input.env, ENV_LABEL)
  if (!env.ok) {
    return { ok: false, issues: env.issues }
  }
  const configPath = env.value.BRIDGE_CONFIG

  const file = readConfigFile(input.readFile, configPath)
  if (!file.ok) {
    return { ok: false, issues: file.issues }
  }

  const parsed = parseWith(FileConfigSchema, file.value, FILE_LABEL)
  if (!parsed.ok) {
    return { ok: false, issues: parsed.issues }
  }

  const issues = checkAdapterSecrets(env.value, parsed.value)
  if (issues.length > 0) {
    return { ok: false, issues }
  }
  return { ok: true, config: buildConfig(env.value, parsed.value, configPath) }
}

function readConfigFile(readFile: ConfigInput['readFile'], path: string): ParseOutcome<unknown> {
  let text: string | undefined
  try {
    text = readFile(path)
  } catch (error) {
    return { ok: false, issues: [`cannot read config file: ${path}: ${describeError(error)}`] }
  }
  if (text === undefined) {
    return { ok: false, issues: [`config file not found: ${path}`] }
  }

  const document = parseDocument(text)
  if (document.errors.length > 0) {
    return {
      ok: false,
      issues: document.errors.map(
        (error) => `${FILE_LABEL}: invalid YAML: ${firstLine(error.message)}`,
      ),
    }
  }
  return { ok: true, value: document.toJS() ?? {} }
}

function parseWith<T>(schema: z.ZodType<T>, data: unknown, label: string): ParseOutcome<T> {
  const result = schema.safeParse(data, { error: describeIssue })
  if (result.success) {
    return { ok: true, value: result.data }
  }
  return {
    ok: false,
    issues: result.error.issues.map((issue) => formatIssue(label, issue.path, issue.message)),
  }
}

function describeIssue(issue: z.core.$ZodRawIssue): string | undefined {
  if (issue.code === 'invalid_type') {
    return issue.input === undefined ? 'is required' : `expected ${issue.expected}`
  }
  if (issue.code === 'invalid_value') {
    return `expected one of ${issue.values.map(String).join(', ')}`
  }
  if (issue.code === 'unrecognized_keys') {
    return `unknown key${issue.keys.length > 1 ? 's' : ''} ${issue.keys.join(', ')}`
  }
  return undefined
}

function formatIssue(label: string, path: readonly PropertyKey[], message: string): string {
  const location = formatPath(path)
  return location === '' ? `${label}: ${message}` : `${label}: ${location}: ${message}`
}

function formatPath(path: readonly PropertyKey[]): string {
  return path.reduce<string>((acc, segment) => {
    if (typeof segment === 'number') {
      return `${acc}[${segment}]`
    }
    const key = String(segment)
    return acc === '' ? key : `${acc}.${key}`
  }, '')
}

const REQUIRED_SECRETS = {
  discord: ['DISCORD_BOT_TOKEN', 'DISCORD_APP_ID'],
  telegram: ['TELEGRAM_BOT_TOKEN'],
  slack: ['SLACK_BOT_TOKEN', 'SLACK_APP_TOKEN'],
} as const satisfies Record<keyof FileConfig['adapters'], readonly (keyof Env)[]>

function checkAdapterSecrets(env: Env, file: FileConfig): readonly string[] {
  return (['discord', 'telegram', 'slack'] as const).flatMap((adapter) =>
    file.adapters[adapter].enabled
      ? REQUIRED_SECRETS[adapter]
          .filter((name) => env[name] === undefined)
          .map(
            (name) => `${ENV_LABEL}: ${name} is required when adapters.${adapter}.enabled is true`,
          )
      : [],
  )
}

function buildConfig(env: Env, file: FileConfig, configPath: string): Config {
  return {
    configPath,
    dataDir: env.BRIDGE_DATA_DIR,
    claudeDir: env.CLAUDE_CONFIG_DIR ?? join(env.HOME ?? homedir(), '.claude'),
    logLevel: env.LOG_LEVEL,
    healthPort: env.BRIDGE_HEALTH_PORT ?? null,
    secrets: buildSecrets(env),
    owners: file.owners,
    workspaceRoots: file.workspaceRoots,
    chatSandboxDir: file.chatSandboxDir,
    defaults: file.defaults,
    limits: file.limits,
    passthrough: file.passthrough,
    commands: file.commands,
    scheduler: {
      ...file.scheduler,
      timezone:
        file.scheduler.timezone ?? env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
    access: file.access,
    adapters: file.adapters,
  }
}

function buildSecrets(env: Env): Secrets {
  const {
    DISCORD_BOT_TOKEN: discordBotToken,
    DISCORD_APP_ID: discordAppId,
    DISCORD_DEV_GUILD_ID: discordDevGuildId,
    TELEGRAM_BOT_TOKEN: telegramBotToken,
    SLACK_BOT_TOKEN: slackBotToken,
    SLACK_APP_TOKEN: slackAppToken,
    ANTHROPIC_API_KEY: anthropicApiKey,
  } = env
  return {
    ...(discordBotToken === undefined ? {} : { discordBotToken }),
    ...(discordAppId === undefined ? {} : { discordAppId }),
    ...(discordDevGuildId === undefined ? {} : { discordDevGuildId }),
    ...(telegramBotToken === undefined ? {} : { telegramBotToken }),
    ...(slackBotToken === undefined ? {} : { slackBotToken }),
    ...(slackAppToken === undefined ? {} : { slackAppToken }),
    ...(anthropicApiKey === undefined ? {} : { anthropicApiKey }),
  }
}

function firstLine(text: string): string {
  return text.split('\n', 1)[0] ?? text
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
