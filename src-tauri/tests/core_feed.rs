use std::collections::HashMap;
use vavis_web_extension::feed::*;
use vavis_web_extension::model::*;

fn fixture() -> String {
    std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/traindata.xml")).unwrap()
}

#[test]
fn parses_fixture() {
    let f = parse_train_info_xml(&fixture()).expect("feed");
    assert_eq!(f.status, FeedStatus::Ok);
    assert_eq!(f.number, "879");
    assert_eq!(f.category, "R");
    assert_eq!(f.current_sr70, "5457176");
    assert_eq!(f.state, FeedState::AtStation);
    assert!(!f.request_pressed);
    assert!(f.route.len() >= 3);
    assert_eq!(f.route[0].arr, None);
    assert_eq!(f.route[0].dep.as_deref(), Some("20:52"));
}

#[test]
fn no_train_selected() {
    let xml = "<TrainInfo><Status>NoTrainSelected</Status><Train></Train><CurrentStation></CurrentStation></TrainInfo>";
    let f = parse_train_info_xml(xml).expect("feed");
    assert_eq!(f.status, FeedStatus::NoTrainSelected);
}

#[test]
fn invalid_xml_is_none() {
    assert!(parse_train_info_xml("<TrainInfo><Train>").is_none());
    assert!(parse_train_info_xml("<TrainInfo></TrainInfo>").is_none());
}

#[test]
fn built_route_phase_and_key() {
    let f = parse_train_info_xml(&fixture()).unwrap();
    let b = build_route_from_feed(&f, &HashMap::new());
    assert_eq!(b.phase, SimPhase::AtStation);
    assert_eq!(b.route.stops[b.current_index].sr70, "5457176");
    let sr: Vec<&str> = f.route.iter().map(|s| s.sr70.as_str()).collect();
    assert_eq!(b.key, format!("879|{}", sr.join(",")));
    assert_eq!(b.route.stops[0].cum_km, 0.0);
    assert!(b.route.stops[1].cum_km >= 0.5);
}

#[test]
fn on_route_is_en_route() {
    let xml = fixture().replace("<State>AtStation</State>", "<State>OnRoute</State>");
    let f = parse_train_info_xml(&xml).unwrap();
    assert_eq!(build_route_from_feed(&f, &HashMap::new()).phase, SimPhase::EnRoute);
}
