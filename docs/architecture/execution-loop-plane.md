---
type: architecture
title: execution-loop-plane
status: current
domain: execution
owner: Codex
created: 2026-07-15
updated: 2026-11-26
retrieval_class:
  - domain-current
context:
  default_load: false
  section_load: false
  evidence_only: false
  size_tier: medium
referenced_by:
  - docs/EXECUTE.md
  - docs/guide/execution-loop-operations.md
  - docs/guide/human-control-view.md
related_design:
  - docs/governance/policy-to-evidence.md
  - docs/architecture/human-control-view-plane.md
related_task: []
source_refs:
  - https://www.w3.org/TR/prov-dm/
tags:
  - docs/architecture
  - execution-loop
  - checkpoint
  - evidence
---

# execution-loop-plane

- Type: design
- Domain: execution
- Owner: Codex
- Created: 2026-07-15
- Updated: 2026-11-26
- Referenced By:
  - `docs/EXECUTE.md`
  - `docs/guide/execution-loop-operations.md`
  - `docs/guide/human-control-view.md`
- Related Design: `docs/governance/policy-to-evidence.md`; `docs/architecture/human-control-view-plane.md`

## Purpose

이 문서는 사람과 에이전트가 여러 세션에 걸쳐 같은 목표를 이어서 수행할 때 필요한 실행 상태, checkpoint, attention, evidence, decision/approval receipt와 stop/resume 계약을 고정합니다.

핵심은 대화나 view server를 기억 장치로 승격하지 않고, Markdown/Git source에 기록된 목표와 실행 이력을 바탕으로 다음 실행을 안전하게 재개하는 것입니다. projector/API/SSE/freshness/security는 `docs/architecture/human-control-view-plane.md`가 소유합니다.

## Whole-System Role

- `docs/architecture/control-plane.md`가 전체 목표와 active control surface를 소유합니다.
- `project`는 human-facing initiative와 delivery boundary를 소유합니다.
- `task`는 goal inventory, 실행 slice, checkpoint, evidence, handoff를 소유합니다.
- 이 설계는 한 task의 반복 실행을 어떻게 이어 붙이고, 언제 사람의 입력·검토·승인을 요구하며, 어떤 evidence barrier에서 성공·중단하는지를 소유합니다.
- `docs/architecture/human-control-view-plane.md`는 이 source contract를 사용자용 read projection으로 변환합니다.

## Authority Boundary

- current task, its Goal Inventory and `task_contract_revision` are the execution contract.
- human-approved policy/normative design, exact human/repository directive와 active exception만 authority가 있습니다.
- checkpoint는 current resume snapshot이고 task `Status`는 append-only milestone history입니다.
- evidence, command/test/review/decision/approval/handoff receipt는 source 문서 또는 source가 명시적으로 참조하는 durable artifact에 기록합니다.
- proposal, chat, 검색 결과, view row는 authority가 아닙니다. 수정·승인·closeout 전에는 authoritative source revision을 다시 확인합니다.
- 사용자 답변이나 승인 결과가 chat/view/runtime에만 남고 durable receipt에 반영되지 않은 상태를 완료로 취급하지 않습니다.

## Invariants

