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

/// Obvyklá umístění DLL (disky C–N, knihovny Steamu).
pub fn find_dll_candidates() -> Vec<PathBuf> {
    let mut out = Vec::new();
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
    let kph = Regex::new(r"(?i)kph|km[\\/_ ]?h|km$").unwrap();
    names
        .iter()
        .position(|n| n.to_ascii_lowercase().starts_with("speedometer"))
        .map(|i| (i, kph.is_match(&names[i])))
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
    changed: Arc<AtomicBool>,
    stop: Arc<AtomicBool>,
}

impl RailDriverHandle {
    /// Změna cesty k DLL (None = automatické hledání).
    pub fn set_path(&self, path: Option<PathBuf>) {
        *self.path.lock().unwrap() = path;
        self.changed.store(true, Ordering::SeqCst);
    }
}

impl Drop for RailDriverHandle {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
    }
}

pub struct RailDriver;

impl RailDriver {
    pub fn spawn(path: Option<PathBuf>, engine: EngineHandle) -> RailDriverHandle {
        let h = RailDriverHandle { path: Arc::new(Mutex::new(path)), changed: Arc::new(AtomicBool::new(false)), stop: Arc::new(AtomicBool::new(false)) };
        let (path, changed, stop) = (h.path.clone(), h.changed.clone(), h.stop.clone());
        std::thread::Builder::new()
            .name("raildriver".into())
            .spawn(move || run(path, changed, stop, engine))
            .expect("vlákno RailDriver");
        h
    }
}

fn run(path: Arc<Mutex<Option<PathBuf>>>, changed: Arc<AtomicBool>, stop: Arc<AtomicBool>, engine: EngineHandle) {
    let mut dll: Option<Dll> = None;
    let mut status = RailDriverStatus::default();
    let mut last_sent: Option<RailDriverStatus> = None;
    let mut retry_in = 0u32;
    let mut n: u64 = 0;
    let mut speed: Option<(usize, bool)> = None;
    while !stop.load(Ordering::SeqCst) {
        if changed.swap(false, Ordering::SeqCst) {
            dll = None;
            retry_in = 0;
        }
        if dll.is_none() {
            if retry_in == 0 {
                let p = path.lock().unwrap().clone().or_else(autodetect_dll);
                status = RailDriverStatus { dll_path: p.as_ref().map(|p| p.display().to_string()), ..Default::default() };
                match p.as_deref().map(Dll::open) {
                    Some(Ok(d)) => {
                        dll = Some(d);
                        status.loaded = true;
                        n = 0;
                        speed = None;
                    }
                    Some(Err(e)) => status.error = Some(e),
                    None => status.error = Some("RailDriver64.dll nenalezena – nastavte cestu v Nastavení".into()),
                }
                retry_in = 5;
            }
            retry_in = retry_in.saturating_sub(1);
        }
        if let Some(d) = &dll {
            n += 1;
            d.set_connected();
            let period = if speed.is_some() { 10 } else { 3 };
            if n % period == 1 {
                let names = d.names();
                if names != status.controllers {
                    speed = pick_speed_controller(&names);
                    status.speed_controller = speed.map(|(i, _)| names[i].clone());
                    status.controllers = names;
                }
            }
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
        if last_sent.as_ref() != Some(&cmp) || n % 5 == 1 {
            engine.send(EngineMsg::RailDriverStatus(status.clone()));
            last_sent = Some(cmp);
        }
        std::thread::sleep(Duration::from_millis(1000));
    }
}
