import { describe, expect, it } from 'vitest'
import { decodeSlackText, escapeSlackText, toSlackMrkdwn } from './mrkdwn.js'

describe('escapeSlackText', () => {
  it('escapes control characters so no mention or broadcast can form', () => {
    expect(escapeSlackText('a & b <!channel> <@U1> <!here|here>')).toBe(
      'a &amp; b &lt;!channel&gt; &lt;@U1&gt; &lt;!here|here&gt;',
    )
  })

  it('breaks plain mass mentions', () => {
    expect(escapeSlackText('hi @channel and @Here, @everyone!')).toBe(
      'hi @​channel and @​Here, @​everyone!',
    )
    expect(escapeSlackText('mail me@channels.dev')).toBe('mail me@channels.dev')
  })
})

describe('toSlackMrkdwn', () => {
  it('converts bold, strike and links', () => {
    expect(toSlackMrkdwn('**bold** and ~~gone~~ see [docs](https://x.dev/a?b=1&c=2)')).toBe(
      '*bold* and ~gone~ see <https://x.dev/a?b=1&amp;c=2|docs>',
    )
  })

  it('links bare URLs without swallowing trailing punctuation', () => {
    expect(toSlackMrkdwn('see https://x.dev/a?b=1&c=2. Or (https://y.dev/p).')).toBe(
      'see <https://x.dev/a?b=1&amp;c=2>. Or (<https://y.dev/p>).',
    )
  })

  it('turns headings into bold lines', () => {
    expect(toSlackMrkdwn('## Plan\ntext')).toBe('*Plan*\ntext')
  })

  it('leaves code untouched apart from escaping', () => {
    expect(toSlackMrkdwn('use `**x** <y>` here')).toBe('use `**x** &lt;y&gt;` here')
    expect(toSlackMrkdwn('```ts\nconst a = **b** && <c>\n```\n**ok**')).toBe(
      '```ts\nconst a = **b** &amp;&amp; &lt;c&gt;\n```\n*ok*',
    )
  })

  it('escapes model-written mentions and broadcasts', () => {
    expect(toSlackMrkdwn('**<!channel>** ping @here [x](https://a.dev)')).toBe(
      '*&lt;!channel&gt;* ping @​here <https://a.dev|x>',
    )
  })

  it('does not treat non-http links or lone stars as markup', () => {
    expect(toSlackMrkdwn('[a](javascript:alert) 2 * 3 ** 4')).toBe(
      '[a](javascript:alert) 2 * 3 ** 4',
    )
  })
})

describe('decodeSlackText', () => {
  it('turns entities into readable text', () => {
    expect(decodeSlackText('<@U1> <!here> <!subteam^S1|@devs> <https://a.dev|site> &amp;lt;')).toBe(
      '@U1 @here @devs https://a.dev &lt;',
    )
  })
})
