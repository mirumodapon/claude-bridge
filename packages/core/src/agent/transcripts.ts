import { createReadStream } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

import { z } from 'zod'

const ID_PREFIX = /^[0-9a-f-]+$/
const TRANSCRIPT_SUFFIX = '.jsonl'
/** Enough lines to get past the bookkeeping entries Claude Code writes before the first message. */
const MAX_SCANNED_LINES = 200
const MAX_RESULTS = 10

export interface TranscriptInfo {
  /** The Claude Code session id, the transcript's file name. */
  readonly id: string
  /** Directory the session ran in; resuming needs the same one. */
  readonly cwd: string
  /** The first thing the user said, if any. */
  readonly firstPrompt: string | null
  readonly createdAt: number
  readonly lastActivityAt: number
}

const EntrySchema = z.object({
  type: z.string().optional(),
  cwd: z.string().optional(),
  isSidechain: z.boolean().optional(),
  message: z
    .object({
      content: z.union([
        z.string(),
        z.array(z.object({ type: z.string(), text: z.string().optional() })),
      ]),
    })
    .optional(),
})

const firstText = (
  content: string | readonly { type: string; text?: string | undefined }[],
): string | null => {
  if (typeof content === 'string') return content
  return content.find((part) => part.type === 'text' && part.text)?.text ?? null
}

/** Strips the `<message …>` wrapper the bot puts around chat messages. */
const unwrap = (text: string): string =>
  text.replace(/^<message [^>]*>\n?/, '').replace(/\n?<\/message>[\s\S]*$/, '')

/**
 * Transcripts of every directory under `~/.claude/projects` whose session id starts with
 * `prefix`: sessions started in the Claude Code CLI as well as the bot's own.
 */
export async function findTranscripts(
  claudeDir: string,
  prefix: string,
): Promise<readonly TranscriptInfo[]> {
  const wanted = prefix.trim().toLowerCase()
  if (!ID_PREFIX.test(wanted)) return []
  const projectsDir = join(claudeDir, 'projects')
  const projects = await readdir(projectsDir, { withFileTypes: true }).catch(() => [])
  const found: TranscriptInfo[] = []
  for (const project of projects) {
    if (!project.isDirectory()) continue
    const dir = join(projectsDir, project.name)
    const files = await readdir(dir).catch(() => [])
    for (const file of files) {
      if (!file.startsWith(wanted) || !file.endsWith(TRANSCRIPT_SUFFIX)) continue
      const info = await readTranscript(join(dir, file), file.slice(0, -TRANSCRIPT_SUFFIX.length))
      if (info) found.push(info)
      if (found.length >= MAX_RESULTS) return found
    }
  }
  return found
}

async function readTranscript(path: string, id: string): Promise<TranscriptInfo | null> {
  const stats = await stat(path)
  let cwd: string | null = null
  let firstPrompt: string | null = null
  const lines = createInterface({ input: createReadStream(path, { encoding: 'utf8' }) })
  let scanned = 0
  try {
    for await (const line of lines) {
      scanned += 1
      if (scanned > MAX_SCANNED_LINES || (cwd !== null && firstPrompt !== null)) break
      const entry = parseEntry(line)
      if (!entry || entry.isSidechain === true) continue
      cwd ??= entry.cwd ?? null
      if (firstPrompt === null && entry.type === 'user' && entry.message) {
        const text = firstText(entry.message.content)
        firstPrompt = text === null ? null : unwrap(text).trim() || null
      }
    }
  } finally {
    lines.close()
  }
  if (cwd === null) return null
  return {
    id,
    cwd,
    firstPrompt,
    createdAt: stats.birthtimeMs || stats.mtimeMs,
    lastActivityAt: stats.mtimeMs,
  }
}

function parseEntry(line: string): z.infer<typeof EntrySchema> | null {
  try {
    const parsed = EntrySchema.safeParse(JSON.parse(line))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}
