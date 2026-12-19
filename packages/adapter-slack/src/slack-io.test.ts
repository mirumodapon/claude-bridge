import { describe, expect, it } from 'vitest'

import { unfurlOptions } from './slack-io.js'

describe('unfurlOptions', () => {
  it.each([true, false])('unfurls links and media only when previews are on (%s)', (isOn) => {
    expect(unfurlOptions(isOn)).toEqual({ unfurl_links: isOn, unfurl_media: isOn })
  })
})
