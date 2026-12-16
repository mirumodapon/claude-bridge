export interface Clock {
  now(): number
  setTimeout(fn: () => void, ms: number): Disposable
  setInterval(fn: () => void, ms: number): Disposable
}

export const systemClock: Clock = {
  now: () => Date.now(),
  setTimeout(fn, ms) {
    const handle = setTimeout(fn, ms)
    return { [Symbol.dispose]: () => clearTimeout(handle) }
  },
  setInterval(fn, ms) {
    const handle = setInterval(fn, ms)
    return { [Symbol.dispose]: () => clearInterval(handle) }
  },
}
