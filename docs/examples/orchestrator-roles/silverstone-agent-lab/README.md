# Silverstone Agent Lab binding example

이 디렉터리는 document-harness 역할 계약(`docs/_templates/roles/*.json`)을 Silverstone Agent Lab의 역할 JSON 형식(`name`, `kind`, `summary`, `mode`, `projectInstructions`, `blocks`)으로 옮긴 참조 예시입니다. Lab 코드에 종속된 계약이 아니라 외부 orchestrator binding의 첫 사례입니다.

| 파일 | 하네스 역할 계약 | Lab 역할 분류 | 비고 |
| --- | --- | --- | --- |
| `ai-domain-expert.json` | `ai-domain-expert` | 리뷰 | 사용자 바로 아래의 최고 감독 역할. PM보다 의미 영역에서 상위 |
| `document-issuer.json` | `document-issuer` | 개발 | 사용자 상시 결재 하나로 task/QA 번호 발급·확정 |
| `closeout-owner.json` | `closeout-owner` | QA | 목표별 근거와 도메인 정렬 확인 후 closeout |

- 모든 예시는 `mode: append`, `projectInstructions: true`로 프로젝트 설정(`AGENTS.md`/`CLAUDE.md`)을 그대로 로드한다는 전제입니다.
- Lab PM은 orchestrator 조율 역할(권위 순위 3, coordination lane)에 해당합니다. 배정·일정·진행 현황은 PM이 소유할 수 있지만 AI 도메인 전문가의 의미 차단을 해제할 수 없습니다(`docs/guide/ddd-domain-design.md`).
- Lab 쪽 설정과 구현 목록은 `docs/guide/external-orchestrator-integration.md`의 Silverstone Agent Lab Binding을 따릅니다.
