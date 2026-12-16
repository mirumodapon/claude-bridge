import { isAbsolute, relative } from 'node:path'

import { err, ok, type Result } from '../shared/result.js'

export type RealPath = (path: string) => Promise<string>

export type WorkspacePathError = 'not_absolute' | 'not_found' | 'outside_roots'

export function isInside(child: string, parent: string): boolean {
  const rel = relative(parent, child)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

/** Resolves symlinks before checking the roots so a link cannot escape them (tech §12.3). */
export async function resolveWorkspacePath(
  input: string,
  roots: readonly string[],
  realpath: RealPath,
): Promise<Result<string, WorkspacePathError>> {
  if (!isAbsolute(input)) return err('not_absolute')
  let resolved: string
  try {
    resolved = await realpath(input)
  } catch {
    return err('not_found')
  }
  for (const root of roots) {
    try {
      if (isInside(resolved, await realpath(root))) return ok(resolved)
    } catch {
      // A missing root cannot contain anything.
    }
  }
  return err('outside_roots')
}
