import { AppError, type CommandSet, type CommandSpec } from '@repo/core'
import {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  ApplicationIntegrationType,
  InteractionContextType,
} from 'discord.js'
import { z } from 'zod'

export interface CommandOptionChoice {
  readonly name: string
  readonly value: string
}

export interface CommandOptionData {
  readonly type:
    | ApplicationCommandOptionType.String
    | ApplicationCommandOptionType.Integer
    | ApplicationCommandOptionType.Number
    | ApplicationCommandOptionType.Boolean
  readonly name: string
  readonly description: string
  readonly required: boolean
  readonly choices?: readonly CommandOptionChoice[]
}

export interface SubcommandData {
  readonly type: ApplicationCommandOptionType.Subcommand
  readonly name: string
  readonly description: string
  readonly options: readonly CommandOptionData[]
}

export interface SubcommandGroupData {
  readonly type: ApplicationCommandOptionType.SubcommandGroup
  readonly name: string
  readonly description: string
  readonly options: readonly SubcommandData[]
}

export interface CommandData {
  readonly type: ApplicationCommandType.ChatInput
  readonly name: string
  readonly description: string
  readonly options: readonly (SubcommandData | SubcommandGroupData)[]
  /** Sent as-is to the REST API, hence the snake_case names. */
  readonly integration_types: readonly ApplicationIntegrationType[]
  readonly contexts: readonly InteractionContextType[]
}

const MAX_DESCRIPTION_LENGTH = 100
const MAX_CHOICES = 25

const PropertySchema = z.object({
  type: z.string().optional(),
  enum: z.array(z.unknown()).optional(),
  description: z.string().optional(),
})

const ObjectSchema = z.object({
  properties: z.record(z.string(), PropertySchema).default({}),
  required: z.array(z.string()).default([]),
})

/**
 * The one slash command for the whole set: ungrouped commands become subcommands
 * (`/coffee new`), grouped ones subcommands of a group (`/coffee session assign`).
 */
export function toCommandData(set: CommandSet): CommandData {
  const options: (SubcommandData | SubcommandGroupData)[] = []
  const groups = new Map<string, SubcommandData[]>()
  for (const spec of set.commands) {
    const subcommand = toSubcommand(spec)
    if (!spec.group) {
      options.push(subcommand)
      continue
    }
    const existing = groups.get(spec.group.name)
    if (existing) {
      existing.push(subcommand)
      continue
    }
    const members = [subcommand]
    groups.set(spec.group.name, members)
    options.push({
      type: ApplicationCommandOptionType.SubcommandGroup,
      name: spec.group.name,
      description: toDescription(spec.group.description, spec.group.name),
      options: members,
    })
  }
  return {
    type: ApplicationCommandType.ChatInput,
    name: set.root.name,
    description: toDescription(set.root.description, set.root.name),
    options,
    // Without these Discord derives both from the app's install settings, and an app set to
    // User Install only gets user commands that fail in servers with "Unknown Integration".
    integration_types: [ApplicationIntegrationType.GuildInstall],
    contexts: [InteractionContextType.Guild, InteractionContextType.BotDM],
  }
}

function toSubcommand(spec: CommandSpec): SubcommandData {
  return {
    type: ApplicationCommandOptionType.Subcommand,
    name: spec.name,
    description: toDescription(spec.description, spec.name),
    options: toCommandOptions(spec.name, spec.args),
  }
}

export function toCommandOptions(
  commandName: string,
  args: z.ZodObject,
): readonly CommandOptionData[] {
  const parsed = ObjectSchema.safeParse(z.toJSONSchema(args, { io: 'input' }))
  if (!parsed.success) {
    throw new AppError('INVALID_STATE', `command ${commandName} has unsupported args`, {
      cause: parsed.error,
    })
  }
  const required = new Set(parsed.data.required)
  const options = Object.entries(parsed.data.properties).map(([name, property]) =>
    toOption(commandName, name, property, required.has(name)),
  )
  return [...options.filter((o) => o.required), ...options.filter((o) => !o.required)]
}

function toOption(
  commandName: string,
  name: string,
  property: z.infer<typeof PropertySchema>,
  isRequired: boolean,
): CommandOptionData {
  const base = {
    name,
    description: toDescription(property.description, name),
    required: isRequired,
  }
  switch (property.type) {
    case 'string': {
      const choices = toChoices(property.enum)
      return choices
        ? { ...base, type: ApplicationCommandOptionType.String, choices }
        : { ...base, type: ApplicationCommandOptionType.String }
    }
    case 'integer':
      return { ...base, type: ApplicationCommandOptionType.Integer }
    case 'number':
      return { ...base, type: ApplicationCommandOptionType.Number }
    case 'boolean':
      return { ...base, type: ApplicationCommandOptionType.Boolean }
    case undefined:
    default:
      throw new AppError(
        'INVALID_STATE',
        `command ${commandName} option ${name} has unsupported type ${String(property.type)}`,
      )
  }
}

function toChoices(values: readonly unknown[] | undefined): readonly CommandOptionChoice[] | null {
  if (!values) return null
  return values
    .filter((value) => typeof value === 'string')
    .slice(0, MAX_CHOICES)
    .map((value) => ({ name: value, value }))
}

function toDescription(description: string | undefined, fallback: string): string {
  const text = description?.trim() || fallback
  return text.length <= MAX_DESCRIPTION_LENGTH
    ? text
    : `${text.slice(0, MAX_DESCRIPTION_LENGTH - 1)}…`
}

/** The parts of a received option tree this adapter reads. */
export interface ReceivedOption {
  readonly name: string
  readonly type: ApplicationCommandOptionType
  readonly value?: string | number | boolean | undefined
  readonly options?: readonly ReceivedOption[] | undefined
}

export interface ReceivedPath {
  readonly group?: string
  readonly name: string
  readonly rawArgs: Readonly<Record<string, unknown>>
}

/** `/coffee session assign id:x` → group `session`, name `assign`, args `{ id: 'x' }`. */
export function toReceivedPath(options: readonly ReceivedOption[]): ReceivedPath {
  const [first] = options
  if (first?.type === ApplicationCommandOptionType.SubcommandGroup) {
    const [sub] = first.options ?? []
    return { group: first.name, name: sub?.name ?? '', rawArgs: toRawArgs(sub?.options ?? []) }
  }
  if (first?.type === ApplicationCommandOptionType.Subcommand) {
    return { name: first.name, rawArgs: toRawArgs(first.options ?? []) }
  }
  return { name: '', rawArgs: toRawArgs(options) }
}

const toRawArgs = (options: readonly ReceivedOption[]): Record<string, unknown> =>
  Object.fromEntries(options.map((option) => [option.name, option.value]))
