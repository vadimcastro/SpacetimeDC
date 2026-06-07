# SpacetimeDC

First-draft local development notes for running this repo outside the Codex sandbox.

## Prerequisites

- Bun
- SpacetimeDB CLI
- Rust toolchain, for the SpacetimeDB module

## Install Dependencies

```bash
cd frontend
bun install

cd ../simulation
bun install
```

## Run The Local SpacetimeDB Backend

The frontend currently connects to `ws://127.0.0.1:3000` and database `dcvpp`.

In one terminal:

```bash
spacetime start
```

In another terminal:

```bash
cd backend
spacetime publish dcvpp --server local --yes
```

If you need a clean local database:

```bash
cd backend
spacetime publish dcvpp --server local --delete-data always --yes
```

When backend tables or reducers change, regenerate TypeScript bindings:

```bash
cd backend
spacetime generate --lang typescript --out-dir ../frontend/src/generated --module-path ./spacetimedb
spacetime generate --lang typescript --out-dir ../simulation/generated --module-path ./spacetimedb
```

## Run The Frontend

In a separate terminal:

```bash
cd frontend
bun run dev -- --host 127.0.0.1 --port 5173
```

Open the URL Vite prints, usually:

```text
http://127.0.0.1:5173/
```

Hot reload should pick up edits in `frontend/src`.

## Run The Simulation

Use this when you want local data center agents to connect and drive telemetry/settlements.

```bash
cd simulation
bun run simulate.ts
```

Demo-friendly defaults:

- `FLEET_SIZE=18`
- `TICK_INTERVAL_MS=1000`
- `DEMO_START_HOUR=13`

Override them when needed:

```bash
cd simulation
FLEET_SIZE=25 TICK_INTERVAL_MS=2000 DEMO_START_HOUR=0 bun run simulate.ts
```

`DEMO_START_HOUR=13` advances a clean local database to early afternoon before the visible live loop continues. That makes a 3-4 minute demo reach higher LMP prices, grid stress, curtailment, and settlement activity faster.

## Data Sources

This project does not currently pull live PJM, utility, or market data from an external API.

The backend seeds a representative 24-hour summer peak-day profile in `backend/spacetimedb/src/lib.rs`:

- Hourly baseline LMP prices, from low overnight prices to afternoon/evening stress prices.
- Hourly baseline PJM RegD-style balancing signals, negative when the grid has excess power and positive when it needs support.
- Deterministic high-frequency variation from the simulation tick, so the demo moves without random external dependencies.

The simulator in `simulation/simulate.ts` creates synthetic Northern Virginia data center agents:

- Campus locations such as Ashburn, Manassas, Reston, Sterling, and Chantilly.
- Representative IT load, flexible compute load, battery capacity, and charge/discharge limits.
- One leader connection that calls the backend `tick()` reducer on an interval.

The backend reducer calculates:

- Current simulated hour and price/signal frame.
- Requested VPP dispatch from the registered fleet capacity.
- Battery charging/discharging, flexible load curtailment, state of charge, delivered MW, grid frequency, and settlement payouts.

The frontend only visualizes SpacetimeDB tables. It does not invent its own telemetry or ledger rows.

`simulation/index.ts` imports `simulate.ts`, so `bun run index.ts` now starts the real simulator too.

## Useful Checks

Frontend typecheck and production bundle:

```bash
cd frontend
bun run build
```

Frontend lint:

```bash
cd frontend
bun run lint
```

Backend build:

```bash
cd backend
spacetime build
```

Follow local database logs:

```bash
spacetime logs dcvpp --server local -f
```
