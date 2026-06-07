import { DbConnection } from "./generated";

// Show ALL rejections including SpacetimeDB ones
process.on("unhandledRejection", (reason) => {
  console.error("REJECTION:", reason);
});

const conn = DbConnection.builder()
  .withUri("ws://127.0.0.1:3000")
  .withDatabaseName("dcvpp")
  .onConnect((ctx, identity, _tok) => {
    console.log("Connected:", identity.toHexString().slice(0, 20));
    ctx.reducers.registerDataCenter({
      name: "TickTest-A",
      location: "Ashburn-Test",
      totalItLoadMw: 50,
      flexibleItLoadMw: 20,
      batteryCapacityMwh: 25,
      maxBatteryChargeMw: 7,
      maxBatteryDischgMw: 7,
    });

    setTimeout(() => {
      console.log("Calling tick()...");
      try {
        conn.reducers.tick({});
        console.log("tick() dispatched (no sync error)");
      } catch (e) {
        console.error("tick() SYNC error:", e);
      }
    }, 1500);
  })
  .onConnectError((_ctx, err) => {
    console.error("Connect error:", err);
    process.exit(1);
  })
  .build();

conn.db.grid_telemetry.onUpdate((_ctx, _old, row) => {
  console.log(`✓ Telemetry updated! simulated_time=${row.simulatedTime}, signal=${row.pjmRegDSignal?.toFixed(3)}, freq=${row.gridFrequencyHz?.toFixed(4)} Hz, target=${row.targetDispatchMw?.toFixed(1)} MW`);
  conn.disconnect();
  process.exit(0);
});

conn.subscriptionBuilder().subscribe(["SELECT * FROM grid_telemetry"]);

setTimeout(() => {
  console.error("TIMEOUT - no telemetry update received after 8s");
  process.exit(1);
}, 8000);
