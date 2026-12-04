#!/usr/bin/env bash

set -euo pipefail

# --json: re-run this validator unchanged under the machine-readable wrapper
# (docs/lib/validator-json.mjs). Human output and exit codes stay the same.
__validator_json=0
__validator_args=()
for __arg in "$@"; do
  if [[ "$__arg" == "--json" ]]; then __validator_json=1; else __validator_args+=("$__arg"); fi
done
if (( __validator_json )); then
  __validator_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  exec node "$__validator_dir/../lib/validator-json.mjs" --validator "$(basename "${BASH_SOURCE[0]}")" \
    --root "$(cd "$__validator_dir/../.." && pwd)" -- "$__validator_dir/$(basename "${BASH_SOURCE[0]}")" ${__validator_args[@]+"${__validator_args[@]}"}
fi
unset __validator_json __validator_args __arg

DOCS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO_ROOT="$(cd "$DOCS_DIR/.." && pwd)"
MAX_AGENTS_BYTES=12288
MAX_CLAUDE_BYTES=8192
# Some orchestrators forward only CLAUDE.md text (without resolving @imports)
# and cap it at 32 KiB; AGENTS.md + CLAUDE.md together must stay below that.
MAX_ENTRY_TOTAL_BYTES=32768

require_file() {
  local path="$1"

  if [[ ! -f "$path" ]]; then
    echo "error: missing required file: $path" >&2
    return 1
  fi
}

require_section() {
  local path="$1"
  local header="$2"

  if ! grep -Fq "$header" "$path"; then
    echo "error: missing section '$header' in $path" >&2
    return 1
  fi
}

require_contains() {
  local path="$1"
  local pattern="$2"

  if ! grep -Fq -- "$pattern" "$path"; then
    echo "error: missing expected text '$pattern' in $path" >&2
    return 1
  fi
}

require_frontmatter() {
  local path="$1"

  require_file "$path"

  if [[ "$(sed -n '1p' "$path")" != "---" ]]; then
    echo "error: missing YAML frontmatter start in $path" >&2
    return 1
  fi

  require_contains "$path" "source_refs:"
  require_contains "$path" "tags:"
}

AGENTS_FILE="$REPO_ROOT/AGENTS.md"
AGENTS_TEMPLATE="$DOCS_DIR/_templates/agents.md"
CLAUDE_FILE="$REPO_ROOT/CLAUDE.md"
CLAUDE_TEMPLATE="$DOCS_DIR/_templates/claude.md"
CODEX_GUIDE="$DOCS_DIR/guide/codex-agent-guidance.md"
NEW_DOC_SCRIPT="$DOCS_DIR/bin/new-doc.sh"
ISSUE_DOC_BRIDGE="$DOCS_DIR/bin/issue-doc-bridge.sh"
DOCUMENT_BRIDGE_VALIDATOR="$DOCS_DIR/bin/validate-document-bridge.sh"
EXECUTION_ENTRY="$DOCS_DIR/EXECUTE.md"
EXECUTION_LOOP="$DOCS_DIR/architecture/execution-loop-plane.md"
HUMAN_VIEW_DESIGN="$DOCS_DIR/architecture/human-control-view-plane.md"
POLICY_GOVERNANCE="$DOCS_DIR/governance/policy-to-evidence.md"
DOCS_README="$DOCS_DIR/README.md"
EXECUTION_POLICY="$DOCS_DIR/_indexes/execution-loop-policy.yaml"
EXECUTION_CHECKPOINT_TEMPLATE="$DOCS_DIR/_templates/execution-checkpoint.md"
EXECUTION_VALIDATOR="$DOCS_DIR/bin/validate-execution-loop.sh"
ADOPTION_ENTRY="$DOCS_DIR/ADOPT.md"
ADOPTION_DESIGN="$DOCS_DIR/architecture/harness-adoption-plane.md"
ADOPTION_GUIDE="$DOCS_DIR/guide/repository-policy-extraction.md"
ADOPTION_VALIDATOR="$DOCS_DIR/bin/validate-harness-adoption.sh"
DOMAIN_DESIGN_GUIDE="$DOCS_DIR/guide/ddd-domain-design.md"
DOMAIN_DESIGN_VALIDATOR="$DOCS_DIR/bin/validate-domain-design.sh"
DOMAIN_LINEAGE_VALIDATOR="$DOCS_DIR/bin/validate-domain-lineage.sh"
DOMAIN_SUPERVISION_VALIDATOR="$DOCS_DIR/bin/validate-domain-supervision.sh"
CODEX_HARNESS_SKILL="$REPO_ROOT/.agents/skills/operate-document-harness/SKILL.md"
CODEX_HARNESS_SKILL_METADATA="$REPO_ROOT/.agents/skills/operate-document-harness/agents/openai.yaml"
CLAUDE_HARNESS_SKILL="$REPO_ROOT/.claude/skills/operate-document-harness/SKILL.md"

