mod common;
use common::line_route;
use std::collections::HashMap;
use vavis_web_extension::engine::screens::*;
use vavis_web_extension::engine::snapshot::snapshot_json;
use vavis_web_extension::engine::state::*;
use vavis_web_extension::feed::*;
use vavis_web_extension::model::*;

const T8: f64 = 8.0 * 3600.0;

fn now(epoch_ms: i64, day_sec: f64) -> Now {
    Now { epoch_ms, day_sec }
}

fn feed(state: FeedState, st: StationType, current: &str) -> ParsedFeed {
    let fs = |sr: &str, arr: Option<&str>, dep: Option<&str>| FeedStation {
        sr70: sr.into(),
        name: format!("S{sr}"),
        arr: arr.map(String::from),
        dep: dep.map(String::from),
        request: false,
    };
    ParsedFeed {
        status: FeedStatus::Ok,
        number: "1".into(),
        category: "Os".into(),
        name: String::new(),
        current_sr70: current.into(),
        current_name: String::new(),
        line_ids: None,
        state,
        station_type: st,
        request: false,
        request_pressed: false,
        route: vec![fs("100", None, Some("8:00")), fs("101", Some("8:10"), Some("8:11")), fs("102", Some("8:20"), None)],
    }
}

fn sim_state(request_mid: bool) -> VavisState {
    let mut s = VavisState::default();
    s.start_route(line_route(request_mid), 0.0);
    s
}

#[test]
fn feed_arrival_then_departure_records_akt_and_delay() {
    let mut s = VavisState::default();
    s.apply(Action::SetSource { value: DataSource::Hybrid }, None, now(0, T8));
    s.apply_feed(&feed(FeedState::AtStation, StationType::OnRoute, "101"), &HashMap::new(), now(1_000, T8 + 660.0));
    assert_eq!(s.sim.phase, SimPhase::AtStation);
    assert_eq!(s.sim.current, 1);
    assert_eq!(s.sim.akt[&1].arr, Some(T8 + 660.0));
    s.apply_feed(&feed(FeedState::OnRoute, StationType::OnRoute, "102"), &HashMap::new(), now(2_000, T8 + 750.0));
    assert_eq!(s.sim.phase, SimPhase::EnRoute);
    assert_eq!(s.sim.current, 2);
    assert_eq!(s.sim.akt[&1].dep, Some(T8 + 750.0));
    assert!((s.sim.delay_min - 1.5).abs() < 1e-9, "{}", s.sim.delay_min);
    assert!(s.gps_anchor.as_ref().unwrap().key.ends_with("|enRoute|2"));
}

#[test]
fn feed_no_train_selected_goes_idle() {
    let mut s = VavisState::default();
    s.apply_feed(&feed(FeedState::AtStation, StationType::OnRoute, "101"), &HashMap::new(), now(0, T8));
    let mut f = feed(FeedState::AtStation, StationType::OnRoute, "101");
    f.status = FeedStatus::NoTrainSelected;
    s.apply_feed(&f, &HashMap::new(), now(1, T8));
    assert_eq!(s.sim.phase, SimPhase::Idle);
    assert!(s.sim.route.is_none());
}

#[test]
fn hybrid_fresh_feed_keeps_phase() {
    let mut s = VavisState::default();
    s.apply(Action::SetSource { value: DataSource::Hybrid }, None, now(0, T8));
    s.apply_feed(&feed(FeedState::OnRoute, StationType::OnRoute, "101"), &HashMap::new(), now(0, T8 + 60.0));
    s.tick_hybrid(0.25, now(5_000, T8 + 65.0));
    assert_eq!(s.sim.phase, SimPhase::EnRoute);
    assert_eq!(s.sim.current, 1);
}

