import { describe, expect, it } from 'vitest'

import { sanitizeFileName, sessionDirName } from './file-store.js'

describe('sanitizeFileName', () => {
  it('removes path separators, brackets and line breaks', () => {
    expect(sanitizeFileName('../../etc/passwd')).toBe('_.._etc_passwd')
    expect(sanitizeFileName('a]\r\nb;c[1].txt')).toBe('a___b_c_1_.txt')
  })

  it('never returns an empty or hidden name', () => {
    expect(sanitizeFileName('...')).toBe('file')
    expect(sanitizeFileName('.env')).toBe('env')
  })
})

describe('sessionDirName', () => {
  it('flattens the session key into one directory name', () => {
    expect(sessionDirName('discord:g1:c1')).toBe('discord_g1_c1')
  })
})
