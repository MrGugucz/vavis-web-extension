use vavis_web_extension::window_size::saved_size;

const STATE: &str = r#"{
  "main": { "width": 1280, "height": 800, "x": -1432, "y": 1120, "prev_x": -1433, "prev_y": 1121,
            "maximized": false, "visible": true, "decorated": true, "fullscreen": false }
}"#;

#[test]
fn saved_size_reads_physical_size_of_window() {
    assert_eq!(saved_size(STATE, "main"), Some((1280, 800)));
}

#[test]
fn saved_size_is_none_for_unknown_window_or_bad_file() {
    assert_eq!(saved_size(STATE, "other"), None);
    assert_eq!(saved_size("not json", "main"), None);
}

#[test]
fn saved_size_is_none_when_window_was_maximized() {
    let s = STATE.replace("\"maximized\": false", "\"maximized\": true");
    assert_eq!(saved_size(&s, "main"), None);
}