#[test]
fn hybrid_stale_feed_without_dll_runs_autopilot() {
    let mut s = VavisState::default();
    s.apply(Action::SetSource { value: DataSource::Hybrid }, None, now(0, T8));
    s.apply_feed(&feed(FeedState::OnRoute, StationType::OnRoute, "101"), &HashMap::new(), now(0, T8 + 60.0));
    let km0 = s.sim.position_km;
    for i in 0..40 {
        s.tick_hybrid(1.0, now(11_000 + i * 1000, T8 + 71.0 + i as f64));
    }
    assert!(s.sim.position_km > km0);
}

#[test]
fn hybrid_without_prediction_holds_phase_with_dll() {
    let mut s = VavisState::default();
    s.apply(Action::SetSource { value: DataSource::Hybrid }, None, now(0, T8));
    s.apply(Action::SetGpsPredict { value: false }, None, now(0, T8));
    s.apply_feed(&feed(FeedState::AtStation, StationType::OnRoute, "101"), &HashMap::new(), now(0, T8 + 600.0));
    let t = LiveTelemetry { lat: Some(50.5), lon: Some(14.0), speed_kmh: Some(70.0), speed_mph: None, ts: 20_000, source: None };
    s.apply_telemetry(t, false);
    s.tick_hybrid(0.25, now(20_500, T8 + 630.0));
    assert_eq!(s.sim.phase, SimPhase::AtStation);
    assert_eq!(s.sim.speed_kmh, 70.0);
}

#[test]
fn screens_at_origin() {
    let s = sim_state(false);
    assert_eq!(get_screens(&s, 0), vec![ScreenKind::OriginList, ScreenKind::Speed, ScreenKind::NextTable]);
}

#[test]
fn screens_request_stop_then_pressed() {
    let mut s = sim_state(true);
    s.apply(Action::ForceDepart, None, now(0, T8));
    assert_eq!(get_screens(&s, 0)[0], ScreenKind::RequestInfo);
    s.apply(Action::SetRequestPressed { value: true }, None, now(0, T8));
    assert_eq!(get_screens(&s, 0)[0], ScreenKind::RequestPressed);
}

#[test]
fn message_overrides_screens_until_expiry() {
    let mut s = sim_state(false);
    s.apply(
        Action::SetMessage { category: "Zpoždění".into(), text: "x".into(), seconds: Some(20.0), detail: None },
        None,
        now(1_000, T8),
    );
    assert_eq!(get_screens(&s, 1_000), vec![ScreenKind::Message]);
    assert_ne!(get_screens(&s, 22_000), vec![ScreenKind::Message]);
}

#[test]
fn final_station_shows_final_only() {
    let mut s = sim_state(false);
    s.apply(Action::JumpToStation { index: 2 }, None, now(0, T8));
    assert_eq!(s.sim.phase, SimPhase::AtFinal);
    assert_eq!(get_screens(&s, 0), vec![ScreenKind::Final]);
}

#[test]
fn rotation_after_nine_seconds_and_pin() {
    let mut s = sim_state(false);
    s.tick_screens(250.0, now(0, T8));
    let first = active_screen(&s, 0).unwrap().kind;
    assert_eq!(s.active_since_ms, 0);
    let mut t = 0;
    while t < 9_000 {
        t += 250;
        s.tick_screens(250.0, now(t, T8));
    }
    let second = active_screen(&s, t).unwrap().kind;
    assert_ne!(first, second);
    assert_eq!(s.active_since_ms, t);
    s.apply(Action::SetPinnedScreen { value: Some(ScreenKind::Speed) }, None, now(t, T8));
    for _ in 0..80 {
        t += 250;
        s.tick_screens(250.0, now(t, T8));
    }
    assert_eq!(active_screen(&s, t).unwrap().kind, ScreenKind::Speed);
}

