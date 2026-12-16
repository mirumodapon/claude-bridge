import { describe, expect, it } from 'vitest'
import { toKeyboard } from './telegram-io.js'

describe('toKeyboard', () => {
  it('lays buttons out three per row and maps styles', () => {
    const keyboard = toKeyboard([
      { data: 'a:r:0', label: '允許', style: 'primary' },
      { data: 'a:r:1', label: '拒絕', style: 'danger' },
      { data: 'a:r:2', label: '略過', style: 'neutral' },
      { data: 'a:r:d', label: '看更多', style: 'neutral' },
    ])

    expect(keyboard).toEqual({
      inline_keyboard: [
        [
          { text: '允許', callback_data: 'a:r:0', style: 'primary' },
          { text: '拒絕', callback_data: 'a:r:1', style: 'danger' },
          { text: '略過', callback_data: 'a:r:2' },
        ],
        [{ text: '看更多', callback_data: 'a:r:d' }],
      ],
    })
  })

  it('removes the keyboard when there are no buttons', () => {
    expect(toKeyboard([])).toEqual({ inline_keyboard: [] })
  })
})
