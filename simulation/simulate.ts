/**
 * spacetimeDC: Data Center VPP Fleet Simulator
 *
 * Spawns N autonomous AI Data Center agents that:
 *  1. Connect to SpacetimeDB and register with real megawatt-scale specs
 *  2. Drive the PJM RegD tick loop (leader calls tick() each cycle)
 *  3. Subscribe to GridTelemetry and settlement events for live terminal reporting
 *
 * Real-world scale modeled on Northern Virginia data center corridor (Ashburn, Manassas, Reston):
 *   - IT loads: 50–120 MW per campus
 *   - Flexible (batch training) load: 20–40% of total IT load
 *   - BESS: 25–60 MWh per campus
 *   - Fleet total dispatchable capacity depends on configured fleet size
 *
 * Run: bun simulate.ts
 */

import { DbConnection } from "./generated";

// ─── Configuration ─────────────────────────────────────────────────────────

const SPACETIMEDB_URI = process.env.SPACETIMEDB_URI ?? "ws://127.0.0.1:3000";
const DB_NAME = process.env.SPACETIMEDB_DB ?? "dcvpp";
const TICKS_PER_SIM_HOUR = 30;

function readNumberEnv(name: string, fallback: number, min = 0): number {
  const value = process.env[name];
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= min ? parsed : fallback;
}

const TICK_INTERVAL_MS = readNumberEnv("TICK_INTERVAL_MS", 1000, 100);
const FLEET_SIZE = Math.floor(readNumberEnv("FLEET_SIZE", 18, 1));
const DEMO_START_HOUR = Math.min(23, Math.floor(readNumberEnv("DEMO_START_HOUR", 13)));

// Represents real Northern Virginia hyperscaler campus specs
const TEMPLATES = [
  { location: "Ashburn-A",    total: 80,  flex: 32, batt: 40,  chg: 10, dis: 10 },
  { location: "Ashburn-B",    total: 100, flex: 40, batt: 50,  chg: 15, dis: 15 },
  { location: "Ashburn-C",    total: 60,  flex: 24, batt: 30,  chg:  8, dis:  8 },
  { location: "Manassas-A",   total: 120, flex: 48, batt: 60,  chg: 20, dis: 20 },
  { location: "Manassas-B",   total: 90,  flex: 36, batt: 45,  chg: 12, dis: 12 },
  { location: "Reston-A",     total: 50,  flex: 20, batt: 25,  chg:  7, dis:  7 },
  { location: "Reston-B",     total: 70,  flex: 28, batt: 35,  chg:  9, dis:  9 },
  { location: "Sterling-A",   total: 110, flex: 44, batt: 55,  chg: 18, dis: 18 },
  { location: "Sterling-B",   total: 85,  flex: 34, batt: 42,  chg: 11, dis: 11 },
  { location: "Chantilly-A",  total: 65,  flex: 26, batt: 32,  chg:  8, dis:  8 },
];

function templateFor(index: number) {
  return TEMPLATES[index % TEMPLATES.length]!;
}

const FLEET_TOTAL_IT_LOAD_MW = Array.from({ length: FLEET_SIZE }, (_, index) => templateFor(index))
  .reduce((sum, template) => sum + template.total, 0);
const FLEET_TOTAL_FLEX_MW = Array.from({ length: FLEET_SIZE }, (_, index) => templateFor(index))
  .reduce((sum, template) => sum + template.flex + template.dis, 0);

// ─── Display State ─────────────────────────────────────────────────────────

let tickCount = 0;
let totalEarningsUsd = 0;
let latestSignal = 0;
let latestPrice = 0;
let latestFrequency = 60.0;
let latestTargetMw = 0;
let latestActualMw = 0;
let activeDcCount = 0;
let settlementCount = 0;

function clearLine() {
  process.stdout.write("\r\x1b[K");
}

function sigBar(sig: number): string {
  const pct = Math.round(Math.abs(sig) * 20);
  const bars = "█".repeat(pct) + "░".repeat(20 - pct);
  return sig > 0 ? `\x1b[91m▲ +${sig.toFixed(3)} |${bars}|\x1b[0m` : `\x1b[94m▼ ${sig.toFixed(3)} |${bars}|\x1b[0m`;
}

