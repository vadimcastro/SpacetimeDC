# SpacetimeDC

SpacetimeDC is a data-center virtual power plant demo built on SpacetimeDB. It models megawatt-scale AI campuses that can respond to grid stress with battery discharge and flexible compute curtailment, then records the resulting market payments in an immutable settlement ledger.

SpacetimeDB is the shared system of record here: the backend module owns dispatch and settlement writes, the simulator updates the fleet, and the frontend subscribes to the same live state. That keeps telemetry, revenue, and settlement history consistent without a separate API layer or polling loop.

## What This Demonstrates

- Grid balancing with a fleet of synthetic data centers in Northern Virginia PJM zones.
- Regulation response from two sources: batteries and curtailable IT load.
- Market value from verified response, shown as cumulative regulation service revenue.
- Auditable settlement history, where each cleared response becomes a ledger row.
- A realistic control-plane story for how AI infrastructure can become a dispatchable grid asset.

## How It Works

The service turns operational flexibility into measurable value in three steps:

1. The fleet registers real-looking campuses with total IT load, flexible load, and battery capacity.
2. The backend converts the simulated grid signal into a dispatch target, then allocates response across batteries first and flexible IT load second.
3. Every cleared response is written into the settlement ledger, and the frontend sums those rows into cumulative revenue.

That makes the demo useful in two ways. It shows a grid operator story, where the fleet stabilizes balance, and it shows a business story, where the same response creates a monetizable service instead of just reduced power use.

## Why It Matters

The demo shows how large data centers can move from passive load to active grid participant:

- the grid gets faster balancing support
- operators get a new revenue stream from regulation services
- batteries and flexible compute are used more efficiently
- the ledger makes the benefit measurable instead of speculative
- the system can scale by adding more simulated campuses, not by rewriting the product flow

In plain terms, the system converts operational flexibility into balance and revenue.

## Data Story

This project does not depend on live PJM Data Miner access.

The current demo uses a deterministic synthetic profile that is realistic in shape and scale:

- a summer-peak price curve that rises into afternoon stress
- a RegD-style balancing signal with deterministic variation
- megawatt-scale campus templates for Ashburn, Manassas, Reston, Sterling, and Chantilly
- backend-generated telemetry and settlements rather than mocked UI data

That is sufficient for a credible demo and keeps the run deterministic. If we want more scenario coverage later, the next logical step is a small set of named stress profiles rather than more randomness.

## Revenue And Rewards

The revenue counter is not a guessed number. It is the sum of the immutable settlement rows written by the backend.

In the current demo, each settlement payout is computed from the response that was actually delivered during a 2-second tick:

```text
reward_usd = response_mw * lmp_at_tx * (1 / 1800)
```

That formula is intentionally simple, but the unit logic is correct:

- `response_mw` is the MW of grid service delivered in that tick
- `lmp_at_tx` is the wholesale price in dollars per MWh at the time of the response
- `1 / 1800` converts a 2-second interval into a fraction of an hour

So if a campus clears `100 MW` of response at `150 $/MWh`, the tick-level payout is about `$8.33`. Over many ticks, those cleared rows accumulate into the revenue counter you see in the dashboard.

Negative or excess-power intervals are handled differently. In those moments the fleet charges batteries and resets flexible load back toward baseline. Those intervals are valuable operationally because they prepare the fleet for the next stress event, but they do not create a settlement row in this demo.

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

## FAQ

### Is this connected to live PJM data?

No. The demo is deterministic and synthetic by design. That keeps it reliable for a live presentation and makes the behavior easy to explain. The signal shape is realistic, but it is not a live PJM feed.

### What exactly is a settlement row?

A settlement row is one immutable record for one cleared response event. It includes the responding data center, MW delivered, the LMP at the time, the payout amount, and a timestamp.

### How do regulation rewards work?

When the simulated grid asks for response, the backend allocates the request across battery discharge and flexible IT curtailment. If the fleet delivers response in that tick, the backend writes a settlement row and adds the payout to the data center's earnings. The dashboard revenue total is the sum of all those payouts.

### Why is this useful to a data center operator?

It shows a credible path to monetizing assets that already exist on site. Batteries can earn from fast response, and flexible compute can be throttled without stopping the entire campus. That turns energy flexibility into a recurring service instead of just an operational cost reduction.

### Why is this useful to a grid operator?

It creates a dispatchable resource that can help balance short-term supply and demand. In practice, that can reduce stress during peak periods and improve frequency support.

### Why does SpacetimeDB matter here?

SpacetimeDB lets the backend, simulator, and frontend share the same live data model. The backend writes the truth once, and the UI reacts immediately through subscriptions. That removes a lot of glue code, keeps state consistent, and makes it easier to scale the demo by adding more simulated campuses or more tables without changing the core flow.

### Is the settlement math intended to mirror the real PJM market exactly?

No. It is a simplified demo model that preserves the important ideas: response is measured, cleared response earns money, and revenue accumulates from repeated settlements. The goal is to communicate the mechanism clearly, not to claim an exact market settlement engine.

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
