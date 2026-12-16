import { describe, expect, it } from 'vitest'

import { memoryAccess, memoryDirFor, projectDirFor } from './claude-home.js'

const MEMORY = '/home/bot/.claude/projects/-home-bot-app/memory'

describe('claude home paths', () => {
  it('names project folders the way Claude Code does', () => {
    expect(projectDirFor('/home/bot/.claude', '/home/miru/.local/share/sandbox')).toBe(
      '/home/bot/.claude/projects/-home-miru--local-share-sandbox',
    )
    expect(memoryDirFor('/home/bot/.claude', '/home/bot/app')).toBe(MEMORY)
  })
})

describe('memoryAccess', () => {
  it('tells memory files from other paths and other tools', () => {
    expect(memoryAccess('Write', { file_path: `${MEMORY}/MEMORY.md` }, MEMORY)).toBe('memory')
    expect(memoryAccess('Glob', { path: MEMORY, pattern: '*.md' }, MEMORY)).toBe('memory')
    expect(memoryAccess('Read', { file_path: `${MEMORY}/../../x.jsonl` }, MEMORY)).toBe('elsewhere')
    expect(memoryAccess('Read', { file_path: '/etc/passwd' }, MEMORY)).toBe('elsewhere')
    expect(memoryAccess('Grep', { pattern: 'x' }, MEMORY)).toBe('elsewhere')
    expect(memoryAccess('Bash', { command: 'ls' }, MEMORY)).toBe('not_a_file_tool')
  })
})
