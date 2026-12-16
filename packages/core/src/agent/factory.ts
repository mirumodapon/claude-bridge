import type {
  Options,
  PermissionMode,
  SDKMessage,
  SDKUserMessage,
} from '@anthropic-ai/claude-agent-sdk'

export interface AgentStartParams {
  readonly input: AsyncIterable<SDKUserMessage>
  readonly options: Options
}

export interface AgentQuery extends AsyncIterable<SDKMessage> {
  interrupt(): Promise<void>
  setModel(model: string): Promise<void>
  setPermissionMode(mode: PermissionMode): Promise<void>
  close(): void
}

export interface AgentFactory {
  start(params: AgentStartParams): AgentQuery
}
