import { describe, expect, it } from 'vitest'
import {
  type ToolLine,
  formatCost,
  formatDuration,
  layoutMessages,
  renderHeader,
} from './live-view.js'

describe('renderHeader', () => {
  it('shows the status and only the five most recent tools', () => {
    const tools = Array.from({ length: 7 }, (_, i): ToolLine => ({
      id: `t${i}`,
      summary: `tool ${i}`,
      state: i === 6 ? 'running' : 'ok',
    }))

    const header = renderHeader({ status: '⏳ 思考中…', tools, text: '' })

    expect(header.split('\n')).toEqual([
      '⏳ 思考中…',
      '✅ tool 2',
      '✅ tool 3',
      '✅ tool 4',
      '✅ tool 5',
      '⏳ tool 6',
    ])
  })
})

describe('layoutMessages', () => {
  it('puts the header and text on the first message', () => {
    const messages = layoutMessages(
      { status: 'S', tools: [], text: 'hello' },
      { maxLength: 100, headerMaxLength: 20 },
    )

    expect(messages).toEqual(['S\n\nhello'])
  })

  it('shows only the header when there is no text yet', () => {
    const messages = layoutMessages(
      { status: 'S', tools: [], text: '' },
      { maxLength: 100, headerMaxLength: 20 },
    )

    expect(messages).toEqual(['S'])
  })

  it('keeps every message within the limit when text overflows', () => {
    const messages = layoutMessages(
      { status: 'S'.repeat(50), tools: [], text: 'word '.repeat(100) },
      { maxLength: 100, headerMaxLength: 20 },
    )

    expect(messages.length).toBeGreaterThan(5)
    expect(messages.every((message) => message.length <= 100)).toBe(true)
    expect(messages[0]?.startsWith('S'.repeat(19))).toBe(true)
  })
})

describe('slack safety', () => {
  it('escapes tool summaries and converts the text to mrkdwn', () => {
    const messages = layoutMessages(
      {
        status: '⏳ 思考中…',
        tools: [{ id: 't', summary: '$ echo <!channel> && ls', state: 'ok' }],
        text: '**done** <@U1>',
      },
      { maxLength: 500, headerMaxLength: 100 },
    )

    expect(messages).toEqual([
      '⏳ 思考中…\n✅ $ echo &lt;!channel&gt; &amp;&amp; ls\n\n*done* &lt;@U1&gt;',
    ])
  })
})

describe('formatting', () => {
  it('formats durations in seconds and minutes', () => {
    expect(formatDuration(42_400)).toBe('42 秒')
    expect(formatDuration(125_000)).toBe('2 分 5 秒')
  })

  it('formats cost with two decimals and omits it when unknown', () => {
    expect(formatCost(0.1234)).toBe('$0.12')
    expect(formatCost(undefined)).toBeNull()
  })
})
