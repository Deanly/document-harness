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

usage() {
  cat <<'USAGE'
Usage:
  ./docs/bin/validate-external-approval.sh [--all]
  ./docs/bin/validate-external-approval.sh <receipt.json> [...]

Behavior:
  - Validates document-harness.yaml (a missing profile resolves to defaults).
  - Without orchestrator.external_approval.verify_command, shape-checks any
    `externalAuthority` block in human approval/decision receipts and binds it
    to the receipt's approved digest and decider. Behavior is otherwise unchanged.
  - With a verify command, every human receipt (except receipts decided before
    the optional enforce_from instant that carry no reference) must be confirmed
    by the external orchestrator ledger. Missing references, verifier failures,
    timeouts, and mismatches fail closed.
USAGE
}

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  usage
  exit 0
fi

if ! command -v node >/dev/null 2>&1; then
  echo "error: Node.js is required for external approval validation" >&2
  exit 1
fi

node "$DOCS_DIR/lib/harness-profile.mjs" --root "$REPO_ROOT" check >/dev/null
exec node "$DOCS_DIR/lib/external-approval.mjs" --root "$REPO_ROOT" "$@"
