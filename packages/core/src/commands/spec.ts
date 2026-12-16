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

/** A set of related subcommands, e.g. `/coffee session list|assign|delete`. */
export interface CommandGroup {
  readonly name: string
  readonly description: string
}

/**
 * One command. Every command is a subcommand of the root (`/coffee new`), optionally inside a
 * group (`/coffee session assign`): the two levels Discord allows under one slash command.
 */
export interface CommandSpec<A extends z.ZodObject = z.ZodObject> {
  readonly name: string
  readonly description: string
  readonly group?: CommandGroup
  readonly args: A
  readonly level: PermissionLevel
  handler(ctx: CommandContext, args: z.infer<A>): Promise<void>
}

/** The single top-level command every platform registers. */
export interface CommandRoot {
  readonly name: string
  readonly description: string
}

export interface CommandSet {
  readonly root: CommandRoot
  readonly commands: readonly CommandSpec[]
}

/** `session assign` for a grouped command, `new` otherwise. */
export const commandPath = (spec: Pick<CommandSpec, 'name' | 'group'>): string =>
  spec.group ? `${spec.group.name} ${spec.name}` : spec.name

export interface CommandInvocation {
  readonly ref: ConversationRef
  /** The group the user named, if any. */
  readonly group?: string
  /** The command within the root or group; empty when the user named only the root or group. */
  readonly name: string
  readonly rawArgs: Readonly<Record<string, unknown>>
  readonly user: UserRef
  reply(text: string, opts?: ReplyOptions): Promise<void>
}
