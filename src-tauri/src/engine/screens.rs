//! Výběr obrazovek a odvozené údaje (selektory z `vavis2.3/src/lib/vavis/store.ts`).
use super::state::{DataSource, ScreenSelection, VavisState, SCREEN_ROTATE_MS};
use crate::format::clamp;
use crate::model::{ScreenKind, SimPhase, TrainRoute};
use crate::sim::{is_request_stop, APPROACH_KM};
use serde::Serialize;

pub const CONNECTIONS_PAGE_SIZE: usize = 4;
pub const TIMETABLE_VISIBLE_ROWS: usize = 5;
pub const TIMETABLE_ROW_MS: f64 = 600.0;
pub const TIMETABLE_SCROLL_MIN_MS: f64 = 3500.0;
pub const TIMETABLE_SCROLL_MAX_MS: f64 = 11000.0;
pub const TIMETABLE_SCROLL_HOLD_MS: f64 = 2000.0;

pub fn timetable_scroll_duration(overflow_rows: usize) -> f64 {
    (overflow_rows as f64 * TIMETABLE_ROW_MS).clamp(TIMETABLE_SCROLL_MIN_MS, TIMETABLE_SCROLL_MAX_MS)
}

#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TimetableScroll {
    pub overflow_rows: usize,
    pub scroll_ms: f64,
}

pub fn timetable_scroll_info(s: &VavisState) -> TimetableScroll {
    let Some(route) = &s.sim.route else { return TimetableScroll { overflow_rows: 0, scroll_ms: 0.0 } };
    let from = if s.sim.phase == SimPhase::EnRoute { s.sim.current } else { s.sim.current + 1 };
    let rows = route.stops.len().saturating_sub(from);
    let overflow_rows = rows.saturating_sub(TIMETABLE_VISIBLE_ROWS);
    TimetableScroll { overflow_rows, scroll_ms: if overflow_rows > 0 { timetable_scroll_duration(overflow_rows) } else { 0.0 } }
}

/// Odhad rychlosti podle jízdního řádu (průměr úseku; ve stanici 0).
pub fn timetable_speed_kmh(route: &TrainRoute, current: usize, phase: SimPhase) -> f64 {
    if phase != SimPhase::EnRoute || current == 0 {
        return 0.0;
    }
    let (Some(prev), Some(next)) = (route.stops.get(current - 1), route.stops.get(current)) else { return 0.0 };
    let travel = match (next.arr_sec, prev.dep_sec) {
        (Some(a), Some(d)) => a - d,
        _ => 0.0,
    };
    let dist = next.cum_km - prev.cum_km;
    if travel <= 0.0 || dist <= 0.0 {
        return 80.0;
    }
    clamp(dist / (travel / 3600.0), 40.0, 160.0)
}

pub fn screen_duration(s: &VavisState, kind: ScreenKind) -> f64 {
    if kind != ScreenKind::NextTable {
        return SCREEN_ROTATE_MS;
    }
    let t = timetable_scroll_info(s);
    if t.overflow_rows == 0 {
        return SCREEN_ROTATE_MS;
    }
    SCREEN_ROTATE_MS + t.scroll_ms + TIMETABLE_SCROLL_HOLD_MS
}

pub fn message_active(s: &VavisState, now_ms: i64) -> bool {
    s.message.as_ref().is_some_and(|m| now_ms < m.until)
}

/// Index stanice, pro kterou se počítají přípoje (jen prioritní stanice).
pub fn connection_station_index(s: &VavisState) -> Option<usize> {
    let route = s.sim.route.as_ref()?;
    if s.sim.phase == SimPhase::Idle {
        return None;
    }
    let stop = route.stops.get(s.sim.current)?;
    if !stop.priority {
        return None;
    }
    if s.sim.phase == SimPhase::EnRoute && s.source == DataSource::Sim && stop.cum_km - s.sim.position_km > APPROACH_KM * 3.0 {
        return None;
    }
    Some(s.sim.current)
}

/// Čas (s), pro který se přípoje počítají: náš skutečný příjezd.
pub fn connection_arrival_sec(s: &VavisState, index: usize) -> f64 {
    let Some(stop) = s.sim.route.as_ref().and_then(|r| r.stops.get(index)) else { return s.sim.clock };
    match s.sim.phase {
        SimPhase::AtStation | SimPhase::AtFinal => s.sim.akt.get(&index).and_then(|a| a.arr).unwrap_or(s.sim.clock),
        SimPhase::AtOrigin => s.sim.clock + 60.0,
        _ => stop.arr_sec.unwrap_or(s.sim.clock) + s.sim.delay_min * 60.0,
    }
}

