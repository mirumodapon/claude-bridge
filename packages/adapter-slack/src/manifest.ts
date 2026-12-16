import { type CommandSet, type CommandSpec, commandPath } from '@repo/core'
import { type CommandField, describeCommandArgs } from './command-schema.js'

/** One `features.slash_commands` entry of a Slack app manifest. */
export interface SlackManifestCommand {
  readonly command: string
  readonly description: string
  readonly usage_hint?: string
  readonly should_escape: boolean
}

const MAX_DESCRIPTION_LENGTH = 100
const MAX_USAGE_HINT_LENGTH = 100
/** Longer enum lists show the field name instead, so the other options still fit the hint. */
const MAX_INLINE_CHOICES_LENGTH = 60

/**
 * The slash command entry to paste into the Slack app manifest: only the root, since every
 * command is typed after it. Slack only delivers commands declared in the app config, so this
 * is the owner's half of `registerCommands`. `should_escape` is on so mentions arrive as user ids
 * that `member add @someone` can use.
 */
export function slackManifestCommands(set: CommandSet): readonly SlackManifestCommand[] {
  const paths = ['help', ...set.commands.map(commandPath).filter((path) => path !== 'help')]
  return [
    {
      command: `/${set.root.name}`,
      description: truncate(set.root.description.trim() || set.root.name, MAX_DESCRIPTION_LENGTH),
      usage_hint: truncate(paths.join(' | '), MAX_USAGE_HINT_LENGTH),
      should_escape: true,
    },
  ]
}

/** A usage hint that matches what `parseCommandText` accepts. */
export function usageHint(spec: CommandSpec): string {
  const shape = describeCommandArgs(spec.name, spec.args)
  const parts: string[] = []
  if (shape.leading) parts.push(placeholder(shape.leading))
  for (const field of shape.fields.values()) {
    if (field === shape.leading || field === shape.freeText) continue
    const part = field.type === 'boolean' ? field.name : `${field.name}:${placeholder(field)}`
    parts.push(field.required ? part : `[${part}]`)
  }
  if (shape.freeText) {
    const part = `<${shape.freeText.name}>`
    parts.push(shape.freeText.required ? part : `[${part}]`)
  }
  return parts.join(' ')
}

function placeholder(field: CommandField): string {
  const choices = field.choices?.join('|')
  if (choices !== undefined && choices.length <= MAX_INLINE_CHOICES_LENGTH) return `<${choices}>`
  return `<${field.type === 'string' ? field.name : field.type}>`
}

function truncate(text: string, maxLength: number): string {
  return text.length <= maxLength ? text : `${text.slice(0, maxLength - 1)}…`
}
