import { describe, expect, it } from 'vitest'

import {
  sdkBlockStop,
  sdkInit,
  sdkResult,
  sdkTextDelta,
  sdkTextStart,
  sdkToolResult,
  sdkToolUse,
} from '../testing/sdk-messages.js'
import { SdkTranslator } from './translate.js'

describe('SdkTranslator', () => {
  it('reports the agent session id from system/init without rendering anything', () => {
    const translation = new SdkTranslator().translate(sdkInit('abc', 'claude-opus-5-5'))

    expect(translation).toEqual({
      events: [],
      init: { sessionId: 'abc', model: 'claude-opus-5-5' },
    })
  })

  it('streams text deltas and ends text blocks', () => {
    const translator = new SdkTranslator()

    const events = [
      sdkTextStart(0),
      sdkTextDelta('Hel'),
      sdkTextDelta('lo'),
      sdkBlockStop(0),
    ].flatMap((m) => translator.translate(m).events)

    expect(events).toEqual([
      { type: 'text_delta', text: 'Hel' },
      { type: 'text_delta', text: 'lo' },
      { type: 'text_block_end' },
    ])
  })

  it('does not end blocks that were not text', () => {
    const translator = new SdkTranslator()

    expect(translator.translate(sdkBlockStop(3)).events).toEqual([])
  })

  it('starts each tool once, with a summary, and ends it from the tool result', () => {
    const translator = new SdkTranslator()
    const toolUse = sdkToolUse('t1', 'Read', { file_path: 'a.ts' })

    const events = [toolUse, toolUse, sdkToolResult('t1', true)].flatMap(
      (m) => translator.translate(m).events,
    )

    expect(events).toEqual([
      { type: 'tool_start', id: 't1', name: 'Read', summary: '📖 a.ts' },
      { type: 'tool_end', id: 't1', ok: false },
    ])
  })

  it.each([
    ['success', 'success'],
    ['error_max_turns', 'max_turns'],
    ['error_max_budget_usd', 'budget'],
    ['error_during_execution', 'execution_error'],
  ] as const)('maps result %s to %s', (subtype, kind) => {
    const translation = new SdkTranslator().translate(sdkResult(subtype, 0.5))

    expect(translation.result).toMatchObject({ kind, cumulativeCostUsd: 0.5 })
  })

  it('treats an erroring success result as an API error with its status', () => {
    const message = sdkResult('success', 0, {
      is_error: true,
      api_error_status: 529,
      result: 'Overloaded',
    })

    const translation = new SdkTranslator().translate(message)

    expect(translation.result).toEqual({
      kind: 'api_error',
      cumulativeCostUsd: 0,
      errors: ['Overloaded'],
      apiErrorStatus: 529,
    })
  })
})
