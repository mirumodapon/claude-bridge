import type { CommandSpec } from '@repo/core'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { slackManifestCommands, usageHint } from './manifest.js'

function spec(name: string, args: z.ZodObject, description = `${name} command`): CommandSpec {
  return { name, description, args, level: 'user', handler: () => Promise.resolve() }
}

describe('slackManifestCommands', () => {
  it('declares only the root, hinting help and the first words, with escaping on', () => {
    expect(
      slackManifestCommands({
        root: { name: 'coffee', description: '和 Claude 對話' },
        commands: [
          spec('chat', z.object({ content: z.string() })),
          { ...spec('list', z.object({})), group: { name: 'session', description: '對話' } },
          { ...spec('assign', z.object({})), group: { name: 'session', description: '對話' } },
          spec('help', z.object({})),
        ],
      }),
    ).toEqual([
      {
        command: '/coffee',
        description: '和 Claude 對話',
        usage_hint: 'help | chat | session',
        should_escape: true,
      },
    ])
  })

  it('truncates long descriptions and hints', () => {
    const [entry] = slackManifestCommands({
      root: { name: 'coffee', description: 'x'.repeat(150) },
      commands: Array.from({ length: 30 }, (_, i) => spec(`command_${i}`, z.object({}))),
    })
    expect(entry?.description).toHaveLength(100)
    expect(entry?.usage_hint).toHaveLength(100)
    expect(entry?.description.endsWith('…')).toBe(true)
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
