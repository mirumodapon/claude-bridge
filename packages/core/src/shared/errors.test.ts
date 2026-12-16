import { describe, expect, it } from 'vitest'

import { AppError } from './errors.js'

describe('AppError', () => {
  it('keeps the code, user message and cause', () => {
    const cause = new Error('socket hang up')

    const error = new AppError('PLATFORM_API', 'failed to send message', {
      userMessage: '訊息送出失敗',
      cause,
    })

    expect(error).toBeInstanceOf(Error)
    expect(error.name).toBe('AppError')
    expect(error.code).toBe('PLATFORM_API')
    expect(error.message).toBe('failed to send message')
    expect(error.userMessage).toBe('訊息送出失敗')
    expect(error.cause).toBe(cause)
  })

  it('leaves the user message undefined when not given', () => {
    const error = new AppError('TIMEOUT', 'timed out')

    expect(error.userMessage).toBeUndefined()
  })
})
