#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SIM_DIR="$ROOT_DIR/simulation"

URI="${SPACETIMEDB_URI:-ws://127.0.0.1:3000}"
DB_NAME="${SPACETIMEDB_DB:-dcvpp}"
FLEET_SIZE="${FLEET_SIZE:-18}"
TICK_INTERVAL_MS="${TICK_INTERVAL_MS:-1000}"
DEMO_START_HOUR="${DEMO_START_HOUR:-13}"

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  cat <<'EOF'
Usage: run_simulator.sh

Environment variables:
  SPACETIMEDB_URI      SpacetimeDB websocket URI (default: ws://127.0.0.1:3000)
  SPACETIMEDB_DB       Database name (default: dcvpp)
  FLEET_SIZE          Number of synthetic campuses (default: 18)
  TICK_INTERVAL_MS    Tick cadence in milliseconds (default: 1000)
  DEMO_START_HOUR     Warmup hour for the demo (default: 13)
EOF
  exit 0
fi

cd "$SIM_DIR"

SPACETIMEDB_URI="$URI" \
SPACETIMEDB_DB="$DB_NAME" \
FLEET_SIZE="$FLEET_SIZE" \
TICK_INTERVAL_MS="$TICK_INTERVAL_MS" \
DEMO_START_HOUR="$DEMO_START_HOUR" \
bun run simulate.ts