- lifecycle `status`와 실행 `loop_state`는 서로 다른 축이며 한 필드로 합치지 않습니다.
- 일반적인 사용자 질문·승인 대기는 lifecycle `status: active`를 유지합니다.
- `succeeded`는 lifecycle `done`과 같지 않으며 기존 Goal Verification과 closeout gate를 통과한 뒤에만 `done`을 사용합니다.
- checkpoint는 다음 actor가 대화 history 없이도 목표, 마지막 행동, evidence, risk, resume condition을 재구성할 수 있어야 합니다.
- evidence와 decision/approval receipt는 actor, scope, source revision, 생성 시각, 관련 goal 또는 checkpoint를 추적할 수 있어야 합니다.
- approval은 action, scope, checkpoint/source/diff revision, expiry에 묶이며 더 넓은 권한으로 암묵 승격되지 않습니다.
- fresh한 기존 goal/directive/approval은 scope 안에서 계속 유효하며 turn이나 bounded action마다 재승인하지 않습니다. agent는 goal과 non-waivable boundary를 바꾸지 않는 routine·가역·저위험 세부 판단을 수행합니다.
- approval은 material delta 또는 별도 human authority가 필요한 경계에만 요청하고, 영향을 받는 최소 action만 막습니다. 독립 작업은 dependency와 authority evidence를 확인한 뒤 계속할 수 있습니다.
- policy-to-task trace는 explicit source reference로만 authoritative해지며 추론된 edge는 candidate로 표시합니다.
- domain 영향을 갖는 active/current delivery는 AI Domain Expert의 exact-byte supervision 없이 `succeeded` 또는 lifecycle closeout으로 갈 수 없습니다. 사람은 material/strategic 선택과 위험 수용의 최종 권위자이고, AI Domain Expert는 unresolved 의미 불일치를 중단시키는 최고 감독 권한자입니다.

## Artifact And Trace Model

### Source Artifacts

| Artifact | Authority | Required Identity | Role |
| --- | --- | --- | --- |
| human policy / normative standard | effective governance-role design 또는 external policy mapping | policy/standard ID + normative version + rule ID | WHY, non-waivable constraint, approved MUST |
| directive | exact in-scope human instruction 또는 approved standard rule | directive/rule ID + revision | design/task가 충족해야 할 구체 지시 |
| proposal | non-authoritative report | proposal ref + content revision | options, assumptions, human decision request; effective authority가 아님 |
| design | current-truth design source | path + heading 또는 stable id | 경계, invariant, interface |
| project | project source | `doc_id` | initiative와 delivery lineage |
| task | task source | `doc_id` | 실행 slice와 goal contract |
| checkpoint | task 또는 durable linked artifact | `checkpoint_id` + `checkpoint_seq` | 다음 실행을 위한 최소 상태 |
| receipt | source 또는 durable linked artifact | `receipt_id` | command, test, review, decision, approval, handoff provenance |

`directive`는 새 artifact type이 아닙니다. exact revision이 고정된 human decision/directive receipt, repository instruction, 또는 effective normative rule 중 현재 task에 직접 적용되는 source를 통칭하는 reference role입니다.

W3C PROV의 entity, activity, agent, derivation 개념을 provenance를 설명하기 위한 참고 모델로 사용하되, downstream이 PROV serialization 자체를 구현하도록 강제하지 않습니다.

### Trace Nodes And Edges

각 trace node는 최소한 다음을 가집니다.

```yaml
node_id:
node_kind: policy | directive | design | project | task | goal | evidence | receipt
source_path:
source_heading:
source_revision:
source_hash:
status:
```

authoritative trace edge는 다음 관계 중 하나와 explicit source reference를 가집니다.

```yaml
edge_id:
from_node_id:
to_node_id:
relation: derives | governs | scopes | implements | verifies | authorizes | supersedes
declared_at:
source_revision:
source_hash:
```

`trace_status`는 `complete`, `broken`, `stale`, `ambiguous`, `candidate` 중 하나입니다. source에 없는 관계를 projector가 확정하지 않으며, heuristic match는 `candidate`로만 반환합니다.

## Policy To Task Trace Contract

사용자용 view는 다음 경로를 한 화면에서 추적할 수 있어야 합니다.

```text
human policy
  └─ proposal report [non-authoritative]
       └─ explicit human approval
            └─ effective normative standard / directive
                 └─ design invariant / operational guide
                      └─ task and goal
                           └─ QA check / evidence / decision receipt
```

