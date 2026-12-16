import { isAbsolute, join, relative, resolve } from 'node:path'

/** Claude Code names a directory's project folder by replacing every non-alphanumeric with `-`. */
export const projectFolderName = (cwd: string): string => cwd.replaceAll(/[^a-zA-Z0-9]/g, '-')

/** `~/.claude/projects/<cwd>`: the directory's transcripts. */
export const projectDirFor = (claudeDir: string, cwd: string): string =>
  join(claudeDir, 'projects', projectFolderName(cwd))

/** `~/.claude/projects/<cwd>/memory`: the directory's auto-memory, shared with the CLI. */
export const memoryDirFor = (claudeDir: string, cwd: string): string =>
  join(projectDirFor(claudeDir, cwd), 'memory')

export const isInside = (path: string, dir: string): boolean => {
  const rel = relative(dir, resolve(path))
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

/** File tools and the input field that names the file or directory they touch. */
const FILE_TOOL_PATHS: Readonly<Record<string, string>> = {
  Read: 'file_path',
  Write: 'file_path',
  Edit: 'file_path',
  MultiEdit: 'file_path',
  Glob: 'path',
  Grep: 'path',
}

/** File tools a chat-only channel gets when memory is on, limited to the memory directory. */
export const MEMORY_TOOLS: readonly string[] = ['Read', 'Write', 'Edit', 'Glob', 'Grep']

export type MemoryAccess = 'memory' | 'elsewhere' | 'not_a_file_tool'

/** Whether a tool call works on the memory directory, on some other path, or is no file tool. */
export function memoryAccess(
  toolName: string,
  input: Readonly<Record<string, unknown>>,
  memoryDir: string,
): MemoryAccess {
  const field = FILE_TOOL_PATHS[toolName]
  if (field === undefined) return 'not_a_file_tool'
  const path = input[field]
  if (typeof path !== 'string' || path === '' || !isAbsolute(path)) return 'elsewhere'
  return isInside(path, memoryDir) ? 'memory' : 'elsewhere'
}
