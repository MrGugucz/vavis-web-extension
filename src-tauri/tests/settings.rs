use vavis_web_extension::settings::*;

#[test]
fn old_settings_file_gets_default_shortcuts() {
    let s: Settings = serde_json::from_str(r#"{"port": 8081, "setupDone": true}"#).unwrap();
    assert_eq!(s.port, 8081);
    assert_eq!(s.shortcuts, Shortcuts::default());
    assert_eq!(s.shortcuts.request_stop.key.as_deref(), Some("F1"));
    assert_eq!(s.request_key_mode, RequestKeyMode::Toggle);
}

#[test]
fn shortcuts_roundtrip_in_camel_case() {
    let mut s = Settings::default();
    s.shortcuts.request_stop = Shortcut { key: Some("Ctrl+KeyN".into()), global: true };
    s.shortcuts.pin.key = None;
    s.request_key_mode = RequestKeyMode::Repeat;
    let json = serde_json::to_value(&s).unwrap();
    assert_eq!(json["shortcuts"]["requestStop"]["key"], "Ctrl+KeyN");
    assert_eq!(json["shortcuts"]["requestStop"]["global"], true);
    assert_eq!(json["requestKeyMode"], "repeat");
    let back: Settings = serde_json::from_value(json).unwrap();
    assert_eq!(back, s);
}

#[test]
fn shortcut_ids_match_frontend_actions() {
    let ids: Vec<&str> = Shortcuts::default().entries().iter().map(|(id, _)| *id).collect();
    assert_eq!(ids, ["requestStop", "waiting", "wcBroken", "message", "pin"]);
}

#[test]
fn accelerators_from_keyboard_codes_parse() {
    use tauri_plugin_global_shortcut::Shortcut as HotKey;
    for k in ["F1", "Ctrl+KeyN", "Ctrl+Alt+Digit1", "Shift+Numpad5", "Alt+F12"] {
        assert!(k.parse::<HotKey>().is_ok(), "{k}");
    }
}

#[test]
fn random_request_defaults_off_and_maps_to_engine_value() {
    use vavis_web_extension::settings::{RandomRequest, Settings};
    let s: Settings = serde_json::from_str("{}").unwrap();
    assert_eq!(s.random_request.percent(), None);
    assert_eq!(s.random_request.chance(), 33);
    assert_eq!(RandomRequest { enabled: true, percent: Some(0), one_in: 3 }.percent(), Some(1.0));
    // starší nastavení „1 ku 4“ → 25 %
    let s: Settings = serde_json::from_str(r#"{"randomRequest":{"enabled":true,"oneIn":4}}"#).unwrap();
    assert_eq!(s.random_request.percent(), Some(25.0));
    let s: Settings = serde_json::from_str(r#"{"randomRequest":{"enabled":true,"percent":40,"oneIn":4}}"#).unwrap();
    assert_eq!(s.random_request.percent(), Some(40.0));
}

#[test]
fn panel_fade_defaults_off_and_reaches_snapshot() {
    use vavis_web_extension::engine::state::{Action, VavisState};
    let s: Settings = serde_json::from_str("{}").unwrap();
    assert!(!s.panel_fade);
    let s: Settings = serde_json::from_str(r#"{"panelFade":true}"#).unwrap();
    assert!(s.panel_fade);
    let mut st = VavisState::default();
    st.apply(Action::SetPanelFade { value: true }, None, vavis_web_extension::model::Now { epoch_ms: 0, day_sec: 0.0 });
    assert_eq!(serde_json::to_value(&st).unwrap()["panelFade"], true);
}
