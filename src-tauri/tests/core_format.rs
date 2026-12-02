use vavis_web_extension::format::*;
use vavis_web_extension::model::*;

#[test]
fn parse_time_hh_mm() {
    assert_eq!(parse_time_to_sec(Some("21:07")), Some(76020.0));
    assert_eq!(parse_time_to_sec(Some("8:05:30")), Some(29130.0));
}

#[test]
fn parse_time_rejects_placeholder() {
    assert_eq!(parse_time_to_sec(Some("--:--")), None);
    assert_eq!(parse_time_to_sec(None), None);
    assert_eq!(parse_time_to_sec(Some("")), None);
}

#[test]
fn format_sec_without_leading_zero() {
    assert_eq!(format_sec(Some(76020.0)), "21:07");
    assert_eq!(format_sec(Some(3600.0 * 6.0 + 32.0 * 60.0)), "6:32");
    assert_eq!(format_sec(Some(86400.0 + 60.0)), "0:01");
    assert_eq!(format_sec(None), "--:--");
}

#[test]
fn haversine_zero_and_praha_brno() {
    assert_eq!(haversine_km(50.0, 14.0, 50.0, 14.0), 0.0);
    let d = haversine_km(50.0833, 14.4353, 49.1906, 16.6127);
    assert!(d > 184.0 && d < 187.0, "{d}");
}

#[test]
fn shorten_station_names() {
    assert_eq!(shorten_station_name("Praha hlavní nádraží", None, None), "Praha hl.n.");
    assert_eq!(shorten_station_name("Ústí nad Labem hlavní nádraží", None, None), "Ústí n.Labem hl.n.");
    let mut o = std::collections::HashMap::new();
    o.insert("123".to_string(), "Xyz".to_string());
    assert_eq!(shorten_station_name("Cokoliv", Some(&o), Some("123")), "Xyz");
}

#[test]
fn clamp_and_move_toward() {
    assert_eq!(clamp(5.0, 0.0, 3.0), 3.0);
    assert_eq!(move_toward(0.0, 10.0, 3.0), 3.0);
    assert_eq!(move_toward(10.0, 0.0, 30.0), 0.0);
}

#[test]
fn phase_serializes_camel_case() {
    assert_eq!(serde_json::to_string(&SimPhase::AtOrigin).unwrap(), "\"atOrigin\"");
    assert_eq!(serde_json::to_string(&ScreenKind::RequestPressed).unwrap(), "\"requestPressed\"");
}

#[test]
fn route_stop_serializes_ts_field_names() {
    let s = RouteStop {
        index: 0,
        sr70: "1".into(),
        name: "A".into(),
        short_name: "A".into(),
        arr: None,
        dep: Some("8:00".into()),
        arr_sec: None,
        dep_sec: Some(28800.0),
        priority: false,
        request: false,
        category: None,
        line_ids: None,
        lat: None,
        lon: None,
        cum_km: 0.0,
        radius: 350.0,
    };
    let j = serde_json::to_value(&s).unwrap();
    for k in ["shortName", "arrSec", "depSec", "cumKm", "lineIDS"] {
        assert!(j.get(k).is_some(), "missing {k}: {j}");
    }
    assert!(j["arr"].is_null());
}