/// Obrazovky, které se právě střídají (přípoje = slot na stránku).
pub fn get_screens(s: &VavisState, now_ms: i64) -> Vec<ScreenKind> {
    let Some(route) = &s.sim.route else { return vec![] };
    if s.sim.phase == SimPhase::Idle {
        return vec![];
    }
    if message_active(s, now_ms) {
        return vec![ScreenKind::Message];
    }
    let conn_idx = connection_station_index(s);
    let pages = conn_idx.map(|i| s.connections.get(&i).map(|l| l.len()).unwrap_or(0).div_ceil(CONNECTIONS_PAGE_SIZE)).unwrap_or(0);
    let mut list = Vec::new();
    let push_pages = |list: &mut Vec<ScreenKind>| list.extend(std::iter::repeat_n(ScreenKind::Connections, pages));
    match s.sim.phase {
        SimPhase::AtFinal => return vec![ScreenKind::Final],
        SimPhase::AtOrigin => {
            list.extend([ScreenKind::OriginList, ScreenKind::Speed, ScreenKind::NextTable]);
            push_pages(&mut list);
        }
        SimPhase::AtStation => {
            list.extend([ScreenKind::Arriving, ScreenKind::Speed, ScreenKind::NextTable]);
            push_pages(&mut list);
        }
        SimPhase::EnRoute => {
            if is_request_stop(&s.sim, s.sim.current) {
                list.push(if s.sim.request_pressed { ScreenKind::RequestPressed } else { ScreenKind::RequestInfo });
            }
            list.extend([ScreenKind::NextBig, ScreenKind::Speed, ScreenKind::NextTable]);
            if pages > 0 && route.stops[s.sim.current].cum_km - s.sim.position_km <= APPROACH_KM {
                push_pages(&mut list);
            }
        }
        SimPhase::Idle => {}
    }
    list
}

#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ActiveScreen {
    pub kind: ScreenKind,
    pub page: usize,
    pub pages: usize,
    pub duration: f64,
}

pub fn conn_ordinal(screens: &[ScreenKind], idx: usize) -> usize {
    screens[..idx].iter().filter(|k| **k == ScreenKind::Connections).count()
}

pub fn match_screen(screens: &[ScreenKind], a: Option<&ScreenSelection>) -> isize {
    let Some(a) = a else { return -1 };
    screens
        .iter()
        .enumerate()
        .position(|(i, k)| *k == a.kind && (*k != ScreenKind::Connections || conn_ordinal(screens, i) == a.page))
        .map(|p| p as isize)
        .unwrap_or(-1)
}

pub fn active_screen(s: &VavisState, now_ms: i64) -> Option<ActiveScreen> {
    let screens = get_screens(s, now_ms);
    if screens.is_empty() {
        return None;
    }
    let pages = screens.iter().filter(|k| **k == ScreenKind::Connections).count().max(1);
    if let Some(p) = s.pinned_screen {
        return Some(ActiveScreen { kind: p, page: 0, pages, duration: screen_duration(s, p) });
    }
    let idx = match_screen(&screens, s.active.as_ref());
    if idx >= 0 {
        let i = idx as usize;
        let kind = screens[i];
        return Some(ActiveScreen { kind, page: if kind == ScreenKind::Connections { conn_ordinal(&screens, i) } else { 0 }, pages, duration: screen_duration(s, kind) });
    }
    Some(ActiveScreen { kind: screens[0], page: 0, pages, duration: screen_duration(s, screens[0]) })
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HeaderTimes {
    pub planned: Option<f64>,
    pub actual: Option<f64>,
    pub label: String,
    pub station_index: usize,
}

pub fn header_times(s: &VavisState) -> Option<HeaderTimes> {
    let route = s.sim.route.as_ref()?;
    let i = s.sim.current;
    let stop = route.stops.get(i)?;
    let akt_arr = s.sim.akt.get(&i).and_then(|a| a.arr).unwrap_or(s.sim.clock);
    let (planned, actual, label) = match s.sim.phase {
        SimPhase::Idle => return None,
        SimPhase::AtOrigin => (
            stop.dep_sec,
            Some(s.sim.depart_at.unwrap_or(stop.dep_sec.or(stop.arr_sec).unwrap_or(s.sim.clock) + s.sim.delay_min * 60.0)),
            "Výchozí stanice",
        ),
        SimPhase::AtStation => (stop.arr_sec, Some(akt_arr), "Stanice"),
        SimPhase::AtFinal => (stop.arr_sec, Some(akt_arr), "Konečná stanice"),
        SimPhase::EnRoute => (stop.arr_sec, Some(stop.arr_sec.unwrap_or(s.sim.clock) + s.sim.delay_min * 60.0), "Příští stanice"),
    };
    Some(HeaderTimes { planned, actual, label: label.into(), station_index: i })
}
