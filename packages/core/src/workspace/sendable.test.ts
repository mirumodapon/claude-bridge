import { describe, expect, it } from 'vitest'

import { assertSendable, type SendableFs } from './sendable.js'

const files: Readonly<Record<string, number>> = {
  '/work/app/report.pdf': 1000,
  '/work/app/.env': 10,
  '/work/app/big.bin': 50_000_000,
  '/srv/bot/data/bridge.db': 1000,
  '/srv/bot/data/inbox/discord_g1_c1/1-a.txt': 10,
  '/srv/bot/config.yaml': 100,
}
const links: Readonly<Record<string, string>> = { '/work/app/db-link': '/srv/bot/data/bridge.db' }
const dirs = new Set(['/work/app', '/srv/bot/data', '/srv/bot/data/inbox'])

const fs: SendableFs = {
  realpath: (path) => {
    const target = links[path] ?? path
    return target in files || dirs.has(target)
      ? Promise.resolve(target)
      : Promise.reject(new Error('ENOENT'))
  },
  stat: (path) => Promise.resolve({ isFile: () => path in files, size: files[path] ?? 0 }),
}

const policy = {
  dataDir: '/srv/bot/data',
  inboxDir: '/srv/bot/data/inbox',
  configPath: '/srv/bot/config.yaml',
  maxBytes: 25 * 1024 * 1024,
}

const check = (path: string) => assertSendable(path, policy, fs)

describe('assertSendable', () => {
  it('allows ordinary workspace files and inbox files', async () => {
    expect(await check('/work/app/report.pdf')).toEqual({ ok: true, value: '/work/app/report.pdf' })
    expect((await check('/srv/bot/data/inbox/discord_g1_c1/1-a.txt')).ok).toBe(true)
  })

  it('refuses the database, the config file, env files and links to them', async () => {
    for (const path of [
      '/srv/bot/data/bridge.db',
      '/srv/bot/config.yaml',
      '/work/app/.env',
      '/work/app/db-link',
    ]) {
      expect(await check(path)).toEqual({ ok: false, error: 'forbidden' })
    }
  })

  it('refuses missing files, directories and files over the limit', async () => {
    expect(await check('/nope')).toEqual({ ok: false, error: 'not_found' })
    expect(await check('/work/app')).toEqual({ ok: false, error: 'not_a_file' })
    expect(await check('/work/app/big.bin')).toEqual({ ok: false, error: 'too_large' })
  })
})
