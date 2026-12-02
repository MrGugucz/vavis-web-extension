use std::path::PathBuf;
use std::sync::OnceLock;
use vavis_web_extension::data::VavisData;

fn vavis_dir() -> Option<PathBuf> {
    let p = std::env::var("VAVIS_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../VAVIS"));
    if p.join("Data/TimeTable.xml").exists() {
        Some(p)
    } else {
        eprintln!("PŘESKOČENO: složka VAVIS nenalezena ({})", p.display());
        None
    }
}

fn data() -> Option<&'static VavisData> {
    static D: OnceLock<Option<VavisData>> = OnceLock::new();
    D.get_or_init(|| vavis_dir().map(|d| VavisData::load(&d).expect("načtení dat"))).as_ref()
}

#[test]
fn loads_quickly_with_counts() {
    let Some(d) = data() else { return };
    let st = d.stats();
    assert!(st.trains > 1000, "{}", st.trains);
    assert!(st.stations > 1000, "{}", st.stations);
    assert!(st.loaded_ms < 5000, "{}", st.loaded_ms);
}

#[test]
fn search_finds_exact_train_first() {
    let Some(d) = data() else { return };
    let r = d.search_trains("879", 15);
    assert_eq!(r[0].number, "879");
    assert!(!r[0].variants.is_empty());
    assert!(d.search_trains("", 15).is_empty());
}

#[test]
fn build_route_has_monotonic_km() {
    let Some(d) = data() else { return };
    let r = d.build_route("879", None).expect("vlak 879");
    assert!(r.stops.len() >= 2);
    assert_eq!(r.stops[0].cum_km, 0.0);
    for w in r.stops.windows(2) {
        assert!(w[1].cum_km > w[0].cum_km, "{} {}", w[0].name, w[1].name);
    }
    assert!(d.build_route("879", Some("neexistuje")).is_none());
    assert!(d.build_route("99999999", None).is_none());
}

#[test]
fn connections_window_and_guarantee() {
    let Some(d) = data() else { return };
    let arr = 8.0 * 3600.0;
    let c = d.get_connections("5457076", arr, None);
    assert!(!c.is_empty());
    assert!(c.len() <= 8);
    for x in &c {
        let diff = x.dep_sec - arr;
        assert!((-60.0..=45.0 * 60.0).contains(&diff), "{diff}");
        assert_eq!(x.guaranteed, x.transfer_min >= 5);
    }
    for w in c.windows(2) {
        assert!(w[0].dep_sec <= w[1].dep_sec);
    }
}

#[test]
fn priority_stations_marked() {
    let Some(d) = data() else { return };
    let m = d.stations_meta(&["5457076".to_string(), "5457176".to_string()]);
    assert!(m["5457076"].priority);
    assert_eq!(m["5457076"].short_name, "Praha hl.n.");
    assert!(m["5457076"].lat.is_some());
    let r = d.build_route("71", None).expect("vlak 71");
    assert!(r.stops.iter().any(|s| s.sr70 == "5457076" && s.priority));
}

#[test]
fn reasons_loaded_despite_trailing_commas() {
    let Some(d) = data() else { return };
    let r = d.reasons();
    assert!(r.iter().any(|x| x == "čekání na přípojný vlak"));
}
