import { z } from 'zod'

import type { StoredPlatform } from './types.js'

export const StoredPlatformSchema: z.ZodType<StoredPlatform> = z.enum([
  'discord',
  'slack',
  'telegram',
])
export const StringListSchema: z.ZodType<readonly string[]> = z.array(z.string())

/** Throws when the stored value is corrupt; rows are only written by this package. */
export function parseColumn<T>(schema: z.ZodType<T>, value: unknown, location: string): T {
  const result = schema.safeParse(value)
  if (!result.success) {
    throw new Error(`corrupt value in ${location}: ${z.prettifyError(result.error)}`)
  }
  return result.data
}

/** Throws when the stored JSON is malformed or does not match `schema`. */
export function parseJsonColumn<T>(schema: z.ZodType<T>, raw: string, location: string): T {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch (error) {
    throw new Error(`corrupt JSON in ${location}`, { cause: error })
  }
  return parseColumn(schema, value, location)
}
