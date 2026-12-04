# AGENTS.md

## Repository Map

- `README.md`: human quickstart. `docs/README.md`: document types, issuing/update rules, commands, and the full surface map.
- `CLAUDE.md`: Claude Code adapter; it imports this file and repeats only the core rules so it still works when imports are not resolved.
- `.agents/skills/operate-document-harness/SKILL.md`: canonical repository-local router (`.claude/skills/...` are thin adapters). Task skills load on demand: `harness-adopt`, `harness-issue`, `harness-checkpoint`, `harness-closeout`, `harness-domain-review`.
- `docs/guide/process-tiers.md`: choose the lightest tier the work qualifies for. `light` needs no numbered document, `standard` a task and checkpoint, `governed` the full lineage and gates. A person sets the floor with `process.minimum_tier`.
- `docs/ADOPT.md`: single entrypoint for initialize, migrate, upgrade. `docs/EXECUTE.md`: single index for starting or resuming loop-enabled work.
- `docs/design/` is reserved for DDD domain-model truth; technical mechanisms live in `docs/architecture/`, authority systems in `docs/governance/`, reusable operating rules in `docs/guide/`.
- `docs/_indexes/context-packets.yaml`: role-specific minimal reading packets (`minimal_profiles`). Load the packet for your role instead of broad-loading documents.
- `docs/guide/external-orchestrator-integration.md`: contract for running under an external orchestrator; settings come only from `document-harness.yaml`.
- `docs/guide/harness-maintenance.md`: `./docs/bin/doc-garden` for stale documents, skill trigger evals, and the per-model pruning checklist.
- `docs/_templates/`, `docs/bin/`, `docs/lib/`, `docs/examples/`: templates, deterministic scripts/validators, libraries, filled examples.

## Codex Workflow

- Execution method: follow `docs/guide/execution-method.md` (method provider contract; default `native`, the tool's built-in planning, review, and verification). It improves how work is done; it never grants authority.
- Start by reading this file, then only the packet and documents your task needs: `docs/ADOPT.md` for adoption, `docs/EXECUTE.md` plus the current task/checkpoint and their exact refs for loop-enabled work.
- Use the repository-local `operate-document-harness` skill for harness workflows. It routes to durable repository contracts and creates no authority; never install or update a user-global document-harness skill as part of this repository.
- Treat mature-repository adoption as a no-write migration plan first. Preserve project-owned files and dirty tracked/untracked changes.
- For ambiguous or broad work, identify goal, context, constraints, and done criteria before editing. Keep changes scoped; prefer `docs/bin/` scripts.
- If a file changed during the current task or retrieval freshness is uncertain, read the source file directly; never treat an index hit as authoritative.
- Policy, guideline, and initiative are mandatory upper governance for governed work (`standard` work checks the exact refs its task pins). Before planning, issuing, or executing delivery, direct-read the lineage, active approved initiative, exact effective policy/guideline refs, approval receipts, and freshness; stop with attention on missing, stale, unapproved-required, or conflicting governance. Project/task text may refine but never weaken them.
- The authoritative DDD model is the shared business contract. Verify exact model bytes through `docs/lib/domain-design-authority.mjs` and route semantic changes and implementation alignment through `ai-domain-expert`, the highest supervisory role below the human decision owner (authority order: `docs/guide/ddd-domain-design.md`). It may block success, closeout, or release on unresolved meaning and promote routine changes only inside an exact delegation fence; it never decides material meaning or accepts risk.
- AI may draft policy/standard/exception proposals but must not self-approve them. Keep extraction confidence, source authority, human approval, and enforcement separate; code/config observations are not approval.
- Reuse fresh in-scope goals, directives, decisions, and approvals instead of asking again each turn. Decide routine, reversible, low-risk details yourself. Request approval only for a material delta or a human-only authority/risk boundary, explained in the user's language first. Never require the user to copy an opaque token or exact phrase as the substance of approval; block only the minimum dependent action.
- When helping a user author governance, follow `docs/guide/governance-authoring-assistance.md`; assistance never becomes approval.
- Before loop-enabled execution, read the effective refs, task contract, and current checkpoint; keep lifecycle `status` separate from `loop_state`. Update the checkpoint after meaningful actions, validations, attention, or stop/resume; task `Status` stays append-only.
- The Board (`view` profile) is optional. Run `./runtime/document-harness-view/bin/human-view export` and share the printed `board.html` path only when a person asks for it or `document-harness.yaml` sets `view.enabled: true`; never present a stale file as current. Deliver decision requests as a short plain-language summary with source refs. Source documents and receipts keep authority.
- Board operation must not create or modify `docs/design/`. Board content needs a human-facing title and summary in `presentation.locale`; otherwise it shows only `사람용 설명 필요` attention.
- Do not issue a new `initiative` or `project` without explicit human approval; Initiative issuance also needs an exact human issuance-approval ref.
- Issue numbered `initiative`/`project`/`task`/`qa` docs from a clean issuer worktree whose `main` exactly matches latest `origin/main`. Use `docs/bin/issue-doc-bridge.sh` with an immutable code baseline and merge the same docs-only commits into `main` and the delivery branch without cherry-picking. With `orchestrator.numbering.mode: provisional`, use its provisional/finalize flow instead.
- Issue Project only under an active/approved Initiative whose JSON activation receipt passes `docs/lib/initiative-authority.mjs`, and Task only under a Project whose lineage passes the same gate. Never infer default `I0001`/`P0001`; complete explicit legacy Project lineage is the migration-only exception.
- When changing document rules, update the template, the explaining guide, and the validator in the same change.

## Documentation Rules

- Preserve YAML frontmatter and keep it in sync with first-screen bullet metadata (`./docs/bin/validate-doc-metadata.sh` checks dates).
- Keep `source_refs` populated for source-backed claims.
- DDD design documents hold current truth only after an exact-byte human-confirmed or delegated-AI authority receipt. Initiative, project, and task status sections are append-only history.
- Promote reusable answers into `guide`, `design`, `initiative`, `project`, or `task`; prefer a narrow guide over growing `docs/README.md`.

## Verification Commands

```bash
./docs/bin/verify --changed   # checks selected by the changed files; run before ending a turn
./docs/bin/verify --all       # every check; run before release or handoff
```

`verify` prints what failed and how to fix it; `--json` gives one report. Single validators such as `./docs/bin/validate-execution-loop.sh --all` remain available (`./docs/bin/verify --list`). Hooks in `.claude/settings.json` and `.codex/hooks.json` run `docs/bin/harness-guard`: edits to `docs/design/`, human approval receipts, and the enforcement layer need a person, and a turn does not end while `verify --changed` fails (`docs/guide/enforcement-and-verification.md`).

## Done Criteria

- Docs, templates, schemas, validators, and tests agree; Codex and Claude entrypoints delegate to the same contracts.
- Validators pass, or a skipped validator is explicitly explained.
- Human-owned policy, approval, and domain authority are never inferred from AI-authored prose; delegated AI authority stays inside a human-defined fence.
- Governance lineage and freshness are verified before delivery; unresolved conflicts stop execution.
- Repository ownership, migration conflicts, and runtime-local state stay explicit and reversible.
- The final response names the changed surfaces and the verification result.
