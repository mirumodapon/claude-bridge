import type { PermissionMode, SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'

import type {
  AgentFactory,
  AgentQuery,
  AgentStartParams,
  AvailableModel,
  ListModelsParams,
} from '../agent/factory.js'
import { AppError } from '../shared/errors.js'

/** One batch of SDK messages per user message pushed into the input stream. */
export type FakeAgentScript = readonly (readonly SDKMessage[])[]

export class FakeAgentQuery implements AgentQuery {
  readonly params: AgentStartParams
  readonly #script: FakeAgentScript
  readonly #received: SDKUserMessage[] = []
  #interruptCount = 0
  #isInterrupted = false
  #isClosed = false
  #model: string | undefined
  #permissionMode: PermissionMode | undefined

  constructor(params: AgentStartParams, script: FakeAgentScript) {
    this.params = params
    this.#script = script
  }

  get received(): readonly SDKUserMessage[] {
    return this.#received
  }

  get interruptCount(): number {
    return this.#interruptCount
  }

  get isClosed(): boolean {
    return this.#isClosed
  }

  get model(): string | undefined {
    return this.#model
  }

  get permissionMode(): PermissionMode | undefined {
    return this.#permissionMode
  }

  async *[Symbol.asyncIterator](): AsyncGenerator<SDKMessage, void> {
    let turn = 0
    for await (const message of this.params.input) {
      if (this.#isClosed) return
      this.#received.push(message)
      const batch = this.#script[turn]
      turn += 1
      if (!batch) return
      this.#isInterrupted = false
      for (const sdkMessage of batch) {
        if (this.#isClosed || this.#isInterrupted) break
        yield sdkMessage
      }
    }
  }

  interrupt(): Promise<void> {
    this.#interruptCount += 1
    this.#isInterrupted = true
    return Promise.resolve()
  }

  setModel(model: string): Promise<void> {
    this.#model = model
    return Promise.resolve()
  }

  setPermissionMode(mode: PermissionMode): Promise<void> {
    this.#permissionMode = mode
    return Promise.resolve()
  }

  close(): void {
    this.#isClosed = true
  }
}

export interface FakeAgentOptions {
  /** Offered by listModels; without it the fake cannot tell which models exist. */
  readonly models?: readonly AvailableModel[]
}

export class FakeAgent implements AgentFactory {
  readonly #scripts: FakeAgentScript[]
  readonly #queries: FakeAgentQuery[] = []
  readonly listModels?: (params: ListModelsParams) => Promise<readonly AvailableModel[]>

  constructor(scripts: readonly FakeAgentScript[] = [], options: FakeAgentOptions = {}) {
    this.#scripts = [...scripts]
    const { models } = options
    if (models) this.listModels = () => Promise.resolve(models)
  }

  get queries(): readonly FakeAgentQuery[] {
    return this.#queries
  }

  start(params: AgentStartParams): AgentQuery {
    const script = this.#scripts.shift()
    if (!script) {
      throw new AppError('AGENT_START_FAILED', 'FakeAgent has no script left for start()')
    }
    const query = new FakeAgentQuery(params, script)
    this.#queries.push(query)
    return query
  }
}
