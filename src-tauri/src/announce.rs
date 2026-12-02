//! Hlášení „Příští stanice …, zastavíme.“ přehrávané z RawBank originálního VAVIS.
//! Skladba podle `VAVIS/Data/Announcements.cs` (větev `variant == "zastavime"`).
use crate::engine::runtime::{EngineHandle, EngineMsg};
use crate::engine::state::{AnnounceStatus, Effect};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{mpsc, Arc, Mutex};

/// Kategorie, u kterých VAVIS hraje humoresku (když ji souprava povoluje).
pub const HUMORESKA_CATEGORIES: [&str; 7] = ["EC", "IC", "R", "Ex", "EIP", "ECE", "MPE"];

#[derive(Clone, Debug, PartialEq)]
pub struct Vehicle {
    pub lang_folders: Vec<String>,
    pub gong_type: String,
    pub humoreska: bool,
}

#[derive(Clone, Debug, Default)]
pub struct VavisConfig {
    pub selected_composition: String,
    /// id soupravy → typy vozidel
    pub compositions: HashMap<String, Vec<String>>,
    pub vehicles: HashMap<String, Vehicle>,
}

#[derive(Debug)]
pub enum AnnounceError {
    Config(String),
    NoCzechFolder,
    MissingFile(PathBuf),
}

impl std::fmt::Display for AnnounceError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            AnnounceError::Config(e) => write!(f, "Config.xml: {e}"),
            AnnounceError::NoCzechFolder => write!(f, "Souprava nemá českou zvukovou složku (CZ…)"),
            AnnounceError::MissingFile(p) => write!(f, "Chybí zvukový soubor {}", p.display()),
        }
    }
}

impl VavisConfig {
    pub fn load(vavis_dir: &Path) -> Result<VavisConfig, AnnounceError> {
        let raw = std::fs::read_to_string(vavis_dir.join("Data/Config.xml")).map_err(|e| AnnounceError::Config(e.to_string()))?;
        Self::parse(raw.trim_start_matches('\u{feff}'))
    }

    pub fn parse(xml: &str) -> Result<VavisConfig, AnnounceError> {
        let doc = roxmltree::Document::parse(xml).map_err(|e| AnnounceError::Config(e.to_string()))?;
        let mut cfg = VavisConfig::default();
        for n in doc.descendants().filter(|n| n.is_element()) {
            match n.tag_name().name() {
                "selectedComposition" => cfg.selected_composition = n.attribute("id").unwrap_or("").into(),
                "composition" => {
                    let types = n.children().filter(|c| c.has_tag_name("vehicle")).filter_map(|c| c.attribute("type").map(String::from)).collect();
                    cfg.compositions.insert(n.attribute("id").unwrap_or("").into(), types);
                }
                "vehicle" if n.parent().is_some_and(|p| p.has_tag_name("vehicles")) => {
                    let v = Vehicle {
                        lang_folders: n.attribute("langFolders").unwrap_or("").split(',').map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect(),
                        gong_type: n.attribute("gongType").unwrap_or("gong").into(),
                        humoreska: n.attribute("Humoreska").is_some_and(|h| h.eq_ignore_ascii_case("true")),
                    };
                    cfg.vehicles.insert(n.attribute("type").unwrap_or("").into(), v);
                }
                _ => {}
            }
        }
        Ok(cfg)
    }

    /// Vozidlo vybrané soupravy (první vůz soupravy).
    pub fn selected_vehicle(&self) -> Option<&Vehicle> {
        let first = self.compositions.get(&self.selected_composition)?.first()?;
        self.vehicles.get(first)
    }
}

/// Seznam mp3 k přehrání (v pořadí). Chybějící soubor = chyba, nic se nepřehraje.
pub fn compose_zastavime(cfg: &VavisConfig, rawbank: &Path, sr70: &str, category: &str) -> Result<Vec<PathBuf>, AnnounceError> {
    let veh = cfg.selected_vehicle().ok_or_else(|| AnnounceError::Config(format!("souprava {} nenalezena", cfg.selected_composition)))?;
    let lang = veh.lang_folders.iter().find(|l| l.starts_with("CZ")).ok_or(AnnounceError::NoCzechFolder)?;
    let gong = if veh.humoreska && HUMORESKA_CATEGORIES.contains(&category) { "humoreska".to_string() } else { veh.gong_type.clone() };
    let base = rawbank.join(lang);
    let files: Vec<PathBuf> = [format!("Znelky/{gong}"), "Slova/prististanice".into(), format!("R4/{sr70}"), "Slova/zastavime".into()]
        .iter()
        .map(|f| base.join(format!("{f}.mp3")))
        .collect();
    if let Some(missing) = files.iter().find(|p| !p.exists()) {
        return Err(AnnounceError::MissingFile(missing.clone()));
    }
    Ok(files)
}

/// Automaticky jen na hraně „nestisknuto → stisknuto“ a nejvýš jednou na stanici.
pub fn should_auto_announce(prev_pressed: bool, now_pressed: bool, station_key: &str, already: &HashSet<String>) -> bool {
    !prev_pressed && now_pressed && !already.contains(station_key)
}

