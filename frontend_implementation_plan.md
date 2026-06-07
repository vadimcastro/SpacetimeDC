# Implementation Plan: spacetimeDC Frontend Dashboard

This plan outlines the architecture, design, and implementation steps for transitioning the default Vite-React template into a premium, real-time virtual power plant (VPP) dashboard for **spacetimeDC**.

---

## Goal Description
Build a beautiful, interactive, and responsive web application in React + TypeScript that connects to the local SpacetimeDB instance (`ws://127.0.0.1:3000` / `dcvpp`). The dashboard will visualize live telemetry, data center states, and financial settlements in real time as the background simulation ticks.

---

## User Review Required

> [!IMPORTANT]
> **Real-Time Data Flow:**
> The frontend will connect to SpacetimeDB, subscribe to all telemetry/data_center/settlement tables, and update its local React state using subscription callbacks. No API polling is needed.

> [!TIP]
> **Design Theme (Premium Dark Mode):**
> We propose a high-tech grid design inspired by modern industrial SCADA systems. We will use a curated HSL color palette featuring deep space blues/grays (background), neon cyan (active systems), electric green (positive revenue), amber (grid stress/curtailment), and crimson (extreme grid load).

---

## Open Questions

- Would you like any charting library (e.g., lightweight SVG-based graphs) to plot the historical PJM RegD signal trend, or should we focus on clean, high-performance visual bars and widgets first? (We recommend starting with a custom SVG sparkline chart to keep bundle size lightweight and load times near-zero).

---

## Proposed Changes

### Frontend Dashboard Component

#### [MODIFY] [App.tsx](file:///Users/vadim/Desktop/spacetimeDC/frontend/src/App.tsx)
- Reconstruct the entry point to instantiate a SpacetimeDB `DbConnection`.
- Set up state hooks for:
  - `isConnected` (boolean)
  - `telemetry` (GridTelemetry row)
  - `dataCenters` (map or array of DataCenter rows)
  - `settlements` (chronological list of SettlementLedger rows)
- Subscribe to `grid_telemetry`, `data_center`, and `settlement_ledger` tables using `DbConnection.builder().onConnect(...)`.
- Update state when inserts, updates, or deletes occur.
- Render:
  - **Header Status Bar:** Live connection state, database identity, and current simulated hour.
  - **Live Grid Hero Section:** PJM RegD signal meter (negative signal = blue/excess, positive signal = red/deficit), live frequency meter (nominally 60Hz), and LMP energy price indicator.
  - **Virtual Power Plant Fleet Grid:** Cards for all 25 active data center agents showing battery State of Charge (SoC) gauges, charging/discharging rates, baseline IT loads, and curtailed batch-training load.
  - **Financial Ledger & Activity Feed:** A live log displaying real-time payouts, response sizes, and transaction logs.
  - **Simulator Controls Panel:** A button to trigger manual `tick()` calls to test the grid on demand.

#### [MODIFY] [App.css](file:///Users/vadim/Desktop/spacetimeDC/frontend/src/App.css)
- Implement a premium styling theme utilizing deep space variables.
- Add card glassmorphism (semi-transparent borders, background blurs).
- Add micro-animations for grid signal pulses and pricing flashes.
- Create progress bar styles for SoC levels (color transitions: green -> yellow -> red for low charge).

#### [MODIFY] [index.html](file:///Users/vadim/Desktop/spacetimeDC/frontend/index.html)
- Load clean typography (e.g., Google Font "Outfit" or "Space Grotesk") for a modern, futuristic aesthetic.
- Update page title to `spacetimeDC | VPP Fleet Dashboard`.

---

## Verification Plan

### Manual Verification
1. Run `bun run dev` inside `frontend/` to spin up the local Vite dev server.
2. Confirm the page displays the dashboard layout and connects to the local SpacetimeDB instance.
3. Observe live updates:
   - Verify that data center agent battery metrics match the simulator console logs.
   - Verify that settlements populate immediately when a telemetry dispatch request is filled.
   - Click the "Manual Tick" button to verify manual reducer execution works.
