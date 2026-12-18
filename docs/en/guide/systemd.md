# Running with systemd

Without Docker, you can register the bot as a systemd service so it starts at boot and restarts if it crashes.

Running it under a **dedicated account** is recommended. The install script creates a system user, `claude-bridge`, and both the bot and Claude run as that user. The database, Claude Code's transcripts and memory, and every file Claude edits belong to that account, and Claude can't touch anything else in your home directory.

If you just want the bot to stay up on your own computer, you can [run it under your own account](#running-under-your-own-account) instead.

## Installing

You need Linux with systemd, an account that can use `sudo`, and node 26 or later with pnpm (install them as in [Getting started](./getting-started#_1-prepare-your-environment); nvm works too). Installing git is also recommended, because Claude Code's tools use it.

Run the script from the repository as **your own user**, not with `sudo`. It asks for your `sudo` password for the steps that need root:

```sh
deploy/systemd/install.sh
```

The script:

1. Builds the program with your node and pnpm (`pnpm build` plus `pnpm deploy --prod`)
2. Creates the system user `claude-bridge`, with `/var/lib/claude-bridge` as its home and no login shell
3. Copies the program and your current node to `/opt/claude-bridge`, owned by root, so the bot can't modify itself
4. Creates the data directory `/var/lib/claude-bridge`, owned by `claude-bridge`
5. Creates the settings directory `/etc/claude-bridge`, which `claude-bridge` can read but not change
6. Checks that `claude-bridge` can use the `chatSandboxDir` and `workspaceRoots` directories in `config.yaml`
7. Installs `/etc/systemd/system/claude-bridge.service` and enables it at boot

On the first install, the script creates `config.yaml` and `.env` from the examples and doesn't start the service yet. Fill in the settings, then start it:

```sh
sudoedit /etc/claude-bridge/config.yaml   # owners: your <platform>:<userId>
sudoedit /etc/claude-bridge/.env          # bot tokens, and how Claude signs in (next section)
sudo systemctl start claude-bridge
journalctl -u claude-bridge -f            # done once the platforms connect
```

See [Configuration](./configuration) for the settings. In the generated file, `chatSandboxDir` and `workspaceRoots` already point to `/var/lib/claude-bridge/chat-sandbox` and `/var/lib/claude-bridge/projects`.

### Script options

| Option | Purpose |
|---|---|
| `--config <file>` | Use an existing `config.yaml` as the initial settings (ignored once installed) |
| `--env <file>` | Use an existing `.env` as the initial settings (ignored once installed) |
| `--data <dir>` | Copy an existing data directory (`bridge.db`) to keep channel settings, sessions and cost records. Ignored when a database is already installed |
| `--no-start` | Install without starting or restarting the service |

## How Claude signs in

`claude-bridge` is a new account and doesn't have your Claude Code login. Pick one:

| Method | How |
|---|---|
| API key (billed by usage) | Create one in the [Claude Console](https://platform.claude.com/) and set `ANTHROPIC_API_KEY=sk-ant-...` in `/etc/claude-bridge/.env` |
| Claude account (subscription usage) | On a computer with Claude Code, run `claude setup-token` and sign in. It prints a token; set `CLAUDE_CODE_OAUTH_TOKEN=...` in `/etc/claude-bridge/.env` |
| Sign in as `claude-bridge` | Run the command below to open Claude Code, sign in with `/login`, then quit. The login is stored in `/var/lib/claude-bridge/.claude` |

```sh
sudo -u claude-bridge -H sh -c 'cd && exec /opt/claude-bridge/app/node_modules/.pnpm/node_modules/@anthropic-ai/claude-agent-sdk-linux-*/claude'
```

Changes to `.env` take effect after `sudo systemctl restart claude-bridge`.

## Workspaces

Claude can only work in directories `claude-bridge` can read and write. A directory given to `/coffee cwd set` has to be under `workspaceRoots` and usable by that account.

The simplest option is to keep projects in `/var/lib/claude-bridge/projects`:

```sh
sudo -u claude-bridge git clone https://github.com/you/app.git /var/lib/claude-bridge/projects/app
```

To let Claude work on projects in your home directory, for example `/home/you/projects`, grant `claude-bridge` access:

```sh
sudo setfacl -m u:claude-bridge:x /home/you   # pass through your home without listing it
sudo setfacl -R -m u:claude-bridge:rwX -m d:u:claude-bridge:rwX /home/you/projects
```

Then add the directory to `workspaceRoots` in `/etc/claude-bridge/config.yaml` and restart. Files Claude creates there are owned by `claude-bridge`.

The service sets `ProtectSystem=full`, so `/usr`, `/boot` and `/etc` are read-only to the bot and can't hold a workspace.

## Moving from a local run to the service

If you ran the bot under your own account with `pnpm start`, you can bring the settings and data along:

1. Stop the bot
2. In the repository, run:

   ```sh
   deploy/systemd/install.sh --config config.yaml --env .env --data data
   ```

3. If the script warns `claude-bridge cannot use ...`, `config.yaml` still points into your home directory. Run `sudoedit /etc/claude-bridge/config.yaml`, set `chatSandboxDir` to `/var/lib/claude-bridge/chat-sandbox`, and handle `workspaceRoots` as in [Workspaces](#workspaces)
4. Set up the login as in [How Claude signs in](#how-claude-signs-in), then `sudo systemctl restart claude-bridge`

Channel settings, user lists and cost records carry over. Claude Code's transcripts live in your own `~/.claude` and don't move, so each channel's next message starts a new conversation.

## Day-to-day

| Task | Command |
|---|---|
| Check status | `systemctl status claude-bridge` |
| Follow the log | `journalctl -u claude-bridge -f` |
| Restart (after changing settings) | `sudo systemctl restart claude-bridge` |
| Stop | `sudo systemctl stop claude-bridge` |
| Change settings | `sudoedit /etc/claude-bridge/config.yaml`, `sudoedit /etc/claude-bridge/.env` |
| Update to a new version | `git pull`, then run `deploy/systemd/install.sh` again |

Running the install script again replaces only the program in `/opt/claude-bridge` and the unit file. It leaves `/etc/claude-bridge` and `/var/lib/claude-bridge` alone and restarts the service at the end.

| Location | Contents | Owner |
|---|---|---|
| `/opt/claude-bridge` | The program and node | root |
| `/etc/claude-bridge` | `config.yaml`, `.env` | root (readable by the `claude-bridge` group) |
| `/var/lib/claude-bridge/data` | The database | `claude-bridge` |
| `/var/lib/claude-bridge/.claude` | Claude Code's transcripts, memory and login | `claude-bridge` |
| `/var/lib/claude-bridge/chat-sandbox`, `projects` | The chat-only working directory and the default project directory | `claude-bridge` |

## Uninstalling

```sh
sudo systemctl disable --now claude-bridge
sudo rm /etc/systemd/system/claude-bridge.service
sudo systemctl daemon-reload
sudo rm -rf /opt/claude-bridge
# Also delete settings and data (cannot be undone):
sudo rm -rf /etc/claude-bridge /var/lib/claude-bridge
sudo userdel claude-bridge
```

## Running under your own account

If you'd rather not create an account, use a systemd user service. The bot runs as you, uses your Claude Code login, and can work in your projects directly.

1. Follow [Getting started](./getting-started) to make sure `pnpm start` works, then stop it with `Ctrl+C`
2. Find the full path to node:

   ```sh
   which node
   ```

3. Create `~/.config/systemd/user/claude-bridge.service`, replacing both paths with yours:

   ```ini
   [Unit]
   Description=Claude Chat Bridge
   After=network-online.target

   [Service]
   WorkingDirectory=/home/you/claude-chat-bridge
   ExecStart=/home/you/.nvm/versions/node/v26.0.0/bin/node --env-file=.env --enable-source-maps apps/bot/dist/index.js
   Restart=on-failure
   RestartSec=5
   KillSignal=SIGTERM
   TimeoutStopSec=50

   [Install]
   WantedBy=default.target
   ```

4. Enable and start it:

   ```sh
   systemctl --user daemon-reload
   systemctl --user enable --now claude-bridge
   loginctl enable-linger "$USER"   # keep running after you log out
   ```

| Task | Command |
|---|---|
| Check status | `systemctl --user status claude-bridge` |
| Follow the log | `journalctl --user -u claude-bridge -f` |
| Restart | `systemctl --user restart claude-bridge` |
| Stop | `systemctl --user stop claude-bridge` |

To update, rebuild as in [Operations](./operations#updating-to-a-new-version), then restart.
