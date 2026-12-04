---
name: harness-closeout
description: Verify and close a task, project, or initiative as done against its locked goals and evidence. Use when the user asks to finish, close, complete, or mark work done, or before claiming completion (완료 처리, closeout, 종료, done 처리, 완료 검증).
---

# Harness Closeout

Use before any document becomes `done` or `closed`. Completion is proven by evidence against the locked goals, not by activity.

## Steps

1. Match Goal Inventory and Goal Verification one to one by Goal ID. Every goal needs evidence refs that resolve to real files.
2. Require `loop_state: succeeded`, no open attention, and completed WBS items backed by evidence.
3. If a bounded context is affected, get an `aligned` review from the read-only `ai-domain-expert` reviewer, or a person's explicit, expiring temporary deviation.
4. Run `./docs/bin/verify --changed` (it includes `validate-closeout.sh`). Have a fresh-context reviewer look at the change (`/code-review`, Codex `/review`).
5. Close with `./docs/bin/close-doc.sh`. A parent closes only when its own goals are met, never because a smaller child finished.

## Never

- Shrink a goal, move remaining goals elsewhere, or weaken a validator to close work.
- Treat orchestrator progress (WBS, status) as goal evidence.

## References

- `docs/guide/goal-locked-completion.md`, `docs/guide/qa-document-system.md`, `docs/_templates/roles/closeout-owner.json`