- policy node는 적용 범위와 current normative version을 보여줍니다.
- proposal node는 `proposed`, `accepted_for_promotion`, `effective`를 혼동하지 않게 authority state를 보여줍니다.
- standard/directive node는 source policy, human approval ref, 의무를 이행할 design/task target을 보여줍니다.
- design node는 directive를 구체화하는 heading과 invariant를 보여줍니다.
- task node는 관련 goal ID, loop state, checkpoint, evidence를 보여줍니다.
- trace의 각 node는 source path, heading, revision/hash로 원문에 되돌아갈 수 있어야 합니다.
- missing edge, stale revision, 여러 target으로 갈라진 ambiguous edge는 attention 후보입니다.
- policy나 directive revision이 바뀌면 기존 downstream edge를 자동으로 current 처리하지 않고 재검증 전까지 `stale`로 표시합니다.
- proposal report는 effective normative design으로 승격되기 전까지 task/QA의 authoritative governance edge가 될 수 없습니다.
- trace completeness는 task 완료의 단독 근거가 아니며 Goal Verification과 required validator evidence를 함께 봅니다.

## Lifecycle Status And Loop State

lifecycle `status`는 문서의 truth lifecycle을 나타냅니다. `draft`, `active`, `blocked`, `done`, `closed`, `superseded`, `cancelled` vocabulary를 유지합니다.

`loop_state`는 active work에서 다음 actor와 재개 조건을 나타냅니다.

| Loop State | Meaning | Expected Next Actor |
| --- | --- | --- |
| `ready` | contract는 준비됐고 다음 bounded attempt를 시작할 수 있음 | agent |
| `running` | hypothesis, 작은 action, 관련 verification이 진행 중 | agent |
| `awaiting_user` | 사용자 input, decision, scoped approval이 필요함 | user |
| `awaiting_external` | 외부 actor, dependency, 시간 조건을 기다림 | external |
| `needs_review` | 독립 review 또는 human disposition이 필요함 | reviewer 또는 user |
| `stopped` | 명시적 stop reason으로 현재 attempt가 종료됨 | user 또는 지정 actor |
| `succeeded` | required evidence와 receipt가 준비된 loop terminal state | none |

hypothesis 설정, 변경, verification은 `running` 안의 짧은 action phase이며 별도 `loop_state`가 아닙니다. 매 tool call마다 source를 수정하지 않고 attention 전이, 세션 종료, milestone, stop처럼 복구 가치가 있는 경계에서 checkpoint를 영속화합니다.

일상적인 질문·승인 대기는 `status: active`와 `awaiting_user`를 조합합니다. `status: blocked`는 정상적인 응답 대기보다 지속적인 impasse를 표현하며, view는 active index 포함 여부와 무관하게 attention queue에 노출합니다.

호환 기본값은 `draft → ready`, `done|closed → succeeded`, `cancelled|superseded → stopped`입니다. `active`는 실행 전후의 canonical loop state를 유지할 수 있고, `blocked`는 attention을 가진 wait/review/stopped state만 사용합니다.

## Execution State Machine

```text
ready -> running -> running                 (next bounded action)
           |  |  |  \
           |  |  |   +-> succeeded         (evidence barrier passed)
           |  |  +-----> needs_review
           |  +--------> awaiting_external
           +-----------> awaiting_user
           +-----------> stopped

awaiting_user     -> running | stopped
awaiting_external -> running | stopped
needs_review      -> running | awaiting_user | stopped | succeeded
stopped           -> ready                     (new attempt required)
succeeded         -> lifecycle closeout gate   (no loop transition)
```

- wait state에서 `running`으로 돌아가려면 `resume_when`이 충족되고 관련 receipt 또는 external observation이 기록되어야 합니다.
- `succeeded`는 자동으로 lifecycle `done`을 의미하지 않습니다.
- 동일 실패 반복, evidence 없는 반복, budget 초과, scope/authority 확대는 `stopped` 전이 후보입니다.
- `stopped -> ready`는 `attempt_seq`를 증가시키고 새 bounded approach를 기록해야 합니다.
- 불허 transition은 조용히 보정하지 않고 failure record와 attention을 생성합니다.

