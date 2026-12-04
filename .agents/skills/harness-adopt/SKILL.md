---
name: harness-adopt
description: Install, migrate, or upgrade document-harness in a repository with an ownership-aware plan before any write. Use when the user asks to initialize, adopt, migrate, upgrade, verify, or roll back the harness (하네스 도입, 초기화, 이관, 업그레이드, 설치 검증, 롤백).
---

# Harness Adopt

Use for initialize, migrate, upgrade, verify, and rollback of the harness itself. This skill adds no authority; `docs/ADOPT.md` is the contract.

## Steps

1. Read `docs/ADOPT.md`. Treat a mature repository as a no-write migration plan first.
2. Plan: `./docs/bin/harness-adopt plan --target <repo> --profile core,governance --output <plan.json>`. Add `view` only when people want the optional Board.
3. Show the person the plan actions, especially `KEEP_PROJECT_OWNED` and conflicts. Project-owned files and dirty changes are preserved, never overwritten.
4. Apply only the reviewed plan: `./docs/bin/harness-adopt apply --plan <plan.json> --expect-plan-hash <sha256>`.
5. Verify: `./docs/bin/harness-adopt verify --target <repo>`, then `./docs/bin/verify --all` inside the target.
6. If `.claude/settings.json` or `.codex/hooks.json` already existed, merge the hook entries from `docs/_templates/hooks/` by hand and tell the person.

## Stop And Ask

- A plan status of `NEEDS_DECISION`, an ownership conflict, or a governance candidate that needs human review.
- Anything that would overwrite project-owned content.

## References

- `docs/ADOPT.md`, `docs/architecture/harness-adoption-plane.md`
- `docs/guide/repository-policy-extraction.md` for existing rules that become policy candidates