#[test]
fn same_screen_keeps_running_after_arrival() {
    // stejná obrazovka po příjezdu/odjezdu nezačíná znovu – panel neprobliká a tabulka nescrolluje od začátku
    let mut s = sim_state(false);
    s.apply(Action::SetPinnedScreen { value: Some(ScreenKind::Speed) }, None, now(0, T8));
    s.tick_screens(250.0, now(0, T8));
    let since = s.active_since_ms;
    s.apply(Action::JumpToStation { index: 1 }, None, now(3_000, T8));
    s.tick_screens(250.0, now(3_000, T8));
    assert_eq!(active_screen(&s, 3_000).unwrap().kind, ScreenKind::Speed);
    assert_eq!(s.active_since_ms, since);
}

#[test]
fn snapshot_has_camel_case_keys() {
    let s = sim_state(false);
    let j: serde_json::Value = serde_json::from_str(&snapshot_json(&s, now(0, T8))).unwrap();
    for k in ["phase", "activeScreen", "headerTimes", "requestPressed", "connections", "route", "delayMin", "messageActive", "wcBroken"] {
        assert!(j.get(k).is_some(), "chybí {k}");
    }
    assert_eq!(j["phase"], "atOrigin");
    assert_eq!(j["activeScreen"]["kind"], "originList");
}

#[test]
fn hybrid_manual_request_press_survives_feed_until_station_changes() {
    let mut s = VavisState::default();
    s.apply(Action::SetSource { value: DataSource::Hybrid }, None, now(0, T8));
    let mut f = feed(FeedState::OnRoute, StationType::OnRoute, "101");
    f.request = true; // VAVIS.exe: příští stanice je na znamení, tlačítko ale nemá
    s.apply_feed(&f, &HashMap::new(), now(0, T8 + 60.0));
    let fx = s.apply(Action::SetRequestPressed { value: true }, None, now(100, T8 + 61.0));
    assert!(matches!(fx.as_slice(), [Effect::Announce(r)] if r.train_number == "1"), "{fx:?}");
    // další zprávy z VAVIS.exe (RequestStopPressed=No) stisk nezruší a hlášení se neopakuje
    let fx = s.apply_feed(&f, &HashMap::new(), now(1_000, T8 + 62.0));
    assert!(s.sim.request_pressed);
    assert!(fx.is_empty(), "{fx:?}");
    // příjezd do stanice stisk zruší
    let mut at = feed(FeedState::AtStation, StationType::OnRoute, "101");
    at.request = true;
    s.apply_feed(&at, &HashMap::new(), now(2_000, T8 + 600.0));
    assert!(!s.sim.request_pressed);
}

#[test]
fn hybrid_manual_request_can_be_released() {
    let mut s = VavisState::default();
    s.apply(Action::SetSource { value: DataSource::Hybrid }, None, now(0, T8));
    let mut f = feed(FeedState::OnRoute, StationType::OnRoute, "101");
    f.request = true;
    s.apply_feed(&f, &HashMap::new(), now(0, T8 + 60.0));
    s.apply(Action::SetRequestPressed { value: true }, None, now(100, T8 + 61.0));
    s.apply(Action::SetRequestPressed { value: false }, None, now(200, T8 + 62.0));
    s.apply_feed(&f, &HashMap::new(), now(1_000, T8 + 63.0));
    assert!(!s.sim.request_pressed);
}

#[test]
fn custom_time_runs_with_pc_clock() {
    let mut s = VavisState::default();
    let pc = now(0, 10.0 * 3600.0);
    s.apply(Action::SetCustomTime { day_sec: 21.0 * 3600.0 + 5.0 * 60.0 }, None, s.adjust_now(pc));
    assert_eq!(s.time_source, TimeSource::Custom);
    assert!((s.adjust_now(pc).day_sec - (21.0 * 3600.0 + 300.0)).abs() < 1e-6);
    // o minutu později (PC) je vlastní čas také o minutu dál
    assert!((s.adjust_now(now(60_000, 10.0 * 3600.0 + 60.0)).day_sec - (21.0 * 3600.0 + 360.0)).abs() < 1e-6);
    // znovu nastavený čas nepřičítá starý posun
    s.apply(Action::SetCustomTime { day_sec: 8.0 * 3600.0 }, None, s.adjust_now(pc));
    assert!((s.adjust_now(pc).day_sec - 8.0 * 3600.0).abs() < 1e-6);
    s.apply(Action::SetTimeSource { value: TimeSource::Pc }, None, pc);
    assert_eq!(s.adjust_now(pc).day_sec, pc.day_sec);
}

