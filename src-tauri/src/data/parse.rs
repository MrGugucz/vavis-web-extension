//! Parsery souborů VAVIS (port parserů z `vavis2.3/src/lib/vavis/server/data.ts`).
use crate::format::parse_time_to_sec;
use regex::Regex;
use std::collections::{HashMap, HashSet};
use std::sync::LazyLock;

#[derive(Clone, Debug)]
pub struct StationInfo {
    pub name: String,
    pub lat: Option<f64>,
    pub lon: Option<f64>,
    pub radius: f64,
}

#[derive(Clone, Debug)]
pub struct StopRaw {
    pub sr70: String,
    pub arr_sec: Option<f64>,
    pub dep_sec: Option<f64>,
    pub category: Option<String>,
    pub line_ids: Option<String>,
    pub priority: bool,
    pub request: bool,
}

#[derive(Clone, Debug)]
pub struct VariantRaw {
    pub id: String,
    pub name: String,
    pub gong: String,
    /// Jazyky hlášení v pořadí z `<languages>` (CZ, GB, D).
    pub languages: Vec<String>,
    pub stops: Vec<StopRaw>,
}

#[derive(Clone, Debug)]
pub struct TrainRaw {
    pub number: String,
    pub variants: Vec<VariantRaw>,
}

#[derive(Clone, Debug)]
pub struct DepartureEntry {
    pub train_number: String,
    pub variant_id: String,
    pub dep_sec: f64,
    pub arr_sec: Option<f64>,
    pub category: Option<String>,
    pub line_ids: Option<String>,
    pub dest_sr70: String,
}

/// Načte soubor jako text (UTF-8, bez BOM).
pub fn read_text(path: &std::path::Path) -> anyhow::Result<String> {
    let bytes = std::fs::read(path).map_err(|e| anyhow::anyhow!("{}: {e}", path.display()))?;
    let s = String::from_utf8_lossy(&bytes).into_owned();
    Ok(s.trim_start_matches('\u{feff}').to_string())
}

