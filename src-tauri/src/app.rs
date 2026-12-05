//! Spojení všech částí v aplikaci: jádro, data VAVIS, RailDriver, feed, hlášení, server a příkazy pro okno.
use crate::announce::{output_devices, spawn_announce_service};
use crate::data::VavisData;
use crate::engine::runtime::{Engine, EngineHandle, EngineMsg};
use crate::engine::state::{Action, Effect};
use crate::model::TrainSummary;
use crate::network::{bind_free_port, list_lan_addresses, qr_svg, LanAddr};
use crate::raildriver::{RailDriver, RailDriverHandle};
use crate::server::{serve, EmbeddedAssets};
use crate::settings::Settings;
use crate::vavis_feed::{FeedHandle, VavisFeed};
use serde::Serialize;
use std::net::IpAddr;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

pub struct AppState {
    pub engine: EngineHandle,
    pub settings: Mutex<Settings>,
    pub data: Arc<Mutex<Option<Arc<VavisData>>>>,
    pub feed: FeedHandle,
    pub raildriver: RailDriverHandle,
    pub vavis_dir: tokio::sync::watch::Sender<Option<PathBuf>>,
    pub announcer: Arc<crate::announce::AnnouncerHandle>,
    pub port: Option<u16>,
    pub server_error: Option<String>,
}

fn is_vavis_dir(p: &Path) -> bool {
    p.join("Data/TimeTable.xml").exists() && p.join("Data/Stations.xml").exists()
}

/// Složka VAVIS: z nastavení, jinak hledá `VAVIS` vedle aplikace a v nadřazených složkách.
pub fn resolve_vavis_dir(settings: &Settings) -> Option<PathBuf> {
    if let Some(d) = settings.vavis_dir.as_ref().filter(|d| is_vavis_dir(d)) {
        return Some(d.clone());
    }
    let exe = std::env::current_exe().ok()?;
    let cwd = std::env::current_dir().ok();
    for start in [exe.parent().map(Path::to_path_buf), cwd].into_iter().flatten() {
        for dir in start.ancestors() {
            if is_vavis_dir(dir) {
                return Some(dir.to_path_buf());
            }
            let sib = dir.join("VAVIS");
            if is_vavis_dir(&sib) {
                return Some(sib);
            }
        }
    }
    None
}

fn traindata_path(vavis: &Option<PathBuf>) -> Option<PathBuf> {
    vavis.as_ref().map(|d| d.join("WebPanel/wwwroot/data/traindata.xml"))
}

/// Načte data VAVIS na pozadí a pošle je jádru.
fn load_data_async(dir: PathBuf, engine: EngineHandle, slot: Arc<Mutex<Option<Arc<VavisData>>>>) {
    std::thread::spawn(move || match VavisData::load(&dir) {
        Ok(d) => {
            let d = Arc::new(d);
            *slot.lock().unwrap() = Some(d.clone());
            engine.send(EngineMsg::SetData(d));
            // pro vývoj/ověření: VAVIS_AUTOLOAD=879 načte vlak hned po startu
            if let Ok(n) = std::env::var("VAVIS_AUTOLOAD") {
                engine.send(EngineMsg::Action(Action::LoadRoute { number: n, variant_id: None }));
            }
        }
        Err(e) => log::error!("Data VAVIS se nepodařilo načíst z {}: {e}", dir.display()),
    });
}

