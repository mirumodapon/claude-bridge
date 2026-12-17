# Architecture Decision Records (ADR)

An ADR (Architecture Decision Record) records an architectural decision with long-term impact.

- File name: `NNNN-<kebab-title>.md`. Numbers start at `0001`, increase in order and are never reused
- Accepted ADRs are not edited. When a decision changes, write a new ADR and set the old one's status to `Superseded by ADR-NNNN`
- In code, write only `// See ADR-NNNN.`; don't repeat the reasoning in comments
- When you add an ADR, write it in both languages (`docs/adr/` and `docs/en/adr/`) and add it to both sidebars in `.vitepress/config.ts`

## Template

```markdown
# ADR-NNNN: <title>

- Status: Proposed | Accepted | Superseded by ADR-XXXX
- Date: YYYY-MM-DD

## Context
## Decision
## Alternatives considered
## Consequences
```

## List

| No. | Title | Status |
|---|---|---|
| [0001](./0001-vitepress-design-docs) | Write design docs with VitePress | Superseded by ADR-0002 |
| [0002](./0002-vitepress-2) | Switch to VitePress 2.0 | Accepted |
| [0003](./0003-channel-sessions) | One session per channel | Accepted |
