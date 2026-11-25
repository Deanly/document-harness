---
type: guide
title: external-orchestrator-integration
status: current
governance_role: operational-guidance
owner: document-harness maintainers
created: 2026-11-26
updated: 2026-11-26
related_project: []
related_task: []
related_design:
  - docs/governance/policy-to-evidence.md
  - docs/architecture/execution-loop-plane.md
  - docs/architecture/harness-adoption-plane.md
standard_refs: []
source_refs:
  - docs/_templates/document-harness.yaml
  - docs/lib/harness-profile.mjs
  - docs/lib/external-approval.mjs
tags:
  - docs/guide
  - orchestrator
  - integration
---

# external-orchestrator-integration

- Type: guide
- Governance Role: operational-guidance
- Created: 2026-11-26
- Updated: 2026-11-26
- Related Project:
- Related Task:
- Related Design: docs/governance/policy-to-evidence.md; docs/architecture/execution-loop-plane.md; docs/architecture/harness-adoption-plane.md

## Purpose

document-harness를 여러 AI 작업자를 조율하는 외부 orchestrator 아래에서 운영할 때의 vendor-neutral 계약을 정리합니다. 하네스는 목표·범위·거버넌스·도메인 권위·근거를 계속 소유하고, orchestrator는 사람 결재 원장·진행 상태·일정·예산처럼 자신이 더 잘 관리하는 surface를 선언적으로 넘겨받습니다. 설정이 없으면 하네스는 기존 standalone 동작을 그대로 유지합니다.

## Decision / Rule

- 모든 orchestrator 기능은 `document-harness.yaml`의 `orchestrator.enabled: true`와 `orchestrator.system`으로만 켭니다. 설정이 없거나 `enabled: false`이면 아래 기능은 모두 꺼집니다.
- 설정은 `docs/lib/harness-profile.mjs`가 읽고 검증합니다. 알 수 없는 surface, 하네스 소유 surface의 위임, enforced 예산과 orchestrator 예산 소유의 동시 선언은 설정 오류로 실패합니다.
- orchestrator는 승인·도메인 의미·정책을 새로 만들지 않습니다. 사람 결재 원장은 "그 사람이 그 bytes를 승인했다"는 사실의 신뢰 뿌리가 될 뿐입니다.

## External Approval Ledger

1. orchestrator가 사람 결재를 받으면 결재 ID, 결정 시각, 결정자, 승인 대상 bytes의 SHA-256을 원장에 남깁니다.
2. 작업자는 기존 영수증 형식 그대로 저장소 receipt를 만들고 `externalAuthority`를 추가합니다(`docs/_templates/external-authority-ref.json`). `decider`는 `decidedBy.identifier`, `sourceDigest`는 영수증이 승인하는 digest와 같아야 합니다.
3. `orchestrator.external_approval.verify_command`(argv 목록)를 설정합니다. 하네스는 영수증마다 아래 요청을 stdin으로 한 줄 보냅니다.

```json
{"schemaVersion":1,"kind":"document-harness.external-approval-check","system":"<system>","approvalId":"<id>","decidedAt":"<RFC3339>","decider":"<identity>","sourceDigest":"sha256:<hex>","receiptRef":"docs/...json","receiptKind":"initiative-activation","subjectId":"I0001"}
```

4. 명령은 종료 코드 0과 함께 `{"schemaVersion":1,"status":"confirmed","approvalId":...,"decidedAt":...,"decider":...,"sourceDigest":...}`를 출력해야 합니다. 그 밖의 결과(미확인, 불일치, 실행 실패, `timeout_seconds` 초과)는 fail closed 합니다.
5. 검증 지점: `docs/lib/initiative-authority.mjs`, `domain-design-authority.mjs`, `domain-supervision-authority.mjs`, `human-presentation-authority.mjs`, `harness-adopt.mjs`의 human decision 판독, Board projection, `./docs/bin/validate-external-approval.sh --all`.
6. 도입 전에 만든 영수증은 `enforce_from`(RFC3339) 이전 결정이고 참조가 없을 때만 grandfather됩니다.

## Surface Ownership

`orchestrator.surface_owners`로 진행 상태(`progress_state`), WBS 진행률(`wbs_progress`), 결정 로그(`decision_log`), 현재 현황(`current_status`), 예산(`budget`)을 orchestrator 소유로 선언할 수 있습니다. 목표·범위·완료 기준·도메인 권위·거버넌스·근거는 항상 하네스 소유입니다. 표와 형식은 `docs/architecture/execution-loop-plane.md`의 Orchestrator-Owned Surfaces를 따릅니다.

