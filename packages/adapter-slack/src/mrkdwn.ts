const MASS_MENTION = /@(channel|here|everyone)\b/giu
const ZERO_WIDTH_SPACE = '​'
const FENCE_LINE = /^ {0,3}```/u
const INLINE_TOKEN =
  /(`[^`\n]+`)|\[([^\]\n]+)\]\((https?:\/\/[^\s()<>|]+)\)|\*\*(?=\S)(.+?)(?<=\S)\*\*|~~(?=\S)(.+?)(?<=\S)~~|(https?:\/\/[^\s<>|`]*[^\s<>|`.,;:!?)\]'"])/gu
const SPECIAL = /<([^<>]+)>/gu
const HEADING = /^ {0,3}#{1,6}\s+(.+?)\s*#*\s*$/u

/**
 * Escapes Slack's control characters (`&`, `<`, `>`) so model or user text can never form a
 * mention, channel link or `<!here>`-style broadcast, and breaks plain `@channel` words so they
 * cannot notify a whole channel either.
 */
export function escapeSlackText(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll(MASS_MENTION, `@${ZERO_WIDTH_SPACE}$1`)
}

/**
 * Turns Claude's Markdown into safe Slack `mrkdwn`. Everything is escaped; outside code the
 * trivial constructs Slack spells differently are converted: `**bold**`, `~~strike~~`,
 * `[label](https://url)` and `# headings`, and bare URLs become explicit links because blocks are
 * sent `verbatim` (no Slack auto-parsing). Anything else passes through as text.
 */
export function toSlackMrkdwn(markdown: string): string {
  let isInFence = false
  return markdown
    .split('\n')
    .map((line) => {
      if (FENCE_LINE.test(line)) {
        isInFence = !isInFence
        return escapeSlackText(line)
      }
      return isInFence ? escapeSlackText(line) : convertLine(line)
    })
    .join('\n')
}

function convertLine(line: string): string {
  const heading = HEADING.exec(line)
  if (heading?.[1] !== undefined) return `*${convertInline(heading[1])}*`
  return convertInline(line)
}

function convertInline(text: string): string {
  let result = ''
  let last = 0
  for (const match of text.matchAll(INLINE_TOKEN)) {
    result += escapeSlackText(text.slice(last, match.index))
    result += convertToken(match)
    last = match.index + match[0].length
  }
  return result + escapeSlackText(text.slice(last))
}

function convertToken(match: RegExpExecArray): string {
  const [whole, code, label, url, bold, strike, bare] = match
  if (code !== undefined) return escapeSlackText(code)
  if (label !== undefined && url !== undefined) {
    return `<${url.replaceAll('&', '&amp;')}|${escapeSlackText(label)}>`
  }
  if (bold !== undefined) return `*${convertInline(bold)}*`
  if (strike !== undefined) return `~${convertInline(strike)}~`
  if (bare !== undefined) return `<${bare.replaceAll('&', '&amp;')}>`
  return escapeSlackText(whole)
}

/** Makes Slack's escaped text readable: `<@U1|ann>` → `@ann`, `<url|label>` → url, entities. */
export function decodeSlackText(text: string): string {
  return text
    .replaceAll(SPECIAL, (_whole, inner: string) => decodeSpecial(inner))
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
}

function decodeSpecial(inner: string): string {
  const [target = '', label] = inner.split('|', 2)
  if (target.startsWith('@')) return label === undefined ? target : `@${label}`
  if (target.startsWith('#')) return label === undefined ? target : `#${label}`
  if (target.startsWith('!')) {
    if (label !== undefined) return label
    return `@${target.slice(1).split('^')[0] ?? ''}`
  }
  return target
}
