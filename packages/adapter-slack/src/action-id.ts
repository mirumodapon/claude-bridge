import { AppError, type TurnActionKind } from '@repo/core'
import { z } from 'zod'

export type AskButtonAction =
  | { readonly kind: 'choice'; readonly requestId: string; readonly choiceId: string }
  | { readonly kind: 'detail'; readonly requestId: string }

export interface TurnButtonAction {
  readonly kind: TurnActionKind
  readonly turnId: string
}

/** Slack allows 255; staying far below keeps ids readable in logs. */
const MAX_ACTION_ID_LENGTH = 150
const CHOICE_ACTION_ID = /^ask:([\w-]{1,64}):([\w.-]{1,64})$/
const DETAIL_ACTION_ID = /^askdetail:([\w-]{1,64})$/
const TURN_ACTION_ID = /^turn:(retry|stop):([\w-]{1,64})$/

/** Matches every action id this adapter emits; used to register the bolt listener. */
export const ACTION_ID_PATTERN: RegExp = /^(?:ask|askdetail|turn):/

const ChoiceSchema = z.tuple([z.string(), z.string().min(1), z.string().min(1)])
const DetailSchema = z.tuple([z.string(), z.string().min(1)])
const TurnSchema = z.tuple([z.string(), z.enum(['retry', 'stop']), z.string().min(1)])

export function formatChoiceActionId(requestId: string, choiceId: string): string {
  return checked(`ask:${requestId}:${choiceId}`, (id) => parseAskActionId(id) !== null)
}

export function formatDetailActionId(requestId: string): string {
  return checked(`askdetail:${requestId}`, (id) => parseAskActionId(id) !== null)
}

export function formatTurnActionId(kind: TurnActionKind, turnId: string): string {
  return checked(`turn:${kind}:${turnId}`, (id) => parseTurnActionId(id) !== null)
}

export function parseAskActionId(actionId: string): AskButtonAction | null {
  const choice = ChoiceSchema.safeParse(CHOICE_ACTION_ID.exec(actionId)?.slice(0, 3))
  if (choice.success) {
    const [, requestId, choiceId] = choice.data
    return { kind: 'choice', requestId, choiceId }
  }
  const detail = DetailSchema.safeParse(DETAIL_ACTION_ID.exec(actionId)?.slice(0, 2))
  if (detail.success) return { kind: 'detail', requestId: detail.data[1] }
  return null
}

export function parseTurnActionId(actionId: string): TurnButtonAction | null {
  const turn = TurnSchema.safeParse(TURN_ACTION_ID.exec(actionId)?.slice(0, 3))
  if (!turn.success) return null
  const [, kind, turnId] = turn.data
  return { kind, turnId }
}

function checked(actionId: string, isValid: (id: string) => boolean): string {
  if (actionId.length > MAX_ACTION_ID_LENGTH || !isValid(actionId)) {
    throw new AppError('INVALID_STATE', 'button action id is not representable', {
      cause: actionId,
    })
  }
  return actionId
}
