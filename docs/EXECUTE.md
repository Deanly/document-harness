---
type: guide
title: execute
status: current
owner: Codex
created: 2026-07-15
updated: 2026-08-19
related_design:
  - docs/architecture/control-plane.md
  - docs/governance/policy-to-evidence.md
  - docs/governance/initiative-governance.md
  - docs/architecture/execution-loop-plane.md
  - docs/architecture/human-control-view-plane.md
source_refs:
  - docs/_indexes/execution-loop-policy.yaml
  - docs/guide/governance-authoring-assistance.md
  - docs/guide/execution-loop-operations.md
tags:
  - docs/guide
  - execution-entry
  - orchestration
---

# Execute

- Type: guide
- Status: current
- Owner: Codex
- Created: 2026-07-15
- Updated: 2026-08-01
- Related Design: docs/architecture/control-plane.md; docs/governance/policy-to-evidence.md; docs/governance/initiative-governance.md; docs/architecture/execution-loop-plane.md; docs/architecture/human-control-view-plane.md

## Purpose

Superpowers is a required execution-method dependency. Follow `docs/guide/superpowers-integration.md`: read `superpowers:using-superpowers` and applicable installed skills before work; preserve document-harness goals, authority, approvals, checkpoints, and evidence as the continuity contract. Resume existing approved work instead of restarting it. Record missing skills as `SUPERPOWERS_UNAVAILABLE` and do not claim dependent execution is verified. The integration guide defines routing, recovery, adoption, and evidence requirements for both Codex and Claude.

이 문서는 loop-enabled task를 시작하거나 재개할 때 사용하는 **단일 orchestration index**입니다. schema와 상세 설명을 복제하지 않고, 무엇을 어떤 순서로 읽고 어떤 gate에서 진행·중단·handoff할지만 고정합니다.

## Superpowers Method Gate

실행 전 `docs/guide/superpowers-integration.md`의 **Intent To Completion** 순서를 현재 task에 적용합니다. Intent는 Purpose·Goal Inventory·완료 조건으로, Design은 승인 상태가 확인된 설계 ref로, Milestones는 계획 ref와 `W#` WBS로, Completion은 checkpoint evidence와 Goal Verification으로 연결합니다. 이미 유효한 결과는 재사용하고 빠진 단계부터 이어갑니다. 적용되는 설치 스킬을 실제로 읽고 수행한 근거와 조정 이유를 checkpoint에 남깁니다. 필요한 설계 결정·스킬·근거가 없으면 해당 실행 또는 완료 주장을 중단합니다.

## Load Order

아래 11단계는 전체(full) 순서입니다. orchestrator 아래의 작업자처럼 역할이 정해진 세션은 먼저 `docs/_indexes/context-packets.yaml`의 `minimal_profiles`에서 자기 역할 묶음(`always`)만 읽고, 트리거가 생길 때만 `on_demand` 항목과 `expands_to` packet으로 넓힙니다. 최소 묶음도 거버넌스 gate와 authority 확인을 생략하지 않으며 task가 exact ref로 고정한 정책·지침·추진안은 항상 직접 읽습니다. 다음 순서만 기본으로 읽고, 관련 없는 문서 전체를 broad-load하지 않습니다.

1. repository `AGENTS.md`
2. 이 문서와 `docs/guide/governance-authoring-assistance.md`의 Mandatory Governance Preflight
3. current task의 lineage metadata와 `related_project`
4. current project와 그 source가 소유한 `related_initiative`
5. active이고 승인된 추진안의 outcome/scope, policy relation, guideline disposition과 exact refs
6. current task 전체와 `task_contract_revision`
7. current `checkpoint_ref`; `ready` draft의 첫 실행이면 checkpoint template
8. 추진안과 task/checkpoint가 exact ref로 고정한 effective policy, required guideline/normative standard, exception, human/repository directive
9. affected bounded context의 authoritative/current DDD model, role packet와 latest AI Domain Expert supervision review
10. task가 직접 참조하는 design, guide, QA와 relevant validator
11. 필요한 approval/decision receipt와 evidence source

proposal report, search hit, browser snapshot, chat history는 effective authority를 대체하지 않습니다. 방금 바뀐 source는 index/RAG가 아니라 직접 읽습니다.

## Governance Gate

정책·지침·추진안은 project/task가 선택적으로 참고하는 배경 문서가 아니라 실행 전에 확인해야 하는 상위 거버넌스입니다.

1. source revision/hash와 approval receipt를 확인해 current/fresh authority인지 판정합니다. modern lineage의 추진안은 `docs/lib/initiative-authority.mjs`가 canonical 문서·register/catalog·repository JSON activation receipt를 함께 검증해야 하며 frontmatter의 `approved` 문자열만으로 통과하지 않습니다.
2. 정책의 WHY·비가역 경계, 지침의 HOW·적용/검증 수준, 추진안의 outcome·scope를 서로 분리해 적습니다.
3. task action과 acceptance가 세 surface를 모두 준수하는지 확인합니다.
4. project/task는 delivery를 구체화할 수 있지만 policy/guideline/initiative를 약화하거나 새 의미로 재해석할 수 없습니다.

