import type { CommandInvocation, CommandSet, CommandSpec } from '../commands/spec.js'
import type {
  AdapterHandlers,
  AskAnswer,
  AskPrompt,
  ChatMessage,
  ConnectionStatus,
  ConversationRef,
  HistoryQuery,
  IncomingMessage,
  OutgoingFile,
  TurnAction,
  Platform,
  PlatformAdapter,
  PlatformCapabilities,
} from '../platform.js'
import type { RenderEvent, RendererOptions, ResponseRenderer } from '../render.js'
import { AppError } from '../shared/errors.js'

const DEFAULT_CAPABILITIES: PlatformCapabilities = {
  threads: true,
  buttons: true,
  editMessages: true,
  maxMessageLength: 2000,
  minEditIntervalMs: 1000,
  typingIndicator: true,
}

export class FakeRenderer implements ResponseRenderer {
  readonly ref: ConversationRef
  readonly options: RendererOptions
  readonly #events: RenderEvent[] = []
  #isClosed = false

  constructor(ref: ConversationRef, options: RendererOptions) {
    this.ref = ref
    this.options = options
  }

  get events(): readonly RenderEvent[] {
    return this.#events
  }

  get isClosed(): boolean {
    return this.#isClosed
  }

  push(event: RenderEvent): void {
    this.#events.push(event)
  }

  close(): Promise<void> {
    this.#isClosed = true
    return Promise.resolve()
  }
}

export interface FakeAsk {
  readonly ref: ConversationRef
  readonly prompt: AskPrompt
  answer(choiceId: string, userId: string): void
}

export interface FakeSentFile {
  readonly ref: ConversationRef
  readonly file: OutgoingFile
  readonly caption: string | undefined
}

export interface FakeNotification {
  readonly ref: ConversationRef
  readonly text: string
}

export interface FakeAdapterOptions {
  readonly platform?: Platform
  readonly capabilities?: Partial<PlatformCapabilities>
  /** The chat's earlier messages; without it the adapter cannot read history, like Telegram. */
  readonly history?: readonly ChatMessage[]
}

export class FakeAdapter implements PlatformAdapter {
  readonly platform: Platform
  readonly capabilities: PlatformCapabilities
  readonly #renderers: FakeRenderer[] = []
  readonly #asks: FakeAsk[] = []
  readonly #notifications: FakeNotification[] = []
  readonly #files: FakeSentFile[] = []
  #commands: readonly CommandSpec[] = []
  #root = ''
  #handlers: AdapterHandlers | null = null
  readonly historyQueries: { ref: ConversationRef; query: HistoryQuery }[] = []
  readonly readHistory?: (
    ref: ConversationRef,
    query: HistoryQuery,
  ) => Promise<readonly ChatMessage[]>

  constructor(options: FakeAdapterOptions = {}) {
    this.platform = options.platform ?? 'discord'
    this.capabilities = { ...DEFAULT_CAPABILITIES, ...options.capabilities }
    const history = options.history
    if (history !== undefined) {
      this.readHistory = (ref, query) => {
        this.historyQueries.push({ ref, query })
        return Promise.resolve(history.slice(-query.limit))
      }
    }
  }

  get isStarted(): boolean {
    return this.#handlers !== null
  }

  get renderers(): readonly FakeRenderer[] {
    return this.#renderers
  }

  get asks(): readonly FakeAsk[] {
    return this.#asks
  }

  get notifications(): readonly FakeNotification[] {
    return this.#notifications
  }

  get files(): readonly FakeSentFile[] {
    return this.#files
  }

  get commands(): readonly CommandSpec[] {
    return this.#commands
  }

  get root(): string {
    return this.#root
  }

  start(handlers: AdapterHandlers): Promise<void> {
    this.#handlers = handlers
    return Promise.resolve()
  }

  stop(): Promise<void> {
    this.#handlers = null
    return Promise.resolve()
  }

  createRenderer(ref: ConversationRef, opts: RendererOptions): ResponseRenderer {
    const renderer = new FakeRenderer(ref, opts)
    this.#renderers.push(renderer)
    return renderer
  }

  ask(ref: ConversationRef, prompt: AskPrompt, signal: AbortSignal): Promise<AskAnswer> {
    if (signal.aborted) {
      return Promise.reject(new AppError('ABORTED', 'ask aborted', { cause: signal.reason }))
    }
    return new Promise<AskAnswer>((resolve, reject) => {
      const onAbort = (): void => {
        reject(new AppError('ABORTED', 'ask aborted', { cause: signal.reason }))
      }
      signal.addEventListener('abort', onAbort, { once: true })
      this.#asks.push({
        ref,
        prompt,
        answer: (choiceId, userId) => {
          signal.removeEventListener('abort', onAbort)
          resolve({ choiceId, userId })
        },
      })
    })
  }

  sendFile(ref: ConversationRef, file: OutgoingFile, caption?: string): Promise<void> {
    this.#files.push({ ref, file, caption })
    return Promise.resolve()
  }

  notify(ref: ConversationRef, text: string): Promise<void> {
    this.#notifications.push({ ref, text })
    return Promise.resolve()
  }

  connectionStatus(): ConnectionStatus {
    return this.#handlers ? 'connected' : 'disconnected'
  }

  registerCommands(set: CommandSet): Promise<void> {
    this.#root = set.root.name
    this.#commands = set.commands
    return Promise.resolve()
  }

  emitMessage(msg: IncomingMessage): void {
    this.#requireHandlers().onMessage(msg)
  }

  emitCommand(inv: CommandInvocation): void {
    this.#requireHandlers().onCommand(inv)
  }

  emitAction(action: TurnAction): void {
    this.#requireHandlers().onAction(action)
  }

  #requireHandlers(): AdapterHandlers {
    if (!this.#handlers) {
      throw new AppError('INVALID_STATE', 'FakeAdapter received an event before start()')
    }
    return this.#handlers
  }
}