| 사실 | 소유 | 하네스 문서 표현 |
| --- | --- | --- |
| 목표, 범위, 완료 기준 | 하네스 | task Goal Inventory, Scope, Completion Criteria |
| 도메인 의미, 정책·지침·추진안 | 하네스 | `docs/design/`, governance 문서와 영수증 |
| 근거, attention, `loop_state` | 하네스 | checkpoint `evidence`/`receipts`/`attention`, Goal Verification |
| 진행 상태, 현재 가설·다음 행동 | 선택 | checkpoint 값 또는 `orchestrator-ref:<system>:<locator>` |
| WBS·마일스톤 진행률 | 선택 | task `## WBS` 표 또는 `- Orchestrator Ref: <system>:<locator>` |
| 결정 로그 | 선택 | task `## Attention And Decision Log` 표 또는 참조 |
| 현재 현황 | 선택 | task `current_focus` 값 또는 참조 |
| 예산 | 선택 | `execution_loop.budget_mode` |

식별자는 task frontmatter `orchestrator_task_id: <system>:<id>`와 `issue_key`로 하네스 `T####`와 연결합니다.

## Provisional Numbering

기본 발급(`serial-main`)은 최신 `origin/main`과 일치하는 clean main에서 번호를 직렬 할당하고 main·delivery 브랜치 모두에 push해야 확정됩니다. orchestrator가 원격 반영을 결재로 통제하면 문서마다 결재가 생기므로 `orchestrator.numbering.mode: provisional`을 선택할 수 있습니다.

1. 작업자는 배정 브랜치에서 `./docs/bin/issue-doc-bridge.sh provisional -- task <slug> <P####>`를 실행합니다. 문서는 `docs/provisional/tasks/TMP-T-<8 hex>-<slug>.md`로 생성되고 commit·push는 하지 않습니다. 거버넌스 gate(추진안 activation receipt 확인 등)는 그대로 적용되며 initiative는 provisional로 발급할 수 없습니다.
2. 임시 ID는 다른 문서·checkpoint에서 정식 ID처럼 참조할 수 있습니다. provisional task도 `validate-execution-loop.sh` 대상이며 checkpoint `task_id`에 임시 ID를 쓸 수 있습니다. 임시 project 아래의 임시 task는 parent 확정 후 lineage 검증을 통과합니다.
3. 통합 담당은 통합 브랜치(예: orchestrator의 로컬 integration 브랜치)에서 `./docs/bin/issue-doc-bridge.sh finalize-provisional --dry-run`으로 할당 계획을 확인한 뒤 `finalize-provisional`을 실행합니다. 다음 번호 할당, 파일 이동, 참조 일괄 치환, checkpoint 파일·fence 재결속(`source_revision: working-tree`), `docs/receipts/document-provisional/<ID>-from-<hex>.json` 영수증 작성이 한 번에 일어나며 결과는 사람이 검토 후 commit합니다.
4. 충돌 검출: `validate-document-bridge.sh --all`은 임시 ID 형식·중복, 존재하지 않는 임시 ID 참조, 영수증과 문서 불일치, 서로 다른 브랜치가 같은 번호를 확정한 중복 정식 번호를 실패로 보고합니다. main 반영 전에는 `validate-document-bridge.sh --require-final --all`로 남은 provisional 문서를 막습니다.
5. 모드가 `serial-main`인데 `docs/provisional/`에 문서가 있으면 실패합니다.

### Dedicated Issuer Role

발급을 한 역할(예: orchestrator의 문서 발급 담당)에 맡기면 사람은 "이 역할이 승인된 추진안·project 아래에서 task/qa 번호를 발급·확정해도 된다"는 상시 승인 하나를 내립니다. 이 상시 승인은 번호 할당과 finalize 실행만 허용하며 initiative 발급, project 신규 발급, 범위·목표 변경, 원격 push 결재를 대신하지 않습니다. 상시 승인은 외부 승인 원장의 결재 ID로 기록하고 문서 발급 담당 역할 계약(`docs/_templates/roles/document-issuer.json`의 `standingApproval`)에 그 범위를 적습니다. 발급 담당은 finalize 결과와 검증 출력을 근거로 남기고, 범위 밖 요청은 사람 결재로 올립니다.

## Multi-Actor Checkpoints

