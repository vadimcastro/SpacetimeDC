# SpacetimeDC

SpacetimeDC is a data-center virtual power plant demo built on SpacetimeDB. It models megawatt-scale AI campuses that can respond to grid stress with battery discharge and flexible compute curtailment, then records the resulting market payments in an immutable settlement ledger.

SpacetimeDB is the shared system of record here: the backend module owns the dispatch logic and ledger writes, the simulator updates the fleet, and the frontend subscribes to the same live state. That keeps telemetry, revenue, and settlement history consistent without a separate API layer.

## What This Demonstrates

- Grid balancing with a fleet of synthetic data centers in Northern Virginia PJM zones.
- Regulation response from two sources: batteries and curtailable IT load.
- Market value from verified response, shown as cumulative regulation service revenue.
- Auditable settlement history, where each cleared response becomes a ledger row.
- A realistic control-plane story for how AI infrastructure can become a dispatchable grid asset.

## Why It Matters

The demo shows how large data centers can move from passive load to active grid participant:

- the grid gets faster balancing support
- operators get a new revenue stream from regulation services
- batteries and flexible compute are used more efficiently
- the ledger makes the benefit measurable instead of speculative

In plain terms, the system converts operational flexibility into balance and revenue.

## Data Story

This project does not depend on live PJM Data Miner access.

The current demo uses a deterministic synthetic profile that is realistic in shape and scale:

- a summer-peak price curve that rises into afternoon stress
- a RegD-style balancing signal with deterministic variation
- megawatt-scale campus templates for Ashburn, Manassas, Reston, Sterling, and Chantilly
- backend-generated telemetry and settlements rather than mocked UI data

That is sufficient for a credible demo and keeps the run deterministic. If we want more scenario coverage later, the next logical step is a small set of named stress profiles rather than more randomness.

## Quick Start

### Prerequisites

- Bun
- SpacetimeDB CLI
- Rust toolchain for the backend module

### Install dependencies

```bash
cd frontend
bun install

cd ../simulation
bun install
```

### Start local backend

```bash
spacetime start
cd backend
spacetime publish dcvpp --server local --yes
```

If you need a clean local database:

```bash
cd backend
spacetime publish dcvpp --server local --delete-data always --yes
```

When backend tables or reducers change, regenerate the TypeScript bindings:

```bash
./scripts/regenerate_bindings.sh
```

### Run frontend

```bash
cd frontend
bun run dev -- --host 127.0.0.1 --port 5173
```

Local frontend environment variables:

```text
VITE_SPACETIMEDB_URI=ws://127.0.0.1:3000
VITE_SPACETIMEDB_DB=dcvpp
```

### Run simulator

```bash
./scripts/run_simulator.sh
```

Local simulator environment variables:

```text
SPACETIMEDB_URI=ws://127.0.0.1:3000
SPACETIMEDB_DB=dcvpp
FLEET_SIZE=18
TICK_INTERVAL_MS=1000
DEMO_START_HOUR=13
```

`DEMO_START_HOUR=13` warms a clean database to early afternoon so the demo reaches higher prices and settlement activity sooner.

## Deployment

For the hosted demo:

- publish the backend to Maincloud
- deploy the frontend as a static Vite site
- run the simulator from a laptop or lightweight worker against Maincloud

The exact steps and scripts are documented in [DEPLOYMENT_PLAN.md](./DEPLOYMENT_PLAN.md).

Vercel settings for the frontend:

- Framework preset: `Vite`
- Root directory: `frontend`
- Build command: `bun run build`
- Install command: `bun install`
- Output directory: `dist`
- Environment variables:
  - `VITE_SPACETIMEDB_URI=https://maincloud.spacetimedb.com`
  - `VITE_SPACETIMEDB_DB=dcvpp-demo`

## Scripts

```bash
./scripts/regenerate_bindings.sh
./scripts/publish_backend.sh
./scripts/reset_backend.sh
./scripts/run_simulator.sh
```

## Repo Layout

- `backend/` - SpacetimeDB module, schema, reducers, and settlement logic
- `frontend/` - Vite dashboard for live telemetry and ledger activity
- `simulation/` - Bun-based fleet simulator
- `scripts/` - deployment and workflow helpers

## Useful Checks

```bash
cd frontend
bun run build
bun run lint

cd ../backend
spacetime build
```