## Checkpoint Contract

checkpoint의 canonical fields는 다음과 같습니다.

```yaml
checkpoint_id: CP-T0042-0007
checkpoint_seq: 7
task_id: T0042
task_contract_revision: 3
attempt_seq: 5
loop_state: awaiting_user
stop_reason:
next_actor: user
current_hypothesis: "staging migration is safe after dry-run reconciliation"
last_action: "ran the staging migration dry-run"
next_action: "apply the scoped migration after approval"
resume_when: "a current approval receipt exists for AR-T0042-0002"
policy_refs:
  - POL-CHANGE-01
directive_refs:
  - DIR-MIGRATION-04
evidence:
  - EV-T0042-0011
risks:
  - R-T0042-0003
attention:
  - AR-T0042-0002
receipts:
  - RCPT-T0042-0008
domain_supervision_refs:
  - docs/receipts/domain-supervision/DSR-T0042-0003.json
domain_decision_refs: []
budget:
  iterations_used: 5
  iterations_max: 8
  elapsed_minutes: 42
  time_limit_minutes: 60
source_revision: "git:abc123+worktree:7"
source_hash: "sha256:..."
recorded_at: "2026-07-15T15:00:00+09:00"
```

- `task_contract_revision`은 goal, scope, completion mode, acceptance contract의 변경 generation을 식별합니다.
- `attempt_seq`는 동일 task contract에서 수행한 bounded attempt 순서를 식별합니다.
- `last_action`은 무엇을 했는지, `evidence`는 그 행동으로 새로 확인된 근거가 무엇인지 분리합니다.
- `risks`, `attention`, `receipts`는 embedded copy가 아니라 stable reference 목록을 기본으로 합니다.
- `domain_supervision_refs`는 current task·model·implementation bytes를 고정한 AI Domain Expert review이며, `domain_decision_refs`는 사람이 선택하거나 위험을 수용한 exact receipt입니다. review가 stale하거나 `decision-required|blocked-conflict`이면 checkpoint는 `succeeded`가 될 수 없습니다.
- `policy_refs`와 `directive_refs`는 trace projection의 explicit edge source입니다.
- `source_hash`는 linked task의 현재 bytes SHA-256이며 `source_revision`은 `working-tree` 또는 같은 task blob을 resolve하는 full Git commit입니다. checkpoint가 다른 task generation을 mirror한 채 current로 보이지 않게 둘을 함께 검증합니다.
- `succeeded`의 evidence와 receipt ref는 저장소 안의 non-empty regular file로 resolve되어야 하며 private/credential 경로나 symlink를 통과할 수 없습니다. receipt는 canonical identity, task/checkpoint, actor/time, statement/scope, evidence refs와 linked-task source revision/hash를 가져야 하며 checkpoint evidence를 명시적으로 연결합니다. 문자열이나 임의 파일만 채운 ref는 evidence barrier가 아닙니다.
- 실행 가능한 non-terminal state는 iteration/time budget이 남아 있어야 합니다. limit에 도달한 미완료 attempt는 `stopped / BUDGET_EXCEEDED`이고, 마지막 허용 action에서 barrier를 완료한 `succeeded`만 limit과 공존할 수 있습니다. 이 강제는 기본 예산 모드 `enforced`에만 적용됩니다.
- 예산 모드는 `document-harness.yaml`의 `execution_loop.budget_mode`로 정합니다. `enforced`(기본·v1 동작)는 위 규칙을 강제하고 연장에는 사람 지시가 필요합니다. `advisory`는 숫자를 기록하되 한도 도달을 경고로만 보고하며 중단은 orchestrator가 결정합니다. `none`은 orchestrator가 예산과 중단을 소유하며 숫자 필드를 생략할 수 있습니다. checkpoint `budget.mode`가 있으면 profile 값과 같아야 하고 없으면 `enforced`로 해석합니다. `orchestrator.surface_owners.budget: orchestrator`는 `advisory` 또는 `none`과만 함께 쓸 수 있습니다. 예산 모드는 NO_PROGRESS, SAFETY, CONFLICT 중단 규칙을 바꾸지 않습니다.
- 다음 실행이 goal, constraint, 마지막 valid evidence, 다음 actor/action, resume condition을 복구하지 못하면 checkpoint가 불완전합니다.

