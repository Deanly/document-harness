---
name: harness-issue
description: Issue a numbered initiative, project, task, or QA document through the issuance bridge. Use when the user asks to create, issue, or number a task/project/initiative/QA document, or when standard or governed work needs a task before it starts (문서 발급, task 발급, project 생성, 추진안 발급, 번호 문서).
---

# Harness Issue

Use when work needs a numbered document. Light-tier work needs none (`docs/guide/process-tiers.md`).

## Steps

1. Confirm the tier and the parent: a task needs a project whose initiative lineage passes `docs/lib/initiative-authority.mjs`; a project needs an active, approved initiative. Never infer a default `I0001`/`P0001`.
2. Never issue an `initiative` or `project` without the person's explicit approval. Initiative issuance also needs an exact human issuance-approval ref.
3. Issue through `./docs/bin/issue-doc-bridge.sh` from a clean issuer worktree whose `main` equals latest `origin/main`, with an immutable code baseline. With `orchestrator.numbering.mode: provisional`, use its provisional/finalize flow instead.
4. Fill the template: lock the goal in Goal Inventory with Goal IDs, scope, out of scope, and acceptance. Keep frontmatter and first-screen bullets in sync.
5. Run `./docs/bin/verify --changed`.

## Stop And Ask

- Missing, stale, unapproved, or conflicting policy, guideline, or initiative authority.
- The request changes an initiative's scope or needs a new initiative or project.

## References

- `docs/README.md` (document types and issuing rules), `docs/guide/project-cutting-and-execution.md`
- `docs/guide/initiative-governance.md`
