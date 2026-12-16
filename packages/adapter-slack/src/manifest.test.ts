import type { CommandSpec } from '@repo/core'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { slackManifestCommands, usageHint } from './manifest.js'

function spec(name: string, args: z.ZodObject, description = `${name} command`): CommandSpec {
  return { name, description, args, level: 'user', handler: () => Promise.resolve() }
}

describe('slackManifestCommands', () => {
  it('lists every command with escaping on', () => {
    expect(
      slackManifestCommands([
        spec('chat', z.object({ content: z.string() })),
        spec('status', z.object({})),
      ]),
    ).toEqual([
      {
        command: '/chat',
        description: 'chat command',
        usage_hint: '<content>',
        should_escape: true,
      },
      { command: '/status', description: 'status command', should_escape: true },
    ])
  })

  it('truncates long descriptions and falls back to the name', () => {
    const [long, empty] = slackManifestCommands([
      spec('a', z.object({}), 'x'.repeat(150)),
      spec('b', z.object({}), '  '),
    ])
    expect(long?.description).toHaveLength(100)
    expect(long?.description.endsWith('…')).toBe(true)
    expect(empty?.description).toBe('b')
  })
})

describe('usageHint', () => {
  it('shows the leading enum, keyed options, flags and free text', () => {
    expect(
      usageHint(
        spec(
          'access',
          z.object({
            action: z.enum(['allow', 'pair']),
            user: z.string().optional(),
            count: z.number().optional(),
          }),
        ),
      ),
    ).toBe('<allow|pair> [user:<user>] [count:<number>]')
    expect(
      usageHint(
        spec('cwd', z.object({ path: z.string().optional(), clear: z.boolean().optional() })),
      ),
    ).toBe('[clear] [<path>]')
    expect(
      usageHint(
        spec(
          'access',
          z.object({
            action: z.enum(Array.from({ length: 12 }, (_, i) => `action_${i}`)),
            code: z.string().optional(),
          }),
        ),
      ),
    ).toBe('<action> [code:<code>]')
  })
})
