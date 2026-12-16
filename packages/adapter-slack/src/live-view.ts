import { chunkMarkdown } from './chunk.js'
import { escapeSlackText, toSlackMrkdwn } from './mrkdwn.js'
import { MESSAGES } from './messages.js'

export type ToolState = 'running' | 'ok' | 'failed'

export interface ToolLine {
  readonly id: string
  readonly summary: string
  readonly state: ToolState
}

export interface LiveView {
  readonly status: string
  readonly tools: readonly ToolLine[]
  readonly text: string
}

export interface LayoutLimits {
  readonly maxLength: number
  readonly headerMaxLength: number
}

export const MAX_VISIBLE_TOOLS = 5
const MAX_STATUS_LENGTH = 200
const MAX_TOOL_SUMMARY_LENGTH = 70
const HEADER_TEXT_SEPARATOR = '\n\n'
const SECONDS_PER_MINUTE = 60
const MS_PER_SECOND = 1000

const TOOL_ICONS: Readonly<Record<ToolState, string>> = {
  running: '⏳',
  ok: '✅',
  failed: '❌',
}

/**
 * Splits the live view into Slack messages of `mrkdwn`. Limits count the raw text; escaping may
 * grow it a little, which Slack's 40k text limit absorbs. Everything that did not come from this
 * adapter (tool summaries, error messages, the model's text) is escaped, so nothing can ping.
 */
export function layoutMessages(view: LiveView, limits: LayoutLimits): readonly string[] {
  const header = escapeSlackText(truncate(renderHeader(view), limits.headerMaxLength))
  const chunks = chunkMarkdown(view.text, {
    maxLength: limits.maxLength,
    firstMaxLength: limits.maxLength - limits.headerMaxLength - HEADER_TEXT_SEPARATOR.length,
  }).map(toSlackMrkdwn)
  const [first, ...rest] = chunks
  if (first === undefined) return [header]
  return [header === '' ? first : `${header}${HEADER_TEXT_SEPARATOR}${first}`, ...rest]
}

export function renderHeader(view: LiveView): string {
  const toolLines = view.tools
    .slice(-MAX_VISIBLE_TOOLS)
    .map((tool) => `${TOOL_ICONS[tool.state]} ${truncate(tool.summary, MAX_TOOL_SUMMARY_LENGTH)}`)
  return [truncate(view.status, MAX_STATUS_LENGTH), ...toolLines]
    .filter((line) => line !== '')
    .join('\n')
}

export function formatDuration(durationMs: number): string {
  const totalSeconds = Math.round(durationMs / MS_PER_SECOND)
  if (totalSeconds < SECONDS_PER_MINUTE) return MESSAGES.durationSeconds(totalSeconds)
  return MESSAGES.durationMinutes(
    Math.floor(totalSeconds / SECONDS_PER_MINUTE),
    totalSeconds % SECONDS_PER_MINUTE,
  )
}

export function formatCost(costUsd: number | undefined): string | null {
  return costUsd === undefined ? null : `$${costUsd.toFixed(2)}`
}

export function truncate(text: string, maxLength: number): string {
  return text.length <= maxLength ? text : `${text.slice(0, maxLength - 1)}…`
}
