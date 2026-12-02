//! Sdílené typy (port `vavis2.3/src/lib/vavis/types.ts`). JSON je camelCase se stejnými názvy jako v TS.
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RouteStop {
    pub index: usize,
    pub sr70: String,
    pub name: String,
    pub short_name: String,
    pub arr: Option<String>,
    pub dep: Option<String>,
    pub arr_sec: Option<f64>,
    pub dep_sec: Option<f64>,
    pub priority: bool,
    pub request: bool,
    pub category: Option<String>,
    #[serde(rename = "lineIDS")]
    pub line_ids: Option<String>,
    pub lat: Option<f64>,
    pub lon: Option<f64>,
    pub cum_km: f64,
    pub radius: f64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TrainRoute {
    pub number: String,
    pub variant_id: String,
    pub name: String,
    pub category: String,
    #[serde(rename = "lineIDS")]
    pub line_ids: String,
    pub stops: Vec<RouteStop>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TrainVariantSummary {
    pub variant_id: String,
    pub name: String,
    pub stop_count: usize,
    pub origin: String,
    pub destination: String,
    pub origin_short: String,
    pub destination_short: String,
    pub first_dep: Option<String>,
    pub last_arr: Option<String>,
    pub category: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TrainSummary {
    pub number: String,
    pub variants: Vec<TrainVariantSummary>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Connection {
    pub train_number: String,
    pub variant_id: String,
    pub category: Option<String>,
    #[serde(rename = "lineIDS")]
    pub line_ids: Option<String>,
    pub dep: String,
    pub dep_sec: f64,
    pub arr: Option<String>,
    pub dest_sr70: String,
    pub dest_name: String,
    pub dest_short: String,
    pub transfer_min: i64,
    pub guaranteed: bool,
    pub is_own_train: bool,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[serde(rename_all = "camelCase")]
pub enum SimPhase {
    Idle,
    AtOrigin,
    EnRoute,
    AtStation,
    AtFinal,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[serde(rename_all = "camelCase")]
pub enum ScreenKind {
    OriginList,
    NextTable,
    NextBig,
    Arriving,
    Speed,
    Connections,
    Final,
    RequestInfo,
    RequestPressed,
    Message,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct LiveTelemetry {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lat: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lon: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub speed_kmh: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub speed_mph: Option<f64>,
    /// epoch ms
    pub ts: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
}

/// Čas předávaný jádru (jádro samo hodiny nečte).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Now {
    pub epoch_ms: i64,
    /// sekundy od půlnoci místního času
    pub day_sec: f64,
}
