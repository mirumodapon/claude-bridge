import { AppError, type TurnActionKind } from '@repo/core'

/**
 * Inline keyboard `callback_data` is limited to 64 bytes, so buttons carry compact codes:
 *
 * - `t:s:<ref>` / `t:r:<ref>`: stop / retry the turn `<ref>`
 * - `a:<ref>:<index>`: choose the choice at `<index>` of the ask `<ref>`
 * - `a:<ref>:d`: show the ask's detail
 *
 * `<ref>` is the id itself when it is short and plain, otherwise `~<token>` from `CallbackIds`.
 */
export type CallbackAction =
  | { readonly kind: 'turn'; readonly action: TurnActionKind; readonly ref: string }
  | { readonly kind: 'choice'; readonly ref: string; readonly index: number }
  | { readonly kind: 'detail'; readonly ref: string }

export const MAX_CALLBACK_DATA_BYTES = 64
const MAX_INLINE_ID_LENGTH = 40
const MAX_CHOICE_INDEX = 99
const INLINE_ID = /^[\w-]{1,40}$/
const REF = String.raw`(~[0-9a-z]{1,10}|[\w-]{1,40})`
const TURN_DATA = new RegExp(String.raw`^t:([sr]):${REF}$`)
const ASK_DATA = new RegExp(String.raw`^a:${REF}:(d|\d{1,2})$`)

const TURN_CODES: Readonly<Record<TurnActionKind, string>> = { stop: 's', retry: 'r' }

export function formatTurnData(action: TurnActionKind, ref: string): string {
  return checked(`t:${TURN_CODES[action]}:${ref}`)
}

export function formatChoiceData(ref: string, index: number): string {
  if (!Number.isInteger(index) || index < 0 || index > MAX_CHOICE_INDEX) {
    throw new AppError('INVALID_STATE', 'ask choice index is not representable', { cause: index })
  }
  return checked(`a:${ref}:${index}`)
}

export function formatDetailData(ref: string): string {
  return checked(`a:${ref}:d`)
}

export function parseCallbackData(data: string): CallbackAction | null {
  const turn = TURN_DATA.exec(data)
  if (turn?.[1] !== undefined && turn[2] !== undefined) {
    return { kind: 'turn', action: turn[1] === 's' ? 'stop' : 'retry', ref: turn[2] }
  }
  const ask = ASK_DATA.exec(data)
  if (ask?.[1] !== undefined && ask[2] !== undefined) {
    return ask[2] === 'd'
      ? { kind: 'detail', ref: ask[1] }
      : { kind: 'choice', ref: ask[1], index: Number(ask[2]) }
  }
  return null
}

function checked(data: string): string {
  if (Buffer.byteLength(data) > MAX_CALLBACK_DATA_BYTES || parseCallbackData(data) === null) {
    throw new AppError('INVALID_STATE', 'callback data is not representable', { cause: data })
  }
  return data
}

/**
 * Maps ids to the `<ref>` used in callback data. Short plain ids are used as they are; any other
 * id gets a short-lived token, kept for the most recent `capacity` ids.
 */
export class CallbackIds {
  readonly #capacity: number
  readonly #byToken = new Map<string, string>()
  readonly #byId = new Map<string, string>()
  #next = 0

  constructor(capacity: number) {
    this.#capacity = capacity
  }

  toRef(id: string): string {
    if (id.length <= MAX_INLINE_ID_LENGTH && INLINE_ID.test(id)) return id
    const existing = this.#byId.get(id)
    if (existing !== undefined) return existing
    const token = `~${this.#next.toString(36)}`
    this.#next += 1
    this.#byToken.set(token, id)
    this.#byId.set(id, token)
    for (const [oldest, oldestId] of this.#byToken) {
      if (this.#byToken.size <= this.#capacity) break
      this.#byToken.delete(oldest)
      this.#byId.delete(oldestId)
    }
    return token
  }

  /** The id behind `ref`, or null when its token has expired or never existed. */
  fromRef(ref: string): string | null {
    if (!ref.startsWith('~')) return ref
    return this.#byToken.get(ref) ?? null
  }
}
