import type {
  SDKAssistantMessage,
  SDKMessage,
  SDKPartialAssistantMessage,
  SDKResultMessage,
} from '@anthropic-ai/claude-agent-sdk'

import type { RenderEvent } from '../render.js'
import { summarizeTool } from './tool-summary.js'

export type ResultKind = 'success' | 'max_turns' | 'budget' | 'execution_error' | 'api_error'

export interface TurnResult {
  readonly kind: ResultKind
  readonly cumulativeCostUsd: number
  readonly errors: readonly string[]
  readonly apiErrorStatus: number | null
}

export interface Translation {
  readonly events: readonly RenderEvent[]
  readonly init?: { readonly sessionId: string; readonly model: string }
  readonly result?: TurnResult
}

const EMPTY: Translation = { events: [] }

export class SdkTranslator {
  readonly #textBlocks = new Set<number>()
  readonly #startedTools = new Set<string>()

  translate(message: SDKMessage): Translation {
    switch (message.type) {
      case 'system':
        return message.subtype === 'init'
          ? { events: [], init: { sessionId: message.session_id, model: message.model } }
          : EMPTY
      case 'stream_event':
        return { events: this.#fromStreamEvent(message) }
      case 'assistant':
        return { events: this.#fromAssistant(message) }
      case 'user':
        return { events: fromToolResults(message.message.content) }
      case 'result':
        return { events: [], result: toTurnResult(message) }
      default:
        return EMPTY
    }
  }

  #fromStreamEvent(message: SDKPartialAssistantMessage): RenderEvent[] {
    if (message.parent_tool_use_id !== null) return []
    const { event } = message
    switch (event.type) {
      case 'message_start':
        this.#textBlocks.clear()
        return []
      case 'content_block_start':
        if (event.content_block.type === 'text') this.#textBlocks.add(event.index)
        return []
      case 'content_block_delta':
        return event.delta.type === 'text_delta' && event.delta.text.length > 0
          ? [{ type: 'text_delta', text: event.delta.text }]
          : []
      case 'content_block_stop':
        return this.#textBlocks.delete(event.index) ? [{ type: 'text_block_end' }] : []
      default:
        return []
    }
  }

  #fromAssistant(message: SDKAssistantMessage): RenderEvent[] {
    if (message.parent_tool_use_id !== null) return []
    const events: RenderEvent[] = []
    for (const block of message.message.content) {
      if (block.type !== 'tool_use' || this.#startedTools.has(block.id)) continue
      this.#startedTools.add(block.id)
      events.push({
        type: 'tool_start',
        id: block.id,
        name: block.name,
        summary: summarizeTool(block.name, block.input),
      })
    }
    return events
  }
}

function fromToolResults(content: SDKMessageContent): RenderEvent[] {
  if (typeof content === 'string') return []
  const events: RenderEvent[] = []
  for (const block of content) {
    if (block.type === 'tool_result') {
      events.push({ type: 'tool_end', id: block.tool_use_id, ok: block.is_error !== true })
    }
  }
  return events
}

type SDKMessageContent = Extract<SDKMessage, { type: 'user' }>['message']['content']

function toTurnResult(message: SDKResultMessage): TurnResult {
  const base = { cumulativeCostUsd: message.total_cost_usd, apiErrorStatus: null }
  switch (message.subtype) {
    case 'success':
      return message.is_error
        ? {
            ...base,
            kind: 'api_error',
            errors: [message.result],
            apiErrorStatus: message.api_error_status ?? null,
          }
        : { ...base, kind: 'success', errors: [] }
    case 'error_max_turns':
      return { ...base, kind: 'max_turns', errors: message.errors }
    case 'error_max_budget_usd':
      return { ...base, kind: 'budget', errors: message.errors }
    case 'error_during_execution':
    case 'error_max_structured_output_retries':
      return { ...base, kind: 'execution_error', errors: message.errors }
    default:
      return { ...base, kind: 'execution_error', errors: [] }
  }
}
