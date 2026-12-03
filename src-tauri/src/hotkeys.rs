//! Globální klávesové zkratky – fungují, i když je aktivní hra. Stisk pošle oknu událost `shortcut`
//! s id akce (`requestStop`, `waiting`, …) a okno ji provede stejně jako po stisku v aplikaci.
//! Zkratky, které nejsou globální, obsluhuje okno samo (Dock.tsx).
use crate::settings::Shortcuts;
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, Runtime};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut as HotKey, ShortcutState};

/// Zaregistrované globální zkratky (id zkratky → id akce) a chyby z poslední registrace.
#[derive(Default)]
pub struct Hotkeys {
    actions: Mutex<HashMap<u32, &'static str>>,
    errors: Mutex<Vec<String>>,
}

impl Hotkeys {
    pub fn errors(&self) -> Vec<String> {
        self.errors.lock().unwrap().clone()
    }
}

pub fn action_label(action: &str) -> &'static str {
    match action {
        "requestStop" => "Na znamení",
        "waiting" => "Čekání na přípoj",
        "wcBroken" => "WC mimo provoz",
        "message" => "Operativní zpráva",
        "pin" => "Připnout obrazovku",
        _ => "Zkratka",
    }
}

pub fn plugin<R: Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, hk, event| {
            if event.state() != ShortcutState::Pressed {
                return;
            }
            let action = app.try_state::<Hotkeys>().and_then(|h| h.actions.lock().unwrap().get(&hk.id()).copied());
            if let Some(a) = action {
                let _ = app.emit_to("main", "shortcut", a);
            }
        })
        .build()
}

/// Zaregistruje globální zkratky podle nastavení (předchozí zruší). Vrátí srozumitelné chyby,
/// např. když klávesu už drží jiný program.
pub fn apply<R: Runtime>(app: &AppHandle<R>, shortcuts: &Shortcuts) -> Vec<String> {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    let mut actions = HashMap::new();
    let mut errors = Vec::new();
    for (action, sc) in shortcuts.entries() {
        let (true, Some(key)) = (sc.global, sc.key.as_deref()) else { continue };
        let res = key.parse::<HotKey>().map_err(|e| e.to_string()).and_then(|hk| {
            gs.register(hk).map_err(|_| "klávesu už používá jiný program nebo jiná zkratka".to_string())?;
            Ok(hk)
        });
        match res {
            Ok(hk) => {
                actions.insert(hk.id(), action);
            }
            Err(e) => errors.push(format!("{} ({}): {e}", action_label(action), key)),
        }
    }
    if let Some(h) = app.try_state::<Hotkeys>() {
        *h.actions.lock().unwrap() = actions;
        *h.errors.lock().unwrap() = errors.clone();
    }
    errors
}
