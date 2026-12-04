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

EXECUTION_DESIGN="$DOCS_DIR/architecture/execution-loop-plane.md"
HUMAN_VIEW_DESIGN="$DOCS_DIR/architecture/human-control-view-plane.md"
GOVERNANCE_DESIGN="$DOCS_DIR/governance/policy-to-evidence.md"
EXECUTION_GUIDE="$DOCS_DIR/guide/execution-loop-operations.md"
HUMAN_VIEW_GUIDE="$DOCS_DIR/guide/human-control-view.md"
EXECUTION_ENTRY="$DOCS_DIR/EXECUTE.md"
CHECKPOINT_TEMPLATE="$DOCS_DIR/_templates/execution-checkpoint.md"
ASSIGNMENT_CHECKPOINT_TEMPLATE="$DOCS_DIR/_templates/execution-assignment-checkpoint.md"
EXECUTION_POLICY="$DOCS_DIR/_indexes/execution-loop-policy.yaml"
INSTALLATION_LOCK="$DOCS_DIR/_indexes/harness-installation.yaml"
INITIATIVE_AUTHORITY_VALIDATOR="$DOCS_DIR/lib/initiative-authority.mjs"
DOMAIN_SUPERVISION_VALIDATOR="$DOCS_DIR/bin/validate-domain-supervision.sh"
HARNESS_PROFILE_LIB="$DOCS_DIR/lib/harness-profile.mjs"

# Optional external-orchestrator settings from document-harness.yaml. Defaults
# keep the standalone contract: harness-owned surfaces, single checkpoint file,
# advisory budget.
HP_ORCHESTRATOR_ENABLED="false"
HP_ORCHESTRATOR_SYSTEM=""
HP_OWNER_PROGRESS_STATE="harness"
HP_OWNER_CURRENT_STATUS="harness"
HP_OWNER_BUDGET="harness"
HP_BUDGET_MODE="advisory"
HP_CHECKPOINT_LAYOUT="single"
HP_NUMBERING_MODE="serial-main"
HP_METHOD_PROVIDER="native"
HP_METHOD_ON_UNAVAILABLE="record-lower-grade"

# Task IDs are T#### or, with provisional numbering, TMP-T-<8 hex> until finalized.
is_task_id() {
  [[ "$1" =~ ^T[0-9]{4}$ ]] && return 0
  [[ "$HP_NUMBERING_MODE" == "provisional" && "$1" =~ ^TMP-T-[0-9a-f]{8}$ ]]
}

error_count=0

usage() {
  cat <<'EOF'
Usage:
  ./docs/bin/validate-execution-loop.sh --all
  ./docs/bin/validate-execution-loop.sh <task-or-checkpoint> [...]

Behavior:
  - Always validates the public execution-loop design/guide/template/policy surfaces.
  - With --all, validates tasks that opt in with `execution_contract: v1` and all
    `docs/checkpoints/*.md` files.
  - Tasks without `execution_contract` are grandfathered and ignored.
  - Opted-in modern tasks must resolve Related Project -> receipt-backed active/approved Initiative;
    complete explicit legacy project lineage remains accepted during migration.
  - A draft task in `ready` may have a blank checkpoint_ref. Active tasks, and
    any task whose loop_state is not ready, require a checkpoint.
  - Opt-in `checkpoint_layout: per-assignment` tasks use one checkpoint per
    assignment in docs/checkpoints/<TASK>/<assignment>.md; the task loop_state is
    the derived aggregate and each assignment fences the task bytes without the
    loop_state mirror, so parallel actors do not invalidate each other.
  - next_actor accepts role:<id> wherever an agent or reviewer may act.
EOF
}

error() {
  echo "error: $*" >&2
  error_count=$((error_count + 1))
}

load_harness_profile() {
  local line
  local profile_env
  if ! profile_env="$(node "$HARNESS_PROFILE_LIB" --root "$REPO_ROOT" env 2>&1)"; then
    error "document-harness.yaml orchestrator profile is invalid: $profile_env"
    return
  fi
  while IFS= read -r line; do
    case "$line" in
      HP_ORCHESTRATOR_ENABLED=*) HP_ORCHESTRATOR_ENABLED="${line#*=}" ;;
      HP_ORCHESTRATOR_SYSTEM=*) HP_ORCHESTRATOR_SYSTEM="${line#*=}" ;;
      HP_OWNER_PROGRESS_STATE=*) HP_OWNER_PROGRESS_STATE="${line#*=}" ;;
      HP_OWNER_CURRENT_STATUS=*) HP_OWNER_CURRENT_STATUS="${line#*=}" ;;
      HP_OWNER_BUDGET=*) HP_OWNER_BUDGET="${line#*=}" ;;
      HP_BUDGET_MODE=*) HP_BUDGET_MODE="${line#*=}" ;;
      HP_CHECKPOINT_LAYOUT=*) HP_CHECKPOINT_LAYOUT="${line#*=}" ;;
      HP_NUMBERING_MODE=*) HP_NUMBERING_MODE="${line#*=}" ;;
      HP_METHOD_PROVIDER=*) HP_METHOD_PROVIDER="${line#*=}" ;;
      HP_METHOD_ON_UNAVAILABLE=*) HP_METHOD_ON_UNAVAILABLE="${line#*=}" ;;
    esac
  done <<< "$profile_env"
}

