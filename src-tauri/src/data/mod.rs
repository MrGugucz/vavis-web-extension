//! Data VAVIS: stanice, jízdní řád, přípoje (port `vavis2.3/src/lib/vavis/server/data.ts`).
pub mod parse;

use crate::format::{format_sec, haversine_km, shorten_station_name};
use crate::announce::AnnounceVoice;
use crate::model::{Connection, RouteStop, TrainRoute, TrainSummary, TrainVariantSummary};
use parse::*;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::path::Path;

const HIGH_QUALITY: &[&str] = &["EC", "IC", "R", "Rx", "ES", "EN", "RLJ", "RJ", "SC", "EIP", "MPE", "Ex", "LEX", "RJX"];
const STANDARD: &[&str] = &["Os", "Sp", "Sv", "PN", "Mn", "Vlec"];
pub const MIN_TRANSFER_MIN: i64 = 5;
const MAX_WINDOW_MIN: f64 = 45.0;
const MAX_CONNECTIONS: usize = 8;

pub const PRIORITY_STATIONS_JSON: &str = include_str!("../../resources/priority-stations.json");

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StationMeta {
    pub name: String,
    pub short_name: String,
    pub lat: Option<f64>,
    pub lon: Option<f64>,
    pub radius: f64,
    pub priority: bool,
}

#[derive(Serialize, Clone, Copy, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DataStats {
    pub trains: usize,
    pub stations: usize,
    pub loaded_ms: u128,
}

pub struct VavisData {
    trains: HashMap<String, TrainRaw>,
    stations: HashMap<String, StationInfo>,
    name_overrides: HashMap<String, String>,
    departures: HashMap<String, Vec<DepartureEntry>>,
    reasons: Vec<String>,
    priority_sr70: HashSet<String>,
    loaded_ms: u128,
}

pub fn assumed_speed(category: Option<&str>) -> f64 {
    match category {
        Some(c) if HIGH_QUALITY.contains(&c) => 110.0,
        Some(c) if STANDARD.contains(&c) => 55.0,
        _ => 90.0,
    }
}

impl VavisData {
    /// Načte data ze složky VAVIS (`Data\…`, `WebPanel\wwwroot\xml\StationNames.xml`).
    pub fn load(vavis_dir: &Path) -> anyhow::Result<VavisData> {
        let t0 = std::time::Instant::now();
        let data = vavis_dir.join("Data");
        let priority_sr70 = parse_priority_list(PRIORITY_STATIONS_JSON);
        let stations = parse_stations(&read_text(&data.join("Stations.xml"))?);
        let names_path = vavis_dir.join("WebPanel/wwwroot/xml/StationNames.xml");
        let name_overrides = if names_path.exists() { parse_name_overrides(&read_text(&names_path)?) } else { HashMap::new() };
        let (trains, departures) = parse_timetable(&read_text(&data.join("TimeTable.xml"))?, &priority_sr70);
        let params = data.join("Parameters.json");
        let reasons = if params.exists() { parse_reasons(&read_text(&params)?) } else { Vec::new() };
        Ok(VavisData {
            trains,
            stations,
            name_overrides,
            departures,
            reasons,
            priority_sr70,
            loaded_ms: t0.elapsed().as_millis(),
        })
    }

    fn station_name(&self, sr70: &str) -> String {
        self.stations.get(sr70).map(|s| s.name.clone()).unwrap_or_else(|| format!("?{sr70}"))
    }

    fn station_short(&self, sr70: &str) -> String {
        shorten_station_name(&self.station_name(sr70), Some(&self.name_overrides), Some(sr70))
    }

    pub fn stats(&self) -> DataStats {
        DataStats { trains: self.trains.len(), stations: self.stations.len(), loaded_ms: self.loaded_ms }
    }

    pub fn reasons(&self) -> Vec<String> {
        self.reasons.clone()
    }

    pub fn search_trains(&self, query: &str, limit: usize) -> Vec<TrainSummary> {
        let q = query.trim();
        if q.is_empty() {
            return Vec::new();
        }
        let mut prefix: Vec<&String> = self.trains.keys().filter(|n| n.as_str() != q && n.starts_with(q)).collect();
        prefix.sort_by_key(|n| n.parse::<u64>().unwrap_or(u64::MAX));
        let exact = self.trains.keys().filter(|n| n.as_str() == q);
        exact.chain(prefix).take(limit).map(|n| self.summarize(&self.trains[n])).collect()
    }

    fn summarize(&self, t: &TrainRaw) -> TrainSummary {
        TrainSummary {
            number: t.number.clone(),
            variants: t
                .variants
                .iter()
                .map(|v| {
                    let first = v.stops.first();
                    let last = v.stops.last();
                    TrainVariantSummary {
                        variant_id: v.id.clone(),
                        name: v.name.clone(),
                        stop_count: v.stops.len(),
                        origin: first.map(|s| self.station_name(&s.sr70)).unwrap_or("?".into()),
                        destination: last.map(|s| self.station_name(&s.sr70)).unwrap_or("?".into()),
                        origin_short: first.map(|s| self.station_short(&s.sr70)).unwrap_or("?".into()),
                        destination_short: last.map(|s| self.station_short(&s.sr70)).unwrap_or("?".into()),
                        first_dep: first.map(|s| format_sec(s.dep_sec.or(s.arr_sec))),
                        last_arr: last.map(|s| format_sec(s.arr_sec.or(s.dep_sec))),
                        category: v.stops.iter().find_map(|s| s.category.clone()),
                    }
                })
                .collect(),
        }
    }