필수 source가 없거나, required governance가 미승인·stale이거나, 관계가 충돌하거나, 요청이 추진안 scope/out of scope를 바꾸면 실행하지 않고 human attention을 만듭니다. proposal과 migration candidate는 검토 대상이지 effective 실행 권한이 아닙니다.

명시된 legacy bridge는 exact policy/normative refs와 기존 승인 경계를 유지하는 동안만 실행할 수 있습니다. 추진안 연결 공백은 attention으로 노출하되 migration을 핑계로 기존 authority를 임의 변경하지 않습니다.

## Start Gate

실행 전에 다음을 답할 수 있어야 합니다.

- 목표와 `Goal ID`, 완료 조건, out of scope는 무엇인가?
- 적용되는 정책 WHY/경계, required 지침 HOW/검증, 승인된 추진안 outcome/scope와 exact revision은 무엇인가?
- project/task action이 추진안 lineage와 일치하고, 미승인 후보나 stale source에 기대지 않는가?
- 누가 다음 actor이고 어떤 authority로 행동하는가?
- 적용되는 policy/directive exact revision은 무엇인가?
- baseline 또는 reproduce 방법과 가장 싼 관련 검사는 무엇인가?
- 허용된 변경 surface, forbidden action, risk tier는 무엇인가?
- 예산 모드(`execution_loop.budget_mode`: `enforced`/`advisory`/`none`), iteration/time budget과 stop condition은 무엇인가?
- user approval, external result, secret, production access가 필요한가?
- 영향을 받는 bounded context와 exact model bytes는 무엇이며, AI Domain Expert가 delivery boundary·업무 의미·예상 구현을 감독한 current review가 있는가?

하나라도 작업 결과를 바꿀 정도로 비어 있으면 구현하지 않고 정확한 attention을 만듭니다.

fresh한 goal, task contract, policy, initiative, directive와 approval이 현재 action을 이미 허용하면 turn마다 다시 승인받지 않습니다. goal과 non-waivable boundary를 바꾸지 않는 routine·가역·저위험 구현 세부사항은 agent가 판단합니다. 새 승인은 기존 결정에서 material delta가 생기거나 human-only risk/authority boundary를 넘을 때만 요청합니다.

## Execute Loop

1. policy/guideline/initiative preflight 결과와 task contract의 exact authority refs를 pin합니다.
2. baseline 또는 reproduce check를 먼저 실행합니다.
3. 한 번에 하나의 hypothesis만 둡니다.
4. 작고 가역적인 bounded action 하나를 수행합니다.
5. 가장 관련성 높은 fast check를 실행합니다.
6. 의미 있는 코드·DB·API·event·test 변경이면 AI Domain Expert가 current model과 exact implementation bytes를 대조합니다.
7. `aligned`이면 supervision review를 연결합니다. 불일치면 코드 변경, 모델 변경, 임시 편차, 중단 선택지와 engineering 권고를 Board decision package로 만들고 `decision-required` 또는 `blocked-conflict`로 전환합니다.
8. last action, evidence delta, risk, next actor/action, resume condition과 domain supervision ref를 checkpoint에 반영합니다.
9. durable command/test/review/decision receipt를 연결합니다.
10. 진전이 있으면 다음 bounded loop로 이어가고, 없으면 hypothesis를 재검토하거나 stop rule을 적용합니다.

checkpoint는 current resume snapshot이고 task `Status`는 append-only milestone history입니다. tool call마다 기록하지 않고 attention, session handoff, validation result, stop/resume, completion barrier처럼 복구 가치가 있는 경계에서 갱신합니다.

## State Routing

| Loop State | Required Action |
| --- | --- |
| `ready` | contract를 확인하고 baseline 뒤 첫 bounded attempt를 시작 |
| `running` | hypothesis 하나, action 하나, fast verification 하나를 수행 |
| `awaiting_user` | exact question, recommendation/alternatives, impact, resume condition을 사용자에게 제시 |
| `awaiting_external` | source revision을 확인하고 외부 관찰 조건과 재확인 시점을 기록 |
| `needs_review` | 계약 변경 없이 필요한 독립 review disposition을 수집 |
| `stopped` | stop reason을 해소한 receipt/directive와 증가한 `attempt_seq` 없이는 재개 금지 |
| `succeeded` | 아직 lifecycle `done`이 아니므로 Goal Verification과 closeout gate 실행 |

authority 또는 policy 충돌로 현재 attempt를 실행할 수 없으면 `stopped / CONFLICT`와 human attention을 사용합니다. 단순히 독립 검토가 필요한 상태를 `CONFLICT`로 과장하지 않습니다.

중단은 충돌하거나 승인에 의존하는 최소 task/action에 국소화합니다. 다른 작업을 계속하려면 blocked action과의 dependency가 없고 자체 governance/domain authority가 current임을 evidence로 확인합니다. “독립적이다”라는 설명만으로 우회하지 않습니다.

## Evidence Barrier

`succeeded` 전에 다음이 모두 필요합니다.

