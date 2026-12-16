import { describe, expect, it } from 'vitest'

import { summarizeTool } from './tool-summary.js'

describe('summarizeTool', () => {
  it.each([
    ['Bash', { command: 'npm test' }, '🔧 $ npm test'],
    ['Read', { file_path: 'src/index.ts' }, '📖 src/index.ts'],
    ['Edit', { file_path: 'src/a.ts' }, '✏️ src/a.ts'],
    ['Write', { file_path: 'src/b.ts' }, '✏️ src/b.ts'],
    ['Grep', { pattern: 'TODO' }, '🔍 "TODO"'],
    ['WebSearch', { query: 'vitest 5' }, '🌐 vitest 5'],
    ['WebFetch', { url: 'https://example.com' }, '🌐 https://example.com'],
    ['Task', { description: 'review code' }, '🤖 subagent：review code'],
    ['mcp__github__create_issue', {}, '🔌 github/create_issue'],
    ['TodoWrite', {}, '🔧 TodoWrite'],
  ])('summarizes %s', (name, input, expected) => {
    expect(summarizeTool(name, input)).toBe(expected)
  })

  it('truncates long commands to 80 characters on one line', () => {
    const summary = summarizeTool('Bash', { command: `echo ${'x'.repeat(200)}\nls` })

    expect(summary.startsWith('🔧 $ echo ')).toBe(true)
    expect(summary.length).toBe('🔧 $ '.length + 80)
    expect(summary.endsWith('…')).toBe(true)
  })

  it('falls back to the tool name when the input has an unexpected shape', () => {
    expect(summarizeTool('Bash', { cmd: 'ls' })).toBe('🔧 Bash')
  })
})