require_file "$AGENTS_FILE"
require_file "$AGENTS_TEMPLATE"
require_file "$CLAUDE_FILE"
require_file "$CLAUDE_TEMPLATE"
require_file "$CODEX_GUIDE"
require_file "$NEW_DOC_SCRIPT"
require_file "$ISSUE_DOC_BRIDGE"
require_file "$DOCUMENT_BRIDGE_VALIDATOR"
require_file "$EXECUTION_ENTRY"
require_file "$EXECUTION_LOOP"
require_file "$HUMAN_VIEW_DESIGN"
require_file "$POLICY_GOVERNANCE"
require_file "$DOCS_README"
require_file "$DOMAIN_SUPERVISION_VALIDATOR"
require_file "$EXECUTION_POLICY"
require_file "$EXECUTION_CHECKPOINT_TEMPLATE"
require_file "$EXECUTION_VALIDATOR"
require_file "$ADOPTION_ENTRY"
require_file "$ADOPTION_DESIGN"
require_file "$ADOPTION_GUIDE"
require_file "$ADOPTION_VALIDATOR"
require_file "$DOMAIN_DESIGN_GUIDE"
require_file "$DOMAIN_DESIGN_VALIDATOR"
require_file "$DOMAIN_LINEAGE_VALIDATOR"
require_file "$CODEX_HARNESS_SKILL"
require_file "$CODEX_HARNESS_SKILL_METADATA"
require_file "$CLAUDE_HARNESS_SKILL"

# Verify the distributed continuity/execution-method contract, not host plugin state.
METHOD_GUIDE="$DOCS_DIR/guide/execution-method.md"
SUPERPOWERS_GUIDE="$DOCS_DIR/guide/superpowers-integration.md"
require_file "$METHOD_GUIDE"
require_file "$SUPERPOWERS_GUIDE"
for surface in "$AGENTS_FILE" "$AGENTS_TEMPLATE" "$DOCS_DIR/_templates/adoption/agents.md" "$CLAUDE_FILE" "$CLAUDE_TEMPLATE" "$ADOPTION_ENTRY" "$EXECUTION_ENTRY" "$DOCS_DIR/_templates/adoption/adopt.md" "$DOCS_DIR/_templates/adoption/execute.md" "$CODEX_GUIDE"; do
  require_contains "$surface" "docs/guide/execution-method.md"
done
# The method provider contract lives in one guide; the default provider is the
# AI tool's native planning/review/verification.
for marker in '## Method Provider' 'provider: native' 'on_unavailable' 'method_grade: unavailable' 'METHOD_PROVIDER_UNAVAILABLE' \
  '## Responsibility' '## Intent To Completion' '| Intent |' '| Design |' '| Milestones |' '| Completion |' '## Resume' '## Evidence'; do
  require_contains "$METHOD_GUIDE" "$marker"
done
# Superpowers is an optional provider with its own skill mapping.
for marker in 'superpowers:using-superpowers' 'SUPERPOWERS_UNAVAILABLE' '## Skill Routing' '## Upgrade Recommendations' 'docs/guide/execution-method.md'; do
  require_contains "$SUPERPOWERS_GUIDE" "$marker"
done
for surface in "$EXECUTION_ENTRY" "$DOCS_DIR/_templates/adoption/execute.md"; do
  require_contains "$surface" '## Method Gate'
  require_contains "$surface" 'method_grade'
