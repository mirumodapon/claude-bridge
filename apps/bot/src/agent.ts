import { query } from '@anthropic-ai/claude-agent-sdk'
import type { AgentFactory, AgentQuery, AgentStartParams } from '@repo/core'

/** Starts one long-lived Claude Code process per warm session (tech §4.6). */
export const sdkAgentFactory: AgentFactory = {
  start(params: AgentStartParams): AgentQuery {
    // Options.env replaces the whole environment, so core's additions go over this process's.
    const { env } = params.options
    const options =
      env === undefined ? params.options : { ...params.options, env: { ...process.env, ...env } }
    const q = query({ prompt: params.input, options })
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
}
