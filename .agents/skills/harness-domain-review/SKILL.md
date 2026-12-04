---
name: harness-domain-review
description: Review or change the DDD domain model and supervise that implementation matches it. Use when work touches business meaning, terms, invariants, or docs/design/, or after meaningful code, DB, API, event, or test changes (도메인 모델 검토, 도메인 감독, 용어 변경, 모델과 구현 불일치, bounded context).
---

# Harness Domain Review

`docs/design/` is the shared business contract. Meaning is supervised by the `ai-domain-expert` role, the highest supervisory role below the human decision owner.

## Review An Implementation

1. Identify the affected bounded contexts and load your role packet from `docs/_indexes/context-packets.yaml`.
2. Verify the model bytes are authoritative with `docs/lib/domain-design-authority.mjs`.
3. Ask the read-only reviewer for a verdict in a fresh context: Claude Code subagent `ai-domain-expert` (`.claude/agents/ai-domain-expert.md`); elsewhere a new session using `docs/_templates/roles/ai-domain-expert.json`.
4. Record the supervision review bound to the exact task, model, and implementation bytes the reviewer read. `blocked-conflict` blocks success, closeout, and release.

## Change The Model

1. Model changes are a separate source-backed domain-modeling task. Board operation never authors `docs/design/`.
2. Routine, reversible, evidence-backed changes may be promoted only inside an exact human delegation fence, with a delegated-AI receipt.
3. Material or strategic meaning and residual risk go to the person as a decision package: problem, model expectation, implementation reality, impact, options, recommendation, confidence, and the exact question.
4. The guard hook asks a person before `docs/design/` is edited; do not work around it.

## References

- `docs/guide/ddd-domain-design.md`
- `./docs/bin/validate-domain-design.sh`, `validate-domain-lineage.sh`, `validate-domain-supervision.sh`
