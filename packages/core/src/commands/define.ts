import type { z } from 'zod'

import type { CommandSpec } from './spec.js'

export function defineCommand<A extends z.ZodObject>(spec: CommandSpec<A>): CommandSpec {
  return spec
}
