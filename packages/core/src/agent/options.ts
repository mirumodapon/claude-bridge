import type { CanUseTool, Options } from '@anthropic-ai/claude-agent-sdk'
import type { Config } from '@repo/config'
import type { ScopeRecord } from '@repo/db'

import type { SessionData } from '../session/session.js'
import { buildSystemPrompt } from './prompt.js'

const READ_ONLY_TOOLS: ReadonlySet<string> = new Set([
  'Read',
  'Glob',
  'Grep',
  'WebSearch',
  'WebFetch',
])

export const PERMISSION_PROMPT_UNSUPPORTED =
  'This action needs user confirmation, which this bot version cannot ask for yet. Do not retry it; tell the user it is not available.'

export const denyUnconfirmedTools: CanUseTool = () =>
  Promise.resolve({ behavior: 'deny', message: PERMISSION_PROMPT_UNSUPPORTED })

export interface QueryOptionsInput {
  readonly config: Config
  readonly scope: ScopeRecord | undefined
  readonly session: SessionData
  readonly canUseTool: CanUseTool
}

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
  const workspaceTools = (scope?.allowedTools ?? config.defaults.allowedTools).filter((tool) =>
    READ_ONLY_TOOLS.has(tool),
  )
  const loadProjectSettings = scope?.loadProjectSettings ?? config.defaults.loadProjectSettings

  return {
    cwd: cwd ?? config.chatSandboxDir,
    model: session.model,
    permissionMode: session.permissionMode,
    tools: isChatOnly ? chatTools : { type: 'preset', preset: 'claude_code' },
    allowedTools: isChatOnly ? chatTools : workspaceTools,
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
