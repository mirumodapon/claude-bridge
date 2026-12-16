import { describe, expect, it } from 'vitest'

import { periodStarts } from './usage-command.js'

describe('periodStarts', () => {
  it('starts the week on Monday in local time', () => {
    const wednesday = new Date(2026, 11, 16, 15, 30).getTime()

    expect(periodStarts(wednesday)).toEqual({
      day: new Date(2026, 11, 16).getTime(),
      week: new Date(2026, 11, 14).getTime(),
      month: new Date(2026, 11, 1).getTime(),
    })
  })

  it('treats Sunday as the end of the week', () => {
    const sunday = new Date(2026, 11, 20, 9).getTime()

    expect(periodStarts(sunday).week).toBe(new Date(2026, 11, 14).getTime())
  })
})