/// Spustí vše (musí běžet uvnitř tokio runtime).
pub fn start() -> AppState {
    let settings = Settings::load();
    let vavis = resolve_vavis_dir(&settings);
    let engine = Engine::spawn(None);
    let data = Arc::new(Mutex::new(None));
    if let Some(d) = &vavis {
        load_data_async(d.clone(), engine.clone(), data.clone());
    }
    engine.send(EngineMsg::Action(Action::SetGpsPredict { value: settings.gps_predict }));
    engine.send(EngineMsg::Action(Action::SetLiveDelay { value: settings.live_delay }));
    engine.send(EngineMsg::Action(Action::SetPanelFade { value: settings.panel_fade }));
    engine.send(EngineMsg::Action(Action::SetRandomRequest { percent: settings.random_request.percent() }));
    let feed = VavisFeed::spawn(settings.ws_url.clone(), traindata_path(&vavis), engine.clone());
    let raildriver = RailDriver::spawn(settings.dll_path.clone(), speed_override(&settings), engine.clone());
    let (vavis_dir, dir_rx) = tokio::sync::watch::channel(vavis.clone());
    let announcer = spawn_announce_service(dir_rx, data.clone(), engine.clone(), settings.audio_device.clone());

    // efekty jádra, které patří jinam (změna adresy feedu)
    let mut fx = engine.subscribe_effects();
    let feed_url = feed.clone();
    tokio::spawn(async move {
        loop {
            match fx.recv().await {
                Ok(Effect::ReconnectFeed(url)) => feed_url.set_url(url),
                Ok(_) => {}
                Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => {}
                Err(_) => break,
            }
        }
    });

    let (port, server_error) = match bind_free_port(settings.port) {
        Ok((listener, port)) => {
            let e = engine.clone();
            tokio::spawn(async move {
                if let Err(err) = serve(listener, e, Arc::new(EmbeddedAssets)).await {
                    log::error!("Server skončil: {err}");
                }
            });
            (Some(port), None)
        }
        Err(e) => (None, Some(format!("Žádný volný port od {}: {e}", settings.port))),
    };

    AppState { engine, settings: Mutex::new(settings), data, feed, raildriver, vavis_dir, announcer, port, server_error }
}

// ---------- příkazy pro okno ----------

type St<'a> = tauri::State<'a, AppState>;

#[tauri::command]
pub fn engine_action(state: St, action: Action) {
    state.engine.send(EngineMsg::Action(action));
}

#[tauri::command]
pub fn search_trains(state: St, query: String) -> Vec<TrainSummary> {
    state.data.lock().unwrap().as_ref().map(|d| d.search_trains(&query, 30)).unwrap_or_default()
}

#[tauri::command]
pub fn get_reasons(state: St) -> Vec<String> {
    state.data.lock().unwrap().as_ref().map(|d| d.reasons()).unwrap_or_default()
}

/// Důvody z Parameters.json, pro které má souprava nahrávku daného operativního hlášení.
#[tauri::command]
pub fn get_operative_reasons(state: St, kind: String) -> Vec<String> {
    let reasons = state.data.lock().unwrap().as_ref().map(|d| d.reasons()).unwrap_or_default();
    let Some(dir) = state.vavis_dir.borrow().clone() else { return Vec::new() };
    let Ok(cfg) = crate::announce::VavisConfig::load(&dir) else { return Vec::new() };
    crate::announce::operative_reasons(&cfg, &dir.join("RawBank"), &kind, &reasons)
}

#[tauri::command]
pub fn get_settings(state: St) -> Settings {
    state.settings.lock().unwrap().clone()
}

/// Uloží nastavení a hned použije, co jde bez restartu (port a zvukový výstup až po restartu).
/// Vrací chyby globálních zkratek (prázdné = vše v pořádku).
#[tauri::command]
pub fn save_settings(app: tauri::AppHandle, state: St, settings: Settings) -> Result<Vec<String>, String> {
    let old = state.settings.lock().unwrap().clone();
    settings.save().map_err(|e| format!("Nastavení se nepodařilo uložit: {e}"))?;
    let shortcut_errors = if settings.shortcuts != old.shortcuts {
        crate::hotkeys::apply(&app, &settings.shortcuts)
    } else {
        tauri::Manager::state::<crate::hotkeys::Hotkeys>(&app).errors()
    };
    if settings.ws_url != old.ws_url {
        state.engine.send(EngineMsg::Action(Action::SetWsUrl { value: settings.ws_url.clone() }));
    }
    if settings.random_request != old.random_request {
        state.engine.send(EngineMsg::Action(Action::SetRandomRequest { percent: settings.random_request.percent() }));
    }
    if settings.panel_fade != old.panel_fade {
        state.engine.send(EngineMsg::Action(Action::SetPanelFade { value: settings.panel_fade }));
    }
    if settings.live_delay != old.live_delay {
        state.engine.send(EngineMsg::Action(Action::SetLiveDelay { value: settings.live_delay }));
    }
    if settings.gps_predict != old.gps_predict {
        state.engine.send(EngineMsg::Action(Action::SetGpsPredict { value: settings.gps_predict }));
    }
    if settings.dll_path != old.dll_path {
        state.raildriver.set_path(settings.dll_path.clone());
    }
    if settings.speed_controller != old.speed_controller || settings.speed_unit != old.speed_unit {
        state.raildriver.set_speed_override(speed_override(&settings));
    }
    if settings.vavis_dir != old.vavis_dir {
        let dir = resolve_vavis_dir(&settings);
        // hlášení i záložní soubor feedu musí jít z nové složky, nejen data
        state.vavis_dir.send_replace(dir.clone());
        state.feed.set_traindata_path(traindata_path(&dir));
        if let Some(d) = dir {
            load_data_async(d, state.engine.clone(), state.data.clone());
        }
    }
    *state.settings.lock().unwrap() = settings;
    Ok(shortcut_errors)
}

