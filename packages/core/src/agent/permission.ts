import type { AskChoice, AskPrompt } from '../platform.js'
import { summarizeTool } from './tool-summary.js'

export type PermissionChoice = 'allow' | 'allow_session' | 'deny'

export const PERMISSION_CHOICES: readonly AskChoice[] = [
  { id: 'allow', label: '允許', style: 'primary' },
  { id: 'allow_session', label: '這個 session 都允許', style: 'neutral' },
  { id: 'deny', label: '拒絕', style: 'danger' },
]

const MAX_DETAIL_LENGTH = 3500

export const DENIED_BY_USER = 'The user denied this action.'
export const DENIED_TIMEOUT =
  'Nobody answered the permission prompt in time, so the action was denied.'
export const DENIED_NO_TURN = 'There is no active chat turn to ask for permission.'

/**
 * Granularity of "allow for this session": Bash is matched by its first word
 * (`Bash(npm:*)`), every other tool by name (tech §7).
 */
export function permissionRuleFor(
  toolName: string,
  input: Readonly<Record<string, unknown>>,
): string {
  if (toolName !== 'Bash') return toolName
  const command = typeof input['command'] === 'string' ? input['command'].trim() : ''
  const firstWord = command.split(/\s+/)[0] ?? ''
  return firstWord ? `Bash(${firstWord}:*)` : 'Bash'
}

export function isPermissionChoice(id: string): id is PermissionChoice {
  return PERMISSION_CHOICES.some((choice) => choice.id === id)
}

export function buildPermissionPrompt(
  toolName: string,
  input: Readonly<Record<string, unknown>>,
  approvers: readonly string[],
): AskPrompt {
  const detail = JSON.stringify(input, null, 2)
  return {
    title: `🔐 Claude 想要使用 ${toolName}`,
    body: summarizeTool(toolName, input),
    detail: detail.length > MAX_DETAIL_LENGTH ? `${detail.slice(0, MAX_DETAIL_LENGTH)}\n…` : detail,
    choices: PERMISSION_CHOICES,
    allowedUserIds: approvers,
  }
}
