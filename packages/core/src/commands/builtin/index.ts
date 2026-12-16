import type { CommandSpec } from '../spec.js'
import { accessCommand } from './access-command.js'
import type { BuiltinCommandDeps } from './deps.js'
import { modeCommand } from './mode-command.js'
import { sessionCommands } from './session-commands.js'
import { systemCommand } from './system-command.js'

export function builtinCommands(deps: BuiltinCommandDeps): readonly CommandSpec[] {
  return [...sessionCommands(deps), modeCommand(deps), systemCommand(deps), accessCommand(deps)]
}
