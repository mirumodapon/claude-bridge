import { AppError } from '@repo/core'
import { z } from 'zod'

export type FieldType = 'string' | 'integer' | 'number' | 'boolean'

export interface CommandField {
  readonly name: string
  readonly type: FieldType
  readonly required: boolean
  readonly description?: string
  /** Allowed values for an enum string field. */
  readonly choices?: readonly string[]
}

/** How free-form `command.text` maps onto a command's arguments. */
export interface CommandShape {
  readonly fields: ReadonlyMap<string, CommandField>
  /** Receives a leading bare word: the only required field when it is an enum, number or flag. */
  readonly leading: CommandField | null
  /** Receives the remaining free text: the only required string, or the only string at all. */
  readonly freeText: CommandField | null
}

const PropertySchema = z.object({
  type: z.string().optional(),
  enum: z.array(z.unknown()).optional(),
  description: z.string().optional(),
})

const ObjectSchema = z.object({
  properties: z.record(z.string(), PropertySchema).default({}),
  required: z.array(z.string()).default([]),
})

export function describeCommandArgs(commandName: string, args: z.ZodObject): CommandShape {
  const parsed = ObjectSchema.safeParse(z.toJSONSchema(args, { io: 'input' }))
  if (!parsed.success) {
    throw new AppError('INVALID_STATE', `command ${commandName} has unsupported args`, {
      cause: parsed.error,
    })
  }
  const required = new Set(parsed.data.required)
  const fields = new Map<string, CommandField>()
  for (const [name, property] of Object.entries(parsed.data.properties)) {
    fields.set(name, toField(name, property, required.has(name)))
  }
  return { fields, leading: leadingField(fields), freeText: freeTextField(fields) }
}

function toField(
  name: string,
  property: z.infer<typeof PropertySchema>,
  isRequired: boolean,
): CommandField {
  const type = toFieldType(property.type)
  const choices = property.enum?.filter((value) => typeof value === 'string')
  return {
    name,
    type,
    required: isRequired,
    ...(property.description === undefined ? {} : { description: property.description }),
    ...(choices && choices.length > 0 ? { choices } : {}),
  }
}

function toFieldType(type: string | undefined): FieldType {
  switch (type) {
    case 'integer':
    case 'number':
    case 'boolean':
      return type
    default:
      // Anything exotic is typed as text; core's zod validation reports the real problem.
      return 'string'
  }
}

const isPlainString = (field: CommandField): boolean =>
  field.type === 'string' && field.choices === undefined

function leadingField(fields: ReadonlyMap<string, CommandField>): CommandField | null {
  const required = [...fields.values()].filter((field) => field.required)
  const [only] = required
  return required.length === 1 && only && !isPlainString(only) ? only : null
}

function freeTextField(fields: ReadonlyMap<string, CommandField>): CommandField | null {
  const all = [...fields.values()]
  const required = all.filter((field) => field.required)
  const [onlyRequired] = required
  if (required.length === 1 && onlyRequired && isPlainString(onlyRequired)) return onlyRequired
  if (required.length > 0) return null
  const strings = all.filter(isPlainString)
  const [onlyString] = strings
  return strings.length === 1 && onlyString ? onlyString : null
}
