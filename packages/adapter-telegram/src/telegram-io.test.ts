import { describe, expect, it } from 'vitest'

import { previewOptions } from './telegram-io.js'

describe('previewOptions', () => {
  it('leaves previews to Telegram when they are on', () => {
    expect(previewOptions(true)).toEqual({})
  })

  it('turns previews off when they are off', () => {
    expect(previewOptions(false)).toEqual({ link_preview_options: { is_disabled: true } })
  })
})
