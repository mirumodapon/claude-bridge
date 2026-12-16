import { getTableConfig } from 'drizzle-orm/sqlite-core'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { TABLES } from './schema.js'
import { openTestConnection } from './test-connection.js'

const ColumnInfoSchema = z.array(
  z.object({
    name: z.string(),
    type: z.string(),
    notnull: z.number(),
    pk: z.number(),
    dflt_value: z.string().nullable(),
  }),
)

const IndexListSchema = z.array(z.object({ name: z.string(), origin: z.string() }))

describe('drizzle schema', () => {
  it('covers exactly the tables created by the migrations', () => {
    const { sqlite } = openTestConnection()

    const migrated = sqlite
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`)
      .pluck()
      .all()

    expect(TABLES.map((table) => getTableConfig(table).name).toSorted()).toEqual(migrated)
  })

  it.each(TABLES.map((table) => [getTableConfig(table).name, table] as const))(
    'matches the migrated columns and indexes of %s',
    (name, table) => {
      const { sqlite } = openTestConnection()
      const config = getTableConfig(table)

      const migratedColumns = ColumnInfoSchema.parse(sqlite.pragma(`table_info(${name})`)).map(
        (column) => ({
          name: column.name,
          type: column.type.toLowerCase(),
          notNull: column.notnull === 1,
          primary: column.pk === 1,
          hasDefault: column.dflt_value !== null,
        }),
      )
      const drizzleColumns = config.columns.map((column) => ({
        name: column.name,
        type: column.getSQLType().toLowerCase(),
        notNull: column.notNull,
        primary: column.primary,
        hasDefault: column.default !== undefined,
      }))
      const migratedIndexes = IndexListSchema.parse(sqlite.pragma(`index_list(${name})`))
        .filter((entry) => entry.origin === 'c')
        .map((entry) => entry.name)
        .toSorted()
      const drizzleIndexes = config.indexes.map((entry) => entry.config.name).toSorted()

      expect(drizzleColumns).toEqual(migratedColumns)
      expect(drizzleIndexes).toEqual(migratedIndexes)
    },
  )
})
