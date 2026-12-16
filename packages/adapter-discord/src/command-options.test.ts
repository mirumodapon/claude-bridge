import type { CommandSet } from '@repo/core'
import {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  ApplicationIntegrationType,
  InteractionContextType,
} from 'discord.js'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { toCommandData, toCommandOptions, toReceivedPath } from './command-options.js'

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

const handler = (): Promise<void> => Promise.resolve()

describe('toCommandData', () => {
  const set: CommandSet = {
    root: { name: 'coffee', description: '和 Claude 對話' },
    commands: [
      {
        name: 'stop',
        description: '中斷',
        args: z.object({ all: z.boolean().optional() }),
        level: 'user',
        handler,
      },
      {
        name: 'list',
        description: '列出',
        group: { name: 'session', description: '對話' },
        args: z.object({}),
        level: 'user',
        handler,
      },
      {
        name: 'delete',
        description: '刪除',
        group: { name: 'session', description: '對話' },
        args: z.object({ id: z.string().describe('ID') }),
        level: 'user',
        handler,
      },
    ],
  }

  it('builds one root command with subcommands and subcommand groups', () => {
    expect(toCommandData(set)).toEqual({
      type: ApplicationCommandType.ChatInput,
      name: 'coffee',
      description: '和 Claude 對話',
      options: [
        {
          type: ApplicationCommandOptionType.Subcommand,
          name: 'stop',
          description: '中斷',
          options: [
            {
              type: ApplicationCommandOptionType.Boolean,
              name: 'all',
              description: 'all',
              required: false,
            },
          ],
        },
        {
          type: ApplicationCommandOptionType.SubcommandGroup,
          name: 'session',
          description: '對話',
          options: [
            {
              type: ApplicationCommandOptionType.Subcommand,
              name: 'list',
              description: '列出',
              options: [],
            },
            {
              type: ApplicationCommandOptionType.Subcommand,
              name: 'delete',
              description: '刪除',
              options: [
                {
                  type: ApplicationCommandOptionType.String,
                  name: 'id',
                  description: 'ID',
                  required: true,
                },
              ],
            },
          ],
        },
      ],
      integration_types: [ApplicationIntegrationType.GuildInstall],
      contexts: [InteractionContextType.Guild, InteractionContextType.BotDM],
    })
  })
})

describe('toReceivedPath', () => {
  it('reads a grouped subcommand and its arguments', () => {
    expect(
      toReceivedPath([
        {
          name: 'session',
          type: ApplicationCommandOptionType.SubcommandGroup,
          options: [
            {
              name: 'assign',
              type: ApplicationCommandOptionType.Subcommand,
              options: [{ name: 'id', type: ApplicationCommandOptionType.String, value: 'ab12' }],
            },
          ],
        },
      ]),
    ).toEqual({ group: 'session', name: 'assign', rawArgs: { id: 'ab12' } })
  })

  it('reads a plain subcommand', () => {
    expect(
      toReceivedPath([
        {
          name: 'stop',
          type: ApplicationCommandOptionType.Subcommand,
          options: [{ name: 'all', type: ApplicationCommandOptionType.Boolean, value: true }],
        },
      ]),
    ).toEqual({ name: 'stop', rawArgs: { all: true } })
  })
})
