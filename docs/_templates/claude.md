@AGENTS.md

# Claude Code

This file works on its own when `@AGENTS.md` is not expanded (for example when only this text is forwarded to a read-only run). `AGENTS.md` and the documents below remain the single rule set; this list repeats the core rules and creates no new ones.

## Core Rules

1. Read `AGENTS.md`, pick the lightest process tier the work qualifies for (`docs/guide/process-tiers.md`), then read only what that tier needs: `docs/ADOPT.md` before initialize/migrate/upgrade, `docs/EXECUTE.md` and the current task/checkpoint before loop-enabled work, and your role packet in `docs/_indexes/context-packets.yaml` (`minimal_profiles`).
2. Use `.claude/skills/operate-document-harness/SKILL.md` for harness workflows; it delegates to the canonical `.agents` skill and adds no authority. Never install a user-global document-harness skill.
3. Policy, guideline, and initiative are mandatory upper governance. Before project/task work follow the governance preflight in `docs/guide/governance-authoring-assistance.md`; stop with attention on missing, stale, unapproved-required, or conflicting authority.
4. Humans decide material meaning, risk, governance, and scope. AI may draft proposals but never self-approves; approval comes from human receipts (optionally confirmed by an external orchestrator approval ledger).
5. `docs/design/` is DDD domain truth. Route semantic changes through `ai-domain-expert`, the highest supervisory role below the human decision owner; unresolved meaning blocks success and closeout.
6. Reuse fresh in-scope decisions; ask again only for a material delta or a human-only boundary, in plain language, never by demanding an opaque token or exact phrase.
7. Keep lifecycle `status` separate from `loop_state`; update the checkpoint at meaningful boundaries; never weaken validators or shrink goals to finish.
8. Issue numbered documents only through `docs/bin/issue-doc-bridge.sh` (serial or, when configured, provisional); never issue an initiative or project without explicit human approval.
9. The Board is optional: run `./runtime/document-harness-view/bin/human-view export` only when a person asks for it or `view.enabled` is true. Deliver decision requests as a plain-language summary with source refs.
10. Under an external orchestrator follow `docs/guide/external-orchestrator-integration.md`; only `document-harness.yaml` changes harness behavior.
11. Execution method: `docs/guide/execution-method.md` (default provider `native`). Instructions are guidance; hooks (`docs/bin/harness-guard`) and `./docs/bin/verify` are the enforcement layer. Run `./docs/bin/verify --changed` before ending a turn.
