interface Waiter {
  readonly key: string
  readonly wake: () => void
}

/**
 * Limits how many sessions run a turn at the same time (spec N-2.2, tech §5.5).
 * Sessions that cannot start wait in FIFO order and are woken when a slot frees.
 */
export class TurnGate {
  readonly #limit: number
  readonly #running = new Set<string>()
  #waiting: Waiter[] = []

  constructor(limit: number) {
    this.#limit = limit
  }

  get runningCount(): number {
    return this.#running.size
  }

  get waitingCount(): number {
    return this.#waiting.length
  }

  /** Returns true when `key` may run now; otherwise queues it and calls `wake` later. */
  tryAcquire(key: string, wake: () => void): boolean {
    if (this.#running.has(key)) return true
    if (this.#running.size < this.#limit && this.#waiting.length === 0) {
      this.#running.add(key)
      return true
    }
    if (!this.#waiting.some((w) => w.key === key)) this.#waiting.push({ key, wake })
    return false
  }

  /** 1-based position among waiting sessions, or 0 when not waiting. */
  position(key: string): number {
    return this.#waiting.findIndex((w) => w.key === key) + 1
  }

  release(key: string): void {
    this.#running.delete(key)
    this.#drain()
  }

  cancel(key: string): void {
    this.#waiting = this.#waiting.filter((w) => w.key !== key)
  }

  #drain(): void {
    while (this.#running.size < this.#limit) {
      const next = this.#waiting.shift()
      if (!next) return
      this.#running.add(next.key)
      next.wake()
    }
  }
}