static STATION_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"<Station\s+sr70="(\d+)"\s+name="([^"]*)"([^>]*)>"#).unwrap());
static DEP_POINT_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"<Departure>\s*<Point\s+([^>]*)/>").unwrap());
static POINT_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"<Point\s+([^>]*)/>").unwrap());
static LAT_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"Lat="([-\d.,]+)""#).unwrap());
static LON_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"Lon="([-\d.,]+)""#).unwrap());
static RADIUS_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"Radius="(\d+)""#).unwrap());
static NAME_OVR_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"<Station\s+SR70="(\d+)"\s*>([^<]*)</Station>"#).unwrap());
static ATTR_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"([A-Za-z][A-Za-z0-9_]*)="([^"]*)""#).unwrap());
static STOP_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^\s*<Stop\s+([^>]*?)/?\s*>").unwrap());

fn num(s: &str) -> Option<f64> {
    s.replace(',', ".").parse::<f64>().ok().filter(|v| v.is_finite())
}

pub fn parse_stations(xml: &str) -> HashMap<String, StationInfo> {
    let mut map = HashMap::new();
    let mut pos = 0;
    while let Some(c) = STATION_RE.captures_at(xml, pos) {
        let m = c.get(0).unwrap();
        pos = m.end();
        let (sr70, name, rest) = (&c[1], &c[2], &c[3]);
        let (mut lat, mut lon, mut radius) = (None, None, 350.0);
        if !rest.trim_end().ends_with('/') {
            if let Some(end) = xml[pos..].find("</Station>") {
                let body = &xml[pos..pos + end];
                pos += end + "</Station>".len();
                let point = DEP_POINT_RE
                    .captures(body)
                    .or_else(|| POINT_RE.captures(body))
                    .map(|p| p[1].to_string());
                if let Some(p) = point {
                    if let (Some(la), Some(lo)) = (LAT_RE.captures(&p), LON_RE.captures(&p)) {
                        if let (Some(a), Some(b)) = (num(&la[1]), num(&lo[1])) {
                            lat = Some(a);
                            lon = Some(b);
                        }
                    }
                    if let Some(r) = RADIUS_RE.captures(&p) {
                        radius = r[1].parse().unwrap_or(350.0);
                    }
                }
            }
        }
        map.insert(sr70.to_string(), StationInfo { name: name.trim().to_string(), lat, lon, radius });
    }
    map
}

pub fn parse_name_overrides(xml: &str) -> HashMap<String, String> {
    NAME_OVR_RE.captures_iter(xml).map(|c| (c[1].to_string(), c[2].trim().to_string())).collect()
}

fn attrs(raw: &str) -> HashMap<&str, &str> {
    ATTR_RE.captures_iter(raw).map(|c| (c.get(1).unwrap().as_str(), c.get(2).unwrap().as_str())).collect()
}

/// Jízdní řád. Prioritní stanice (`priority_sr70`) dostanou `priority = true` už při čtení (náhrada vavis-fix-priority.mjs).
pub fn parse_timetable(
    xml: &str,
    priority_sr70: &HashSet<String>,
) -> (HashMap<String, TrainRaw>, HashMap<String, Vec<DepartureEntry>>) {
    let mut trains: HashMap<String, TrainRaw> = HashMap::new();
    let mut departures: HashMap<String, Vec<DepartureEntry>> = HashMap::new();
    let mut train: Option<String> = None;
    let mut variant: Option<VariantRaw> = None;

    let mut finish_variant = |train_no: &str, v: VariantRaw, trains: &mut HashMap<String, TrainRaw>| {
        if !v.stops.is_empty() {
            let dest = v.stops.last().unwrap().sr70.clone();
            let cat = v.stops[0].category.clone();
            let lid = v.stops[0].line_ids.clone();
            for s in &v.stops {
                let Some(dep) = s.dep_sec else { continue };
                departures.entry(s.sr70.clone()).or_default().push(DepartureEntry {
                    train_number: train_no.to_string(),
                    variant_id: v.id.clone(),
                    dep_sec: dep,
                    arr_sec: s.arr_sec,
                    category: s.category.clone().or_else(|| cat.clone()),
                    line_ids: s.line_ids.clone().or_else(|| lid.clone()),
                    dest_sr70: dest.clone(),
                });
            }
        }
        if let Some(t) = trains.get_mut(train_no) {
            t.variants.push(v);
        }
    };

    for line in xml.lines() {
        let t = line.trim_start();
        if t.len() < 6 {
            continue;
        }
        if t.starts_with("<Train ") {
            if let (Some(tn), Some(v)) = (train.as_deref(), variant.take()) {
                finish_variant(tn, v, &mut trains);
            }
            let a = attrs(t);
            let number = a.get("number").copied().unwrap_or("").to_string();
            trains.insert(number.clone(), TrainRaw { number: number.clone(), variants: Vec::new() });
            train = Some(number);
            continue;
        }
        let Some(tn) = train.as_deref() else { continue };
        if t.starts_with("<Variant ") {
            if let Some(v) = variant.take() {
                finish_variant(tn, v, &mut trains);
            }
            let a = attrs(t);
            let count = trains.get(tn).map(|x| x.variants.len()).unwrap_or(0);
            variant = Some(VariantRaw {
                id: a.get("id").map(|s| s.to_string()).unwrap_or_else(|| (count + 1).to_string()),
                name: a.get("name").copied().unwrap_or("").to_string(),
                gong: a.get("gong").copied().unwrap_or("").to_string(),
                languages: Vec::new(),
                stops: Vec::new(),
            });
            continue;
        }
        if let (Some(rest), Some(v)) = (t.strip_prefix("<language>"), variant.as_mut()) {
            if let Some(lang) = rest.split("</language>").next().map(str::trim).filter(|l| !l.is_empty()) {
                v.languages.push(lang.to_uppercase());
            }
            continue;
        }
        if t.starts_with("</Variant>") {
            if let Some(v) = variant.take() {
                finish_variant(tn, v, &mut trains);
            }
            continue;
        }
        if let (Some(c), Some(v)) = (STOP_RE.captures(t), variant.as_mut()) {
            let a = attrs(c.get(1).unwrap().as_str());
            let sr70 = a.get("sr70").copied().unwrap_or("").to_string();
            v.stops.push(StopRaw {
                priority: a.get("priority") == Some(&"true") || priority_sr70.contains(&sr70),
                sr70,
                arr_sec: parse_time_to_sec(a.get("arrtime").copied()),
                dep_sec: parse_time_to_sec(a.get("deptime").copied()),
                category: a.get("category").map(|s| s.to_string()),
                line_ids: a.get("lineIDS").map(|s| s.to_string()),
                request: a.get("request") == Some(&"true"),
            });
        }
    }
    if let (Some(tn), Some(v)) = (train.as_deref(), variant.take()) {
        finish_variant(tn, v, &mut trains);
    }
    (trains, departures)
}

/// Parameters.json z VAVIS.exe má koncové čárky – odstraní se před parsováním.
pub fn parse_reasons(raw: &str) -> Vec<String> {
    static TRAILING: LazyLock<Regex> = LazyLock::new(|| Regex::new(r",\s*([}\]])").unwrap());
    let cleaned = TRAILING.replace_all(raw.trim_start_matches('\u{feff}'), "$1");
    let v: serde_json::Value = serde_json::from_str(&cleaned).unwrap_or(serde_json::Value::Null);
    v.get("reasons")
        .and_then(|r| r.as_array())
        .map(|a| a.iter().filter_map(|x| x.get("param")?.as_str().map(String::from)).collect())
        .unwrap_or_default()
}

pub fn parse_priority_list(raw: &str) -> HashSet<String> {
    let v: serde_json::Value = serde_json::from_str(raw.trim_start_matches('\u{feff}')).unwrap_or(serde_json::Value::Null);
    v.get("stations")
        .and_then(|s| s.as_array())
        .map(|a| a.iter().filter_map(|x| x.get("sr70")?.as_str().map(String::from)).filter(|s| !s.is_empty()).collect())
        .unwrap_or_default()
}
