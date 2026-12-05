//! Čtení rychlosti a GPS z RailDriver64.dll (Train Simulator Classic).
//! Port `vavis2.3/raildriver.ps1` + normalizace z `api/vavis/live/route.ts`.
use crate::engine::runtime::{EngineHandle, EngineMsg, RailDriverStatus};
use crate::model::LiveTelemetry;
use regex::Regex;
use std::ffi::{c_char, CStr};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const DLL_TAIL: &str = r"RailWorks\plugins\RailDriver64.dll";
pub const GPS_LAT_ID: i32 = 400;
pub const GPS_LON_ID: i32 = 401;
/// Čas dne ve hře: hodiny, minuty, sekundy (virtuální ID jako 400/401; viz py-raildriver get_current_time).
pub const TIME_IDS: [i32; 3] = [406, 407, 408];

/// Surové h/m/s z DLL → sekundy od půlnoci; mimo rozsah (−99 = nedostupné) → None.
pub fn game_time_of_day(h: f32, m: f32, s: f32) -> Option<f64> {
    let ok = |v: f32, max: f32| v.is_finite() && v >= 0.0 && v < max;
    (ok(h, 24.0) && ok(m, 60.0) && ok(s, 61.0)).then(|| h.floor() as f64 * 3600.0 + m.floor() as f64 * 60.0 + s as f64)
}
const MPH_TO_KMH: f64 = 1.609344;

const DLL_NAME: &str = "RailDriver64.dll";

/// Z cesty od uživatele najde RailDriver64.dll: přímo soubor, nebo složka RailWorks, plugins,
/// knihovna Steamu (…\SteamLibrary) či její steamapps – ať nemusí proklikávat až do plugins.
pub fn resolve_dll(p: &Path) -> Option<PathBuf> {
    if p.is_file() {
        return Some(p.to_path_buf());
    }
    if !p.is_dir() {
        return None;
    }
    [
        DLL_NAME,
        r"plugins\RailDriver64.dll",
        DLL_TAIL,
        r"common\RailWorks\plugins\RailDriver64.dll",
        r"steamapps\common\RailWorks\plugins\RailDriver64.dll",
    ]
    .iter()
    .map(|t| p.join(t))
    .find(|c| c.is_file())
}

