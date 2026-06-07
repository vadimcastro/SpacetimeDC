#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

SPACETIME_SERVER="${SPACETIME_SERVER:-maincloud}" \
SPACETIME_DB="${SPACETIME_DB:-dcvpp-demo}" \
SPACETIME_DELETE_DATA=always \
SPACETIME_SHOW_LOGS="${SPACETIME_SHOW_LOGS:-0}" \
"$ROOT_DIR/scripts/publish_backend.sh"
