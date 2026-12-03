//! Snímek stavu pro stránky (JSON, camelCase – stejné názvy jako `VavisStore` ve vavis2.3).
use super::screens::*;
use super::state::VavisState;
use crate::model::Now;
use crate::sim::{current_gps, GpsPoint};
use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Derived {
    active_screen: Option<ActiveScreenOut>,
    header_times: Option<HeaderTimes>,
    message_active: bool,
    gps: Option<GpsPoint>,
    timetable_scroll: TimetableScroll,
    connection_station_index: Option<usize>,
    can_announce: bool,
    /// Posun času jízdy proti PC (s) – stránky jím posunou svůj čas (hodiny bez vlaku).
    clock_offset_s: f64,
    /// Čas ze hry přišel v posledních 5 s.
    game_time_live: bool,
    /// Signalizaci zmáčkl náhodný cestující.
    request_random: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ActiveScreenOut {
    #[serde(flatten)]
    screen: ActiveScreen,
    started_at: i64,
}

/// Snímek bez proměnných polí runtime (serverTime, připojení…) – ty doplní runtime.
pub fn snapshot_value(s: &VavisState, now: Now) -> serde_json::Value {
    let mut v = serde_json::to_value(s).expect("stav jde serializovat");
    let d = Derived {
        active_screen: active_screen(s, now.epoch_ms).map(|a| ActiveScreenOut { screen: a, started_at: s.active_since_ms }),
        header_times: header_times(s),
        message_active: message_active(s, now.epoch_ms),
        gps: current_gps(&s.sim),
        timetable_scroll: timetable_scroll_info(s),
        connection_station_index: connection_station_index(s),
        can_announce: s.zastavime_request().is_some(),
        clock_offset_s: s.clock_offset_s(),
        game_time_live: s.game_time_at.is_some_and(|t| now.epoch_ms - t < 5_000),
        request_random: s.request_random(),
    };
    if let (Some(obj), serde_json::Value::Object(extra)) = (v.as_object_mut(), serde_json::to_value(d).unwrap()) {
        obj.extend(extra);
    }
    v
}

pub fn snapshot_json(s: &VavisState, now: Now) -> String {
    snapshot_value(s, now).to_string()
}
