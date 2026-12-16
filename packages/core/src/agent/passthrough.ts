export interface PassthroughConfig {
  readonly enabled: boolean
  readonly prefix: string
  readonly allow: readonly string[]
}

export type PassthroughResult =
  | { readonly kind: 'none' }
  | { readonly kind: 'command'; readonly name: string; readonly text: string }
  | { readonly kind: 'blocked'; readonly name: string }

const COMMAND_NAME = /^[\w:.-]+$/

/** `!compact focus on tests` → `/compact focus on tests` (spec F-5.1, tech §8). */
export function parsePassthrough(text: string, config: PassthroughConfig): PassthroughResult {
  if (!config.enabled || config.prefix === '') return { kind: 'none' }
  const trimmed = text.trimStart()
  if (!trimmed.startsWith(config.prefix)) return { kind: 'none' }
  const rest = trimmed.slice(config.prefix.length)
  const name = rest.split(/\s/, 1)[0] ?? ''
  if (!COMMAND_NAME.test(name)) return { kind: 'none' }
  if (config.allow.length > 0 && !config.allow.includes(name)) return { kind: 'blocked', name }
  return { kind: 'command', name, text: `/${rest.trimEnd()}` }
}
