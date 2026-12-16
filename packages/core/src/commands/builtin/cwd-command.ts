import { z } from 'zod'

import { MESSAGES } from '../../messages.js'
import { scopeKey } from '../../platform.js'
import { assertNever } from '../../shared/assert.js'
import { resolveWorkspacePath, type WorkspacePathError } from '../../workspace/paths.js'
import { defineCommand } from '../define.js'
import type { CommandSpec } from '../spec.js'
import type { BuiltinCommandDeps } from './deps.js'
import { defaultScope } from './scope.js'

function pathErrorMessage(error: WorkspacePathError, roots: readonly string[]): string {
  switch (error) {
    case 'not_absolute':
      return MESSAGES.cwdNotAbsolute
    case 'not_found':
      return MESSAGES.cwdNotFound
    case 'outside_roots':
      return MESSAGES.cwdOutsideRoots(roots)
    default:
      return assertNever(error)
  }
}

export function cwdCommand(deps: BuiltinCommandDeps): CommandSpec {
  return defineCommand({
    name: 'cwd',
    description: '設定這個頻道的工作目錄',
    level: 'owner',
    args: z.object({
      path: z.string().min(1).optional().describe('絕對路徑，必須在 workspaceRoots 底下'),
      clear: z.boolean().optional().describe('清除工作目錄，回到純聊天模式'),
      project_settings: z.boolean().optional().describe('是否讀取專案設定（CLAUDE.md 等）'),
    }),
    async handler(ctx, args) {
      const key = scopeKey(ctx.ref)
      const scope = deps.db.scopes.get(key) ?? defaultScope(key)
      const loadProjectSettings = args.project_settings ?? scope.loadProjectSettings

      if (args.clear) {
        deps.db.scopes.upsert({ ...scope, cwd: null, loadProjectSettings })
        deps.sessions.get(ctx.ref).reset()
        await ctx.reply(MESSAGES.cwdCleared, { ephemeral: true })
        return
      }
      if (args.path === undefined) {
        if (args.project_settings !== undefined) {
          deps.db.scopes.upsert({ ...scope, loadProjectSettings })
          deps.sessions.get(ctx.ref).reset()
        }
        await ctx.reply(
          MESSAGES.cwdShown(
            scope.cwd,
            loadProjectSettings ?? deps.config.defaults.loadProjectSettings,
          ),
          {
            ephemeral: true,
          },
        )
        return
      }

      const resolved = await resolveWorkspacePath(
        args.path,
        deps.config.workspaceRoots,
        deps.realpath,
      )
      if (!resolved.ok) {
        await ctx.reply(pathErrorMessage(resolved.error, deps.config.workspaceRoots), {
          ephemeral: true,
        })
        return
      }
      deps.db.scopes.upsert({ ...scope, cwd: resolved.value, loadProjectSettings })
      // Claude Code keys transcripts by directory, so the conversation cannot follow the move.
      deps.sessions.get(ctx.ref).reset()
      await ctx.reply(MESSAGES.cwdSet(resolved.value), { ephemeral: true })
    },
  })
}