/// Chyby z poslední registrace globálních zkratek.
#[tauri::command]
pub fn shortcut_errors(hotkeys: tauri::State<'_, crate::hotkeys::Hotkeys>) -> Vec<String> {
    hotkeys.errors()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkInfo {
    addresses: Vec<LanAddr>,
    selected: Option<IpAddr>,
    port: u16,
    obs_url: String,
    panel_url: String,
    qr_svg: String,
    server_error: Option<String>,
    vavis_dir: Option<String>,
}

#[tauri::command]
pub fn network_info(state: St) -> Result<NetworkInfo, String> {
    let port = state.port.ok_or_else(|| state.server_error.clone().unwrap_or_else(|| "Server neběží".into()))?;
    let settings = state.settings.lock().unwrap().clone();
    let addresses = list_lan_addresses();
    let selected = settings.lan_ip.filter(|ip| addresses.iter().any(|a| a.ip == *ip)).or_else(|| addresses.iter().find(|a| a.preferred).map(|a| a.ip));
    let host = selected.map(|ip| ip.to_string()).unwrap_or_else(|| "localhost".into());
    let panel_url = format!("http://{host}:{port}/panel");
    Ok(NetworkInfo {
        qr_svg: qr_svg(&panel_url),
        obs_url: format!("http://127.0.0.1:{port}/obs"),
        panel_url,
        addresses,
        selected,
        port,
        server_error: state.server_error.clone(),
        vavis_dir: resolve_vavis_dir(&settings).map(|d| d.display().to_string()),
    })
}

#[tauri::command]
pub fn audio_devices() -> Vec<String> {
    output_devices()
}

#[tauri::command]
pub async fn pick_vavis_dir(app: tauri::AppHandle) -> Option<String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = app.dialog().file().set_title("Vyberte složku VAVIS (obsahuje Data\\TimeTable.xml)").blocking_pick_folder()?;
    let p = picked.into_path().ok()?;
    Some(p.display().to_string())
}

/// Výběr složky RailWorks (nebo knihovny Steamu): DLL v ní najdeme sami, ať se nemusí do plugins.
#[tauri::command]
pub async fn pick_railworks_dir(app: tauri::AppHandle) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let Some(picked) = app.dialog().file().set_title("Vyberte složku RailWorks (Train Simulator Classic)").blocking_pick_folder() else {
        return Ok(None);
    };
    let dir = picked.into_path().map_err(|e| e.to_string())?;
    match crate::raildriver::resolve_dll(&dir) {
        Some(p) => Ok(Some(p.display().to_string())),
        None => Err(format!("V „{}“ jsem RailDriver64.dll nenašel. Vyber složku RailWorks (v ní je plugins) nebo přímo DLL.", dir.display())),
    }
}

#[tauri::command]
pub async fn pick_dll_path(app: tauri::AppHandle) -> Option<String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = app.dialog().file().set_title("Vyberte RailDriver64.dll").add_filter("RailDriver64.dll", &["dll"]).blocking_pick_file()?;
    let p = picked.into_path().ok()?;
    Some(p.display().to_string())
}

/// Zkušební hlášení z průvodce (na aktuálně používaném zvukovém výstupu).
#[tauri::command]
pub fn test_announcement(state: St) -> Result<(), String> {
    let dir = state.vavis_dir.borrow().clone().ok_or("Složka VAVIS není nastavena")?;
    let cfg = crate::announce::VavisConfig::load(&dir).map_err(|e| e.to_string())?;
    let files = crate::announce::compose_test_announcement(&cfg, &dir.join("RawBank")).map_err(|e| e.to_string())?;
    state.announcer.play(files);
    Ok(())
}

/// Ručně vybraný rychloměr z Nastavení pro vlákno RailDriveru.
fn speed_override(settings: &Settings) -> crate::raildriver::SpeedOverride {
    settings.speed_controller.clone().filter(|n| !n.is_empty()).map(|n| (n, settings.speed_unit.kph()))
}
