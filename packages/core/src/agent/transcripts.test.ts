import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { findTranscripts } from './transcripts.js'

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function claudeHome(files: Record<string, readonly unknown[]>): Promise<string> {
  const home = await mkdtemp(join(tmpdir(), 'claude-home-'))
  dirs.push(home)
  for (const [path, entries] of Object.entries(files)) {
    const full = join(home, 'projects', path)
    await mkdir(join(full, '..'), { recursive: true })
    await writeFile(full, entries.map((entry) => JSON.stringify(entry)).join('\n'))
  }
  return home
}

const ID = 'aaaa1111-2222-3333-4444-555566667777'

describe('findTranscripts', () => {
  it('finds a CLI session by prefix with its directory and first prompt', async () => {
    const home = await claudeHome({
      [`-home-bot-app/${ID}.jsonl`]: [
        { type: 'queue-operation' },
        { type: 'user', cwd: '/home/bot/app', message: { content: '幫我修登入的錯誤' } },
      ],
      '-home-bot-app/bbbb.jsonl': [{ type: 'user', cwd: '/home/bot/app' }],
    })

    expect(await findTranscripts(home, 'AAAA11')).toEqual([
      expect.objectContaining({ id: ID, cwd: '/home/bot/app', firstPrompt: '幫我修登入的錯誤' }),
    ])
  })

  it('unwraps the bot’s message wrapper and text blocks', async () => {
    const home = await claudeHome({
      [`-srv-sandbox/${ID}.jsonl`]: [
        {
          type: 'user',
          cwd: '/srv/sandbox',
          message: {
            content: [
              { type: 'text', text: '<message from="a" user_id="x" ts="t">\n你好\n</message>' },
            ],
          },
        },
      ],
    })

    expect((await findTranscripts(home, 'aaaa'))[0]?.firstPrompt).toBe('你好')
  })

  it('refuses prefixes that are not ids and copes with a missing directory', async () => {
    const home = await claudeHome({})
    expect(await findTranscripts(home, '../x')).toEqual([])
    expect(await findTranscripts(join(home, 'nope'), 'aaaa')).toEqual([])
  })
})
