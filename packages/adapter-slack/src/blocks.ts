import type { AskChoiceStyle } from '@repo/core'
import type { types } from '@slack/bolt'
import { chunkMarkdown } from './chunk.js'

export interface MessageButton {
  readonly actionId: string
  readonly label: string
  readonly style: AskChoiceStyle
}

/** What `chat.postMessage` / `chat.update` receive: notification text plus the visible blocks. */
export interface SlackMessagePayload {
  readonly text: string
  readonly blocks: types.KnownBlock[]
}

/** Slack's limit for a section block's text. */
export const SECTION_TEXT_LIMIT = 3000
const BUTTON_LABEL_LIMIT = 75
const BUTTONS_PER_BLOCK = 25
const EMPTY_SECTION_TEXT = ' '

/**
 * Lays out `mrkdwn` content as section blocks (split at Slack's 3000-char section limit) followed
 * by an actions block. Blocks are always sent so an edit replaces any previous buttons.
 */
export function toMessagePayload(
  content: string,
  buttons: readonly MessageButton[] = [],
): SlackMessagePayload {
  const pieces = chunkMarkdown(content, { maxLength: SECTION_TEXT_LIMIT })
  const sections = (pieces.length === 0 ? [EMPTY_SECTION_TEXT] : pieces).map(
    (text): types.SectionBlock => ({
      type: 'section',
      text: { type: 'mrkdwn', text, verbatim: true },
      expand: true,
    }),
  )
  return { text: content, blocks: [...sections, ...toActionBlocks(buttons)] }
}

function toActionBlocks(buttons: readonly MessageButton[]): types.ActionsBlock[] {
  const blocks: types.ActionsBlock[] = []
  for (let start = 0; start < buttons.length; start += BUTTONS_PER_BLOCK) {
    blocks.push({
      type: 'actions',
      elements: buttons.slice(start, start + BUTTONS_PER_BLOCK).map(toButton),
    })
  }
  return blocks
}

function toButton(button: MessageButton): types.Button {
  const label =
    button.label.length <= BUTTON_LABEL_LIMIT
      ? button.label
      : `${button.label.slice(0, BUTTON_LABEL_LIMIT - 1)}…`
  const element: types.Button = {
    type: 'button',
    action_id: button.actionId,
    text: { type: 'plain_text', text: label, emoji: true },
  }
  return button.style === 'neutral' ? element : { ...element, style: button.style }
}