여러 작업자가 한 task를 병렬로 맡으면 task에 `checkpoint_layout: per-assignment`와 `checkpoint_ref: docs/checkpoints/<TASK-ID>/`를 두고 배정마다 `docs/_templates/execution-assignment-checkpoint.md`로 `<assignment-id>.md`를 만듭니다. `orchestrator.checkpoint_layout: per-assignment`이면 `new-doc.sh`가 새 task에 이 layout을 기본으로 씁니다. 배정 ID는 orchestrator의 작업자 배정 ID를 소문자 slug로 쓰고 `actor_role`은 역할 계약 ID와 맞춥니다. task `loop_state`는 집계 결과로 갱신하며 각 배정 checkpoint는 자기 파일만 고칩니다. `next_actor: role:<id>`로 다음 담당 역할을 지정할 수 있습니다.

## Budget Mode

orchestrator가 시간·호출 횟수 강제 종료를 두지 않고 스스로 예산을 관리하면 `execution_loop.budget_mode`를 `advisory` 또는 `none`으로, `orchestrator.surface_owners.budget`을 `orchestrator`로 선언합니다. checkpoint의 `budget.mode`도 같은 값으로 씁니다. `advisory`는 숫자를 남겨 사람이 보게 하되 하네스가 중단을 강제하지 않고, `none`은 숫자 필드를 생략합니다. 기본값 `enforced`는 기존 10회·60분 한도와 사람 지시 연장을 유지합니다. 어느 모드에서도 NO_PROGRESS·SAFETY·CONFLICT 중단과 사람 결재 경계는 그대로입니다.

## Role Contracts

`docs/_templates/roles/`에 하네스 역할 계약(`ai-domain-expert`, `document-issuer`, `closeout-owner`)을 기계 판독 JSON으로 둡니다. 형식은 `docs/schemas/role-contract.schema.json`이고 `validate-harness-foundation.sh`가 `docs/lib/role-contracts.mjs`로 검사합니다. 각 계약은 `authorityRank`, `authorityLane`, `may`/`mayNot`, `requiredReads`, `contextPacket`, `outputs`와 orchestrator 작업자 지침에 바로 붙일 수 있는 `blocks`(title/text)를 가집니다. 권위 순서는 `docs/guide/ddd-domain-design.md`의 Authority Order With An External Orchestrator가 기준입니다. orchestrator별 binding 예시는 `docs/examples/orchestrator-roles/<system>/`에 두며 첫 예시는 `silverstone-agent-lab`입니다.

## Machine-Readable Output

- 모든 `docs/bin/validate-*.sh`는 `--json`을 받으면 사람용 출력 대신 `{"schemaVersion":1,"kind":"document-harness.validator-result","validator","status","exitCode","targets","failures":[{"message","paths"}],"warnings","summary"}` 한 개를 출력합니다. 종료 코드는 `--json` 없이 실행할 때와 같고 `--json` 없는 출력은 바뀌지 않습니다. 구현은 `docs/lib/validator-json.mjs`입니다.
- `./runtime/document-harness-view/bin/human-view export --json`은 `board.html`과 같은 검증된 스냅샷을 `snapshot.json`으로 함께 쓰고 경로·SHA-256·생성 시각을 JSON으로 출력합니다. orchestrator 화면은 이 스냅샷을 읽어 Board와 같은 사실을 보여줄 수 있으며, 스냅샷은 권위가 아니라 원본 문서·영수증의 투영입니다.

## Method Provider

계정·세션 전환으로 작업 방법 플러그인(기본 Superpowers)의 설치 상태가 세션마다 다를 수 있습니다. 하네스는 provider가 없을 때 실행을 막지 않고 checkpoint `method_grade: unavailable`로 기록합니다(기본 `method.on_unavailable: record-lower-grade`). 반드시 provider가 있어야 하는 저장소만 `block`을 선택합니다. 다른 provider를 쓰면 `method.provider`에 그 식별자를 적고, provider를 쓰지 않으면 `none`과 `method_grade: not-applicable`을 씁니다. 계약은 `docs/guide/superpowers-integration.md`의 Method Provider입니다.

## Authority Boundary

- 이 guide는 `docs/governance/policy-to-evidence.md`의 External Orchestrator Approval Ledger 계약을 운영 절차로 풀어 씁니다.
- orchestrator 조율 역할(PM 등)의 기록은 사람 결재가 아니며 `externalAuthority`가 될 수 없습니다.
- guide는 상위 rule을 완화하지 않습니다. 계약 변경 없이 독립 검토만 필요하면 `needs_review`, authority/policy 충돌로 실행할 수 없으면 `stopped / CONFLICT`와 human attention을 사용합니다.

## References

- `docs/governance/policy-to-evidence.md`
- `docs/schemas/external-authority-ref.schema.json`
- `docs/_templates/document-harness.yaml`

## Change Log

- 2026-11-26: 외부 orchestrator 연동 guide를 만들고 외부 승인 원장 확인 절차와 surface ownership을 추가했다.
