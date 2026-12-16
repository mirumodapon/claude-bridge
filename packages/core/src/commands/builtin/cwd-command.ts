import { z } from 'zod'

import { MESSAGES } from '../../messages.js'
import { assertNever } from '../../shared/assert.js'
import { resolveWorkspacePath, type WorkspacePathError } from '../../workspace/paths.js'
import { defineCommand } from '../define.js'
import type { CommandSpec } from '../spec.js'
import { accessStore } from './access-shared.js'
import type { BuiltinCommandDeps } from './deps.js'
import { CWD_GROUP, ON_OFF } from './groups.js'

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

export function cwdCommands(deps: BuiltinCommandDeps): readonly CommandSpec[] {
  const store = accessStore(deps)
  const base = { group: CWD_GROUP, level: 'owner' } as const

  const show = defineCommand({
    ...base,
    name: 'show',
    description: '查看這個頻道的工作目錄',
    args: z.object({}),
    async handler(ctx) {
      const scope = store.scope(ctx)
      await ctx.reply(
        MESSAGES.cwdShown(
          scope.cwd,
          scope.loadProjectSettings ?? deps.config.defaults.loadProjectSettings,
        ),
        { ephemeral: true },
      )
    },
  })

  const set = defineCommand({
    ...base,
    name: 'set',
    description: '設定工作目錄，讓 Claude 能讀寫那個目錄（會開始新的對話）',
    args: z.object({
      path: z.string().min(1).describe('絕對路徑，必須在 workspaceRoots 底下'),
    }),
    async handler(ctx, args) {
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
      store.saveScope({ ...store.scope(ctx), cwd: resolved.value })
      // Claude Code keys transcripts by directory, so the conversation cannot follow the move.
      deps.sessions.get(ctx.ref).reset()
      await ctx.reply(MESSAGES.cwdSet(resolved.value), { ephemeral: true })
    },
  })

  const clear = defineCommand({
    ...base,
    name: 'clear',
    description: '清除工作目錄，回到純聊天模式（會開始新的對話）',
    args: z.object({}),
    async handler(ctx) {
      store.saveScope({ ...store.scope(ctx), cwd: null })
      deps.sessions.get(ctx.ref).reset()
      await ctx.reply(MESSAGES.cwdCleared, { ephemeral: true })
    },
  })

  const project = defineCommand({
    ...base,
    name: 'project',
    description: '是否讀取專案裡的 CLAUDE.md 與 .claude/ 設定（只對信任的專案開啟）',
    args: z.object({ state: z.enum(ON_OFF).describe('on：讀取；off：不讀取') }),
    async handler(ctx, args) {
      const loadProjectSettings = args.state === 'on'
      store.saveScope({ ...store.scope(ctx), loadProjectSettings })
      deps.sessions.get(ctx.ref).reset()
      await ctx.reply(
        loadProjectSettings ? MESSAGES.projectSettingsOn : MESSAGES.projectSettingsOff,
        { ephemeral: true },
      )
    },
  })

  return [show, set, clear, project]
}
