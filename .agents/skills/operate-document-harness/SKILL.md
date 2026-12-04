---
name: operate-document-harness
description: Operate the document harness installed in the current repository. Use when initializing, migrating, or upgrading document-harness; discovering, authoring, reviewing, validating, or consuming DDD domain models; starting, resuming, stopping, or closing loop-enabled work; extracting, authoring, reviewing, or relating policy, guideline, and initiative governance; helping a user turn plain-language direction into reviewable locale-appropriate governance drafts; or operating the repository-local Human Control View named “Board”, including requests such as “View start”, “View status”, “View refresh”, or “View stop”.
---

# Operate Document Harness

Treat this skill as a repository-local router, not a new authority source. Follow the current repository's `AGENTS.md`, nested instructions, human-owned policy, approved normative designs, and deterministic validators.

## Route The Request

| Intent | Use |
| --- | --- |
| decide how much procedure a change needs | `docs/guide/process-tiers.md` (light, standard, governed) |
| initialize, migrate, or upgrade the harness | skill `harness-adopt`, which follows `docs/ADOPT.md` |
| create or number an initiative, project, task, or QA document | skill `harness-issue` |
| start, resume, stop, or hand off task work | skill `harness-checkpoint`, then `docs/EXECUTE.md` for governed work |
| finish, close, or mark work done | skill `harness-closeout` |
| review or change domain meaning, or check implementation against the model | skill `harness-domain-review` |
| extract or review policy/guideline candidates | `docs/guide/repository-policy-extraction.md` |
| help a user author or revise policy, guideline, or initiative | `docs/guide/governance-authoring-assistance.md` |
| create, review, activate, or connect an initiative | `docs/guide/initiative-governance.md` |
| verify changes or understand a blocked edit | `./docs/bin/verify --changed`, `docs/guide/enforcement-and-verification.md` |
| open, inspect, refresh, or stop the optional `Board` / View | `docs/guide/human-control-view.md` |

Each skill is short and loads only when its intent applies. Light-tier work needs no skill beyond this table.

Read only the exact policy, design, guide, and validator refs selected by those entrypoints. Direct-read files changed in the current task or whose retrieval freshness is uncertain.

## Execution Method