## Multi-Actor Checkpoints

v1 checkpoint는 task당 파일 하나(`docs/checkpoints/<TASK-ID>-execution.md`)이고 task `loop_state`를 mirror합니다. 여러 작업자가 같은 task를 병렬로 수행하면 같은 파일을 동시에 고쳐 병합 충돌이 나고, 한 작업자의 상태 변경이 다른 작업자의 source fence를 깨뜨립니다. 그래서 task는 opt-in으로 `checkpoint_layout: per-assignment`를 선언할 수 있습니다. 선언이 없으면 기존 단일 파일 v1 그대로입니다.

- 경로: `checkpoint_ref: docs/checkpoints/<TASK-ID>/`, 배정마다 `docs/checkpoints/<TASK-ID>/<assignment-id>.md`(템플릿 `docs/_templates/execution-assignment-checkpoint.md`). 배정 파일은 그 배정의 작업자만 갱신합니다.
- 식별: `assignment_id`(파일 이름과 같음), `actor_role`(역할 ID), `checkpoint_id: <TASK-ID>:<assignment-id>:A<attempt>:C<seq>`. attempt/checkpoint sequence는 배정마다 단조 증가합니다.
- 파생 요약: task `loop_state`는 배정 checkpoint들의 집계이며 별도 요약 파일을 두지 않습니다. 우선순위는 `stopped`(CONFLICT/SAFETY) > `awaiting_user` > `needs_review` > `awaiting_external` > 진행 중(`running` 또는 일부 `ready`) > 모두 `ready` > 그 밖의 `stopped` > 모두 `succeeded`입니다. `validate-execution-loop.sh`와 Board projection이 같은 규칙으로 계산하고 불일치를 거부합니다.
- source fence: 배정 checkpoint의 `source_hash`는 task bytes에서 `loop_state:`와 `- Loop State:` 줄을 뺀 SHA-256입니다(`linked_task_bytes_excluding_loop_state_mirror`). 집계가 바뀌어도 다른 배정이 stale해지지 않지만, 목표·범위 등 계약이 바뀌면 모든 배정이 stale해집니다.
- 행위자: `next_actor`는 `agent`/`reviewer` 대신 `role:<id>`(예: `role:ai-domain-expert`)를 쓸 수 있습니다. 단일 파일 v1에서도 허용됩니다.
- 완료: 모든 배정이 `succeeded`이고 각 배정이 evidence·receipt barrier를 충족해야 task가 `succeeded`가 됩니다. Board는 대표 배정과 함께 배정 목록(`execution.assignments`)을 투영합니다.

## Orchestrator-Owned Surfaces

외부 orchestrator가 진행 상태를 관리하면 같은 사실을 task/checkpoint와 orchestrator DB에 이중으로 기록하지 않도록 `document-harness.yaml`의 `orchestrator.surface_owners`로 surface별 소유자를 선언합니다. 기본값은 모두 `harness`이며 `orchestrator.enabled: false`이면 선언은 무시됩니다.

