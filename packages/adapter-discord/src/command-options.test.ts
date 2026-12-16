import type { CommandSpec } from '@repo/core'
import {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  ApplicationIntegrationType,
  InteractionContextType,
} from 'discord.js'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { toCommandData, toCommandOptions } from './command-options.js'

describe('toCommandOptions', () => {
  it('maps zod primitives to Discord option types', () => {
    const args = z.object({
      text: z.string().describe('要說的話'),
      count: z.number().int().optional(),
      ratio: z.number().optional(),
      all: z.boolean().optional(),
    })

    const options = toCommandOptions('demo', args)

    expect(options).toEqual([
      {
        type: ApplicationCommandOptionType.String,
        name: 'text',
        description: '要說的話',
        required: true,
      },
      {
        type: ApplicationCommandOptionType.Integer,
        name: 'count',
        description: 'count',
        required: false,
      },
      {
        type: ApplicationCommandOptionType.Number,
        name: 'ratio',
        description: 'ratio',
        required: false,
      },
      {
        type: ApplicationCommandOptionType.Boolean,
        name: 'all',
        description: 'all',
        required: false,
      },
    ])
  })

  it('turns string enums into choices', () => {
    const options = toCommandOptions('mode', z.object({ mode: z.enum(['default', 'plan']) }))

    expect(options[0]?.choices).toEqual([
      { name: 'default', value: 'default' },
      { name: 'plan', value: 'plan' },
    ])
  })

  it('treats defaulted fields as optional and lists required options first', () => {
    const args = z.object({ title: z.string().default('x'), body: z.string() })

    const options = toCommandOptions('new', args)

    expect(options.map((option) => [option.name, option.required])).toEqual([
      ['body', true],
      ['title', false],
    ])
  })

  it('truncates descriptions to the Discord limit', () => {
    const options = toCommandOptions('long', z.object({ a: z.string().describe('x'.repeat(150)) }))

    expect(options[0]?.description).toHaveLength(100)
  })

  it('rejects types Discord options cannot express', () => {
    const args = z.object({ list: z.array(z.string()) })

    expect(() => toCommandOptions('bad', args)).toThrow(
      expect.objectContaining({ code: 'INVALID_STATE' }),
    )
  })

  it('returns no options for a command without args', () => {
    expect(toCommandOptions('status', z.object({}))).toEqual([])
  })
})

describe('toCommandData', () => {
  it('builds a chat input command from a spec', () => {
    const spec: CommandSpec = {
      name: 'stop',
      description: '中斷目前的回合',
      args: z.object({ all: z.boolean().optional() }),
      level: 'user',
      handler: () => Promise.resolve(),
    }

    const data = toCommandData(spec)

    expect(data).toEqual({
      type: ApplicationCommandType.ChatInput,
      name: 'stop',
      description: '中斷目前的回合',
      options: [
        {
          type: ApplicationCommandOptionType.Boolean,
          name: 'all',
          description: 'all',
          required: false,
        },
      ],
      integration_types: [ApplicationIntegrationType.GuildInstall],
      contexts: [InteractionContextType.Guild, InteractionContextType.BotDM],
    })
  })
})
