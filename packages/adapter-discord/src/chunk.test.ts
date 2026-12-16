import { describe, expect, it } from 'vitest'
import { chunkMarkdown } from './chunk.js'

const LIMIT = { maxLength: 40 }

describe('chunkMarkdown', () => {
  it('returns no chunks for empty or blank text', () => {
    expect(chunkMarkdown('', LIMIT)).toEqual([])
    expect(chunkMarkdown('  \n\n ', LIMIT)).toEqual([])
  })

  it('keeps text that fits as a single chunk', () => {
    const chunks = chunkMarkdown('hello world', LIMIT)

    expect(chunks).toEqual(['hello world'])
  })

  it('prefers a paragraph break over a newline', () => {
    const text = 'first paragraph\n\nsecond line\nthird line here ok'

    const chunks = chunkMarkdown(text, LIMIT)

    expect(chunks).toEqual(['first paragraph', 'second line\nthird line here ok'])
  })

  it('falls back to a newline when there is no paragraph break', () => {
    const text = 'line one is here\nline two is here\nline three is here'

    const chunks = chunkMarkdown(text, LIMIT)

    expect(chunks).toEqual(['line one is here\nline two is here', 'line three is here'])
  })

  it('falls back to a space when the text is a single line', () => {
    const text = 'alpha beta gamma delta epsilon zeta eta theta'

    const chunks = chunkMarkdown(text, LIMIT)

    expect(chunks).toEqual(['alpha beta gamma delta epsilon zeta', 'eta theta'])
  })

  it('hard cuts a very long word', () => {
    const text = 'x'.repeat(100)

    const chunks = chunkMarkdown(text, LIMIT)

    expect(chunks.join('')).toBe(text)
    expect(chunks.every((chunk) => chunk.length <= LIMIT.maxLength)).toBe(true)
  })

  it('closes and reopens a code fence with its language', () => {
    const code = Array.from({ length: 12 }, (_, i) => `const v${i} = ${i}`).join('\n')
    const text = `intro\n\n\`\`\`ts\n${code}\n\`\`\`\n\noutro`

    const chunks = chunkMarkdown(text, { maxLength: 80 })

    expect(chunks.length).toBeGreaterThan(1)
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(80)
      expect(chunk.match(/```/g)?.length ?? 0).toSatisfy((n: number) => n % 2 === 0)
    }
    expect(chunks[1]?.startsWith('```ts\n')).toBe(true)
    expect(chunks.at(-1)?.endsWith('outro')).toBe(true)
    const rejoined = chunks.join('\n').replaceAll(/\n```\n```ts/g, '')
    for (let i = 0; i < 12; i += 1) expect(rejoined).toContain(`const v${i} = ${i}`)
  })

  it('keeps longer fence markers when closing', () => {
    const text = `\`\`\`\`md\n${'word '.repeat(30)}\n\`\`\`\``

    const chunks = chunkMarkdown(text, LIMIT)

    expect(chunks[0]?.endsWith('\n````')).toBe(true)
    expect(chunks[1]?.startsWith('````md\n')).toBe(true)
    expect(chunks.every((chunk) => chunk.length <= LIMIT.maxLength)).toBe(true)
  })

  it('splits a very long single line inside a code block', () => {
    const text = `\`\`\`\n${'y'.repeat(200)}\n\`\`\``

    const chunks = chunkMarkdown(text, LIMIT)

    expect(chunks.every((chunk) => chunk.length <= LIMIT.maxLength)).toBe(true)
    expect(chunks.every((chunk) => chunk.startsWith('```') && chunk.endsWith('```'))).toBe(true)
    expect(chunks.join('').replaceAll(/[`\n]/g, '')).toBe('y'.repeat(200))
  })

  it('applies a smaller limit to the first chunk', () => {
    const text = 'aaaa bbbb cccc dddd eeee ffff gggg hhhh'

    const chunks = chunkMarkdown(text, { maxLength: 40, firstMaxLength: 15 })

    expect(chunks[0]?.length).toBeLessThanOrEqual(15)
    expect(chunks.join(' ')).toBe(text)
  })
})
