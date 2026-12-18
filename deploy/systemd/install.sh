#!/usr/bin/env bash
# Installs or updates Claude Chat Bridge as a systemd service that runs as its
# own user. Run it from a checkout of the repository as your normal user; it
# asks for sudo for the steps that need root. See docs/guide/systemd.md.
#
#   deploy/systemd/install.sh [--config FILE] [--env FILE] [--data DIR] [--no-start]
#
# Running it again updates the program and keeps the settings and data.

set -euo pipefail

readonly SERVICE=claude-bridge
readonly SERVICE_USER=claude-bridge
readonly PREFIX=/opt/claude-bridge
readonly CONFIG_DIR=/etc/claude-bridge
readonly STATE_DIR=/var/lib/claude-bridge
readonly UNIT_PATH=/etc/systemd/system/${SERVICE}.service
readonly EXAMPLE_OWNER=123456789012345678

usage() {
  sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'
  cat <<'EOF'

Options:
  --config FILE  Use FILE as the first config.yaml (ignored when one is installed)
  --env FILE     Use FILE as the first .env (ignored when one is installed)
  --data DIR     Copy an existing data directory (bridge.db) when none is installed;
                 stop the bot that uses it first
  --no-start     Install without starting or restarting the service
EOF
}

say() { printf '\033[1m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[33mwarning:\033[0m %s\n' "$*" >&2; }
die() {
  printf '\033[31merror:\033[0m %s\n' "$*" >&2
  exit 1
}

config_src=''
env_src=''
data_src=''
start=true
while (($# > 0)); do
  case $1 in
    --config) config_src=${2:?--config needs a file}; shift 2 ;;
    --env) env_src=${2:?--env needs a file}; shift 2 ;;
    --data) data_src=${2:?--data needs a directory}; shift 2 ;;
    --no-start) start=false; shift ;;
    -h | --help) usage; exit 0 ;;
    *) usage >&2; die "unknown option: $1" ;;
  esac
done

repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
[[ -f $repo/pnpm-workspace.yaml ]] || die "run this script from the repository ($repo)"
[[ -z $config_src || -f $config_src ]] || die "no such file: $config_src"
[[ -z $env_src || -f $env_src ]] || die "no such file: $env_src"
[[ -z $data_src || -d $data_src ]] || die "no such directory: $data_src"
# Resolve before changing directory.
[[ -n $config_src ]] && config_src=$(realpath "$config_src")
[[ -n $env_src ]] && env_src=$(realpath "$env_src")
[[ -n $data_src ]] && data_src=$(realpath "$data_src")

command -v systemctl >/dev/null || die 'systemd is required'
command -v node >/dev/null || die 'node is not on PATH (with nvm: source ~/.nvm/nvm.sh first)'
command -v pnpm >/dev/null || die 'pnpm is not on PATH'
command -v git >/dev/null || warn "git is not installed; Claude Code's tools expect it"

if ((EUID == 0)); then
  as_root() { "$@"; }
else
  command -v sudo >/dev/null || die 'sudo is required'
  as_root() { sudo "$@"; }
fi
as_service() { as_root setpriv --reuid="$SERVICE_USER" --regid="$SERVICE_USER" --init-groups "$@"; }

node_bin=$(readlink -f "$(command -v node)")
node_major=$("$node_bin" -p 'process.versions.node.split(".")[0]')
((node_major >= 26)) || die "node 26 or later is required (found $("$node_bin" --version))"

# 1. Build as the current user: nvm, pnpm and the checkout live in your home.
say 'Building'
# Staged inside the checkout: the bundled Claude Code binary is too big for some /tmp.
mkdir -p "$repo/node_modules/.cache"
stage=$(mktemp -d "$repo/node_modules/.cache/claude-bridge-deploy.XXXXXX")
trap 'rm -rf "$stage"' EXIT
(
  cd "$repo"
  pnpm install --frozen-lockfile
  pnpm build
  pnpm --filter @repo/bot deploy --prod "$stage/app"
) >"$stage/build.log" 2>&1 || {
  cat "$stage/build.log" >&2
  die 'the build failed'
}
chmod -R u=rwX,go=rX "$stage/app"

say 'Asking for sudo'
as_root true

# 2. The service user, with its home in the state directory.
if id "$SERVICE_USER" >/dev/null 2>&1; then
  say "User $SERVICE_USER exists"
else
  say "Creating user $SERVICE_USER"
  as_root useradd --system --user-group --home-dir "$STATE_DIR" --create-home \
    --shell /usr/sbin/nologin --comment 'Claude Chat Bridge' "$SERVICE_USER"
fi

# 3. Program: owned by root so the bot cannot change itself.
say "Installing the program in $PREFIX"
as_root install -d -m 755 "$PREFIX" "$PREFIX/bin"
as_root install -m 755 "$node_bin" "$PREFIX/bin/node.new"
as_root mv -f "$PREFIX/bin/node.new" "$PREFIX/bin/node"
as_root rm -rf "$PREFIX/app.new" "$PREFIX/app.old"
as_root cp -a "$stage/app" "$PREFIX/app.new"
as_root chown -R root:root "$PREFIX/app.new"
if as_root test -d "$PREFIX/app"; then as_root mv "$PREFIX/app" "$PREFIX/app.old"; fi
as_root mv "$PREFIX/app.new" "$PREFIX/app"
as_root rm -rf "$PREFIX/app.old"

