import { TestLogger } from '@repo/core'
import { LogLevel } from '@slack/bolt'
import { describe, expect, it } from 'vitest'
import { BoltLoggerAdapter, redactTokens } from './bolt-logger.js'

describe('redactTokens', () => {
  it('removes bot, user and app tokens', () => {
    expect(redactTokens('a xoxb-123-456-abc b xapp-1-A0-9-ff c xoxp-9 d')).toBe(
      'a [redacted] b [redacted] c [redacted] d',
    )
  })
})

describe('BoltLoggerAdapter', () => {
  it('forwards each level with the logger name and joined, redacted parts', () => {
    const logger = new TestLogger()
    const adapter = new BoltLoggerAdapter(logger)
    adapter.setName('socket-mode')

    adapter.debug('connecting', { attempt: 1 })
    adapter.info('token', 'xoxb-1-2-3')
    adapter.warn(new Error('xapp-1-2 rejected'))
    adapter.error('boom')

    expect(logger.entries.map((e) => e.level)).toEqual(['debug', 'info', 'warn', 'error'])
    expect(logger.entries[0]).toMatchObject({
      msg: 'connecting { attempt: 1 }',
      fields: { source: 'socket-mode' },
    })
    expect(logger.entries[1]?.msg).toBe('token [redacted]')
    expect(logger.entries[2]?.msg).toContain('[redacted] rejected')
    expect(logger.entries[2]?.msg).not.toContain('xapp-')
  })

  it('records the level bolt asks for', () => {
    const adapter = new BoltLoggerAdapter(new TestLogger())

    adapter.setLevel(LogLevel.DEBUG)

    expect(adapter.getLevel()).toBe(LogLevel.DEBUG)
  })
})
