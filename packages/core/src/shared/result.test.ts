import { describe, expect, it } from 'vitest'

import { AppError } from './errors.js'
import { err, ok, type Result } from './result.js'

function parsePort(raw: string): Result<number> {
  const port = Number(raw)
  if (!Number.isInteger(port)) {
    return err(new AppError('CONFIG_INVALID', `invalid port: ${raw}`))
  }
  return ok(port)
}

describe('Result', () => {
  it('carries the value on success', () => {
    const result = parsePort('8080')

    expect(result).toEqual({ ok: true, value: 8080 })
  })

  it('carries the error on failure', () => {
    const result = parsePort('http')

    expect(result).toMatchObject({ ok: false, error: { code: 'CONFIG_INVALID' } })
  })
})
