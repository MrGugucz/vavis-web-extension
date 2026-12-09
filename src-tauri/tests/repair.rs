// Opravy souborů VAVIS (repair.rs): zálohy, kontrola, vrácení.
use std::path::{Path, PathBuf};
use vavis_web_extension::repair::*;

const TT_OLD: &str = include_str!("fixtures/mini_vavis/Data/TimeTable.xml");
const TT_NEW: &str = r#"<?xml version="1.0" encoding="utf-8"?>
<Trains>
  <Train number="2">
    <Variant id="1" name="" gong="">
      <stops>
        <Stop sr70="100" category="Os" deptime="09:00:00" />
        <Stop sr70="101" arrtime="09:10:00" />
      </stops>
    </Variant>
  </Train>
</Trains>
"#;
const CONFIG: &str = r#"<config><selectedComposition id="A" /><trainCompositions><composition id="A"><vehicle type="A" /></composition></trainCompositions><vehicles><vehicle type="A" langFolders="CZ3" /></vehicles></config>"#;

struct Env {
    _tmp: tempfile::TempDir,
    vavis: PathBuf,
    fixes: PathBuf,
    backups: PathBuf,
}

fn env() -> Env {
    let tmp = tempfile::tempdir().unwrap();
    let vavis = tmp.path().join("VAVIS");
    std::fs::create_dir_all(vavis.join("Data")).unwrap();
    std::fs::write(vavis.join("Data/TimeTable.xml"), TT_OLD).unwrap();
    let fixes = tmp.path().join("opravy");
    std::fs::create_dir_all(&fixes).unwrap();
    std::fs::write(fixes.join("TimeTable.xml"), TT_NEW).unwrap();
    let backups = tmp.path().join("zalohy");
    Env { vavis, fixes, backups, _tmp: tmp }
}

fn read(p: &Path) -> String {
    std::fs::read_to_string(p).unwrap()
}

fn tt() -> &'static RepairTarget {
    target("timetable").unwrap()
}

#[test]
fn apply_replaces_file_and_keeps_backup() {
    let e = env();
    let backup = apply(&e.vavis, tt(), &e.fixes.join("TimeTable.xml"), &e.backups).unwrap().unwrap();
    assert_eq!(read(&e.vavis.join("Data/TimeTable.xml")), TT_NEW);
    assert_eq!(read(&backup), TT_OLD);
    assert!(backup.starts_with(&e.backups));
    // žádný dočasný soubor nezůstal ve VAVIS
    let left: Vec<_> = std::fs::read_dir(e.vavis.join("Data")).unwrap().map(|x| x.unwrap().file_name()).collect();
    assert_eq!(left.len(), 1, "{left:?}");
}

#[test]
fn invalid_source_is_rejected_and_vavis_untouched() {
    let e = env();
    let bad = e.fixes.join("bad.xml");
    std::fs::write(&bad, "<Trains></Trains>").unwrap();
    assert!(apply(&e.vavis, tt(), &bad, &e.backups).is_err());
    std::fs::write(&bad, "").unwrap();
    assert!(apply(&e.vavis, tt(), &bad, &e.backups).is_err());
    std::fs::write(&bad, "<config><nezavreno>").unwrap();
    assert!(apply(&e.vavis, target("config").unwrap(), &bad, &e.backups).is_err());
    assert_eq!(read(&e.vavis.join("Data/TimeTable.xml")), TT_OLD);
    assert!(!e.backups.exists(), "při chybě se nic nezálohuje");
}

#[test]
fn config_without_original_has_no_backup() {
    let e = env();
    let src = e.fixes.join("Config.xml");
    std::fs::write(&src, CONFIG).unwrap();
    let backup = apply(&e.vavis, target("config").unwrap(), &src, &e.backups).unwrap();
    assert!(backup.is_none());
    assert_eq!(read(&e.vavis.join("Data/Config.xml")), CONFIG);
}

#[test]
fn status_reports_applied_and_backups() {
    let e = env();
    let st = status(&e.vavis, Some(&e.fixes), &e.backups);
    let t = st.iter().find(|s| s.id == "timetable").unwrap();
    assert!(t.target_exists && t.bundled_fix.is_some() && !t.applied && t.backups.is_empty());
    let c = st.iter().find(|s| s.id == "config").unwrap();
    assert!(!c.target_exists && c.bundled_fix.is_none());

    apply(&e.vavis, tt(), &e.fixes.join("TimeTable.xml"), &e.backups).unwrap();
    let st = status(&e.vavis, Some(&e.fixes), &e.backups);
    let t = st.iter().find(|s| s.id == "timetable").unwrap();
    assert!(t.applied);
    assert_eq!(t.backups.len(), 1);
    assert!(t.backups[0].starts_with("TimeTable-") && t.backups[0].ends_with(".xml"));
}

