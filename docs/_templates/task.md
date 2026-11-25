---
type: task
doc_id: {{DOC_ID}}
title: {{TITLE}}
status: draft
lineage_contract: v2
domain_contract: v2
owner:
created: {{DATE}}
updated: {{DATE}}
current_focus:
completion_mode: functional
execution_contract: v1
task_contract_revision: 1
loop_state: ready
risk_tier: low
checkpoint_layout: single
checkpoint_ref:
workstream_kind: {{WORKSTREAM_KIND}}
code_baseline_ref: {{CODE_BASELINE_REF}}
document_issuance_ref: {{DOCUMENT_ISSUANCE_REF}}
document_bridge_ref: {{DOCUMENT_BRIDGE_REF}}
document_issuance_receipt: {{DOCUMENT_ISSUANCE_RECEIPT}}
delivery_branch: {{DELIVERY_BRANCH}}
orchestrator_task_id:
issue_key:
policy_refs: []
normative_refs: []
exception_refs: []
domain_impact: required
domain_impact_reason:
domain_review_ref:
domain_supervision_state: pending
domain_supervision_ref:
domain_decision_ref:
domain_contexts: []
domain_model_refs: []
actor_roles:
  - developer
related_control_plane: docs/architecture/control-plane.md
related_project: {{RELATED_PROJECT}}
related_design: []
source_refs: []
quality_axes:
  - WHOLE
  - GOAL
  - EVIDENCE
tags:
  - docs/task
---

# {{DOC_ID}} {{TITLE}}

- Type: task
- Document ID: {{DOC_ID}}
- Status: draft
- Completion Mode: functional
- Execution Contract: v1
- Task Contract Revision: 1
- Loop State: ready
- Risk Tier: low
- Checkpoint Layout: single
- Workstream Kind: {{WORKSTREAM_KIND}}
- Code Baseline Ref: {{CODE_BASELINE_REF}}
- Document Issuance Ref: {{DOCUMENT_ISSUANCE_REF}}
- Document Bridge Ref: {{DOCUMENT_BRIDGE_REF}}
- Document Issuance Receipt: {{DOCUMENT_ISSUANCE_RECEIPT}}
- Delivery Branch: {{DELIVERY_BRANCH}}
- Orchestrator Task ID:
- Issue Key:
- Domain Contract: v2
- Domain Impact: required
- Domain Impact Reason:
- Domain Review Ref:
- Domain Supervision State: pending
- Domain Supervision Ref:
- Domain Decision Ref:
- Domain Contexts:
- Domain Model Refs:
- Actor Roles: developer
- Current Checkpoint:
- Owner:
- Created: {{DATE}}
- Updated: {{DATE}}
- Current Focus:
- Related Control Plane: docs/architecture/control-plane.md
- Related Project: {{RELATED_PROJECT}}
- Related Design:

## Purpose

이 task가 해결하려는 목적을 적습니다.

## Task Placement Check

- 이 문서 번호가 최신 `origin/main` 문서 집합에서 직렬 발급되고, 코드 baseline에는 docs-only issuance bridge로 전달되었는지 확인합니다.
- `code_baseline_ref`, `document_issuance_ref`, `document_bridge_ref`, `delivery_branch`와 발급 receipt가 실제 Git 계보와 일치하는지 확인합니다.
- 왜 이 작업이 연결 project 아래의 `task`여야 하는지 적습니다.
- 왜 별도 `project`를 발급하지 않아도 되는지 적습니다.

## Domain Model Alignment

- `docs/design/context-map.md`에서 target bounded context를 확인합니다.
- 기능·업무 의미·용어·상태·API/event를 다루면 exact authoritative/current `domain_model_refs`와 적용 `BR-*`, `CMD-*`, `EVT-*`, `SCN-*`를 Goal Inventory/References에 연결합니다.
- domain 영향이 없으면 `domain_impact: none`과 구체적인 이유를 적습니다.
- code/config 관찰만으로 domain rule을 만들지 않고 model gap은 attention으로 전환합니다.
- 구현 전 AI Domain Expert가 target model과 기대 책임을 확인하고, 의미 있는 코드·DB·API·event·test 변경 뒤에는 exact implementation bytes를 다시 감독합니다.
- `active` 이후에는 `domain_supervision_state`와 `domain_supervision_ref`가 필요합니다. `decision-required` 또는 `blocked-conflict`는 구현·모델·임시 편차 중 사용자가 선택해야 할 문제를 Board에 표시하고, 해결 전 closeout을 막습니다.
- 사용자가 코드 변경 또는 모델 변경을 선택하면 그 작업을 수행한 뒤 새 `aligned` review를 발행합니다. 임시 편차만 exact human decision receipt, 위험 수용과 만료 시각으로 제한적으로 closeout할 수 있습니다.

