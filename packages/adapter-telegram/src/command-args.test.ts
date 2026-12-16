import type { CommandSpec } from '@repo/core'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  describeArgs,
  formatUsage,
  parseCommandArgs,
  parseCommandText,
  toBotCommands,
} from './command-args.js'

const chat = describeArgs('chat', z.object({ content: z.string().min(1) }))
const model = describeArgs('model', z.object({ name: z.string().min(1) }))
const mode = describeArgs('mode', z.object({ mode: z.enum(['default', 'plan', 'acceptEdits']) }))
const stop = describeArgs('stop', z.object({ all: z.boolean().optional() }))
const cwd = describeArgs(
  'cwd',
  z.object({
    path: z.string().min(1).optional(),
    clear: z.boolean().optional(),
    project_settings: z.boolean().optional(),
  }),
)
const access = describeArgs(
  'access',
  z.object({
    action: z.enum(['list', 'allow', 'deny']),
    user: z.string().optional(),
    code: z.string().optional(),
  }),
)
const limits = describeArgs(
  'limits',
  z.object({
    turns: z.int().optional(),
    budget: z.number().optional(),
    label: z.string(),
    note: z.string(),
  }),
)

function spec(name: string, args: z.ZodObject, description = 'desc'): CommandSpec {
  return { name, description, args, level: 'user', handler: () => Promise.resolve() }
}

describe('parseCommandText', () => {
  it('splits the name, the addressed bot and the rest', () => {
    expect(parseCommandText('/chat hello world')).toEqual({
      name: 'chat',
      target: null,
      rest: 'hello world',
    })
    expect(parseCommandText('/Model@my_bot  claude-opus-5-5 ')).toEqual({
      name: 'model',
      target: 'my_bot',
      rest: 'claude-opus-5-5',
    })
    expect(parseCommandText('/status')).toEqual({ name: 'status', target: null, rest: '' })
  })

  it('keeps line breaks in the rest', () => {
    expect(parseCommandText('/chat line one\nline two')?.rest).toBe('line one\nline two')
  })

  it('returns null for text that is not a command', () => {
    expect(parseCommandText('hello /chat')).toBeNull()
    expect(parseCommandText('/')).toBeNull()
    expect(parseCommandText('/chat-now')).toBeNull()
  })
})

describe('describeArgs', () => {
  it('finds the field that bare words fill', () => {
    expect(chat.primary).toBe('content')
    expect(mode.primary).toBe('mode')
    expect(access.primary).toBe('action')
    expect(cwd.primary).toBe('path')
    expect(stop.primary).toBeNull()
    expect(limits.primary).toBeNull()
  })

  it('describes types, requiredness and enum choices', () => {
    expect(mode.fields).toEqual([
      {
        name: 'mode',
        type: 'string',
        isRequired: true,
        choices: ['default', 'plan', 'acceptEdits'],
      },
    ])
    expect(limits.fields.map((field) => field.type)).toEqual([
      'integer',
      'number',
      'string',
      'string',
    ])
  })

  it('rejects schemas with unsupported field types', () => {
    expect(() => describeArgs('bad', z.object({ list: z.array(z.string()) }))).toThrow(
      'unsupported type',
    )
  })
})

const session = describeArgs(
  'session',
  z.object({
    action: z.enum(['list', 'assign', 'delete']).optional(),
    id: z.string().optional(),
    all: z.boolean().optional(),
  }),
)