#[test]
fn restore_brings_back_original_and_is_itself_undoable() {
    let e = env();
    apply(&e.vavis, tt(), &e.fixes.join("TimeTable.xml"), &e.backups).unwrap();
    let name = list_backups(&e.backups, tt()).remove(0);
    restore(&e.vavis, tt(), &name, &e.backups).unwrap();
    assert_eq!(read(&e.vavis.join("Data/TimeTable.xml")), TT_OLD);
    // vrácení taky zazálohovalo opravenou verzi
    assert_eq!(list_backups(&e.backups, tt()).len(), 2);
}

// ---------- dodané opravy a hlas Bee238 ----------

const SHIPPED_CONFIG: &str = include_str!("../resources/opravy/Config.xml");

fn shipped(name: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources/opravy").join(name)
}

#[test]
fn shipped_fixes_pass_validation() {
    validate(tt(), &shipped("TimeTable.xml")).unwrap();
    validate(target("config").unwrap(), &shipped("Config.xml")).unwrap();
}

#[test]
fn reads_voice_of_shipped_config() {
    let v = read_voice(SHIPPED_CONFIG).unwrap();
    assert_eq!(v.selected_composition, "Bee238");
    assert_eq!(v.gong, Some(Gong::New));
    assert_eq!(v.voice, Some(Voice::Kacena));
    assert_eq!(v.train_name, Some(false));
}

#[test]
fn edits_only_the_bee238_vehicle() {
    let s = VoiceSettings { gong: Gong::Old, voice: Voice::Andula, train_name: true };
    let out = edit_voice(SHIPPED_CONFIG, s).unwrap();
    assert!(out.contains(r#"<vehicle type="Bee238" langFolders="CZ4,GB2" gongType="gong" Humoreska="true" announceTrainName="true" />"#), "{out}");
    // ostatní vozy, řazení a komentáře beze změny
    let changed: Vec<_> = SHIPPED_CONFIG.lines().zip(out.lines()).filter(|(a, b)| a != b).collect();
    assert_eq!(changed.len(), 1, "{changed:?}");
    assert_eq!(SHIPPED_CONFIG.lines().count(), out.lines().count());
    let v = read_voice(&out).unwrap();
    assert_eq!((v.gong, v.voice, v.train_name), (Some(Gong::Old), Some(Voice::Andula), Some(true)));
    // a zpátky
    let back = edit_voice(&out, VoiceSettings { gong: Gong::New, voice: Voice::Kacena, train_name: false }).unwrap();
    assert_eq!(back, SHIPPED_CONFIG);
}

#[test]
fn adds_missing_attributes_and_cz_folder() {
    let xml = r#"<config><selectedComposition id="Bee238" /><trainCompositions><composition id="Bee238"><vehicle type="Bee238" /></composition></trainCompositions><vehicles><vehicle type="Bee238" langFolders="GB2" /></vehicles></config>"#;
    let out = edit_voice(xml, VoiceSettings { gong: Gong::New, voice: Voice::Kacena, train_name: true }).unwrap();
    assert!(out.contains(r#"<composition id="Bee238"><vehicle type="Bee238" /></composition>"#), "řazení se nemění: {out}");
    let v = read_voice(&out).unwrap();
    assert_eq!((v.gong, v.voice, v.train_name), (Some(Gong::New), Some(Voice::Kacena), Some(true)));
    assert_eq!(v.raw_lang_folders.as_deref(), Some("CZ3,GB2"));
}

#[test]
fn unknown_values_read_as_none() {
    let xml = SHIPPED_CONFIG.replace(r#"langFolders="CZ3,GB2" gongType="gong1""#, r#"langFolders="CZ5" gongType="gong7""#);
    let v = read_voice(&xml).unwrap();
    assert_eq!((v.gong, v.voice), (None, None));
    assert_eq!(v.raw_gong.as_deref(), Some("gong7"));
}

#[test]
fn set_voice_writes_with_backup_and_keeps_bom() {
    let e = env();
    let cfg = e.vavis.join("Data/Config.xml");
    std::fs::write(&cfg, format!("\u{feff}{SHIPPED_CONFIG}")).unwrap();
    let s = VoiceSettings { gong: Gong::Old, voice: Voice::Andula, train_name: true };
    let backup = set_voice(&e.vavis, s, &e.backups).unwrap().unwrap();
    assert_eq!(read(&backup), format!("\u{feff}{SHIPPED_CONFIG}"));
    let now = read(&cfg);
    assert!(now.starts_with('\u{feff}'));
    assert_eq!(voice_status(&e.vavis).unwrap().voice, Some(Voice::Andula));
    // stejné nastavení znovu = nic se nezapíše ani nezálohuje
    assert!(set_voice(&e.vavis, s, &e.backups).unwrap().is_none());
    assert_eq!(list_backups(&e.backups, target("config").unwrap()).len(), 1);
}

#[test]
fn restore_accepts_only_backup_names() {
    let e = env();
    for bad in ["../VAVIS/Data/TimeTable.xml", "..\\x\\TimeTable-1.xml", "Config-20260101-000000.xml", "TimeTable-nic.xml"] {
        assert!(restore(&e.vavis, tt(), bad, &e.backups).is_err(), "{bad}");
    }
}
