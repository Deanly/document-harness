---
type: guide
title: process-tiers
status: current
owner: document-harness maintainers
created: 2026-12-05
updated: 2026-12-05
related_project: []
related_task: []
related_design:
  - docs/architecture/control-plane.md
  - docs/architecture/execution-loop-plane.md
source_refs:
  - https://openai.com/index/harness-engineering/
  - https://developers.openai.com/cookbook/articles/codex_exec_plans
  - https://www.anthropic.com/engineering/harness-design-long-running-apps
tags:
  - docs/guide
  - execution
  - process-tiers
---

# Process tiers

## Purpose

모든 작업에 같은 무게의 절차를 요구하지 않습니다. 작업은 세 단계 중 조건을 만족하는 가장 가벼운 단계로 수행합니다. 절차가 가벼워져도 hook 강제와 `./docs/bin/verify`는 모든 단계에 적용됩니다.

## Tiers

| 단계 | 남기는 문서 | 읽을 것 | 사람 승인 |
| --- | --- | --- | --- |
| `light` | 번호 문서 없음. 필요하면 일회성 계획 | `AGENTS.md`와 변경 대상 | 없음 |
| `standard` | 기존 project 아래의 task와 checkpoint | `AGENTS.md`, task, checkpoint, task가 고정한 ref | 범위·위험이 바뀔 때만 |
| `governed` | 추진안 계보, 승인 영수증, 도메인 감독 review | `docs/EXECUTE.md`의 Governance Gate 전체 | 정책·지침·추진안 승인, 중대한 도메인 결정, 위험 수용 |

## Choosing A Tier

아래 조건을 위에서부터 확인해 처음 해당하는 단계를 씁니다. 확신이 없으면 더 무거운 단계를 고릅니다.

`governed`가 필요한 경우:

- 정책, 지침, 추진안을 만들거나 바꾼다.
- `docs/design/`의 도메인 모델이나 업무 의미(용어, 불변식, 수명 주기)를 바꾼다.
- 새 initiative 또는 project가 필요하거나, 승인된 추진안의 범위를 바꾼다.
- 되돌릴 수 없는 작업, 운영 환경·비밀 정보 접근, high/critical 위험, 정책 예외를 포함한다.

`standard`가 필요한 경우:

- 공개 API, DB 스키마, 이벤트 계약처럼 다른 팀이나 시스템이 의존하는 계약을 바꾼다.
- 한 세션에 끝나지 않거나, 다른 세션·도구·사람에게 인계할 수 있다.
- 여러 작업자가 병렬로 수행한다.
- 완료 기준을 나중에 근거와 대조해 닫아야 한다.

그 밖은 `light`입니다. 예: 오타와 문서 수정, 승인된 범위 안의 작고 되돌릴 수 있는 버그 수정, 테스트 보강, 의미가 바뀌지 않는 리팩터링, 조사와 질문 답변.

## Rules For Every Tier

- hook(`docs/bin/harness-guard`)은 단계와 무관하게 `docs/design/`, 사람 승인 영수증, 강제 계층의 편집에 사람 확인을 요구합니다.
- 턴을 끝내기 전에 `./docs/bin/verify --changed`가 통과해야 합니다.
- `light` 작업 도중 위 조건에 해당하는 사실을 발견하면 멈추고 단계를 올립니다. 이미 한 변경을 근거로 단계를 낮추지 않습니다.
- 진행 중인 task가 다루는 범위의 일은 그 task의 단계로 수행합니다.

## Setting The Floor

사람이 `document-harness.yaml`에서 저장소의 최소 단계를 정합니다.

```yaml
process:
  minimum_tier: light   # light(기본) | standard | governed
```

- `light`: 위 선택 규칙을 그대로 적용합니다.
- `standard`: 모든 변경에 task와 checkpoint를 요구합니다.
- `governed`: 1.x와 같이 모든 작업에 전체 절차를 요구합니다.

AI는 이 값을 스스로 낮추지 않습니다. `./docs/bin/verify --json`의 `minimumTier`로 현재 값을 확인할 수 있습니다.

## Standard Tier And Lineage

`standard`는 문서 종류를 줄이지 않고 요구 수준을 줄입니다. task는 지금처럼 계보 검증을 통과한 project 아래에서 `docs/bin/issue-doc-bridge.sh`로 발급합니다. 달라지는 점은 매 실행마다 Governance Gate 전체를 다시 읽지 않고 task가 고정한 exact ref만 확인한다는 것, 그리고 영향받는 bounded context가 없으면 도메인 감독 review를 요구하지 않는다는 것입니다.

## References

- `docs/EXECUTE.md`: 단계별 Load Order와 gate
- `docs/guide/enforcement-and-verification.md`: 모든 단계에 적용되는 강제 규칙
- `docs/lib/harness-profile.mjs`: `process.minimum_tier` 해석

## Change Log

- 2026-12-05: 2.0에서 light/standard/governed 세 단계를 도입했다.