struct Job {
    station: Option<String>,
    files: Vec<PathBuf>,
}

/// Přehrávač hlášení (vlastní vlákno, hraje sekvenčně).
pub struct AnnouncerHandle {
    tx: mpsc::Sender<Job>,
    status: Arc<Mutex<AnnounceStatus>>,
}

impl AnnouncerHandle {
    pub fn play(&self, files: Vec<PathBuf>) {
        let _ = self.tx.send(Job { station: None, files });
    }
    pub fn play_station(&self, station: String, files: Vec<PathBuf>) {
        let _ = self.tx.send(Job { station: Some(station), files });
    }
    pub fn status(&self) -> AnnounceStatus {
        self.status.lock().unwrap().clone()
    }
}

/// Názvy výstupních zvukových zařízení (pro Nastavení).
pub fn output_devices() -> Vec<String> {
    use rodio::cpal::traits::HostTrait;
    rodio::cpal::default_host().output_devices().map(|d| d.map(|x| x.to_string()).collect()).unwrap_or_default()
}

fn open_sink(device: &Option<String>) -> Result<rodio::MixerDeviceSink, String> {
    use rodio::cpal::traits::HostTrait;
    let mut sink = match device {
        None => rodio::DeviceSinkBuilder::open_default_sink().map_err(|e| format!("Zvukový výstup: {e}"))?,
        Some(name) => {
            let dev = rodio::cpal::default_host()
                .output_devices()
                .map_err(|e| e.to_string())?
                .find(|d| d.to_string() == *name)
                .ok_or_else(|| format!("Zvukové zařízení „{name}“ nenalezeno"))?;
            rodio::DeviceSinkBuilder::from_device(dev).and_then(|b| b.open_stream()).map_err(|e| format!("Zvukový výstup: {e}"))?
        }
    };
    sink.log_on_drop(false);
    Ok(sink)
}

fn play_files(device: &Option<String>, files: &[PathBuf]) -> Result<(), String> {
    let sink = open_sink(device)?;
    let player = rodio::Player::connect_new(sink.mixer());
    for f in files {
        let file = std::fs::File::open(f).map_err(|e| format!("{}: {e}", f.display()))?;
        let dec = rodio::Decoder::try_from(file).map_err(|e| format!("{}: {e}", f.display()))?;
        player.append(dec);
    }
    player.sleep_until_end();
    Ok(())
}

pub struct Announcer;

impl Announcer {
    /// `engine` (volitelně) dostává stav přehrávání do snímku.
    pub fn spawn(output_device: Option<String>, engine: Option<EngineHandle>) -> AnnouncerHandle {
        let (tx, rx) = mpsc::channel::<Job>();
        let status = Arc::new(Mutex::new(AnnounceStatus::default()));
        let st = status.clone();
        std::thread::Builder::new()
            .name("announcer".into())
            .spawn(move || {
                let publish = |s: &AnnounceStatus| {
                    *st.lock().unwrap() = s.clone();
                    if let Some(e) = &engine {
                        e.send(EngineMsg::AnnounceStatus(s.clone()));
                    }
                };
                while let Ok(job) = rx.recv() {
                    let mut s = st.lock().unwrap().clone();
                    s.playing = true;
                    s.last_error = None;
                    if job.station.is_some() {
                        s.last_station = job.station.clone();
                    }
                    publish(&s);
                    let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| play_files(&output_device, &job.files)))
                        .unwrap_or_else(|_| Err("Chyba přehrávání".into()));
                    s.playing = false;
                    s.last_error = r.err();
                    publish(&s);
                }
            })
            .expect("vlákno announcer");
        AnnouncerHandle { tx, status }
    }
}

/// Vyřizuje efekty `Announce` z jádra: složí hlášení z RawBank a přehraje ho.
pub fn spawn_announce_service(vavis_dir: PathBuf, engine: EngineHandle, output_device: Option<String>) -> Arc<AnnouncerHandle> {
    let player = Arc::new(Announcer::spawn(output_device, Some(engine.clone())));
    let p = player.clone();
    let mut fx = engine.subscribe_effects();
    tokio::spawn(async move {
        while let Ok(e) = fx.recv().await.or_else(|e| match e {
            tokio::sync::broadcast::error::RecvError::Lagged(_) => Ok(Effect::ReconnectFeed(String::new())),
            c => Err(c),
        }) {
            let Effect::Announce(req) = e else { continue };
            let res = VavisConfig::load(&vavis_dir).and_then(|cfg| compose_zastavime(&cfg, &vavis_dir.join("RawBank"), &req.sr70, &req.category));
            match res {
                Ok(files) => p.play_station(req.station_name, files),
                Err(err) => engine.send(EngineMsg::AnnounceStatus(AnnounceStatus {
                    playing: false,
                    last_error: Some(err.to_string()),
                    last_station: Some(req.station_name),
                })),
            }
        }
    });
    player
}