| Surface | Orchestrator 소유 가능 | 하네스 표현 | 참조 형식 |
| --- | --- | --- | --- |
| `progress_state` | 예 | checkpoint `current_hypothesis`, `last_action`, `next_action`; task `## Execution Loop` 표 | `orchestrator-ref:<system>:<locator>` / `- Orchestrator Ref: <system>:<locator>` |
| `wbs_progress` | 예 | task `## WBS`, `## Overall Progress` | `- Orchestrator Ref: <system>:<locator>` |
| `decision_log` | 예 | task `## Attention And Decision Log` | `- Orchestrator Ref: <system>:<locator>` |
| `current_status` | 예 | task `current_focus` | `orchestrator-ref:<system>:<locator>` |
| `budget` | 예 | checkpoint `budget` (예산 모드 참조) | `execution_loop.budget_mode` |
| `goal`, `scope`, `acceptance` | 아니오 | Goal Inventory, Scope, Completion Criteria | 없음 |
| `domain_authority`, `governance` | 아니오 | `docs/design/`, 정책·지침·추진안과 영수증 | 없음 |
| `evidence` | 아니오 | Goal Verification, checkpoint `evidence`/`receipts`/`attention`, `loop_state`, `resume_when` | 없음 |

- 하네스 소유 surface를 위임하는 설정은 `docs/lib/harness-profile.mjs`가 거부합니다.
- 소유자가 하네스인데 참조를 쓰거나, 참조의 system이 `orchestrator.system`과 다르거나, 참조와 WBS 표를 함께 두면 `validate-closeout.sh`·`validate-execution-loop.sh`가 실패합니다.
- WBS가 orchestrator 소유이면 하네스 closeout은 WBS 행 상태 대신 Goal Verification evidence로 완료를 판정하고, 마일스톤 완료 판정은 orchestrator가 책임집니다.
- task frontmatter의 선택적 `orchestrator_task_id`(`<system>:<id>`)와 `issue_key`는 하네스 `T####`, orchestrator 작업 ID, 이슈 트래커 키를 연결하며 첫 화면 bullet과 같아야 합니다.

## Evidence And Decision Receipt Contract

receipt는 view notification이나 chat response가 아니라 durable provenance record입니다.

```yaml
receipt_id: RCPT-T0042-0008
receipt_kind: command | test | review | decision | approval | handoff
task_id: T0042
goal_ids:
  - G2
checkpoint_seq: 7
actor: human | agent | validator | external-system
issued_at: "2026-07-15T15:03:00+09:00"
statement:
scope: {}
evidence_refs: []
source_revision:
source_hash:
supersedes: []
approval_fence: null
```

- command receipt는 명령, 작업 위치, 환경, exit result와 source revision을 연결합니다.
- test receipt는 suite/check, verdict, artifact/log와 target revision을 연결합니다.
- review receipt는 reviewer, findings, disposition과 검토한 revision을 기록합니다.
- decision receipt는 선택, 거절 또는 보류, 비선택 대안, 영향 범위를 기록합니다.
- approval receipt는 exact action과 fence를 승인하며 일반 신뢰나 후속 action까지 승인하지 않습니다.
- handoff receipt는 next actor/consumer, residual risk와 resume condition을 기록합니다.
- receipt가 current truth를 바꾸면 해당 `design` 또는 policy source도 같은 변경 흐름에서 갱신합니다.

### Domain Supervision Receipt

AI Domain Expert supervision은 일반 review receipt보다 강한 delivery gate입니다. `domain-supervision-review`는 subject SHA-256, repository revision, affected authoritative model bytes, implementation evidence bytes, 문제·영향·선택지·AI 권고·confidence·사람 결정 질문을 함께 고정합니다.

- `aligned`: unresolved 의미 불일치가 없으며 사람 결정이 필요하지 않습니다.
- `decision-required`: AI는 결정하지 않고 Board에 대안과 권고를 제시하며 실행/closeout을 멈춥니다.
- `blocked-conflict`: source, model 또는 ownership 충돌로 안전한 선택지를 확정할 수 없으며 해소 전 진행하지 않습니다.

사람이 `change-implementation` 또는 `change-domain-model`을 선택하면 그 선택 receipt만으로 성공하지 않습니다. 후속 변경과 새 `aligned` review가 필요합니다. `temporary-deviation`은 사람이 위험과 만료를 명시적으로 수용한 경우에만 closeout할 수 있고, model/implementation bytes 변경 또는 만료 시 stale입니다.

