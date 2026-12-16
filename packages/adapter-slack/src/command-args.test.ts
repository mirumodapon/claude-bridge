import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { parseCommandText, tokenize } from './command-args.js'
import { describeCommandArgs } from './command-schema.js'

const parse = (schema: z.ZodObject, text: string) =>
  parseCommandText(text, describeCommandArgs('test', schema))

const CHAT = z.object({ content: z.string().min(1) })
const CWD = z.object({
  path: z.string().optional(),
  clear: z.boolean().optional(),
  project_settings: z.boolean().optional(),
})
const ACCESS = z.object({
  action: z.enum(['allow', 'disallow', 'pair']),
  user: z.string().optional(),
  code: z.string().optional(),
})
const MIXED = z.object({
  count: z.number().int(),
  ratio: z.number().optional(),
  mode: z.enum(['plan', 'default']).optional(),
  name: z.string().optional(),
  label: z.string().optional(),
})

describe('tokenize', () => {
  it('keeps quoted values and Slack entities whole', () => {
    expect(tokenize('a key:"b c" <@U1|Ann Lee> d:e')).toEqual([
      { raw: 'a', key: null, value: 'a' },
      { raw: 'key:"b c"', key: 'key', value: 'b c' },
      { raw: '<@U1|Ann Lee>', key: null, value: '<@U1|Ann Lee>' },
      { raw: 'd:e', key: 'd', value: 'e' },
    ])
  })

  it('handles escapes, smart quotes and unterminated quotes', () => {
    expect(tokenize('k:"say \\"hi\\"" j:“smart one” u:"open end')).toEqual([
      { raw: 'k:"say \\"hi\\""', key: 'k', value: 'say "hi"' },
      { raw: 'j:“smart one”', key: 'j', value: 'smart one' },
      { raw: 'u:"open end', key: 'u', value: 'open end' },
    ])
  })
})

describe('parseCommandText', () => {
  it('returns no args for empty text', () => {
    expect(parse(CHAT, '   ')).toEqual({ args: {}, leftover: '' })
  })

  it('puts the whole text into the only required string field', () => {
    expect(parse(CHAT, '  explain foo:bar and http://x.dev  ')).toEqual({
      args: { content: 'explain foo:bar and http://x.dev' },
      leftover: '',
    })
  })

  it('still honours an explicit key for the free-text field', () => {
    expect(parse(CHAT, 'content:"hello there"')).toEqual({
      args: { content: 'hello there' },
      leftover: '',
    })
  })

  it('unquotes free text that is one quoted string', () => {
    expect(parse(CHAT, '"hello there"').args).toEqual({ content: 'hello there' })
  })

  it('uses the only optional string as free text when nothing is required', () => {
    expect(parse(CWD, '/srv/app').args).toEqual({ path: '/srv/app' })
  })

  it('treats bare boolean field names as flags', () => {
    expect(parse(CWD, 'clear').args).toEqual({ clear: true })
    expect(parse(CWD, 'clear project_settings').args).toEqual({
      clear: true,
      project_settings: true,
    })
    // Mixed with other words, a flag name is just text: `/system clear the cache` stays prose.
    expect(parse(CWD, '/srv/app clear').args).toEqual({ path: '/srv/app clear' })
    expect(parse(CWD, 'path:/srv/app clear').args).toEqual({ path: '/srv/app', clear: true })
  })

  it('coerces booleans', () => {
    for (const [word, value] of [
      ['true', true],
      ['YES', true],
      ['1', true],
      ['false', false],
      ['no', false],
      ['0', false],
    ] as const) {
      expect(parse(CWD, `project_settings:${word}`).args).toEqual({ project_settings: value })
    }
    expect(parse(CWD, 'clear:maybe').args).toEqual({ clear: 'maybe' })
  })

  it('combines key tokens with bare free text', () => {
    expect(parse(CWD, 'project_settings:no /srv/my app').args).toEqual({
      project_settings: false,
      path: '/srv/my app',
    })
  })

  it('fills an optional enum from a leading word that is one of its values', () => {
    const SESSION = z.object({
      action: z.enum(['list', 'assign', 'delete']).optional(),
      id: z.string().optional(),
      all: z.boolean().optional(),
    })
    expect(parse(SESSION, 'assign id:aaaa1111').args).toEqual({ action: 'assign', id: 'aaaa1111' })
    expect(parse(SESSION, 'delete aaaa1111').args).toEqual({ action: 'delete', id: 'aaaa1111' })
    expect(parse(SESSION, 'list all').args).toEqual({ action: 'list', all: true })
    expect(parse(SESSION, 'aaaa1111').args).toEqual({ id: 'aaaa1111' })
  })

  it('fills a required enum from the leading word', () => {
    expect(parse(ACCESS, 'Allow user:<@U123|ann>')).toEqual({
      args: { action: 'allow', user: 'U123' },
      leftover: '',
    })
    expect(parse(ACCESS, 'pair code:AB12').args).toEqual({ action: 'pair', code: 'AB12' })
  })

  it('passes unknown keys and invalid values through for core to reject', () => {
    expect(parse(ACCESS, 'explode user:U1 color:red')).toEqual({
      args: { action: 'explode', user: 'U1', color: 'red' },
      leftover: '',
    })
  })

  it('reports bare words no field can take', () => {
    expect(parse(ACCESS, 'allow bob carol')).toEqual({
      args: { action: 'allow' },
      leftover: 'bob carol',
    })
    expect(parse(z.object({}), 'anything').leftover).toBe('anything')
  })

  it('parses numbers and enums by type', () => {
    expect(parse(MIXED, 'count:3 ratio:0.5 mode:PLAN name:"a b"')).toEqual({
      args: { count: 3, ratio: 0.5, mode: 'plan', name: 'a b' },
      leftover: '',
    })
    expect(parse(MIXED, '7 label:x').args).toEqual({ count: 7, label: 'x' })
    expect(parse(MIXED, 'count:many').args).toEqual({ count: 'many' })
  })

  it('decodes Slack escapes in values', () => {
    expect(
      parse(CHAT, 'is a &lt; b &amp;&amp; <@U1|ann> in <#C1|general>? <https://x.dev>').args,
    ).toEqual({ content: 'is a < b && @ann in #general? https://x.dev' })
  })
})
