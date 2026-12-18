import { query, type SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'
import type {
  AgentFactory,
  AgentQuery,
  AgentStartParams,
  AvailableModel,
  ListModelsParams,
} from '@repo/core'

/** Input that sends nothing, so the process only starts up and answers control requests. */
function noInput(signal: AbortSignal): AsyncIterable<SDKUserMessage> {
  const finished = new Promise<IteratorResult<SDKUserMessage>>((resolve) => {
    signal.addEventListener('abort', () => resolve({ done: true, value: undefined }), {
      once: true,
    })
  })
  return { [Symbol.asyncIterator]: () => ({ next: () => finished }) }
}

/** Starts one long-lived Claude Code process per warm session (tech §4.6). */
export const sdkAgentFactory: AgentFactory = {
  start(params: AgentStartParams): AgentQuery {
    const q = query({ prompt: params.input, options: params.options })
    return {
      [Symbol.asyncIterator]: () => q[Symbol.asyncIterator](),
      interrupt: async () => {
        await q.interrupt()
      },
      setModel: (model) => q.setModel(model),
      setPermissionMode: async (mode) => {
        await q.setPermissionMode(mode)
      },
      close: () => q.close(),
    }
  },

  /** Asks a short-lived Claude Code process for its model list; no message is sent to the API. */
  async listModels(params: ListModelsParams): Promise<readonly AvailableModel[]> {
    const stop = new AbortController()
    const q = query({
      prompt: noInput(stop.signal),
      options: { cwd: params.cwd, settingSources: [] },
    })
    try {
      const models = await q.supportedModels()
      return models.map((model) => ({
        id: model.value,
        ...(model.resolvedModel ? { resolvedId: model.resolvedModel } : {}),
        displayName: model.displayName,
      }))
    } finally {
      stop.abort()
      q.close()
    }
  },
}
