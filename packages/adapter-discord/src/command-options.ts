import { AppError, type CommandSpec } from '@repo/core'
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

export interface CommandData {
  readonly type: ApplicationCommandType.ChatInput
  readonly name: string
  readonly description: string
  readonly options: readonly CommandOptionData[]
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

export function toCommandData(spec: CommandSpec): CommandData {
  return {
    type: ApplicationCommandType.ChatInput,
    name: spec.name,
    description: toDescription(spec.description, spec.name),
    options: toCommandOptions(spec.name, spec.args),
    // Without these Discord derives both from the app's install settings, and an app set to
    // User Install only gets user commands that fail in servers with "Unknown Integration".
    integration_types: [ApplicationIntegrationType.GuildInstall],
    contexts: [InteractionContextType.Guild, InteractionContextType.BotDM],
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