function freqColor(hz: number): string {
  if (hz < 59.5 || hz > 60.5) return `\x1b[31m${hz.toFixed(4)} Hz\x1b[0m`;
  if (hz < 59.8 || hz > 60.2) return `\x1b[33m${hz.toFixed(4)} Hz\x1b[0m`;
  return `\x1b[32m${hz.toFixed(4)} Hz\x1b[0m`;
}

function priceColor(p: number): string {
  if (p > 300) return `\x1b[31m$${p.toFixed(0)}/MWh\x1b[0m`;
  if (p > 100) return `\x1b[33m$${p.toFixed(0)}/MWh\x1b[0m`;
  return `\x1b[32m$${p.toFixed(0)}/MWh\x1b[0m`;
}

function printStatus() {
  const hour = Math.floor((tickCount / TICKS_PER_SIM_HOUR) % 24);
  const trackPct = latestTargetMw !== 0
    ? Math.min(100, (Math.abs(latestActualMw) / Math.abs(latestTargetMw)) * 100).toFixed(1)
    : "100.0";

  clearLine();
  process.stdout.write(
    `\x1b[1m[Tick ${String(tickCount).padStart(4)} | ${String(hour).padStart(2)}:00]\x1b[0m ` +
    `${sigBar(latestSignal)}  ` +
    `${priceColor(latestPrice)}  ` +
    `${freqColor(latestFrequency)}  ` +
    `Dispatch: ${latestActualMw.toFixed(1)}/${latestTargetMw.toFixed(1)} MW (\x1b[36m${trackPct}%\x1b[0m)  ` +
    `Rev: \x1b[32m$${totalEarningsUsd.toFixed(0)}\x1b[0m  ` +
    `Txs: ${settlementCount}  DCs: ${activeDcCount}`
  );
}

function printHeader() {
  console.log("\x1b[1m\x1b[36m");
  console.log("╔═══════════════════════════════════════════════════════════════════════╗");
  console.log("║        spacetimeDC  |  PJM RegD Fleet Simulator                      ║");
  console.log("╚═══════════════════════════════════════════════════════════════════════╝\x1b[0m");
  console.log("");
  console.log(`\x1b[1mFleet:\x1b[0m         ${FLEET_SIZE} AI Data Centers (Northern Virginia PJM Zone)`);
  console.log(`\x1b[1mTotal IT Load:\x1b[0m  ~${FLEET_TOTAL_IT_LOAD_MW.toLocaleString()} MW baseline across fleet`);
  console.log(`\x1b[1mDispatchable:\x1b[0m   ~${FLEET_TOTAL_FLEX_MW.toLocaleString()} MW (BESS discharge + curtailable batch IT)`);
  console.log(`\x1b[1mGrid Signal:\x1b[0m    PJM RegD (${(TICK_INTERVAL_MS / 1000).toFixed(1)}s cadence, synthetic peak-day profile)`);
  console.log(`\x1b[1mDemo Start:\x1b[0m     Simulated ${String(DEMO_START_HOUR).padStart(2, "0")}:00 on a summer peak day`);
  console.log(`\x1b[1mDatabase:\x1b[0m       SpacetimeDB @ ${SPACETIMEDB_URI} → ${DB_NAME}`);
  console.log("");
  console.log("Connecting fleet to SpacetimeDB...");
}

// ─── Connect a Single Data Center Agent ───────────────────────────────────

