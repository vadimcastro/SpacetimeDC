#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"

SERVER="${SPACETIME_SERVER:-maincloud}"
DB_NAME="${SPACETIME_DB:-dcvpp-demo}"
DELETE_DATA="${SPACETIME_DELETE_DATA:-never}"
SHOW_LOGS="${SPACETIME_SHOW_LOGS:-0}"

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  cat <<'EOF'
Usage: publish_backend.sh [--local]

Environment variables:
  SPACETIME_SERVER      Target server (default: maincloud)
  SPACETIME_DB          Database name (default: dcvpp-demo)
  SPACETIME_DELETE_DATA Set to "always" or "on-conflict" to republish with data handling
  SPACETIME_SHOW_LOGS   Set to 1 to show recent logs after publish
EOF
  exit 0
fi

if [[ "${1:-}" == "--local" ]]; then
  SERVER="local"
  DB_NAME="${SPACETIME_LOCAL_DB:-dcvpp}"
fi

cd "$BACKEND_DIR"

if [[ "$DELETE_DATA" == "always" ]]; then
  spacetime publish "$DB_NAME" --server "$SERVER" --delete-data=always --yes
elif [[ "$DELETE_DATA" == "on-conflict" ]]; then
  spacetime publish "$DB_NAME" --server "$SERVER" --delete-data=on-conflict --yes
else
  spacetime publish "$DB_NAME" --server "$SERVER" --yes
fi

if [[ "$SHOW_LOGS" == "1" ]]; then
  spacetime logs "$DB_NAME" --server "$SERVER" -n 50
fi
