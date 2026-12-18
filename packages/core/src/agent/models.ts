import type { Clock } from '../shared/clock.js'
import type { Logger } from '../shared/logger.js'
import { withTimeout } from '../shared/timeout.js'
import type { AvailableModel, ListModelsParams } from './factory.js'

const CACHE_MS = 10 * 60_000
const LIST_TIMEOUT_MS = 15_000
/** Claude Code takes `opus[1m]` for the 1M-token context window. */
const CONTEXT_SUFFIX = /\[[^\]]*\]$/

export type ModelCheck =
  | {
      readonly kind: 'known'
      /** The name as Claude Code spells it, suffix kept. */
      readonly id: string
    }
  | {
      readonly kind: 'unknown'
      readonly available: readonly AvailableModel[]
    }
  /** The list could not be read; the name was not checked. */
  | { readonly kind: 'unverified' }

export interface ModelCatalogDeps {
  readonly list: ((params: ListModelsParams) => Promise<readonly AvailableModel[]>) | undefined
  readonly cwd: string
  readonly clock: Clock
  readonly logger: Logger
}

/** Checks model names against the list Claude Code offers, kept for a few minutes. */
export class ModelCatalog {
  readonly #deps: ModelCatalogDeps
  #cached: { readonly models: readonly AvailableModel[]; readonly at: number } | null = null

  constructor(deps: ModelCatalogDeps) {
    this.#deps = deps
  }

  async check(name: string): Promise<ModelCheck> {
    const models = await this.#models()
    if (models === null) return { kind: 'unverified' }
    const id = findModel(models, name)
    return id === null ? { kind: 'unknown', available: models } : { kind: 'known', id }
  }

  async #models(): Promise<readonly AvailableModel[] | null> {
    const { list, cwd, clock, logger } = this.#deps
    if (!list) return null
    const now = clock.now()
    if (this.#cached && now - this.#cached.at < CACHE_MS) return this.#cached.models
    try {
      const models = await withTimeout(() => list({ cwd }), LIST_TIMEOUT_MS, { clock })
      if (models.length === 0) return null
      this.#cached = { models, at: now }
      return models
    } catch (error) {
      logger.warn({ err: error }, 'listing models failed; the model name goes unchecked')
      return null
    }
  }
}

/** The matching model's id with `name`'s suffix, or null; case is ignored. */
export function findModel(models: readonly AvailableModel[], name: string): string | null {
  const trimmed = name.trim()
  const suffix = CONTEXT_SUFFIX.exec(trimmed)?.[0] ?? ''
  const base = trimmed.slice(0, trimmed.length - suffix.length).toLowerCase()
  for (const model of models) {
    if (model.id.toLowerCase() === base) return `${model.id}${suffix}`
  }
  for (const model of models) {
    if (model.resolvedId?.toLowerCase() === base) return `${model.resolvedId}${suffix}`
  }
  return null
}
