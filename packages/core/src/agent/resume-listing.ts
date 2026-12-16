import { open } from 'node:fs/promises'

const FIELD = Buffer.from('"entrypoint":"')
const CLI = 'cli'
const CHUNK_BYTES = 64 * 1024
const MAX_SCAN_BYTES = 1024 * 1024

/**
 * Makes `claude --resume` list a session the bot started. The CLI's picker decides by the first
 * `entrypoint` in the transcript, which the SDK records as `sdk-ts` or `sdk-cli`. That value is
 * rewritten to `cli` in place, padded with spaces after the closing quote (still valid JSON) so the
 * file keeps its length and lines Claude Code appends meanwhile are never lost.
 *
 * Returns whether the file changed; a missing file or one already marked is left alone.
 */
export async function markForResume(transcriptPath: string): Promise<boolean> {
  let file
  try {
    file = await open(transcriptPath, 'r+')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false
    throw error
  }
  try {
    const found = await findFirstValue(file)
    if (found === null || found.value === CLI) return false
    const replacement = `${CLI}"`.padEnd(found.value.length + 1, ' ')
    await file.write(Buffer.from(replacement), 0, replacement.length, found.offset)
    return true
  } finally {
    await file.close()
  }
}

interface FoundValue {
  /** Byte offset of the value's first character. */
  readonly offset: number
  readonly value: string
}

async function findFirstValue(file: Awaited<ReturnType<typeof open>>): Promise<FoundValue | null> {
  let seen = Buffer.alloc(0)
  let start = 0
  while (start < MAX_SCAN_BYTES) {
    const chunk = Buffer.alloc(CHUNK_BYTES)
    const { bytesRead } = await file.read(chunk, 0, CHUNK_BYTES, start + seen.length)
    if (bytesRead === 0) return null
    seen = Buffer.concat([seen, chunk.subarray(0, bytesRead)])
    const at = seen.indexOf(FIELD)
    if (at !== -1) {
      const valueStart = at + FIELD.length
      const end = seen.indexOf('"', valueStart)
      if (end !== -1) {
        return { offset: start + valueStart, value: seen.toString('utf8', valueStart, end) }
      }
    }
    // Keep a tail long enough to hold a field split across chunks.
    const keep = Math.min(seen.length, FIELD.length + 32)
    start += seen.length - keep
    seen = seen.subarray(seen.length - keep)
  }
  return null
}