#[test]
fn game_time_crosses_midnight() {
    let mut s = VavisState::default();
    s.apply(Action::SetTimeSource { value: TimeSource::Game }, None, now(0, 0.0));
    let pc = now(0, 23.0 * 3600.0 + 50.0 * 60.0);
    s.apply_game_time(10.0 * 60.0, s.adjust_now(pc)); // ve hře 00:10, na PC 23:50
    assert!((s.game_offset_s.unwrap() - 20.0 * 60.0).abs() < 1e-6);
    assert!((s.adjust_now(pc).day_sec - 600.0).abs() < 1e-6);
    // další údaj ze hry se počítá od PC, ne od už posunutého času
    s.apply_game_time(11.0 * 60.0, s.adjust_now(now(60_000, pc.day_sec + 60.0)));
    assert!((s.game_offset_s.unwrap() - 20.0 * 60.0).abs() < 1e-6);
    let snap: serde_json::Value = serde_json::from_str(&snapshot_json(&s, s.adjust_now(now(61_000, pc.day_sec + 61.0)))).unwrap();
    assert_eq!(snap["timeSource"], "game");
    assert_eq!(snap["gameTimeLive"], true);
    assert!((snap["clockOffsetS"].as_f64().unwrap() - 1200.0).abs() < 1e-6);
}

#[test]
fn random_flag_cleared_when_user_presses() {
    let mut s = sim_state(true);
    s.apply(Action::SetRequestPressed { value: true }, None, now(0, T8));
    assert!(!s.request_random());
}

#[test]
fn random_passenger_off_never_presses() {
    let mut s = sim_state(true);
    s.apply(Action::ForceDepart, None, now(0, T8));
    assert!(s.tick_random_request().is_none());
    assert!(!s.sim.request_pressed);
}

#[test]
fn random_passenger_one_in_one_presses_before_the_stop_and_announces_once() {
    let mut s = sim_state(true);
    s.apply(Action::SetRandomRequest { percent: Some(100.0) }, None, now(0, T8));
    s.apply(Action::SetTimeScale { value: 1.0 }, None, now(0, T8));
    s.apply(Action::SetRunning { value: true }, None, now(0, T8));
    s.apply(Action::ForceDepart, None, now(0, T8));
    let mut announces = 0;
    let mut pressed_en_route = false;
    for k in 0..2_000 {
        if let Some(Effect::Announce(r)) = s.tick_random_request() {
            announces += 1;
            assert_eq!(r.sr70, "101");
            pressed_en_route = s.sim.phase == SimPhase::EnRoute && s.sim.current == 1;
            assert!(s.request_random(), "štítek „Cestující zmáčkl“");
        }
        s.tick(1.0, now(k * 1000, T8));
        if s.sim.phase == SimPhase::AtStation {
            break;
        }
    }
    assert_eq!(announces, 1);
    assert!(pressed_en_route);
    // ve stanici už signalizace nesvítí, štítek zmizí
    assert!(!s.request_random());
    // vlak na zastávce na znamení opravdu zastavil
    assert_eq!((s.sim.phase, s.sim.current), (SimPhase::AtStation, 1));
}

#[test]
fn random_passenger_tiny_chance_almost_never_presses() {
    let mut s = sim_state(true);
    s.apply(Action::SetRandomRequest { percent: Some(1e-9) }, None, now(0, T8));
    s.apply(Action::ForceDepart, None, now(0, T8));
    for _ in 0..50 {
        assert!(s.tick_random_request().is_none());
    }
    assert!(!s.sim.request_pressed);
}

