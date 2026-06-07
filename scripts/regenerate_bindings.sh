#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"

cd "$BACKEND_DIR"

spacetime generate --lang typescript --out-dir ../frontend/src/generated --module-path ./spacetimedb
spacetime generate --lang typescript --out-dir ../simulation/generated --module-path ./spacetimedb
