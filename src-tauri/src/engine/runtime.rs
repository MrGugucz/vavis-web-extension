//! Běh jádra: jedna smyčka (250 ms), která drží stav a rozesílá snímky všem stránkám.
use super::snapshot::snapshot_value;
use super::state::{Action, AnnounceStatus, DataSource, Effect, VavisState, WsStatus};
use crate::data::VavisData;
use crate::feed::ParsedFeed;
use crate::model::{LiveTelemetry, Now};
use chrono::Timelike;
use serde::Serialize;
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::sync::{broadcast, mpsc, watch};
use tokio::time::Instant;

pub const TICK_MS: u64 = 250;

/// Stav čtení RailDriver64.dll (vyplňuje vlákno RailDriveru).
#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RailDriverStatus {
    pub dll_path: Option<String>,
    pub loaded: bool,
    pub controllers: Vec<String>,
    pub speed_controller: Option<String>,
    /// Rychloměr je v km/h (jinak mph).
    pub speed_kph: bool,
    /// Rychloměr vybraný ručně (ne automaticky).
    pub speed_manual: bool,
    /// Živé hodnoty všech řadičů (pro výběr rychloměru).
    pub controller_values: Vec<f32>,
    pub last_value: Option<LiveTelemetry>,
    pub error: Option<String>,
}

pub enum EngineMsg {
    Action(Action),
    Feed(ParsedFeed),
    FeedStatus(WsStatus),
    Telemetry(LiveTelemetry),
    /// Čas dne ve hře (s od půlnoci) z RailDriveru.
    GameTime(f64),
    RailDriverStatus(RailDriverStatus),
    ClientCount(usize),
    SetData(Arc<VavisData>),
    AnnounceStatus(AnnounceStatus),
}

#[derive(Clone)]
pub struct EngineHandle {
    /// Poslední snímek (JSON).
    pub snapshots: watch::Receiver<Arc<String>>,
    tx: mpsc::UnboundedSender<EngineMsg>,
    effects: broadcast::Sender<Effect>,
}

impl EngineHandle {
    pub fn send(&self, msg: EngineMsg) {
        let _ = self.tx.send(msg);
    }
    /// Vedlejší efekty (hlášení, změna adresy feedu) pro ostatní části aplikace.
    pub fn subscribe_effects(&self) -> broadcast::Receiver<Effect> {
        self.effects.subscribe()
    }
    pub fn latest(&self) -> Arc<String> {
        self.snapshots.borrow().clone()
    }
}

/// Hodiny: epoch a místní čas dne odvozené od tokio času (v testech jde čas posouvat).
struct Clock {
    start: Instant,
    epoch0: i64,
    day0: f64,
}

impl Clock {
    fn new() -> Self {
        let epoch0 = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0);
        let local = chrono::Local::now();
        let day0 = local.num_seconds_from_midnight() as f64 + local.nanosecond() as f64 / 1e9;
        Clock { start: Instant::now(), epoch0, day0 }
    }
    fn now(&self) -> Now {
        let el = self.start.elapsed();
        Now { epoch_ms: self.epoch0 + el.as_millis() as i64, day_sec: (self.day0 + el.as_secs_f64()) % 86_400.0 }
    }
}

struct Ctx {
    state: VavisState,
    data: Option<Arc<VavisData>>,
    clients: usize,
    raildriver: RailDriverStatus,
    effects: broadcast::Sender<Effect>,
}

impl Ctx {
    fn emit(&self, fx: Vec<Effect>) {
        for e in fx {
            let _ = self.effects.send(e);
        }
    }