## Human View Projection Handoff

execution source는 task, lifecycle/loop state, checkpoint, attention, approval fence, receipt와 exact trace ref를 제공합니다. projector, immutable snapshot, GET/SSE, polling, freshness, read-only security와 view acceptance는 `docs/architecture/human-control-view-plane.md`가 소유합니다.

projection은 이 계약을 설명할 수 있지만 state나 authority를 독자적으로 생성·수정하지 않습니다. view에서 관찰된 mismatch는 source를 직접 확인하는 attention이며 자동 write-back 사유가 아닙니다.

## Attention Contract

attention record는 사람이나 외부 actor가 해야 할 bounded action을 나타냅니다.

```yaml
attention_id: AR-T0042-0002
task_id: T0042
kind: input | decision | approval | review | external-wait | stopped
status: open | answered | expired | superseded
risk: low | medium | high | very-high
created_at:
why_now:
recommended_action:
alternatives_and_impact: []
requested_response:
resume_when:
checkpoint_seq:
source_hash:
approval_fence: null
```

approval 또는 material decision attention은 machine field 외에 configured `presentation.locale`의 human-readable decision package를 함께 가집니다.

```yaml
decision_package:
  goal_summary:
  work_completed_summary:
  decision_reason:
  reused_authority_refs: []
  material_delta:
  protected_boundary:
  proposed_action:
  recommendation_and_reason:
  alternatives_and_impact: []
  approval_effect:
  non_approval_effect:
  blocked_scope:
  unblocked_actions: []
  independence_evidence: []
```

사람이 먼저 읽는 것은 위 설명이며 ID, path, revision, hash와 approval fence는 하위 근거입니다. opaque token 또는 정해진 문장을 복사해 발화하도록 요구하지 않습니다. natural-language response는 trusted approval mechanism이 사람이 본 package와 선택을 exact fence에 연결할 때만 receipt가 됩니다.

- normal wait는 task lifecycle을 `blocked`로 바꾸지 않고 `status: active`와 `awaiting_user` 또는 `awaiting_external` loop state로 표시합니다.
- lifecycle `blocked` task도 attention queue에서 사라지지 않습니다.
- queue priority는 risk, irreversible/external impact, critical-path blocking, age를 사용하되 정렬 이유를 사용자에게 보여줍니다.
- no-change heartbeat를 attention으로 만들지 않습니다.
- 동일 `attention_id + checkpoint_seq` notification은 idempotent하게 취급합니다.
- `material_delta`가 비어 있고 current authority가 fresh하면 approval attention을 만들지 않고 agent가 bounded discretion으로 진행합니다.
- `blocked_scope`는 승인이 필요한 최소 action으로 제한합니다. `unblocked_actions`는 같은 goal을 약화하지 않고 독립적으로 진행 가능한 작업만 포함하며 dependency/authority evidence 없이 독립성을 추정하지 않습니다.

## Approval Fence

approval은 다음 fence에 묶입니다.

```yaml
approval_fence:
  task_id: T0042
  task_contract_revision: 3
  checkpoint_seq: 7
  task_source_hash: "sha256:..."
  diff_hash: "sha256:..."
  scope_hash: "sha256:..."
  requested_action: "apply staging migration 0042"
  expires_at: "2026-07-16T15:00:00+09:00"
```

- current source, diff, scope, contract revision 중 하나라도 다르면 기존 approval은 stale입니다.
- stale, expired, ambiguous, degraded snapshot에서는 action을 실행하지 않습니다.
- 승인 범위에 없는 file, environment, recipient, deployment, data mutation을 추가하지 않습니다.
- approval은 one-shot을 기본으로 하며 reusable capability는 별도 policy와 명시적 사용자 결정을 요구합니다.
- `approve all`과 wildcard scope는 기본 금지합니다.
- 승인 후 executor 결과와 validator evidence를 새 receipt로 기록하고 source가 갱신된 뒤 view가 이를 재투영합니다.