/// Cesty knihoven z libraryfolders.vdf Steamu (řádky `"path"  "D:\SteamLibrary"`).
pub fn parse_library_folders(vdf: &str) -> Vec<PathBuf> {
    let re = Regex::new(r#"(?m)^\s*"path"\s+"([^"]+)""#).unwrap();
    re.captures_iter(vdf).map(|c| PathBuf::from(c[1].replace(r"\\", r"\"))).collect()
}

/// Kořen Steamu z registru (instalace může být kdekoli, nejen v Program Files).
#[cfg(windows)]
fn steam_root_from_registry() -> Vec<PathBuf> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let mut out = Vec::new();
    for (key, value) in [(r"HKCU\Software\Valve\Steam", "SteamPath"), (r"HKLM\SOFTWARE\WOW6432Node\Valve\Steam", "InstallPath")] {
        let Ok(o) = std::process::Command::new("reg").args(["query", key, "/v", value]).creation_flags(CREATE_NO_WINDOW).output() else { continue };
        let text = String::from_utf8_lossy(&o.stdout);
        if let Some(line) = text.lines().find(|l| l.contains("REG_SZ")) {
            if let Some(v) = line.split("REG_SZ").nth(1) {
                out.push(PathBuf::from(v.trim().replace('/', r"\")));
            }
        }
    }
    out
}
#[cfg(not(windows))]
fn steam_root_from_registry() -> Vec<PathBuf> {
    Vec::new()
}

/// Knihovny Steamu (kořen + všechny z libraryfolders.vdf); zjišťuje se jednou za běh.
fn steam_libraries() -> &'static [PathBuf] {
    static LIBS: std::sync::OnceLock<Vec<PathBuf>> = std::sync::OnceLock::new();
    LIBS.get_or_init(|| {
        let mut roots = steam_root_from_registry();
        roots.push(PathBuf::from(r"C:\Program Files (x86)\Steam"));
        let mut libs: Vec<PathBuf> = Vec::new();
        for r in roots {
            if let Ok(vdf) = std::fs::read_to_string(r.join(r"steamapps\libraryfolders.vdf")) {
                libs.extend(parse_library_folders(&vdf));
            }
            libs.push(r);
        }
        let mut seen = std::collections::HashSet::new();
        libs.retain(|p| seen.insert(p.to_string_lossy().to_lowercase()));
        libs
    })
}

/// Obvyklá umístění DLL: nejdřív knihovny Steamu podle Steamu samotného, pak odhad na discích C–N.
pub fn find_dll_candidates() -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = steam_libraries().iter().map(|l| l.join(r"steamapps\common").join(DLL_TAIL)).collect();
    for d in 'C'..='N' {
        for base in [r"SteamLibrary\steamapps\common", r"Steam\steamapps\common", r"Program Files (x86)\Steam\steamapps\common", r"Program Files\Steam\steamapps\common"] {
            out.push(PathBuf::from(format!(r"{d}:\{base}\{DLL_TAIL}")));
        }
    }
    out
}

/// První existující kandidát.
pub fn autodetect_dll() -> Option<PathBuf> {
    find_dll_candidates().into_iter().find(|p| p.exists())
}

pub fn parse_controller_list(raw: &str) -> Vec<String> {
    raw.split("::").map(str::trim).filter(|s| !s.is_empty()).map(String::from).collect()
}

/// Index rychloměru a zda je v km/h. Pořadí: SpeedometerMPH → SpeedometerKPH → první speedometer*.
pub fn pick_speed_controller(names: &[String]) -> Option<(usize, bool)> {
    if let Some(i) = names.iter().position(|n| n.eq_ignore_ascii_case("SpeedometerMPH")) {
        return Some((i, false));
    }
    if let Some(i) = names.iter().position(|n| n.eq_ignore_ascii_case("SpeedometerKPH")) {
        return Some((i, true));
    }
    names.iter().position(|n| n.to_ascii_lowercase().starts_with("speedometer")).map(|i| (i, name_is_kph(&names[i])))
}

/// Název řadiče naznačuje km/h (kph, km/h, …).
fn name_is_kph(name: &str) -> bool {
    Regex::new(r"(?i)kph|km[\\/_ ]?h|km$").unwrap().is_match(name)
}

/// Ruční volba rychloměru: název řadiče a jednotka (None = podle názvu).
pub type SpeedOverride = Option<(String, Option<bool>)>;

/// Rychloměr s ruční volbou: když lokomotiva řadič s tím názvem má, použije se; jinak automaticky.
/// Vrací (index, km/h, ručně).
pub fn pick_speed_with_override(names: &[String], choice: &SpeedOverride) -> Option<(usize, bool, bool)> {
    if let Some((name, unit)) = choice {
        if let Some(i) = names.iter().position(|n| n == name) {
            let kph = unit.unwrap_or_else(|| name_is_kph(name));
            return Some((i, kph, true));
        }
    }
    pick_speed_controller(names).map(|(i, kph)| (i, kph, false))
}

/// Surové hodnoty z DLL → telemetrie. −99/mimo rozsah/0,0 = bez GPS, záporná rychlost = žádná.
pub fn normalize_telemetry(lat: f32, lon: f32, speed_raw: Option<(f32, bool)>, ts: i64) -> Option<LiveTelemetry> {
    let (lat, lon) = (lat as f64, lon as f64);
    let has_gps = lat.is_finite() && lat > -98.0 && lat <= 90.0 && lon.is_finite() && lon > -98.0 && lon <= 180.0 && (lat != 0.0 || lon != 0.0);
    let (mut speed_kmh, mut speed_mph) = (None, None);
    if let Some((v, kph)) = speed_raw {
        let v = v as f64;
        if v.is_finite() && v >= 0.0 {
            if kph {
                speed_kmh = Some(v);
            } else {
                speed_mph = Some(v);
                speed_kmh = Some(v * MPH_TO_KMH);
            }
        }
    }
    if !has_gps && speed_kmh.is_none() {
        return None;
    }
    Some(LiveTelemetry {
        lat: has_gps.then_some(lat),
        lon: has_gps.then_some(lon),
        speed_kmh,
        speed_mph,
        ts,
        source: Some("raildriver".into()),
    })
}

type FnConnected = unsafe extern "C" fn(i32);
type FnList = unsafe extern "C" fn() -> *const c_char;
type FnValue = unsafe extern "C" fn(i32, i32) -> f32;

struct Dll {
    _lib: libloading::Library,
    connected: FnConnected,
    list: FnList,
    value: FnValue,
}

impl Dll {
    fn open(path: &Path) -> Result<Dll, String> {
        if !path.exists() {
            return Err(format!("RailDriver64.dll nenalezena: {}", path.display()));
        }
        // SAFETY: knihovna je RailDriver64.dll z instalace TSC; signatury odpovídají raildriver.ps1 (cdecl).
        unsafe {
            let lib = libloading::Library::new(path).map_err(|e| format!("DLL se nepodařilo nahrát: {e}"))?;
            let connected = *lib.get::<FnConnected>(b"SetRailDriverConnected\0").map_err(|e| e.to_string())?;
            let list = *lib.get::<FnList>(b"GetControllerList\0").map_err(|e| e.to_string())?;
            let value = *lib.get::<FnValue>(b"GetControllerValue\0").map_err(|e| e.to_string())?;
            Ok(Dll { _lib: lib, connected, list, value })
        }
    }
    fn set_connected(&self) {
        unsafe { (self.connected)(1) }
    }
    fn names(&self) -> Vec<String> {
        let p = unsafe { (self.list)() };
        if p.is_null() {
            return vec![];
        }
        parse_controller_list(&unsafe { CStr::from_ptr(p) }.to_string_lossy())
    }
    fn value(&self, id: i32) -> f32 {
        unsafe { (self.value)(id, 0) }
    }
}

fn epoch_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

/// Běžící čtení DLL; při zahození se vlákno ukončí.
pub struct RailDriverHandle {
    path: Arc<Mutex<Option<PathBuf>>>,
    speed: Arc<Mutex<SpeedOverride>>,
    changed: Arc<AtomicBool>,
    stop: Arc<AtomicBool>,
}

impl RailDriverHandle {
    /// Změna cesty k DLL (None = automatické hledání).
    pub fn set_path(&self, path: Option<PathBuf>) {
        *self.path.lock().unwrap() = path;
        self.changed.store(true, Ordering::SeqCst);
    }

    /// Ručně vybraný rychloměr (None = automaticky). Projeví se do sekundy, bez znovunačtení DLL.
    pub fn set_speed_override(&self, choice: SpeedOverride) {
        *self.speed.lock().unwrap() = choice;
    }
}

impl Drop for RailDriverHandle {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
    }
}

pub struct RailDriver;

impl RailDriver {
    pub fn spawn(path: Option<PathBuf>, speed: SpeedOverride, engine: EngineHandle) -> RailDriverHandle {
        let h = RailDriverHandle {
            path: Arc::new(Mutex::new(path)),
            speed: Arc::new(Mutex::new(speed)),
            changed: Arc::new(AtomicBool::new(false)),
            stop: Arc::new(AtomicBool::new(false)),
        };
        let (path, speed, changed, stop) = (h.path.clone(), h.speed.clone(), h.changed.clone(), h.stop.clone());
        std::thread::Builder::new()
            .name("raildriver".into())
            .spawn(move || run(path, speed, changed, stop, engine))
            .expect("vlákno RailDriver");
        h
    }
}

fn run(path: Arc<Mutex<Option<PathBuf>>>, speed_choice: Arc<Mutex<SpeedOverride>>, changed: Arc<AtomicBool>, stop: Arc<AtomicBool>, engine: EngineHandle) {
    let mut dll: Option<Dll> = None;
    let mut status = RailDriverStatus::default();
    let mut last_sent: Option<RailDriverStatus> = None;
    let mut retry_in = 0u32;
    let mut n: u64 = 0;
    let mut speed: Option<(usize, bool)> = None;
    let mut applied_choice: SpeedOverride = None;
    while !stop.load(Ordering::SeqCst) {
        if changed.swap(false, Ordering::SeqCst) {
            dll = None;
            retry_in = 0;
        }
        if dll.is_none() {
            if retry_in == 0 {
                // uživatel mohl vybrat i jen složku RailWorks – DLL v ní dohledáme
                let user = path.lock().unwrap().clone();
                let p = match &user {
                    Some(u) => resolve_dll(u),
                    None => autodetect_dll(),
                };
                status = RailDriverStatus { dll_path: p.as_ref().or(user.as_ref()).map(|p| p.display().to_string()), ..Default::default() };
                match p.as_deref().map(Dll::open) {
                    Some(Ok(d)) => {
                        dll = Some(d);
                        status.loaded = true;
                        n = 0;
                        speed = None;
                    }
                    Some(Err(e)) => status.error = Some(e),
                    None => {
                        status.error = Some(match &user {
                            Some(u) => format!("V „{}“ jsem RailDriver64.dll nenašel – vyber složku RailWorks nebo přímo DLL", u.display()),
                            None => "RailDriver64.dll nenalezena – vyber složku RailWorks v pohledu RailDriver".into(),
                        })
                    }
                }
                retry_in = 5;
            }
            retry_in = retry_in.saturating_sub(1);
        }
        if let Some(d) = &dll {
            n += 1;
            d.set_connected();
            let period = if speed.is_some() { 10 } else { 3 };
            let choice = speed_choice.lock().unwrap().clone();
            if n % period == 1 || choice != applied_choice {
                let names = if n % period == 1 { d.names() } else { status.controllers.clone() };
                if names != status.controllers || choice != applied_choice {
                    let picked = pick_speed_with_override(&names, &choice);
                    speed = picked.map(|(i, kph, _)| (i, kph));
                    status.speed_controller = picked.map(|(i, _, _)| names[i].clone());
                    status.speed_kph = picked.is_some_and(|(_, kph, _)| kph);
                    status.speed_manual = picked.is_some_and(|(_, _, manual)| manual);
                    status.controllers = names;
                    applied_choice = choice;
                }
            }
            // živé hodnoty všech řadičů – podle nich jde poznat, který je opravdu rychloměr
            status.controller_values = (0..status.controllers.len()).map(|i| d.value(i as i32)).collect();
            let sp = speed.map(|(i, kph)| (d.value(i as i32), kph));
            let t = normalize_telemetry(d.value(GPS_LAT_ID), d.value(GPS_LON_ID), sp, epoch_ms());
            if let Some(t) = &t {
                engine.send(EngineMsg::Telemetry(t.clone()));
                // čas jen při jízdě (telemetrie platí) – v menu hry by byl nesmyslný
                if let Some(day) = game_time_of_day(d.value(TIME_IDS[0]), d.value(TIME_IDS[1]), d.value(TIME_IDS[2])) {
                    engine.send(EngineMsg::GameTime(day));
                }
            }
            status.last_value = t;
        }
        // stav posílat jen při změně (bez poslední hodnoty, ta se mění pořád) + občas s hodnotou
        let mut cmp = status.clone();
        cmp.last_value = None;
        cmp.controller_values.clear();
        if last_sent.as_ref() != Some(&cmp) || n % 5 == 1 || !status.controller_values.is_empty() {
            engine.send(EngineMsg::RailDriverStatus(status.clone()));
            last_sent = Some(cmp);
        }
        std::thread::sleep(Duration::from_millis(1000));
    }
}
