use spacetimedb::{Identity, Timestamp, ReducerContext, Table};

// 1. Grid Regulation Telemetry (PJM Signal, Singleton)
#[spacetimedb::table(accessor = grid_telemetry, public)]
#[derive(Clone)]
pub struct GridTelemetry {
    #[primary_key]
    pub id: u32,                  // Always 1
    pub simulated_time: u64,      // Incrementing tick counter (every 2s)
    pub pjm_reg_d_signal: f64,    // -1.0 (excess power) to 1.0 (power deficit)
    pub pjm_lmp_price_mwh: f64,   // Real-time Locational Marginal Price ($/MWh)
    pub grid_frequency_hz: f64,   // Nominally 60.0 Hz
    pub target_dispatch_mw: f64,  // Total MW response requested from VPP
    pub actual_dispatch_mw: f64,  // Total MW response delivered by VPP
    pub last_updated: Timestamp,
}

// 2. Historical PJM hourly baseline frames (Seeded on init)
#[spacetimedb::table(accessor = pjm_frame, public)]
#[derive(Clone)]
pub struct PjmFrame {
    #[primary_key]
    pub hour: u32,                // 0 to 23
    pub base_lmp_price_mwh: f64,  // Hourly baseline LMP price
    pub base_reg_signal: f64,     // Hourly baseline RegD signal trend
}

// 3. AI Data Center Registry (Megawatt Scale)
#[spacetimedb::table(accessor = data_center, public)]
#[derive(Clone)]
pub struct DataCenter {
    #[primary_key]
    pub identity: Identity,
    pub name: String,
    pub location: String,          // e.g., "Ashburn-A", "Manassas-B"
    pub total_it_load_mw: f64,     // Baseline IT load (e.g. 50.0 MW)
    pub flexible_it_load_mw: f64,  // Portion that is batch-training and can be throttled (e.g. 20.0 MW)
    pub current_it_load_mw: f64,   // Actual active IT load (e.g. 30.0 MW if throttled)
    pub battery_capacity_mwh: f64, // Max storage capacity (e.g. 40.0 MWh)
    pub battery_soc_mwh: f64,      // Current state of charge
    pub max_battery_charge_mw: f64,// Max battery charging rate (e.g. 10.0 MW)
    pub max_battery_dischg_mw: f64,// Max battery discharging rate (e.g. 10.0 MW)
    pub battery_output_mw: f64,    // Positive = discharging, Negative = charging
    pub earnings_usd: f64,         // Cumulative regulation service revenue
    pub last_seen: Timestamp,
}

// 4. Financial Ledger (Immutable Settlements)
#[spacetimedb::table(accessor = settlement_ledger, public)]
#[derive(Clone)]
pub struct SettlementLedger {
    #[primary_key]
    pub tx_id: String,
    pub data_center_identity: Identity,
    pub response_mw: f64,
    pub lmp_at_tx: f64,
    pub reward_usd: f64,
    pub timestamp: Timestamp,
}

#[spacetimedb::reducer(init)]
pub fn init(ctx: &ReducerContext) {
    // 1. Initialize global grid telemetry singleton
    ctx.db.grid_telemetry().insert(GridTelemetry {
        id: 1,
        simulated_time: 0,
        pjm_reg_d_signal: 0.0,
        pjm_lmp_price_mwh: 45.0,
        grid_frequency_hz: 60.00,
        target_dispatch_mw: 0.0,
        actual_dispatch_mw: 0.0,
        last_updated: ctx.timestamp,
    });

    // 2. Seed 24 representative hourly PJM baseline frames
    // This represents a summer peak day where prices spike in the afternoon/evening.
    let baseline_frames = [
        (0, 32.50, -0.15),  (1, 28.00, -0.30),  (2, 25.40, -0.40),  (3, 24.10, -0.35),
        (4, 26.80, -0.20),  (5, 35.00, 0.05),   (6, 48.20, 0.15),   (7, 54.00, 0.10),
        (8, 58.50, 0.05),   (9, 62.00, 0.00),   (10, 65.40, -0.10), (11, 72.00, -0.05),
        (12, 85.00, 0.15),  (13, 98.00, 0.25),  (14, 120.00, 0.35), (15, 180.00, 0.55),
        (16, 290.00, 0.85), (17, 480.00, 0.95), (18, 550.00, 0.90), (19, 380.00, 0.75),
        (20, 190.00, 0.45), (21, 95.00, 0.20),  (22, 58.00, 0.05),  (23, 40.00, -0.05)
    ];

    for &(hour, price, signal) in baseline_frames.iter() {
        ctx.db.pjm_frame().insert(PjmFrame {
            hour,
            base_lmp_price_mwh: price,
            base_reg_signal: signal,
        });
    }
}

