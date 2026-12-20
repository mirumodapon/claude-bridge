import type { CanUseTool, McpServerConfig, Options } from '@anthropic-ai/claude-agent-sdk'
import { type Config, UNLIMITED } from '@repo/config'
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
  /** Builds the in-process MCP server with the bridge's own tools that apply here. */
  readonly bridgeServer?: (tools: BridgeTools) => McpServerConfig
  /** Whether the platform can read a chat's earlier messages. */
  readonly canReadHistory?: boolean
}

/**
 * The bridge's own tools: send_file needs a working directory, read_chat_history and skip_reply
 * their settings.
 */
export interface BridgeTools {
  readonly sendFile: boolean
  readonly readHistory: boolean
  readonly skipReply: boolean
}

export const BRIDGE_SERVER_NAME = 'bridge'
export const SEND_FILE_TOOL = 'mcp__bridge__send_file'
export const READ_HISTORY_TOOL = 'mcp__bridge__read_chat_history'
export const SKIP_REPLY_TOOL = 'mcp__bridge__skip_reply'

/** Whether Claude may read the chat's earlier messages here. */
export function chatHistoryEnabled(config: Config, scope: ScopeRecord | undefined): boolean {
  return scope?.chatHistory ?? config.defaults.chatHistory
}

/** Whether Claude may leave a message here unanswered. */
export function skipReplyEnabled(config: Config, scope: ScopeRecord | undefined): boolean {
  return scope?.skipReply ?? config.defaults.skipReply
}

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
  const bridgeTools: BridgeTools = {
    sendFile: !isChatOnly,
    readHistory: input.canReadHistory === true && chatHistoryEnabled(config, scope),
    skipReply: skipReplyEnabled(config, scope),
  }
  const bridgeServer =
    input.bridgeServer && (bridgeTools.sendFile || bridgeTools.readHistory || bridgeTools.skipReply)
      ? input.bridgeServer(bridgeTools)
      : undefined
  const bridgeAllowed = bridgeServer
    ? [
        ...(bridgeTools.sendFile ? [SEND_FILE_TOOL] : []),
        ...(bridgeTools.readHistory ? [READ_HISTORY_TOOL] : []),
        ...(bridgeTools.skipReply ? [SKIP_REPLY_TOOL] : []),
      ]
    : []

  return {
    cwd: cwd ?? config.chatSandboxDir,
    model: session.model,
    permissionMode: session.permissionMode,
    tools: isChatOnly ? chatOffered : workspaceTools,
    allowedTools: [...(isChatOnly ? chatTools : autoAllowed), ...bridgeAllowed],
    ...(bridgeServer ? { mcpServers: { [BRIDGE_SERVER_NAME]: bridgeServer } } : {}),
    systemPrompt: buildSystemPrompt({
      platform: session.ref.platform,
      isChatOnly,
      scopeInstructions: scope?.systemPrompt ?? config.defaults.systemPrompt,
      hasMemory: memoryDir !== null,
      hasChatHistory: bridgeServer !== undefined && bridgeTools.readHistory,
      canSkipReply: bridgeServer !== undefined && bridgeTools.skipReply,
    }),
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
    ...(config.limits.maxTurns === UNLIMITED ? {} : { maxTurns: config.limits.maxTurns }),
    ...(config.limits.maxBudgetUsdPerTurn === UNLIMITED
      ? {}
      : { maxBudgetUsd: config.limits.maxBudgetUsdPerTurn }),
    ...(session.agentSessionId ? { resume: session.agentSessionId } : {}),
  }
}
