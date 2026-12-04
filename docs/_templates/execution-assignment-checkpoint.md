---
type: execution-checkpoint
execution_contract: v1
checkpoint_layout: per-assignment
assignment_id: "{{ASSIGNMENT_ID}}"
actor_role: "{{ACTOR_ROLE}}"
checkpoint_id: "{{TASK_ID}}:{{ASSIGNMENT_ID}}:A{{ATTEMPT_SEQ}}:C{{CHECKPOINT_SEQ}}"
checkpoint_seq: 1
task_id: {{TASK_ID}}
task_contract_revision: 1
workstream_kind:
code_baseline_ref:
document_issuance_ref:
document_bridge_ref:
document_issuance_receipt:
delivery_branch:
attempt_seq: 1
loop_state: ready
stop_reason:
next_actor: "role:{{ACTOR_ROLE}}"
current_hypothesis: Not established yet.
last_action: Execution checkpoint created.
next_action: Confirm the task contract and select the first cheap verification.
resume_when: The task inputs and required authority are available.
policy_refs:
  - docs/_indexes/execution-loop-policy.yaml
directive_refs: []
evidence: []
risks: []
attention: []
receipts: []
domain_supervision_refs: []
domain_decision_refs: []
method_grade:
budget:
  mode: advisory
  iterations_used: 0
  iterations_max: 10
  elapsed_minutes: 0
  time_limit_minutes: 60
source_refs: []
source_revision: working-tree
source_hash: "{{SOURCE_HASH}}"
recorded_at: "{{TIMESTAMP}}"
tags:
  - docs/execution-checkpoint
---

# {{TASK_ID}} Assignment Checkpoint: {{ASSIGNMENT_ID}}

## Purpose

이 문서는 `checkpoint_layout: per-assignment` task `{{TASK_ID}}`에서 배정 `{{ASSIGNMENT_ID}}`(역할 `{{ACTOR_ROLE}}`)의 최신 실행 상태입니다. 배정마다 파일이 하나이므로 병렬 작업자가 서로의 checkpoint를 고치지 않습니다. task의 `loop_state`는 모든 배정 checkpoint에서 파생한 집계이며, 이 파일의 `source_hash`는 task bytes에서 `loop_state` mirror 줄을 뺀 SHA-256입니다. task의 발급 목표나 append-only `Status`를 대체하지 않습니다.

## Human Snapshot

- Loop State: `ready`
- Attempt / Checkpoint: `1 / 1`
- Assignment / Role: `{{ASSIGNMENT_ID}}` / `{{ACTOR_ROLE}}`
- Next Actor: `role:{{ACTOR_ROLE}}`
- Attention: 없음
- Resume When: task 입력과 필요한 권한이 준비되었을 때

## Task Contract Fence

- Task: `{{TASK_ID}}`
- Task Contract Revision: `1`
- Workstream Kind:
- Code Baseline Ref:
- Document Issuance Ref:
- Document Bridge Ref:
- Document Issuance Receipt:
- Delivery Branch:
- Source Revision: `working-tree`
- Source Hash: `{{SOURCE_HASH}}`

`source_hash`는 linked task 문서에서 `loop_state:`와 `- Loop State:` 줄을 제외한 bytes의 SHA-256입니다. `source_revision`은 `working-tree`이거나 같은 task bytes를 resolve하는 full Git commit입니다. task goal, scope, completion mode가 바뀌면 이 checkpoint를 조용히 고치지 않고 task contract revision 또는 supersede/reissue 결정을 먼저 기록합니다.

## Policy And Directive Refs

- Policy: `docs/_indexes/execution-loop-policy.yaml`
- Directives: 없음

AI가 만든 proposal이나 approval 문자열은 effective policy 또는 human directive가 아닙니다. 충돌이 해결되지 않으면 `stopped / CONFLICT`로 전환합니다.

## Current Hypothesis

`document-harness.yaml`이 `orchestrator.surface_owners.progress_state: orchestrator`를 선언하면 frontmatter `current_hypothesis`, `last_action`, `next_action`은 복제 대신 `orchestrator-ref:<system>:<locator>`로 orchestrator의 현재 현황을 가리킬 수 있습니다. `loop_state`, `resume_when`, attention, evidence, receipts는 하네스 소유이므로 참조로 바꾸지 않습니다.

아직 설정되지 않았습니다.

## Last Action

Execution checkpoint를 생성했습니다.

## Next Actor And Action

- Actor: `role:{{ACTOR_ROLE}}`
- Action: task contract를 확인하고 가장 싼 첫 검증을 선택합니다.

## Resume Condition

task 입력과 필요한 authority가 준비되어 있어야 합니다.

## Progress

완료한 일과 남은 일을 시각과 함께 적는 체크리스트입니다. 멈출 때마다 갱신해 다음 세션이 이 절만 읽고 이어갈 수 있게 합니다.

- [ ] 아직 기록 없음

## Surprises And Discoveries

작업 중 알게 된 예상 밖 사실, 원인, 근거를 짧게 남깁니다. 같은 조사를 반복하지 않기 위한 기록입니다.

- 없음

## Decision Log

AI가 스스로 내린 일상적 결정과 그 이유, 사람이 내린 결정의 ref를 남깁니다. 사람 승인이 필요한 결정은 Attention으로 올립니다.

- 없음

## Outcomes And Retrospective

마일스톤이나 attempt가 끝날 때 달성한 것, 남은 차이, 다음에 다르게 할 점을 적습니다.

- 없음

## Evidence

- 없음

## Method Evidence

`method_grade`는 이번 세션의 작업 방법 적용 등급입니다: `verified`(provider 스킬을 읽고 적용), `partial`(일부 단계만 적용, 이유 기록), `unavailable`(provider 없음 — 실행은 계속하되 하네스 근거로만 완료 판정), `not-applicable`(`method.provider: none`). 기록 전에는 비워 둘 수 있습니다.

- Intent: task Purpose·Goal Inventory의 확인 상태와 남은 질문을 기록합니다.
- Design: 승인 상태를 확인한 설계 ref 또는 아직 필요한 설계 결정을 기록합니다.
- Milestones: 실행 계획 ref, 현재 `W#` 항목과 다음 검사를 기록합니다.
- Completion: 실제 실행·테스트·리뷰 결과와 Goal Verification 대조 상태를 기록합니다. 준비 전에는 완료로 표시하지 않습니다.

## Risks

- 없음

## Attention

- 없음

approval 또는 material decision이 필요하면 먼저 현재 목표, 지금까지 한 일, 결정이 필요한 이유, 기존 결정에서 달라지는 점, 추천안과 대안, 승인·비승인 효과, 차단되는 최소 범위와 계속 가능한 독립 작업을 사람용 언어로 기록합니다. ID, path, revision, hash와 token은 하위 fence metadata이며 사용자에게 정해진 문자열 복사를 요구하지 않습니다. material delta가 없고 기존 authority가 fresh하면 반복 approval attention을 만들지 않습니다.

## Receipts

- 없음

## Domain Supervision

- AI Domain Expert Review: 없음
- Human Domain Decision: 없음

의미 있는 코드·DB·API·event·test 변경 뒤에는 current task와 implementation bytes에 고정된 supervision review를 연결합니다. `decision-required` 또는 `blocked-conflict`는 사람이 Board의 대안·권고·위험을 읽고 결정하거나 충돌이 해소될 때까지 `succeeded`로 전환할 수 없습니다.

## Budget

- Iterations: `0 / 10`
- Elapsed Minutes: `0 / 60`

## Transition Note

- `{{TIMESTAMP}}`: checkpoint created in `ready` state.
