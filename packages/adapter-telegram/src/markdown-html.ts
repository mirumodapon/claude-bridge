/**
 * Converts the Markdown Claude writes into the small HTML subset Telegram accepts
 * (`parse_mode: 'HTML'`). It is deliberately conservative: everything it does not recognise is
 * escaped and shown as typed, and every tag it emits wraps a fully matched pair, so the output
 * is always well formed. Callers still fall back to plain text if Telegram rejects it.
 */

const OPENING_FENCE = /^ {0,3}(`{3,})\s*([\w+#.-]*)[^`]*$/
const HEADING = /^ {0,3}#{1,6}\s+(.+?)\s*#*\s*$/
const BULLET = /^(\s*)[-*+]\s+/
const LINK_SCHEMES = /^(?:https?:\/\/|tg:\/\/user\?id=\d+$)/

/** Inline syntax, tried in this order at each position; the earliest match wins. */
const INLINE =
  /(?<code>`[^`\n]+`)|(?<link>\[(?<linkText>[^\]\n]+)\]\((?<linkUrl>[^)\s]+)\))|(?<bold>\*\*(?<boldText>(?!\s)[^\n]*?\S)\*\*)|(?<strike>~~(?<strikeText>(?!\s)[^\n]*?\S)~~)|(?<italic>(?<![\w*])\*(?<italicText>(?![\s*])[^*\n]*?[^\s*])\*(?![\w*]))/u

export function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

export function markdownToTelegramHtml(markdown: string): string {
  const out: string[] = []
  let fence: {
    readonly marker: string
    readonly language: string
    readonly lines: string[]
  } | null = null

  for (const line of markdown.split('\n')) {
    if (fence) {
      if (isClosingFence(line, fence.marker)) {
        out.push(renderCodeBlock(fence.language, fence.lines))
        fence = null
      } else {
        fence.lines.push(line)
      }
      continue
    }
    const opening = OPENING_FENCE.exec(line)
    if (opening?.[1] !== undefined) {
      fence = { marker: opening[1], language: opening[2] ?? '', lines: [] }
      continue
    }
    out.push(renderLine(line))
  }
  // A block still streaming in has no closing fence yet; render what has arrived.
  if (fence) out.push(renderCodeBlock(fence.language, fence.lines))
  return out.join('\n')
}

function isClosingFence(line: string, marker: string): boolean {
  const match = /^ {0,3}(`{3,})\s*$/.exec(line)
  return match?.[1] !== undefined && match[1].length >= marker.length
}

function renderCodeBlock(language: string, lines: readonly string[]): string {
  const body = escapeHtml(lines.join('\n'))
  return language === ''
    ? `<pre>${body}</pre>`
    : `<pre><code class="language-${escapeHtml(language)}">${body}</code></pre>`
}

function renderLine(line: string): string {
  const heading = HEADING.exec(line)
  if (heading?.[1] !== undefined) return `<b>${renderInline(heading[1])}</b>`
  const bullet = BULLET.exec(line)
  if (bullet) return `${bullet[1] ?? ''}• ${renderInline(line.slice(bullet[0].length))}`
  return renderInline(line)
}

export function renderInline(text: string): string {
  let out = ''
  let rest = text
  for (let match = INLINE.exec(rest); match; match = INLINE.exec(rest)) {
    out += escapeHtml(rest.slice(0, match.index))
    out += renderMatch(match)
    rest = rest.slice(match.index + match[0].length)
  }
  return out + escapeHtml(rest)
}

function renderMatch(match: RegExpExecArray): string {
  const groups = match.groups ?? {}
  const { code, link, linkText, linkUrl, bold, boldText, strike, strikeText, italicText } = groups
  if (code !== undefined) return `<code>${escapeHtml(code.slice(1, -1))}</code>`
  if (link !== undefined && linkText !== undefined && linkUrl !== undefined) {
    if (!LINK_SCHEMES.test(linkUrl)) return escapeHtml(link)
    return `<a href="${escapeAttribute(linkUrl)}">${escapeHtml(linkText)}</a>`
  }
  if (bold !== undefined && boldText !== undefined) return `<b>${renderInline(boldText)}</b>`
  if (strike !== undefined && strikeText !== undefined) return `<s>${renderInline(strikeText)}</s>`
  if (italicText !== undefined) return `<i>${renderInline(italicText)}</i>`
  return escapeHtml(match[0])
}

function escapeAttribute(text: string): string {
  return escapeHtml(text).replaceAll('"', '&quot;')
}
