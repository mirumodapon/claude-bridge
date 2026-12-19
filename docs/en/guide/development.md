# Development setup and commands

## Requirements

| Tool | Version |
|---|---|
| Node.js | 26 LTS or later |
| pnpm | 12 (pinned by `packageManager` in the root `package.json`) |

```sh
pnpm install
```

## Common commands

| Command | Purpose |
|---|---|
| `pnpm check` | Formatting, lint, type checking and tests. Must pass before you commit |
| `pnpm dev` | Watches the source, rebuilds and restarts the bot automatically (rolldown watch + `node --watch`) |
| `pnpm build` | Bundles `apps/bot` with rolldown; `@repo/*` packages are bundled straight from source |
| `pnpm fmt` | Formats with oxfmt |
| `pnpm lint:fix` | Auto-fixes with oxlint |
| `pnpm docs:dev` | Previews this documentation site locally |
| `pnpm docs:build` | Builds the documentation site |

## Layout

```
apps/bot/            Composition layer: reads config, builds adapters, starts up
packages/core/       Platform-independent core: interfaces, Session, commands, access control
packages/adapter-*/  Adapters for each chat platform
packages/config/     zod schema for the configuration
packages/db/         SQLite and migrations
docs/                This documentation site (VitePress)
```

Internal packages expose their API only through their own `src/index.ts`. Dependency direction is enforced by oxlint's `no-restricted-imports`.

## Code style

- No `;` at the end of statements
- Multi-line objects, arrays and parameter lists always end with a trailing `,`
- oxfmt handles all of this; no manual formatting needed

## Dependency updates

`renovate.json` in the repo root configures [Renovate](https://docs.renovatebot.com/). Once the [Renovate GitHub App](https://github.com/apps/renovate) is installed on the GitHub repo, it opens PRs that update dependencies:

- PRs open before 9 a.m. on Mondays (Taipei time); `pnpm-lock.yaml` is also refreshed once a week
- A new version must be at least 3 days old before it's picked up, which skips releases that get pulled or turn out broken
- It updates the `catalog` in `pnpm-workspace.yaml`, `packageManager` in `package.json`, the `Dockerfile` and GitHub Actions
- The pnpm version installed in the `Dockerfile` is updated together with `packageManager`
- Related packages share one PR: oxlint/oxfmt/oxlint-tsgolint, all GitHub Actions, and Node.js with `@types/node` for major versions
- Nothing is merged automatically; run `pnpm check` locally before merging

The **Dependency Dashboard** issue in the repo lists every PR and its status.

## Documentation site

The docs live in `docs/` and are written with VitePress. They come in two languages: Traditional Chinese (`docs/`) and English (`docs/en/`), with the same file structure on both sides. When you change the docs, update both languages.

```sh
pnpm docs:dev                          # local preview
pnpm docs:build                        # build to docs/.vitepress/dist
pnpm docs:build --base /claude-bot/    # set the deployment subpath
```

### Deploying to GitHub Pages

`.github/workflows/docs.yml` builds and publishes the site automatically whenever `docs/` changes on `main`. The site's subpath is `/claude-bot/`. Before the first run, go to **Settings → Pages → Build and deployment** in the GitHub repo and set **Source** to **GitHub Actions**. You can also run **Deploy docs** manually from the **Actions** tab.

The subpath must match the GitHub Pages URL, which is `https://<account>.github.io/<repo name>/`. If your repo isn't named `claude-bot`, change `--base` in the workflow.
