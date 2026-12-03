mod common;
use common::line_route;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::Duration;
use vavis_web_extension::announce::*;
use vavis_web_extension::engine::state::*;
use vavis_web_extension::model::Now;

const CONFIG: &str = r#"<config>
  <selectedComposition id="Bee238" />
  <trainCompositions>
    <composition id="Bee238" description="x"><vehicle type="Bee238" /></composition>
    <composition id="550" description="y"><vehicle type="550" /></composition>
  </trainCompositions>
  <vehicles>
    <vehicle type="Bee238" langFolders="CZ3,GB2" gongType="gong" Humoreska="true" announceTrainName="true" />
    <vehicle type="550" langFolders="GB2,CZ5" gongType="gong1" Humoreska="false" />
  </vehicles>
</config>"#;

fn setup() -> (tempfile::TempDir, VavisConfig, PathBuf) {
    let dir = tempfile::tempdir().unwrap();
    let data = dir.path().join("Data");
    std::fs::create_dir_all(&data).unwrap();
    std::fs::write(data.join("Config.xml"), CONFIG).unwrap();
    let rb = dir.path().join("RawBank");
    for f in ["CZ3/Znelky/humoreska", "CZ3/Znelky/gong", "CZ3/Slova/prististanice", "CZ3/R4/5100007", "CZ3/Slova/zastavime"] {
        let p = rb.join(format!("{f}.mp3"));
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, b"").unwrap();
    }
    let cfg = VavisConfig::load(dir.path()).unwrap();
    (dir, cfg, rb)
}

fn rel(rb: &Path, v: &[PathBuf]) -> Vec<String> {
    v.iter().map(|p| p.strip_prefix(rb).unwrap().to_string_lossy().replace(std::path::MAIN_SEPARATOR, "/")).collect()
}

#[test]
fn compose_with_humoreska_for_fast_trains() {
    let (_d, cfg, rb) = setup();
    assert_eq!(cfg.selected_composition, "Bee238");
    let v = compose_zastavime(&cfg, &rb, "5100007", "R").unwrap();
    assert_eq!(rel(&rb, &v), ["CZ3/Znelky/humoreska.mp3", "CZ3/Slova/prististanice.mp3", "CZ3/R4/5100007.mp3", "CZ3/Slova/zastavime.mp3"]);
}

#[test]
fn compose_with_gong_for_os() {
    let (_d, cfg, rb) = setup();
    let v = compose_zastavime(&cfg, &rb, "5100007", "Os").unwrap();
    assert_eq!(rel(&rb, &v)[0], "CZ3/Znelky/gong.mp3");
}

#[test]
fn missing_station_file_is_error() {
    let (_d, cfg, rb) = setup();
    match compose_zastavime(&cfg, &rb, "999", "Os") {
        Err(AnnounceError::MissingFile(p)) => assert!(p.ends_with("R4/999.mp3")),
        other => panic!("{other:?}"),
    }
}

#[test]
fn auto_announce_rule() {
    let mut already = HashSet::new();
    assert!(should_auto_announce(false, true, "k", &already));
    already.insert("k".to_string());
    assert!(!should_auto_announce(false, true, "k", &already));
    assert!(!should_auto_announce(true, true, "j", &HashSet::new()));
    assert!(!should_auto_announce(true, false, "j", &HashSet::new()));
}

#[test]
fn engine_auto_announces_once_per_station() {
    let now = Now { epoch_ms: 0, day_sec: 8.0 * 3600.0 };
    let mut s = VavisState::default();
    s.start_route(line_route(true), 0.0);
    s.apply(Action::ForceDepart, None, now);
    let fx = s.apply(Action::SetRequestPressed { value: true }, None, now);
    assert!(matches!(fx.as_slice(), [Effect::Announce(r)] if r.sr70 == "101"), "{fx:?}");
    s.apply(Action::SetRequestPressed { value: false }, None, now);
    let fx = s.apply(Action::SetRequestPressed { value: true }, None, now);
    assert!(fx.is_empty(), "podruhé už ne: {fx:?}");
    // tlačítko jde použít znovu
    let fx = s.apply(Action::PlayZastavime, None, now);
    assert_eq!(fx.len(), 1);
}

