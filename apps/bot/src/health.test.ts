import type { HealthReport } from '@repo/core'
import { describe, expect, it } from 'vitest'

import { handleHealthRequest } from './health.js'

const report = (ok: boolean): HealthReport => ({
  ok,
  adapters: [{ platform: 'discord', status: ok ? 'connected' : 'connecting' }],
  warmSessions: 1,
  runningTurns: 0,
  waitingSessions: 0,
  paused: false,
})

const call = (method: string, url: string, ok = true) => {
  const res = { status: 0, body: '' }
  handleHealthRequest(
    { method, url },
    {
      writeHead: (status: number) => {
        res.status = status
      },
      end: (body?: string) => {
        res.body = body ?? ''
      },
    },
    () => report(ok),
  )
  return res
}

describe('handleHealthRequest', () => {
  it('answers 200 with the report when healthy', () => {
    const res = call('GET', '/healthz')

    expect(res.status).toBe(200)
    expect(JSON.parse(res.body)).toMatchObject({ ok: true, warmSessions: 1 })
  })

  it('answers 503 when an adapter is not connected', () => {
    expect(call('GET', '/healthz', false).status).toBe(503)
  })

  it('answers 404 for anything else', () => {
    expect(call('POST', '/healthz').status).toBe(404)
    expect(call('GET', '/').status).toBe(404)
  })
})
