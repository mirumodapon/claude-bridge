import type { z } from 'zod'

import type { ConversationRef, UserRef } from '../platform.js'

export type PermissionLevel = 'user' | 'admin' | 'owner'

export interface ReplyOptions {
  readonly ephemeral?: boolean
}

export interface CommandContext {
  readonly ref: ConversationRef
  readonly user: UserRef
  /** The caller's level in this conversation, already checked against the command's level. */
  readonly level: PermissionLevel
  reply(text: string, opts?: ReplyOptions): Promise<void>
}

export interface CommandSpec<A extends z.ZodObject = z.ZodObject> {
  readonly name: string
  readonly description: string
  readonly args: A
  readonly level: PermissionLevel
  handler(ctx: CommandContext, args: z.infer<A>): Promise<void>
}

export interface CommandInvocation {
  readonly ref: ConversationRef
  readonly name: string
  readonly rawArgs: Readonly<Record<string, unknown>>
  readonly user: UserRef
  reply(text: string, opts?: ReplyOptions): Promise<void>
}
