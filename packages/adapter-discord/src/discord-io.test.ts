import { MessageFlags } from 'discord.js'
import { describe, expect, it } from 'vitest'

import { toCreateOptions } from './discord-io.js'

describe('toCreateOptions', () => {
  it('turns off link previews on every message the bot sends', () => {
    expect(toCreateOptions({ content: 'see https://example.com', mentionUserIds: [] }).flags).toBe(
      MessageFlags.SuppressEmbeds,
    )
    expect(toCreateOptions({ content: 'x', mentionUserIds: [], replyToMessageId: '1' }).flags).toBe(
      MessageFlags.SuppressEmbeds,
    )
  })
})
