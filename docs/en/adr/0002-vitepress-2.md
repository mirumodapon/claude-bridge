# ADR-0002: Switch to VitePress 2.0

- Status: Accepted
- Date: 2026-12-16

## Context

ADR-0001 chose VitePress for design docs, starting with the stable 1.x and evaluating an upgrade once 2.0 was officially released. We later decided not to wait for the stable release and to adopt 2.0 right away.

## Decision

- The repo's `docs/` is a VitePress 2.0 site (workspace package `@repo/docs`). All design docs that evolve with the code are written here
- The spec, technical design and implementation guidelines stay outside the repo and out of git (carried over from ADR-0001)
- 2.0 is still in alpha, so the catalog pins an **exact version** (for example `2.0.0-alpha.21`). Upgrades go in their own commit, and `pnpm docs:build` must pass

## Alternatives considered

- **Stay on 1.x until 2.0 is stable**: the most stable option, but 1.x bundles Vite 5 and esbuild, duplicating the Vite 8 that vitest uses, and esbuild's install script needs an exception
- **Reference a `^2.0.0-alpha` range**: alphas may contain breaking changes, so automatic upgrades aren't appropriate

## Consequences

- VitePress and vitest share a single Vite 8, the dependency tree shrinks, and the `allowBuilds` exception for esbuild is no longer needed
- Alpha versions may have bugs or API changes. The docs site doesn't affect the bot itself, so if something breaks we can temporarily go back to 1.x
- Once 2.0 is officially released, switch the catalog to the stable version; no new ADR is needed
