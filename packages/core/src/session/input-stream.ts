import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'

export class InputStream implements AsyncIterable<SDKUserMessage> {
  readonly #buffer: SDKUserMessage[] = []
  #waiter: ((result: IteratorResult<SDKUserMessage>) => void) | null = null
  #isClosed = false

  get isClosed(): boolean {
    return this.#isClosed
  }

  push(message: SDKUserMessage): void {
    if (this.#isClosed) return
    if (this.#waiter) {
      const resolve = this.#waiter
      this.#waiter = null
      resolve({ value: message, done: false })
      return
    }
    this.#buffer.push(message)
  }

  close(): void {
    if (this.#isClosed) return
    this.#isClosed = true
    if (this.#waiter) {
      const resolve = this.#waiter
      this.#waiter = null
      resolve({ value: undefined, done: true })
    }
  }

  [Symbol.asyncIterator](): AsyncIterator<SDKUserMessage> {
    return {
      next: (): Promise<IteratorResult<SDKUserMessage>> => {
        const buffered = this.#buffer.shift()
        if (buffered) return Promise.resolve({ value: buffered, done: false })
        if (this.#isClosed) return Promise.resolve({ value: undefined, done: true })
        return new Promise((resolve) => {
          this.#waiter = resolve
        })
      },
      return: (): Promise<IteratorResult<SDKUserMessage>> => {
        this.close()
        return Promise.resolve({ value: undefined, done: true })
      },
    }
  }
}
