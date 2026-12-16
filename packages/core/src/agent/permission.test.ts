import { describe, expect, it } from 'vitest'

import { buildPermissionPrompt, permissionRuleFor } from './permission.js'

describe('permissionRuleFor', () => {
  it('scopes Bash rules to the first word of the command', () => {
    expect(permissionRuleFor('Bash', { command: '  npm test -- --watch' })).toBe('Bash(npm:*)')
  })

  it('uses the tool name for other tools', () => {
    expect(permissionRuleFor('Edit', { file_path: 'a.ts' })).toBe('Edit')
  })

  it('falls back to plain Bash when the command is missing', () => {
    expect(permissionRuleFor('Bash', {})).toBe('Bash')
  })
})

describe('buildPermissionPrompt', () => {
  it('summarises the tool and limits who may answer', () => {
    const prompt = buildPermissionPrompt('Bash', { command: 'rm -rf dist' }, ['discord:u1'])

    expect(prompt).toMatchObject({
      title: '🔐 Claude 想要使用 Bash',
      allowedUserIds: ['discord:u1'],
    })
    expect(prompt.body).toContain('rm -rf dist')
    expect(prompt.choices.map((c) => c.id)).toEqual(['allow', 'allow_session', 'deny'])
  })

  it('truncates very long details', () => {
    const prompt = buildPermissionPrompt('Write', { content: 'x'.repeat(10_000) }, [])

    expect(prompt.detail?.length).toBeLessThan(3600)
  })
})
