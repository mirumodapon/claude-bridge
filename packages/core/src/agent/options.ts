import type { CanUseTool, McpServerConfig, Options } from '@anthropic-ai/claude-agent-sdk'
import type { Config } from '@repo/config'
import type { ScopeRecord } from '@repo/db'

import type { SessionData } from '../session/session.js'
import { buildSystemPrompt } from './prompt.js'

/** Tools that never need confirmation; everything else goes through canUseTool. */
const READ_ONLY_TOOLS: ReadonlySet<string> = new Set([
  'Read',
  'Glob',
  'Grep',
  'WebSearch',
  'WebFetch',
  'TodoWrite',
])

export interface QueryOptionsInput {
  readonly config: Config
  readonly scope: ScopeRecord | undefined
  readonly session: SessionData
  readonly canUseTool: CanUseTool
  /** In-process MCP server with the bridge's own tools, only offered in workspace scopes. */
  readonly bridgeServer?: McpServerConfig
}

export const BRIDGE_SERVER_NAME = 'bridge'
export const SEND_FILE_TOOL = 'mcp__bridge__send_file'

export function workingDirectoryOf(
  session: SessionData,
  scope: ScopeRecord | undefined,
): string | null {
  return session.cwd ?? scope?.cwd ?? null
}

export function buildQueryOptions(input: QueryOptionsInput): Options {
  const { config, scope, session } = input
  const cwd = workingDirectoryOf(session, scope)
  const isChatOnly = cwd === null
  const chatTools = [...config.defaults.chatAllowedTools]
  const workspaceTools = [...(scope?.allowedTools ?? config.defaults.allowedTools)]
  const autoAllowed = workspaceTools.filter((tool) => READ_ONLY_TOOLS.has(tool))
  const loadProjectSettings = scope?.loadProjectSettings ?? config.defaults.loadProjectSettings

  return {
    cwd: cwd ?? config.chatSandboxDir,
    model: session.model,
    permissionMode: session.permissionMode,
    tools: isChatOnly ? chatTools : workspaceTools,
    allowedTools: isChatOnly
      ? chatTools
      : [...autoAllowed, ...(input.bridgeServer ? [SEND_FILE_TOOL] : [])],
    ...(!isChatOnly && input.bridgeServer
      ? { mcpServers: { [BRIDGE_SERVER_NAME]: input.bridgeServer } }
      : {}),
    systemPrompt: buildSystemPrompt({
      platform: session.ref.platform,
      isChatOnly,
      scopeInstructions: scope?.systemPrompt ?? null,
    }),
    settingSources: !isChatOnly && loadProjectSettings ? ['project'] : [],
    canUseTool: input.canUseTool,
    includePartialMessages: true,
    maxTurns: config.limits.maxTurns,
    maxBudgetUsd: config.limits.maxBudgetUsdPerTurn,
    ...(session.agentSessionId ? { resume: session.agentSessionId } : {}),
  }
}
