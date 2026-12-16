import { z } from 'zod'

const MAX_COMMAND_LENGTH = 80
const MAX_DETAIL_LENGTH = 80

const CommandInput = z.object({ command: z.string() })
const PathInput = z.object({ file_path: z.string() })
const PatternInput = z.object({ pattern: z.string() })
const QueryInput = z.object({ query: z.string() })
const UrlInput = z.object({ url: z.string() })
const TaskInput = z.object({ description: z.string() })

const truncate = (text: string, max: number): string => {
  const singleLine = text.replace(/\s+/g, ' ').trim()
  return singleLine.length > max ? `${singleLine.slice(0, max - 1)}…` : singleLine
}

export function summarizeTool(name: string, input: unknown): string {
  switch (name) {
    case 'Bash': {
      const parsed = CommandInput.safeParse(input)
      return parsed.success
        ? `🔧 $ ${truncate(parsed.data.command, MAX_COMMAND_LENGTH)}`
        : '🔧 Bash'
    }
    case 'Read': {
      const parsed = PathInput.safeParse(input)
      return parsed.success ? `📖 ${parsed.data.file_path}` : '📖 Read'
    }
    case 'Edit':
    case 'Write':
    case 'MultiEdit':
    case 'NotebookEdit': {
      const parsed = PathInput.safeParse(input)
      return parsed.success ? `✏️ ${parsed.data.file_path}` : `✏️ ${name}`
    }
    case 'Glob':
    case 'Grep': {
      const parsed = PatternInput.safeParse(input)
      return parsed.success
        ? `🔍 "${truncate(parsed.data.pattern, MAX_DETAIL_LENGTH)}"`
        : `🔍 ${name}`
    }
    case 'WebSearch': {
      const parsed = QueryInput.safeParse(input)
      return parsed.success
        ? `🌐 ${truncate(parsed.data.query, MAX_DETAIL_LENGTH)}`
        : '🌐 WebSearch'
    }
    case 'WebFetch': {
      const parsed = UrlInput.safeParse(input)
      return parsed.success ? `🌐 ${truncate(parsed.data.url, MAX_DETAIL_LENGTH)}` : '🌐 WebFetch'
    }
    case 'Task':
    case 'Agent': {
      const parsed = TaskInput.safeParse(input)
      return parsed.success
        ? `🤖 subagent：${truncate(parsed.data.description, MAX_DETAIL_LENGTH)}`
        : '🤖 subagent'
    }
    default:
      return summarizeOtherTool(name)
  }
}

function summarizeOtherTool(name: string): string {
  const mcp = /^mcp__(.+?)__(.+)$/.exec(name)
  if (mcp) return `🔌 ${mcp[1] ?? ''}/${mcp[2] ?? ''}`
  return `🔧 ${name}`
}
