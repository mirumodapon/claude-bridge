import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { argsUsage, commandUsage, splitCommandPath } from './help.js'
import type { CommandSpec } from './spec.js'

const handler = (): Promise<void> => Promise.resolve()
const SESSION = { name: 'session', description: '對話' }
const COMMANDS: readonly CommandSpec[] = [
  {
    name: 'new',
    description: '',
    level: 'user',
    args: z.object({ title: z.string().optional() }),
    handler,
  },
  { name: 'list', description: '', group: SESSION, level: 'user', args: z.object({}), handler },
  {
    name: 'assign',
    description: '',
    group: SESSION,
    level: 'user',
    args: z.object({ id: z.string() }),
    handler,
  },
]

describe('splitCommandPath', () => {
  it('splits a grouped command from its arguments', () => {
    expect(splitCommandPath('Session assign ab12 ', COMMANDS)).toEqual({
      group: 'session',
      name: 'assign',
      rest: 'ab12 ',
    })
  })

  it('splits a plain command and leaves unknown words for the registry', () => {
    expect(splitCommandPath('new 重構 登入', COMMANDS)).toEqual({ name: 'new', rest: '重構 登入' })
    expect(splitCommandPath('nope x', COMMANDS)).toEqual({ name: 'nope', rest: 'x' })
  })

  it('returns empty names for a bare root or group', () => {
    expect(splitCommandPath('  ', COMMANDS)).toEqual({ name: '', rest: '' })
    expect(splitCommandPath('session', COMMANDS)).toEqual({ group: 'session', name: '', rest: '' })
  })
})

describe('commandUsage', () => {
  it('marks required and optional arguments', () => {
    const [newCommand, , assign] = COMMANDS
    expect(newCommand && argsUsage(newCommand)).toBe('[title]')
    expect(assign && commandUsage('coffee', assign)).toBe('/coffee session assign <id>')
  })
})
