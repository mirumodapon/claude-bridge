# Working directory and permissions

By default a channel is in **chat-only mode**: Claude can search the web and read web pages, but it can't touch files on your computer. Once you give the channel a **working directory**, Claude can read code, edit files, and run commands in that directory. It asks you in the chat before every risky action.

## Setting the working directory

Only the Owner can set a working directory, and it must be under `workspaceRoots` in `config.yaml`:

```yaml
workspaceRoots:
  - /home/you/projects
```

Run these in the channel:

| Command | Effect |
|---|---|
| `/coffee cwd set /home/you/projects/app` | Set the working directory (absolute path) |
| `/coffee cwd show` | Show the current setting |
| `/coffee cwd clear` | Clear it and go back to chat-only mode |
| `/coffee cwd project on` | Load the project's `CLAUDE.md` and `.claude/` settings |

- Symlinks are resolved to their real path before the check, so you can't use a symlink to escape `workspaceRoots`.
- After you set or clear the working directory, or toggle `cwd project`, the channel starts a new conversation (the environment Claude sees has changed).

::: warning Only turn on `cwd project` for projects you trust
A project's `.claude/` settings can define hooks (commands that run automatically). Turning on `cwd project` lets that project's settings run on the bot's machine.
:::

## Permission prompts

Reading files, searching code, and reading web pages need no approval. For actions like **editing files and running commands**, the bot first posts a permission prompt in the chat:

| Button | Effect |
|---|---|
| **允許** (Allow) | Allow this one time only |
| **這個 session 都允許** (Allow for this session) | Stop asking about the same kind of action; resets after `/coffee new` |
| **拒絕** (Deny) | Claude is told the action was denied and tries another approach |
| **看更多** (Show more) | Show the full command or change |

- "The same kind" means: for commands, the first word counts (allowing `npm test` allows every command starting with `npm`); for other tools, the whole tool counts.
- Only the person who started the turn, the channel's Admins, and the Owner can press the buttons.
- If nobody responds within 5 minutes, the action is denied automatically (`limits.permissionTimeoutMs`).

## Permission modes

`/coffee mode` decides whether Claude asks before acting:

| Mode | Who can set it | Behavior |
|---|---|---|
| `default` | User | Ask for each action as described above (default) |
| `plan` | User | Claude only proposes a plan and doesn't act |
| `acceptEdits` | Admin | File edits are allowed automatically; commands still need approval |
| `auto` | Admin | Claude Code's auto mode: Claude runs actions it judges safe and asks only about risky ones |
| `bypassPermissions` | Owner | Everything is allowed automatically. You must confirm once more when setting it, and every reply afterward shows a ⚠️ warning |

Switch with `/coffee mode plan`. `/coffee mode` with no argument shows the current mode. The default mode for new channels comes from `defaults.permissionMode` in `config.yaml`.

::: danger bypassPermissions
This mode lets Claude do anything in the working directory, including deleting files and running arbitrary commands. Use it only if you understand the risk and the working directory holds nothing important.
:::

## Which tools are available

| Mode | Tools | Setting |
|---|---|---|
| Chat-only | Web search, reading web pages; with memory on, also reading and writing [memory files](./sessions#memory) | `defaults.chatAllowedTools` |
| With a working directory | Reading and writing files, searching code, running commands, web search | `defaults.allowedTools` |

See [Configuration](./configuration#defaults-claude-code-defaults) for details.
