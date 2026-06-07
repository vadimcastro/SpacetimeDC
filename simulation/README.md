# SpacetimeDC Simulation

The simulator spawns the synthetic data-center fleet, connects each agent to SpacetimeDB, and drives the backend tick loop so the dashboard gets live telemetry and settlement activity.

## Install

```bash
bun install
```

## Run

```bash
bun run simulate.ts
```

Default local settings:

```text
SPACETIMEDB_URI=ws://127.0.0.1:3000
SPACETIMEDB_DB=dcvpp
FLEET_SIZE=18
TICK_INTERVAL_MS=1000
DEMO_START_HOUR=13
```

Override them when needed:

```bash
SPACETIMEDB_URI=https://maincloud.spacetimedb.com \
SPACETIMEDB_DB=dcvpp-demo \
FLEET_SIZE=25 \
TICK_INTERVAL_MS=2000 \
DEMO_START_HOUR=13 \
bun run simulate.ts
```

`DEMO_START_HOUR=13` is the demo pacing default. It warms a clean database to early afternoon so the fleet reaches stronger prices and settlements sooner.

## Notes

- `index.ts` imports `simulate.ts`, so `bun run index.ts` also starts the simulator.
- The simulator reads the SpacetimeDB endpoint from environment variables, which makes local and hosted demos use the same code path.
- The fleet model is synthetic but intentionally megawatt-scale and directionally realistic.
