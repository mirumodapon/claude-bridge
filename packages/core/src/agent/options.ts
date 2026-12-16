import type { CanUseTool, McpServerConfig, Options } from '@anthropic-ai/claude-agent-sdk'
import type { Config } from '@repo/config'
import type { ScopeRecord } from '@repo/db'

import type { SessionData } from '../session/session.js'
import { MEMORY_TOOLS, memoryAccess, memoryDirFor } from './claude-home.js'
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

/** The auto-memory directory Claude may use here, or null when memory is off. */
export function memoryDirOf(
  config: Config,
  scope: ScopeRecord | undefined,
  session: SessionData,
): string | null {
  if (!(scope?.memory ?? config.defaults.memory)) return null
  return memoryDirFor(config.claudeDir, workingDirectoryOf(session, scope) ?? config.chatSandboxDir)
}

const CHAT_ONLY_FILE_DENIED =
  'This channel is in chat-only mode: files outside your memory directory are not available.'

/**
 * Memory files never need confirmation; in chat-only mode every other path is refused outright,
 * since the file tools are only there for memory.
 */
function withMemoryAccess(
  canUseTool: CanUseTool,
  memoryDir: string,
  isChatOnly: boolean,
): CanUseTool {
  return (toolName, toolInput, options) => {
    const access = memoryAccess(toolName, toolInput, memoryDir)
    if (access === 'memory') return Promise.resolve({ behavior: 'allow', updatedInput: toolInput })
    if (isChatOnly && access === 'elsewhere') {
      return Promise.resolve({ behavior: 'deny', message: CHAT_ONLY_FILE_DENIED })
    }
    return canUseTool(toolName, toolInput, options)
  }
}

export function buildQueryOptions(input: QueryOptionsInput): Options {
  const { config, scope, session } = input
  const cwd = workingDirectoryOf(session, scope)
  const isChatOnly = cwd === null
  const memoryDir = memoryDirOf(config, scope, session)
  const chatTools = [...config.defaults.chatAllowedTools]
  // The file tools are offered for memory only: they stay out of allowedTools so each call is
  // checked against the memory directory.
  const chatOffered = memoryDir === null ? chatTools : [...new Set([...chatTools, ...MEMORY_TOOLS])]
  const workspaceTools = [...(scope?.allowedTools ?? config.defaults.allowedTools)]
  const autoAllowed = workspaceTools.filter((tool) => READ_ONLY_TOOLS.has(tool))
  const loadProjectSettings = scope?.loadProjectSettings ?? config.defaults.loadProjectSettings

  return {
    cwd: cwd ?? config.chatSandboxDir,
    model: session.model,
    permissionMode: session.permissionMode,
    tools: isChatOnly ? chatOffered : workspaceTools,
    allowedTools: isChatOnly
      ? chatTools
      : [...autoAllowed, ...(input.bridgeServer ? [SEND_FILE_TOOL] : [])],
    ...(!isChatOnly && input.bridgeServer
      ? { mcpServers: { [BRIDGE_SERVER_NAME]: input.bridgeServer } }
      : {}),
    systemPrompt: buildSystemPrompt({
      platform: session.ref.platform,
      isChatOnly,
      scopeInstructions: scope?.systemPrompt ?? config.defaults.systemPrompt,
      hasMemory: memoryDir !== null,
    }),
    // Claude Code's `claude --resume` lists only sessions recorded with the CLI entrypoint. The
    // app merges this over its own environment (see the bot's agent factory).
    ...(config.defaults.showInClaudeResume ? { env: { CLAUDE_CODE_ENTRYPOINT: 'cli' } } : {}),
    settings:
      memoryDir === null
        ? { autoMemoryEnabled: false }
        : { autoMemoryEnabled: true, autoMemoryDirectory: memoryDir },
    settingSources: !isChatOnly && loadProjectSettings ? ['project'] : [],
    canUseTool:
      memoryDir === null
        ? input.canUseTool
        : withMemoryAccess(input.canUseTool, memoryDir, isChatOnly),
    includePartialMessages: true,
    maxTurns: config.limits.maxTurns,
    maxBudgetUsd: config.limits.maxBudgetUsdPerTurn,
    ...(session.agentSessionId ? { resume: session.agentSessionId } : {}),
  }
}
