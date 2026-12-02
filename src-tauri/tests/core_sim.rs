use vavis_web_extension::model::*;
use vavis_web_extension::sim::*;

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

#[test]
fn start_journey_waits_at_origin() {
    let s = start_journey(line_route(false), 5.0, None);
    assert_eq!(s.phase, SimPhase::AtOrigin);
    assert_eq!(s.depart_at, Some(8.0 * 3600.0 + 300.0));
    assert_eq!(s.clock, 8.0 * 3600.0 - 120.0 + 300.0);
}

#[test]
fn full_run_visits_all_phases_monotonically() {
    let mut s = start_journey(line_route(false), 0.0, None);
    let mut phases = vec![s.phase];
    let mut last_km = 0.0;
    for _ in 0..20000 {
        s = step_sim(&s, 1.0);
        assert!(s.position_km >= last_km - 1e-9);
        last_km = s.position_km;
        if *phases.last().unwrap() != s.phase {
            phases.push(s.phase);
        }
        if s.phase == SimPhase::AtFinal {
            break;
        }
    }
    assert_eq!(
        phases,
        vec![SimPhase::AtOrigin, SimPhase::EnRoute, SimPhase::AtStation, SimPhase::EnRoute, SimPhase::AtFinal]
    );
    assert!(s.akt.get(&1).and_then(|a| a.arr).is_some());
}

#[test]
fn request_stop_without_press_passes_through() {
    let mut s = start_journey(line_route(true), 0.0, None);
    let mut stopped_mid = false;
    for _ in 0..20000 {
        s = step_sim(&s, 1.0);
        if s.phase == SimPhase::AtStation && s.current == 1 {
            stopped_mid = true;
        }
        if s.phase == SimPhase::AtFinal {
            break;
        }
    }
    assert!(!stopped_mid);
    assert_eq!(s.phase, SimPhase::AtFinal);
}

#[test]
fn skip_from_origin_arrives_at_next() {
    let s = start_journey(line_route(false), 0.0, None);
    let n = skip_to_next(&s);
    assert_eq!(n.phase, SimPhase::AtStation);
    assert_eq!(n.current, 1);
}

#[test]
fn set_delay_shifts_clock() {
    let s = start_journey(line_route(false), 0.0, None);
    let d = set_delay(&s, 10.0);
    assert_eq!(d.clock, s.clock + 600.0);
    assert_eq!(d.depart_at, s.depart_at.map(|x| x + 600.0));
}

fn tel(lat: f64, lon: f64, speed: f64, ts: i64) -> LiveTelemetry {
    LiveTelemetry { lat: Some(lat), lon: Some(lon), speed_kmh: Some(speed), speed_mph: None, ts, source: None }
}

#[test]
fn live_dead_zone_keeps_position() {
    let route = line_route(false);
    let mut s = start_journey(route.clone(), 0.0, None);
    s.phase = SimPhase::EnRoute;
    s.current = 1;
    s.position_km = 0.0;
    let t0 = tel(50.0, 14.0, 50.0, 0);
    let a = make_gps_anchor("k".into(), 0.0, 1, Some(&t0));
    // 20 m severně
    let t1 = tel(50.0 + 0.02 / 111.2, 14.0, 50.0, 1000);
    let n = step_live(&s, &t1, 30000.0, Some(&a));
    assert_eq!(n.position_km, 0.0);
    assert_eq!(n.phase, SimPhase::EnRoute);
}

#[test]
fn live_departs_only_after_stop_and_confirmed_acceleration() {
    let route = line_route(false);
    let s = start_journey(route, 0.0, None);
    let t0 = tel(50.0, 14.0, 0.0, 0);
    let mut a = make_gps_anchor("k".into(), 0.0, 1, Some(&t0));
    assert!(a.stopped);
    a.fast_since = Some(1000);
    let early = step_live(&s, &tel(50.0, 14.0, 15.0, 2000), 30000.0, Some(&a));
    assert_eq!(early.phase, SimPhase::AtOrigin);
    let later = step_live(&s, &tel(50.0, 14.0, 15.0, 2600), 30000.0, Some(&a));
    assert_eq!(later.phase, SimPhase::EnRoute);
    assert_eq!(later.current, 1);
}

#[test]
fn live_arrives_when_entering_station() {
    let route = line_route(false);
    let mut s = start_journey(route.clone(), 0.0, None);
    s.phase = SimPhase::EnRoute;
    s.current = 1;
    let t0 = tel(50.0, 14.0, 80.0, 0);
    let a = make_gps_anchor("k".into(), 0.0, 1, Some(&t0));
    let st1 = route.stops[1].lat.unwrap();
    // 50 m před stanicí 1
    let n = step_live(&s, &tel(st1 - 0.05 / 111.2, 14.0, 30.0, 1000), 30000.0, Some(&a));
    assert_eq!(n.phase, SimPhase::AtStation);
    assert_eq!(n.current, 1);
    assert_eq!(n.depart_at, None);
}
