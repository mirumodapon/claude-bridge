import type { CommandField, CommandShape } from './command-schema.js'
import { decodeSlackText } from './mrkdwn.js'

export interface ParsedCommandText {
  readonly args: Readonly<Record<string, unknown>>
  /** Bare words no argument could take; non-empty means the text did not fit the command. */
  readonly leftover: string
}

interface Token {
  readonly raw: string
  readonly key: string | null
  readonly value: string
}

const KEY_PREFIX = /^([A-Za-z_][\w-]*):/u
const OPEN_QUOTES = new Map([
  ['"', '"'],
  ['“', '”'],
  ['„', '“'],
])
const TRUE_WORDS = new Set(['true', 'yes', 'y', '1', 'on'])
const FALSE_WORDS = new Set(['false', 'no', 'n', '0', 'off'])
const NUMBER = /^-?\d+(?:\.\d+)?$/u
const WHOLE_USER_MENTION = /^<@([UW][A-Z0-9]+)(?:\|[^>]*)?>$/u

/**
 * Parses a slash command's `text` into raw arguments for core's zod validation.
 *
 * - `key:value` and `key:"quoted value"` set a field; values are coerced by the field's type
 *   (booleans accept true/false/yes/no/1/0/on/off, numbers parse, enum values match
 *   case-insensitively). A bare word equal to a boolean field's name sets it to true.
 * - A leading bare word that is a value of exactly one enum field sets that field
 *   (`/session assign id:x`); the rest is parsed as if that field were already given.
 * - When the command has a free-text field and no known `key:` appears, the whole text is that
 *   field (`/chat explain key:value pairs` stays one string).
 * - Otherwise a leading bare word fills the only required enum/number/flag field, and the rest of
 *   the bare words fill the free-text field.
 * - Unknown keys pass through when there is no free-text field to absorb them.
 *
 * Slack escapes `&`, `<`, `>` and, with `should_escape`, wraps mentions and links in `<…>`. A value
 * that is exactly one user mention becomes the bare user id; other text is made readable.
 */
export function parseCommandText(text: string, shape: CommandShape): ParsedCommandText {
  const trimmed = text.trim()
  if (trimmed === '') return { args: {}, leftover: '' }
  const tokens = tokenize(trimmed)
  const [head] = tokens
  const choice = head?.key === null ? choiceFieldFor(head.value, shape) : null
  if (head && choice) {
    const rest = parseCommandText(trimmed.slice(head.raw.length), {
      ...shape,
      leading: shape.leading?.name === choice.name ? null : shape.leading,
    })
    return {
      args: { ...rest.args, [choice.name]: coerce(choice, head.value) },
      leftover: rest.leftover,
    }
  }
  const isFlag = (token: Token): boolean =>
    token.key === null && shape.fields.get(token.raw)?.type === 'boolean'
  const hasKnownKey = tokens.some((token) => token.key !== null && shape.fields.has(token.key))

  if (shape.freeText && !hasKnownKey && !tokens.every(isFlag)) {
    return { args: { [shape.freeText.name]: decodeSlackText(unquoteWhole(trimmed)) }, leftover: '' }
  }

  const args: Record<string, unknown> = {}
  const bare: Token[] = []
  for (const token of tokens) {
    if (token.key !== null && (shape.fields.has(token.key) || !shape.freeText)) {
      args[token.key] = coerce(shape.fields.get(token.key), decodeValue(token.value))
    } else if (isFlag(token)) {
      args[token.raw] = true
    } else {
      bare.push(token)
    }
  }
  const { leading, freeText } = shape
  if (leading && !(leading.name in args)) {
    const first = bare.shift()
    if (first) args[leading.name] = coerce(leading, decodeValue(first.value))
  }
  if (freeText && !(freeText.name in args) && bare.length > 0) {
    args[freeText.name] = decodeSlackText(bare.map((token) => token.value).join(' '))
    bare.length = 0
  }
  return { args, leftover: bare.map((token) => token.raw).join(' ') }
}

/** The one enum field that allows `word`, so `/session assign id:x` reads `assign` as the action. */
function choiceFieldFor(word: string, shape: CommandShape): CommandField | null {
  const lower = word.toLowerCase()
  const matches = [...shape.fields.values()].filter((field) =>
    field.choices?.some((choice) => choice.toLowerCase() === lower),
  )
  const [only] = matches
  return matches.length === 1 && only ? only : null
}

/** Splits on whitespace, keeping quoted strings and Slack `<…>` entities whole. */
export function tokenize(text: string): readonly Token[] {
  const tokens: Token[] = []
  let index = 0
  while (index < text.length) {
    while (index < text.length && /\s/u.test(text.charAt(index))) index += 1
    if (index >= text.length) break
    const start = index
    const key = KEY_PREFIX.exec(text.slice(index))?.[1] ?? null
    if (key !== null) index += key.length + 1
    const valueStart = index
    const close = OPEN_QUOTES.get(text.charAt(index))
    let value: string
    if (close === undefined) {
      index = scanBare(text, index)
      value = text.slice(valueStart, index)
    } else {
      const quoted = scanQuoted(text, index + 1, close)
      index = quoted.end
      value = quoted.value
    }
    tokens.push({ raw: text.slice(start, index), key, value })
  }
  return tokens
}

function scanBare(text: string, from: number): number {
  let index = from
  while (index < text.length && !/\s/u.test(text.charAt(index))) {
    if (text.charAt(index) === '<') {
      const end = text.indexOf('>', index)
      index = end === -1 ? text.length : end + 1
    } else {
      index += 1
    }
  }
  return index
}

function scanQuoted(
  text: string,
  from: number,
  close: string,
): { readonly value: string; readonly end: number } {
  let value = ''
  let index = from
  while (index < text.length) {
    const char = text.charAt(index)
    if (char === '\\' && index + 1 < text.length) {
      value += text.charAt(index + 1)
      index += 2
      continue
    }
    if (char === close || (close !== '"' && char === '"')) return { value, end: index + 1 }
    value += char
    index += 1
  }
  return { value, end: index }
}

function unquoteWhole(text: string): string {
  const tokens = tokenize(text)
  const [only] = tokens
  return tokens.length === 1 && only && only.key === null && only.raw !== only.value
    ? only.value
    : text
}

function decodeValue(value: string): string {
  const mention = WHOLE_USER_MENTION.exec(value.trim())
  return mention?.[1] ?? decodeSlackText(value)
}

function coerce(field: CommandField | undefined, value: string): unknown {
  if (!field) return value
  switch (field.type) {
    case 'boolean': {
      const word = value.toLowerCase()
      if (TRUE_WORDS.has(word)) return true
      if (FALSE_WORDS.has(word)) return false
      return value
    }
    case 'integer':
    case 'number':
      return NUMBER.test(value) ? Number(value) : value
    case 'string':
      return field.choices?.find((choice) => choice.toLowerCase() === value.toLowerCase()) ?? value
    default:
      return value
  }
}
