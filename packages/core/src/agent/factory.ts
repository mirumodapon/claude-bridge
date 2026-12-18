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

/** A model Claude Code offers, as an alias (`opus`) or a full id. */
export interface AvailableModel {
  /** What to pass as the model: an alias or a full id. */
  readonly id: string
  /** The full id an alias stands for. */
  readonly resolvedId?: string
  readonly displayName: string
}

export interface ListModelsParams {
  readonly cwd: string
}

export interface AgentFactory {
  start(params: AgentStartParams): AgentQuery
  /** The models Claude Code offers; leave out when it cannot tell. */
  listModels?(params: ListModelsParams): Promise<readonly AvailableModel[]>
}
