import { useState, useEffect, useRef } from 'react';
import { DbConnection } from './generated';
import type { Identity } from 'spacetimedb';
import './App.css';

// Type definitions matching generated tables
interface GridTelemetry {
  id: number;
  simulatedTime: bigint;
  pjmRegDSignal: number;
  pjmLmpPriceMwh: number;
  gridFrequencyHz: number;
  targetDispatchMw: number;
  actualDispatchMw: number;
  lastUpdated: bigint;
}

interface DataCenter {
  identity: Identity;
  name: string;
  location: string;
  totalItLoadMw: number;
  flexibleItLoadMw: number;
  currentItLoadMw: number;
  batteryCapacityMwh: number;
  batterySocMwh: number;
  maxBatteryChargeMw: number;
  maxBatteryDischgMw: number;
  batteryOutputMw: number;
  earningsUsd: number;
  lastSeen: bigint;
}

interface SettlementLedger {
  txId: string;
  dataCenterIdentity: Identity;
  responseMw: number;
  lmpAtTx: number;
  rewardUsd: number;
  timestamp: bigint;
}

function App() {
  const [isConnected, setIsConnected] = useState(false);
  const dbConnRef = useRef<DbConnection | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<GridTelemetry | null>(null);
  const [dataCenters, setDataCenters] = useState<Map<string, DataCenter>>(new Map());
  const [settlements, setSettlements] = useState<SettlementLedger[]>([]);
  const [isAdvancing, setIsAdvancing] = useState(false);
  const [isFleetExpanded, setIsFleetExpanded] = useState(true);
  const [targetHour, setTargetHour] = useState(0);
  const hasSyncedTargetHour = useRef(false);

  useEffect(() => {
    console.log("Connecting to SpacetimeDB...");
    const conn = DbConnection.builder()
      .withUri("ws://127.0.0.1:3000")
      .withDatabaseName("dcvpp")
      .onConnect((_ctx, identity) => {
        setIsConnected(true);
        setConnectionError(null);
        console.log("Connected to SpacetimeDB as identity:", identity.toHexString());
      })
      .onDisconnect(() => {
        setIsConnected(false);
        dbConnRef.current = null;
      })
      .onConnectError((_ctx, err) => {
        console.error("Connection error:", err);
        setIsConnected(false);
        setConnectionError(err instanceof Error ? err.message : String(err));
      })
      .build();

    // Set up table callbacks
    conn.db.grid_telemetry.onInsert((_ctx, row) => {
      setTelemetry(row as unknown as GridTelemetry);
    });
    conn.db.grid_telemetry.onUpdate((_ctx, _old, row) => {
      setTelemetry(row as unknown as GridTelemetry);
    });

    conn.db.data_center.onInsert((_ctx, row) => {
      setDataCenters(prev => {
        const next = new Map(prev);
        next.set(row.identity.toHexString(), row as unknown as DataCenter);
        return next;
      });
    });
    conn.db.data_center.onUpdate((_ctx, _old, row) => {
      setDataCenters(prev => {
        const next = new Map(prev);
        next.set(row.identity.toHexString(), row as unknown as DataCenter);
        return next;
      });
    });
    conn.db.data_center.onDelete((_ctx, row) => {
      setDataCenters(prev => {
        const next = new Map(prev);
        next.delete(row.identity.toHexString());
        return next;
      });
    });

    conn.db.settlement_ledger.onInsert((_ctx, row) => {
      setSettlements(prev => {
        // Prevent duplicate txIds
        if (prev.some(p => p.txId === row.txId)) return prev;
        return [row as unknown as SettlementLedger, ...prev].slice(0, 100);
      });
    });

    // Subscribe to all tables
    conn.subscriptionBuilder().subscribe([
      "SELECT * FROM grid_telemetry",
      "SELECT * FROM data_center",
      "SELECT * FROM settlement_ledger",
    ]);

    dbConnRef.current = conn;

    return () => {
      dbConnRef.current = null;
      conn.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!telemetry || hasSyncedTargetHour.current) return;
    setTargetHour(Math.floor((Number(telemetry.simulatedTime) / 30) % 24));
    hasSyncedTargetHour.current = true;
  }, [telemetry]);

  const handleAdvanceToHour = async () => {
    const dbConn = dbConnRef.current;
    if (!dbConn || !telemetry) return;

    const currentHour = Math.floor((Number(telemetry.simulatedTime) / 30) % 24);
    const hoursForward = (targetHour - currentHour + 24) % 24;
    const ticksToRun = hoursForward * 30;
    if (ticksToRun === 0) return;

    try {
      setIsAdvancing(true);
      for (let i = 0; i < ticksToRun; i += 1) {
        dbConn.reducers.tick({});
      }
      setTimeout(() => setIsAdvancing(false), 500);
    } catch (err) {
      console.error("Failed to advance simulation:", err);
      setIsAdvancing(false);
    }
  };

  // Helper values
  const activeDcs = Array.from(dataCenters.values()).sort((a, b) => {
    const locationOrder = a.location.localeCompare(b.location);
    return locationOrder || a.name.localeCompare(b.name);
  });
  const totalFleetITLoad = activeDcs.reduce((sum, dc) => sum + dc.currentItLoadMw, 0);
  const totalFleetBaselineLoad = activeDcs.reduce((sum, dc) => sum + dc.totalItLoadMw, 0);
  const totalFleetCurtailment = Math.max(0, totalFleetBaselineLoad - totalFleetITLoad);
  const totalFleetCapacity = activeDcs.reduce((sum, dc) => sum + dc.maxBatteryDischgMw + dc.flexibleItLoadMw, 0);
  const totalBatteryOutput = activeDcs.reduce((sum, dc) => sum + dc.batteryOutputMw, 0);
  const cumulativeEarnings = activeDcs.reduce((sum, dc) => sum + dc.earningsUsd, 0);
  const recentSettlementValue = settlements.slice(0, 20).reduce((sum, tx) => sum + tx.rewardUsd, 0);
  const recentSettlementMw = settlements.slice(0, 20).reduce((sum, tx) => sum + Math.abs(tx.responseMw), 0);
  const averageSoc = activeDcs.length > 0
    ? activeDcs.reduce((sum, dc) => sum + (dc.batterySocMwh / dc.batteryCapacityMwh) * 100, 0) / activeDcs.length
    : 0;
  const previewDcs = activeDcs.slice(0, 6);

  const hour = telemetry ? Math.floor((Number(telemetry.simulatedTime) / 30) % 24) : 0;
  const signal = telemetry ? telemetry.pjmRegDSignal : 0;
  const dispatchPct = telemetry && telemetry.targetDispatchMw !== 0
    ? Math.min(100, (Math.abs(telemetry.actualDispatchMw) / Math.abs(telemetry.targetDispatchMw)) * 100)
    : 100;

  // Signal Bar styling calculations
  const isExcess = signal <= 0;
  const signalPercent = Math.min(50, Math.abs(signal) * 50); // Scale 0-1 to 0-50%
  const signalBarLeft = isExcess ? `${50 - signalPercent}%` : "50%";
  const signalBarWidth = `${signalPercent}%`;
  const signalBarClass = isExcess ? "signal-bar-fill excess" : "signal-bar-fill deficit";

  return (
    <div className="app-container">
      {/* Header */}
      <header className="app-header">
        <div className="brand-section">
          <div>
            <h1 className="brand-title">SpacetimeDC</h1>
            <span className="brand-subtitle">
              Real-time data center virtual power plant: batteries and flexible compute responding to grid signals.
            </span>
          </div>
        </div>

        <div className="simulation-scrubber">
          <div className="scrubber-header">
            <span>Simulation Hour</span>
            <strong>{String(targetHour).padStart(2, '0')}:00</strong>
          </div>
          <input
            aria-label="Simulation hour"
            className="scrubber-range"
            type="range"
            min="0"
            max="23"
            value={targetHour}
            onChange={(event) => setTargetHour(Number(event.target.value))}
            disabled={!isConnected || !telemetry || isAdvancing}
          />
          <button
            className="btn-compact"
            type="button"
            onClick={handleAdvanceToHour}
            disabled={!isConnected || !telemetry || isAdvancing}
          >
            {isAdvancing ? "Advancing..." : "Advance"}
          </button>
          {connectionError && <div className="connection-error">{connectionError}</div>}
        </div>
      </header>

      {/* Main SCADA Grid */}
      <div className="dashboard-grid">
        {/* Left Side: Telemetry and Fleet Map */}
        <div className="left-panel">
          {/* Telemetry Hero */}
          <section className="card-panel">
            <h2 className="card-title">
              <span>Grid Frequency & Telemetry</span>
              <span className="panel-meta">
                Simulated Time: {String(hour).padStart(2, '0')}:00 (Tick {telemetry ? String(telemetry.simulatedTime) : "0"})
              </span>
            </h2>

            <div className="telemetry-hero">
              <div className="metric-box">
                <span className="metric-label">LMP Energy Price</span>
                <span className="metric-value" style={{ color: telemetry && telemetry.pjmLmpPriceMwh > 100 ? 'var(--color-warning)' : 'var(--color-success)' }}>
                  ${telemetry ? telemetry.pjmLmpPriceMwh.toFixed(2) : "0.00"}/MWh
                </span>
              </div>
              <div className="metric-box frequency">
                <span className="metric-label">Grid Frequency</span>
                <span className="metric-value" style={{
                  color: telemetry && (telemetry.gridFrequencyHz < 59.8 || telemetry.gridFrequencyHz > 60.2) 
                    ? 'var(--color-warning)' 
                    : 'var(--color-success)'
                }}>
                  {telemetry ? telemetry.gridFrequencyHz.toFixed(4) : "60.0000"} Hz
                </span>
              </div>
              <div className="metric-box revenue">
                <span className="metric-label">Regulation Revenue</span>
                <span className="metric-value" style={{ color: 'var(--color-success)' }}>
                  ${cumulativeEarnings.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            <div className="value-story">
              <div>
                <span className="metric-label">How the fleet earns</span>
                <p>
                  PJM RegD is a fast grid-balancing signal. When the grid needs support, the fleet responds with
                  batteries and temporary flexible-compute curtailment, then records paid MW response in the settlement ledger.
                  LMP is the local wholesale energy price in dollars per MWh; higher LMP makes each verified response more valuable.
                  This is market revenue for grid service, not just avoided power cost.
                </p>
              </div>
              <div className="value-story-stats">
                <span>{settlements.length} settlements</span>
                <strong>${recentSettlementValue.toFixed(2)}</strong>
                <span>{recentSettlementMw.toFixed(1)} MW in recent response</span>
              </div>
            </div>

            <div className="fleet-kpi-strip">
              <div className="kpi-cell">
                <span className="metric-label">Fleet IT Load</span>
                <strong>{totalFleetITLoad.toFixed(1)} MW</strong>
                <span>{totalFleetBaselineLoad.toFixed(1)} MW baseline</span>
              </div>
              <div className="kpi-cell">
                <span className="metric-label">Curtailment</span>
                <strong>{totalFleetCurtailment.toFixed(1)} MW</strong>
                <span>{totalFleetBaselineLoad > 0 ? ((totalFleetCurtailment / totalFleetBaselineLoad) * 100).toFixed(1) : "0.0"}% load flex</span>
              </div>
              <div className="kpi-cell">
                <span className="metric-label">BESS Output</span>
                <strong>{totalBatteryOutput.toFixed(1)} MW</strong>
                <span>{averageSoc.toFixed(0)}% average SoC</span>
              </div>
            </div>

            {/* PJM RegD signal meter */}
            <div className="signal-container">
              <div className="signal-label-row">
                <span className="text-primary">Grid Excess Power</span>
                <span className="text-danger">Grid Deficit</span>
              </div>
              <div className="signal-bar-track">
                <div className="signal-center-line"></div>
                <div 
                  className={signalBarClass}
                  style={{
                    left: signalBarLeft,
                    width: signalBarWidth
                  }}
                ></div>
              </div>
              <div className="signal-label-row" style={{ marginTop: '4px' }}>
                <span>Signal: {signal.toFixed(4)}</span>
                <span>VPP Dispatch: {telemetry ? telemetry.actualDispatchMw.toFixed(1) : "0.0"} / {telemetry ? telemetry.targetDispatchMw.toFixed(1) : "0.0"} MW ({dispatchPct.toFixed(1)}%)</span>
              </div>
            </div>

            {/* Dispatch Tracker Bar */}
            <div className="dispatch-context">
              <span className="metric-label">Dispatch Tracking</span>
              <p>
                Target dispatch is the MW response requested by the simulated grid signal. Actual dispatch is what the
                fleet delivered with batteries plus flexible IT load; higher tracking means the VPP followed the signal more accurately.
              </p>
            </div>
            <div className="dispatch-metrics">
              <span>0% Dispatch</span>
              <div className="dispatch-progress-bar">
                <div 
                  className="dispatch-progress-fill" 
                  style={{ width: `${dispatchPct}%` }}
                ></div>
              </div>
              <span>100% Tracking</span>
            </div>
          </section>

          {/* Fleet Status Registry */}
          <section className={`card-panel fleet-panel ${isFleetExpanded ? '' : 'collapsed'}`}>
            <div className="collapsible-title">
              <button
                className="title-toggle"
                type="button"
                onClick={() => setIsFleetExpanded(prev => !prev)}
                aria-expanded={isFleetExpanded}
              >
                <svg className="chevron-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M6 9l6 6 6-6" />
                </svg>
                <span>Virtual Power Plant Fleet Registry</span>
              </button>
              <span className="panel-meta">
                {activeDcs.length} campuses / {totalFleetCapacity.toFixed(0)} MW controllable
              </span>
            </div>

            {!isFleetExpanded && (
              <div className="fleet-compact">
                <div className="collapsed-summary">
                  <span>{totalFleetITLoad.toFixed(1)} MW live IT load</span>
                  <span>{totalFleetCurtailment.toFixed(1)} MW curtailed</span>
                  <span>{averageSoc.toFixed(0)}% avg battery SoC</span>
                </div>
                {previewDcs.length > 0 && (
                  <div className="fleet-preview-list">
                    {previewDcs.map(dc => {
                      const batteryPercent = (dc.batterySocMwh / dc.batteryCapacityMwh) * 100;
                      const curtailedMw = Math.max(0, dc.totalItLoadMw - dc.currentItLoadMw);

                      return (
                        <div key={dc.identity.toHexString()} className="fleet-preview-row">
                          <span>{dc.name}</span>
                          <span>{dc.location}</span>
                          <span>{batteryPercent.toFixed(0)}% SoC</span>
                          <span>{curtailedMw.toFixed(1)} MW flex</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {isFleetExpanded && activeDcs.length === 0 ? (
              <div className="empty-state">
                <p>Waiting for data center agents to connect and register specs...</p>
              </div>
            ) : isFleetExpanded ? (
              <div className="dc-cards-grid">
                {activeDcs.map(dc => {
                  const batteryPercent = (dc.batterySocMwh / dc.batteryCapacityMwh) * 100;
                  const isCurtailed = dc.currentItLoadMw < dc.totalItLoadMw;
                  const batteryOutput = dc.batteryOutputMw;
                  
                  let batteryStatusText = "Idle";
                  let batteryOutputClass = "dc-battery-output idle";
                  if (batteryOutput > 0.1) {
                    batteryStatusText = `Discharging +${batteryOutput.toFixed(1)} MW`;
                    batteryOutputClass = "dc-battery-output discharging";
                  } else if (batteryOutput < -0.1) {
                    batteryStatusText = `Charging ${batteryOutput.toFixed(1)} MW`;
                    batteryOutputClass = "dc-battery-output charging";
                  }

                  // Battery SOC Bar color coding
                  let socColor = "var(--color-success)";
                  if (batteryPercent < 25) socColor = "var(--color-danger)";
                  else if (batteryPercent < 55) socColor = "var(--color-warning)";

                  return (
                    <div key={dc.identity.toHexString()} className="dc-card">
                      <div className="dc-card-header">
                        <div>
                          <div className="dc-name">{dc.name}</div>
                          <div className="dc-location">{dc.location}</div>
                        </div>
                      </div>

                      {/* Load Status */}
                      <div className="dc-load-indicators">
                        <div className="dc-stat-row">
                          <span>IT Load:</span>
                          <span style={{ color: isCurtailed ? 'var(--color-warning)' : 'var(--color-text)' }}>
                            {dc.currentItLoadMw.toFixed(1)} / {dc.totalItLoadMw.toFixed(0)} MW
                          </span>
                        </div>
                        <div className="load-bar">
                          <div 
                            className={`load-bar-fill ${isCurtailed ? 'curtailed' : ''}`}
                            style={{ width: `${(dc.currentItLoadMw / dc.totalItLoadMw) * 100}%` }}
                          ></div>
                        </div>
                      </div>

                      {/* Battery Status */}
                      <div className="dc-battery-section">
                        <div className="battery-soc-label">
                          <span>Battery SoC:</span>
                          <span>{batteryPercent.toFixed(0)}%</span>
                        </div>
                        <div className="battery-soc-track">
                          <div 
                            className="battery-soc-fill"
                            style={{ 
                              width: `${batteryPercent}%`,
                              backgroundColor: socColor
                            }}
                          ></div>
                        </div>
                        <div className={batteryOutputClass}>
                          {batteryStatusText}
                        </div>
                      </div>

                      {/* Cumulative Revenue */}
                      <div className="dc-earnings">
                        <span>Earnings:</span>
                        <span>${dc.earningsUsd.toFixed(2)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </section>
        </div>

        {/* Right Side: Ledger and Controls */}
        <div className="right-panel">
          {/* Ledger Activity Panel */}
          <section className="card-panel ledger-panel">
            <h2 className="card-title">
              <span>Live Settlements Ledger</span>
              <span className="panel-meta">{settlements.length} cleared</span>
            </h2>
            
            <div className="ledger-container">
              {settlements.length === 0 ? (
                <div className="empty-state">
                  <p>No settlements yet. Dispatch response creates paid market transactions.</p>
                </div>
              ) : (
                settlements.map(settlement => {
                  const dc = Array.from(dataCenters.values()).find(d => d.identity.toHexString() === settlement.dataCenterIdentity.toHexString());
                  const name = dc ? dc.name : "VPP Agent";
                  return (
                    <div key={settlement.txId} className="ledger-row">
                      <div className="ledger-row-left">
                        <span className="ledger-dc-name">{name}</span>
                        <span className="ledger-time">Market payment at ${settlement.lmpAtTx.toFixed(0)}/MWh</span>
                      </div>
                      <div className="ledger-row-right">
                        <span className="ledger-amount">+${settlement.rewardUsd.toFixed(4)}</span>
                        <span className="ledger-mw">{settlement.responseMw.toFixed(1)} MW response</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export default App;