    fn handle(&mut self, msg: EngineMsg, now: Now) {
        match msg {
            EngineMsg::Action(a) => {
                let fx = self.state.apply(a, self.data.as_deref(), now);
                self.emit(fx);
            }
            // feed z VAVIS.exe platí jen v hybridním režimu (jako ve vavis2.3)
            EngineMsg::Feed(_) if self.state.source != DataSource::Hybrid => {}
            EngineMsg::Feed(f) => {
                let sr: Vec<String> = f.route.iter().map(|s| s.sr70.clone()).collect();
                let meta = self.data.as_ref().map(|d| d.stations_meta(&sr)).unwrap_or_default();
                let fx = self.state.apply_feed(&f, &meta, now);
                self.emit(fx);
            }
            EngineMsg::FeedStatus(s) => self.state.ws_status = s,
            EngineMsg::Telemetry(t) => {
                let stale = now.epoch_ms - t.ts > super::state::GPS_HOLD_MS;
                self.state.apply_telemetry(t, stale);
            }
            EngineMsg::GameTime(t) => self.state.apply_game_time(t, now),
            EngineMsg::RailDriverStatus(s) => self.raildriver = s,
            EngineMsg::ClientCount(n) => self.clients = n,
            EngineMsg::SetData(d) => self.data = Some(d),
            EngineMsg::AnnounceStatus(a) => self.state.announce = a,
        }
    }

    fn step(&mut self, dt_s: f64, now: Now) {
        match self.state.source {
            DataSource::Sim => self.state.tick(dt_s, now),
            DataSource::Hybrid => self.state.tick_hybrid(dt_s, now),
        }
        let fx: Vec<_> = self.state.tick_random_request().into_iter().collect();
        self.emit(fx);
        if let Some(d) = &self.data {
            self.state.refresh_connections(d);
        }
        self.state.tick_screens(dt_s * 1000.0, now);
    }

    /// JSON snímku bez `serverTime` (kvůli porovnání změn) a s ním.
    fn snapshot(&self, now: Now) -> (String, String) {
        let mut v = snapshot_value(&self.state, now);
        if let Some(o) = v.as_object_mut() {
            o.insert("clients".into(), self.clients.into());
            o.insert("raildriver".into(), serde_json::to_value(&self.raildriver).unwrap_or_default());
            o.insert("dataLoaded".into(), self.data.is_some().into());
            if let Some(d) = &self.data {
                o.insert("dataStats".into(), serde_json::to_value(d.stats()).unwrap_or_default());
            }
        }
        let cmp = v.to_string();
        if let Some(o) = v.as_object_mut() {
            o.insert("serverTime".into(), now.epoch_ms.into());
        }
        (cmp, v.to_string())
    }
}

pub struct Engine;

impl Engine {
    /// Spustí smyčku jádra na aktuálním tokio runtime.
    pub fn spawn(data: Option<Arc<VavisData>>) -> EngineHandle {
        let (tx, mut rx) = mpsc::unbounded_channel();
        let (effects, _) = broadcast::channel(32);
        let clock = Clock::new();
        let mut ctx = Ctx { state: VavisState::default(), data, clients: 0, raildriver: RailDriverStatus::default(), effects: effects.clone() };
        let (cmp0, json0) = ctx.snapshot(ctx.state.adjust_now(clock.now()));
        let (snap_tx, snap_rx) = watch::channel(Arc::new(json0));
        tokio::spawn(async move {
            let mut last_cmp = cmp0;
            let mut ticker = tokio::time::interval(Duration::from_millis(TICK_MS));
            ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
            let mut last_tick = Instant::now();
            loop {
                tokio::select! {
                    msg = rx.recv() => {
                        let Some(msg) = msg else { break };
                        ctx.handle(msg, ctx.state.adjust_now(clock.now()));
                        while let Ok(m) = rx.try_recv() {
                            ctx.handle(m, ctx.state.adjust_now(clock.now()));
                        }
                    }
                    _ = ticker.tick() => {
                        let dt = last_tick.elapsed().as_secs_f64().min(1.0);
                        last_tick = Instant::now();
                        ctx.step(dt, ctx.state.adjust_now(clock.now()));
                    }
                }
                let (cmp, json) = ctx.snapshot(ctx.state.adjust_now(clock.now()));
                if cmp != last_cmp {
                    last_cmp = cmp;
                    if snap_tx.send(Arc::new(json)).is_err() {
                        break;
                    }
                }
            }
        });
        EngineHandle { snapshots: snap_rx, tx, effects }
    }
}
