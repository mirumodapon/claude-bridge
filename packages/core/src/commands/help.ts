import { z } from 'zod'

import { hasLevel } from '../access/policy.js'
import { MESSAGES } from '../messages.js'
import { type CommandSet, type CommandSpec, commandPath, type PermissionLevel } from './spec.js'

const PropertySchema = z.object({ type: z.string().optional() })
const ObjectSchema = z.object({
  properties: z.record(z.string(), PropertySchema).default({}),
  required: z.array(z.string()).default([]),
})

/** `<id>` for required arguments, `[title]` for optional ones. */
export function argsUsage(spec: CommandSpec): string {
  const parsed = ObjectSchema.safeParse(z.toJSONSchema(spec.args, { io: 'input' }))
  if (!parsed.success) return ''
  const required = new Set(parsed.data.required)
  return Object.keys(parsed.data.properties)
    .map((name) => (required.has(name) ? `<${name}>` : `[${name}]`))
    .join(' ')
}

/** `/coffee session assign <id>` */
export function commandUsage(rootName: string, spec: CommandSpec): string {
  return [`/${rootName}`, commandPath(spec), argsUsage(spec)]
    .filter((part) => part !== '')
    .join(' ')
}

/** The commands `level` may use, by group; only `group`'s when given. */
export function formatHelp(set: CommandSet, level: PermissionLevel, group?: string): string {
  const usable = set.commands.filter(
    (spec) => hasLevel(level, spec.level) && (group === undefined || spec.group?.name === group),
  )
  const sections = new Map<string, CommandSpec[]>()
  for (const spec of usable) {
    const heading = spec.group
      ? `${spec.group.name}：${spec.group.description}`
      : MESSAGES.helpBasics
    sections.set(heading, [...(sections.get(heading) ?? []), spec])
  }
  const lines = [MESSAGES.helpHeader(set.root.name)]
  for (const [heading, specs] of sections) {
    lines.push('', `**${heading}**`)
    for (const spec of specs) {
      lines.push(`\`${commandUsage(set.root.name, spec)}\`：${spec.description}`)
    }
  }
  return lines.join('\n')
}

export interface TextCommandPath {
  readonly group?: string
  readonly name: string
  /** What follows the command path: the arguments. */
  readonly rest: string
}

const LEADING_WORD = /^\s*(\S+)\s*/

const takeWord = (text: string): { word: string; rest: string } => {
  const match = LEADING_WORD.exec(text)
  return match
    ? { word: match[1] ?? '', rest: text.slice(match[0].length) }
    : { word: '', rest: '' }
}

/**
 * Splits what follows the root of a typed command (`session assign ab12`) into the command path
 * and its arguments, for platforms whose commands arrive as text. Unknown words stay as the name
 * so the registry can say what it did not find.
 */
export function splitCommandPath(text: string, commands: readonly CommandSpec[]): TextCommandPath {
  const first = takeWord(text)
  const name = first.word.toLowerCase()
  const isGroup = commands.some((spec) => spec.group?.name === name)
  if (!isGroup) return { name, rest: first.rest }
  const second = takeWord(first.rest)
  return { group: name, name: second.word.toLowerCase(), rest: second.rest }
}
