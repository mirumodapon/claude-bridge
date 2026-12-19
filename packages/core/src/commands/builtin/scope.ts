import type { Config } from '@repo/config'
import type { ScopeRecord } from '@repo/db'

/** A channel no command has touched yet, with the `config.yaml` defaults for new channels. */
export const defaultScope = (key: string, defaults: Config['defaults']): ScopeRecord => ({
  scopeKey: key,
  enabled: false,
  requireMention: defaults.requireMention,
  allowBots: defaults.allowBots,
  memory: null,
  showFooter: null,
  replyStyle: null,
  botMessageLimit: null,
  chatHistory: null,
  skipReply: null,
  allowFrom: [],
  admins: [],
  cwd: null,
  allowedTools: null,
  systemPrompt: null,
  defaultModel: null,
  loadProjectSettings: null,
})
