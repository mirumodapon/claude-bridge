export {
  type AccessContext,
  type AccessDecision,
  checkMessage,
  DM_SPACE_ID,
  type DenyReason,
  hasLevel,
  isDirectMessage,
  resolveLevel,
} from './access/policy.js'
export type {
  AgentFactory,
  AgentQuery,
  AgentStartParams,
  AvailableModel,
  ListModelsParams,
} from './agent/factory.js'
export { buildQueryOptions, type QueryOptionsInput } from './agent/options.js'
export { CommandRegistry } from './commands/registry.js'
export type { SubmitResult } from './commands/builtin/deps.js'
export {
  type Core,
  type CoreDeps,
  createCore,
  type HealthReport,
  type StopOptions,
} from './core.js'
export { type AttachmentStore, createFileAttachmentStore } from './attachments/index.js'
export { MESSAGES } from './messages.js'
export { SessionManager, type SessionManagerDeps } from './session/manager.js'
export {
  type CommandContext,
  type CommandGroup,
  type CommandInvocation,
  type CommandRoot,
  type CommandSet,
  type CommandSpec,
  commandPath,
  type PermissionLevel,
  type ReplyOptions,
} from './commands/spec.js'
export { argsUsage, commandUsage, splitCommandPath, type TextCommandPath } from './commands/help.js'
export {
  type AdapterHandlers,
  type AskAnswer,
  type AskChoice,
  type AskChoiceStyle,
  type AskPrompt,
  type AttachmentRef,
  type ChatMessage,
  type ConnectionStatus,
  type ConversationRef,
  type HistoryQuery,
  type IncomingMessage,
  type OutgoingFile,
  type Platform,
  type PlatformAdapter,
  type PlatformCapabilities,
  type TurnAction,
  type TurnActionKind,
  type UserRef,
  scopeKey,
  sessionKey,
} from './platform.js'
export type { ErrorKind, RenderEvent, RendererOptions, ResponseRenderer } from './render.js'
export { assertNever } from './shared/assert.js'
export { type Clock, systemClock } from './shared/clock.js'
export { type IdGenerator, randomIdGenerator } from './shared/ids.js'
export type { LogBindings, Logger } from './shared/logger.js'
export { AppError, type AppErrorOptions, type ErrorCode } from './shared/errors.js'
export { err, ok, type Result } from './shared/result.js'
export { withTimeout, type WithTimeoutOptions } from './shared/timeout.js'
export {
  FakeAdapter,
  type FakeAdapterOptions,
  type FakeAsk,
  type FakeNotification,
  type FakeSentFile,
  FakeRenderer,
} from './testing/fake-adapter.js'
export {
  FakeAgent,
  FakeAgentQuery,
  type FakeAgentOptions,
  type FakeAgentScript,
} from './testing/fake-agent.js'
export { FakeClock } from './testing/fake-clock.js'
export { testConfig } from './testing/test-config.js'
export { type LogEntry, type LogLevel, SequentialIds, TestLogger } from './testing/test-logger.js'
