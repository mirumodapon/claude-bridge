import { z } from 'zod'

export const LOG_LEVELS = ['trace', 'debug', 'info', 'warn', 'error', 'fatal'] as const
export type LogLevel = (typeof LOG_LEVELS)[number]

export const PERMISSION_MODES = [
  'default',
  'acceptEdits',
  'plan',
  'auto',
  'bypassPermissions',
] as const
export type PermissionModeSetting = (typeof PERMISSION_MODES)[number]

export const DM_POLICIES = ['pairing', 'allowlist', 'disabled'] as const
export type DmPolicy = (typeof DM_POLICIES)[number]

/** How replies appear: edited as Claude writes, written out at the end, or sent only when done. */
export const REPLY_STYLES = ['live', 'final', 'quiet'] as const
export type ReplyStyle = (typeof REPLY_STYLES)[number]

/** The value that turns a limit off (`limits.*`, `botMessagesInARow`, `maxTasksPerChannel`). */
export const UNLIMITED = -1
export const MAX_BOT_MESSAGES_IN_A_ROW = 9999

/** A limit as a number to compare against: -1 becomes Infinity. */
export function comparableLimit(value: number): number {
  return value === UNLIMITED ? Number.POSITIVE_INFINITY : value
}
export const MAX_TASKS_PER_CHANNEL = 200

/** A whole-number limit of at least 1 (at most `max`), or -1 for no limit. */
function intLimit(max: number = Number.MAX_SAFE_INTEGER): z.ZodInt {
  const range = max === Number.MAX_SAFE_INTEGER ? 'a positive whole number' : `1-${max}`
  return z
    .int()
    .min(UNLIMITED)
    .max(max)
    .refine((value) => value !== 0, `expected ${range}, or -1 for no limit`)
}

/** 1-9999 bot messages in a row, or -1 for no limit. */
export const BotMessageLimitSchema: z.ZodInt = intLimit(MAX_BOT_MESSAGES_IN_A_ROW)

export const DEFAULT_CONFIG_PATH = './config.yaml'
export const DEFAULT_DATA_DIR = './data'
export const DEFAULT_MODEL = 'claude-sonnet-5-5'
export const DEFAULT_ALLOWED_TOOLS: readonly string[] = [
  'Read',
  'Glob',
  'Grep',
  'Edit',
  'Write',
  'Bash',
  'WebSearch',
  'WebFetch',
]
export const DEFAULT_CHAT_ALLOWED_TOOLS: readonly string[] = ['WebSearch', 'WebFetch']

/** Valid as a Discord, Telegram and Slack command name alike. */
const COMMAND_NAME = /^[a-z0-9_]{1,32}$/
const USER_ID_PATTERN = /^(discord|slack|telegram):\S+$/
const USER_ID_MESSAGE = 'expected "<platform>:<userId>" with platform discord, slack or telegram'
const MEBIBYTE = 1024 * 1024

export interface Env {
  readonly DISCORD_BOT_TOKEN?: string | undefined
  readonly DISCORD_APP_ID?: string | undefined
  readonly DISCORD_DEV_GUILD_ID?: string | undefined
  readonly TELEGRAM_BOT_TOKEN?: string | undefined
  readonly SLACK_BOT_TOKEN?: string | undefined
  readonly SLACK_APP_TOKEN?: string | undefined
  readonly ANTHROPIC_API_KEY?: string | undefined
  readonly BRIDGE_CONFIG: string
  readonly BRIDGE_DATA_DIR: string
  readonly LOG_LEVEL: LogLevel
  /** Port for the HTTP health check; unset disables it. */
  readonly BRIDGE_HEALTH_PORT?: number | undefined
  /** Where Claude Code keeps its sessions and memory; defaults to ~/.claude. */
  readonly CLAUDE_CONFIG_DIR?: string | undefined
  readonly TZ?: string | undefined
  readonly HOME?: string | undefined
}

export interface FileConfig {
  readonly owners: readonly string[]
  readonly workspaceRoots: readonly string[]
  readonly chatSandboxDir: string
  readonly defaults: {
    readonly model: string
    readonly permissionMode: PermissionModeSetting
    readonly allowedTools: readonly string[]
    readonly chatAllowedTools: readonly string[]
    readonly loadProjectSettings: boolean
    readonly memory: boolean
    readonly footer: boolean
    /** How replies appear; per channel: /coffee channel reply */
    readonly replyStyle: ReplyStyle
    /** Let links in the bot's messages unfurl into previews, on every platform */
    readonly linkPreviews: boolean
    readonly requireMention: boolean
    readonly allowBots: boolean
    readonly systemPrompt: string | null
    readonly showInClaudeResume: boolean
    /** Bot messages answered in a row before waiting for a person (1-9999, -1 = no limit) */
    readonly botMessagesInARow: number
    /** Let Claude read the chat's earlier messages; per channel: /coffee channel history */
    readonly chatHistory: boolean
    /** Let Claude leave a message unanswered; per channel: /coffee channel skip */
    readonly skipReply: boolean
  }
  readonly limits: {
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
    readonly sessionRetentionDays: number
    /** Most messages Claude may read from the chat in one call. */
    readonly chatHistoryMaxMessages: number
  }
  readonly passthrough: {
    readonly enabled: boolean
    readonly prefix: string
    readonly allow: readonly string[]
  }
  readonly commands: {
    readonly name: string
  }
  readonly scheduler: {
    readonly enabled: boolean
    readonly timezone: string | null
    readonly maxTasksPerChannel: number
  }
  readonly access: {
    readonly dm: {
      readonly policy: DmPolicy
      readonly allowFrom: readonly string[]
    }
  }
  readonly adapters: {
    readonly discord: {
      readonly enabled: boolean
    }
    readonly telegram: {
      readonly enabled: boolean
    }
    readonly slack: {
      readonly enabled: boolean
    }
  }
}

