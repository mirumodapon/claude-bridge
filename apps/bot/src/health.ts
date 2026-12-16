import { createServer, type IncomingMessage } from 'node:http'

import type { HealthReport, Logger } from '@repo/core'

const HTTP_OK = 200
const HTTP_UNAVAILABLE = 503
const HTTP_NOT_FOUND = 404

export interface HealthResponse {
  writeHead(status: number, headers?: Record<string, string>): unknown
  end(body?: string): unknown
}

export function handleHealthRequest(
  req: Pick<IncomingMessage, 'method' | 'url'>,
  res: HealthResponse,
  report: () => HealthReport,
): void {
  if (req.method !== 'GET' || req.url !== '/healthz') {
    res.writeHead(HTTP_NOT_FOUND, { 'content-type': 'text/plain' })
    res.end('not found\n')
    return
  }
  const body = report()
  res.writeHead(body.ok ? HTTP_OK : HTTP_UNAVAILABLE, { 'content-type': 'application/json' })
  res.end(`${JSON.stringify(body)}\n`)
}

/** Serves GET /healthz (tech §14); resolves once listening. */
export async function startHealthServer(
  port: number,
  report: () => HealthReport,
  logger: Logger,
): Promise<AsyncDisposable> {
  const server = createServer((req, res) => {
    try {
      handleHealthRequest(req, res, report)
    } catch (error) {
      logger.error({ err: error }, 'health check failed')
      res.writeHead(HTTP_UNAVAILABLE)
      res.end()
    }
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, () => resolve())
  })
  logger.info({ port }, 'health check listening')
  return {
    [Symbol.asyncDispose]: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve())
      }),
  }
}
