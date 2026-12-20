import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { createDiscordAdapter } from '@repo/adapter-discord'
import { createSlackAdapter } from '@repo/adapter-slack'
import { createTelegramAdapter } from '@repo/adapter-telegram'
import { comparableLimit, type Config, loadConfig } from '@repo/config'
import { createCore, type PlatformAdapter, randomIdGenerator, systemClock } from '@repo/core'
import { openDatabase } from '@repo/db'

import { sdkAgentFactory } from './agent.js'
import { startHealthServer } from './health.js'
import { type AppLogger, createLogger } from './logger.js'

/** Running turns get this long to finish on shutdown (spec N-4.3). */
const SHUTDOWN_GRACE_MS = 30_000
const SHUTDOWN_DEADLINE_MS = SHUTDOWN_GRACE_MS + 15_000
const DATABASE_FILE = 'bridge.db'

function readConfigFile(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined
    throw error
  }
}

function createAdapters(config: Config, logger: AppLogger): PlatformAdapter[] {
  const adapters: PlatformAdapter[] = []
  const { discordBotToken, discordAppId, discordDevGuildId } = config.secrets
  if (config.adapters.discord.enabled && discordBotToken && discordAppId) {
    adapters.push(
      createDiscordAdapter({
        token: discordBotToken,
        appId: discordAppId,
        ...(discordDevGuildId ? { devGuildId: discordDevGuildId } : {}),
        logger: logger.child({ platform: 'discord' }),
        clock: systemClock,
        ids: randomIdGenerator,
        doneMentionThresholdMs: comparableLimit(config.limits.doneMentionThresholdMs),
        linkPreviews: config.defaults.linkPreviews,
      }),
    )
  }
  const { telegramBotToken, slackBotToken, slackAppToken } = config.secrets
  if (config.adapters.telegram.enabled && telegramBotToken) {
    adapters.push(
      createTelegramAdapter({
        token: telegramBotToken,
        logger: logger.child({ platform: 'telegram' }),
        clock: systemClock,
        ids: randomIdGenerator,
        doneMentionThresholdMs: comparableLimit(config.limits.doneMentionThresholdMs),
        linkPreviews: config.defaults.linkPreviews,
      }),
    )
  }
  if (config.adapters.slack.enabled && slackBotToken && slackAppToken) {
    adapters.push(
      createSlackAdapter({
        botToken: slackBotToken,
        appToken: slackAppToken,
        logger: logger.child({ platform: 'slack' }),
        clock: systemClock,
        ids: randomIdGenerator,
        doneMentionThresholdMs: comparableLimit(config.limits.doneMentionThresholdMs),
        linkPreviews: config.defaults.linkPreviews,
      }),
    )
  }
  return adapters
}

/** Returns the process exit code when startup fails; otherwise keeps running until a signal. */
export async function main(env: Readonly<Record<string, string | undefined>>): Promise<number> {
  const loaded = loadConfig({ env, readFile: readConfigFile })
  if (!loaded.ok) {
    const bootLogger = createLogger('info')
    bootLogger.fatal({ issues: loaded.issues }, 'invalid configuration')
    bootLogger.flush()
    return 1
  }
  const { config } = loaded
  const logger = createLogger(config.logLevel)

  process.on('unhandledRejection', (reason) => {
    logger.error({ err: reason }, 'unhandled promise rejection')
  })

  mkdirSync(config.dataDir, { recursive: true })
  mkdirSync(config.chatSandboxDir, { recursive: true })
  const db = openDatabase(join(config.dataDir, DATABASE_FILE))

  const adapters = createAdapters(config, logger)
  if (adapters.length === 0) {
    logger.fatal({}, 'no platform adapter is enabled')
    db.close()
    logger.flush()
    return 1
  }

  const core = createCore({
    config,
    db,
    agent: sdkAgentFactory,
    adapters,
    clock: systemClock,
    ids: randomIdGenerator,
    logger,
    reloadConfig: () => loadConfig({ env, readFile: readConfigFile }),
  })

  let health: AsyncDisposable | null = null
  let isStopping = false
  const shutdown = async (signal: string): Promise<void> => {
    if (isStopping) return
    isStopping = true
    logger.info({ signal }, 'shutting down')
    const deadline = systemClock.setTimeout(() => {
      logger.error({}, 'shutdown deadline exceeded, exiting')
      logger.flush()
      process.exit(1)
    }, SHUTDOWN_DEADLINE_MS)
    try {
      await health?.[Symbol.asyncDispose]()
      await core.stop({ graceMs: SHUTDOWN_GRACE_MS })
      db.close()
      logger.info({}, 'stopped')
    } finally {
      deadline[Symbol.dispose]()
      logger.flush()
    }
    process.exit(0)
  }
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => void shutdown(signal))
  }

  try {
    await core.start()
  } catch (error) {
    logger.fatal({ err: error }, 'startup failed')
    await core.stop()
    db.close()
    logger.flush()
    return 1
  }
  if (config.healthPort !== null) {
    try {
      health = await startHealthServer(config.healthPort, () => core.health(), logger)
    } catch (error) {
      logger.error({ err: error, port: config.healthPort }, 'health check could not listen')
    }
  }
  logger.info(
    { dataDir: config.dataDir, platforms: adapters.map((a) => a.platform) },
    'bridge started',
  )
  return 0
}
