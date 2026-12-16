export interface ChunkOptions {
  readonly maxLength: number
  readonly firstMaxLength?: number
}

interface OpenFence {
  readonly marker: string
  readonly info: string
}

interface Cut {
  readonly end: number
  readonly resume: number
}

const OPENING_FENCE = /^ {0,3}(`{3,})([^`]*)$/
const CLOSING_FENCE = /^ {0,3}(`{3,})\s*$/

export function chunkMarkdown(text: string, options: ChunkOptions): readonly string[] {
  const chunks: string[] = []
  let remaining = text
  let reopenPrefix = ''

  while (remaining.trim() !== '') {
    const limit =
      chunks.length === 0 ? (options.firstMaxLength ?? options.maxLength) : options.maxLength
    const candidate = reopenPrefix + remaining
    if (candidate.length <= limit) {
      chunks.push(candidate.trimEnd())
      break
    }

    const { piece, rest, fence } = splitOnce(candidate, limit, reopenPrefix.length)
    const trimmed = fence ? closeFence(piece, fence) : piece.trimEnd()
    if (trimmed.trim() !== '') chunks.push(trimmed)
    reopenPrefix = fence ? `${fence.marker}${fence.info}\n` : ''
    remaining = fence ? rest.replace(/^\n/, '') : rest.replace(/^\n+/, '')
  }

  return chunks
}

function splitOnce(
  candidate: string,
  limit: number,
  minEnd: number,
): { readonly piece: string; readonly rest: string; readonly fence: OpenFence | null } {
  let window = limit - '\n```'.length
  for (;;) {
    const cut = findCut(candidate, window, minEnd)
    const piece = candidate.slice(0, cut.end)
    const fence = openFenceAtEnd(piece)
    const closingLength = fence ? fence.marker.length + 1 : 0
    if (piece.length + closingLength <= limit || window <= minEnd + 1) {
      return { piece, rest: candidate.slice(fence ? cut.end : cut.resume), fence }
    }
    window = limit - closingLength
  }
}

function findCut(text: string, window: number, minEnd: number): Cut {
  const head = text.slice(0, window)
  const paragraph = head.lastIndexOf('\n\n')
  if (paragraph > minEnd) return { end: paragraph, resume: paragraph + 2 }
  const newline = head.lastIndexOf('\n')
  if (newline > minEnd) return { end: newline, resume: newline + 1 }
  const space = head.lastIndexOf(' ')
  if (space > minEnd) return { end: space, resume: space + 1 }
  const hard = Math.max(window, minEnd + 1)
  return { end: hard, resume: hard }
}

function openFenceAtEnd(text: string): OpenFence | null {
  let open: OpenFence | null = null
  for (const line of text.split('\n')) {
    if (open) {
      const closing = CLOSING_FENCE.exec(line)
      if (closing?.[1] !== undefined && closing[1].length >= open.marker.length) open = null
      continue
    }
    const opening = OPENING_FENCE.exec(line)
    if (opening?.[1] !== undefined) open = { marker: opening[1], info: (opening[2] ?? '').trim() }
  }
  return open
}

function closeFence(piece: string, fence: OpenFence): string {
  return piece.endsWith('\n') ? `${piece}${fence.marker}` : `${piece}\n${fence.marker}`
}