## Whole-System Anchor

- 이 task가 전체 시스템 목표 중 무엇을 직접 보존하는지 적습니다.
- 어떤 control-plane 항목, design invariant, handoff를 깨면 안 되는지 적습니다.

## Completion Mode Notes

- 지원 mode: `functional`, `design-lock`, `decision-lock`, `investigation`, `integration`, `migration`, `operational-baseline`, `remediation`, `decommission`
- 기본값은 `functional`입니다.
- `functional`이 아니라면 왜 이 mode가 맞는지와 무엇이 closed state가 되는지 적습니다.

## Committed Outcome

- 이 task가 `done`일 때 실제로 새로 가능해져야 하는 기능, 실행 경계, locked state를 적습니다.
- 선택한 mode가 `functional`이 아니라면 authoritative artifact 또는 종료 상태를 구체적으로 적습니다.

## Goal Inventory

발급 시점에 잠그는 goal을 한 줄씩 적습니다. `Goal ID`는 후속 분해가 생겨도 유지합니다.

| Goal ID | Locked Goal | Done When | Normative Ref | Required Check |
| --- | --- | --- | --- | --- |
| G1 | 이 task가 닫히려면 반드시 성립해야 하는 핵심 목표 1 | 어떤 상태와 evidence가 있으면 이 goal을 닫을 수 있는지 | | |
| G2 | 이 task가 닫히려면 반드시 성립해야 하는 핵심 목표 2 | 어떤 상태와 evidence가 있으면 이 goal을 닫을 수 있는지 | | |

## Scope

- 이 task가 포함하는 작업
- 직접 닫을 수 있는 기능 또는 실행 경계

## Out Of Scope

- 이 task가 포함하지 않는 작업
- 후속 task나 다른 시스템의 책임

## References

- 관련 프로젝트 문서
- 관련 설계 문서
- 관련 이슈, PR, 외부 문서

## Dependencies

- 선행 task 또는 선행 조건

## Policy And Standard Alignment

- 이 task에 적용되는 exact policy clause, normative standard version/rule, active exception을 적습니다.
- proposal report를 normative source로 사용하지 않습니다.
- 상위 rule과 task instruction이 충돌하면 실행을 계속하지 않고 attention request를 만듭니다.

## Execution Readiness

- baseline / reproduce command 또는 현재 상태 확인 방법
- `verify-fast`에 해당하는 가장 싼 관련 검사
- `verify-full`과 closeout 전 required checks
- 허용된 변경 surface와 forbidden action
- iteration / time / cost budget과 stop rule
- user approval 또는 external prerequisite가 필요한 capability

## WBS

`document-harness.yaml`이 `orchestrator.surface_owners.wbs_progress: orchestrator`를 선언하면 아래 표 대신 `- Orchestrator Ref: <system>:<locator>` 한 줄로 orchestrator의 마일스톤·WBS를 가리킬 수 있습니다. 이때 진행률 완료 판정은 orchestrator가 소유하며, 표와 참조를 함께 두어 이중 원장을 만들지 않습니다. 하네스 소유이면 표를 유지합니다.

Superpowers 실행 계획이 필요하면 해당 계획 ref와 각 검증 가능한 단계의 산출물·검사를 아래 `W#` 마일스톤에 연결합니다. 현재 task/checkpoint가 의도 확인, 설계 결정, 계획 실행, 완료 검증 중 어디까지 근거로 닫혔는지 기록합니다.

| ID | Work Item | Status | Progress | Notes |
| --- | --- | --- | --- | --- |
| W1 | Define work breakdown | Todo | 0% | |
| W2 | Execute implementation | Todo | 0% | |
| W3 | Verify and close | Todo | 0% | |

