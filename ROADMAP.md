# spacetimeDC: Project Roadmap & Status

spacetimeDC is a megawatt-scale Data Center Virtual Power Plant (VPP) simulation running on **SpacetimeDB**. It simulates autonomous data center fleet agents that coordinate BESS (Battery Energy Storage Systems) and IT load curtailment to track real-time grid regulation signals (PJM RegD).

---

## ➔ Project Status Summary

- **Backend (SpacetimeDB Rust Module):** `COMPLETED` & `VERIFIED`
- **Fleet Simulator (Bun / TypeScript):** `COMPLETED` & `VERIFIED`
- **Frontend Dashboard (Bun + Vite + React + TS):** `PENDING` (Next Phase)

---

## 1. Completed Work

### Backend (SpacetimeDB Rust Module)
- [x] **Relational Schema Design:** Defined tables for `GridTelemetry` (singleton), `PjmFrame` (hourly baselines), `DataCenter` (registry), and `SettlementLedger` (immutable rewards).
- [x] **Dynamic Allocator:** Implemented `allocate_dispatch` to prioritize battery dispatch (ordered by State of Charge) and IT load curtailment (flex load reduction).
- [x] **Financial Settlement Engine:** Added transaction rewards calculated on a 2-second interval ($MW \times LMP \times \frac{1}{1800}$) with unique transaction IDs.
- [x] **Robustness Fix (Float Comparison):** Replaced unsafe float comparisons (`partial_cmp().unwrap()`) with `total_cmp()` in the sorting algorithms to prevent server panics on NaN values.

### Fleet Simulator
- [x] **Hyperscaler Multi-Agent Simulation:** Configured the simulator to launch 25 mock hyperscaler campuses across Northern Virginia PJM zones (Ashburn, Manassas, Reston, Sterling, Chantilly).
- [x] **SDK Serialization Fix:** Corrected the `registerDataCenter` invocation to pass a single structured object instead of positional arguments, fixing a bug that populated database values with `null`.
- [x] **Leader-Driven Ticking:** Set the leader connection to drive the global 2-second `tick()` reducer loop deterministic variation.
- [x] **Real-time Console Logs:** Added live console reporting displaying the simulated hour, PJM RegD signal track bar, LMP price, frequency, and cumulative fleet revenue.

---

## 2. Tech Stack Verdict for Frontend

**Verdict: Use Bun to package, build, and run a Vite + React + TypeScript App.**
- **Why React + TS?** Building a live telemetry dashboard requires a robust component model, client-side routing, and real-time state synchronization via the SpacetimeDB WebSockets client. Vanilla CSS and React are perfect for styling premium dashboard components (e.g., charts, progress widgets, and ledgers) with type safety.
- **Why Bun?** Instead of adding the overhead of Node.js/npm, we can run the Vite dev server and package manager natively via Bun (`bun run dev`). This keeps our toolchain fast and lightweight, sharing the same Bun execution environment used by our simulator.

---

## 3. Next Steps & Upcoming Features

### Phase 2: Frontend Dashboard (Bun + Vite + React + TS)
We need to transition the frontend from a default template to a high-fidelity, real-time spacetimeDC cockpit.

#### Proposed Frontend Features:
1. **Real-time Live Telemetry Hero Section:**
   - Visual gauge/signal bar for the PJM RegD signal.
   - Live grid frequency chart (with color-coded warnings if frequency drifts away from 60.00 Hz).
   - Dynamic ticker for Locational Marginal Price (LMP) in $/MWh.
2. **Fleet Registry & Status Map:**
   - Grid or map card view of all 25 active data center agents.
   - Visual State of Charge (SoC) progress bars for each campus's battery.
   - Indication of current IT load vs. baseline total load (showing real-time curtailment).
3. **Ledger & Settlement Feed:**
   - Dynamic scrolling ledger showing recent transactions (timestamp, MW delivered, payout).
   - Cumulative fleet revenue counter matching the simulator's output.
4. **Interactive Dashboard Controls:**
   - Manual grid override controls to manually trigger load curtailment or battery test dumps.
