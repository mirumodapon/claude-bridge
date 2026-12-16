import { AppError, type CommandSpec } from '@repo/core'
import { z } from 'zod'

export type ArgType = 'string' | 'number' | 'integer' | 'boolean'

export interface ArgField {
  readonly name: string
  readonly type: ArgType
  readonly isRequired: boolean
  readonly choices: readonly string[]
}

export interface ArgsShape {
  readonly fields: readonly ArgField[]
  /**
   * The field that bare words fill: the only required string field, or else the only string
   * field. Null when the schema has no such field.
   */
  readonly primary: string | null
}

export interface ParsedCommand {
  readonly name: string
  /** The bot username after `@`, if the command named one. */
  readonly target: string | null
  readonly rest: string
}

export interface BotCommandData {
  readonly command: string
  readonly description: string
}

export interface BotCommandList {
  readonly commands: readonly BotCommandData[]
  /** Specs whose names Telegram does not accept. */
  readonly skipped: readonly string[]
}

interface Token {
  readonly key: string | null
  readonly value: string
  /** The token as typed, used when a `key:` token is treated as a plain word. */
  readonly raw: string
}

const COMMAND = /^\/([A-Za-z0-9_]{1,32})(?:@([A-Za-z0-9_]{1,64}))?(?=\s|$)\s*([\s\S]*)$/
const TELEGRAM_COMMAND_NAME = /^[a-z0-9_]{1,32}$/
const KEY_PREFIX = /^([A-Za-z_][A-Za-z0-9_]*):/
const MAX_DESCRIPTION_LENGTH = 256
const TRUE_WORDS: ReadonlySet<string> = new Set(['true', 'yes', '1', 'on'])
const FALSE_WORDS: ReadonlySet<string> = new Set(['false', 'no', '0', 'off'])

const PropertySchema = z.object({
  type: z.string().optional(),
  enum: z.array(z.unknown()).optional(),
})

const ObjectSchema = z.object({
  properties: z.record(z.string(), PropertySchema).default({}),
  required: z.array(z.string()).default([]),
})

/** Splits `/name@bot rest`; null when `text` does not start with a command. */
export function parseCommandText(text: string): ParsedCommand | null {
  const match = COMMAND.exec(text)
  if (match?.[1] === undefined) return null
  return { name: match[1].toLowerCase(), target: match[2] ?? null, rest: (match[3] ?? '').trim() }
}

export function describeArgs(commandName: string, args: z.ZodObject): ArgsShape {
  const parsed = ObjectSchema.safeParse(z.toJSONSchema(args, { io: 'input' }))
  if (!parsed.success) {
    throw new AppError('INVALID_STATE', `command ${commandName} has unsupported args`, {
      cause: parsed.error,
    })
  }
  const required = new Set(parsed.data.required)
  const fields = Object.entries(parsed.data.properties).map(([name, property]): ArgField => ({
    name,
    type: toArgType(commandName, name, property.type),
    isRequired: required.has(name),
    choices: (property.enum ?? []).filter((value) => typeof value === 'string'),
  }))
  return { fields, primary: primaryField(fields) }
}

function toArgType(commandName: string, name: string, type: string | undefined): ArgType {
  switch (type) {
    case 'string':
    case 'number':
    case 'integer':
    case 'boolean':
      return type
    default:
      throw new AppError(
        'INVALID_STATE',
        `command ${commandName} option ${name} has unsupported type ${String(type)}`,
      )
  }
}

/** The one enum field that allows `word`, so `/session assign id:x` reads `assign` as the action. */
function choiceFieldFor(word: string, fields: readonly ArgField[]): ArgField | null {
  const lower = word.toLowerCase()
  const matches = fields.filter((field) =>
    field.choices.some((choice) => choice.toLowerCase() === lower),
  )
  const [only] = matches
  return matches.length === 1 && only ? only : null
}

function primaryField(fields: readonly ArgField[]): string | null {
  const strings = fields.filter((field) => field.type === 'string')
  const required = strings.filter((field) => field.isRequired)
  if (required.length === 1) return required[0]?.name ?? null
  if (required.length === 0 && strings.length === 1) return strings[0]?.name ?? null
  return null
}

/**
 * Turns the text after a command into raw arguments for core's zod validation:
 *
 * - a leading bare word that is a value of exactly one enum field sets that field
 *   (`/session assign id:x`); the rest is parsed as if that field did not exist
 * - `key:value` and `key:"quoted value"` set a field, coerced by the field's type
 * - a bare word naming a boolean field sets it to true (`/stop all`)
 * - without `key:` tokens, the whole text fills the primary field (`/chat hello world`);
 *   with them, the remaining bare words do
 *
 * Unknown keys are kept so validation can report them, except when the command has a primary
 * field: there they are ordinary words, so `/chat see http://x` keeps its URL.
 */
