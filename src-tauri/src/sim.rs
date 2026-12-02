//! Simulační engine vlaku (port `vavis2.3/src/lib/vavis/sim.ts`) – čisté funkce.
use crate::format::{brake_distance_km, clamp, haversine_km, interpolate_gps, move_toward};
use crate::model::{LiveTelemetry, RouteStop, SimPhase, TrainRoute};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub const A_ACC: f64 = 0.5;
pub const A_BRAKE: f64 = 0.6;
pub const MIN_DWELL: f64 = 45.0;
pub const APPROACH_KM: f64 = 12.0;

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Default)]
pub struct AktTimes {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub arr: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dep: Option<f64>,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum SimMode {
    #[default]
    Auto,
    Manual,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SimState {
    pub route: Option<TrainRoute>,
    pub phase: SimPhase,
    pub clock: f64,
    pub position_km: f64,
    pub speed_kmh: f64,
    pub current: usize,
    pub depart_at: Option<f64>,
    pub delay_min: f64,
    pub akt: BTreeMap<usize, AktTimes>,
    pub mode: SimMode,
    pub catch_up: bool,
    pub manual_speed: f64,
    pub request_override: Option<bool>,
    pub request_pressed: bool,
}

/// Předvolby, které se při nové jízdě zachovají.
#[derive(Clone, Copy, Debug)]
pub struct SimPrefs {
    pub mode: SimMode,
    pub catch_up: bool,
    pub manual_speed: f64,
}

pub fn initial_sim_state() -> SimState {
    SimState {
        route: None,
        phase: SimPhase::Idle,
        clock: 0.0,
        position_km: 0.0,
        speed_kmh: 0.0,
        current: 0,
        depart_at: None,
        delay_min: 0.0,
        akt: BTreeMap::new(),
        mode: SimMode::Auto,
        catch_up: false,
        manual_speed: 0.0,
        request_override: None,
        request_pressed: false,
    }
}

/// Nová jízda: vlak stojí ve výchozí stanici 2 minuty před plánovaným odjezdem (+ zpoždění).
pub fn start_journey(route: TrainRoute, delay_min: f64, prev: Option<SimPrefs>) -> SimState {
    let first = &route.stops[0];
    let dep = first.dep_sec.or(first.arr_sec).unwrap_or(0.0);
    let mut s = initial_sim_state();
    if let Some(p) = prev {
        s.mode = p.mode;
        s.catch_up = p.catch_up;
        s.manual_speed = p.manual_speed;
    }
    s.route = Some(route);
    s.phase = SimPhase::AtOrigin;
    s.clock = dep - 120.0 + delay_min * 60.0;
    s.depart_at = Some(dep + delay_min * 60.0);
    s.delay_min = delay_min;
    s
}

fn stops(s: &SimState) -> &[RouteStop] {
    s.route.as_ref().map(|r| r.stops.as_slice()).unwrap_or(&[])
}

pub fn is_request_stop(s: &SimState, index: usize) -> bool {
    match stops(s).get(index) {
        Some(stop) => s.request_override.unwrap_or(stop.request),
        None => false,
    }
}

pub fn will_stop_at(s: &SimState, index: usize) -> bool {
    if s.route.is_none() || index + 1 >= stops(s).len() {
        return true;
    }
    !(is_request_stop(s, index) && !s.request_pressed)
}

pub fn segment_vmax(s: &SimState, index: usize) -> f64 {
    let st = stops(s);
    let (from, to) = (&st[index - 1], &st[index]);
    let dur = match (to.arr_sec, from.dep_sec) {
        (Some(a), Some(d)) => a - d,
        _ => 0.0,
    };
    let dist = to.cum_km - from.cum_km;
    if dur <= 0.0 || dist <= 0.0 {
        return 120.0;
    }
    clamp(dist / (dur / 3600.0) * 1.35, 60.0, 160.0)
}

pub fn required_speed_kmh(distance_km: f64, time_left_s: f64) -> f64 {
    if time_left_s <= 0.0 {
        return f64::INFINITY;
    }
    let d = distance_km * 1000.0;
    let k = 1.0 / (2.0 * A_ACC) + 1.0 / (2.0 * A_BRAKE);
    let disc = time_left_s * time_left_s - 4.0 * k * d;
    if disc <= 0.0 {
        return f64::INFINITY;
    }
    let v = (time_left_s - disc.sqrt()) / (2.0 * k);
    v * 3.6 / 0.97
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct GpsPoint {
    pub lat: f64,
    pub lon: f64,
}

pub fn current_gps(s: &SimState) -> Option<GpsPoint> {
    let st = stops(s);
    let cur = st.get(s.current)?;
    if s.phase != SimPhase::EnRoute {
        return Some(GpsPoint { lat: cur.lat?, lon: cur.lon? });
    }
    let prev = if s.current > 0 { &st[s.current - 1] } else { cur };
    let f = (s.position_km - prev.cum_km) / (cur.cum_km - prev.cum_km).max(0.001);
    interpolate_gps(prev, cur, f).map(|(lat, lon)| GpsPoint { lat, lon })
}

fn arrive(s: &SimState, index: usize, clock: f64) -> SimState {
    let st = stops(s);
    let stop = &st[index];
    let planned = match (stop.dep_sec, stop.arr_sec) {
        (Some(d), Some(a)) => (d - a).max(MIN_DWELL),
        _ => MIN_DWELL,
    };
    let mut dwell = planned;
    if s.mode == SimMode::Auto && s.catch_up {
        if let Some(d) = stop.dep_sec {
            dwell = clamp(d - clock, 30.0, planned);
        }
    }
    let is_final = index + 1 >= st.len();
    let mut n = s.clone();
    n.phase = if is_final { SimPhase::AtFinal } else { SimPhase::AtStation };
    n.clock = clock;
    n.position_km = stop.cum_km;
    n.speed_kmh = 0.0;
    n.current = index;
    n.depart_at = if is_final { None } else { Some(clock + dwell) };
    n.delay_min = stop.arr_sec.map(|a| (clock - a) / 60.0).unwrap_or(s.delay_min);
    n.akt.entry(index).or_default().arr = Some(clock);
    n.request_override = None;
    n.request_pressed = false;
    n
}

fn depart(s: &SimState, clock: f64) -> SimState {
    let i = s.current;
    let stop = &stops(s)[i];
    let mut n = s.clone();
    n.phase = SimPhase::EnRoute;
    n.clock = clock;
    n.current = i + 1;
    n.depart_at = None;
    n.delay_min = stop.dep_sec.map(|d| (clock - d) / 60.0).unwrap_or(s.delay_min);
    n.akt.entry(i).or_default().dep = Some(clock);
    n.request_override = None;
    n.request_pressed = false;
    n
}

fn pass_through(s: &SimState, clock: f64, at: f64) -> SimState {
    let mut n = s.clone();
    n.clock = clock;
    n.akt.insert(s.current, AktTimes { arr: Some(at), dep: Some(at) });
    n.current = s.current + 1;
    n
}

/// Jeden fyzikální krok (dt_sim v sekundách, max 1 s).
pub fn step_sim(s: &SimState, dt_sim: f64) -> SimState {
    if s.route.is_none() || matches!(s.phase, SimPhase::Idle | SimPhase::AtFinal) {
        return s.clone();
    }
    let dt = dt_sim.min(1.0);
    let st = stops(s);

    if matches!(s.phase, SimPhase::AtOrigin | SimPhase::AtStation) {
        if let Some(d) = s.depart_at {
            if s.clock >= d && (s.mode == SimMode::Auto || s.manual_speed > 0.0) {
                return depart(s, s.clock);
            }
        }
        let mut n = s.clone();
        n.speed_kmh = 0.0;
        n.clock += dt;
        return n;
    }

    let next = &st[s.current];
    let remaining = next.cum_km - s.position_km;
    let will_stop = will_stop_at(s, s.current);
    let vmax = segment_vmax(s, s.current);

    let mut target = if s.mode == SimMode::Manual {
        s.manual_speed
    } else {
        let arr_target = next.arr_sec.unwrap_or(s.clock + 600.0) + if s.catch_up { 20.0 } else { s.delay_min * 60.0 };
        let v = required_speed_kmh(remaining, arr_target - s.clock);
        if v.is_finite() { clamp(v, 25.0, vmax) } else { vmax }
    };
    if will_stop && remaining <= brake_distance_km(s.speed_kmh, A_BRAKE).max(0.015) {
        if s.speed_kmh <= 3.0 {
            return arrive(s, s.current, s.clock + dt);
        }
        target = 0.0;
    }

    let rate = if target > s.speed_kmh { A_ACC } else { A_BRAKE } * dt * 3.6;
    let speed = clamp(move_toward(s.speed_kmh, target, rate), 0.0, 220.0);
    let position = s.position_km + speed * dt / 3600.0;
    let clock = s.clock + dt;

    if position >= next.cum_km {
        if will_stop {
            return arrive(s, s.current, clock);
        }
        let mut n = pass_through(s, clock, clock);
        n.position_km = next.cum_km;
        n.speed_kmh = speed;
        n.request_override = None;
        n.request_pressed = false;
        return n;
    }
    let mut n = s.clone();
    n.speed_kmh = speed;
    n.position_km = position;
    n.clock = clock;
    n
}

/// Skok na příští stanici.
pub fn skip_to_next(s: &SimState) -> SimState {
    if s.route.is_none() || matches!(s.phase, SimPhase::Idle | SimPhase::AtFinal) {
        return s.clone();
    }
    if matches!(s.phase, SimPhase::AtOrigin | SimPhase::AtStation) {
        let clock = s.depart_at.map(|d| s.clock.max(d)).unwrap_or(s.clock);
        return skip_to_next(&depart(s, clock));
    }
    let next = &stops(s)[s.current];
    if !will_stop_at(s, s.current) {
        let mut n = pass_through(s, s.clock.max(next.arr_sec.unwrap_or(s.clock)), s.clock);
        n.position_km = next.cum_km;
        n.speed_kmh = s.speed_kmh.max(60.0);
        return n;
    }
    let auto_clock = if s.mode == SimMode::Auto {
        s.clock.max(next.arr_sec.unwrap_or(s.clock) + if s.catch_up { 0.0 } else { s.delay_min * 60.0 })
    } else {
        s.clock
    };
    arrive(s, s.current, auto_clock)
}

/// Ruční nastavení zpoždění: posune hodiny vůči jízdnímu řádu.
pub fn set_delay(s: &SimState, delay_min: f64) -> SimState {
    let delta = (delay_min - s.delay_min) * 60.0;
    let mut n = s.clone();
    n.clock += delta;
    n.depart_at = s.depart_at.map(|d| d + delta);
    n.delay_min = delay_min;
    n
}

/* ------------------------------ Živý režim (DLL) ------------------------------ */

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GpsAnchor {
    pub key: String,
    pub km: f64,
    pub lat: Option<f64>,
    pub lon: Option<f64>,
    pub next_idx: usize,
    pub stopped: bool,
    pub fast_since: Option<i64>,
}

pub fn anchor_next_idx(phase: SimPhase, current: usize, stop_count: usize) -> usize {
    if phase == SimPhase::EnRoute {
        return current;
    }
    (current + 1).min(stop_count.saturating_sub(1))
}

pub fn make_gps_anchor(key: String, km: f64, next_idx: usize, t: Option<&LiveTelemetry>) -> GpsAnchor {
    GpsAnchor {
        key,
        km,
        next_idx,
        lat: t.and_then(|t| t.lat),
        lon: t.and_then(|t| t.lon),
        stopped: t.and_then(|t| t.speed_kmh).unwrap_or(0.0) < GPS_STOP_SPEED,
        fast_since: None,
    }
}

pub const GPS_DEAD_ZONE_KM: f64 = 0.03;
pub const GPS_STOP_SPEED: f64 = 0.5;
pub const GPS_DEPART_SPEED: f64 = 10.0;
pub const GPS_DEPART_KM: f64 = 0.5;
pub const GPS_DEPART_CONFIRM_MS: i64 = 1500;
pub const GPS_ARRIVE_KM: f64 = 0.1;
pub const GPS_ARRIVE_D_KM: f64 = 0.2;
pub const GPS_ARRIVE_STOP_D_KM: f64 = 0.5;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct AnchorProgress {
    pub position_km: f64,
    pub d_km: Option<f64>,
}

pub fn anchor_progress(anchor: &GpsAnchor, lat: f64, lon: f64, stops: &[RouteStop]) -> Option<AnchorProgress> {
    let (alat, alon) = (anchor.lat?, anchor.lon?);
    let next = stops.get(anchor.next_idx);
    let ngps = next.and_then(|n| n.lat.zip(n.lon));
    let d_km = ngps.map(|(a, b)| haversine_km(lat, lon, a, b));
    let moved = haversine_km(alat, alon, lat, lon);
    if moved < GPS_DEAD_ZONE_KM {
        return Some(AnchorProgress { position_km: anchor.km, d_km });
    }
    let seg = next.map(|n| n.cum_km - anchor.km).unwrap_or(0.0);
    let mut delta = match (ngps, d_km) {
        (Some((nlat, nlon)), Some(d)) if seg > 0.0 => {
            let d0 = haversine_km(alat, alon, nlat, nlon);
            let scale = if d0 > 0.3 { clamp(seg / d0, 0.2, 5.0) } else { 1.0 };
            (d0 - d) * scale
        }
        _ => moved,
    };
    if delta.abs() < GPS_DEAD_ZONE_KM {
        delta = 0.0;
    }
    Some(AnchorProgress { position_km: anchor.km + delta, d_km })
}

pub fn moved_from_anchor_km(anchor: Option<&GpsAnchor>, t: &LiveTelemetry) -> f64 {
    match (anchor.and_then(|a| a.lat.zip(a.lon)), t.lat.zip(t.lon)) {
        (Some((a, b)), Some((c, d))) => haversine_km(a, b, c, d),
        _ => 0.0,
    }
}

/// Krok podle živé telemetrie (feed nedostupný): poloha jako posun od kotvy.
pub fn step_live(s: &SimState, t: &LiveTelemetry, real_clock_sec: f64, anchor: Option<&GpsAnchor>) -> SimState {
    if s.route.is_none() || matches!(s.phase, SimPhase::Idle | SimPhase::AtFinal) {
        return s.clone();
    }
    let st = stops(s);
    let speed = t.speed_kmh.unwrap_or(0.0);
    let with = |mut n: SimState| {
        n.clock = real_clock_sec;
        n.speed_kmh = speed;
        n
    };

    if matches!(s.phase, SimPhase::AtOrigin | SimPhase::AtStation) {
        let moved = moved_from_anchor_km(anchor, t);
        let stopped = anchor.map(|a| a.stopped).unwrap_or(true);
        let accelerating = anchor.and_then(|a| a.fast_since).map(|f| t.ts - f >= GPS_DEPART_CONFIRM_MS).unwrap_or(false);
        if stopped && (accelerating || (moved > GPS_DEPART_KM && speed > 3.0)) {
            return with(depart(s, real_clock_sec));
        }
        return with(s.clone());
    }

    let next = &st[s.current];
    let prev = if s.current > 0 { &st[s.current - 1] } else { next };
    let prog = match (anchor, t.lat.zip(t.lon)) {
        (Some(a), Some((lat, lon))) => anchor_progress(a, lat, lon, st),
        _ => None,
    };
    if let Some(p) = prog {
        let position_km = clamp(p.position_km, prev.cum_km, next.cum_km);
        let remaining = next.cum_km - position_km;
        let entering = p.d_km.map(|d| d <= GPS_ARRIVE_D_KM).unwrap_or(false) && remaining <= GPS_ARRIVE_KM;
        let standing = p.d_km.map(|d| d <= GPS_ARRIVE_STOP_D_KM).unwrap_or(false) && speed < GPS_STOP_SPEED;
        if entering || standing {
            if !will_stop_at(s, s.current) {
                if !entering {
                    let mut n = with(s.clone());
                    n.position_km = position_km;
                    return n;
                }
                let mut n = with(pass_through(s, real_clock_sec, real_clock_sec));
                n.position_km = next.cum_km;
                n.request_override = None;
                n.request_pressed = false;
                return n;
            }
            let mut n = with(arrive(s, s.current, real_clock_sec));
            n.depart_at = None;
            return n;
        }
        let mut n = with(s.clone());
        n.position_km = position_km;
        return n;
    }
    let mut manual = s.clone();
    manual.mode = SimMode::Manual;
    manual.manual_speed = speed;
    let mut n = with(step_sim(&manual, (speed / 120.0).max(0.2)));
    n.mode = s.mode;
    n
}
