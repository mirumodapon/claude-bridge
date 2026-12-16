import { systemClock } from '@repo/core'

const startedAt = new Date(systemClock.now()).toISOString()
process.stdout.write(`claude-chat-bridge skeleton started at ${startedAt}\n`)