#[spacetimedb::reducer(client_connected)]
pub fn identity_connected(_ctx: &ReducerContext) {
    // Client connected.
}

#[spacetimedb::reducer(client_disconnected)]
pub fn identity_disconnected(ctx: &ReducerContext) {
    // Deregister data center if they disconnect
    let sender = ctx.sender();
    ctx.db.data_center().identity().delete(&sender);
}

#[spacetimedb::reducer]
pub fn register_data_center(
    ctx: &ReducerContext,
    name: String,
    location: String,
    total_it_load_mw: f64,
    flexible_it_load_mw: f64,
    battery_capacity_mwh: f64,
    max_battery_charge_mw: f64,
    max_battery_dischg_mw: f64,
) {
    let sender = ctx.sender();
    
    // Safety checks
    if flexible_it_load_mw > total_it_load_mw {
        return;
    }

    if let Some(mut existing) = ctx.db.data_center().identity().find(&sender) {
        existing.name = name;
        existing.location = location;
        existing.total_it_load_mw = total_it_load_mw;
        existing.flexible_it_load_mw = flexible_it_load_mw;
        existing.battery_capacity_mwh = battery_capacity_mwh;
        existing.max_battery_charge_mw = max_battery_charge_mw;
        existing.max_battery_dischg_mw = max_battery_dischg_mw;
        existing.last_seen = ctx.timestamp;
        ctx.db.data_center().identity().update(existing);
    } else {
        ctx.db.data_center().insert(DataCenter {
            identity: sender,
            name,
            location,
            total_it_load_mw,
            flexible_it_load_mw,
            current_it_load_mw: total_it_load_mw,
            battery_capacity_mwh,
            battery_soc_mwh: battery_capacity_mwh * 0.60, // Start with 60% charge
            max_battery_charge_mw,
            max_battery_dischg_mw,
            battery_output_mw: 0.0,
            earnings_usd: 0.0,
            last_seen: ctx.timestamp,
        });
    }
}

// Global 2-second simulation tick
#[spacetimedb::reducer]
pub fn tick(ctx: &ReducerContext) {
    let telemetry = match ctx.db.grid_telemetry().id().find(&1) {
        Some(t) => t,
        None => return,
    };

    let tick_id = telemetry.simulated_time + 1;
    // Compressed timeline: 30 ticks = 1 hour (so 1 tick = 2 minutes of real time, complete day in 12 mins)
    // Hour of day ranges from 0 to 23
    let current_hour = ((tick_id / 30) % 24) as u32;

    // Retrieve the baseline frame for the current hour
    let (base_price, base_signal) = match ctx.db.pjm_frame().hour().find(&current_hour) {
        Some(frame) => (frame.base_lmp_price_mwh, frame.base_reg_signal),
        None => (45.0, 0.0),
    };

    // Calculate real-time price & RegD signal with pseudo-random high-frequency variation
    // Using simulated time as seed for deterministic pseudo-random variation
    let seed_factor = (tick_id as f64 * 0.31).sin();
    
    // Price fluctuates by up to +/- 10% around hour baseline
    let lmp_price = (base_price + (base_price * 0.10 * seed_factor)).max(5.0);
    
    // RegD signal is base_signal + high-frequency noise clamped between -1.0 and 1.0
    let noise = (tick_id as f64 * 0.73).cos() * 0.35;
    let reg_d_signal = (base_signal + noise).clamp(-1.0, 1.0);

    // Calculate VPP capacity needed to track signal:
    // Scale target dispatch MW based on total registered fleet capacity
    let total_fleet_capacity: f64 = ctx.db.data_center().iter().map(|dc| dc.max_battery_dischg_mw + dc.flexible_it_load_mw).sum();
    let target_dispatch = reg_d_signal * total_fleet_capacity * 0.8; // Target 80% utilization

    // Update global telemetry properties
    let mut updated_telemetry = telemetry.clone();
    updated_telemetry.simulated_time = tick_id;
    updated_telemetry.pjm_reg_d_signal = reg_d_signal;
    updated_telemetry.pjm_lmp_price_mwh = lmp_price;
    updated_telemetry.target_dispatch_mw = target_dispatch;
    updated_telemetry.last_updated = ctx.timestamp;
    ctx.db.grid_telemetry().id().update(updated_telemetry);

    // Allocate the dispatch targets to all data centers
    allocate_dispatch(ctx, target_dispatch, lmp_price);
}