export function parseCommandArgs(
  rest: string,
  shape: ArgsShape | null,
): Readonly<Record<string, unknown>> {
  const [head] = tokenize(rest)
  const choice = shape && head?.key === null ? choiceFieldFor(head.value, shape.fields) : null
  if (shape && head && choice) {
    const others = shape.fields.filter((field) => field.name !== choice.name)
    const remaining = rest.trimStart().slice(head.raw.length)
    return {
      ...parseCommandArgs(remaining, { fields: others, primary: primaryField(others) }),
      [choice.name]: coerce(choice, head.value),
    }
  }
  const fields = new Map(shape?.fields.map((field) => [field.name, field]))
  const primary = shape?.primary ?? null
  const tokens = tokenize(rest).map((token) =>
    token.key !== null && !fields.has(token.key) && primary !== null
      ? { key: null, value: token.raw, raw: token.raw }
      : token,
  )
  const result: Record<string, unknown> = {}
  const keyed = tokens.filter((token) => token.key !== null)
  const words = tokens.filter((token) => token.key === null).map((token) => token.value)
  const isFlagsOnly =
    words.length > 0 && words.every((word) => fields.get(word)?.type === 'boolean')

  if (primary !== null && keyed.length === 0 && !isFlagsOnly) {
    if (rest.trim() !== '') result[primary] = coerce(fields.get(primary), unquote(rest.trim()))
    return result
  }
  for (const token of keyed) {
    if (token.key !== null) result[token.key] = coerce(fields.get(token.key), token.value)
  }
  const leftover: string[] = []
  for (const word of words) {
    if (fields.get(word)?.type === 'boolean' && !(word in result)) result[word] = true
    else leftover.push(word)
  }
  if (primary !== null && leftover.length > 0 && !(primary in result)) {
    result[primary] = coerce(fields.get(primary), leftover.join(' '))
  }
  return result
}

function coerce(field: ArgField | undefined, value: string): unknown {
  switch (field?.type) {
    case 'boolean': {
      const word = value.toLowerCase()
      if (TRUE_WORDS.has(word)) return true
      if (FALSE_WORDS.has(word)) return false
      return value
    }
    case 'number':
    case 'integer': {
      const number = Number(value)
      return value.trim() !== '' && Number.isFinite(number) ? number : value
    }
    case 'string':
      return field.choices.find((choice) => choice.toLowerCase() === value.toLowerCase()) ?? value
    case undefined:
    default:
      return value
  }
}

function unquote(text: string): string {
  const quoted = readQuoted(text, 0)
  return quoted !== null && quoted.end === text.length ? quoted.value : text
}

function tokenize(text: string): readonly Token[] {
  const tokens: Token[] = []
  let index = 0
  while (index < text.length) {
    while (index < text.length && /\s/.test(text.charAt(index))) index += 1
    if (index >= text.length) break
    const start = index
    const key = KEY_PREFIX.exec(text.slice(index))?.[1] ?? null
    if (key !== null) index += key.length + 1
    const quoted = readQuoted(text, index)
    let value: string
    if (quoted) {
      value = quoted.value
      index = quoted.end
    } else {
      const valueStart = index
      while (index < text.length && !/\s/.test(text.charAt(index))) index += 1
      value = text.slice(valueStart, index)
    }
    tokens.push({ key, value, raw: text.slice(start, index) })
  }
  return tokens
}

/** Reads a `"..."` string at `start` (with `\"` and `\\` escapes); unterminated runs to the end. */
function readQuoted(
  text: string,
  start: number,
): { readonly value: string; readonly end: number } | null {
  if (text.charAt(start) !== '"') return null
  let value = ''
  let index = start + 1
  while (index < text.length) {
    const char = text.charAt(index)
    if (char === '\\' && (text.charAt(index + 1) === '"' || text.charAt(index + 1) === '\\')) {
      value += text.charAt(index + 1)
      index += 2
    } else if (char === '"') {
      return { value, end: index + 1 }
    } else {
      value += char
      index += 1
    }
  }
  return { value, end: index }
}

/** A one-line usage hint, e.g. `/access <action> [user:…] [clear]`. */
export function formatUsage(name: string, shape: ArgsShape): string {
  const parts = shape.fields.map((field) => {
    const text =
      field.name === shape.primary
        ? `<${field.name}>`
        : field.type === 'boolean'
          ? field.name
          : `${field.name}:…`
    return field.isRequired ? text : `[${text}]`
  })
  return [`/${name}`, ...parts].join(' ')
}

export function toBotCommands(specs: readonly CommandSpec[]): BotCommandList {
  const commands: BotCommandData[] = []
  const skipped: string[] = []
  for (const spec of specs) {
    if (!TELEGRAM_COMMAND_NAME.test(spec.name)) {
      skipped.push(spec.name)
      continue
    }
    const description = spec.description.trim() || spec.name
    const usage = formatUsage(spec.name, describeArgs(spec.name, spec.args))
    const withUsage = `${description}（${usage}）`
    commands.push({
      command: spec.name,
      description:
        usage !== `/${spec.name}` && withUsage.length <= MAX_DESCRIPTION_LENGTH
          ? withUsage
          : truncate(description, MAX_DESCRIPTION_LENGTH),
    })
  }
  return { commands, skipped }
}

function truncate(text: string, maxLength: number): string {
  return text.length <= maxLength ? text : `${text.slice(0, maxLength - 1)}…`
}