- task contract/source revision과 policy/guideline/initiative preflight에 연결된 evidence
- required fast/full check와 필요한 review receipt
- unresolved attention 없음
- goal별 verification evidence
- scope drift, validator weakening, test 삭제·완화가 없음
- current task·model·implementation exact bytes에 고정된 AI Domain Expert supervision review가 `aligned`, 또는 사람이 명시적으로 위험·만료를 수용한 temporary deviation

AI가 `done`, `approved`, `passed`라고 쓴 문자열은 receipt나 human authority가 아닙니다. 정적 validator는 schema와 ref를 검사할 뿐 실제 command 실행과 승인 주체를 증명하지 않습니다.

## Stop And Ask

다음 조건에서는 추측하거나 범위를 넓히지 않습니다.

- goal, acceptance, authority, directive가 불명확하거나 충돌함
- required policy/guideline/initiative가 missing, stale, unapproved이거나 delivery scope와 충돌함
- task contract 변경, scope 확대, 비가역 action이 필요함
- high/critical risk, secret, production, external write가 필요함
- 동일 실패/no-progress 또는 `enforced` 예산 모드의 iteration/time budget 한도 도달 (`advisory`·`none`에서는 orchestrator가 예산 중단을 결정)
- validator나 completion criterion을 약화해야 통과할 수 있음
- checkpoint만으로 안전하게 재개할 수 없음

`stopped` checkpoint에 reason, attention, next actor/action, `resume_when`을 남깁니다.

## Closeout

1. `loop_state: succeeded`와 terminal checkpoint를 확인합니다.
2. Goal Inventory와 Goal Verification을 1:1로 맞춥니다.
3. 각 goal evidence가 resolvable receipt/artifact를 가리키는지 확인합니다.
4. WBS, residual risk, outputs/handoff를 정리합니다.
5. relevant project-specific check와 adopted-target validator를 실행합니다.
6. `validate-domain-supervision.sh --closeout`으로 미해결 의미 충돌·사람 결정·stale implementation fence가 없는지 확인합니다.
7. 검증을 통과한 source만 `done`으로 전환합니다.

## Verification

### Adopted Repository

target repository에서는 설치된 execution-loop validator, `document-harness.yaml`이 지정한 project-owned quality command, installation verifier를 실행합니다. `quality.fast`, `quality.full`, `quality.continuous`는 문자열을 복사해 추측하지 말고 현재 repository 설정에서 직접 읽습니다. View profile이 설치된 경우 `human-view doctor|test|snapshot`이 기본 command입니다.

```bash
./docs/bin/validate-execution-loop.sh --all
./docs/bin/harness-adopt verify --target .
git diff --check
```

### Public Distribution Source Only

아래 validator는 public `document-harness` distribution 자체의 release surface를 검증합니다. adopted target 설치 계약에는 포함되지 않으며, target에서 존재한다고 가정하거나 실행하지 않습니다.

```bash
./docs/bin/validate-codex-readiness.sh
./docs/bin/validate-harness-foundation.sh
./docs/bin/validate-doc-retrieval.sh
./docs/bin/validate-domain-supervision.sh --all
./docs/bin/validate-closeout.sh --all
```

## Human Handoff

handoff에는 최소한 goal, task/attempt/checkpoint revision, last valid evidence, next actor/action, alternatives/impact, residual risk, resume condition을 포함합니다. 승인이나 material decision이 필요하면 지금까지 한 일, 결정이 필요한 이유, 기존 결정에서 달라지는 material delta, 추천 action, 승인·비승인 효과와 계속 가능한 독립 작업을 configured `presentation.locale`로 먼저 설명합니다. exact requested response는 사람이 이해할 수 있는 선택이어야 하며 opaque ID/hash/token 복사를 요구하지 않습니다. 기술 fence는 별도 evidence metadata로 제공합니다. local human view가 있다면 같은 source revision과 freshness를 보여주되 view 자체를 authority로 취급하지 않습니다.

## References

- authority와 policy promotion: `docs/governance/policy-to-evidence.md`
- 거버넌스 역할 분리, 사용자 작성 지원과 mandatory preflight: `docs/guide/governance-authoring-assistance.md`
- 추진안과 project lineage: `docs/governance/initiative-governance.md`
- machine state/stop/defaults: `docs/_indexes/execution-loop-policy.yaml`
- state/checkpoint/receipt contract: `docs/architecture/execution-loop-plane.md`
- 운영 예외와 failure response: `docs/guide/execution-loop-operations.md`
- 사용자 projection: `docs/guide/human-control-view.md`
- projector/API/SSE/freshness/security: `docs/architecture/human-control-view-plane.md`

## Change Log

- 2026-08-19: 이미 정한 authority의 반복 승인을 금지하고 bounded agent discretion, human-readable decision package와 최소 범위 차단을 추가했다.
- 2026-07-18: policy/guideline/initiative를 project/task 실행 전 mandatory governance gate로 추가하고 freshness, approval, lineage와 conflict stop을 고정했다.
- 2026-07-15: loop-enabled task의 load order, start gate, state routing, evidence barrier, closeout과 handoff를 단일 실행 진입점으로 정리했다.