#[test]
fn random_passenger_in_hybrid_press_survives_feed() {
    let mut s = VavisState::default();
    s.apply(Action::SetSource { value: DataSource::Hybrid }, None, now(0, T8));
    s.apply(Action::SetRandomRequest { percent: Some(100.0) }, None, now(0, T8));
    let mut f = feed(FeedState::OnRoute, StationType::OnRoute, "101");
    f.request = true;
    s.apply_feed(&f, &HashMap::new(), now(0, T8 + 60.0));
    let mut fx: Vec<Effect> = s.tick_random_request().into_iter().collect();
    s.apply_feed(&f, &HashMap::new(), now(1_000, T8 + 500.0));
    fx.extend(s.tick_random_request());
    assert!(matches!(fx.as_slice(), [Effect::Announce(r)] if r.sr70 == "101"), "{fx:?}");
    s.apply_feed(&f, &HashMap::new(), now(2_000, T8 + 510.0));
    assert!(s.sim.request_pressed);
    assert!(s.tick_random_request().is_none());
}

/// Hybrid, na trati k S1 (0 → 10 km, odjezd 8:00, příjezd 8:10), poloha `km`, živá GPS v čase `ms`.
fn en_route_with_gps(km: f64, ms: i64) -> VavisState {
    let mut s = VavisState::default();
    s.apply(Action::SetSource { value: DataSource::Hybrid }, None, now(0, T8));
    s.sim.route = Some(line_route(false));
    s.route_key = Some("1|a".into());
    s.sim.phase = SimPhase::EnRoute;
    s.sim.current = 1;
    s.sim.position_km = km;
    s.live = Some(LiveTelemetry { ts: ms, speed_kmh: Some(80.0), ..Default::default() });
    s.live_stale = false;
    s
}

#[test]
fn live_delay_follows_position_on_route() {
    // v půlce úseku (plán 8:05) v 8:09 → 4 min
    let mut s = en_route_with_gps(5.0, 40_000);
    s.update_live_delay(0.25, now(40_000, T8 + 540.0));
    assert!((s.sim.delay_min - 4.0).abs() < 1e-9, "{}", s.sim.delay_min);
    // o 10 s později se nic neskáče (vyhlazení + nejvýš jednou za 30 s)
    s.live.as_mut().unwrap().ts = 50_000;
    s.update_live_delay(0.25, now(50_000, T8 + 720.0));
    assert!((s.sim.delay_min - 4.0).abs() < 1e-9);
    // vlak dohnal: v 75 % úseku (plán 8:07:30) v 8:09 → po vyhlazení a 30 s klesne
    s.sim.position_km = 7.5;
    let mut t = 50_000;
    for _ in 0..400 {
        t += 250;
        s.live.as_mut().unwrap().ts = t;
        s.update_live_delay(0.25, now(t, T8 + 540.0));
    }
    assert!((s.sim.delay_min.round() - 2.0).abs() < 1e-9, "{}", s.sim.delay_min);
}

#[test]
fn live_delay_needs_gps_setting_and_middle_of_segment() {
    // bez živé GPS
    let mut s = en_route_with_gps(5.0, 0);
    s.update_live_delay(0.25, now(40_000, T8 + 540.0));
    assert_eq!(s.sim.delay_min, 0.0);
    // vypnuto v Nastavení
    let mut s = en_route_with_gps(5.0, 40_000);
    s.apply(Action::SetLiveDelay { value: false }, None, now(40_000, T8 + 540.0));
    s.update_live_delay(0.25, now(40_000, T8 + 540.0));
    assert_eq!(s.sim.delay_min, 0.0);
    // hned za stanicí (5 % úseku) se neodhaduje
    let mut s = en_route_with_gps(0.5, 40_000);
    s.update_live_delay(0.25, now(40_000, T8 + 540.0));
    assert_eq!(s.sim.delay_min, 0.0);
}
