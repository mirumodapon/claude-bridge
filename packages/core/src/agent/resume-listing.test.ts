import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { markForResume } from './resume-listing.js'

const line = (entrypoint: string, text: string): string =>
  `${JSON.stringify({ type: 'user', entrypoint, message: { content: text } })}\n`

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function transcript(content: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'resume-listing-'))
  dirs.push(dir)
  const path = join(dir, 'a.jsonl')
  await writeFile(path, content)
  return path
}

describe('markForResume', () => {
  it('rewrites the first entrypoint to cli without changing the file length', async () => {
    const before = `{"type":"session-owner"}\n${line('sdk-cli', 'hi')}${line('sdk-cli', 'again')}`
    const path = await transcript(before)

    expect(await markForResume(path)).toBe(true)

    const after = await readFile(path, 'utf8')
    expect(after).toHaveLength(before.length)
    const [, first, second] = after
      .trimEnd()
      .split('\n')
      .map((l) => JSON.parse(l))
    expect(first).toMatchObject({ entrypoint: 'cli', message: { content: 'hi' } })
    expect(second).toMatchObject({ entrypoint: 'sdk-cli' })
  })

  it('handles sdk-ts and leaves marked or missing files alone', async () => {
    const path = await transcript(line('sdk-ts', 'hi'))
    expect(await markForResume(path)).toBe(true)
    expect(JSON.parse(await readFile(path, 'utf8'))).toMatchObject({ entrypoint: 'cli' })

    expect(await markForResume(path)).toBe(false)
    expect(await markForResume(join(tmpdir(), 'no-such-transcript.jsonl'))).toBe(false)
  })

  it('finds the field past the first chunk', async () => {
    const filler = `${JSON.stringify({ type: 'x', pad: 'p'.repeat(70_000) })}\n`
    const path = await transcript(filler + line('sdk-cli', 'late'))

    expect(await markForResume(path)).toBe(true)
    const last = (await readFile(path, 'utf8')).trimEnd().split('\n').at(-1) ?? ''
    expect(JSON.parse(last)).toMatchObject({ entrypoint: 'cli' })
  })
})
