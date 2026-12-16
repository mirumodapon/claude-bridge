import type { ScopeRecord } from '@repo/db'

export const defaultScope = (key: string): ScopeRecord => ({
  scopeKey: key,
  enabled: false,
  requireMention: true,
  allowBots: false,
  memory: null,
  allowFrom: [],
  admins: [],
  cwd: null,
  allowedTools: null,
  systemPrompt: null,
  defaultModel: null,
  loadProjectSettings: null,
})
