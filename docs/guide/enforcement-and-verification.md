---
type: guide
title: enforcement-and-verification
status: current
owner: document-harness maintainers
created: 2026-12-05
updated: 2026-12-05
related_project: []
related_task: []
related_design:
  - docs/architecture/control-plane.md
  - docs/governance/policy-to-evidence.md
source_refs:
  - https://code.claude.com/docs/en/hooks
  - https://code.claude.com/docs/en/sub-agents
  - https://developers.openai.com/codex/hooks
  - https://openai.com/index/harness-engineering/
tags:
  - docs/guide
  - enforcement
  - verification
---

# Enforcement and verification

## Purpose

지침은 참고 사항이고, 반드시 지켜야 하는 규칙은 결정적인 수단으로 강제합니다. 이 문서는 하네스가 강제하는 작은 규칙 집합, 단일 검증 명령, 독립 리뷰어를 설명합니다. 강제 집합은 의도적으로 작게 유지합니다. 새 규칙을 추가하기 전에 지침으로 충분한지 먼저 확인합니다.

## Enforced Rules

`docs/bin/harness-guard`가 Claude Code와 Codex의 hook으로 실행됩니다.

| 규칙 | 대상 | Claude Code | Codex |
| --- | --- | --- | --- |
| 도메인 진실 보호 (`domain`) | `docs/design/**` | 사람에게 확인 요청(`ask`) | 차단(`deny`) |
| 사람 승인 보호 (`approval_receipts`) | 사람 승인·결정·활성화·위임 영수증 JSON | 사람에게 확인 요청 | 차단 |
| 강제 계층 보호 (`enforcement`) | `docs/bin/validate-*.sh`, `docs/bin/verify`, `docs/bin/harness-guard`, `docs/lib/*.mjs`, `docs/_indexes/execution-loop-policy.yaml`, `.claude/settings.json`, `.codex/hooks.json`, `docs/_templates/hooks/` | 사람에게 확인 요청 | 차단 |
| 종료 전 검증 | 턴 종료(Stop) | `./docs/bin/verify --changed` 실패 시 종료를 막고 원인을 전달 | 같음 |

- Codex는 `ask` 결정을 지원하지 않으므로 차단합니다. 사람이 세션을 시작할 때 `DOCUMENT_HARNESS_GUARD_ALLOW=domain`(쉼표로 여러 개)을 지정하면 해당 분류를 그 세션에서 허용합니다. AI가 스스로 이 값을 설정하지 않습니다.
- 종료 전 검증이 같은 결과로 3회 연속 실패하면 더 막지 않고 종료를 허용합니다. 이때 AI는 재시도를 멈추고 사람에게 판단을 요청합니다. 검증기를 약화하거나 목표를 줄여 통과시키지 않습니다.
- `document-harness.yaml`의 `enforcement.guard.protect: [domain, approval_receipts]`처럼 보호 분류를 줄일 수 있습니다. 이 파일은 사람이 소유합니다.
- shell 명령은 경로와 쓰기 동작을 휴리스틱으로 판별합니다. hook은 가드레일이며 완전한 보안 경계가 아닙니다. CI에서 `./docs/bin/verify --all`을 함께 실행합니다.

## Install The Hooks

도입 CLI는 `.claude/settings.json`과 `.codex/hooks.json`을 프로젝트 소유 파일로 설치합니다. 파일이 없으면 템플릿으로 만들고, 이미 있으면 덮어쓰지 않습니다. 기존 설정이 있는 저장소에서는 `docs/_templates/hooks/claude-settings.json`과 `docs/_templates/hooks/codex-hooks.json`의 `hooks` 항목을 직접 병합합니다.

- Claude Code: `.claude/settings.json`의 `hooks.PreToolUse`와 `hooks.Stop`.
- Codex: `.codex/hooks.json`. 신뢰된 프로젝트에서만 로드되며, hook이 바뀌면 `/hooks`에서 다시 신뢰해야 합니다. 배포한 `hooks.json`의 최상위 구조는 Codex 문서 요약을 기준으로 작성했으므로, 도입할 때 사용 중인 Codex 버전에서 `/hooks`로 로드 여부를 확인합니다.

## Verify

```bash
./docs/bin/verify --changed            # 변경된 파일에 해당하는 검사만 (기본)
./docs/bin/verify --changed --base main # 브랜치 전체 변경 기준
./docs/bin/verify --all                # 모든 검사
./docs/bin/verify --list               # 검사 목록과 실행 조건
./docs/bin/verify --all --json         # 기계 판독 보고서 하나
```

- 실패한 검사는 실패 내용과 고치는 방법(`fix:`)을 함께 출력합니다.
- `--changed`는 작업 트리, staged, untracked 변경을 기준으로 검사를 고릅니다. 하네스 표면이 바뀌지 않았으면 바로 통과합니다.
- 개별 검증기(`docs/bin/validate-*.sh`)는 그대로 사용할 수 있고 모두 `--json`을 지원합니다.
- `document-harness.yaml`의 `quality.fast`/`quality.full`은 기본적으로 `verify --changed`/`verify --all`입니다.

## Independent Reviewer

완료 판정 전의 리뷰는 구현 대화를 보지 않은 새 컨텍스트가 수행합니다.

- Claude Code: `.claude/agents/ai-domain-expert.md`는 `Read`, `Grep`, `Glob`만 가진 읽기 전용 subagent입니다. 구현과 `docs/design/` 모델을 대조해 `aligned`, `decision-required`, `blocked-conflict` 중 하나를 반환하며 파일을 수정하지 않습니다.
- Codex 및 외부 orchestrator: 같은 역할 계약 `docs/_templates/roles/ai-domain-expert.json`을 새 세션의 역할 지침으로 사용합니다.
- 리뷰어의 판정은 감독 기록의 입력입니다. 감독 review 영수증은 호출한 쪽이 실제 읽은 파일과 revision에 묶어 기록하고, 중대한 의미 결정과 위험 수용은 사람이 합니다.

## Human Approval Stays Narrow

사람 승인이 필요한 경계는 정책·지침·추진안 승인, 도메인 모델의 중대한 변경, 위험 수용, 범위 변경입니다. 그 밖의 일상적이고 되돌릴 수 있는 결정은 AI가 내리고 근거를 남깁니다. hook은 이 경계의 파일 수준 표면만 지킵니다.

## References

- `docs/lib/harness-guard.mjs`, `docs/lib/verify.mjs`
- `docs/guide/execution-method.md`: Completion 단계
- `docs/guide/ddd-domain-design.md`: AI Domain Expert 권한 순서

## Change Log

- 2026-12-05: 2.0에서 hook 기반 강제, 단일 `verify` 명령, 읽기 전용 AI Domain Expert subagent를 추가했다.