// Transactional allocator matching the target MW signal
fn allocate_dispatch(ctx: &ReducerContext, target_mw: f64, lmp: f64) {
    let mut actual_mw_delivered = 0.0;
    let mut data_centers: Vec<DataCenter> = ctx.db.data_center().iter().collect();

    // 30 ticks per simulated hour. Since tick runs every 2s, we calculate energy over 2 seconds (1/1800 of an hour).
    let hour_fraction = 1.0 / 1800.0_f64;

    if target_mw > 0.0 {
        // Grid needs power injection / reduction:
        // Prioritize BESS discharge (highest SoC first) to balance wear
        data_centers.sort_by(|a, b| b.battery_soc_mwh.total_cmp(&a.battery_soc_mwh));
        
        let mut remaining_target = target_mw;

        for mut dc in &mut data_centers {
            if remaining_target <= 0.0 {
                dc.battery_output_mw = 0.0;
                dc.current_it_load_mw = dc.total_it_load_mw;
                ctx.db.data_center().identity().update(dc.clone());
                continue;
            }

            // Calculate max available battery discharge (keep 10% safety reserve)
            let available_soc = dc.battery_soc_mwh - (dc.battery_capacity_mwh * 0.10_f64);
            // Discharge rate is limited by max discharge MW
            let max_possible_discharge = available_soc.max(0.0).min(dc.max_battery_dischg_mw);
            let discharge = remaining_target.min(max_possible_discharge).max(0.0_f64);

            dc.battery_output_mw = discharge;
            dc.battery_soc_mwh -= discharge * hour_fraction;
            remaining_target -= discharge;
            actual_mw_delivered += discharge;

            // If batteries are not enough, throttle training workloads (load reduction)
            let mut curtailed_mw = 0.0;
            if remaining_target > 0.0_f64 && dc.flexible_it_load_mw > 0.0_f64 {
                let curtail = remaining_target.min(dc.flexible_it_load_mw);
                dc.current_it_load_mw = dc.total_it_load_mw - curtail;
                curtailed_mw = curtail;
                remaining_target -= curtail;
                actual_mw_delivered += curtail;
            } else {
                dc.current_it_load_mw = dc.total_it_load_mw;
            }

            ctx.db.data_center().identity().update(dc.clone());
            
            // Financial reward settlement based on regulation service provided (MW * LMP / 1800)
            let service_provided_mw = discharge + curtailed_mw;
            let payout = service_provided_mw * lmp * hour_fraction;
            if payout > 0.0_f64 {
                dc.earnings_usd += payout;
                ctx.db.data_center().identity().update(dc.clone());

                ctx.db.settlement_ledger().insert(SettlementLedger {
                    tx_id: format!("{}-{}-{}", dc.name, ctx.timestamp.to_micros_since_unix_epoch(), payout),
                    data_center_identity: dc.identity,
                    response_mw: service_provided_mw,
                    lmp_at_tx: lmp,
                    reward_usd: payout,
                    timestamp: ctx.timestamp,
                });
            }
        }
    } else {
        // Grid has excess power (negative signal):
        // Prioritize charging empty batteries first
        data_centers.sort_by(|a, b| a.battery_soc_mwh.total_cmp(&b.battery_soc_mwh));
        let mut remaining_excess = target_mw.abs();

        for mut dc in &mut data_centers {
            // Restore IT loads back to baseline baseline
            dc.current_it_load_mw = dc.total_it_load_mw;

            if remaining_excess <= 0.0_f64 {
                dc.battery_output_mw = 0.0_f64;
                ctx.db.data_center().identity().update(dc.clone());
                continue;
            }

            // Calculate max capacity for charging
            let available_charge_capacity = dc.battery_capacity_mwh - dc.battery_soc_mwh;
            let max_possible_charge = available_charge_capacity.max(0.0).min(dc.max_battery_charge_mw);
            let charge = remaining_excess.min(max_possible_charge).max(0.0_f64);

            dc.battery_output_mw = -charge;
            dc.battery_soc_mwh += charge * hour_fraction;
            remaining_excess -= charge;
            actual_mw_delivered -= charge;

            ctx.db.data_center().identity().update(dc.clone());
        }
    }

    // Update grid telemetry with final actual dispatch performance
    if let Some(mut tel) = ctx.db.grid_telemetry().id().find(&1) {
        tel.actual_dispatch_mw = actual_mw_delivered;
        // Frequency drifts from 60.0 Hz based on how well the fleet matched the target signal
        let tracking_error = actual_mw_delivered - target_mw;
        tel.grid_frequency_hz = (60.0_f64 + (tracking_error * 0.002_f64)).clamp(59.10_f64, 60.90_f64);
        tel.last_updated = ctx.timestamp;
        ctx.db.grid_telemetry().id().update(tel);
    }
}