# Values of orchestrator-owned checkpoint/task fields may be replaced by
# `orchestrator-ref:<system>:<locator>` when the surface owner allows it.
validate_orchestrator_ref_value() {
  local value="$1"
  local surface="$2"
  local owner="$3"
  local label="$4"

  [[ "$value" == orchestrator-ref:* ]] || return 0
  if [[ "$owner" != "orchestrator" ]]; then
    case "$surface" in
      progress_state|current_status|wbs_progress|decision_log|budget)
        error "$label uses an orchestrator-ref but $surface is harness-owned (set orchestrator.surface_owners.$surface: orchestrator)" ;;
      *)
        error "$label uses an orchestrator-ref but $surface is always harness-owned" ;;
    esac
    return
  fi
  if [[ ! "$value" =~ ^orchestrator-ref:[a-z0-9][a-z0-9._-]*:[A-Za-z0-9][A-Za-z0-9._:/@+#-]*$ ]]; then
    error "$label orchestrator-ref must be orchestrator-ref:<system>:<locator>: $value"
  elif [[ "$value" != "orchestrator-ref:${HP_ORCHESTRATOR_SYSTEM}:"* ]]; then
    error "$label orchestrator-ref must use configured orchestrator system ${HP_ORCHESTRATOR_SYSTEM:-<none>}: $value"
  fi
}

require_file() {
  if [[ ! -f "$1" ]]; then
    error "missing required file: ${1#$REPO_ROOT/}"
    return 1
  fi
}

require_contains() {
  local path="$1"
  local text="$2"

  if ! grep -Fq -- "$text" "$path"; then
    error "missing expected text '$text' in ${path#$REPO_ROOT/}"
  fi
}

require_section() {
  require_contains "$1" "## $2"
}

has_frontmatter() {
  [[ -f "$1" && "$(sed -n '1p' "$1")" == "---" ]]
}

frontmatter_has_key() {
  local file="$1"
  local key="$2"

  awk -v wanted="$key" '
    NR == 1 && $0 == "---" { in_frontmatter = 1; next }
    in_frontmatter && $0 == "---" { exit found ? 0 : 1 }
    in_frontmatter && $0 ~ "^" wanted ":[[:space:]]*" { found = 1 }
    END { exit found ? 0 : 1 }
  ' "$file"
}

frontmatter_scalar() {
  local file="$1"
  local key="$2"

  awk -v wanted="$key" '
    function trim(s) {
      sub(/^[[:space:]]+/, "", s)
      sub(/[[:space:]]+$/, "", s)
      if (s ~ /^".*"$/ || s ~ /^\047.*\047$/) {
        s = substr(s, 2, length(s) - 2)
      }
      return s
    }
    NR == 1 && $0 == "---" { in_frontmatter = 1; next }
    in_frontmatter && $0 == "---" { exit }
    in_frontmatter && $0 ~ "^" wanted ":[[:space:]]*" {
      value = $0
      sub("^" wanted ":[[:space:]]*", "", value)
      print trim(value)
      exit
    }
  ' "$file"
}

frontmatter_list_items() {
  local file="$1"
  local key="$2"

  awk -v wanted="$key" '
    function trim(s) {
      sub(/^[[:space:]]+/, "", s)
      sub(/[[:space:]]+$/, "", s)
      if (s ~ /^".*"$/ || s ~ /^\047.*\047$/) {
        s = substr(s, 2, length(s) - 2)
      }
      return s
    }
    NR == 1 && $0 == "---" { in_frontmatter = 1; next }
    in_frontmatter && $0 == "---" { exit }
    in_frontmatter && $0 ~ "^" wanted ":[[:space:]]*" {
      remainder = $0
      sub("^" wanted ":[[:space:]]*", "", remainder)
      if (remainder == "[]" || remainder == "") {
        in_list = remainder == ""
        next
      }
      if (remainder ~ /^\[.*\]$/) {
        sub(/^\[/, "", remainder)
        sub(/\]$/, "", remainder)
        count = split(remainder, values, ",")
        for (i = 1; i <= count; i++) {
          value = trim(values[i])
          if (value != "") print value
        }
      }
      next
    }
    in_list && /^  -[[:space:]]+/ {
      value = $0
      sub(/^  -[[:space:]]+/, "", value)
      print trim(value)
      next
    }
    in_list && /^[^[:space:]]/ { exit }
  ' "$file"
}

frontmatter_list_count() {
  local file="$1"
  local key="$2"
  local count

  count="$(frontmatter_list_items "$file" "$key" | awk 'NF { count++ } END { print count + 0 }')"
  printf '%s' "$count"
}

frontmatter_nested_scalar() {
  local file="$1"
  local parent="$2"
  local key="$3"

  awk -v wanted_parent="$parent" -v wanted_key="$key" '
    function trim(s) {
      sub(/^[[:space:]]+/, "", s)
      sub(/[[:space:]]+$/, "", s)
      return s
    }
    NR == 1 && $0 == "---" { in_frontmatter = 1; next }
    in_frontmatter && $0 == "---" { exit }
    in_frontmatter && $0 == wanted_parent ":" { in_parent = 1; next }
    in_parent && /^[^[:space:]]/ { exit }
    in_parent && $0 ~ "^  " wanted_key ":[[:space:]]*" {
      value = $0
      sub("^  " wanted_key ":[[:space:]]*", "", value)
      print trim(value)
      exit
    }
  ' "$file"
}

frontmatter_section_exists() {
  local file="$1"
  local section="$2"
  grep -Fq "## $section" "$file"
}

has_meaningful_frontmatter_value() {
  local value="$1"
  [[ -n "$value" && "$value" != "null" && "$value" != "~" && "$value" != "[]" ]]
}

is_explicit_legacy_project_path() {
  [[ "$1" =~ ^docs/projects/P[0-9]{4}(-[A-Za-z0-9._-]+)?\.md$ ]]
}

find_canonical_numbered_doc() {
  local directory="$1"
  local doc_id="$2"
  local expected_type="$3"
  local owner="$4"
  local candidate
  local candidate_id
  local candidate_type
  local nullglob_was_set=0
  local -a matches=()

  CANONICAL_DOC_PATH=""
  shopt -q nullglob && nullglob_was_set=1
  shopt -s nullglob
  for candidate in "$directory/$doc_id.md" "$directory/$doc_id-"*.md; do
    [[ -f "$candidate" ]] || continue
    candidate_id="$(frontmatter_scalar "$candidate" doc_id)"
    [[ "$candidate_id" == "$doc_id" ]] && matches+=("$candidate")
  done
  (( nullglob_was_set == 1 )) || shopt -u nullglob

  if [[ ${#matches[@]} -eq 0 ]]; then
    error "$owner references missing canonical $expected_type document: $doc_id"
    return 1
  fi
  if [[ ${#matches[@]} -gt 1 ]]; then
    error "$owner resolves $doc_id to multiple canonical $expected_type documents"
    return 1
  fi

  candidate="${matches[0]}"
  candidate_type="$(frontmatter_scalar "$candidate" type)"
  if [[ "$candidate_type" != "$expected_type" ]]; then
    error "$owner resolves $doc_id to type '${candidate_type:-missing}', expected $expected_type"
    return 1
  fi
  CANONICAL_DOC_PATH="$candidate"
}

validate_active_approved_initiative_ref() {
  local initiative_id="$1"
  local owner="$2"
  local initiative_path
  local initiative_contract
  local status
  local approval_status
  local issuance_approval_ref
  local approval_ref

  if [[ ! "$initiative_id" =~ ^I[0-9]{4}$ ]]; then
    error "$owner Related Initiative must match I####: ${initiative_id:-<empty>}"
    return 1
  fi
  if ! find_canonical_numbered_doc "$DOCS_DIR/initiatives" "$initiative_id" initiative "$owner"; then
    return 1
  fi
  initiative_path="$CANONICAL_DOC_PATH"
  initiative_contract="$(frontmatter_scalar "$initiative_path" initiative_contract)"
  status="$(frontmatter_scalar "$initiative_path" status)"
  approval_status="$(frontmatter_scalar "$initiative_path" approval_status)"
  issuance_approval_ref="$(frontmatter_scalar "$initiative_path" issuance_approval_ref)"
  approval_ref="$(frontmatter_scalar "$initiative_path" approval_ref)"

  if [[ "$initiative_contract" != "v1" ]]; then
    error "$owner parent initiative $initiative_id must declare initiative_contract: v1"
    return 1
  fi
  if [[ "$status" != "active" || "$approval_status" != "approved" ]]; then
    error "$owner parent initiative $initiative_id must be active and approved (status='${status:-missing}', approval_status='${approval_status:-missing}')"
    return 1
  fi
  if ! has_meaningful_frontmatter_value "$issuance_approval_ref" || ! has_meaningful_frontmatter_value "$approval_ref"; then
    error "$owner parent initiative $initiative_id must retain exact issuance_approval_ref and approval_ref values"
    return 1
  fi

  if ! node "$INITIATIVE_AUTHORITY_VALIDATOR" \
    --root "$REPO_ROOT" \
    --initiative "$initiative_id"; then
    error "$owner parent initiative $initiative_id has no current source-fenced human activation authority"
    return 1
  fi
}

validate_explicit_legacy_project_lineage() {
  local project_path="$1"
  local owner="$2"
  local project_role
  local umbrella_initiative
  local parent_umbrella_project

  project_role="$(frontmatter_scalar "$project_path" project_role)"
  umbrella_initiative="$(frontmatter_scalar "$project_path" umbrella_initiative)"
  parent_umbrella_project="$(frontmatter_scalar "$project_path" parent_umbrella_project)"

  if [[ -z "$project_role" || -z "$umbrella_initiative" || -z "$parent_umbrella_project" ]]; then
    error "$owner has no approved modern initiative lineage or complete explicit legacy lineage"
    return 1
  fi
  if [[ "$project_role" != "umbrella" && "$project_role" != "exception-branch" ]]; then
    error "$owner has unsupported legacy project_role: $project_role"
    return 1
  fi
  if [[ "$project_role" == "umbrella" && "$parent_umbrella_project" != "self" ]]; then
    error "$owner legacy umbrella project must use parent_umbrella_project: self"
    return 1
  fi
  if [[ "$project_role" == "exception-branch" && "$parent_umbrella_project" == "self" ]]; then
    error "$owner legacy exception-branch project must reference its parent umbrella project"
    return 1
  fi
}

validate_project_governance_lineage() {
  local project_path="$1"
  local owner="$2"
  local lineage_contract
  local related_initiative

  lineage_contract="$(frontmatter_scalar "$project_path" lineage_contract)"
  related_initiative="$(frontmatter_scalar "$project_path" related_initiative)"

  if [[ -n "$lineage_contract" && "$lineage_contract" != "v2" ]]; then
    error "$owner has unsupported lineage_contract: $lineage_contract"
    return 1
  fi

  if [[ "$lineage_contract" == "v2" || -n "$related_initiative" ]]; then
    if [[ -z "$related_initiative" ]]; then
      error "$owner declares modern lineage but has no related_initiative"
      return 1
    fi
    validate_active_approved_initiative_ref "$related_initiative" "$owner"
    return $?
  fi

  validate_explicit_legacy_project_lineage "$project_path" "$owner"
}

validate_execution_task_lineage() {
  local task_path="$1"
  local owner="${task_path#$REPO_ROOT/}"
  local lineage_contract
  local related_project
  local related_umbrella_project
  local project_path

  lineage_contract="$(frontmatter_scalar "$task_path" lineage_contract)"
  related_project="$(frontmatter_scalar "$task_path" related_project)"
  related_umbrella_project="$(frontmatter_scalar "$task_path" related_umbrella_project)"

  if [[ -n "$lineage_contract" && "$lineage_contract" != "v2" ]]; then
    error "$owner has unsupported lineage_contract: $lineage_contract"
    return 1
  fi

  if [[ "$lineage_contract" == "v2" || "$related_project" =~ ^P[0-9]{4}$ ]]; then
    if [[ ! "$related_project" =~ ^P[0-9]{4}$ ]]; then
      error "$owner modern Related Project must match P####: ${related_project:-<empty>}"
      return 1
    fi
    if ! find_canonical_numbered_doc "$DOCS_DIR/projects" "$related_project" project "$owner"; then
      return 1
    fi
    project_path="$CANONICAL_DOC_PATH"
    validate_project_governance_lineage "$project_path" "$owner -> $related_project"
    return $?
  fi

  if [[ -z "$related_umbrella_project" ]]; then
    error "$owner requires modern related_project or an explicit legacy related_umbrella_project bridge"
    return 1
  fi
  if [[ -n "$related_project" ]] && ! is_explicit_legacy_project_path "$related_project"; then
    error "$owner legacy related_project mirror must be empty or match docs/projects/P####[-slug].md: $related_project"
    return 1
  fi
}

sha256_file() {
  local file="$1"
  if command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$file" | awk '{ print $1 }'
  elif command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$file" | awk '{ print $1 }'
  else
    error "no SHA-256 command is available"
    return 1
  fi
}

# Per-assignment checkpoints fence the task bytes without its loop_state mirror,
# which is the derived aggregate that changes whenever any assignment moves.
task_fence_hash() {
  perl -ne 'print unless /^(loop_state:|- Loop State:)/' "$1" | sha256_stdin
}

task_fence_hash_at() {
  local revision="$1"
  local relative="$2"
  git -C "$REPO_ROOT" show "${revision}:${relative}" | perl -ne 'print unless /^(loop_state:|- Loop State:)/' | sha256_stdin
}

sha256_stdin() {
  if command -v shasum >/dev/null 2>&1; then
    shasum -a 256 | awk '{ print $1 }'
  elif command -v sha256sum >/dev/null 2>&1; then
    sha256sum | awk '{ print $1 }'
  else
    error "no SHA-256 command is available"
    return 1
  fi
}

is_loop_state() {
  case "$1" in
    ready|running|awaiting_user|awaiting_external|needs_review|stopped|succeeded) return 0 ;;
    *) return 1 ;;
  esac
}

is_stop_reason() {
  case "$1" in
    NO_PROGRESS|BUDGET_EXCEEDED|BLOCKED|CONFLICT|SAFETY) return 0 ;;
    *) return 1 ;;
  esac
}

is_role_actor() {
  [[ "$1" =~ ^role:[a-z0-9][a-z0-9._-]{0,63}$ ]]
}

is_next_actor() {
  case "$1" in
    agent|user|reviewer|external|none) return 0 ;;
    *) is_role_actor "$1" ;;
  esac
}

is_checkpoint_layout() {
  case "$1" in
    single|per-assignment) return 0 ;;
    *) return 1 ;;
  esac
}

