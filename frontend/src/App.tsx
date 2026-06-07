import { useState, useEffect } from 'react';
import { DbConnection } from './generated';
import { Identity } from 'spacetimedb';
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
  const [dbConn, setDbConn] = useState<DbConnection | null>(null);
  const [telemetry, setTelemetry] = useState<GridTelemetry | null>(null);
  const [dataCenters, setDataCenters] = useState<Map<string, DataCenter>>(new Map());
  const [settlements, setSettlements] = useState<SettlementLedger[]>([]);
  const [isTicking, setIsTicking] = useState(false);

  useEffect(() => {
    console.log("Connecting to SpacetimeDB...");
    const conn = DbConnection.builder()
      .withUri("ws://127.0.0.1:3000")
      .withDatabaseName("dcvpp")
      .onConnect((_ctx, identity, _token) => {
        setIsConnected(true);
        console.log("Connected to SpacetimeDB as identity:", identity.toHexString());
      })
      .onDisconnect(() => {
        setIsConnected(false);
        setDbConn(null);
      })
      .onConnectError((_ctx, err) => {
        console.error("Connection error:", err);
        setIsConnected(false);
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

    setDbConn(conn);

    return () => {
      conn.disconnect();
    };
  }, []);

  const handleManualTick = async () => {
    if (!dbConn) return;
    try {
      setIsTicking(true);
      dbConn.reducers.tick();
      // Brief debounce visual feedback
      setTimeout(() => setIsTicking(false), 300);
    } catch (err) {
      console.error("Failed to run tick reducer:", err);
      setIsTicking(false);
    }
  };

  // Helper values
  const activeDcs = Array.from(dataCenters.values());
  const totalFleetITLoad = activeDcs.reduce((sum, dc) => sum + dc.currentItLoadMw, 0);
  const totalFleetBaselineLoad = activeDcs.reduce((sum, dc) => sum + dc.totalItLoadMw, 0);
  const totalFleetCapacity = activeDcs.reduce((sum, dc) => sum + dc.maxBatteryDischgMw + dc.flexibleItLoadMw, 0);
  const cumulativeEarnings = activeDcs.reduce((sum, dc) => sum + dc.earningsUsd, 0);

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
          <svg className="logo-icon" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
          </svg>
          <div>
            <h1 className="brand-title">spacetimeDC</h1>
            <span className="brand-subtitle">VPP Fleet Dashboard</span>
          </div>
        </div>

        <div className={`connection-badge ${isConnected ? 'connected' : 'disconnected'}`}>
          <span className="status-dot"></span>
          <span>{isConnected ? "Live Node Connected" : "Connecting..."}</span>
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
              <span style={{ fontSize: '14px', color: 'var(--color-primary)' }}>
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
                <span className="metric-label">Fleet Cumulative Revenue</span>
                <span className="metric-value" style={{ color: 'var(--color-success)' }}>
                  ${cumulativeEarnings.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            {/* PJM RegD signal meter */}
            <div className="signal-container">
              <div className="signal-label-row">
                <span style={{ color: 'var(--color-primary)' }}>◀ Grid Excess Power (Charging Mode)</span>
                <span style={{ color: 'var(--color-danger)' }}>Grid Deficit (Injection Mode) ▶</span>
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
          <section className="card-panel">
            <h2 className="card-title">
              <span>Virtual Power Plant Fleet Registry</span>
              <span style={{ fontSize: '13px', color: '#8f9092' }}>
                Active campuses: {activeDcs.length} / Total Capacity: {totalFleetCapacity.toFixed(0)} MW
              </span>
            </h2>

            {activeDcs.length === 0 ? (
              <div className="empty-state">
                <p>Waiting for data center agents to connect and register specs...</p>
              </div>
            ) : (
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
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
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
            )}
          </section>
        </div>

        {/* Right Side: Ledger and Controls */}
        <div className="right-panel">
          {/* Controls Panel */}
          <section className="card-panel">
            <h2 className="card-title">Simulator Controls</h2>
            <div className="controls-grid">
              <button 
                className="btn-primary" 
                onClick={handleManualTick}
                disabled={!isConnected || isTicking}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M5 3l14 9-14 9V3z" />
                </svg>
                {isTicking ? "Running Tick..." : "Trigger Manual VPP Tick"}
              </button>
              <div style={{ fontSize: '11px', color: '#8f9092', marginTop: '4px', lineHeight: '1.4' }}>
                Ticking updates the grid baseline, computes regulation signal tracking, balances BESS storage, and processes payouts.
              </div>
            </div>
          </section>

          {/* Ledger Activity Panel */}
          <section className="card-panel" style={{ flexGrow: 1, display: 'flex', flexDirection: 'column' }}>
            <h2 className="card-title">Live Settlements Ledger</h2>
            
            <div className="ledger-container">
              {settlements.length === 0 ? (
                <div className="empty-state">
                  <p>No transactions filed yet. Telemetry dispatch events trigger settlements.</p>
                </div>
              ) : (
                settlements.map(settlement => {
                  const dc = Array.from(dataCenters.values()).find(d => d.identity.toHexString() === settlement.dataCenterIdentity.toHexString());
                  const name = dc ? dc.name : "VPP Agent";
                  return (
                    <div key={settlement.txId} className="ledger-row">
                      <div className="ledger-row-left">
                        <span className="ledger-dc-name">{name}</span>
                        <span className="ledger-time">LMP: ${settlement.lmpAtTx.toFixed(0)}/MWh</span>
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