const emptyToUndefined = (value: unknown): unknown => (value === '' ? undefined : value)

const optionalEnvString = z.preprocess(emptyToUndefined, z.string().optional())

export const EnvSchema: z.ZodType<Env> = z.object({
  DISCORD_BOT_TOKEN: optionalEnvString,
  DISCORD_APP_ID: optionalEnvString,
  DISCORD_DEV_GUILD_ID: optionalEnvString,
  TELEGRAM_BOT_TOKEN: optionalEnvString,
  SLACK_BOT_TOKEN: optionalEnvString,
  SLACK_APP_TOKEN: optionalEnvString,
  ANTHROPIC_API_KEY: optionalEnvString,
  BRIDGE_CONFIG: z.preprocess(emptyToUndefined, z.string().default(DEFAULT_CONFIG_PATH)),
  BRIDGE_DATA_DIR: z.preprocess(emptyToUndefined, z.string().default(DEFAULT_DATA_DIR)),
  LOG_LEVEL: z.preprocess(emptyToUndefined, z.enum(LOG_LEVELS).default('info')),
  BRIDGE_HEALTH_PORT: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(65_535).optional(),
  ),
  CLAUDE_CONFIG_DIR: optionalEnvString,
  HOME: optionalEnvString,
  TZ: optionalEnvString,
})

const nonEmptyString = z.string().min(1, 'must not be empty')
const userId = z.string().regex(USER_ID_PATTERN, USER_ID_MESSAGE)
const stringList = (fallback: readonly string[]) =>
  z.array(nonEmptyString).default(() => [...fallback])

export const FileConfigSchema: z.ZodType<FileConfig> = z.strictObject({
  owners: z.array(userId).min(1, 'at least one owner is required'),
  workspaceRoots: stringList([]),
  chatSandboxDir: nonEmptyString,
  defaults: z
    .strictObject({
      model: nonEmptyString.default(DEFAULT_MODEL),
      permissionMode: z.enum(PERMISSION_MODES).default('default'),
      allowedTools: stringList(DEFAULT_ALLOWED_TOOLS),
      chatAllowedTools: stringList(DEFAULT_CHAT_ALLOWED_TOOLS),
      loadProjectSettings: z.boolean().default(false),
      memory: z.boolean().default(true),
      footer: z.boolean().default(true),
      replyStyle: z.enum(REPLY_STYLES).default('live'),
      linkPreviews: z.boolean().default(true),
      requireMention: z.boolean().default(true),
      allowBots: z.boolean().default(false),
      systemPrompt: z.string().min(1).max(4000).nullable().default(null),
      showInClaudeResume: z.boolean().default(true),
      botMessagesInARow: BotMessageLimitSchema.default(5),
      chatHistory: z.boolean().default(true),
      skipReply: z.boolean().default(false),
    })
    .prefault({}),
  limits: z
    .strictObject({
      maxWarmSessions: intLimit().default(8),
      maxConcurrentTurns: intLimit().default(4),
      idleTimeoutMs: intLimit().default(900_000),
      stallWarningMs: intLimit().default(90_000),
      turnTimeoutMs: intLimit().default(1_800_000),
      permissionTimeoutMs: intLimit().default(300_000),
      doneMentionThresholdMs: intLimit().default(30_000),
      maxTurns: intLimit().default(100),
      maxBudgetUsdPerTurn: z
        .number()
        .refine(
          (value) => value === UNLIMITED || value > 0,
          'expected a positive amount, or -1 for no limit',
        )
        .default(5),
      attachmentMaxBytes: intLimit().default(25 * MEBIBYTE),
      sessionRetentionDays: z.int().min(UNLIMITED).default(3),
      chatHistoryMaxMessages: z.int().min(1).max(100).default(50),
    })
    .prefault({}),
  passthrough: z
    .strictObject({
      enabled: z.boolean().default(true),
      prefix: nonEmptyString.default('!'),
      allow: stringList([]),
    })
    .prefault({}),
  commands: z
    .strictObject({
      name: z
        .string()
        .regex(COMMAND_NAME, 'expected 1-32 lowercase letters, digits or _')
        .default('coffee'),
    })
    .prefault({}),
  scheduler: z
    .strictObject({
      enabled: z.boolean().default(false),
      timezone: z
        .string()
        .refine(isTimeZone, 'expected an IANA time zone such as Asia/Taipei')
        .nullable()
        .default(null),
      maxTasksPerChannel: intLimit(MAX_TASKS_PER_CHANNEL).default(20),
    })
    .prefault({}),
  access: z
    .strictObject({
      dm: z
        .strictObject({
          policy: z.enum(DM_POLICIES).default('allowlist'),
          allowFrom: z.array(userId).default(() => []),
        })
        .prefault({}),
    })
    .prefault({}),
  adapters: z
    .strictObject({
      discord: z.strictObject({ enabled: z.boolean().default(true) }).prefault({}),
      telegram: z.strictObject({ enabled: z.boolean().default(false) }).prefault({}),
      slack: z.strictObject({ enabled: z.boolean().default(false) }).prefault({}),
    })
    .prefault({}),
})

function isTimeZone(value: string): boolean {
  try {
    return new Intl.DateTimeFormat('en', { timeZone: value }).resolvedOptions().timeZone !== ''
  } catch {
    return false
  }
}
