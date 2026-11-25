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

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  cat <<'USAGE'
Usage:
  ./docs/bin/validate-doc-metadata.sh [--all]
  ./docs/bin/validate-doc-metadata.sh <doc.md> [...]

Checks docs/**/*.md (templates excluded): frontmatter created/updated equal the
first-screen "- Created:" / "- Updated:" bullets, dates are YYYY-MM-DD with
updated >= created, and outside docs/design/ the newest Change Log entry is not
later than updated.
USAGE
  exit 0
fi

exec node "$DOCS_DIR/lib/doc-metadata.mjs" --root "$REPO_ROOT" "$@"
