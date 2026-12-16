import { describe, expect, it } from 'vitest'
import { escapeHtml, markdownToTelegramHtml } from './markdown-html.js'

describe('markdownToTelegramHtml', () => {
  it('escapes HTML special characters in plain text', () => {
    expect(markdownToTelegramHtml('a < b && c > d')).toBe('a &lt; b &amp;&amp; c &gt; d')
  })

  it('renders bold, italic, strikethrough and inline code', () => {
    expect(markdownToTelegramHtml('**bold** *it* ~~gone~~ `x < y`')).toBe(
      '<b>bold</b> <i>it</i> <s>gone</s> <code>x &lt; y</code>',
    )
  })

  it('leaves Markdown inside inline code alone', () => {
    expect(markdownToTelegramHtml('`**not bold**`')).toBe('<code>**not bold**</code>')
  })

  it('nests inline styles inside bold text', () => {
    expect(markdownToTelegramHtml('**see `a.ts` now**')).toBe('<b>see <code>a.ts</code> now</b>')
  })

  it('keeps unmatched or ambiguous markers as typed', () => {
    expect(markdownToTelegramHtml('2 * 3 * 4')).toBe('2 * 3 * 4')
    expect(markdownToTelegramHtml('snake_case_name and **open')).toBe('snake_case_name and **open')
    expect(markdownToTelegramHtml('a*b*c')).toBe('a*b*c')
  })

  it('renders http and Telegram user links and escapes their attributes', () => {
    expect(markdownToTelegramHtml('[docs](https://x.dev/?a=1&b="2")')).toBe(
      '<a href="https://x.dev/?a=1&amp;b=&quot;2&quot;">docs</a>',
    )
    expect(markdownToTelegramHtml('[小明](tg://user?id=42)')).toBe(
      '<a href="tg://user?id=42">小明</a>',
    )
  })

  it('shows links with other schemes as text', () => {
    expect(markdownToTelegramHtml('[x](javascript:alert)')).toBe('[x](javascript:alert)')
  })

  it('renders fenced code blocks with and without a language', () => {
    expect(markdownToTelegramHtml('```ts\nconst a = 1 < 2\n```\n```\nplain\n```')).toBe(
      '<pre><code class="language-ts">const a = 1 &lt; 2</code></pre>\n<pre>plain</pre>',
    )
  })

  it('does not touch Markdown inside code blocks', () => {
    expect(markdownToTelegramHtml('```\n**x** `y`\n```')).toBe('<pre>**x** `y`</pre>')
  })

  it('closes a code block that is still streaming in', () => {
    expect(markdownToTelegramHtml('text\n```py\nprint(1)')).toBe(
      'text\n<pre><code class="language-py">print(1)</code></pre>',
    )
  })

  it('turns headings into bold lines and bullets into dots', () => {
    expect(markdownToTelegramHtml('## Title **x**\n- one\n  * two')).toBe(
      '<b>Title <b>x</b></b>\n• one\n  • two',
    )
  })
})

describe('escapeHtml', () => {
  it('escapes only the characters Telegram requires', () => {
    expect(escapeHtml(`<a href="x">&'</a>`)).toBe(`&lt;a href="x"&gt;&amp;'&lt;/a&gt;`)
  })
})
