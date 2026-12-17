# ADR-0001: Write design docs with VitePress

- Status: Superseded by ADR-0002
- Date: 2026-12-16

## Context

At the start of the project, the requirements spec, technical design and implementation guidelines were three separate Markdown files meant to guide implementation, not to be version-controlled with the code. The repo still needed a place for design docs that evolve with the code, such as ADRs and the development guide.

## Decision

- The repo's `docs/` is a VitePress site (workspace package `@repo/docs`). All design docs that evolve with the code are written here
- The spec, technical design and implementation guidelines stay outside the repo and out of git
- Use the stable VitePress 1.x; evaluate upgrading once 2.0 is officially released

## Alternatives considered

- **A plain Markdown directory**: no extra dependencies, but no navigation, search or cross-linking
- **Putting the three documents in `docs/` as well**: conflicts with the requirement to keep them out of git

## Consequences

- The docs can be previewed locally with `pnpm docs:dev` and built into a static site with `pnpm docs:build`
- Adds `vitepress` as a dev dependency. Its bundled Vite version differs from the one vitest uses; both are installed separately and don't interfere
- Markdown is not run through oxfmt (`ignorePatterns` in `.oxfmtrc.json`), so tables keep their hand-written layout
