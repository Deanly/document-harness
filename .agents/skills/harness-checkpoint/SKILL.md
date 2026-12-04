---
name: harness-checkpoint
description: Start, resume, stop, or hand off loop-enabled task work and keep its execution checkpoint current. Use when the user asks to start or continue a task, resume after a break or tool change, record progress, or stop with a reason (task 시작, 재개, 중단, 인계, checkpoint 갱신, 진행 기록).
---

# Harness Checkpoint

Use for standard and governed work that has a task. The checkpoint is the state that survives sessions, tools, and context resets.

## Steps

1. Read the task and its current checkpoint (`checkpoint_ref`). On a first run create it from `docs/_templates/execution-checkpoint.md` (or the assignment template for parallel workers).
2. Governed work only: follow the Governance Gate in `docs/EXECUTE.md` before acting.
3. Work. Decide routine, reversible details yourself and record them in the checkpoint Decision Log.
4. After each meaningful action, validation, attention, or stop/resume, update the checkpoint: frontmatter state (`loop_state`, `next_actor`, `last_action`, `next_action`, `evidence`, `budget`) and the prose sections (Progress, Surprises And Discoveries, Decision Log).
5. Keep task `status` separate from `loop_state`; task `Status` is append-only history.
6. Run `./docs/bin/verify --changed`. `./docs/bin/checkpoint-state <checkpoint.md>` prints the machine state as JSON for tools.

## Stop And Ask

- The same check fails three times in a row, or there is no progress: stop and ask the person. Budget numbers are advisory by default.
- Scope, risk, or authority would grow, or governance conflicts: `stopped / CONFLICT` with the exact gap.
- A material decision is needed: `awaiting_user`, with a plain-language summary, options, and your recommendation.

## References

- `docs/EXECUTE.md`, `docs/guide/execution-loop-operations.md`, `docs/_indexes/execution-loop-policy.yaml`
