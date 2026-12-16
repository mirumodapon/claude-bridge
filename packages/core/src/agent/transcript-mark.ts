import { closeSync, fstatSync, openSync, readSync } from 'node:fs'

import { z } from 'zod'

const TAIL_BYTES = 256 * 1024

const EntrySchema = z.object({ type: z.enum(['user', 'assistant']), uuid: z.string() })

/**
 * Written by the claude CLI itself. The bot's own entries say `sdk-ts` or `sdk-cli`, and the one
 * markForResume rewrites has spaces after `"cli"`, so neither matches.
 */
const CLI_ENTRY = /"entrypoint":"cli"[,}]/

/**
 * The id of the last conversation entry the claude CLI wrote to a transcript, or null when the
 * file is missing or its tail holds none. Two reads that differ mean someone continued the
 * conversation with `claude --resume` in between; the bot's own writes never change it.
 */
export function lastCliEntryId(transcriptPath: string): string | null {
  let fd: number
  try {
    fd = openSync(transcriptPath, 'r')
  } catch {
    return null
  }
  try {
    const { size } = fstatSync(fd)
    const length = Math.min(size, TAIL_BYTES)
    const buffer = Buffer.alloc(length)
    readSync(fd, buffer, 0, length, size - length)
    const lines = buffer.toString('utf8').split('\n')
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      const id = entryId(lines[i] ?? '')
      if (id !== null) return id
    }
    return null
  } finally {
    closeSync(fd)
  }
}

function entryId(line: string): string | null {
  if (!line.startsWith('{') || !CLI_ENTRY.test(line)) return null
  try {
    const parsed = EntrySchema.safeParse(JSON.parse(line))
    return parsed.success ? parsed.data.uuid : null
  } catch {
    return null
  }
}