For delivery work, read `docs/guide/execution-method.md` and make sure its **Intent To Completion** results exist for the task: the understood outcome in the task goals, the design as an exact reference, the plan as WBS milestones, and fresh verification in checkpoint evidence and Goal Verification. The default provider is `native` (the tool's built-in planning, review, and verification); Superpowers is optional. Resume from the last evidenced milestone. A skill or command name alone is not completion evidence, and this router grants no new approval or domain authority.

## Operate Safely

1. Locate the repository root and read its `AGENTS.md` plus applicable nested instructions.
2. Identify the goal, repository revision, dirty tracked/untracked state, constraints, risk, and done criteria before writing.
3. Before planning, issuing, or executing project/task work, run the governance preflight in `docs/guide/governance-authoring-assistance.md`: direct-read the current lineage, then require the repository-relative JSON Initiative activation receipt and current source/effective bytes to pass `docs/lib/initiative-authority.mjs`; active/approved prose alone is not authority. Also read exact effective policy/guideline refs and freshness. Delivery work may refine but never weaken or reinterpret upper governance.
4. Run the DDD preflight in `docs/guide/ddd-domain-design.md`: identify affected bounded contexts, load the actor-specific packet, and require authoritative/current exact model bytes to pass `docs/lib/domain-design-authority.mjs`. Route semantic changes and implementation-alignment review through `ai-domain-expert`. Customer, planner, architect, developer, and QA use the same model IDs through different role views; project/task/QA documents must declare their domain impact, traceability, and current supervision state.
5. Treat `ai-domain-expert` as the highest supervisory authority below the human decision owner. It may inspect and challenge every delivery role, require implementation/model rework, and block success, closeout, or release on unresolved meaning. Let it resolve routine, reversible, evidence-backed changes only inside an exact delegated-authority fence; it cannot decide material/strategic meaning, accept residual risk, or create/widen its authority. For a conflict, have it prepare a Board package with exact model/implementation evidence, business/engineering impact, options, recommendation, confidence, and the precise human decision required. Code/model change choices require a new aligned review; only an exact human-accepted expiring temporary deviation may close without alignment.
6. For adoption, classify the target as initialize, migrate, or upgrade and produce the required no-write plan before apply. Preserve project-owned files and existing changes.
7. For initialization, migration, policy extraction, and governance authoring, write human-facing `direction`, `title`, `humanSummary`, `why`, `scope`, `risk`, attention/gap wording, `approvalRule`, project description, source-reference `note`, and free-text `evidenceKind` labels in clear user-language (configured `presentation.locale`) by default. Preserve technical IDs, enum values, repository-relative paths, hashes, commands, exact source headings, and quoted source wording in their original form.
8. Before treating a policy, guideline, initiative, or domain item as normal Board content, require a short human-facing title and complete summary in the configured `presentation.locale`. Keep IDs, paths, revisions, hashes, commands, events, and exact source text as lower-level evidence. Missing or invalid human-facing presentation produces only a `사람용 설명 필요` attention with the exact source ref; never substitute technical metadata as the normal card.
9. Treat presentation readiness as independent from governance/domain approval and evidence freshness. Translation or readable wording cannot promote authority, approval, enforcement, domain truth, or freshness. `ready` presentation requires an exact human review receipt.
10. Treat translation as presentation-only migration: do not change meaning, authority class/state, approval state, enforcement, evidence, source refs, source hashes, or decision receipts while localizing wording.
11. For execution, keep lifecycle `status` separate from `loop_state`; update the current checkpoint after meaningful actions, evidence, attention, and stop/resume transitions.
12. Never self-grant or widen domain authority. Never self-approve policy, standards, guidelines, initiatives, strategic/material domain meaning, human-facing presentation as human-reviewed, exceptions, migration conflicts, risk acceptance, organizational ownership, or weakened quality gates. A valid delegated-AI domain receipt is an exercise of bounded authority, not self-approval.
13. Run the repository's fast/full/continuous gates at their defined boundaries and record exact evidence. Treat unavailable checks as blocked or not-run, never passed.
14. The Board is optional (`view` profile). Run `human-view export` only when a person asks for the Board or `view.enabled` is true; it is not a handoff requirement. Never start a server for delivery, expose the Board remotely, or kill a foreign process to obtain a port.
15. Stop and request attention when a required human decision, authority, secret, destructive action, remote exposure, stale fence, unresolved conflict, or recovery guarantee is missing.
16. Reuse fresh in-scope goals, directives, decisions, and approvals. Let the agent decide routine, reversible, low-risk implementation details that preserve the approved goal, acceptance, domain meaning, policy, and non-waivable boundaries. Ask for new approval only when a material delta or human-only authority/risk boundary exists; explain the goal, work so far, reason, changed point, options/impact, and approval/non-approval effects in the configured user-facing locale before technical fence metadata. Never require an opaque token or exact phrase as the substance of approval. Block only the minimum dependent action, and continue other work only with dependency and authority evidence.

## Assist Governance Authoring

Read `docs/guide/governance-authoring-assistance.md` completely before turning a user's plain-language direction into governance documents.

1. Restate the protected result and current problem in the user's language; separate source fact, inference, assumption, and unknown.
2. Ask the smallest useful question set first. Offer 2–3 explained alternatives when the user cannot choose a target, boundary, method, or success signal.
3. Draft human-facing content in clear user-language while preserving IDs, enums, paths, commands, headings, quotations, revisions, and hashes.
4. Keep policy as WHY/non-waivable boundary, guideline as HOW/applicability/verification, and initiative as outcome/portfolio. Do not move implementation detail into policy or project/task state into initiative.
5. Show provenance, applicability, verification, affected delivery, unknowns, risks, and the exact human decision needed. Keep proposal, approval, effective authority, enforcement, and freshness separate.
6. Use unnumbered candidates until the relevant human gate is satisfied. Initiative issuance and activation remain separate approvals; no AI wording or View state grants either one.
7. For numbered issuance, use a clean dedicated issuer worktree at exact latest `origin/main` and `docs/bin/issue-doc-bridge.sh` with an immutable delivery baseline. Explicitly report when the skill separates document issuance from product code, and never cherry-pick or merge unreleased `main` code merely to deliver the draft.

## Operate Board

### Board HTML delivery

Board는 선택 기능(`view` 프로필)입니다. 사람이 Board를 요청했거나 `document-harness.yaml`의 `view.enabled`가 `true`일 때만 `./runtime/document-harness-view/bin/human-view export`를 실행하고, 출력된 절대 경로의 `board.html`을 링크로 전달합니다. 변경할 때마다 Board를 재생성할 의무는 없으며, 결정 요청은 대화의 결정 요약과 원본 문서 ref로 전달합니다. 이 파일은 CSS·스크립트·검증된 스냅샷을 포함하며 서버·포트·네트워크 없이 탭·검색·상세 보기를 제공합니다. 생성 시각 이후의 변경은 반영되지 않으므로 오래된 파일을 최신이라고 전달하지 않습니다. 원본 문서와 승인 영수증의 권위는 유지합니다. 예전 버전이 띄운 서버가 남아 있으면 신원을 확인하는 `human-view stop`으로만 종료합니다.

Treat the configured `presentation.displayName` (default `Board`) as the user-facing name and keep `human-view` as the technical command. Apply these phrases only to the current repository:

| User phrase | Action |
| --- | --- |
| `View start`, `View open`, `Board open` | run `./runtime/document-harness-view/bin/human-view export` and return the printed absolute `board.html` path |
| `View status` | run `./runtime/document-harness-view/bin/human-view status` |
| `View refresh` | optionally run `human-view refresh` for probes, then `human-view export` again and return the new path |
| `View stop` | run `./runtime/document-harness-view/bin/human-view stop` |

Keep `<displayName> / <repository>` visible as the fixed top-left identity. Expect configured `tabLabels` in the canonical key order `overview`, `domain`, `policies`, `guidelines`, `initiatives`, `review`, `execution`, `evidence`. The Domain tab first shows open AI Domain Expert supervision: problem, model expectation, implementation reality, business/engineering impact, options, AI recommendation/confidence, and exact human decision. It then projects the chosen minimum-sufficient model, validation/freshness, and evidence. It does not dump every entity or technical ID onto the first screen and does not grant model authority. Treat domain, policy, guideline, and initiative as independent first-class surfaces. Initiative directly links policy WHY and selected guideline HOW, while projects own `related_initiative` and the View reverse-indexes their status/path without inventing progress.

Board operation must not create or modify `docs/design/`. Starting, inspecting, refreshing, filtering, or reviewing the Board is projection-only. If `docs/design/` has no real source-backed model or contains only the legacy `BC-DISCOVERY` placeholder, keep the Domain surface `not_configured`, emit exact-source attention, and stop; authoring domain truth requires a separate domain-modeling request and the DDD workflow.

Normal Board cards use only verified human-facing presentation fields. A missing or invalid presentation remains available through review attention and exact source evidence, but technical IDs or Markdown section fallbacks must not become the visible title or summary.

Do not interpret these phrases as authority to choose another repository, start or expose a server, kill a foreign process, mutate governance or domain truth, approve a candidate, or execute project work.

The exact phrases `View start` and `View screen` route to the View. Phrases such as `target board`, hardware board selection, or board-porting context continue to mean a physical/target board and must not start the View.

## Run Adoption V1

Use the installed executable contract; do not simulate these transitions in prose.

```bash
./docs/bin/harness-adopt plan --target <repository> --profile core,governance,view --output <outside-target>/adoption-plan.json
./docs/bin/harness-adopt apply --plan <outside-target>/adoption-plan.json --expect-plan-hash <planHash>
./docs/bin/harness-adopt verify --target <repository>
./docs/bin/harness-adopt rollback --receipt <repository>/docs/receipts/harness-apply-<plan-prefix>.json
```

- Continue from `PLAN_READY`; stop on `NEEDS_DECISION` or `APPLY_FAILED` and report `writes` plus exact attention/rollback evidence.
- Treat `INSTALLED_NOT_VERIFIED` and `INSTALLED_AWAITING_REVIEW` as incomplete. Only `verify` may return `MIGRATION_VERIFIED`; successful rollback returns `ROLLED_BACK`.
- A governance install starts with explicit policy and initiative extraction gaps. Direct-read repository authority, extract policy/guideline candidates first, then inspect existing project/design/roadmap/task sources for outcome portfolios.
- After policy/guideline extraction, leave an explicit, observable initiative bootstrap state: at least one source-backed `INIT-*` migration candidate in `unreviewed|review_requested` with existing `P####`, policy/guideline relationships, success signals and exact source fences, or the paired `ATTN-INITIATIVE-EXTRACTION` + `GAP-INITIATIVE-EXTRACTION`. Rejected, stale, or superseded history alone does not close the gap; never leave an unexplained empty register.
- Keep `INIT-*` at `draft` with no effective/document/decision receipt. Do not infer `I####` issuance, activation, or approval; ask the user to review the candidate or the missing source/portfolio decision in clear user-language.
- Use the configured user-facing locale for synthesized human wording even when the source or technical identifiers are English. Keep exact source headings and quotations unchanged, and provide a user-language summary beside them instead of translating provenance.
- Keep code/config evidence as `kind: observation`, `approvalState: unreviewed`, with no effective or decision receipt. Human review is required before promotion.
- Never put `.env`, credentials, tokens, private raw source, secret values, personal absolute paths, or user-global skill paths into installed governance/View artifacts.
- Preserve the nested `migration.capturedRepository` fence, per-source `capturedSha256` and `capturedRepositoryRevision`. A source hash change is stale; later HEAD movement alone is not.

## Keep Scope Repository-Local

Use `.agents/skills/operate-document-harness/` as the canonical project skill. A tool-specific adapter may delegate to it, but must not duplicate its rules. Do not install, update, or depend on a user-global document-harness skill or configuration as part of repository operation.

If adoption installs this skill during the current session, read this file directly and continue under its contract. Start a new agent session or reload the repository before relying on automatic skill discovery.
