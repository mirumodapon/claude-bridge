import type { Database, TaskRecord } from '@repo/db'

import type { Clock } from '../shared/clock.js'
import type { Logger } from '../shared/logger.js'
import { nextScheduleRun } from './time.js'

const TICK_MS = 30_000

export interface Firing {
  readonly task: TaskRecord
  /** When the run was due; later than that when the bot was down or busy. */
  readonly dueAt: number
}

export interface SchedulerDeps {
  readonly db: Database
  readonly clock: Clock
  readonly logger: Logger
  readonly timezone: string
  /** Runs a due task in its chat. */
  readonly fire: (firing: Firing) => Promise<void>
}

/**
 * Fires due tasks every 30 seconds. Each task is moved on (a schedule to its next run, a
 * reminder removed) before it fires, so a crash mid-run never fires it twice. Runs missed while
 * the bot was down fire once on start-up.
 */
export class Scheduler {
  readonly #deps: SchedulerDeps

  constructor(deps: SchedulerDeps) {
    this.#deps = deps
  }

  start(): Disposable {
    this.tick()
    return this.#deps.clock.setInterval(() => this.tick(), TICK_MS)
  }

  /** Returns how many tasks fired. */
  tick(): number {
    const { db, clock, logger, timezone, fire } = this.#deps
    const now = clock.now()
    let fired = 0
    for (const task of db.tasks.due(now)) {
      const dueAt = task.nextRunAt ?? now
      if (task.kind === 'reminder' || task.cron === null) {
        db.tasks.delete(task.id)
      } else {
        db.tasks.upsert({
          ...task,
          nextRunAt: nextScheduleRun(task.cron, timezone, now),
          lastRunAt: now,
        })
      }
      fired += 1
      logger.info({ taskId: task.id, kind: task.kind, scopeKey: task.scopeKey }, 'task fired')
      fire({ task, dueAt }).catch((error: unknown) => {
        logger.error({ err: error, taskId: task.id }, 'task run failed')
      })
    }
    return fired
  }
}
