import { basename } from 'node:path'

import { err, ok, type Result } from '../shared/result.js'
import { isInside, type RealPath } from './paths.js'

export interface SendableFs {
  readonly realpath: RealPath
  readonly stat: (path: string) => Promise<{ isFile(): boolean; readonly size: number }>
}

export interface SendablePolicy {
  readonly dataDir: string
  readonly inboxDir: string
  readonly configPath: string
  readonly maxBytes: number
}

export type NotSendable = 'not_found' | 'not_a_file' | 'too_large' | 'forbidden'

const SECRET_NAMES = /^(\.env(\..*)?|.*\.(pem|key)|id_(rsa|ed25519|ecdsa)(\.pub)?)$/i

async function realOrNull(fs: SendableFs, path: string): Promise<string | null> {
  try {
    return await fs.realpath(path)
  } catch {
    return null
  }
}

/**
 * Claude may send files back to the chat, but never the bot's own config, database or
 * secrets (spec F-9.4, tech §10.5). Checks the resolved path, so symlinks cannot sneak through.
 */
export async function assertSendable(
  path: string,
  policy: SendablePolicy,
  fs: SendableFs,
): Promise<Result<string, NotSendable>> {
  const real = await realOrNull(fs, path)
  if (!real) return err('not_found')
  const info = await fs.stat(real)
  if (!info.isFile()) return err('not_a_file')
  if (info.size > policy.maxBytes) return err('too_large')
  if (SECRET_NAMES.test(basename(real))) return err('forbidden')
  const [dataDir, inboxDir, configPath] = await Promise.all([
    realOrNull(fs, policy.dataDir),
    realOrNull(fs, policy.inboxDir),
    realOrNull(fs, policy.configPath),
  ])
  if (configPath && real === configPath) return err('forbidden')
  if (dataDir && isInside(real, dataDir) && !(inboxDir && isInside(real, inboxDir))) {
    return err('forbidden')
  }
  return ok(real)
}
