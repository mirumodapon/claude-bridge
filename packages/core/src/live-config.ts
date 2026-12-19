import type { Config } from '@repo/config'

/**
 * Settings read once at startup: changing them takes a restart. A reload keeps their current
 * value and reports the change instead of applying half of it.
 */
export const RESTART_ONLY_PATHS: readonly string[] = [
  'configPath',
  'dataDir',
  'claudeDir',
  'logLevel',
  'healthPort',
  'secrets',
  'chatSandboxDir',
  'commands',
  'adapters',
  'scheduler',
  'defaults.linkPreviews',
  'limits.maxConcurrentTurns',
  'limits.doneMentionThresholdMs',
]

export interface ReloadOutcome {
  /** Settings that changed and now apply, as dotted paths. */
  readonly applied: readonly string[]
  /** Settings that changed in the file but wait for a restart. */
  readonly pending: readonly string[]
}

/** A `Config` whose reads always see the latest reload; hand `config` out instead of a copy. */
export interface LiveConfig {
  readonly config: Config
  /** Applies `next`, keeping the restart-only settings as they are. */
  reload(next: Config): ReloadOutcome
}

type Tree = Readonly<Record<string, unknown>>

const isTree = (value: unknown): value is Tree =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

/** Leaf paths whose values differ; arrays count as one value. */
export function changedPaths(before: unknown, after: unknown, prefix = ''): string[] {
  if (!isTree(before) || !isTree(after)) return same(before, after) ? [] : [prefix]
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  return [...keys].flatMap((key) =>
    changedPaths(before[key], after[key], prefix === '' ? key : `${prefix}.${key}`),
  )
}

const isUnder = (path: string, root: string): boolean =>
  path === root || path.startsWith(`${root}.`)

const isPending = (path: string): boolean => RESTART_ONLY_PATHS.some((root) => isUnder(path, root))

/** `next` with every RESTART_ONLY_PATHS value taken from `current`. */
export function keepRestartOnly(next: Config, current: Config): Config {
  return {
    ...next,
    configPath: current.configPath,
    dataDir: current.dataDir,
    claudeDir: current.claudeDir,
    logLevel: current.logLevel,
    healthPort: current.healthPort,
    secrets: current.secrets,
    chatSandboxDir: current.chatSandboxDir,
    commands: current.commands,
    adapters: current.adapters,
    scheduler: current.scheduler,
    defaults: { ...next.defaults, linkPreviews: current.defaults.linkPreviews },
    limits: {
      ...next.limits,
      maxConcurrentTurns: current.limits.maxConcurrentTurns,
      doneMentionThresholdMs: current.limits.doneMentionThresholdMs,
    },
  }
}

export function createLiveConfig(initial: Config): LiveConfig {
  let current: Config = initial
  const config = new Proxy<Config>(initial, {
    get: (_target, key) => Reflect.get(current, key),
    has: (_target, key) => Reflect.has(current, key),
    ownKeys: () => Reflect.ownKeys(current),
    getOwnPropertyDescriptor: (_target, key) => {
      const descriptor = Reflect.getOwnPropertyDescriptor(current, key)
      return descriptor === undefined ? undefined : { ...descriptor, configurable: true }
    },
  })
  return {
    config,
    reload(next) {
      const changed = changedPaths(current, next)
      current = keepRestartOnly(next, current)
      return {
        applied: changed.filter((path) => !isPending(path)),
        pending: changed.filter(isPending),
      }
    },
  }
}
