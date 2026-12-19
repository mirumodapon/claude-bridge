import type { CommandSpec } from '../spec.js'
import { banCommands } from './ban-commands.js'
import { channelCommands } from './channel-commands.js'
import { cwdCommands } from './cwd-command.js'
import type { BuiltinCommandDeps } from './deps.js'
import { dmCommands } from './dm-commands.js'
import { helpCommand } from './help-command.js'
import { memberCommands } from './member-commands.js'
import { modeCommand } from './mode-command.js'
import { pauseCommands } from './pause-commands.js'
import { reloadCommand } from './reload-command.js'
import { sessionCommands as conversationCommands } from './session-command.js'
import { sessionCommands } from './session-commands.js'
import { systemCommands } from './system-command.js'
import { taskCommands } from './task-commands.js'
import { usageCommand } from './usage-command.js'

/** In the order /help and the platforms list them. */
export function builtinCommands(deps: BuiltinCommandDeps): readonly CommandSpec[] {
  return [
    ...sessionCommands(deps),
    modeCommand(deps),
    ...conversationCommands(deps),
    ...systemCommands(deps),
    ...cwdCommands(deps),
    ...channelCommands(deps),
    ...memberCommands(deps),
    ...dmCommands(deps),
    ...banCommands(deps),
    ...taskCommands(deps),
    usageCommand(deps),
    ...pauseCommands(deps),
    reloadCommand(deps),
    helpCommand(deps),
  ]
}