#[test]
fn announcer_with_unknown_device_reports_error() {
    let a = Announcer::spawn(Some("Neexistující zařízení XYZ".into()), None);
    a.play(vec![PathBuf::from("x.mp3")]);
    let t0 = std::time::Instant::now();
    while t0.elapsed() < Duration::from_secs(3) {
        if a.status().last_error.is_some() {
            assert!(!a.status().playing);
            return;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    panic!("bez chyby");
}

fn goertzel(x: &[f32], channels: usize, rate: f64, freq: f64) -> f64 {
    // výkon na frekvenci freq v 1. kanálu (prostřední část signálu, bez náběhu)
    let mono: Vec<f64> = x.chunks(channels).map(|f| f[0] as f64).collect();
    let n0 = mono.len() / 4;
    let s = &mono[n0..mono.len() - n0];
    let w = 2.0 * std::f64::consts::PI * freq / rate;
    let (mut s1, mut s2) = (0.0, 0.0);
    for v in s {
        let s0 = v + 2.0 * w.cos() * s1 - s2;
        s2 = s1;
        s1 = s0;
    }
    (s1 * s1 + s2 * s2 - 2.0 * w.cos() * s1 * s2) / (s.len() as f64).powi(2)
}

#[test]
fn resampling_11k_to_48k_is_clean() {
    let (rate_in, rate_out, f) = (11_025u32, 48_000u32, 1_000.0f64);
    let frames = rate_in as usize; // 1 s
    let mut input = Vec::with_capacity(frames * 2);
    for i in 0..frames {
        let v = (2.0 * std::f64::consts::PI * f * i as f64 / rate_in as f64).sin() as f32 * 0.5;
        input.push(v);
        input.push(v);
    }
    let out = resample_interleaved(&input, 2, rate_in, rate_out).unwrap();
    let produced = out.len() / 2;
    assert!((produced as i64 - rate_out as i64).abs() < 200, "délka {produced}");
    let fundamental = goertzel(&out, 2, rate_out as f64, f);
    let image = goertzel(&out, 2, rate_out as f64, rate_in as f64 - f); // zrcadlo 10 025 Hz
    assert!(fundamental > 0.01, "chybí signál {fundamental}");
    assert!(image < fundamental * 1e-4, "zrcadlení {image} vs {fundamental}");
}

#[test]
fn decodes_real_rawbank_file_if_present() {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../VAVIS/RawBank/CZ3/Slova/zastavime.mp3");
    if !p.exists() {
        eprintln!("PŘESKOČENO: RawBank nenalezen");
        return;
    }
    let pcm = prepare_announcement(&[p], 48_000).unwrap();
    assert_eq!(pcm.channels, 2);
    assert_eq!(pcm.rate, 48_000);
    assert!(pcm.samples.len() > 48_000, "{}", pcm.samples.len());
    assert!(pcm.samples.iter().all(|s| s.is_finite() && s.abs() <= 1.0));
}

#[test]
fn restart_of_same_route_announces_again() {
    let now = Now { epoch_ms: 0, day_sec: 8.0 * 3600.0 };
    let mut s = VavisState::default();
    s.start_route(line_route(true), 0.0);
    s.apply(Action::ForceDepart, None, now);
    assert_eq!(s.apply(Action::SetRequestPressed { value: true }, None, now).len(), 1);
    s.apply(Action::SetRequestPressed { value: false }, None, now);
    s.apply(Action::Restart { delay_min: None }, None, now);
    s.apply(Action::ForceDepart, None, now);
    let fx = s.apply(Action::SetRequestPressed { value: true }, None, now);
    assert!(matches!(fx.as_slice(), [Effect::Announce(_)]), "po restartu jízdy má hlášení zaznít znovu: {fx:?}");
}

#[test]
fn announcement_without_vavis_dir_is_clear_error() {
    let req = AnnounceRequest { sr70: "5100007".into(), station_name: "X".into(), category: "Os".into() };
    let err = announcement_files(None, &req).unwrap_err();
    assert!(err.contains("Složka VAVIS"), "{err}");
    let (d, _cfg, _rb) = setup();
    assert_eq!(announcement_files(Some(d.path()), &req).unwrap().len(), 4);
}

#[test]
fn test_announcement_is_humoreska_and_praha_hl_n() {
    let (_d, cfg, rb) = setup();
    std::fs::write(rb.join("CZ3/R4/5457076.mp3"), b"").unwrap();
    let v = compose_test_announcement(&cfg, &rb).unwrap();
    assert_eq!(rel(&rb, &v), ["CZ3/Znelky/humoreska.mp3", "CZ3/Slova/prististanice.mp3", "CZ3/R4/5457076.mp3", "CZ3/Slova/zastavime.mp3"]);
}
