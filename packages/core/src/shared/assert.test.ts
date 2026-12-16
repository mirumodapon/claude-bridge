import { describe, expect, it } from 'vitest'

import { assertNever } from './assert.js'

type Shape = { readonly kind: 'circle' } | { readonly kind: 'square' }

function describeShape(shape: Shape): string {
  switch (shape.kind) {
    case 'circle':
      return 'round'
    case 'square':
      return 'angular'
    default:
      return assertNever(shape)
  }
}

describe('assertNever', () => {
  it('throws with the unexpected value when data escapes the type system', () => {
    const corrupted: Shape = JSON.parse('{"kind":"triangle"}')

    const act = (): string => describeShape(corrupted)

    expect(act).toThrow('Unexpected value: {"kind":"triangle"}')
  })
})
