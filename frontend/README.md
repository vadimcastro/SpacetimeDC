# SpacetimeDC Frontend

This is the Vite dashboard for the SpacetimeDC demo. It subscribes to the backend tables and renders live telemetry, fleet state, and settlement activity.

## Local run

```bash
bun install
bun run dev -- --host 127.0.0.1 --port 5173
```

The app reads the SpacetimeDB connection from environment variables and defaults to the local backend:

```text
VITE_SPACETIMEDB_URI=ws://127.0.0.1:3000
VITE_SPACETIMEDB_DB=dcvpp
```

## Hosted demo

Set these in your frontend host:

```text
VITE_SPACETIMEDB_URI=https://maincloud.spacetimedb.com
VITE_SPACETIMEDB_DB=dcvpp-demo
```

## Build

```bash
bun run build
```

## Purpose

The UI is intentionally plain-spoken. It is there to surface the backend value clearly:

- grid telemetry
- dispatch tracking
- settlement rows
- cumulative regulation service revenue
