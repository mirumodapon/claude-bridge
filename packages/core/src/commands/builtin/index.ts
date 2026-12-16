import type { CommandSpec } from '../spec.js'
import { accessCommand } from './access-command.js'
import type { BuiltinCommandDeps } from './deps.js'
import { cwdCommand } from './cwd-command.js'
import { modeCommand } from './mode-command.js'
import { sessionCommand } from './session-command.js'
import { sessionCommands } from './session-commands.js'
import { systemCommand } from './system-command.js'
import { usageCommand } from './usage-command.js'

export function builtinCommands(deps: BuiltinCommandDeps): readonly CommandSpec[] {
  return [
    ...sessionCommands(deps),
    sessionCommand(deps),
    modeCommand(deps),
    systemCommand(deps),
    cwdCommand(deps),
    accessCommand(deps),
    usageCommand(deps),
  ]
}
