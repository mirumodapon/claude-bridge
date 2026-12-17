import { describe, expect, it } from 'vitest'

import { createTaskRepository } from './tasks.js'
import { openTestConnection } from './test-connection.js'
import type { TaskRecord } from './types.js'

const task = (overrides: Partial<TaskRecord> = {}): TaskRecord => ({
  id: 'a1b2c3',
  scopeKey: 'discord:g1:c1',
  ref: { platform: 'discord', spaceId: 'g1', channelId: 'c1' },
  kind: 'schedule',
  cron: '0 9 * * *',
  prompt: '整理今天的新聞',
  createdBy: 'discord:u1',
  createdAt: 1_000,
  nextRunAt: 5_000,
  lastRunAt: null,
  ...overrides,
})

describe('TaskRepository', () => {
  it('stores, updates and deletes tasks', () => {
    const tasks = createTaskRepository(openTestConnection().db)

    tasks.upsert(task())
    tasks.upsert(task({ nextRunAt: 9_000, lastRunAt: 5_000 }))

    expect(tasks.get('a1b2c3')).toEqual(task({ nextRunAt: 9_000, lastRunAt: 5_000 }))
    expect(tasks.delete('a1b2c3')).toBe(true)
    expect(tasks.delete('a1b2c3')).toBe(false)
  })

  it('lists a scope by creation and finds due tasks, skipping paused ones', () => {
    const tasks = createTaskRepository(openTestConnection().db)
    tasks.upsert(task({ id: 'late', createdAt: 3, nextRunAt: 8_000 }))
    tasks.upsert(task({ id: 'soon', createdAt: 2, nextRunAt: 4_000, kind: 'reminder', cron: null }))
    tasks.upsert(task({ id: 'paused', createdAt: 1, nextRunAt: null }))
    tasks.upsert(task({ id: 'other', scopeKey: 'discord:g1:c2', nextRunAt: 1_000 }))

    expect(tasks.listByScope('discord:g1:c1').map((t) => t.id)).toEqual(['paused', 'soon', 'late'])
    expect(tasks.due(8_000).map((t) => t.id)).toEqual(['other', 'soon', 'late'])
  })
})
