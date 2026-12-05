use std::path::PathBuf;
use std::time::Duration;
use vavis_web_extension::engine::runtime::Engine;
use vavis_web_extension::raildriver::*;

fn s(v: &[&str]) -> Vec<String> {
    v.iter().map(|x| x.to_string()).collect()
}

#[test]
fn controller_list_split_trim() {
    assert_eq!(parse_controller_list("A::B:: ::C"), s(&["A", "B", "C"]));
    assert!(parse_controller_list("").is_empty());
}

#[test]
fn speed_controller_priority() {
    assert_eq!(pick_speed_controller(&s(&["Throttle", "SpeedometerKPH"])), Some((1, true)));
    assert_eq!(pick_speed_controller(&s(&["SpeedometerKPH", "SpeedometerMPH"])), Some((1, false)));
    assert_eq!(pick_speed_controller(&s(&["Speedometer_km/h"])), Some((0, true)));
    assert_eq!(pick_speed_controller(&s(&["speedometer"])), Some((0, false)));
    assert_eq!(pick_speed_controller(&s(&["Throttle"])), None);
}

#[test]
fn telemetry_normalization() {
    assert_eq!(normalize_telemetry(-99.0, -99.0, None, 1), None);
    let t = normalize_telemetry(0.0, 0.0, Some((50.0, false)), 1).unwrap();
    assert!(t.lat.is_none() && t.lon.is_none());
    assert!((t.speed_kmh.unwrap() - 80.4672).abs() < 0.01);
    assert_eq!(t.speed_mph, Some(50.0));
    let g = normalize_telemetry(50.08, 14.43, Some((-99.0, false)), 1).unwrap();
    assert!((g.lat.unwrap() - 50.08).abs() < 1e-4);
    assert!(g.speed_kmh.is_none());
    let k = normalize_telemetry(-99.0, -99.0, Some((72.0, true)), 1).unwrap();
    assert_eq!(k.speed_kmh, Some(72.0));
    assert_eq!(k.speed_mph, None);
}

#[test]
fn candidates_end_with_dll_name() {
    let c = find_dll_candidates();
    assert!(!c.is_empty());
    assert!(c.iter().all(|p| p.ends_with("RailWorks/plugins/RailDriver64.dll")));
}

#[tokio::test]
async fn missing_dll_reports_error_without_panic() {
    let h = Engine::spawn(None);
    let mut rx = h.snapshots.clone();
    let _rd = RailDriver::spawn(Some(PathBuf::from("Z:/neexistuje/RailDriver64.dll")), None, h.clone());
    tokio::time::timeout(Duration::from_secs(3), async {
        loop {
            rx.changed().await.unwrap();
            let v: serde_json::Value = serde_json::from_str(&rx.borrow_and_update()).unwrap();
            if v["raildriver"]["error"].is_string() {
                assert_eq!(v["raildriver"]["loaded"], false);
                break;
            }
        }
    })
    .await
    .expect("stav s chybou");
}

#[test]
fn game_time_from_raildriver_values() {
    use vavis_web_extension::raildriver::game_time_of_day;
    assert_eq!(game_time_of_day(21.0, 7.0, 30.0), Some(21.0 * 3600.0 + 7.0 * 60.0 + 30.0));
    assert_eq!(game_time_of_day(-99.0, -99.0, -99.0), None);
    assert_eq!(game_time_of_day(24.0, 0.0, 0.0), None);
    assert_eq!(game_time_of_day(f32::NAN, 0.0, 0.0), None);
}

#[test]
fn speed_override_picks_named_controller_or_falls_back() {
    let names: Vec<String> = ["Regulator", "SpeedometerMPH", "SpeedometerKPH", "Rychlomer"].iter().map(|s| s.to_string()).collect();
    // automaticky: SpeedometerMPH
    assert_eq!(pick_speed_with_override(&names, &None), Some((1, false, false)));
    // ručně Rychlomer v km/h
    assert_eq!(pick_speed_with_override(&names, &Some(("Rychlomer".into(), Some(true)))), Some((3, true, true)));
    // ručně podle názvu jednotky
    assert_eq!(pick_speed_with_override(&names, &Some(("SpeedometerKPH".into(), None))), Some((2, true, true)));
    // jiná lokomotiva řadič nemá → automaticky
    assert_eq!(pick_speed_with_override(&names, &Some(("Neexistuje".into(), Some(true)))), Some((1, false, false)));
}

#[test]
fn speed_settings_default_auto() {
    use vavis_web_extension::settings::{Settings, SpeedUnit};
    let s: Settings = serde_json::from_str("{}").unwrap();
    assert_eq!((s.speed_controller, s.speed_unit), (None, SpeedUnit::Auto));
    let s: Settings = serde_json::from_str(r#"{"speedController":"Rychlomer","speedUnit":"kmh"}"#).unwrap();
    assert_eq!((s.speed_controller.as_deref(), s.speed_unit.kph()), (Some("Rychlomer"), Some(true)));
}

#[test]
fn dll_found_from_railworks_or_steam_library_folder() {
    use vavis_web_extension::raildriver::resolve_dll;
    let root = std::env::temp_dir().join(format!("vavis-rd-{}", std::process::id()));
    let rw = root.join("steamapps").join("common").join("RailWorks");
    let plugins = rw.join("plugins");
    std::fs::create_dir_all(&plugins).unwrap();
    let dll = plugins.join("RailDriver64.dll");
    std::fs::write(&dll, b"x").unwrap();
    // složka RailWorks, plugins, knihovna Steamu i přímo soubor
    for p in [&rw, &plugins, &root, &dll] {
        assert_eq!(resolve_dll(p).as_deref(), Some(dll.as_path()), "{}", p.display());
    }
    assert_eq!(resolve_dll(&root.join("nic")), None);
    std::fs::create_dir_all(root.join("prazdna")).unwrap();
    assert_eq!(resolve_dll(&root.join("prazdna")), None);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn steam_library_folders_parsed() {
    use vavis_web_extension::raildriver::parse_library_folders;
    // libraryfolders.vdf má zdvojená zpětná lomítka
    let vdf = r#""libraryfolders"
{
	"0"
	{
		"path"		"C:\\Program Files (x86)\\Steam"
	}
	"1"
	{
		"path"		"D:\\SteamLibrary"
	}
}"#;
    let libs = parse_library_folders(vdf);
    assert_eq!(libs, vec![std::path::PathBuf::from(r"C:\Program Files (x86)\Steam"), std::path::PathBuf::from(r"D:\SteamLibrary")]);
}