done
for surface in "$REPO_ROOT/README.md" "$AGENTS_FILE" "$AGENTS_TEMPLATE" "$DOCS_DIR/_templates/adoption/agents.md" "$CLAUDE_FILE" "$CLAUDE_TEMPLATE" "$ADOPTION_ENTRY" "$EXECUTION_ENTRY" "$DOCS_DIR/_templates/adoption/adopt.md" "$DOCS_DIR/_templates/adoption/execute.md" "$CODEX_GUIDE"; do
  if grep -Fq 'Superpowers is a required execution-method dependency' "$surface" || grep -Fq 'Superpowers is required' "$surface"; then
    echo "error: ${surface#$REPO_ROOT/} makes Superpowers mandatory; reference docs/guide/execution-method.md instead" >&2
    exit 1
  fi
done
for template in "$DOCS_DIR/_templates/execution-checkpoint.md" "$DOCS_DIR/_templates/execution-assignment-checkpoint.md"; do
  require_contains "$template" 'method_grade:'
done
require_contains "$CODEX_HARNESS_SKILL" '## Execution Method'
require_contains "$DOCS_DIR/_templates/execution-checkpoint.md" '## Method Evidence'
require_contains "$DOCS_DIR/releases/document-harness-v1.json" '"sourcePath": "docs/guide/execution-method.md"'
require_contains "$DOCS_DIR/releases/document-harness-v1.json" '"sourcePath": "docs/guide/superpowers-integration.md"'

entry_bytes() {
  wc -c < "$1" | tr -d '[:space:]'
}
for agents_surface in "$AGENTS_FILE" "$AGENTS_TEMPLATE" "$DOCS_DIR/_templates/adoption/agents.md"; do
  agents_bytes="$(entry_bytes "$agents_surface")"
  if (( agents_bytes > MAX_AGENTS_BYTES )); then
    echo "error: ${agents_surface#$REPO_ROOT/} is ${agents_bytes} bytes, above ${MAX_AGENTS_BYTES}" >&2
    exit 1
  fi
done
for claude_surface in "$CLAUDE_FILE" "$CLAUDE_TEMPLATE"; do
  claude_bytes="$(entry_bytes "$claude_surface")"
  if (( claude_bytes > MAX_CLAUDE_BYTES )); then
    echo "error: ${claude_surface#$REPO_ROOT/} is ${claude_bytes} bytes, above ${MAX_CLAUDE_BYTES}" >&2
    exit 1
  fi
  # Self-contained core rules for runs that forward CLAUDE.md text without @imports.
  for core_marker in '## Core Rules' 'governance-authoring-assistance.md' 'ai-domain-expert' \
    'docs/bin/issue-doc-bridge.sh' 'The Board is optional' 'never self-approves' 'context-packets.yaml' \
    'external-orchestrator-integration.md'; do
    require_contains "$claude_surface" "$core_marker"
  done
done
entry_total=$(( $(entry_bytes "$AGENTS_FILE") + $(entry_bytes "$CLAUDE_FILE") ))
if (( entry_total > MAX_ENTRY_TOTAL_BYTES )); then
  echo "error: AGENTS.md + CLAUDE.md is ${entry_total} bytes, above ${MAX_ENTRY_TOTAL_BYTES}" >&2
  exit 1
