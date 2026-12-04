//! Stav jádra a akce (port `vavis2.3/src/lib/vavis/store.ts` + rotace z `useVavisEngine.ts`).
use super::screens::{active_screen, connection_arrival_sec, connection_station_index, get_screens, match_screen, conn_ordinal, timetable_speed_kmh};
use crate::data::VavisData;
use crate::feed::{build_route_from_feed, FeedStatus, ParsedFeed, StationMetaMap};
use crate::format::clamp;
use crate::model::{Connection, LiveTelemetry, Now, ScreenKind, SimPhase, TrainRoute};
use crate::sim::*;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub const DEFAULT_WS_URL: &str = "ws://localhost:5000/ws";
pub const FEED_HOLD_MS: i64 = 10_000;
pub const GPS_HOLD_MS: i64 = 5_000;
/// Průběžný odhad zpoždění: vyhlazení (s), nejkratší odstup změn na panelu (ms) a okraje úseku bez odhadu.
pub const LIVE_DELAY_TAU_S: f64 = 20.0;
pub const LIVE_DELAY_STEP_MS: i64 = 30_000;
pub const LIVE_DELAY_EDGE: f64 = 0.1;
pub const SCREEN_ROTATE_MS: f64 = 9_000.0;
pub const MESSAGE_DEFAULT_S: f64 = 20.0;

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum DataSource {
    #[default]
    Sim,
    Hybrid,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum WsStatus {
    #[default]
    Disconnected,
    Connecting,
    Connected,
    Error,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum RouteStatus {
    #[default]
    Idle,
    Loading,
    Ready,
    Error,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OperationalMessage {
    pub category: String,
    pub text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
    /// epoch ms, kdy zpráva zmizí
    pub until: i64,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct ScreenSelection {
    pub kind: ScreenKind,
    pub page: usize,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LastSimTrain {
    pub number: String,
    pub variant_id: Option<String>,
}

/// Stav hlášení „zastavíme“ (doplňuje Task 9).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct AnnounceStatus {
    pub playing: bool,
    pub last_error: Option<String>,
    pub last_station: Option<String>,
}

/// Požadavek na přehrání hlášení – vyřizuje runtime.
#[derive(Clone, Debug, PartialEq)]
pub struct AnnounceRequest {
    pub sr70: String,
    pub station_name: String,
    pub category: String,
    /// Číslo vlaku a varianta – podle nich se v TimeTable.xml dohledají jazyky a znělka.
    pub train_number: String,
    pub variant_id: String,
    /// Operativní hlášení (druh z `announce::OPERATIVE_KINDS`) místo „zastavíme“.
    pub operative: Option<OperativeAnnounce>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OperativeAnnounce {
    pub kind: String,
    pub reason: Option<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Effect {
    Announce(AnnounceRequest),
    ReconnectFeed(String),
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Action {
    LoadRoute { number: String, variant_id: Option<String> },
    Restart { delay_min: Option<f64> },
    SetRunning { value: bool },
    SetTimeScale { value: f64 },
    SetMode { value: SimMode },
    SetCatchUp { value: bool },
    SetManualSpeed { value: f64 },
    SetInitialDelay { value: f64 },
    ApplyDelay { min: f64 },
    SetRequestOverride { value: Option<bool> },
    SetRequestPressed { value: bool },
    SetWaiting { value: bool },
    SetWcBroken { value: bool },
    SetMessage { category: String, text: String, seconds: Option<f64>, detail: Option<String> },
    ClearMessage,
    SetPinnedScreen { value: Option<ScreenKind> },
    SetSource { value: DataSource },
    SetGpsPredict { value: bool },
    /// Průběžně odhadovat zpoždění mezi stanicemi podle polohy z GPS.
    SetLiveDelay { value: bool },
    SetPanelFade { value: bool },
    /// Náhodný cestující: u zastávky na znamení zmáčkne signalizaci s pravděpodobností 1/N (None = vypnuto).
    SetRandomRequest { percent: Option<f64> },
    SetWsUrl { value: String },
    Skip,
    JumpToStation { index: usize },
    ForceDepart,
    PlayZastavime,
    /// Operativní hlášení; `label` se ukáže ve stavu hlášení.
    PlayOperative { kind: String, reason: Option<String>, label: String },
    SetTimeSource { value: TimeSource },
    /// Nastaví vlastní čas dne (s od půlnoci) a přepne na něj; dál běží s PC.
    SetCustomTime { day_sec: f64 },
}

/// Odkud se bere čas dne pro jízdu (zpoždění, hodiny na panelu).
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub enum TimeSource {
    /// Čas počítače.
    #[default]
    Pc,
    /// Vlastní čas: zadaný jednou, dál běží s počítačem (posun proti PC).
    Custom,
    /// Čas ze hry přes RailDriver (ID 406–408); bez hry platí poslední známý posun.
    Game,
}

/// Rozdíl časů dne v sekundách, zkrácený na ±12 h (přes půlnoc).
pub fn wrap_day_diff(x: f64) -> f64 {
    (x + 43_200.0).rem_euclid(86_400.0) - 43_200.0
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct VavisState {
    #[serde(flatten)]
    pub sim: SimState,
    pub route_status: RouteStatus,
    pub route_error: Option<String>,
    pub initial_delay_min: f64,
    pub running: bool,
    pub time_scale: f64,
    pub source: DataSource,
    pub live: Option<LiveTelemetry>,
    pub live_stale: bool,
    pub ws_url: String,
    pub ws_status: WsStatus,
    pub feed_updated_at: Option<i64>,
    pub route_key: Option<String>,
    pub last_sim_train: Option<LastSimTrain>,
    pub gps_anchor: Option<GpsAnchor>,
    pub gps_predict: bool,
    pub screen_tick: u64,
    pub active: Option<ScreenSelection>,
    pub pinned_screen: Option<ScreenKind>,
    pub message: Option<OperationalMessage>,
    pub waiting: bool,
    pub wc_broken: bool,
    pub connections: BTreeMap<usize, Vec<Connection>>,
    pub connections_delay: BTreeMap<usize, i64>,
    pub announce: AnnounceStatus,
    /// epoch ms začátku aktuální obrazovky (pro synchronní animace na všech zařízeních)
    pub active_since_ms: i64,
    #[serde(skip)]
    pub rotate_acc_ms: f64,
    #[serde(skip)]
    pub last_screen_key: String,
    #[serde(skip)]
    pub auto_announced: std::collections::HashSet<String>,
    /// Signalizace stisknutá v aplikaci v režimu VAVIS.exe (VAVIS sám tlačítko nemá).
    /// Feed ji nepřepíše; zruší se, až se změní stanice, fáze jízdy nebo vlak.
    #[serde(skip)]
    pub request_manual: bool,
    pub time_source: TimeSource,
    /// Posun vlastního času proti PC (s).
    pub custom_offset_s: f64,
    /// Posun času hry proti PC (s), z posledního údaje RailDriveru.
    pub game_offset_s: Option<f64>,
    /// Kdy přišel poslední čas ze hry (epoch ms).
    pub game_time_at: Option<i64>,
    /// Průběžný odhad zpoždění podle GPS (zapnuto v Nastavení).
    pub live_delay: bool,
    /// Panel ČD mění obrazovky plynule: starý obsah zmizí, nový se objeví (pro stream).
    pub panel_fade: bool,
    /// Vyhlazený odhad (min) a úsek, ke kterému patří.
    #[serde(skip)]
    pub live_delay_est: Option<(String, f64)>,
    /// Kdy se naposledy změnilo zpoždění z odhadu (epoch ms).
    #[serde(skip)]
    pub live_delay_at: i64,
    /// Náhodný cestující: 1 ku N (None = vypnuto).
    #[serde(skip)]
    pub random_percent: Option<f64>,
    /// Plán pro aktuální úsek: klíč úseku a čas jízdy, kdy cestující zmáčkne (None = nezmáčkne).
    #[serde(skip)]
    pub random_plan: Option<(String, Option<f64>)>,
    #[serde(skip)]
    pub random_rng: u64,
    /// Úsek, na kterém signalizaci zmáčkl náhodný cestující (pro štítek v aplikaci).
    #[serde(skip)]
    pub random_pressed: Option<String>,
}

impl Default for VavisState {
    fn default() -> Self {
        VavisState {
            sim: initial_sim_state(),
            route_status: RouteStatus::Idle,
            route_error: None,
            initial_delay_min: 10.0,
            running: false,
            time_scale: 10.0,
            source: DataSource::Sim,
            live: None,
            live_stale: true,
            ws_url: DEFAULT_WS_URL.into(),
            ws_status: WsStatus::Disconnected,
            feed_updated_at: None,
            route_key: None,
            last_sim_train: None,
            gps_anchor: None,
            gps_predict: true,
            screen_tick: 0,
            active: None,
            pinned_screen: None,
            message: None,
            waiting: false,
            wc_broken: false,
            connections: BTreeMap::new(),
            connections_delay: BTreeMap::new(),
            announce: AnnounceStatus::default(),
            active_since_ms: 0,
            rotate_acc_ms: 0.0,
            last_screen_key: String::new(),
            auto_announced: Default::default(),
            request_manual: false,
            time_source: TimeSource::Pc,
            custom_offset_s: 0.0,
            game_offset_s: None,
            game_time_at: None,
            live_delay: true,
            panel_fade: false,
            live_delay_est: None,
            live_delay_at: 0,
            random_percent: None,
            random_plan: None,
            random_rng: 0,
            random_pressed: None,
        }
    }
}

fn anchor_key_of(route_key: Option<&str>, phase: SimPhase, current: usize) -> String {
    let p = serde_json::to_value(phase).ok().and_then(|v| v.as_str().map(String::from)).unwrap_or_default();
    format!("{}|{}|{}", route_key.unwrap_or(""), p, current)
}

impl VavisState {
    fn stops_len(&self) -> usize {
        self.sim.route.as_ref().map(|r| r.stops.len()).unwrap_or(0)
    }

    fn expire_message(&mut self, now: Now) {
        if self.message.as_ref().is_some_and(|m| now.epoch_ms > m.until) {
            self.message = None;
        }
    }

    /// Spustí simulovanou jízdu po načtení trasy (konec `loadRoute`).
    pub fn start_route(&mut self, route: TrainRoute, delay_min: f64) {
        let prefs = SimPrefs { mode: self.sim.mode, catch_up: self.sim.catch_up, manual_speed: self.sim.manual_speed };
        self.sim = start_journey(route, delay_min, Some(prefs));
        self.route_status = RouteStatus::Ready;
        self.route_error = None;
        self.running = true;
        self.screen_tick = 0;
        self.active = None;
        self.gps_anchor = None;
        self.auto_announced.clear();
    }

    fn load_route(&mut self, number: &str, variant_id: Option<&str>, data: Option<&VavisData>) {
        self.route_status = RouteStatus::Loading;
        self.running = false;
        self.sim.phase = SimPhase::Idle;
        self.gps_anchor = None;
        self.connections.clear();
        self.connections_delay.clear();
        self.pinned_screen = None;
        self.last_sim_train = Some(LastSimTrain { number: number.into(), variant_id: variant_id.map(String::from) });
        self.source = DataSource::Sim;
        match data.and_then(|d| d.build_route(number, variant_id)) {
            Some(r) if !r.stops.is_empty() => self.start_route(r, self.initial_delay_min),
            _ => {
                self.route_status = RouteStatus::Error;
                self.route_error = Some(if data.is_none() { "Data VAVIS nejsou načtena".into() } else { format!("Vlak {number} nenalezen") });
            }
        }
    }

    /// Provede akci z ovládání. Vrací vedlejší efekty pro runtime.
    pub fn apply(&mut self, action: Action, data: Option<&VavisData>, now: Now) -> Vec<Effect> {
        let mut fx = Vec::new();
        match action {
            Action::LoadRoute { number, variant_id } => self.load_route(&number, variant_id.as_deref(), data),
            Action::Restart { delay_min } => {
                if let Some(route) = self.sim.route.clone() {
                    let d = delay_min.unwrap_or(self.initial_delay_min);
                    let prefs = SimPrefs { mode: self.sim.mode, catch_up: self.sim.catch_up, manual_speed: self.sim.manual_speed };
                    self.sim = start_journey(route, d, Some(prefs));
                    self.auto_announced.clear();
                    self.initial_delay_min = d;
                    self.running = true;
                    self.screen_tick = 0;
                    self.active = None;
                    self.message = None;
                    self.connections.clear();
                    self.connections_delay.clear();
                    self.waiting = false;
                    self.gps_anchor = None;
                }
            }
            Action::SetRunning { value } => self.running = value,
            Action::SetTimeScale { value } => self.time_scale = value,
            Action::SetMode { value } => {
                self.sim.mode = value;
                if value == SimMode::Manual {
                    self.sim.manual_speed = self.sim.manual_speed.max(80.0);
                }
            }
            Action::SetCatchUp { value } => self.sim.catch_up = value,
            Action::SetManualSpeed { value } => self.sim.manual_speed = value,
            Action::SetInitialDelay { value } => self.initial_delay_min = value,
            Action::ApplyDelay { min } => self.sim = set_delay(&self.sim, min.max(0.0)),
            Action::SetRequestOverride { value } => self.sim.request_override = value,
            Action::SetRequestPressed { value } => {
                let prev = self.sim.request_pressed;
                self.sim.request_pressed = value;
                self.random_pressed = None;
                self.request_manual = value && self.source == DataSource::Hybrid;
                fx.extend(self.auto_announce_effect(prev));
            }
            Action::SetWaiting { value } => self.waiting = value,
            Action::SetWcBroken { value } => self.wc_broken = value,
            Action::SetMessage { category, text, seconds, detail } => {
                let secs = seconds.unwrap_or(MESSAGE_DEFAULT_S);
                self.message = Some(OperationalMessage { category, text, detail, until: now.epoch_ms + (secs * 1000.0) as i64 });
            }
            Action::ClearMessage => self.message = None,
            Action::SetPinnedScreen { value } => {
                self.pinned_screen = value;
                self.active = None;
            }
            Action::SetSource { value } => {
                let had_route = self.sim.route.is_some();
                self.source = value;
                self.request_manual = false;
                if value == DataSource::Hybrid {
                    self.running = false;
                    self.sim.route = None;
                    self.route_key = None;
                    self.sim.phase = SimPhase::Idle;
                    self.route_status = RouteStatus::Idle;
                    self.connections.clear();
                    self.connections_delay.clear();
                    self.pinned_screen = None;
                    self.feed_updated_at = None;
                    self.gps_anchor = None;
                } else if !had_route {
                    if let Some(t) = self.last_sim_train.clone() {
                        self.load_route(&t.number, t.variant_id.as_deref(), data);
                    }
                }
            }
            Action::SetGpsPredict { value } => self.gps_predict = value,
            Action::SetPanelFade { value } => self.panel_fade = value,
            Action::SetLiveDelay { value } => {
                self.live_delay = value;
                self.live_delay_est = None;
            }
            Action::SetRandomRequest { percent } => {
                self.random_percent = percent.filter(|p| *p > 0.0);
                self.random_plan = None;
            }
            Action::SetWsUrl { value } => {
                let v = value.trim();
                self.ws_url = if v.is_empty() { DEFAULT_WS_URL.into() } else { v.into() };
                self.ws_status = WsStatus::Disconnected;
                fx.push(Effect::ReconnectFeed(self.ws_url.clone()));
            }
            Action::Skip => {
                if self.sim.route.is_some() {
                    self.sim = skip_to_next(&self.sim);
                }
            }
            Action::JumpToStation { index } => self.jump_to_station(index),
            Action::ForceDepart => self.force_depart(),
            Action::PlayZastavime => {
                if let Some(req) = self.zastavime_request() {
                    fx.push(Effect::Announce(req));
                }
            }
            Action::SetTimeSource { value } => self.time_source = value,
            Action::SetCustomTime { day_sec } => {
                let pc = now.day_sec - self.clock_offset_s();
                self.custom_offset_s = wrap_day_diff(day_sec - pc);
                self.time_source = TimeSource::Custom;
            }
            Action::PlayOperative { kind, reason, label } => {
                let route = self.sim.route.as_ref();
                fx.push(Effect::Announce(AnnounceRequest {
                    sr70: route.and_then(|r| r.stops.get(self.sim.current)).map(|s| s.sr70.clone()).unwrap_or_default(),
                    station_name: label,
                    category: route.map(|r| r.category.clone()).unwrap_or_default(),
                    train_number: route.map(|r| r.number.clone()).unwrap_or_default(),
                    variant_id: route.map(|r| r.variant_id.clone()).unwrap_or_default(),
                    operative: Some(OperativeAnnounce { kind, reason }),
                }));
            }
        }
        fx
    }

    /// Posun času jízdy proti PC podle zvoleného zdroje.
    pub fn clock_offset_s(&self) -> f64 {
        match self.time_source {
            TimeSource::Pc => 0.0,
            TimeSource::Custom => self.custom_offset_s,
            TimeSource::Game => self.game_offset_s.unwrap_or(self.custom_offset_s),
        }
    }

    /// Čas pro jízdu: PC čas posunutý podle zdroje času (epoch ms zůstává z PC – časovače).
    pub fn adjust_now(&self, pc: Now) -> Now {
        let off = self.clock_offset_s();
        if off == 0.0 {
            return pc;
        }
        Now { epoch_ms: pc.epoch_ms, day_sec: (pc.day_sec + off).rem_euclid(86_400.0) }
    }

    /// Čas dne ze hry (RailDriver). `now` je už posunutý čas jízdy.
    pub fn apply_game_time(&mut self, game_day_sec: f64, now: Now) {
        let pc = now.day_sec - self.clock_offset_s();
        self.game_offset_s = Some(wrap_day_diff(game_day_sec - pc));
        self.game_time_at = Some(now.epoch_ms);
    }

    /// Hlášení „zastavíme“ lze pustit jen při jízdě k zastávce na znamení.
    pub fn zastavime_request(&self) -> Option<AnnounceRequest> {
        let route = self.sim.route.as_ref()?;
        if self.sim.phase != SimPhase::EnRoute || !is_request_stop(&self.sim, self.sim.current) {
            return None;
        }
        let stop = route.stops.get(self.sim.current)?;
        Some(AnnounceRequest {
            sr70: stop.sr70.clone(),
            station_name: stop.name.clone(),
            category: route.category.clone(),
            train_number: route.number.clone(),
            variant_id: route.variant_id.clone(),
            operative: None,
        })
    }

    /// Automatické hlášení po stisku signalizace – jen hrana false→true, jednou na stanici.
    pub fn auto_announce_effect(&mut self, prev_pressed: bool) -> Option<Effect> {
        let req = self.zastavime_request()?;
        let route = self.sim.route.as_ref()?;
        let key = format!("{}|{}", self.route_key.clone().unwrap_or_else(|| route.number.clone()), self.sim.current);
        if !crate::announce::should_auto_announce(prev_pressed, self.sim.request_pressed, &key, &self.auto_announced) {
            return None;
        }
        self.auto_announced.insert(key);
        Some(Effect::Announce(req))
    }

    /// Rovnoměrné náhodné číslo 0..1 (xorshift, semínko z hodin).
    fn next_random(&mut self) -> f64 {
        if self.random_rng == 0 {
            let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos() as u64).unwrap_or(0x9E37_79B9);
            self.random_rng = t | 1;
        }
        let mut x = self.random_rng;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.random_rng = x;
        (x >> 11) as f64 / (1u64 << 53) as f64
    }

    /// Náhodný cestující. Na každém úseku k zastávce na znamení se jednou hodí kostkou 1 ku N;
    /// když padne, signalizace se zmáčkne v 15–65 % jízdní doby úseku (nebo 2 km před zastávkou)
    /// a pustí se hlášení „zastavíme“, jako by zmáčkl cestující.
    pub fn tick_random_request(&mut self) -> Option<Effect> {
        let chance = self.random_percent?;
        if self.sim.phase != SimPhase::EnRoute || !is_request_stop(&self.sim, self.sim.current) {
            return None;
        }
        let route = self.sim.route.clone()?;
        let i = self.sim.current;
        let (prev, stop) = (route.stops.get(i.checked_sub(1)?)?, route.stops.get(i)?);
        let key = self.random_segment_key()?;
        if self.random_plan.as_ref().map(|p| p.0.as_str()) != Some(key.as_str()) {
            let hit = !self.sim.request_pressed && self.next_random() * 100.0 < chance;
            let target = hit.then(|| {
                let dur = match (stop.arr_sec, prev.dep_sec) {
                    (Some(a), Some(d)) if a > d => a - d,
                    _ => 180.0,
                };
                self.sim.clock + dur * (0.15 + 0.5 * self.next_random())
            });
            self.random_plan = Some((key, target));
        }
        let target = self.random_plan.as_ref()?.1?;
        let due = wrap_day_diff(self.sim.clock - target) >= 0.0 || stop.cum_km - self.sim.position_km <= 2.0;
        if !due {
            return None;
        }
        if let Some(p) = self.random_plan.as_mut() {
            p.1 = None;
        }
        if self.sim.request_pressed {
            return None;
        }
        self.sim.request_pressed = true;
        self.random_pressed = self.random_plan.as_ref().map(|p| p.0.clone());
        self.request_manual = self.source == DataSource::Hybrid;
        self.auto_announce_effect(false)
    }

    /// Klíč aktuálního úseku pro náhodného cestujícího (vlak + index příští zastávky).
    fn random_segment_key(&self) -> Option<String> {
        let route = self.sim.route.as_ref()?;
        Some(format!("{}|{}", self.route_key.clone().unwrap_or_else(|| route.number.clone()), self.sim.current))
    }

    /// Signalizaci na tomto úseku zmáčkl náhodný cestující (ne uživatel ani VAVIS.exe).
    pub fn request_random(&self) -> bool {
        self.sim.request_pressed && self.random_pressed.is_some() && self.random_pressed == self.random_segment_key()
    }

    fn jump_to_station(&mut self, index: usize) {
        let Some(route) = self.sim.route.as_ref() else { return };
        let Some(stop) = route.stops.get(index).cloned() else { return };
        let len = route.stops.len();
        let delay = self.sim.delay_min;
        if index == 0 {
            let dep = stop.dep_sec.or(stop.arr_sec).unwrap_or(0.0);
            self.sim.phase = SimPhase::AtOrigin;
            self.sim.current = 0;
            self.sim.position_km = 0.0;
            self.sim.speed_kmh = 0.0;
            self.sim.clock = dep - 60.0 + delay * 60.0;
            self.sim.depart_at = Some(dep + delay * 60.0);
            self.sim.akt.clear();
        } else {
            let clock = stop.arr_sec.unwrap_or(self.sim.clock) + delay * 60.0;
            let is_final = index + 1 >= len;
            self.sim.phase = if is_final { SimPhase::AtFinal } else { SimPhase::AtStation };
            self.sim.current = index;
            self.sim.position_km = stop.cum_km;
            self.sim.speed_kmh = 0.0;
            self.sim.clock = clock;
            self.sim.depart_at = if is_final { None } else { Some(clock + (stop.dep_sec.unwrap_or(clock + 60.0) - clock).max(45.0)) };
            self.sim.akt = BTreeMap::from([(index, AktTimes { arr: Some(clock), dep: None })]);
            self.sim.request_override = None;
            self.sim.request_pressed = false;
        }
        self.gps_anchor = None;
    }

    fn force_depart(&mut self) {
        if !matches!(self.sim.phase, SimPhase::AtOrigin | SimPhase::AtStation) {
            return;
        }
        let Some(route) = self.sim.route.as_ref() else { return };
        let stop = route.stops[self.sim.current].clone();
        let len = route.stops.len();
        let i = self.sim.current;
        let current = i + 1;
        self.sim.phase = SimPhase::EnRoute;
        self.sim.current = current;
        self.sim.position_km = stop.cum_km;
        self.sim.depart_at = None;
        if let Some(d) = stop.dep_sec {
            self.sim.delay_min = (self.sim.clock - d) / 60.0;
        }
        self.sim.akt.entry(i).or_default().dep = Some(self.sim.clock);
        self.sim.request_override = None;
        self.sim.request_pressed = false;
        self.gps_anchor = Some(make_gps_anchor(
            anchor_key_of(self.route_key.as_deref(), SimPhase::EnRoute, current),
            stop.cum_km,
            anchor_next_idx(SimPhase::EnRoute, current, len),
            self.live.as_ref(),
        ));
    }

    pub fn set_connections(&mut self, index: usize, list: Vec<Connection>, delay_min: i64) {
        self.connections.insert(index, list);
        self.connections_delay.insert(index, delay_min);
    }

    /// Dopočítá přípoje pro prioritní stanici (pravidlo z `useVavisEngine.ts`).
    pub fn refresh_connections(&mut self, data: &VavisData) {
        let Some(idx) = connection_station_index(self) else { return };
        let delay_rounded = self.sim.delay_min.round() as i64;
        let has_list = self.connections.contains_key(&idx);
        if has_list && self.connections_delay.get(&idx).is_some_and(|d| (d - delay_rounded).abs() < 3) {
            return;
        }
        let route = self.sim.route.as_ref().unwrap();
        let stop = &route.stops[idx];
        let arr = connection_arrival_sec(self, idx);
        let list = data.get_connections(&stop.sr70, arr, Some(&route.number));
        self.set_connections(idx, list, delay_rounded);
    }

    /// Simulační krok (zdroj „sim“).
    pub fn tick(&mut self, dt_real_s: f64, now: Now) {
        if self.source != DataSource::Sim {
            return;
        }
        self.expire_message(now);
        if !self.running || self.sim.route.is_none() || matches!(self.sim.phase, SimPhase::Idle | SimPhase::AtFinal) {
            return;
        }
        let mut remaining = dt_real_s * self.time_scale;
        while remaining > 0.0 && self.sim.phase != SimPhase::AtFinal {
            let dt = remaining.min(1.0);
            self.sim = step_sim(&self.sim, dt);
            remaining -= dt;
        }
    }

    /// Rotace: o jednu obrazovku v aktuálním seznamu.
    pub fn rotate(&mut self, now: Now) {
        let screens = get_screens(self, now.epoch_ms);
        if screens.is_empty() {
            return;
        }
        let cur = active_screen(self, now.epoch_ms).map(|a| ScreenSelection { kind: a.kind, page: a.page });
        let idx = match_screen(&screens, cur.as_ref());
        let next = if idx < 0 { 0 } else { (idx as usize + 1) % screens.len() };
        let kind = screens[next];
        self.active = Some(ScreenSelection { kind, page: if kind == ScreenKind::Connections { conn_ordinal(&screens, next) } else { 0 } });
        self.screen_tick += 1;
    }

    fn screen_key(&self, now: Now) -> String {
        match active_screen(self, now.epoch_ms) {
            // jen druh a stránka (a vlak): stejná obrazovka po příjezdu/odjezdu běží dál – bez probliknutí a bez resetu scrollu
            Some(a) => format!("{:?}:{}:{}", a.kind, a.page, self.route_key.as_deref().unwrap_or("")),
            None => String::new(),
        }
    }

    /// Smyčka rotace obrazovek (z `useVavisEngine.ts`): nová obrazovka dostane celý slot.
    pub fn tick_screens(&mut self, dt_ms: f64, now: Now) {
        if self.route_status != RouteStatus::Ready || self.sim.phase == SimPhase::Idle {
            return;
        }
        let key = self.screen_key(now);
        if key != self.last_screen_key {
            self.last_screen_key = key;
            self.rotate_acc_ms = 0.0;
            self.active_since_ms = now.epoch_ms;
            return;
        }
        self.rotate_acc_ms += dt_ms;
        if let Some(a) = active_screen(self, now.epoch_ms) {
            if self.rotate_acc_ms >= a.duration {
                self.rotate_acc_ms = 0.0;
                self.rotate(now);
                self.last_screen_key = self.screen_key(now);
                self.active_since_ms = now.epoch_ms;
            }
        }
    }

    /// Telemetrie z RailDriver DLL – poloha jako posun od kotvy.
    pub fn apply_telemetry(&mut self, t: LiveTelemetry, stale: bool) {
        if self.sim.route.is_none() || self.sim.phase == SimPhase::Idle {
            self.live = Some(t);
            self.live_stale = stale;
            return;
        }
        let stops = self.sim.route.as_ref().unwrap().stops.clone();
        let key = anchor_key_of(self.route_key.as_deref(), self.sim.phase, self.sim.current);
        let resumed = self.live_stale || self.live.as_ref().is_some_and(|l| t.ts - l.ts > GPS_HOLD_MS);
        let mut anchor = match &self.gps_anchor {
            Some(a) if !resumed && a.key == key => a.clone(),
            _ => make_gps_anchor(key, self.sim.position_km, anchor_next_idx(self.sim.phase, self.sim.current, stops.len()), Some(&t)),
        };
        if (anchor.lat.is_none() || anchor.lon.is_none()) && t.lat.is_some() && t.lon.is_some() {
            anchor.lat = t.lat;
            anchor.lon = t.lon;
        }
        let speed = t.speed_kmh.unwrap_or(0.0);
        if self.sim.phase != SimPhase::EnRoute {
            if !anchor.stopped && speed < GPS_STOP_SPEED {
                anchor.stopped = true;
            }
            let flip = if anchor.fast_since.is_none() { speed > GPS_DEPART_SPEED } else { speed <= GPS_DEPART_SPEED };
            if flip {
                anchor.fast_since = if speed > GPS_DEPART_SPEED { Some(t.ts) } else { None };
            }
        }
        if self.sim.phase == SimPhase::EnRoute {
            let next = &stops[self.sim.current];
            let prev = if self.sim.current > 0 { &stops[self.sim.current - 1] } else { next };
            let prog = t.lat.zip(t.lon).and_then(|(la, lo)| anchor_progress(&anchor, la, lo, &stops));
            if let Some(p) = prog {
                self.sim.position_km = clamp(p.position_km, prev.cum_km, next.cum_km);
            } else if speed > 0.0 {
                if let Some(l) = &self.live {
                    let dt = clamp((t.ts - l.ts) as f64 / 1000.0, 0.0, 5.0);
                    self.sim.position_km = clamp(self.sim.position_km + speed * dt / 3600.0, prev.cum_km, next.cum_km);
                }
            }
        } else {
            self.sim.position_km = stops.get(self.sim.current).map(|s| s.cum_km).unwrap_or(self.sim.position_km);
        }
        self.gps_anchor = Some(anchor);
        self.live = Some(t);
        self.live_stale = stale;
    }

    /// Zpracování XML feedu z VAVIS.exe.
    pub fn apply_feed(&mut self, feed: &ParsedFeed, meta: &StationMetaMap, now: Now) -> Vec<Effect> {
        self.expire_message(now);
        if feed.status == FeedStatus::NoTrainSelected || feed.route.is_empty() {
            self.sim.route = None;
            self.route_key = None;
            self.sim.phase = SimPhase::Idle;
            self.route_status = RouteStatus::Idle;
            self.route_error = None;
            self.sim.clock = now.day_sec;
            self.sim.speed_kmh = 0.0;
            self.sim.position_km = 0.0;
            self.connections.clear();
            self.connections_delay.clear();
            self.sim.request_override = None;
            self.sim.request_pressed = false;
            self.request_manual = false;
            self.gps_anchor = None;
            self.feed_updated_at = Some(now.epoch_ms);
            return Vec::new();
        }
        let built = build_route_from_feed(feed, meta);
        let route_changed = self.route_key.as_deref() != Some(built.key.as_str());
        if route_changed {
            self.auto_announced.clear();
            self.connections.clear();
            self.connections_delay.clear();
            self.active = None;
            self.sim.route = Some(built.route.clone());
        }
        let stops = self.sim.route.as_ref().unwrap().stops.clone();
        let i = built.current_index.min(stops.len() - 1);
        let mut akt = if route_changed { BTreeMap::new() } else { self.sim.akt.clone() };
        let mut delay_min = if route_changed { 0.0 } else { self.sim.delay_min };
        let nowd = now.day_sec;

        match built.phase {
            SimPhase::AtOrigin => {
                if let Some(dep) = stops[0].dep_sec.or(stops[0].arr_sec) {
                    if nowd > dep {
                        delay_min = delay_min.max((nowd - dep) / 60.0);
                    }
                }
            }
            SimPhase::AtStation | SimPhase::AtFinal => {
                let new_arrival = !route_changed && (self.sim.phase != built.phase || self.sim.current != i);
                if akt.get(&i).and_then(|a| a.arr).is_none() || new_arrival {
                    akt.entry(i).or_default().arr = Some(nowd);
                }
                if new_arrival {
                    if let Some(a) = stops[i].arr_sec {
                        delay_min = (nowd - a) / 60.0;
                    }
                }
            }
            _ => {
                if !route_changed && i >= 1 {
                    let p = i - 1;
                    if matches!(self.sim.phase, SimPhase::AtStation | SimPhase::AtOrigin) && self.sim.current == p {
                        akt.entry(p).or_default().dep = Some(nowd);
                        if let Some(d) = stops[p].dep_sec {
                            delay_min = (nowd - d) / 60.0;
                        }
                    }
                }
            }
        }

        let ctx_changed = route_changed || self.sim.phase != built.phase || self.sim.current != i;
        let station_km = if built.phase == SimPhase::EnRoute { if i >= 1 { stops[i - 1].cum_km } else { 0.0 } } else { stops[i].cum_km };
        let anchor_key = anchor_key_of(Some(&built.key), built.phase, i);
        let keep_anchor = !ctx_changed && self.gps_anchor.as_ref().is_some_and(|a| a.key == anchor_key);
        if !keep_anchor {
            self.gps_anchor = Some(make_gps_anchor(anchor_key, station_km, anchor_next_idx(built.phase, i, stops.len()), self.live.as_ref()));
        }

        let was_pressed = self.sim.request_pressed;
        self.route_key = Some(built.key);
        self.route_status = RouteStatus::Ready;
        self.route_error = None;
        self.sim.phase = built.phase;
        self.sim.current = i;
        self.sim.clock = nowd;
        self.sim.akt = akt;
        self.sim.delay_min = delay_min;
        self.sim.depart_at = None;
        if ctx_changed {
            self.sim.position_km = station_km;
        }
        self.sim.request_override = Some(feed.request);
        if ctx_changed {
            self.request_manual = false;
        }
        self.sim.request_pressed = feed.request_pressed || self.request_manual;
        self.feed_updated_at = Some(now.epoch_ms);
        let mut fx = Vec::new();
        fx.extend(self.auto_announce_effect(was_pressed));
        fx
    }

    /// Průběžný odhad zpoždění mezi stanicemi (jen s živou polohou z GPS). Podle jízdního řádu
    /// se spočítá, kdy měl vlak být v aktuálním místě úseku (lineárně mezi odjezdem a příjezdem);
    /// zpoždění = teď − tento čas. Hodnota se vyhladí a na panelu se mění nejvýš jednou za 30 s
    /// a jen o celou minutu. Na začátku a konci úseku (10 %) se neodhaduje, ve stanici platí přesný čas.
    pub fn update_live_delay(&mut self, dt_real_s: f64, now: Now) {
        let fresh_gps = !self.live_stale && self.live.as_ref().is_some_and(|l| now.epoch_ms - l.ts < GPS_HOLD_MS);
        if !self.live_delay || self.source != DataSource::Hybrid || self.sim.phase != SimPhase::EnRoute || !fresh_gps {
            return;
        }
        let Some(route) = self.sim.route.as_ref() else { return };
        let i = self.sim.current;
        let (Some(prev), Some(next)) = (i.checked_sub(1).and_then(|p| route.stops.get(p)), route.stops.get(i)) else { return };
        let (Some(dep), Some(arr)) = (prev.dep_sec.or(prev.arr_sec), next.arr_sec.or(next.dep_sec)) else { return };
        let (len, dur) = (next.cum_km - prev.cum_km, wrap_day_diff(arr - dep));
        if len <= 0.0 || dur <= 0.0 {
            return;
        }
        let f = (self.sim.position_km - prev.cum_km) / len;
        if !(LIVE_DELAY_EDGE..=1.0 - LIVE_DELAY_EDGE).contains(&f) {
            return;
        }
        let raw = wrap_day_diff(now.day_sec - (dep + f * dur)) / 60.0;
        let key = format!("{}|{}", self.route_key.clone().unwrap_or_default(), i);
        let est = match &self.live_delay_est {
            Some((k, e)) if *k == key => {
                let a = dt_real_s / (LIVE_DELAY_TAU_S + dt_real_s);
                e + a * (raw - e)
            }
            _ => raw,
        };
        self.live_delay_est = Some((key, est));
        let shown = est.max(0.0);
        if (shown.round() - self.sim.delay_min.round()).abs() >= 1.0 && now.epoch_ms - self.live_delay_at >= LIVE_DELAY_STEP_MS {
            self.sim.delay_min = shown;
            self.live_delay_at = now.epoch_ms;
        }
    }

    /// Hybridní režim: feed (čerstvý) / GPS / jízdní řád.
    pub fn tick_hybrid(&mut self, dt_real_s: f64, now: Now) {
        if self.sim.route.is_none() || self.sim.phase == SimPhase::Idle {
            return;
        }
        self.expire_message(now);
        self.update_live_delay(dt_real_s, now);
        let feed_fresh = self.feed_updated_at.is_some_and(|f| now.epoch_ms - f < FEED_HOLD_MS);
        let dll_fresh = self.live.as_ref().is_some_and(|l| now.epoch_ms - l.ts < GPS_HOLD_MS);
        let route = self.sim.route.clone().unwrap();
        if feed_fresh {
            let live_speed = if dll_fresh { self.live.as_ref().unwrap().speed_kmh } else { None };
            let est = live_speed.unwrap_or_else(|| timetable_speed_kmh(&route, self.sim.current, self.sim.phase));
            self.sim.clock = now.day_sec;
            if (self.sim.speed_kmh - est).abs() > 0.5 {
                self.sim.speed_kmh = est;
            }
            return;
        }
        if dll_fresh {
            let live = self.live.clone().unwrap();
            if !self.gps_predict {
                let est = live.speed_kmh.unwrap_or_else(|| timetable_speed_kmh(&route, self.sim.current, self.sim.phase));
                self.sim.clock = now.day_sec;
                if (self.sim.speed_kmh - est).abs() > 0.5 {
                    self.sim.speed_kmh = est;
                }
                self.live_stale = false;
                return;
            }
            let next = step_live(&self.sim, &live, now.day_sec, self.gps_anchor.as_ref());
            let speed = live.speed_kmh.unwrap_or_else(|| timetable_speed_kmh(&route, next.current, next.phase));
            let ctx = next.phase != self.sim.phase || next.current != self.sim.current;
            self.sim = next;
            self.sim.speed_kmh = speed;
            self.live_stale = false;
            if ctx {
                self.gps_anchor = Some(make_gps_anchor(
                    anchor_key_of(self.route_key.as_deref(), self.sim.phase, self.sim.current),
                    self.sim.position_km,
                    anchor_next_idx(self.sim.phase, self.sim.current, route.stops.len()),
                    Some(&live),
                ));
            }
            return;
        }
        let mode = self.sim.mode;
        let mut st = self.sim.clone();
        st.mode = SimMode::Auto;
        st.clock = now.day_sec;
        let mut remaining = dt_real_s.min(1.0);
        while remaining > 0.0 && st.phase != SimPhase::AtFinal {
            let dt = remaining.min(1.0);
            st = step_sim(&st, dt);
            remaining -= dt;
        }
        st.mode = mode;
        self.sim = st;
        let _ = self.stops_len();
    }
}