## Runtime Boundary

- public harness는 execution vocabulary, checkpoint/attention/receipt/approval fence schema와 static validator를 소유합니다.
- downstream executor는 tool capability, isolated environment, actual command/test/review execution과 durable receipt storage를 소유합니다.
- human-owned source나 trusted approval mechanism 없이는 AI가 policy/directive/approval을 자체 생성하지 않습니다.
- local view runtime은 `docs/architecture/human-control-view-plane.md` 경계를 따르고 execution capability를 갖지 않습니다.
- optional approval broker/executor는 explicit user decision과 별도 threat model이 승인된 뒤에만 추가합니다.

## Acceptance Scenarios

| ID | Scenario | Pass Condition |
| --- | --- | --- |
| EX-01 | lifecycle separation | `status: active`와 wait/review state가 공존하고 `succeeded`가 자동 `done`이 아님 |
| EX-02 | fresh-context resume | task/checkpoint만으로 goal, last evidence, next actor/action, resume condition 복구 |
| EX-03 | early feedback | 구현 전 baseline과 작은 변경 뒤 가장 싼 관련 검사 기록 |
| EX-04 | state transition | policy에 없는 transition을 조용히 보정하지 않고 failure/attention 기록 |
| EX-05 | authority conflict | 실행 불가능한 policy/directive 충돌은 `stopped / CONFLICT` |
| EX-06 | budget stop | 반복/시간 한도에서 `BUDGET_EXCEEDED`와 resume condition 기록 |
| EX-07 | evidence barrier | unresolved attention 또는 evidence/receipt 부족 시 `succeeded` 거부 |
| EX-08 | stale approval | checkpoint/source/diff/scope fence mismatch action 0건 |
| EX-09 | closeout | terminal checkpoint와 Goal Verification 없이는 `done` 거부 |
| EX-10 | cancellation/supersede | `cancelled|superseded` task는 `stopped` execution state 사용 |

## Decisions

- lifecycle status와 loop state를 분리합니다.
- normal human wait는 active lifecycle을 유지하고 attention으로 표현합니다.
- authority/policy conflict stop과 independent review를 구분합니다.
- checkpoint current snapshot과 task Status append-only history를 분리합니다.
- policy→directive→design→task trace는 explicit provenance edge와 source revision을 요구합니다.
- `succeeded`는 evidence barrier이며 lifecycle closeout은 별도 gate입니다.
- projector/API/SSE/freshness/security는 human-control-view-plane으로 분리합니다.

## Open Questions

- downstream receipt storage path/format과 trusted human approval mechanism은 project threat model에서 결정합니다.
- cryptographic receipt signature가 필요한 환경은 조직 trust boundary와 감사 요구를 별도 design으로 확장합니다.

## References

- [W3C PROV-DM — The PROV Data Model](https://www.w3.org/TR/prov-dm/)
- `docs/architecture/control-plane.md`
- `docs/governance/policy-to-evidence.md`
- `docs/architecture/human-control-view-plane.md`
- `docs/EXECUTE.md`

## Change Log

- 2026-11-26: opt-in per-assignment checkpoint layout, 파생 task loop_state, `role:<id>` next actor를 추가했다.
- 2026-11-26: 외부 orchestrator가 진행 상태·WBS·결정 로그·현재 현황·예산을 소유할 수 있는 surface ownership 계약과 외부 식별자 연결을 추가했다.
- 2026-08-19: decision economy, human-readable approval package, material-delta gate와 최소 action 범위 차단을 추가했다.
- 2026-07-15: execution checkpoint, receipt provenance, derived local view, attention, approval fence, policy-to-task trace 계약을 생성했다.
- 2026-07-15: projector, API/SSE, freshness, view security/runtime/observability 책임을 human-control-view-plane으로 분리했다.
