import { describe, expect, it } from 'vitest'
import { toMessagePayload } from './blocks.js'

describe('toMessagePayload', () => {
  it('renders content as an expanded mrkdwn section', () => {
    expect(toMessagePayload('*hi*')).toEqual({
      text: '*hi*',
      blocks: [
        { type: 'section', text: { type: 'mrkdwn', text: '*hi*', verbatim: true }, expand: true },
      ],
    })
  })

  it('adds buttons with Slack styles, omitting neutral', () => {
    const payload = toMessagePayload('q', [
      { actionId: 'ask:r:allow', label: '允許', style: 'primary' },
      { actionId: 'ask:r:deny', label: '拒絕', style: 'danger' },
      { actionId: 'askdetail:r', label: '看更多', style: 'neutral' },
    ])

    expect(payload.blocks[1]).toEqual({
      type: 'actions',
      elements: [
        {
          type: 'button',
          action_id: 'ask:r:allow',
          text: { type: 'plain_text', text: '允許', emoji: true },
          style: 'primary',
        },
        {
          type: 'button',
          action_id: 'ask:r:deny',
          text: { type: 'plain_text', text: '拒絕', emoji: true },
          style: 'danger',
        },
        {
          type: 'button',
          action_id: 'askdetail:r',
          text: { type: 'plain_text', text: '看更多', emoji: true },
        },
      ],
    })
  })

  it('splits long content over several sections within the limit', () => {
    const content = 'paragraph text '.repeat(200).trim().replaceAll('. ', '.\n\n')
    const payload = toMessagePayload(`${content}\n\n${content}`)

    const sections = payload.blocks.filter((block) => block.type === 'section')
    expect(sections.length).toBeGreaterThan(1)
    for (const block of sections) {
      expect(block.type === 'section' && (block.text?.text.length ?? 0) <= 3000).toBe(true)
    }
  })

  it('truncates long button labels', () => {
    const payload = toMessagePayload('q', [
      { actionId: 'a', label: 'x'.repeat(100), style: 'neutral' },
    ])
    const actions = payload.blocks[1]
    const label =
      actions?.type === 'actions' && actions.elements[0]?.type === 'button'
        ? actions.elements[0].text.text
        : ''
    expect(label).toHaveLength(75)
  })

  it('never sends an empty section', () => {
    expect(toMessagePayload('').blocks).toEqual([
      { type: 'section', text: { type: 'mrkdwn', text: ' ', verbatim: true }, expand: true },
    ])
  })
})
