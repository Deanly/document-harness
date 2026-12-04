---
type: guide
title: harness-maintenance
status: current
owner: document-harness maintainers
created: 2026-12-05
updated: 2026-12-05
related_project: []
related_task: []
related_design:
  - docs/architecture/control-plane.md
source_refs:
  - https://www.anthropic.com/engineering/harness-design-long-running-apps
  - https://openai.com/index/harness-engineering/
tags:
  - docs/guide
  - maintenance
---

# Harness maintenance

## Purpose

하네스의 구성 요소에는 "모델이 이 일을 혼자서는 못 한다"는 가정이 들어 있고, 그 가정은 모델이 바뀌면 낡습니다. 문서도 시간이 지나면 실제와 어긋납니다. 이 문서는 하네스를 계속 가볍고 정확하게 유지하는 세 가지 주기 작업을 정합니다.

## Documentation Gardening

```bash
./docs/bin/doc-garden                      # 사람용 목록
./docs/bin/doc-garden --json               # 기계 판독 보고서
./docs/bin/doc-garden --max-age-days 90    # 기준 변경 (기본 180일)
./docs/bin/doc-garden --strict             # 발견 시 exit 1
```

보고만 하고 파일을 고치지 않습니다.

| 종류 | 의미 | 조치 |
| --- | --- | --- |
| `stale` | `current`/`active` 상태인데 오래 갱신되지 않은 문서 | 내용이 여전히 맞으면 `updated`를 갱신하고, 아니면 고치거나 `superseded`로 전환 |
| `broken-ref` | 존재하지 않는 저장소 경로를 가리키는 참조 | 경로를 고치거나 참조를 삭제. 도입 시 생성되는 파일을 가리키는 참조는 그대로 둘 수 있음 |
| `stalled-work` | 오래 갱신되지 않은 active task나 끝나지 않은 checkpoint | 재개, 중단 기록, 또는 닫기 |

주 1회 실행을 권합니다. 이 저장소는 `.github/workflows/doc-garden.yml`이 매주 실행해 결과를 job summary에 남깁니다. 발견 항목을 고치는 일은 `light` 단계 작업입니다. 단, `docs/design/`과 거버넌스 문서는 해당 절차를 따릅니다.

## Skill Trigger Evals

skill은 설명(description)이 맞는 요청에서만 로드됩니다. 설명을 바꾸면 발동이 달라지므로 평가 세트로 확인합니다.

- 세트: `.agents/skills/skill-evals.json`. 프롬프트 18개이며 skill마다 3개 이상, 어떤 skill도 로드되면 안 되는 프롬프트 3개를 포함합니다.
- 자동 검사: `node --test tests/adoption/skill-evals.test.mjs`. 설명이 자기 프롬프트의 핵심어를 담고 있는지 보는 어휘 기반 대리 지표이며, 실제 모델의 발동을 증명하지 않습니다.
- 모델 검사: skill 설명을 바꾸거나 모델을 바꾼 뒤에는 각 프롬프트를 새 세션에 넣어 `expected` skill이 로드되는지 직접 확인합니다. 어긋나면 설명을 고치고, 새로 발견한 오발동 사례를 세트에 추가합니다.

## Pruning Checklist For A New Model

새 모델을 쓰기 시작할 때 구성 요소를 하나씩 빼 보고 결과가 유지되는지 확인합니다. 한 번에 하나만 바꾸고, 같은 대표 작업 2~3개로 전후를 비교합니다.

| 구성 요소 | 들어 있는 가정 | 빼 보는 방법 | 유지 판단 기준 |
| --- | --- | --- | --- |
| 작업 단계 하한 | 가벼운 절차로는 품질이 떨어진다 | `process.minimum_tier`를 한 단계 낮춤 | 검증 실패·재작업이 늘지 않으면 낮춘 값 유지 |
| 예산 숫자 | 모델이 스스로 멈출 때를 모른다 | `execution_loop.budget_mode: none` | 반복 실패 시 스스로 사람을 호출하면 제거 |
| method provider | 내장 계획·리뷰로는 부족하다 | `method.provider: native` 또는 `none` | 완료 검증 통과율이 같으면 가벼운 쪽 유지 |
| 작업 skill | 절차를 알려 줘야 한다 | skill 하나를 임시로 비활성화 | 같은 결과가 나오면 skill을 줄이거나 삭제 |
| 진입 지침 문장 | 이 규칙을 말해 줘야 지킨다 | `AGENTS.md`에서 문장 하나 삭제 | hook·검증기가 이미 강제하는 규칙이면 삭제 |
| guard 보호 분류 | 사람 확인 없이는 위험하다 | 줄이지 않는 것이 기본 | 사람 결정으로만 `enforcement.guard.protect`를 줄임 |
| 검증기 | 이 오류가 실제로 발생한다 | 최근 실패 이력 확인 | 한 번도 실패를 잡지 못한 검사는 통합 후보 |

빼지 않는 것: 사람 승인 영수증, 도메인 모델 권위, 목표 고정, `verify`. 이들은 모델 능력이 아니라 권한과 책임의 경계입니다.

결과는 이 문서의 Change Log에 날짜, 모델, 뺀 항목, 판단을 한 줄로 남깁니다.

## References

- `docs/lib/doc-garden.mjs`, `.agents/skills/skill-evals.json`
- `docs/guide/process-tiers.md`, `docs/guide/execution-method.md`, `docs/guide/enforcement-and-verification.md`

## Change Log

- 2026-12-05: 2.0에서 문서 정원사, skill 발동 평가, 모델 교체 점검표를 추가했다.