    /// Jazyky a znělka varianty vlaku pro hlášení. Trasa z VAVIS.exe nemá číslo varianty („feed“),
    /// proto se pak vezme varianta, která danou stanicí projíždí.
    pub fn voice_spec(&self, number: &str, variant_id: &str, sr70: &str) -> Option<AnnounceVoice> {
        let train = self.trains.get(number)?;
        let variant = train
            .variants
            .iter()
            .find(|v| v.id == variant_id)
            .or_else(|| train.variants.iter().find(|v| v.stops.iter().any(|s| s.sr70 == sr70)))
            .or_else(|| train.variants.first())?;
        Some(AnnounceVoice { languages: variant.languages.clone(), gong: variant.gong.clone() })
    }

    pub fn build_route(&self, number: &str, variant_id: Option<&str>) -> Option<TrainRoute> {
        let train = self.trains.get(number)?;
        let variant = match variant_id {
            Some(id) => train.variants.iter().find(|v| v.id == id)?,
            None => train.variants.first()?,
        };
        let category = variant.stops.iter().find_map(|s| s.category.clone()).unwrap_or_default();
        let line_ids = variant.stops.iter().find_map(|s| s.line_ids.clone()).unwrap_or_default();
        let mut cum = 0.0;
        let stops = variant
            .stops
            .iter()
            .enumerate()
            .map(|(i, s)| {
                let info = self.stations.get(&s.sr70);
                if i > 0 {
                    let prev = &variant.stops[i - 1];
                    let pi = self.stations.get(&prev.sr70);
                    let seg = match (info.and_then(|x| x.lat.zip(x.lon)), pi.and_then(|x| x.lat.zip(x.lon))) {
                        (Some((la, lo)), Some((pla, plo))) => haversine_km(pla, plo, la, lo),
                        _ => {
                            let dur_h = match (s.arr_sec, prev.dep_sec) {
                                (Some(a), Some(d)) => (a - d).max(60.0) / 3600.0,
                                _ => 0.25,
                            };
                            (dur_h * assumed_speed(s.category.as_deref().or(Some(category.as_str())))).max(1.0)
                        }
                    };
                    cum += seg * 1.2;
                }
                let name = self.station_name(&s.sr70);
                RouteStop {
                    index: i,
                    sr70: s.sr70.clone(),
                    short_name: shorten_station_name(&name, Some(&self.name_overrides), Some(&s.sr70)),
                    name,
                    arr: s.arr_sec.map(|x| format_sec(Some(x))),
                    dep: s.dep_sec.map(|x| format_sec(Some(x))),
                    arr_sec: s.arr_sec,
                    dep_sec: s.dep_sec,
                    priority: s.priority,
                    request: s.request,
                    category: s.category.clone(),
                    line_ids: s.line_ids.clone(),
                    lat: info.and_then(|x| x.lat),
                    lon: info.and_then(|x| x.lon),
                    cum_km: (cum * 1000.0).round() / 1000.0,
                    radius: info.map(|x| x.radius).unwrap_or(350.0),
                }
            })
            .collect();
        Some(TrainRoute {
            number: train.number.clone(),
            variant_id: variant.id.clone(),
            name: variant.name.clone(),
            category,
            line_ids,
            stops,
        })
    }

    /// Přípoje ze stanice po našem skutečném příjezdu `arr_sec`.
    pub fn get_connections(&self, sr70: &str, arr_sec: f64, exclude_train: Option<&str>) -> Vec<Connection> {
        let mut seen = HashSet::new();
        let mut out = Vec::new();
        for e in self.departures.get(sr70).map(|v| v.as_slice()).unwrap_or(&[]) {
            if exclude_train == Some(e.train_number.as_str()) {
                continue;
            }
            if !seen.insert(format!("{}@{}", e.train_number, e.dep_sec)) {
                continue;
            }
            let diff = e.dep_sec - arr_sec;
            if !(-60.0..=MAX_WINDOW_MIN * 60.0).contains(&diff) {
                continue;
            }
            let transfer_min = ((diff / 60.0).round() as i64).max(0);
            out.push(Connection {
                train_number: e.train_number.clone(),
                variant_id: e.variant_id.clone(),
                category: e.category.clone(),
                line_ids: e.line_ids.clone(),
                dep: format_sec(Some(e.dep_sec)),
                dep_sec: e.dep_sec,
                arr: e.arr_sec.map(|a| format_sec(Some(a))),
                dest_sr70: e.dest_sr70.clone(),
                dest_name: self.station_name(&e.dest_sr70),
                dest_short: self.station_short(&e.dest_sr70),
                transfer_min,
                guaranteed: transfer_min >= MIN_TRANSFER_MIN,
                is_own_train: false,
            });
        }
        out.sort_by(|a, b| {
            a.dep_sec
                .partial_cmp(&b.dep_sec)
                .unwrap()
                .then(a.train_number.parse::<u64>().unwrap_or(0).cmp(&b.train_number.parse::<u64>().unwrap_or(0)))
        });
        out.truncate(MAX_CONNECTIONS);
        out
    }

    pub fn stations_meta(&self, sr70s: &[String]) -> HashMap<String, StationMeta> {
        let mut out = HashMap::new();
        for sr70 in sr70s.iter().map(|s| s.trim()).filter(|s| !s.is_empty()) {
            let Some(info) = self.stations.get(sr70) else { continue };
            out.insert(
                sr70.to_string(),
                StationMeta {
                    name: info.name.clone(),
                    short_name: shorten_station_name(&info.name, Some(&self.name_overrides), Some(sr70)),
                    lat: info.lat,
                    lon: info.lon,
                    radius: info.radius,
                    priority: self.priority_sr70.contains(sr70),
                },
            );
        }
        out
    }
}
