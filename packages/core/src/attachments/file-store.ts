import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { Clock } from '../shared/clock.js'
import type { AttachmentStore } from './prepare.js'

const MAX_NAME_LENGTH = 100
const UNSAFE_NAME_CHARS = /[[\]\r\n;/\\:*?"<>|\0]/g

/** Strips characters that could break paths or prompts (tech §5.8). */
export function sanitizeFileName(name: string): string {
  const cleaned = name.replace(UNSAFE_NAME_CHARS, '_').replace(/^\.+/, '').trim()
  return (cleaned || 'file').slice(0, MAX_NAME_LENGTH)
}

export const sessionDirName = (sessionKey: string): string => sessionKey.replace(/[^\w.-]/g, '_')

/** Stores files under `{inboxDir}/{sessionKey}/` (tech §5.8). */
export function createFileAttachmentStore(inboxDir: string, clock: Clock): AttachmentStore {
  return {
    async save(sessionKey, name, data) {
      const dir = join(inboxDir, sessionDirName(sessionKey))
      await mkdir(dir, { recursive: true, mode: 0o700 })
      const path = join(dir, `${clock.now()}-${sanitizeFileName(name)}`)
      await writeFile(path, data, { mode: 0o600 })
      return path
    },
  }
}
