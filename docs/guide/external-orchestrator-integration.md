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
