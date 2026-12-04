---
type: guide
title: execution-method
status: current
owner: document-harness maintainers
created: 2026-12-05
updated: 2026-12-05
related_project: []
related_task: []
related_design:
  - docs/architecture/execution-loop-plane.md
  - docs/architecture/harness-adoption-plane.md
source_refs:
  - https://www.anthropic.com/engineering/harness-design-long-running-apps
  - https://code.claude.com/docs/en/best-practices
  - https://openai.com/index/harness-engineering/
  - https://developers.openai.com/codex/learn/best-practices
  - docs/EXECUTE.md
tags:
  - docs/guide
  - execution
  - method-provider
---

# Execution method

## Purpose

document-harness가 설치된 프로젝트에서 "일을 어떻게 수행하는가"(작업 방법)를 정합니다. 하네스는 목표·승인·도메인 권위·근거를 유지하고, 작업 방법은 교체 가능한 method provider가 제공합니다. 2.0부터 기본 provider는 `native`, 즉 사용 중인 AI 도구가 기본으로 제공하는 계획·리뷰·검증 기능입니다. 외부 플러그인은 필수가 아닙니다.

절차를 세세하게 지시하지 않는 것이 원칙입니다. 하네스는 지켜야 할 경계(승인, 도메인 권위, 검증 통과)만 고정하고, 그 안에서 어떤 순서와 도구로 일할지는 모델과 provider의 판단에 맡깁니다.

## Responsibility

| 소유자 | 책임 | 남기는 결과 |
| --- | --- | --- |
| document-harness | 목표, 범위, 정책·지침·추진안, 도메인 권위, 승인, task/checkpoint, 근거, 중단·재개·인계 | canonical 문서와 영수증 |
| method provider | 요구 구체화, 설계, 실행 계획, 구현, 원인 조사, 리뷰, 완료 전 검증 방법 | 기존 task에 연결된 계획·검사·리뷰 근거 |
| AI 도구 | 두 계약을 적용해 승인된 작업 수행 | 실제 실행 결과와 최신 checkpoint |

provider는 정책·승인·도메인 권위를 부여하지 않습니다. 하네스도 provider 사용 기록만으로 성공을 판정하지 않습니다.

## Method Provider

`document-harness.yaml`에 선언하며, 선언이 없으면 기본값이 적용됩니다.

```yaml
method:
  provider: native                   # 기본값. superpowers, none 또는 다른 provider 식별자 가능
  on_unavailable: record-lower-grade # 기본값. block이면 provider 없이 실행하지 않음
```

| provider | 의미 | 가용성 |
| --- | --- | --- |
| `native` | AI 도구의 내장 기능. Claude Code는 plan mode, `/goal`, `/code-review`, subagent, Stop hook 검증. Codex는 `/plan`, `/review`, 실행 계획 문서 | 도구가 실행 중이면 항상 가용 |
| `superpowers` | [Superpowers](superpowers-integration.md) 플러그인의 스킬 세트 | 플러그인이 설치·활성화된 세션에서만 가용 |
| `none` | 작업 방법을 선언하지 않음 | 해당 없음 |
| 그 밖의 식별자 | 프로젝트가 정한 provider. 아래 네 단계를 자기 방법으로 대응시켜 근거에 적음 | 프로젝트 정의 |

- provider를 적용했으면 checkpoint `method_grade: verified`, 일부 단계만 적용했으면 `partial`을 기록합니다.
- provider가 없거나 읽을 수 없으면 기본 동작(`record-lower-grade`)은 실행을 막지 않습니다. `METHOD_PROVIDER_UNAVAILABLE`과 수행하지 못한 단계, 재개 위치를 checkpoint에 남기고 `method_grade: unavailable`로 기록합니다. 완료 주장은 하네스 근거(실제 검사·영수증·Goal Verification)로만 합니다.
- `provider: none`이면 `method_grade: not-applicable`을 씁니다. `on_unavailable: block`이면 provider가 없을 때 `running`·`succeeded` checkpoint를 만들 수 없습니다(`validate-execution-loop.sh`가 거부).
- 등급은 승인·도메인 권위·완료 판정을 대신하지 않습니다.

## Intent To Completion

delivery 작업은 아래 네 단계의 결과가 task/checkpoint에 연결되어 있으면 됩니다. 이미 유효한 설계·계획·승인은 재사용하고 빈 단계만 수행합니다. 각 단계를 어떻게 수행할지는 provider가 정합니다.

| Phase | 확인할 결과 | Harness record | native 예시 |
| --- | --- | --- | --- |
| Intent | 목적, 영향받는 사람, 완료 조건, 비범위 | task의 Purpose, Goal Inventory, Scope | 요청이 불명확하면 질문, 명확하면 바로 진행 |
| Design | 접근과 tradeoff, 필요한 사람의 설계 결정 | 설계 ref를 task References와 checkpoint evidence에 연결 | plan mode, Codex `/plan` |
| Milestones | 검증 가능한 구현 단계 | 계획 ref와 `W#` WBS, checkpoint next action | 작은 일은 일회성 계획, 복잡한 일만 저장소에 남는 실행 계획 |
| Completion | 실제 검사 결과와 독립 리뷰 | checkpoint evidence와 Goal Verification을 Goal ID별로 대조 | `./docs/bin/verify`, `/code-review`, Codex `/review`, 새 컨텍스트의 리뷰어 |

미완료 WBS, 미해결 attention 또는 필요한 승인·검사가 남으면 `succeeded`/`done`으로 닫지 않습니다. 스킬 사용만을 증명하는 빈 체크박스나 두 번째 상태 원장을 만들지 않습니다.

## Resume

컨텍스트 압축·AI 도구 변경·새 세션·실패 후 재개 시 canonical task와 최신 checkpoint를 먼저 복구합니다. 완료된 단계와 실제 Git/검증 근거를 확인하고 미완료 단계부터 이어갑니다. provider가 별도 계획 파일을 만들었다면 checkpoint에서 정확한 경로로 참조합니다.

## Evidence

기존 checkpoint의 action/evidence/next-action 영역에 다음을 남깁니다. 별도 lifecycle enum이나 승인 영수증 형식을 만들지 않습니다.

- 사용한 provider와 `method_grade`
- 실행한 검사와 결과, 리뷰 지적과 미해결 사항
- 다음 행동, 담당자, 중단 이유와 재개 위치

## References

- [Superpowers integration](superpowers-integration.md): `provider: superpowers`를 선택했을 때의 스킬 대응과 설치 권고
- `docs/_indexes/execution-loop-policy.yaml`: `method_provider` 기본값과 등급 어휘
- `docs/lib/harness-profile.mjs`: `method` 설정 해석

## Change Log

- 2026-12-05: 2.0에서 method provider 계약을 이 문서로 분리하고 기본 provider를 `native`로 바꿨다. Superpowers는 선택 provider가 됐다.
