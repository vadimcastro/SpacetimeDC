#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  cat <<'EOF'
Usage: reset_backend.sh

Resets the hosted demo backend by republishing to Maincloud with destructive data clearing.
EOF
  exit 0
fi

SPACETIME_SERVER="${SPACETIME_SERVER:-maincloud}" \
SPACETIME_DB="${SPACETIME_DB:-dcvpp-demo}" \
SPACETIME_DELETE_DATA=always \
SPACETIME_SHOW_LOGS="${SPACETIME_SHOW_LOGS:-0}" \
"$ROOT_DIR/scripts/publish_backend.sh"
