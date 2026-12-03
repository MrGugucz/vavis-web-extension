//! Obnova velikosti okna při monitorech s různým měřítkem (např. 4K 150 % + 2K 100 %).
//!
//! Plugin window-state okno nejdřív přesune a pak mu nastaví uloženou fyzickou velikost.
//! Okno ale vzniká na hlavním monitoru; jakmile se po změně velikosti ocitne na monitoru
//! s jiným měřítkem, Windows pošle WM_DPICHANGED a tao okno přepočítá (zmenší).
//! Při zavření se uloží už zmenšená velikost → okno se každým spuštěním zmenšovalo.
//! Řešení: po obnově stavu nastavíme uloženou fyzickou velikost znovu – okno je už
//! na správném monitoru, takže k dalšímu přepočtu nedojde.
use serde::Deserialize;
use tauri::{AppHandle, Manager, PhysicalSize, Runtime};
use tauri_plugin_window_state::{StateFlags, WindowExt};

/// Název souboru, kam plugin window-state ukládá stav (jeho výchozí hodnota).
pub const STATE_FILE: &str = ".window-state.json";

#[derive(Deserialize)]
struct Saved {
    width: u32,
    height: u32,
    #[serde(default)]
    maximized: bool,
}

/// Uložená fyzická velikost okna `label`; None, když chybí nebo bylo okno maximalizované.
pub fn saved_size(json: &str, label: &str) -> Option<(u32, u32)> {
    let map: std::collections::HashMap<String, Saved> = serde_json::from_str(json).ok()?;
    let s = map.get(label)?;
    (!s.maximized && s.width > 0 && s.height > 0).then_some((s.width, s.height))
}

/// Obnoví stav okna (poloha, velikost, maximalizace) a velikost pak nastaví ještě jednou.
pub fn restore<R: Runtime>(app: &AppHandle<R>, label: &str) {
    let Some(window) = app.get_webview_window(label) else { return };
    let saved = app
        .path()
        .app_config_dir()
        .ok()
        .and_then(|d| std::fs::read_to_string(d.join(STATE_FILE)).ok())
        .and_then(|json| saved_size(&json, label));
    let _ = window.restore_state(StateFlags::all());
    if let Some((width, height)) = saved {
        let _ = window.set_size(PhysicalSize { width, height });
    }
}
