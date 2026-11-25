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
REPO_ROOT="$(dirname "$DOCS_DIR")"
AUTHORITY_VALIDATOR="$DOCS_DIR/lib/domain-design-authority.mjs"
error_count=0
TARGETS=()
LEGACY_BASE_COMMIT=""

# A mature repository's pre-install delivery documents retain their original
# contract until they explicitly opt in. The captured migration commit is
# stable across later harness upgrades; targetSourceRevision is not.
if [[ -f "$DOCS_DIR/_indexes/harness-installation.yaml" && -f "$DOCS_DIR/_indexes/governance-catalog.json" ]]; then
  LEGACY_BASE_COMMIT="$(node -e '
    const fs = require("node:fs");
    try {
      const lock = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
      const catalog = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
      const base = catalog?.migration?.capturedRepository?.baseCommit;
      if (lock?.release?.id === "document-harness-public-v1" && /^[a-f0-9]{40}$/.test(base)) process.stdout.write(base);
    } catch {}
  ' "$DOCS_DIR/_indexes/harness-installation.yaml" "$DOCS_DIR/_indexes/governance-catalog.json")"
  if [[ -n "$LEGACY_BASE_COMMIT" ]] && ! git -C "$REPO_ROOT" merge-base --is-ancestor "$LEGACY_BASE_COMMIT" HEAD 2>/dev/null; then
    LEGACY_BASE_COMMIT=""
  fi
fi

error() {
  echo "error: $*" >&2
  error_count=$((error_count + 1))
}

frontmatter_scalar() {
  local file="$1"
  local key="$2"
  awk -v wanted="$key" '
    function trim(value) {
      sub(/^[[:space:]]+/, "", value)
      sub(/[[:space:]]+$/, "", value)
      if (value ~ /^".*"$/ || value ~ /^\047.*\047$/) value = substr(value, 2, length(value) - 2)
      return value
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

frontmatter_list() {
  local file="$1"
  local key="$2"
  awk -v list_key="$key" '
    $0 ~ "^" list_key ":[[:space:]]*$" { in_list = 1; next }
    in_list && /^  -[[:space:]]+[^[:space:]]/ {
      value = $0
      sub(/^  -[[:space:]]+/, "", value)
      gsub(/^"|"$/, "", value)
      print value
      next
    }
    in_list && /^[^[:space:]]/ { in_list = 0 }
  ' "$file"
}

list_contains() {
  local file="$1"
  local key="$2"
  local wanted="$3"
  frontmatter_list "$file" "$key" | grep -Fqx "$wanted"
}

meaningful() {
  [[ -n "$1" && "$1" != "null" && "$1" != "~" && "$1" != "[]" ]]
}

is_terminal_or_active() {
  case "$1" in
    active|blocked|done|closed|current) return 0 ;;
    *) return 1 ;;
  esac
}

validate_model_ref() {
  local owner="$1"
  local context="$2"
  local model_ref="$3"
  local resolved="$REPO_ROOT/$model_ref"
  local model_context

  [[ "$model_ref" =~ ^docs/design/contexts/[^/]+/domain-model\.md$ ]] || {
    error "$owner domain_model_refs must point to docs/design/contexts/<context>/domain-model.md: $model_ref"
    return
  }
  [[ -f "$resolved" ]] || { error "$owner references missing domain model: $model_ref"; return; }
  model_context="$(frontmatter_scalar "$resolved" bounded_context)"
  [[ "$model_context" == "$context" ]] || error "$owner domain context/ref mismatch: $context != $model_context"
  if ! node "$AUTHORITY_VALIDATOR" --root "$REPO_ROOT" --document "$model_ref" >/dev/null; then
    error "$owner domain model is not authoritative/current at its exact bytes: $model_ref"
  fi
}

validate_coverage() {
  local file="$1"
  local owner="$2"
  local id
  local ref
  local found

  for id in $(frontmatter_list "$file" covered_rule_ids); do
    [[ "$id" =~ ^BR-[A-Z0-9-]+$ ]] || { error "$owner has invalid covered_rule_ids entry: $id"; continue; }
    grep -Fq "$id" "$file" || error "$owner coverage table is missing rule $id"
    found=0
    while IFS= read -r ref; do
      [[ -f "$REPO_ROOT/$ref" ]] && grep -Fq "$id" "$REPO_ROOT/$ref" && found=1
    done < <(frontmatter_list "$file" domain_model_refs)
    [[ "$found" -eq 1 ]] || error "$owner covered rule is absent from domain_model_refs: $id"
  done
  for id in $(frontmatter_list "$file" covered_scenario_ids); do
    [[ "$id" =~ ^SCN-[A-Z0-9-]+$ ]] || { error "$owner has invalid covered_scenario_ids entry: $id"; continue; }
    grep -Fq "$id" "$file" || error "$owner coverage table is missing scenario $id"
    found=0
    while IFS= read -r ref; do
      [[ -f "$REPO_ROOT/$ref" ]] && grep -Fq "$id" "$REPO_ROOT/$ref" && found=1
      if [[ "$ref" =~ /domain-model\.md$ ]]; then
        local examples_ref="${ref%/domain-model.md}/examples.md"
        [[ -f "$REPO_ROOT/$examples_ref" ]] && grep -Fq "$id" "$REPO_ROOT/$examples_ref" && found=1
      fi
    done < <(frontmatter_list "$file" domain_model_refs)
    [[ "$found" -eq 1 ]] || error "$owner covered scenario is absent from domain model/examples: $id"
  done
}