## Overall Progress

- 0%

## Execution Loop

- current checkpoint: 실행 전에는 비워 둘 수 있고, `active` 실행을 시작하면 `docs/checkpoints/<TASK-ID>-execution.md` source path를 연결합니다.
- 여러 작업자가 병렬로 같은 task를 수행하면 `checkpoint_layout: per-assignment`와 `checkpoint_ref: docs/checkpoints/<TASK-ID>/`를 쓰고 배정마다 `docs/_templates/execution-assignment-checkpoint.md`로 `<assignment>.md`를 만듭니다. 이때 `loop_state`는 배정 checkpoint들의 파생 집계입니다.
- checkpoint는 current resume snapshot이고 이 task의 `Status`는 append-only milestone/decision history입니다.
- lifecycle `status`와 `loop_state`를 섞지 않습니다.

| Field | Current Value |
| --- | --- |
| Current hypothesis | |
| Last action / evidence delta | |
| Next actor / next action | |
| Resume when | |
| Open attention / risk | |

## Attention And Decision Log

`decision_log`가 orchestrator 소유이면 이 표 대신 `- Orchestrator Ref: <system>:<locator>`를 둘 수 있습니다. 사람 결재 영수증과 Goal Verification evidence는 계속 하네스가 소유합니다.

| Receipt / Request ID | Kind | Status | Revision Fence | Decision / Requested Response | Recorded By / At |
| --- | --- | --- | --- | --- | --- |
| | | | | | |

## Completion Criteria

1. 검증 가능한 종료 조건을 적습니다.
2. 가능하면 실제 실행, 증적, 상태 변화 관점으로 씁니다.

## Completion Evidence

- 선택한 `Completion Mode`를 닫는 데 필요한 로그, 문서, 측정치, 상태 변화, 운영 근거를 적습니다.
- 어떤 evidence가 있으면 충분하고, 어떤 evidence만으로는 부족한지도 적습니다.

## Outputs / Handoff

- 이 task가 닫힐 때 다음 task, project, downstream system으로 무엇을 넘기는지 적습니다.
- output path, operator note, residual risk, next consumer가 있으면 적습니다.

## Quality Axes In Scope

| Axis | Why It Matters Here | Required Evidence |
| --- | --- | --- |
| WHOLE | 전체 시스템 목표를 무엇으로 보존하는가 | |
| GOAL | 발급 시점 goal이 축소되지 않았음을 무엇으로 보이는가 | |
| EVIDENCE | closeout 증빙이 무엇인가 | |

## Goal Verification

`Goal Inventory`의 각 `Goal ID`를 1:1로 다시 적고 현재 상태와 evidence를 기록합니다.

| Goal ID | Status | Evidence | Notes | Verification Receipt |
| --- | --- | --- | --- | --- |
| G1 | Pending | | | |
| G2 | Pending | | | |

## Completion Guardrails

- 기존 Purpose를 더 작은 하위 조각으로 축소해 `done` 처리하지 않습니다.
- 남은 핵심 목표를 후속 task나 project로 넘겼다면 이 task는 `done`이 아니라 `active`, `blocked`, `superseded`, `cancelled` 중 하나여야 합니다.
- `done`으로 닫기 전 `Goal Inventory`와 `Goal Verification`을 맞추고 `./docs/bin/validate-closeout.sh`를 통과해야 합니다.
- `execution_contract: v1` task는 unresolved attention 없이 `loop_state: succeeded`이고 required execution/verification receipt가 연결되어야 닫습니다.
- AI proposal, stale approval, expired exception은 completion evidence가 될 수 없습니다.
- `Related Control Plane`, `Whole-System Anchor`, `Outputs / Handoff`, `Quality Axes In Scope` 없이 부분 작업을 고립된 local task처럼 닫지 않습니다.
- 새 `project`를 만들 수 있는지 먼저 묻지 말고, 왜 이 작업이 현재 project 아래 `task`인지 먼저 정렬합니다.
- `Completion Mode`는 terminal condition이어야 하며 `implementation-only`, `test-only`, `documentation-only`, `analysis-only` 같은 phase 이름을 쓰지 않습니다.

## Risks / Open Questions

- 없음

## Status

- {{DATE}}: task 문서 생성.