function connectAgent(index: number, isLeader: boolean): Promise<DbConnection> {
  return new Promise((resolve, reject) => {
    const t = templateFor(index);
    const wrap = Math.floor(index / TEMPLATES.length);
    const name = wrap === 0 ? t.location : `${t.location}-${wrap + 1}`;

    const conn = DbConnection.builder()
      .withUri(SPACETIMEDB_URI)
      .withDatabaseName(DB_NAME)
      .onConnect((ctx, _identity, _token) => {
        // Register this data center node with its real-scale specs
        ctx.reducers.registerDataCenter({
          name,
          location: t.location,
          totalItLoadMw: t.total,
          flexibleItLoadMw: t.flex,
          batteryCapacityMwh: t.batt,
          maxBatteryChargeMw: t.chg,
          maxBatteryDischgMw: t.dis,
        });
        resolve(conn);
      })
      .onConnectError((_ctx, err) => {
        reject(err);
      })
      .onDisconnect((_ctx, err) => {
        if (err) {
          // Non-fatal disconnect; note it but don't crash the simulation
        }
      })
      .build();

    // Register event callbacks on the leader connection object *before* resolving
    if (isLeader) {
      const handleTelemetry = (row: {
        simulatedTime: bigint;
        pjmRegDSignal: number;
        pjmLmpPriceMwh: number;
        gridFrequencyHz: number;
        targetDispatchMw: number;
        actualDispatchMw: number;
      }) => {
        tickCount = Number(row.simulatedTime);
        latestSignal = row.pjmRegDSignal;
        latestPrice = row.pjmLmpPriceMwh;
        latestFrequency = row.gridFrequencyHz;
        latestTargetMw = row.targetDispatchMw;
        latestActualMw = row.actualDispatchMw;
        printStatus();
      };

      // Grid telemetry updates drive the live status line
      conn.db.grid_telemetry.onInsert((_ctx, row) => handleTelemetry(row));
      conn.db.grid_telemetry.onUpdate((_ctx, _old, row) => handleTelemetry(row));

      // Track active data centers
      conn.db.data_center.onInsert((_ctx, _row) => { activeDcCount++; });
      conn.db.data_center.onDelete((_ctx, _row) => { activeDcCount = Math.max(0, activeDcCount - 1); });

      // Accumulate financial settlements
      conn.db.settlement_ledger.onInsert((_ctx, row) => {
        totalEarningsUsd += row.rewardUsd;
        settlementCount++;
      });

      // Subscribe leader to all relevant tables
      conn.subscriptionBuilder().subscribe([
        "SELECT * FROM grid_telemetry",
        "SELECT * FROM data_center",
        "SELECT * FROM settlement_ledger",
      ]);
    }
  });
}

// ─── Main ──────────────────────────────────────────────────────────────────