validate_file() {
  local file="$1"
  local relative="${file#$REPO_ROOT/}"
  local type
  local status
  local contract
  local impact
  local legacy_doc_id
  local context_count
  local ref_count
  local context
  local ref
  local index

  [[ -f "$file" ]] || { error "file not found: $relative"; return; }
  type="$(frontmatter_scalar "$file" type)"
  if [[ "$type" != "project" && "$type" != "task" && "$type" != "qa" ]]; then
    return 0
  fi
  status="$(frontmatter_scalar "$file" status)"
  contract="$(frontmatter_scalar "$file" domain_contract)"
  impact="$(frontmatter_scalar "$file" domain_impact)"

  if [[ -z "$contract" && -n "$LEGACY_BASE_COMMIT" ]] &&
     git -C "$REPO_ROOT" cat-file -e "${LEGACY_BASE_COMMIT}:${relative}" 2>/dev/null; then
    legacy_doc_id="$(git -C "$REPO_ROOT" show "${LEGACY_BASE_COMMIT}:${relative}" | awk -F: '
      $1 == "doc_id" { sub(/^[[:space:]]+/, "", $2); sub(/[[:space:]]+$/, "", $2); print $2; exit }
    ')"
    if [[ -n "$legacy_doc_id" && "$legacy_doc_id" == "$(frontmatter_scalar "$file" doc_id)" ]]; then
      return
    fi
  fi

  if [[ "$contract" == "legacy-v0" ]]; then
    if [[ "$status" != "done" && "$status" != "closed" && "$status" != "retired" ]]; then
      error "$relative legacy-v0 is allowed only for terminal historical documents"
    fi
    return
  fi
  if [[ "$contract" == "v1" ]]; then
    if [[ "$status" != "done" && "$status" != "closed" && "$status" != "retired" ]]; then
      error "$relative domain_contract v1 is transitional and allowed only for terminal historical documents; active/current work requires v2 supervision"
    fi
  elif [[ "$contract" != "v2" ]]; then
    error "$relative must declare domain_contract: v2 or an explicit terminal historical contract"
    return
  fi
  case "$impact" in required|none) ;; *) error "$relative domain_impact must be required|none";; esac
  if [[ "$(frontmatter_list "$file" actor_roles | wc -l | tr -d ' ')" -eq 0 ]]; then
    error "$relative requires actor_roles"
  fi
  if ! is_terminal_or_active "$status"; then return; fi

  if [[ "$impact" == "none" ]]; then
    meaningful "$(frontmatter_scalar "$file" domain_impact_reason)" || error "$relative domain_impact none requires domain_impact_reason"
    if [[ "$contract" == "v1" ]]; then
      meaningful "$(frontmatter_scalar "$file" domain_review_ref)" || error "$relative transitional v1 domain_impact none requires an AI Domain Expert review ref"
    fi
    return
  fi

  context_count="$(frontmatter_list "$file" domain_contexts | wc -l | tr -d ' ')"
  ref_count="$(frontmatter_list "$file" domain_model_refs | wc -l | tr -d ' ')"
  [[ "$context_count" -gt 0 ]] || error "$relative required domain impact needs domain_contexts"
  [[ "$ref_count" -gt 0 ]] || error "$relative required domain impact needs domain_model_refs"
  [[ "$context_count" -eq "$ref_count" ]] || error "$relative domain_contexts and domain_model_refs must have 1:1 cardinality"

  index=1
  while IFS= read -r context; do
    ref="$(frontmatter_list "$file" domain_model_refs | sed -n "${index}p")"
    validate_model_ref "$relative" "$context" "$ref"
    index=$((index + 1))
  done < <(frontmatter_list "$file" domain_contexts)

  if [[ "$type" == "qa" ]]; then
    [[ "$(frontmatter_list "$file" covered_rule_ids | wc -l | tr -d ' ')" -gt 0 ]] || error "$relative current QA requires covered_rule_ids"
    [[ "$(frontmatter_list "$file" covered_scenario_ids | wc -l | tr -d ' ')" -gt 0 ]] || error "$relative current QA requires covered_scenario_ids"
    [[ "$(frontmatter_list "$file" source_documents | wc -l | tr -d ' ')" -gt 0 ]] || error "$relative current QA requires source_documents"
    validate_coverage "$file" "$relative"
  fi
}

if [[ $# -eq 0 || "${1:-}" == "--all" ]]; then
  while IFS= read -r -d '' file; do TARGETS+=("$file"); done < <(
    find "$DOCS_DIR"/projects "$DOCS_DIR"/tasks "$DOCS_DIR"/qa -maxdepth 1 -type f -name '*.md' ! -name README.md -print0 | sort -z
  )
else
  for candidate in "$@"; do
    [[ "$candidate" = /* ]] || candidate="$REPO_ROOT/$candidate"
    TARGETS+=("$candidate")
  done
fi

for file in "${TARGETS[@]}"; do validate_file "$file"; done
if [[ "$error_count" -gt 0 ]]; then
  echo "Domain lineage validation failed with $error_count error(s)." >&2
  exit 1
fi
echo "Validated domain lineage for ${#TARGETS[@]} delivery/QA document(s)."
