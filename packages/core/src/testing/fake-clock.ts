import type { Clock } from '../shared/clock.js'

interface ScheduledTimer {
  readonly id: number
  readonly fn: () => void
  readonly intervalMs: number | null
  dueAt: number
}

const MIN_INTERVAL_MS = 1

export class FakeClock implements Clock {
  #nowMs: number
  #nextId = 1
  readonly #timers = new Map<number, ScheduledTimer>()

  constructor(startMs = 0) {
    this.#nowMs = startMs
  }

  get pendingTimers(): number {
    return this.#timers.size
  }

  now(): number {
    return this.#nowMs
  }

  setTimeout(fn: () => void, ms: number): Disposable {
    return this.#schedule(fn, Math.max(0, ms), null)
  }

  setInterval(fn: () => void, ms: number): Disposable {
    const intervalMs = Math.max(MIN_INTERVAL_MS, ms)
    return this.#schedule(fn, intervalMs, intervalMs)
  }

  /** Runs due timers in order of due time, then registration; timers may schedule more timers. */
  advance(ms: number): void {
    const targetMs = this.#nowMs + ms
    for (let timer = this.#nextDue(targetMs); timer; timer = this.#nextDue(targetMs)) {
      this.#nowMs = timer.dueAt
      if (timer.intervalMs === null) {
        this.#timers.delete(timer.id)
      } else {
        timer.dueAt += timer.intervalMs
      }
      timer.fn()
    }
    this.#nowMs = targetMs
  }

  #schedule(fn: () => void, delayMs: number, intervalMs: number | null): Disposable {
    const id = this.#nextId++
    this.#timers.set(id, { id, fn, intervalMs, dueAt: this.#nowMs + delayMs })
    return { [Symbol.dispose]: () => this.#timers.delete(id) }
  }

  #nextDue(targetMs: number): ScheduledTimer | undefined {
    let next: ScheduledTimer | undefined
    for (const timer of this.#timers.values()) {
      if (timer.dueAt > targetMs) continue
      if (!next || timer.dueAt < next.dueAt) next = timer
    }
    return next
  }
}
