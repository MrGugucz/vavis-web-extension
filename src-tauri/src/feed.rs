//! Parsování XML feedu z VAVIS.exe (port `vavis2.3/src/lib/vavis/feed.ts`).
use crate::data::{assumed_speed, StationMeta};
use crate::format::{haversine_km, parse_time_to_sec, shorten_station_name};
use crate::model::{RouteStop, SimPhase, TrainRoute};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FeedStation {
    pub sr70: String,
    pub name: String,
    pub arr: Option<String>,
    pub dep: Option<String>,
    pub request: bool,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub enum FeedStatus {
    #[serde(rename = "ok")]
    Ok,
    NoTrainSelected,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub enum FeedState {
    AtStation,
    OnRoute,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub enum StationType {
    StartingRoute,
    EndingRoute,
    OnRoute,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ParsedFeed {
    pub status: FeedStatus,
    pub number: String,
    pub category: String,
    pub name: String,
    pub current_sr70: String,
    pub current_name: String,
    #[serde(rename = "lineIDS")]
    pub line_ids: Option<String>,
    pub state: FeedState,
    pub station_type: StationType,
    pub request: bool,
    pub request_pressed: bool,
    pub route: Vec<FeedStation>,
}

pub type StationMetaMap = HashMap<String, StationMeta>;

fn first<'a>(doc: &'a roxmltree::Document, tag: &str) -> Option<roxmltree::Node<'a, 'a>> {
    doc.descendants().find(|n| n.has_tag_name(tag))
}

fn text_of(parent: Option<roxmltree::Node>, tag: &str) -> Option<String> {
    parent?
        .descendants()
        .find(|n| n.has_tag_name(tag))
        .map(|n| n.text().unwrap_or("").trim().to_string())
}

/// Rozparsuje `<TrainInfo>…</TrainInfo>`; None při neplatném XML nebo chybějícím Train/CurrentStation.
pub fn parse_train_info_xml(xml: &str) -> Option<ParsedFeed> {
    let doc = roxmltree::Document::parse(xml.trim_start_matches('\u{feff}')).ok()?;
    let train = first(&doc, "Train")?;
    let current = first(&doc, "CurrentStation")?;
    let status = first(&doc, "TrainInfo").and_then(|n| n.children().find(|c| c.has_tag_name("Status"))).and_then(|n| n.text().map(|t| t.trim().to_string()));
    let route = first(&doc, "Route")
        .map(|r| {
            r.descendants()
                .filter(|n| n.has_tag_name("Station"))
                .map(|st| {
                    let t = |tag| text_of(Some(st), tag);
                    let time = |tag| t(tag).filter(|v| !v.is_empty() && v != "--:--");
                    FeedStation {
                        sr70: t("SR70").unwrap_or_default(),
                        name: t("Name").unwrap_or_default(),
                        arr: time("ArrTime"),
                        dep: time("DepTime"),
                        request: t("Request").as_deref() == Some("Yes"),
                    }
                })
                .collect()
        })
        .unwrap_or_default();
    let ct = |tag| text_of(Some(current), tag);
    Some(ParsedFeed {
        status: if status.as_deref() == Some("NoTrainSelected") { FeedStatus::NoTrainSelected } else { FeedStatus::Ok },
        number: text_of(Some(train), "Number").unwrap_or_default(),
        category: text_of(Some(train), "Category").unwrap_or_default(),
        name: text_of(Some(train), "Name").unwrap_or_default(),
        current_sr70: ct("SR70").unwrap_or_default(),
        current_name: ct("Name").unwrap_or_default(),
        line_ids: ct("LineIDS"),
        state: if ct("State").as_deref() == Some("OnRoute") { FeedState::OnRoute } else { FeedState::AtStation },
        station_type: match ct("StationType").as_deref() {
            Some("StartingRoute") => StationType::StartingRoute,
            Some("EndingRoute") => StationType::EndingRoute,
            _ => StationType::OnRoute,
        },
        request: ct("Request").as_deref() == Some("Yes"),
        request_pressed: ct("RequestStopPressed").as_deref() == Some("Yes"),
        route,
    })
}

#[derive(Clone, Debug, PartialEq)]
pub struct BuiltRoute {
    pub route: TrainRoute,
    pub key: String,
    pub current_index: usize,
    pub phase: SimPhase,
}

/// Klíč trasy feedu: „číslo|sr70,sr70,…“.
pub fn feed_route_key(feed: &ParsedFeed) -> String {
    let sr: Vec<&str> = feed.route.iter().map(|s| s.sr70.as_str()).collect();
    format!("{}|{}", feed.number, sr.join(","))
}

/// Sestaví trasu (názvy, GPS, kumulovaná vzdálenost) a stav vlaku z feedu + metadat stanic.
pub fn build_route_from_feed(feed: &ParsedFeed, meta: &StationMetaMap) -> BuiltRoute {
    let mut cum = 0.0;
    let stops: Vec<RouteStop> = feed
        .route
        .iter()
        .enumerate()
        .map(|(i, st)| {
            let m = meta.get(&st.sr70);
            let name = m.map(|m| m.name.clone()).unwrap_or_else(|| st.name.clone());
            let arr_sec = parse_time_to_sec(st.arr.as_deref());
            let dep_sec = parse_time_to_sec(st.dep.as_deref());
            if i > 0 {
                let prev = &feed.route[i - 1];
                let pm = meta.get(&prev.sr70);
                let seg = match (m.and_then(|m| m.lat.zip(m.lon)), pm.and_then(|p| p.lat.zip(p.lon))) {
                    (Some((la, lo)), Some((pla, plo))) => haversine_km(pla, plo, la, lo),
                    _ => {
                        let pdep = parse_time_to_sec(prev.dep.as_deref());
                        let dur_s = match (arr_sec, pdep) {
                            (Some(a), Some(d)) => (a - d).max(60.0),
                            _ => 900.0,
                        };
                        dur_s / 3600.0 * assumed_speed(Some(feed.category.as_str()))
                    }
                };
                cum += (seg * 1.2).max(0.5);
            }
            RouteStop {
                index: i,
                sr70: st.sr70.clone(),
                short_name: m.map(|m| m.short_name.clone()).unwrap_or_else(|| shorten_station_name(&name, None, None)),
                name,
                arr: st.arr.clone(),
                dep: st.dep.clone(),
                arr_sec,
                dep_sec,
                priority: m.map(|m| m.priority).unwrap_or(false),
                request: st.request,
                category: if i == 0 { Some(feed.category.clone()) } else { None },
                line_ids: if i == 0 { feed.line_ids.clone() } else { None },
                lat: m.and_then(|m| m.lat),
                lon: m.and_then(|m| m.lon),
                cum_km: (cum * 1000.0).round() / 1000.0,
                radius: m.map(|m| m.radius).unwrap_or(350.0),
            }
        })
        .collect();

    let current_index = stops
        .iter()
        .position(|s| s.sr70 == feed.current_sr70)
        .or_else(|| stops.iter().position(|s| s.name == feed.current_name))
        .unwrap_or(0);

    let phase = if feed.state == FeedState::OnRoute {
        SimPhase::EnRoute
    } else if feed.station_type == StationType::StartingRoute {
        SimPhase::AtOrigin
    } else if feed.station_type == StationType::EndingRoute || current_index + 1 >= stops.len() {
        SimPhase::AtFinal
    } else {
        SimPhase::AtStation
    };

    let line_ids = feed.line_ids.clone().or_else(|| stops.first().and_then(|s| s.line_ids.clone())).unwrap_or_default();
    BuiltRoute {
        key: feed_route_key(feed),
        route: TrainRoute {
            number: feed.number.clone(),
            variant_id: "feed".into(),
            name: feed.name.clone(),
            category: feed.category.clone(),
            line_ids,
            stops,
        },
        current_index,
        phase,
    }
}