fi
if ! node -e '
  const fs = require("node:fs");
  const text = fs.readFileSync(process.argv[1], "utf8");
  const start = text.indexOf("\nminimal_profiles:\n");
  if (start < 0) { console.error("error: context-packets.yaml has no minimal_profiles"); process.exit(1); }
  const packets = new Set([...text.slice(0, start).matchAll(/^  ([a-z0-9_]+):\s*$/gm)].map((m) => m[1]));
  const body = text.slice(start + 1).split("\n").slice(1);
  const profiles = {};
  let current = null, list = null;
  for (const line of body) {
    if (/^\S/.test(line)) break;
    let m;
    if ((m = line.match(/^  ([a-z0-9_]+):\s*$/))) { current = profiles[m[1]] = { always: [], on_demand: [], expands_to: null }; list = null; }
    else if (current && (m = line.match(/^    (always|on_demand):\s*$/))) list = m[1];
    else if (current && (m = line.match(/^    expands_to:\s*([a-z0-9_]+)\s*$/))) { current.expands_to = m[1]; list = null; }
    else if (current && list && (m = line.match(/^      -\s+(\S+)\s*$/))) current[list].push(m[1]);
  }
  const required = ["orchestrated_worker", "orchestrated_coordinator", "ai_domain_expert_minimal", "document_issuer", "closeout_owner"];
  const errors = [];
  for (const name of required) if (!profiles[name]) errors.push(`missing minimal profile ${name}`);
  for (const [name, profile] of Object.entries(profiles)) {
    if (profile.always.length < 1 || profile.always.length > 6) errors.push(`minimal profile ${name} must list 1-6 always entries`);
    if (!profile.always.includes("AGENTS.md")) errors.push(`minimal profile ${name} must always include AGENTS.md`);
    if (!packets.has(profile.expands_to)) errors.push(`minimal profile ${name} expands_to unknown packet ${profile.expands_to}`);
  }
  for (const message of errors) console.error(`error: ${message}`);
  process.exit(errors.length ? 1 : 0);
' "$DOCS_DIR/_indexes/context-packets.yaml"; then
  exit 1
fi
require_contains "$EXECUTION_ENTRY" 'minimal_profiles'

for header in \
  "## Repository Map" \
  "## Codex Workflow" \
  "## Documentation Rules" \
  "## Verification Commands" \
  "## Done Criteria"
do
  require_section "$AGENTS_FILE" "$header"
  require_section "$AGENTS_TEMPLATE" "$header"
done

for header in \
  "## Purpose" \
  "## Codex Loading Model" \
  "## Harness Mapping" \
  "## Prompt Shape" \
  "## AGENTS.md Contract" \
  "## Repository-Local Harness Skill" \
  "## Numbered Document Issuance Rule" \
  "## Verification Contract" \
  "## Parallel Work Rule" \
  "## Change Log"
do
  require_section "$CODEX_GUIDE" "$header"
done

require_contains "$AGENTS_FILE" 'Use `docs/bin/issue-doc-bridge.sh` with an immutable code baseline'
require_contains "$AGENTS_TEMPLATE" 'Use `docs/bin/issue-doc-bridge.sh` with an immutable code baseline'
require_contains "$AGENTS_FILE" 'Issue Project only under an active/approved Initiative'
require_contains "$AGENTS_TEMPLATE" 'Issue Project only under an active/approved Initiative'
require_contains "$AGENTS_FILE" 'If a file changed during the current task or retrieval freshness is uncertain, read the source file directly; never treat an index hit as authoritative.'
require_contains "$AGENTS_TEMPLATE" 'If a file changed during the current task or retrieval freshness is uncertain, read the source file directly; never treat an index hit as authoritative.'
require_contains "$AGENTS_FILE" 'AI may draft policy/standard/exception proposals but must not self-approve them.'
require_contains "$AGENTS_TEMPLATE" 'AI may draft policy/standard/exception proposals but must not self-approve them.'
for decision_economy_contract in "$AGENTS_FILE" "$AGENTS_TEMPLATE" "$DOCS_DIR/_templates/adoption/agents.md" "$CODEX_HARNESS_SKILL"; do
  require_contains "$decision_economy_contract" 'Reuse fresh in-scope goals, directives, decisions, and approvals'
  require_contains "$decision_economy_contract" 'material delta'
  require_contains "$decision_economy_contract" 'opaque token or exact phrase'
