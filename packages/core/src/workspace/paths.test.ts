import { describe, expect, it } from 'vitest'

import { isInside, resolveWorkspacePath } from './paths.js'

const links: Readonly<Record<string, string>> = {
  '/home/bot/projects': '/home/bot/projects',
  '/home/bot/projects/app': '/home/bot/projects/app',
  '/home/bot/projects/escape': '/etc',
  '/srv/link-root': '/home/bot/projects',
}

const realpath = (path: string): Promise<string> => {
  const target = links[path]
  return target ? Promise.resolve(target) : Promise.reject(new Error(`ENOENT: ${path}`))
}

describe('resolveWorkspacePath', () => {
  it('accepts directories inside a root', async () => {
    expect(
      await resolveWorkspacePath('/home/bot/projects/app', ['/home/bot/projects'], realpath),
    ).toEqual({
      ok: true,
      value: '/home/bot/projects/app',
    })
  })

  it('accepts the root itself and roots that are symlinks', async () => {
    expect(
      (await resolveWorkspacePath('/home/bot/projects', ['/srv/link-root'], realpath)).ok,
    ).toBe(true)
  })

  it('rejects symlinks that point outside every root', async () => {
    expect(
      await resolveWorkspacePath('/home/bot/projects/escape', ['/home/bot/projects'], realpath),
    ).toEqual({
      ok: false,
      error: 'outside_roots',
    })
  })

  it('rejects relative and missing paths', async () => {
    expect(await resolveWorkspacePath('projects/app', ['/home/bot/projects'], realpath)).toEqual({
      ok: false,
      error: 'not_absolute',
    })
    expect(await resolveWorkspacePath('/nope', ['/home/bot/projects'], realpath)).toEqual({
      ok: false,
      error: 'not_found',
    })
  })
})

describe('isInside', () => {
  it('does not treat sibling prefixes as inside', () => {
    expect(isInside('/home/bot/projects-old', '/home/bot/projects')).toBe(false)
    expect(isInside('/home/bot/projects/a/b', '/home/bot/projects')).toBe(true)
  })
})