# Derived task loop_state for per-assignment checkpoints. Inputs are
# "<loop_state>:<stop_reason>" tokens. Blocking human/safety signals win, then
# active work, then non-blocking stops; succeeded only when every assignment is.
aggregate_loop_state() {
  local token state reason
  local any_conflict=0 any_user=0 any_review=0 any_external=0 any_running=0 any_ready=0 any_stopped=0 any_succeeded=0 total=0
  for token in "$@"; do
    total=$((total + 1))
    state="${token%%:*}"
    reason="${token#*:}"
    case "$state" in
      stopped)
        if [[ "$reason" == "CONFLICT" || "$reason" == "SAFETY" ]]; then any_conflict=1; else any_stopped=1; fi ;;
      awaiting_user) any_user=1 ;;
      needs_review) any_review=1 ;;
      awaiting_external) any_external=1 ;;
      running) any_running=1 ;;
      ready) any_ready=1 ;;
      succeeded) any_succeeded=1 ;;
    esac
  done
  if (( total == 0 )); then echo "ready"; return; fi
  if (( any_conflict )); then echo "stopped"; return; fi
  if (( any_user )); then echo "awaiting_user"; return; fi
  if (( any_review )); then echo "needs_review"; return; fi
  if (( any_external )); then echo "awaiting_external"; return; fi
  if (( any_running )); then echo "running"; return; fi
  if (( any_ready && ! any_succeeded && ! any_stopped )); then echo "ready"; return; fi
  if (( any_ready )); then echo "running"; return; fi
  if (( any_stopped )); then echo "stopped"; return; fi
  echo "succeeded"
}

is_task_status() {
  case "$1" in
    draft|active|blocked|done|closed|superseded|cancelled) return 0 ;;
    *) return 1 ;;
  esac
}

is_status_state_compatible() {
  local status="$1"
  local state="$2"

  case "$status:$state" in
    draft:ready) return 0 ;;
    active:ready|active:running|active:awaiting_user|active:awaiting_external|active:needs_review|active:stopped|active:succeeded) return 0 ;;
    blocked:awaiting_user|blocked:awaiting_external|blocked:needs_review|blocked:stopped) return 0 ;;
    done:succeeded|closed:succeeded) return 0 ;;
    superseded:stopped|cancelled:stopped) return 0 ;;
    *) return 1 ;;
  esac
}

