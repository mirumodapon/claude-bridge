import { describe, expect, it } from 'vitest'

import { createLogger } from './logger.js'

const capture = () => {
  const lines: string[] = []
  const logger = createLogger('debug', {
    write(line: string) {
      lines.push(line)
    },
  })
  return { logger, records: (): unknown[] => lines.map((line) => JSON.parse(line)) }
}

describe('createLogger', () => {
  it('redacts tokens and secrets, including nested ones', () => {
    const { logger, records } = capture()

    logger.info({ token: 'abc', config: { secrets: { anthropicApiKey: 'k' } } }, 'boot')

    expect(records()[0]).toMatchObject({ token: '[redacted]', config: { secrets: '[redacted]' } })
  })

  it('keeps child bindings and serialises errors under err', () => {
    const { logger, records } = capture()

    logger.child({ sessionKey: 'discord:g1:c1' }).error({ err: new Error('boom') }, 'failed')

    expect(records()[0]).toMatchObject({
      sessionKey: 'discord:g1:c1',
      err: { type: 'Error', message: 'boom' },
      msg: 'failed',
    })
  })

  it('drops records below the configured level', () => {
    const lines: string[] = []
    const logger = createLogger('warn', {
      write(line: string) {
        lines.push(line)
      },
    })

    logger.info({}, 'quiet')

    expect(lines).toHaveLength(0)
  })
})