done
require_contains "$CODEX_GUIDE" 'Root guidance also preserves decision economy'
require_contains "$POLICY_GOVERNANCE" '### Decision Economy And Human Approval Request'
require_contains "$POLICY_GOVERNANCE" 'opaque copy/paste phrase를 요구하지 않습니다'
require_contains "$DOCS_README" 'decision economy:'
require_contains "$DOCS_DIR/guide/governance-authoring-assistance.md" '### 6. 이미 결정된 내용은 다시 승인받지 않습니다'
require_contains "$DOCS_DIR/guide/governance-authoring-assistance.md" '### 7. 승인 요청을 사람용 결정 패키지로 만듭니다'
require_contains "$AGENTS_FILE" 'docs/ADOPT.md'
require_contains "$AGENTS_TEMPLATE" 'docs/ADOPT.md'
require_contains "$AGENTS_FILE" 'docs/EXECUTE.md'
require_contains "$AGENTS_TEMPLATE" 'docs/EXECUTE.md'
require_contains "$AGENTS_FILE" '.agents/skills/operate-document-harness/SKILL.md'
require_contains "$AGENTS_TEMPLATE" '.agents/skills/operate-document-harness/SKILL.md'
require_contains "$AGENTS_FILE" 'never install or update a user-global document-harness skill'
require_contains "$AGENTS_TEMPLATE" 'never install or update a user-global document-harness skill'
require_contains "$AGENTS_FILE" './docs/bin/validate-execution-loop.sh --all'
require_contains "$AGENTS_TEMPLATE" './docs/bin/validate-execution-loop.sh --all'
# Entry instructions route verification through the single verify entrypoint,
# which must know every validator the entry documents used to list.
for verify_contract in './docs/bin/verify --changed' './docs/bin/verify --all' 'docs/bin/harness-guard' 'docs/guide/enforcement-and-verification.md'; do
  require_contains "$AGENTS_FILE" "$verify_contract"
  require_contains "$AGENTS_TEMPLATE" "$verify_contract"
done
for enforcement_file in "$DOCS_DIR/bin/verify" "$DOCS_DIR/bin/harness-guard"; do
  require_file "$enforcement_file"
  [[ -x "$enforcement_file" ]] || { echo "error: ${enforcement_file#$REPO_ROOT/} must be executable" >&2; exit 1; }
done
for enforcement_file in "$DOCS_DIR/lib/verify.mjs" "$DOCS_DIR/lib/harness-guard.mjs" "$DOCS_DIR/guide/enforcement-and-verification.md" \
  "$DOCS_DIR/_templates/hooks/claude-settings.json" "$DOCS_DIR/_templates/hooks/codex-hooks.json" "$REPO_ROOT/.claude/agents/ai-domain-expert.md"; do
  require_file "$enforcement_file"
done
for validator_script in validate-harness-adoption.sh validate-domain-design.sh validate-domain-lineage.sh validate-domain-supervision.sh \
  validate-execution-loop.sh validate-closeout.sh validate-external-approval.sh validate-doc-metadata.sh validate-doc-retrieval.sh \
  validate-harness-foundation.sh validate-codex-readiness.sh validate-document-bridge.sh; do
  require_contains "$DOCS_DIR/lib/verify.mjs" "\"$validator_script\""
done
for hook_settings in "$DOCS_DIR/_templates/hooks/claude-settings.json" "$DOCS_DIR/_templates/hooks/codex-hooks.json"; do
  require_contains "$hook_settings" 'harness-guard pre-tool'
  require_contains "$hook_settings" 'harness-guard stop'
done
require_contains "$AGENTS_FILE" 'docs/design/` is reserved for DDD domain-model truth'
require_contains "$AGENTS_TEMPLATE" 'docs/design/` is reserved for DDD domain-model truth'
for board_contract in "$AGENTS_FILE" "$AGENTS_TEMPLATE" "$DOCS_DIR/_templates/adoption/agents.md" "$CODEX_HARNESS_SKILL" "$DOCS_DIR/guide/human-control-view.md" "$HUMAN_VIEW_DESIGN"; do
  require_contains "$board_contract" 'Board operation must not create or modify `docs/design/`.'
