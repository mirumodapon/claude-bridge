import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { lastCliEntryId } from './transcript-mark.js'

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function transcript(lines: readonly object[], tail = ''): string {
  const dir = mkdtempSync(join(tmpdir(), 'transcript-mark-'))
  dirs.push(dir)
  const path = join(dir, 'a.jsonl')
  writeFileSync(path, lines.map((l) => `${JSON.stringify(l)}\n`).join('') + tail)
  return path
}

describe('lastCliEntryId', () => {
  it('returns the last entry the CLI wrote, skipping the bot and bookkeeping lines', () => {
    const path = transcript(
      [
        { type: 'user', uuid: 'u1', entrypoint: 'cli' },
        { type: 'assistant', uuid: 'a1', entrypoint: 'cli' },
        { type: 'user', uuid: 'u2', entrypoint: 'sdk-cli' },
        { type: 'assistant', uuid: 'a2', entrypoint: 'sdk-ts' },
        { type: 'cost-state', sessionId: 's' },
      ],
      '{"type":"user","uuid":"half',
    )

    expect(lastCliEntryId(path)).toBe('a1')
  })

  it('ignores the entry markForResume rewrote', () => {
    const marked = '{"type":"user","uuid":"u1","entrypoint":"cli"    ,"x":1}\n'
    const path = transcript([{ type: 'assistant', uuid: 'a1', entrypoint: 'sdk-cli' }])
    writeFileSync(path, marked, { flag: 'a' })

    expect(lastCliEntryId(path)).toBeNull()
  })

  it('returns null for a missing file or one without entries', () => {
    expect(lastCliEntryId(join(tmpdir(), 'no-such-transcript.jsonl'))).toBeNull()
    expect(lastCliEntryId(transcript([{ type: 'session-owner' }]))).toBeNull()
  })
})