describe('parseCommandArgs', () => {
  it('reads a leading enum value as that field, even when optional', () => {
    expect(parseCommandArgs('assign id:aaaa1111', session)).toEqual({
      action: 'assign',
      id: 'aaaa1111',
    })
    expect(parseCommandArgs('Assign aaaa1111', session)).toEqual({
      action: 'assign',
      id: 'aaaa1111',
    })
    expect(parseCommandArgs('list all', session)).toEqual({ action: 'list', all: true })
    expect(parseCommandArgs('aaaa1111', session)).toEqual({})
  })

  it('gives the whole text to the only required string field', () => {
    expect(parseCommandArgs('hello world', chat)).toEqual({ content: 'hello world' })
    expect(parseCommandArgs('claude-opus-5-5', model)).toEqual({ name: 'claude-opus-5-5' })
    expect(parseCommandArgs('see http://x.dev and note: this', chat)).toEqual({
      content: 'see http://x.dev and note: this',
    })
  })

  it('keeps line breaks when the whole text fills a field', () => {
    expect(parseCommandArgs('one\n\ntwo', chat)).toEqual({ content: 'one\n\ntwo' })
  })

  it('returns no arguments for empty text', () => {
    expect(parseCommandArgs('', chat)).toEqual({})
    expect(parseCommandArgs('   ', stop)).toEqual({})
  })

  it('matches enum values case-insensitively', () => {
    expect(parseCommandArgs('PLAN', mode)).toEqual({ mode: 'plan' })
    expect(parseCommandArgs('acceptedits', mode)).toEqual({ mode: 'acceptEdits' })
    expect(parseCommandArgs('bogus', mode)).toEqual({ mode: 'bogus' })
  })

  it('reads key:value and key:"quoted value" tokens', () => {
    expect(parseCommandArgs('action:allow user:"小 明" code:12', access)).toEqual({
      action: 'allow',
      user: '小 明',
      code: '12',
    })
    expect(parseCommandArgs(String.raw`content:"say \"hi\" \\ bye"`, chat)).toEqual({
      content: String.raw`say "hi" \ bye`,
    })
  })

  it('lets bare words fill the primary field next to key tokens', () => {
    expect(parseCommandArgs('allow user:42', access)).toEqual({ action: 'allow', user: '42' })
  })

  it('coerces booleans and numbers by field type', () => {
    expect(parseCommandArgs('all:yes', stop)).toEqual({ all: true })
    expect(parseCommandArgs('all:0', stop)).toEqual({ all: false })
    expect(parseCommandArgs('all:maybe', stop)).toEqual({ all: 'maybe' })
    expect(parseCommandArgs('turns:5 budget:1.5 label:a note:b', limits)).toEqual({
      turns: 5,
      budget: 1.5,
      label: 'a',
      note: 'b',
    })
    expect(parseCommandArgs('turns:many label:a note:b', limits)).toMatchObject({ turns: 'many' })
  })

  it('treats bare words naming boolean fields as flags', () => {
    expect(parseCommandArgs('all', stop)).toEqual({ all: true })
    expect(parseCommandArgs('clear', cwd)).toEqual({ clear: true })
    expect(parseCommandArgs('/srv/app project_settings:true', cwd)).toEqual({
      path: '/srv/app',
      project_settings: true,
    })
  })

  it('passes unknown keys through when there is no primary field', () => {
    expect(parseCommandArgs('force:true', stop)).toEqual({ force: 'true' })
    expect(parseCommandArgs('a:1 b', null)).toEqual({ a: '1' })
  })

  it('takes an unterminated quote to the end of the text', () => {
    expect(parseCommandArgs('action:list user:"open ended', access)).toEqual({
      action: 'list',
      user: 'open ended',
    })
  })
})

describe('formatUsage', () => {
  it('lists the primary field, keys and flags', () => {
    expect(formatUsage('access', access)).toBe('/access <action> [user:…] [code:…]')
    expect(formatUsage('stop', stop)).toBe('/stop [all]')
    expect(formatUsage('cwd', cwd)).toBe('/cwd [<path>] [clear] [project_settings]')
  })
})

describe('toBotCommands', () => {
  it('adds a usage hint to descriptions and skips names Telegram rejects', () => {
    const list = toBotCommands([
      spec('model', z.object({ name: z.string() }), '切換模型'),
      spec('status', z.object({}), '  '),
      spec('Bad-Name', z.object({})),
    ])

    expect(list.commands).toEqual([
      { command: 'model', description: '切換模型（/model <name>）' },
      { command: 'status', description: 'status' },
    ])
    expect(list.skipped).toEqual(['Bad-Name'])
  })

  it('keeps descriptions within 256 characters', () => {
    const list = toBotCommands([spec('chat', z.object({ content: z.string() }), 'x'.repeat(300))])

    expect(list.commands[0]?.description).toHaveLength(256)
  })
})
