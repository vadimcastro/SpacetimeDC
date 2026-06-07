# SpacetimeDC Simulation

To install dependencies:

```bash
bun install
```

To run the fleet simulator:

```bash
bun run simulate.ts
```

This connects data center agents to local SpacetimeDB at `ws://127.0.0.1:3000`, registers them against database `dcvpp`, warms a clean database to simulated 13:00, and starts calling `tick()` every second. The frontend ledger will stay empty if this process is not running, or if the backend was published under a different database name.

Demo defaults:

```text
FLEET_SIZE=18
TICK_INTERVAL_MS=1000
DEMO_START_HOUR=13
```

Override them when needed:

```bash
FLEET_SIZE=25 TICK_INTERVAL_MS=2000 DEMO_START_HOUR=0 bun run simulate.ts
```

`index.ts` imports `simulate.ts`, so either `bun run simulate.ts` or `bun run index.ts` starts the real simulator.
