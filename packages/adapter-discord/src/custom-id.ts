import { AppError } from '@repo/core'
import { z } from 'zod'

export type AskButtonAction =
  | { readonly kind: 'choice'; readonly requestId: string; readonly choiceId: string }
  | { readonly kind: 'detail'; readonly requestId: string }

const MAX_CUSTOM_ID_LENGTH = 100
const CHOICE_CUSTOM_ID = /^ask:([\w-]{1,64}):([\w.-]{1,64})$/
const DETAIL_CUSTOM_ID = /^askdetail:([\w-]{1,64})$/

const ChoiceSchema = z.tuple([z.string(), z.string().min(1), z.string().min(1)])
const DetailSchema = z.tuple([z.string(), z.string().min(1)])

export function formatChoiceCustomId(requestId: string, choiceId: string): string {
  return checked(`ask:${requestId}:${choiceId}`)
}

export function formatDetailCustomId(requestId: string): string {
  return checked(`askdetail:${requestId}`)
}

export function parseAskCustomId(customId: string): AskButtonAction | null {
  const choice = ChoiceSchema.safeParse(CHOICE_CUSTOM_ID.exec(customId)?.slice(0, 3))
  if (choice.success) {
    const [, requestId, choiceId] = choice.data
    return { kind: 'choice', requestId, choiceId }
  }
  const detail = DetailSchema.safeParse(DETAIL_CUSTOM_ID.exec(customId)?.slice(0, 2))
  if (detail.success) return { kind: 'detail', requestId: detail.data[1] }
  return null
}

function checked(customId: string): string {
  if (customId.length > MAX_CUSTOM_ID_LENGTH || parseAskCustomId(customId) === null) {
    throw new AppError('INVALID_STATE', 'ask button id is not representable', {
      cause: customId,
    })
  }
  return customId
}
