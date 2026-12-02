//! Pomocné funkce (port `vavis2.3/src/lib/vavis/format.ts`).
use crate::model::RouteStop;
use std::collections::HashMap;

pub const DAY: f64 = 86400.0;

/// „HH:MM“ nebo „HH:MM:SS“ → sekundy od půlnoci; None pro „--:--“/prázdné.
pub fn parse_time_to_sec(value: Option<&str>) -> Option<f64> {
    let v = value?.trim();
    let parts: Vec<&str> = v.split(':').collect();
    if !(2..=3).contains(&parts.len()) {
        return None;
    }
    let ok = |p: &str, min: usize, max: usize| p.len() >= min && p.len() <= max && p.bytes().all(|b| b.is_ascii_digit());
    if !ok(parts[0], 1, 2) || !ok(parts[1], 2, 2) || (parts.len() == 3 && !ok(parts[2], 2, 2)) {
        return None;
    }
    let n = |p: &str| p.parse::<f64>().unwrap_or(0.0);
    Some(n(parts[0]) * 3600.0 + n(parts[1]) * 60.0 + parts.get(2).map(|p| n(p)).unwrap_or(0.0))
}

/// sekundy od půlnoci → „H:MM“ (bez vedoucí nuly hodin).
pub fn format_sec(sec: Option<f64>) -> String {
    let Some(sec) = sec.filter(|s| s.is_finite()) else { return "--:--".into() };
    let s = ((sec.floor() % DAY) + DAY) % DAY;
    let h = (s / 3600.0).floor() as i64;
    let m = ((s % 3600.0) / 60.0).floor() as i64;
    format!("{h}:{m:02}")
}

pub fn clamp(value: f64, min: f64, max: f64) -> f64 {
    value.max(min).min(max)
}

pub fn move_toward(current: f64, target: f64, max_delta: f64) -> f64 {
    if current < target {
        target.min(current + max_delta)
    } else {
        target.max(current - max_delta)
    }
}

pub fn haversine_km(lat1: f64, lon1: f64, lat2: f64, lon2: f64) -> f64 {
    const R: f64 = 6371.0088;
    let d_lat = (lat2 - lat1).to_radians();
    let d_lon = (lon2 - lon1).to_radians();
    let a = (d_lat / 2.0).sin().powi(2) + lat1.to_radians().cos() * lat2.to_radians().cos() * (d_lon / 2.0).sin().powi(2);
    2.0 * R * a.sqrt().asin()
}

/// Brzdná dráha (km) pro rychlost v km/h a zpomalení a (m/s²).
pub fn brake_distance_km(v_kmh: f64, a_ms2: f64) -> f64 {
    let v = v_kmh / 3.6;
    v * v / (2.0 * a_ms2) / 1000.0
}

/// Zkrácení názvu stanice pro panel („Praha hlavní nádraží“ → „Praha hl.n.“).
pub fn shorten_station_name(name: &str, overrides: Option<&HashMap<String, String>>, sr70: Option<&str>) -> String {
    if let (Some(o), Some(id)) = (overrides, sr70) {
        if let Some(v) = o.get(id) {
            return v.clone();
        }
    }
    let mut s = name.trim_end().to_string();
    let lower = s.to_lowercase();
    if lower.ends_with(" hlavní nádraží") {
        let cut = s.len() - " hlavní nádraží".len();
        s = format!("{} hl.n.", s[..cut].trim_end());
    } else if lower.ends_with(" nádraží") {
        let cut = s.len() - " nádraží".len();
        s = format!("{} n.", s[..cut].trim_end());
    }
    let s = s.replace(" nad ", " n.");
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

pub fn line_label(category: Option<&str>, number: &str) -> String {
    match category {
        Some(c) if !c.is_empty() => format!("{c} {number}"),
        _ => number.to_string(),
    }
}

/// GPS mezi dvěma stanicemi podle podílu vzdálenosti (0..1).
pub fn interpolate_gps(a: &RouteStop, b: &RouteStop, fraction: f64) -> Option<(f64, f64)> {
    let (alat, alon, blat, blon) = (a.lat?, a.lon?, b.lat?, b.lon?);
    let f = clamp(fraction, 0.0, 1.0);
    Some((alat + (blat - alat) * f, alon + (blon - alon) * f))
}
