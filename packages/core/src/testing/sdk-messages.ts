import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk'

const SESSION_ID = 'agent-session-1'

const fromJson = (value: object): SDKMessage => JSON.parse(JSON.stringify(value))

export const sdkInit = (sessionId: string = SESSION_ID, model = 'claude-sonnet-5-5'): SDKMessage =>
  fromJson({ type: 'system', subtype: 'init', session_id: sessionId, model, uuid: 'u-init' })

export const sdkTextStart = (index = 0): SDKMessage =>
  fromJson({
    type: 'stream_event',
    parent_tool_use_id: null,
    session_id: SESSION_ID,
    uuid: 'u-stream',
    event: { type: 'content_block_start', index, content_block: { type: 'text', text: '' } },
  })

export const sdkTextDelta = (text: string, index = 0): SDKMessage =>
  fromJson({
    type: 'stream_event',
    parent_tool_use_id: null,
    session_id: SESSION_ID,
    uuid: 'u-stream',
    event: { type: 'content_block_delta', index, delta: { type: 'text_delta', text } },
  })

export const sdkBlockStop = (index = 0): SDKMessage =>
  fromJson({
    type: 'stream_event',
    parent_tool_use_id: null,
    session_id: SESSION_ID,
    uuid: 'u-stream',
    event: { type: 'content_block_stop', index },
  })

export const sdkToolUse = (id: string, name: string, input: object): SDKMessage =>
  fromJson({
    type: 'assistant',
    parent_tool_use_id: null,
    session_id: SESSION_ID,
    uuid: `u-${id}`,
    message: { role: 'assistant', content: [{ type: 'tool_use', id, name, input }] },
  })

export const sdkToolResult = (toolUseId: string, isError = false): SDKMessage =>
  fromJson({
    type: 'user',
    parent_tool_use_id: null,
    session_id: SESSION_ID,
    message: {
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: toolUseId, is_error: isError, content: '' }],
    },
  })

export const sdkResult = (
  subtype: 'success' | 'error_max_turns' | 'error_max_budget_usd' | 'error_during_execution',
  cumulativeCostUsd = 0.01,
  extra: object = {},
): SDKMessage =>
  fromJson({
    type: 'result',
    subtype,
    is_error: subtype !== 'success',
    duration_ms: 1000,
    duration_api_ms: 900,
    num_turns: 1,
    result: 'ok',
    stop_reason: null,
    total_cost_usd: cumulativeCostUsd,
    usage: {},
    modelUsage: {},
    permission_denials: [],
    errors: [],
    session_id: SESSION_ID,
    uuid: 'u-result',
    ...extra,
  })
