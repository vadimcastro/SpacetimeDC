# SpacetimeDC Deployment Plan

This is the operational runbook for the hosted demo.

## Target Shape

- Backend: SpacetimeDB Maincloud
- Frontend: static Vite app on Vercel, Cloudflare Pages, Netlify, or similar
- Simulator: Bun process running locally or on a lightweight worker
- Data mode: deterministic synthetic by default

## Environment Variables

Frontend:

```text
VITE_SPACETIMEDB_URI=https://maincloud.spacetimedb.com
VITE_SPACETIMEDB_DB=dcvpp-demo
```

Simulator:

```text
SPACETIMEDB_URI=https://maincloud.spacetimedb.com
SPACETIMEDB_DB=dcvpp-demo
FLEET_SIZE=18
TICK_INTERVAL_MS=1000
DEMO_START_HOUR=13
```

Local defaults are the same values with `ws://127.0.0.1:3000` and `dcvpp`.

## Scripts

```bash
./scripts/regenerate_bindings.sh
./scripts/publish_backend.sh
./scripts/reset_backend.sh
./scripts/run_simulator.sh
```

## Backend Publish

```bash
spacetime login
cd backend
spacetime publish dcvpp-demo --server maincloud --yes
```

Clean republish:

```bash
./scripts/reset_backend.sh
```

## Frontend Deploy

- Root directory: `frontend`
- Framework preset: `Vite`
- Build command: `bun run build`
- Install command: `bun install`
- Output directory: `dist`

After deployment, confirm the page loads over HTTPS and connects to Maincloud.

## Simulator Run

```bash
./scripts/run_simulator.sh
```

For hosted runs, point the simulator at Maincloud and keep the warmup hour at `13` unless you need a different demo start.

## Synthetic Data Notes

The current profile is intentionally deterministic and already realistic enough for the demo:

- megawatt-scale campus capacities
- peak-day price movement
- RegD-style balancing signal
- backend-generated settlements

If more scenario variety becomes necessary, add named stress profiles before adding any random noise.

## Acceptance Criteria

- Backend publishes to Maincloud
- Frontend connects to the hosted backend
- Simulator populates telemetry and settlements
- Demo can be reset cleanly with one command