done
require_contains "$CLAUDE_FILE" '@AGENTS.md'
require_contains "$CLAUDE_TEMPLATE" '@AGENTS.md'
require_contains "$CLAUDE_FILE" 'docs/ADOPT.md'
require_contains "$CLAUDE_TEMPLATE" 'docs/ADOPT.md'
require_contains "$CLAUDE_FILE" 'docs/EXECUTE.md'
require_contains "$CLAUDE_TEMPLATE" 'docs/EXECUTE.md'
require_contains "$CLAUDE_FILE" '.claude/skills/operate-document-harness/SKILL.md'
require_contains "$CLAUDE_TEMPLATE" '.claude/skills/operate-document-harness/SKILL.md'
require_contains "$CODEX_HARNESS_SKILL" 'name: operate-document-harness'
require_contains "$CODEX_HARNESS_SKILL" 'repository-local router'
require_contains "$CODEX_HARNESS_SKILL_METADATA" 'Use $operate-document-harness'
require_contains "$CLAUDE_HARNESS_SKILL" '../../../.agents/skills/operate-document-harness/SKILL.md'
require_contains "$NEW_DOC_SCRIPT" "require_numbered_doc_issue_context"
require_contains "$NEW_DOC_SCRIPT" "validate_issuance_approval_ref"
require_contains "$NEW_DOC_SCRIPT" "require_active_approved_initiative"
require_contains "$NEW_DOC_SCRIPT" "require_task_parent_lineage"
require_contains "$ISSUE_DOC_BRIDGE" '--baseline-ref'
require_contains "$ISSUE_DOC_BRIDGE" 'HARNESS_DOCUMENT_BRIDGE_MODE=1'
require_contains "$DOCUMENT_BRIDGE_VALIDATOR" 'bridge changes product path'

for template in \
  "$DOCS_DIR/_templates/design.md" \
  "$DOCS_DIR/_templates/guide.md" \
  "$DOCS_DIR/_templates/initiative.md" \
  "$DOCS_DIR/_templates/project.md" \
  "$DOCS_DIR/_templates/qa.md" \
  "$DOCS_DIR/_templates/report.md" \
  "$DOCS_DIR/_templates/task.md" \
  "$EXECUTION_CHECKPOINT_TEMPLATE"
do
  require_frontmatter "$template"
done

require_contains "$DOCS_DIR/_templates/design.md" 'design_kind: bounded-context'
require_contains "$DOCS_DIR/_templates/design.md" 'domain_expert_roles:'
require_contains "$DOCS_DIR/_templates/design.md" 'domain_expert_agent: ai-domain-expert'
require_contains "$DOCS_DIR/_templates/design.md" 'board_review_level:'
require_contains "$DOCS_DIR/_templates/design.md" '## AI Domain Expert Board Review'
require_contains "$DOCS_DIR/_templates/design.md" 'role_views:'
require_contains "$DOMAIN_DESIGN_GUIDE" '## AI Domain Expert Contract'
require_contains "$DOMAIN_DESIGN_GUIDE" '## Board Review Contract'
require_contains "$DOCS_DIR/_templates/report.md" 'proposal_status:'
require_contains "$DOCS_DIR/_templates/task.md" 'execution_contract: v1'
require_contains "$DOCS_DIR/_templates/task.md" 'code_baseline_ref: {{CODE_BASELINE_REF}}'
require_contains "$EXECUTION_CHECKPOINT_TEMPLATE" 'document_bridge_ref:'
require_contains "$DOCS_DIR/_templates/task.md" 'loop_state: ready'
require_contains "$DOCS_DIR/_templates/task.md" 'domain_contract: v2'
require_contains "$DOCS_DIR/_templates/project.md" 'domain_contract: v2'
require_contains "$DOCS_DIR/_templates/task.md" 'domain_supervision_state: pending'
require_contains "$DOMAIN_DESIGN_GUIDE" '### Supervisory Authority'
require_contains "$DOCS_DIR/_templates/qa.md" '| Rule ID | Scenario ID |'

for header in \
  '## Purpose' '## Load Order' '## Start Gate' '## Execute Loop' \
  '## State Routing' '## Evidence Barrier' '## Stop And Ask' \
  '## Closeout' '## Verification' '## Human Handoff'
do
  require_section "$EXECUTION_ENTRY" "$header"
done

"$DOCS_DIR/bin/validate-harness-foundation.sh"
"$ADOPTION_VALIDATOR"
"$DOCS_DIR/bin/validate-closeout.sh" --all

echo "Validated Codex readiness."
