#![allow(dead_code)]
use vavis_web_extension::model::*;

/// 3 stanice po přímce (poledník 14°), 10 km mezi nimi, JŘ 08:00 / 08:10–08:11 / 08:20.
pub fn line_route(request_mid: bool) -> TrainRoute {
    let lat0 = 50.0;
    let dlat = 10.0 / 111.2; // ~10 km
    let mk = |i: usize, arr: Option<f64>, dep: Option<f64>| RouteStop {
        index: i,
        sr70: format!("{}", 100 + i),
        name: format!("S{i}"),
        short_name: format!("S{i}"),
        arr: arr.map(|s| vavis_web_extension::format::format_sec(Some(s))),
        dep: dep.map(|s| vavis_web_extension::format::format_sec(Some(s))),
        arr_sec: arr,
        dep_sec: dep,
        priority: false,
        request: i == 1 && request_mid,
        category: None,
        line_ids: None,
        lat: Some(lat0 + dlat * i as f64),
        lon: Some(14.0),
        cum_km: 10.0 * i as f64,
        radius: 350.0,
    };
    TrainRoute {
        number: "1".into(),
        variant_id: "1".into(),
        name: String::new(),
        category: "Os".into(),
        line_ids: String::new(),
        stops: vec![
            mk(0, None, Some(8.0 * 3600.0)),
            mk(1, Some(8.0 * 3600.0 + 600.0), Some(8.0 * 3600.0 + 660.0)),
            mk(2, Some(8.0 * 3600.0 + 1200.0), None),
        ],
    }
}