# 4. Data: everything the bot writes lives here, owned by the service user.
say "Preparing $STATE_DIR"
as_root install -d -m 750 -o "$SERVICE_USER" -g "$SERVICE_USER" \
  "$STATE_DIR" "$STATE_DIR/data" "$STATE_DIR/chat-sandbox" "$STATE_DIR/projects"
if [[ -n $data_src ]]; then
  if as_root test -e "$STATE_DIR/data/bridge.db"; then
    warn "$STATE_DIR/data already has a database; --data ignored"
  else
    say "Copying $data_src"
    as_root cp -a "$data_src/." "$STATE_DIR/data/"
    as_root chown -R "$SERVICE_USER:$SERVICE_USER" "$STATE_DIR/data"
  fi
fi

# 5. Settings: readable by the service user, writable only by root.
say "Preparing $CONFIG_DIR"
as_root install -d -m 750 -o root -g "$SERVICE_USER" "$CONFIG_DIR"
fresh_config=false
if as_root test -e "$CONFIG_DIR/config.yaml"; then
  [[ -z $config_src ]] || warn "$CONFIG_DIR/config.yaml exists; --config ignored"
elif [[ -n $config_src ]]; then
  as_root install -m 640 -o root -g "$SERVICE_USER" "$config_src" "$CONFIG_DIR/config.yaml"
else
  fresh_config=true
  sed -e "s|/home/bot/projects|$STATE_DIR/projects|" \
    -e "s|/home/bot/chat-sandbox|$STATE_DIR/chat-sandbox|" \
    "$repo/config.example.yaml" >"$stage/config.yaml"
  as_root install -m 640 -o root -g "$SERVICE_USER" "$stage/config.yaml" "$CONFIG_DIR/config.yaml"
fi
fresh_env=false
if as_root test -e "$CONFIG_DIR/.env"; then
  [[ -z $env_src ]] || warn "$CONFIG_DIR/.env exists; --env ignored"
elif [[ -n $env_src ]]; then
  as_root install -m 640 -o root -g "$SERVICE_USER" "$env_src" "$CONFIG_DIR/.env"
else
  fresh_env=true
  as_root install -m 640 -o root -g "$SERVICE_USER" "$repo/.env.example" "$CONFIG_DIR/.env"
fi

# 6. Check that the service user can reach the directories config.yaml names.
say 'Checking the directories in config.yaml'
dirs=$(as_service env HOME="$STATE_DIR" "$PREFIX/bin/node" -e "
  const { readFileSync } = require('node:fs')
  const { parse } = require('$PREFIX/app/node_modules/yaml')
  const config = parse(readFileSync('$CONFIG_DIR/config.yaml', 'utf8')) ?? {}
  for (const dir of [config.chatSandboxDir, ...(config.workspaceRoots ?? [])]) {
    if (typeof dir === 'string') console.log(dir)
  }
") || die "the service user cannot read $CONFIG_DIR/config.yaml"
unreachable=0
while IFS= read -r dir; do
  [[ -n $dir ]] || continue
  if ! as_service test -d "$dir" -a -r "$dir" -a -w "$dir" -a -x "$dir"; then
    warn "$SERVICE_USER cannot use $dir (see \"Workspaces\" in docs/guide/systemd.md)"
    unreachable=1
  fi
done <<<"$dirs"

# 7. The unit.
say "Installing $UNIT_PATH"
as_root install -m 644 "$repo/deploy/systemd/claude-bridge.service" "$UNIT_PATH"
as_root systemctl daemon-reload
as_root systemctl enable "$SERVICE" >/dev/null 2>&1

needs_edit=false
if $fresh_config || as_root grep -q "$EXAMPLE_OWNER" "$CONFIG_DIR/config.yaml"; then needs_edit=true; fi
if $fresh_env; then needs_edit=true; fi

if ! $start; then
  say 'Installed; not started (--no-start)'
elif $needs_edit; then
  say 'Installed; fill in the settings before starting'
  cat <<EOF

  sudoedit $CONFIG_DIR/config.yaml   # owners: your <platform>:<userId>
  sudoedit $CONFIG_DIR/.env          # bot tokens, and how Claude signs in
  sudo systemctl start $SERVICE

EOF
else
  say "Restarting $SERVICE"
  as_root systemctl restart "$SERVICE"
  sleep 3
  if as_root systemctl is-active --quiet "$SERVICE"; then
    say "$SERVICE is running"
  else
    as_root journalctl -u "$SERVICE" -n 30 --no-pager >&2 || true
    die "$SERVICE did not stay up; see journalctl -u $SERVICE"
  fi
fi
((unreachable == 0)) || warn 'fix the directories above, or Claude cannot work there'
echo "Logs: journalctl -u $SERVICE -f"