async function main() {
  // Handle SpacetimeDB SDK internal promise rejections gracefully
  // (the SDK rejects on InternalError/SenderError internally; we don't want Bun to fatal)
  process.on("unhandledRejection", (reason) => {
    // Only log unexpected errors, not the routine SpacetimeDB reducer call rejections
    const msg = String(reason);
    if (!msg.includes("SenderError") && !msg.includes("InternalError")) {
      console.error("\nUnhandled rejection:", reason);
    }
  });

  printHeader();

  const connections: DbConnection[] = [];

  for (let i = 0; i < FLEET_SIZE; i++) {
    try {
      const conn = await connectAgent(i, i === 0);
      connections.push(conn);

      if (i === 0) {
        process.stdout.write(`  \x1b[32m✓\x1b[0m Leader connected (${DB_NAME})\n`);
      } else if ((i + 1) % 5 === 0 || i === FLEET_SIZE - 1) {
        process.stdout.write(`  \x1b[32m✓\x1b[0m ${i + 1}/${FLEET_SIZE} agents online\n`);
      }
      // Stagger connections 80ms apart to avoid thundering herd
      await new Promise(r => setTimeout(r, 80));
    } catch (err) {
      console.error(`  \x1b[31m✗\x1b[0m Agent ${i} failed:`, err);
    }
  }

  const online = connections.length;
  console.log(`\n\x1b[1m\x1b[32m✓ Fleet online: ${online}/${FLEET_SIZE} data centers connected\x1b[0m`);
  console.log(`\n\x1b[90mLive telemetry (updates every ${(TICK_INTERVAL_MS / 1000).toFixed(1)}s | Ctrl+C to stop):\x1b[0m\n`);

  const leader = connections[0];
  if (!leader) { console.error("No leader. Exiting."); process.exit(1); }

  // Brief startup grace period so all agents are registered before ticking
  await new Promise(r => setTimeout(r, 1000));

  const demoStartTick = DEMO_START_HOUR * TICKS_PER_SIM_HOUR;
  if (tickCount < demoStartTick) {
    const ticksToWarm = demoStartTick - tickCount;
    console.log(`\n\x1b[90mAdvancing ${ticksToWarm} setup ticks to simulated ${String(DEMO_START_HOUR).padStart(2, "0")}:00 for demo pacing...\x1b[0m`);
    for (let i = 0; i < ticksToWarm; i += 1) {
      try {
        leader.reducers.tick({});
      } catch {}

      if ((i + 1) % 10 === 0) {
        await new Promise(r => setTimeout(r, 25));
      }
    }
    await new Promise(r => setTimeout(r, 500));
    console.log("\n\x1b[90mDemo pacing ready. Continuing live tick loop.\x1b[0m\n");
  }

  // Leader drives the tick loop
  const tickInterval = setInterval(() => {
    try {
      leader.reducers.tick({});
    } catch (e) {
      // Transient reducer errors are non-fatal; SpacetimeDB will process the next tick
    }
  }, TICK_INTERVAL_MS);

  // Periodic detailed summary every two simulated hours
  const summaryInterval = setInterval(() => {
    const hour = Math.floor((tickCount / TICKS_PER_SIM_HOUR) % 24);
    const trackPct = latestTargetMw !== 0
      ? Math.min(100, (Math.abs(latestActualMw) / Math.abs(latestTargetMw)) * 100)
      : 100;
    const pjmStatus = latestPrice > 300 ? "\x1b[31mHIGH STRESS - Peakers firing\x1b[0m" :
                      latestPrice > 100 ? "\x1b[33mELEVATED - Prices rising\x1b[0m" :
                      "\x1b[32mNORMAL - Clean energy mix\x1b[0m";

    console.log("\n\n" + "═".repeat(72));
    console.log(`\x1b[1m📊  Hourly Summary  —  Simulated ${String(hour).padStart(2)}:00  |  Tick ${tickCount}\x1b[0m`);
    console.log("═".repeat(72));
    console.log(`  Grid Status:       ${pjmStatus}`);
    console.log(`  LMP Price:         ${priceColor(latestPrice)}`);
    console.log(`  RegD Signal:       ${latestSignal.toFixed(4)} (${latestSignal > 0 ? "▲ Grid needs power" : "▼ Grid has excess"})`);
    console.log(`  Frequency:         ${freqColor(latestFrequency)}`);
    console.log(`  Target Dispatch:   ${latestTargetMw.toFixed(2)} MW`);
    console.log(`  Actual Dispatch:   ${latestActualMw.toFixed(2)} MW`);
    console.log(`  Tracking Accuracy: \x1b[36m${trackPct.toFixed(1)}%\x1b[0m`);
    console.log(`  Fleet IT Load:     ${FLEET_TOTAL_IT_LOAD_MW.toLocaleString()} MW (baseline)`);
    console.log(`  Dispatchable Cap:  ${FLEET_TOTAL_FLEX_MW.toLocaleString()} MW (BESS + curtailable batch)`);
    console.log(`  Settlements Filed: ${settlementCount.toLocaleString()} transactions`);
    console.log(`  Cumulative Rev:    \x1b[32m$${totalEarningsUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })}\x1b[0m`);
    console.log(`  Active DCs:        ${activeDcCount}/${FLEET_SIZE}`);
    console.log("═".repeat(72) + "\n");
  }, 2 * TICKS_PER_SIM_HOUR * TICK_INTERVAL_MS);

  // Graceful shutdown
  process.on("SIGINT", () => {
    clearLine();
    clearInterval(tickInterval);
    clearInterval(summaryInterval);
    console.log("\n\x1b[33mShutting down fleet...\x1b[0m");
    for (const conn of connections) {
      try { conn.disconnect(); } catch {}
    }
    console.log(`\n\x1b[1mFinal regulation service revenue: \x1b[32m$${totalEarningsUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })}\x1b[0m`);
    console.log(`Settlement transactions: ${settlementCount.toLocaleString()}`);
    console.log("Fleet disconnected. Goodbye.\n");
    process.exit(0);
  });
}

main().catch(err => {
  console.error("Fatal error:", err);
  process.exit(1);
});