validate_local_ref() {
  local ref="$1"
  local owner="$2"

  [[ -z "$ref" ]] && return

  if [[ "$ref" == /* || "$ref" == *".."* || "$ref" == file://* ]]; then
    error "$owner contains unsafe local ref: $ref"
    return
  fi

  if [[ "$ref" == docs/* && ! -e "$REPO_ROOT/$ref" ]]; then
    error "$owner references missing path: $ref"
  fi
}

validate_durable_ref() {
  local ref="$1"
  local owner="$2"
  local cursor="$REPO_ROOT"
  local segment

  validate_local_ref "$ref" "$owner"
  if [[ -z "$ref" || "$ref" == /* || "$ref" == *".."* || "$ref" == file://* ]]; then
    return
  fi
  if [[ "$ref" =~ (^|/)(\.env($|\.)|secrets?|credentials?|private[-_.]?keys?|id_rsa($|\.)|[^/]+\.(pem|key|p12|pfx))($|/) ]]; then
    error "$owner contains a private/credential ref: $ref"
    return
  fi
  IFS='/' read -r -a ref_segments <<< "$ref"
  for segment in "${ref_segments[@]}"; do
    cursor="$cursor/$segment"
    if [[ -L "$cursor" ]]; then
      error "$owner contains a symlink ref: $ref"
      return
    fi
  done
  if [[ ! -f "$cursor" || ! -s "$cursor" ]]; then
    error "$owner must reference a non-empty regular file: $ref"
  fi
}

validate_public_surfaces() {
  local section
  local field
  local value

  require_file "$EXECUTION_DESIGN" || true
  require_file "$EXECUTION_GUIDE" || true
  require_file "$EXECUTION_ENTRY" || true
  require_file "$CHECKPOINT_TEMPLATE" || true
  require_file "$EXECUTION_POLICY" || true
  if [[ ! -f "$INSTALLATION_LOCK" ]]; then
    require_file "$HUMAN_VIEW_DESIGN" || true
    require_file "$GOVERNANCE_DESIGN" || true
    require_file "$HUMAN_VIEW_GUIDE" || true
  fi

  if [[ -f "$EXECUTION_DESIGN" ]]; then
    for section in \
      Purpose 'Authority Boundary' 'Lifecycle Status And Loop State' \
      'Checkpoint Contract' 'Human View Projection Handoff' 'Approval Fence' 'Runtime Boundary' \
      'Acceptance Scenarios' 'Change Log'
    do
      require_section "$EXECUTION_DESIGN" "$section"
    done
    for value in ready running awaiting_user awaiting_external needs_review stopped succeeded; do
      require_contains "$EXECUTION_DESIGN" "\`$value\`"
    done
  fi

  if [[ -f "$HUMAN_VIEW_DESIGN" ]]; then
    for section in \
      Purpose 'Authority Boundary' Invariants 'Projection Pipeline' \
      'Single-Repository Presentation Contract' 'Interaction Stability Contract' 'Semantic Visual Contract' \
      'Snapshot API Contract' 'Retired Server Transport' 'Freshness And Consistency Contract' \
      'Read-Only And Security Boundary' 'Runtime Boundary' \
      'Failure Boundaries And Recovery' Observability 'Acceptance Scenarios' \
      Decisions 'Open Questions' References 'Change Log'
    do
      require_section "$HUMAN_VIEW_DESIGN" "$section"
    done
    for value in fresh updating direct degraded unknown; do
      require_contains "$HUMAN_VIEW_DESIGN" "\`$value\`"
    done
    require_contains "$HUMAN_VIEW_DESIGN" '405 Method Not Allowed'
    require_contains "$HUMAN_VIEW_DESIGN" 'capabilities'
    require_contains "$HUMAN_VIEW_DESIGN" 'human-view export --json'
    require_contains "$HUMAN_VIEW_DESIGN" 'snapshot.json'
    # The retired server transport must not come back as an operator rule.
    for retired in 'View start” to `human-view start`' 'human-view start` 후 `human-view url`' '이 계약은 아래 및 이전 문서의'; do
      for file in "$HUMAN_VIEW_DESIGN" "$HUMAN_VIEW_GUIDE" "$EXECUTION_ENTRY" "$REPO_ROOT/AGENTS.md" "$DOCS_DIR/ADOPT.md" \
        "$DOCS_DIR/_templates/adoption/agents.md" "$DOCS_DIR/_templates/adoption/adopt.md" "$DOCS_DIR/guide/codex-agent-guidance.md"; do
        if [[ -f "$file" ]] && grep -Fq -- "$retired" "$file"; then
          error "retired Board server rule '$retired' remains in ${file#$REPO_ROOT/}"
        fi
      done
    done
    for value in 'displayName' 'locale' 'tabLabels' 'overview' 'domain' 'policies' 'guidelines' 'initiatives' 'review' 'execution' 'evidence'; do
      require_contains "$HUMAN_VIEW_DESIGN" "$value"
    done
  fi

  if [[ -f "$GOVERNANCE_DESIGN" ]]; then
    for section in Context 'Authority Boundary' 'Artifact Contracts' 'Change Log'; do
      require_section "$GOVERNANCE_DESIGN" "$section"
    done
    for value in human-policy normative-standard proposal approval exception evidence; do
      require_contains "$GOVERNANCE_DESIGN" "$value"
    done
  fi

  if [[ -f "$EXECUTION_GUIDE" ]]; then
    for section in \
      Purpose 'Operating Principle' 'Artifact Roles' 'Task Opt-In Contract' \
      'Directive And Policy Resolution' 'Execution Loop' 'State Transitions' \
      'Checkpoint Update Contract' 'Human Attention And Handoff' \
      'Evidence And Receipt Contract' 'Stop And Resume Rules' \
      'Risk And Approval' Closeout 'Failure Response' 'Downstream Adoption' \
      References 'Change Log'
    do
      require_section "$EXECUTION_GUIDE" "$section"
    done
  fi

  if [[ -f "$HUMAN_VIEW_GUIDE" ]]; then
    for section in \
      Purpose 'Information Architecture' 'Seven-Tab Product Plan' \
      'Interaction And Refresh Stability' 'Semantic Design System' \
      'Attention Queue' 'Policy To Task Trace View' 'Evidence Review' \
      'Read-Only Interaction Rule' 'Approval Workflow' 'Acceptance Checklist' \
      References 'Change Log'
    do
      require_section "$HUMAN_VIEW_GUIDE" "$section"
    done
    for value in ready running awaiting_user awaiting_external needs_review stopped succeeded; do
      require_contains "$HUMAN_VIEW_GUIDE" "$value"
    done
    require_contains "$HUMAN_VIEW_GUIDE" 'proposed / accepted_for_promotion / effective / superseded'
    for value in 'displayName' 'locale' 'tabLabels' 'overview' 'domain' 'policies' 'guidelines' 'initiatives' 'review' 'execution' 'evidence'; do
      require_contains "$HUMAN_VIEW_GUIDE" "$value"
    done
  fi

  if [[ -f "$EXECUTION_ENTRY" ]]; then
    for section in \
      Purpose 'Load Order' 'Start Gate' 'Execute Loop' 'State Routing' \
      'Evidence Barrier' 'Stop And Ask' Closeout Verification 'Human Handoff' \
      References 'Change Log'
    do
      require_section "$EXECUTION_ENTRY" "$section"
    done
    require_contains "$EXECUTION_ENTRY" 'stopped / CONFLICT'
    require_contains "$EXECUTION_ENTRY" 'Goal Verification'
    require_contains "$EXECUTION_ENTRY" 'turn마다 다시 승인받지 않습니다'
    require_contains "$EXECUTION_ENTRY" 'opaque ID/hash/token 복사를 요구하지 않습니다'
  fi

  for value in \
    '`executing`' '`verifying`' '`awaiting-human-input`' \
    '`awaiting-human-approval`' '`awaiting-external`' '`ready-for-review`' \
    'loop_state: closed'
  do
    for file in "$EXECUTION_DESIGN" "$HUMAN_VIEW_DESIGN" "$HUMAN_VIEW_GUIDE"; do
      if [[ -f "$file" ]] && grep -Fq -- "$value" "$file"; then
        error "deprecated loop state token '$value' remains in public execution/view contract"
      fi
    done
  done

  if [[ -f "$CHECKPOINT_TEMPLATE" ]]; then
    for field in \
      type execution_contract checkpoint_id checkpoint_seq task_id \
      task_contract_revision attempt_seq loop_state stop_reason next_actor \
      current_hypothesis last_action next_action resume_when policy_refs \
      directive_refs evidence risks attention receipts domain_supervision_refs domain_decision_refs budget source_revision \
      source_hash recorded_at
    do
      if ! frontmatter_has_key "$CHECKPOINT_TEMPLATE" "$field"; then
        error "checkpoint template missing frontmatter field: $field"
      fi
    done
    for section in \
      Purpose 'Human Snapshot' 'Task Contract Fence' 'Policy And Directive Refs' \
      'Current Hypothesis' 'Last Action' 'Next Actor And Action' \
      'Resume Condition' Evidence Risks Attention Receipts 'Domain Supervision' Budget 'Transition Note'
    do
      require_section "$CHECKPOINT_TEMPLATE" "$section"
    done
    require_contains "$CHECKPOINT_TEMPLATE" 'material delta가 없고 기존 authority가 fresh하면 반복 approval attention을 만들지 않습니다'
  fi

  if [[ -f "$ASSIGNMENT_CHECKPOINT_TEMPLATE" ]]; then
    for field in checkpoint_layout assignment_id actor_role checkpoint_id task_id loop_state next_actor source_hash budget; do
      frontmatter_has_key "$ASSIGNMENT_CHECKPOINT_TEMPLATE" "$field" || \
        error "assignment checkpoint template missing frontmatter field: $field"
    done
    require_contains "$ASSIGNMENT_CHECKPOINT_TEMPLATE" 'checkpoint_layout: per-assignment'
  fi

  if [[ -f "$EXECUTION_POLICY" ]]; then
    require_contains "$EXECUTION_POLICY" 'task_loop_state: derived_aggregate'
    require_contains "$EXECUTION_POLICY" 'source_hash_target: linked_task_bytes_excluding_loop_state_mirror'
    for value in \
      'version: 1' 'contract: v1' 'grandfather_without_opt_in: true' \
      'task_status_separate: true' 'ai_self_approval: forbidden' \
      'task_goal_weakening: supersede_or_reissue' \
      'unresolved_conflict: stop_with_conflict' \
      'reuse_fresh_in_scope_decisions: true' \
      'approval_requires_material_delta_or_human_only_boundary: true' \
      'turn_boundary_requires_reapproval: false' \
      'opaque_copy_paste_as_approval: forbidden' \
      'blocked_scope: minimal_dependent_action' \
      'independent_work_requires_dependency_and_authority_evidence: true' \
      'lifecycle_compatibility:' \
      'required_loop_state: succeeded' \
      'trusted_runtime_verification_separate_from_static_validation: true'
    do
      require_contains "$EXECUTION_POLICY" "$value"
    done
    for value in ready running awaiting_user awaiting_external needs_review stopped succeeded; do
      require_contains "$EXECUTION_POLICY" "    - $value"
    done
    for value in NO_PROGRESS BUDGET_EXCEEDED BLOCKED CONFLICT SAFETY; do
      require_contains "$EXECUTION_POLICY" "    - $value"
    done
    for value in draft active blocked done closed superseded cancelled; do
      require_contains "$EXECUTION_POLICY" "    - $value"
    done
    for field in \
      checkpoint_id checkpoint_seq task_id task_contract_revision attempt_seq \
      loop_state stop_reason next_actor current_hypothesis last_action next_action \
      resume_when policy_refs directive_refs evidence risks attention receipts \
      domain_supervision_refs domain_decision_refs budget source_revision source_hash recorded_at
    do
      require_contains "$EXECUTION_POLICY" "    - $field"
    done
  fi

  if [[ -f "$EXECUTION_DESIGN" ]]; then
    require_contains "$EXECUTION_DESIGN" 'time_limit_minutes: 60'
    require_contains "$EXECUTION_DESIGN" 'receipt_kind: command | test | review | decision | approval | handoff'
    require_contains "$EXECUTION_DESIGN" 'decision_package:'
    require_contains "$EXECUTION_DESIGN" 'material_delta:'
    require_contains "$EXECUTION_DESIGN" 'blocked_scope:'
    require_contains "$EXECUTION_DESIGN" 'unblocked_actions:'
    require_contains "$EXECUTION_DESIGN" 'opaque token 또는 정해진 문장을 복사해 발화하도록 요구하지 않습니다'
  fi

  if [[ -f "$EXECUTION_GUIDE" ]]; then
    require_contains "$EXECUTION_GUIDE" 'material delta나 새 human-only boundary가 없으면 반복 승인을 요청하지 않고'
    require_contains "$EXECUTION_GUIDE" '차단은 승인이 필요한 최소 action에 한정하며'
  fi

  if [[ -f "$HUMAN_VIEW_GUIDE" ]]; then
    require_contains "$HUMAN_VIEW_GUIDE" '기존 결정에서 material delta 또는 human-only boundary가 없으면 새 approval card를 만들지 않습니다'
    require_contains "$HUMAN_VIEW_GUIDE" '특정 opaque phrase 복사를 요구하지 않습니다'
  fi
}

find_task_by_id() {
  local wanted_id="$1"
  local file

  shopt -s nullglob
  for file in "$DOCS_DIR"/tasks/T*.md "$DOCS_DIR"/provisional/tasks/TMP-T-*.md; do
    if [[ "$(frontmatter_scalar "$file" doc_id)" == "$wanted_id" ]]; then
      printf '%s\n' "$file"
      shopt -u nullglob
      return 0
    fi
  done
  shopt -u nullglob
  return 1
}

validate_checkpoint() {
  local file="$1"
  local task_id
  local task_file
  local state
  local stop_reason
  local next_actor
  local value
  local key
  local count
  local task_revision
  local task_state
  local iterations_used
  local iterations_max
  local elapsed_minutes
  local time_limit_minutes
  local source_hash
  local source_revision
  local task_source_hash
  local committed_task_hash
  local task_relative
  local budget_exhausted=0
  local layout
  local assignment_id
  local actor_role
  local budget_mode

  if [[ ! -f "$file" ]]; then
    error "checkpoint not found: ${file#$REPO_ROOT/}"
    return
  fi
  if ! has_frontmatter "$file"; then
    error "checkpoint missing YAML frontmatter: ${file#$REPO_ROOT/}"
    return
  fi

  for key in \
    type execution_contract checkpoint_id checkpoint_seq task_id \
    task_contract_revision attempt_seq loop_state stop_reason next_actor \
    current_hypothesis last_action next_action resume_when policy_refs \
    directive_refs evidence risks attention receipts domain_supervision_refs domain_decision_refs budget source_revision \
    source_hash recorded_at
  do
    if ! frontmatter_has_key "$file" "$key"; then
      error "checkpoint missing frontmatter field '$key': ${file#$REPO_ROOT/}"
    fi
  done

  [[ "$(frontmatter_scalar "$file" type)" == "execution-checkpoint" ]] || \
    error "checkpoint type must be execution-checkpoint: ${file#$REPO_ROOT/}"
  [[ "$(frontmatter_scalar "$file" execution_contract)" == "v1" ]] || \
    error "checkpoint execution_contract must be v1: ${file#$REPO_ROOT/}"

  layout="$(frontmatter_scalar "$file" checkpoint_layout)"
  layout="${layout:-single}"
  if ! is_checkpoint_layout "$layout"; then
    error "unsupported checkpoint_layout '$layout' in ${file#$REPO_ROOT/}"
    layout="single"
  fi
  if [[ "$layout" == "per-assignment" ]]; then
    assignment_id="$(frontmatter_scalar "$file" assignment_id)"
    actor_role="$(frontmatter_scalar "$file" actor_role)"
    if [[ ! "$assignment_id" =~ ^[a-z0-9][a-z0-9._-]{0,63}$ ]]; then
      error "per-assignment checkpoint assignment_id must be a lowercase slug in ${file#$REPO_ROOT/}"
    elif [[ "$(basename "$file" .md)" != "$assignment_id" ]]; then
      error "per-assignment checkpoint file name must equal assignment_id in ${file#$REPO_ROOT/}"
    fi
    if [[ ! "$actor_role" =~ ^[a-z0-9][a-z0-9._-]{0,63}$ ]]; then
      error "per-assignment checkpoint actor_role must be a role id in ${file#$REPO_ROOT/}"
    fi
    if [[ "$(basename "$(dirname "$file")")" != "$(frontmatter_scalar "$file" task_id)" ]]; then
      error "per-assignment checkpoint must live in docs/checkpoints/<task_id>/: ${file#$REPO_ROOT/}"
    fi
  elif [[ "$(basename "$(dirname "$file")")" != "checkpoints" ]]; then
    error "single-layout checkpoint must be a direct docs/checkpoints/*.md file: ${file#$REPO_ROOT/}"
  fi

  value="$(frontmatter_scalar "$file" checkpoint_id)"
  [[ -n "$value" ]] || error "checkpoint_id must be non-empty: ${file#$REPO_ROOT/}"

  for key in checkpoint_seq attempt_seq; do
    value="$(frontmatter_scalar "$file" "$key")"
    if [[ ! "$value" =~ ^[1-9][0-9]*$ ]]; then
      error "$key must be a positive integer in ${file#$REPO_ROOT/}: ${value:-<empty>}"
    fi
  done

  for key in task_id task_contract_revision current_hypothesis last_action next_action resume_when source_revision source_hash recorded_at; do
    value="$(frontmatter_scalar "$file" "$key")"
    [[ -n "$value" ]] || error "$key must be non-empty: ${file#$REPO_ROOT/}"
  done
  # Method provider grade (optional; blank means not yet recorded).
  value="$(frontmatter_scalar "$file" method_grade)"
  case "$value" in
    ""|verified|partial|unavailable|not-applicable) ;;
    *) error "checkpoint method_grade must be verified|partial|unavailable|not-applicable in ${file#$REPO_ROOT/}" ;;
  esac
  if [[ "$HP_METHOD_PROVIDER" == "none" && -n "$value" && "$value" != "not-applicable" ]]; then
    error "method.provider is none, so checkpoint method_grade must be not-applicable in ${file#$REPO_ROOT/}"
  fi
  if [[ "$HP_METHOD_PROVIDER" != "none" && "$value" == "not-applicable" ]]; then
    error "checkpoint method_grade not-applicable requires method.provider: none in ${file#$REPO_ROOT/}"
  fi
  if [[ "$HP_METHOD_ON_UNAVAILABLE" == "block" && "$value" == "unavailable" ]]; then
    case "$(frontmatter_scalar "$file" loop_state)" in
      running|succeeded)
        error "method.on_unavailable is block: a checkpoint without the method provider cannot be running or succeeded in ${file#$REPO_ROOT/}" ;;
    esac
  fi

  for key in current_hypothesis last_action next_action; do
    validate_orchestrator_ref_value "$(frontmatter_scalar "$file" "$key")" progress_state "$HP_OWNER_PROGRESS_STATE" \
      "checkpoint $key in ${file#$REPO_ROOT/}"
  done
  validate_orchestrator_ref_value "$(frontmatter_scalar "$file" resume_when)" resume_condition harness \
    "checkpoint resume_when in ${file#$REPO_ROOT/}"

  task_id="$(frontmatter_scalar "$file" task_id)"
  if ! is_task_id "$task_id"; then
    error "checkpoint task_id must match T#### (or TMP-T-<8 hex> with provisional numbering): ${file#$REPO_ROOT/}: $task_id"
  elif task_file="$(find_task_by_id "$task_id")"; then
    if [[ "$(frontmatter_scalar "$task_file" execution_contract)" != "v1" ]]; then
      error "checkpoint task is not opted into execution_contract v1: $task_id"
    else
      task_revision="$(frontmatter_scalar "$task_file" task_contract_revision)"
      task_state="$(frontmatter_scalar "$task_file" loop_state)"
      if [[ "$task_revision" != "$(frontmatter_scalar "$file" task_contract_revision)" ]]; then
        error "checkpoint task_contract_revision does not match $task_id"
      fi
      if [[ "$(frontmatter_scalar "$task_file" checkpoint_layout)" == "per-assignment" ]]; then
        [[ "$layout" == "per-assignment" ]] || error "task $task_id uses per-assignment checkpoints; ${file#$REPO_ROOT/} must declare checkpoint_layout: per-assignment"
      elif [[ "$layout" == "per-assignment" ]]; then
        error "checkpoint ${file#$REPO_ROOT/} is per-assignment but task $task_id does not declare checkpoint_layout: per-assignment"
      fi
      if [[ "$layout" == "single" && "$task_state" != "$(frontmatter_scalar "$file" loop_state)" ]]; then
        error "checkpoint loop_state does not match task mirror for $task_id"
      fi
      source_hash="$(frontmatter_scalar "$file" source_hash)"
      if [[ "$layout" == "per-assignment" ]]; then
        task_source_hash="$(task_fence_hash "$task_file")"
      else
        task_source_hash="$(sha256_file "$task_file")"
      fi
      if [[ "$source_hash" != "$task_source_hash" ]]; then
        error "checkpoint source_hash does not match linked task bytes for $task_id"
      fi
      source_revision="$(frontmatter_scalar "$file" source_revision)"
      if [[ "$source_revision" != "working-tree" ]]; then
        if [[ ! "$source_revision" =~ ^[a-f0-9]{40}$ ]] || \
           ! git -C "$REPO_ROOT" rev-parse --verify "${source_revision}^{commit}" >/dev/null 2>&1; then
          error "checkpoint source_revision must be working-tree or a resolvable full Git commit for $task_id"
        else
          task_relative="${task_file#$REPO_ROOT/}"
          if [[ "$layout" == "per-assignment" ]]; then
            committed_task_hash="$(task_fence_hash_at "$source_revision" "$task_relative" || true)"
          else
            committed_task_hash="$(git -C "$REPO_ROOT" show "${source_revision}:${task_relative}" | sha256_stdin || true)"
          fi
          if [[ -n "$committed_task_hash" ]]; then
            [[ "$committed_task_hash" == "$source_hash" ]] || \
              error "checkpoint source_revision does not resolve the linked task bytes for $task_id"
          else
            error "checkpoint source_revision cannot read the linked task for $task_id"
          fi
        fi
      fi
    fi
  else
    error "checkpoint references missing task: $task_id"
  fi

  state="$(frontmatter_scalar "$file" loop_state)"
  if ! is_loop_state "$state"; then
    error "unsupported loop_state '$state' in ${file#$REPO_ROOT/}"
  fi

  stop_reason="$(frontmatter_scalar "$file" stop_reason)"
  if [[ "$state" == "stopped" ]]; then
    if ! is_stop_reason "$stop_reason"; then
      error "stopped checkpoint requires a supported stop_reason in ${file#$REPO_ROOT/}"
    fi
  elif [[ -n "$stop_reason" && "$stop_reason" != "none" ]]; then
    error "only stopped checkpoint may declare stop_reason in ${file#$REPO_ROOT/}"
  fi

  next_actor="$(frontmatter_scalar "$file" next_actor)"
  if ! is_next_actor "$next_actor"; then
    error "unsupported next_actor '$next_actor' in ${file#$REPO_ROOT/}"
  fi

  case "$state" in
    ready|running)
      [[ "$next_actor" == "agent" ]] || is_role_actor "$next_actor" || \
        error "$state checkpoint must use next_actor: agent or role:<id> in ${file#$REPO_ROOT/}"
      ;;
    awaiting_user)
      [[ "$next_actor" == "user" ]] || error "awaiting_user checkpoint must use next_actor: user in ${file#$REPO_ROOT/}"
      ;;
    awaiting_external)
      [[ "$next_actor" == "external" ]] || error "awaiting_external checkpoint must use next_actor: external in ${file#$REPO_ROOT/}"
      ;;
    needs_review)
      [[ "$next_actor" == "reviewer" || "$next_actor" == "user" ]] || is_role_actor "$next_actor" || \
        error "needs_review checkpoint must use next_actor reviewer|user|role:<id> in ${file#$REPO_ROOT/}"
      ;;
    stopped)
      [[ "$next_actor" != "none" ]] || error "stopped checkpoint must name a next actor in ${file#$REPO_ROOT/}"
      ;;
    succeeded)
      [[ "$next_actor" == "none" ]] || error "succeeded checkpoint must use next_actor: none in ${file#$REPO_ROOT/}"
      ;;
  esac

  if [[ -n "${task_file:-}" && "$(frontmatter_scalar "$task_file" domain_contract)" == "v2" && "$state" == "running" ]]; then
    task_supervision_state="$(frontmatter_scalar "$task_file" domain_supervision_state)"
    task_decision_ref="$(frontmatter_scalar "$task_file" domain_decision_ref)"
    if [[ "$task_supervision_state" == "blocked-conflict" ]]; then
      error "running checkpoint cannot bypass blocked AI Domain Expert supervision in ${file#$REPO_ROOT/}"
    elif [[ "$task_supervision_state" == "decision-required" && -z "$task_decision_ref" ]]; then
      error "running checkpoint requires the exact human domain decision requested by AI Domain Expert in ${file#$REPO_ROOT/}"
    fi
    if ! "$DOMAIN_SUPERVISION_VALIDATOR" "$task_file" >/dev/null; then
      error "running checkpoint requires current task/model/implementation supervision bytes in ${file#$REPO_ROOT/}"
    fi
  fi

  if ! frontmatter_has_key "$file" policy_refs || [[ "$(frontmatter_list_count "$file" policy_refs)" == "0" ]]; then
    error "checkpoint requires at least one policy_refs entry: ${file#$REPO_ROOT/}"
  fi
  if ! frontmatter_has_key "$file" directive_refs; then
    error "checkpoint must declare directive_refs, even when empty: ${file#$REPO_ROOT/}"
  fi

  while IFS= read -r value; do
    validate_local_ref "$value" "${file#$REPO_ROOT/} policy_refs"
  done < <(frontmatter_list_items "$file" policy_refs)
  while IFS= read -r value; do
    validate_local_ref "$value" "${file#$REPO_ROOT/} directive_refs"
  done < <(frontmatter_list_items "$file" directive_refs)
  for key in evidence attention receipts domain_supervision_refs domain_decision_refs; do
    while IFS= read -r value; do
      validate_local_ref "$value" "${file#$REPO_ROOT/} $key"
    done < <(frontmatter_list_items "$file" "$key")
  done

  # Budget mode: a checkpoint without budget.mode keeps the enforced v1 meaning.
  # A declared mode must be at least as strict as document-harness.yaml execution_loop.budget_mode so
  # a single checkpoint cannot relax the repository budget policy.
  budget_mode="$(frontmatter_nested_scalar "$file" budget mode)"
  if [[ -n "$budget_mode" ]]; then
    case "$budget_mode" in
      none|advisory|enforced) ;;
      *) error "checkpoint budget.mode must be none|advisory|enforced in ${file#$REPO_ROOT/}" ;;
    esac
    # A checkpoint may be stricter than the repository mode, never weaker
    # (none < advisory < enforced).
    budget_mode_rank() { case "$1" in none) echo 0 ;; advisory) echo 1 ;; *) echo 2 ;; esac; }
    (( $(budget_mode_rank "$budget_mode") >= $(budget_mode_rank "$HP_BUDGET_MODE") )) || \
      error "checkpoint budget.mode '$budget_mode' is weaker than execution_loop.budget_mode '$HP_BUDGET_MODE' in ${file#$REPO_ROOT/}"
  else
    budget_mode="enforced"
  fi

  for key in iterations_used iterations_max elapsed_minutes time_limit_minutes; do
    value="$(frontmatter_nested_scalar "$file" budget "$key")"
    if [[ "$budget_mode" == "none" && -z "$value" ]]; then
      continue
    fi
    if [[ ! "$value" =~ ^[0-9]+$ ]]; then
      error "checkpoint budget.$key must be a non-negative integer in ${file#$REPO_ROOT/}"
    fi
  done

  iterations_used="$(frontmatter_nested_scalar "$file" budget iterations_used)"
  iterations_max="$(frontmatter_nested_scalar "$file" budget iterations_max)"
  elapsed_minutes="$(frontmatter_nested_scalar "$file" budget elapsed_minutes)"
  time_limit_minutes="$(frontmatter_nested_scalar "$file" budget time_limit_minutes)"
  if [[ "$budget_mode" == "enforced" && "$iterations_used" =~ ^[0-9]+$ && "$iterations_max" =~ ^[0-9]+$ ]] && \
     (( iterations_used > iterations_max )); then
    error "checkpoint budget iterations_used exceeds iterations_max in ${file#$REPO_ROOT/}"
  fi
  if [[ "$budget_mode" == "enforced" && "$elapsed_minutes" =~ ^[0-9]+$ && "$time_limit_minutes" =~ ^[0-9]+$ ]] && \
     (( elapsed_minutes > time_limit_minutes )); then
    error "checkpoint budget elapsed_minutes exceeds time_limit_minutes in ${file#$REPO_ROOT/}"
  fi
  if [[ "$iterations_max" =~ ^[0-9]+$ ]] && (( iterations_max < 1 )); then
    error "checkpoint budget.iterations_max must be positive in ${file#$REPO_ROOT/}"
  fi
  if [[ "$time_limit_minutes" =~ ^[0-9]+$ ]] && (( time_limit_minutes < 1 )); then
    error "checkpoint budget.time_limit_minutes must be positive in ${file#$REPO_ROOT/}"
  fi
  if [[ "$budget_mode" != "none" && "$iterations_used" =~ ^[0-9]+$ && "$iterations_max" =~ ^[1-9][0-9]*$ && \
        "$elapsed_minutes" =~ ^[0-9]+$ && "$time_limit_minutes" =~ ^[1-9][0-9]*$ ]]; then
    if (( iterations_used >= iterations_max || elapsed_minutes >= time_limit_minutes )); then
      budget_exhausted=1
    fi
  fi
  if [[ "$budget_mode" == "advisory" ]] && (( budget_exhausted == 1 )); then
    echo "warning: advisory budget limit reached in ${file#$REPO_ROOT/}; the limit is advisory; stop only on repeated failure or a human decision" >&2
  fi
  if [[ "$budget_mode" == "enforced" ]]; then
    if (( budget_exhausted == 1 )) && [[ "$state" != "stopped" && "$state" != "succeeded" ]]; then
      error "exhausted checkpoint budget requires stopped/BUDGET_EXCEEDED or succeeded in ${file#$REPO_ROOT/}"
    fi
    if [[ "$state" == "stopped" && "$stop_reason" == "BUDGET_EXCEEDED" ]] && (( budget_exhausted == 0 )); then
      error "BUDGET_EXCEEDED checkpoint has not reached a declared budget limit in ${file#$REPO_ROOT/}"
    fi
    if [[ "$state" == "stopped" && "$stop_reason" != "BUDGET_EXCEEDED" ]] && (( budget_exhausted == 1 )); then
      error "stopped checkpoint at a budget limit must use BUDGET_EXCEEDED in ${file#$REPO_ROOT/}"
    fi
  fi

  source_hash="$(frontmatter_scalar "$file" source_hash)"
  source_revision="$(frontmatter_scalar "$file" source_revision)"
  [[ "$source_hash" =~ ^[a-f0-9]{64}$ ]] || \
    error "checkpoint source_hash must be a SHA-256 digest in ${file#$REPO_ROOT/}"
  [[ "$source_revision" == "working-tree" || "$source_revision" =~ ^[a-f0-9]{40}$ ]] || \
    error "checkpoint source_revision must be working-tree or a full Git commit in ${file#$REPO_ROOT/}"

  if [[ "$state" == "awaiting_user" || "$state" == "awaiting_external" || "$state" == "needs_review" || "$state" == "stopped" ]]; then
    count="$(frontmatter_list_count "$file" attention)"
    if [[ "$count" == "0" ]]; then
      error "$state checkpoint requires at least one attention ref in ${file#$REPO_ROOT/}"
    fi
  fi

  if [[ "$state" == "succeeded" ]]; then
    [[ "$(frontmatter_list_count "$file" evidence)" != "0" ]] || \
      error "succeeded checkpoint requires evidence refs in ${file#$REPO_ROOT/}"
    [[ "$(frontmatter_list_count "$file" receipts)" != "0" ]] || \
      error "succeeded checkpoint requires receipt refs in ${file#$REPO_ROOT/}"
    [[ "$(frontmatter_list_count "$file" attention)" == "0" ]] || \
      error "succeeded checkpoint cannot retain unresolved attention in ${file#$REPO_ROOT/}"
    if [[ -n "${task_file:-}" && "$(frontmatter_scalar "$task_file" domain_contract)" == "v2" ]]; then
      task_supervision_state="$(frontmatter_scalar "$task_file" domain_supervision_state)"
      task_decision_ref="$(frontmatter_scalar "$task_file" domain_decision_ref)"
      [[ "$(frontmatter_list_count "$file" domain_supervision_refs)" != "0" ]] || \
        error "succeeded domain_contract v2 checkpoint requires domain_supervision_refs in ${file#$REPO_ROOT/}"
      [[ "$(frontmatter_list_items "$file" domain_supervision_refs | head -n 1)" == "$(frontmatter_scalar "$task_file" domain_supervision_ref)" ]] || \
        error "checkpoint domain_supervision_refs must mirror current task review in ${file#$REPO_ROOT/}"
      if [[ -n "$task_decision_ref" ]]; then
        [[ "$(frontmatter_list_items "$file" domain_decision_refs | head -n 1)" == "$task_decision_ref" ]] || \
          error "checkpoint domain_decision_refs must mirror current task decision in ${file#$REPO_ROOT/}"
      fi
      if ! "$DOMAIN_SUPERVISION_VALIDATOR" --closeout "$task_file" >/dev/null; then
        error "succeeded checkpoint requires aligned domain supervision or a current human-accepted temporary deviation in ${file#$REPO_ROOT/}"
      fi
    fi
    for key in evidence receipts; do
      while IFS= read -r value; do
        validate_durable_ref "$value" "${file#$REPO_ROOT/} $key"
      done < <(frontmatter_list_items "$file" "$key")
    done
  fi

  for key in \
    Purpose 'Human Snapshot' 'Task Contract Fence' 'Policy And Directive Refs' \
    'Current Hypothesis' 'Last Action' 'Next Actor And Action' \
    'Resume Condition' Evidence Risks Attention Receipts 'Domain Supervision' Budget 'Transition Note'
  do
    if ! frontmatter_section_exists "$file" "$key"; then
      error "checkpoint missing section '## $key': ${file#$REPO_ROOT/}"
    fi
  done
}

validate_assignment_set() {
  local file="$1"
  local task_id="$2"
  local task_revision="$3"
  local task_state="$4"
  local task_status="$5"
  local checkpoint_ref="$6"
  local directory="$REPO_ROOT/$checkpoint_ref"
  local assignment
  local tokens=()
  local derived

  if [[ "$checkpoint_ref" != "docs/checkpoints/${task_id}/" ]]; then
    error "per-assignment checkpoint_ref must be docs/checkpoints/${task_id}/: ${file#$REPO_ROOT/}: $checkpoint_ref"
    return
  fi
  if [[ -L "${directory%/}" ]]; then
    error "per-assignment checkpoint directory must not be a symlink: $checkpoint_ref"
    return
  fi
  local restore_nullglob
  restore_nullglob="$(shopt -p nullglob)"
  shopt -s nullglob
  for assignment in "$directory"*.md; do
    if [[ -L "$assignment" ]]; then
      error "assignment checkpoint must not be a symlink: ${assignment#$REPO_ROOT/}"
      continue
    fi
    [[ "$(frontmatter_scalar "$assignment" task_id)" == "$task_id" ]] || \
      error "assignment checkpoint task_id mismatch for ${file#$REPO_ROOT/}: ${assignment#$REPO_ROOT/}"
    [[ "$(frontmatter_scalar "$assignment" task_contract_revision)" == "$task_revision" ]] || \
      error "assignment checkpoint task_contract_revision mismatch for ${file#$REPO_ROOT/}: ${assignment#$REPO_ROOT/}"
    tokens+=("$(frontmatter_scalar "$assignment" loop_state):$(frontmatter_scalar "$assignment" stop_reason)")
  done
  eval "$restore_nullglob"
  if (( ${#tokens[@]} == 0 )); then
    if [[ "$task_status" != "draft" || "$task_state" != "ready" ]]; then
      error "active or non-ready per-assignment task requires at least one assignment checkpoint in $checkpoint_ref"
    fi
    return
  fi
  derived="$(aggregate_loop_state "${tokens[@]}")"
  [[ "$task_state" == "$derived" ]] || \
    error "task loop_state '$task_state' must equal the derived per-assignment aggregate '$derived': ${file#$REPO_ROOT/}"
}

validate_opt_in_task() {
  local file="$1"
  local contract
  local task_id
  local task_status
  local task_revision
  local task_state
  local checkpoint_ref
  local checkpoint_path
  local task_layout

  if ! has_frontmatter "$file"; then
    return
  fi

  contract="$(frontmatter_scalar "$file" execution_contract)"
  if [[ -z "$contract" ]]; then
    return
  fi
  if [[ "$contract" != "v1" ]]; then
    error "unsupported execution_contract '$contract' in ${file#$REPO_ROOT/}"
    return
  fi

  validate_execution_task_lineage "$file" || true

  [[ "$(frontmatter_scalar "$file" type)" == "task" ]] || \
    error "execution_contract v1 is currently supported only for task docs: ${file#$REPO_ROOT/}"

  for key in task_contract_revision loop_state checkpoint_ref; do
    if ! frontmatter_has_key "$file" "$key"; then
      error "opt-in task missing frontmatter field '$key': ${file#$REPO_ROOT/}"
    fi
  done

  task_id="$(frontmatter_scalar "$file" doc_id)"
  task_status="$(frontmatter_scalar "$file" status)"
  task_revision="$(frontmatter_scalar "$file" task_contract_revision)"
  task_state="$(frontmatter_scalar "$file" loop_state)"
  checkpoint_ref="$(frontmatter_scalar "$file" checkpoint_ref)"
  validate_orchestrator_ref_value "$(frontmatter_scalar "$file" current_focus)" current_status "$HP_OWNER_CURRENT_STATUS" \
    "task current_focus in ${file#$REPO_ROOT/}"

  is_task_id "$task_id" || error "opt-in task doc_id must match T#### (or TMP-T-<8 hex> with provisional numbering): ${file#$REPO_ROOT/}"
  [[ "$task_revision" =~ ^[1-9][0-9]*$ ]] || \
    error "opt-in task task_contract_revision must be a positive integer: ${file#$REPO_ROOT/}"
  is_task_status "$task_status" || error "unsupported task status '$task_status': ${file#$REPO_ROOT/}"
  is_loop_state "$task_state" || error "unsupported task loop_state '$task_state': ${file#$REPO_ROOT/}"

  if is_task_status "$task_status" && is_loop_state "$task_state" && \
     ! is_status_state_compatible "$task_status" "$task_state"; then
    error "task status '$task_status' is incompatible with loop_state '$task_state': ${file#$REPO_ROOT/}"
  fi

  task_layout="$(frontmatter_scalar "$file" checkpoint_layout)"
  if grep -q '^- Checkpoint Layout:' "$file" && \
     [[ "$(sed -n 's/^- Checkpoint Layout:[[:space:]]*//p' "$file" | head -n 1)" != "${task_layout}" ]]; then
    error "frontmatter checkpoint_layout does not match visible metadata: ${file#$REPO_ROOT/}"
  fi
  task_layout="${task_layout:-single}"
  if ! is_checkpoint_layout "$task_layout"; then
    error "unsupported checkpoint_layout '$task_layout' in ${file#$REPO_ROOT/}"
    return
  fi

  if [[ -z "$checkpoint_ref" ]]; then
    if [[ "$task_status" != "draft" || "$task_state" != "ready" ]]; then
      error "active or non-ready opt-in task requires checkpoint_ref: ${file#$REPO_ROOT/}"
    fi
    return
  fi

  if [[ "$task_layout" == "per-assignment" ]]; then
    validate_assignment_set "$file" "$task_id" "$task_revision" "$task_state" "$task_status" "$checkpoint_ref"
    return
  fi

  if [[ "$checkpoint_ref" != docs/checkpoints/*.md ]]; then
    error "checkpoint_ref must be a docs/checkpoints/*.md path: ${file#$REPO_ROOT/}: $checkpoint_ref"
    return
  fi

  validate_local_ref "$checkpoint_ref" "${file#$REPO_ROOT/} checkpoint_ref"
  checkpoint_path="$REPO_ROOT/$checkpoint_ref"
  if [[ -f "$checkpoint_path" ]]; then
    if [[ "$(frontmatter_scalar "$checkpoint_path" task_id)" != "$task_id" ]]; then
      error "checkpoint_ref task_id mismatch for ${file#$REPO_ROOT/}"
    fi
    if [[ "$(frontmatter_scalar "$checkpoint_path" task_contract_revision)" != "$task_revision" ]]; then
      error "checkpoint_ref task_contract_revision mismatch for ${file#$REPO_ROOT/}"
    fi
    if [[ "$(frontmatter_scalar "$checkpoint_path" loop_state)" != "$task_state" ]]; then
      error "checkpoint_ref loop_state mismatch for ${file#$REPO_ROOT/}"
    fi
  fi
}

validate_all() {
  local file

  shopt -s nullglob
  for file in "$DOCS_DIR"/tasks/T*.md "$DOCS_DIR"/provisional/tasks/TMP-T-*.md; do
    validate_opt_in_task "$file"
  done
  for file in "$DOCS_DIR"/checkpoints/*.md "$DOCS_DIR"/checkpoints/*/*.md; do
    validate_checkpoint "$file"
  done
  shopt -u nullglob
}

validate_target() {
  local file="$1"
  local target_type

  if [[ ! -f "$file" ]]; then
    error "target not found: $file"
    return
  fi

  target_type="$(frontmatter_scalar "$file" type)"
  case "$target_type" in
    task) validate_opt_in_task "$file" ;;
    execution-checkpoint) validate_checkpoint "$file" ;;
    *) error "target must have frontmatter type task or execution-checkpoint: $file" ;;
  esac
}

load_harness_profile
validate_public_surfaces

if [[ $# -eq 0 || ( $# -eq 1 && "$1" == "--all" ) ]]; then
  validate_all
else
  for target in "$@"; do
    validate_target "$target"
  done
fi

if (( error_count > 0 )); then
  exit 1
fi

echo "Validated execution loop surfaces."
