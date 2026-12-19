import { MessageFlags } from 'discord.js'
import { describe, expect, it } from 'vitest'

import { previewFlags, toCreateOptions } from './discord-io.js'

describe('toCreateOptions', () => {
  it('lets links unfurl when previews are on', () => {
    expect(
      toCreateOptions({ content: 'https://example.com', mentionUserIds: [] }, true).flags,
    ).toEqual([])
  })

  it('suppresses link previews when they are off', () => {
    expect(
      toCreateOptions({ content: 'x', mentionUserIds: [], replyToMessageId: '1' }, false).flags,
    ).toEqual([MessageFlags.SuppressEmbeds])
  })
})

describe('previewFlags', () => {
  it('adds the suppress flag only when previews are off', () => {
    expect(previewFlags(true)).toEqual([])
    expect(previewFlags(false)).toEqual([MessageFlags.SuppressEmbeds])
  })
})
