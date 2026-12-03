//! Hlášení „Příští stanice …, zastavíme.“ přehrávané z RawBank originálního VAVIS.
//! Skladba podle `VAVIS/Data/Announcements.cs` (větev `variant == "zastavime"`).
use crate::engine::runtime::{EngineHandle, EngineMsg};
use crate::engine::state::{AnnounceRequest, AnnounceStatus, Effect};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{mpsc, Arc, Mutex};

/// Kategorie, u kterých VAVIS hraje humoresku (když ji souprava povoluje).
pub const HUMORESKA_CATEGORIES: [&str; 7] = ["EC", "IC", "R", "Ex", "EIP", "ECE", "MPE"];

#[derive(Clone, Debug, PartialEq)]
pub struct Vehicle {
    pub lang_folders: Vec<String>,
    /// Prázdné = vůz znělku neurčuje (pak platí `gong` z jízdního řádu).
    pub gong_type: String,
    pub humoreska: bool,
}

#[derive(Clone, Debug, Default)]
pub struct VavisConfig {
    pub selected_composition: String,
    /// `<defaultLanguage>` – jazyk hlášení, když varianta vlaku žádné jazyky neuvádí.
    pub default_language: String,
    /// id soupravy → typy vozidel
    pub compositions: HashMap<String, Vec<String>>,
    pub vehicles: HashMap<String, Vehicle>,
}

/// Co o hlášení říká jízdní řád (TimeTable.xml, `<Variant gong="…">` a `<languages>`).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct AnnounceVoice {
    pub languages: Vec<String>,
    pub gong: String,
}

#[derive(Debug)]
pub enum AnnounceError {
    Config(String),
    NoLanguageFolder(Vec<String>),
    MissingFile(PathBuf),
}

impl std::fmt::Display for AnnounceError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            AnnounceError::Config(e) => write!(f, "Config.xml: {e}"),
            AnnounceError::NoLanguageFolder(l) => write!(f, "Souprava nemá v Config.xml zvukovou složku pro jazyk {}", l.join(", ")),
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
                "defaultLanguage" => cfg.default_language = n.text().unwrap_or("").trim().to_uppercase(),
                "composition" => {
                    let types = n.children().filter(|c| c.has_tag_name("vehicle")).filter_map(|c| c.attribute("type").map(String::from)).collect();
                    cfg.compositions.insert(n.attribute("id").unwrap_or("").into(), types);
                }
                "vehicle" if n.parent().is_some_and(|p| p.has_tag_name("vehicles")) => {
                    let v = Vehicle {
                        lang_folders: n.attribute("langFolders").unwrap_or("").split(',').map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect(),
                        gong_type: n.attribute("gongType").unwrap_or("").trim().into(),
                        humoreska: n.attribute("Humoreska").is_some_and(|h| h.eq_ignore_ascii_case("true")),
                    };
                    cfg.vehicles.insert(n.attribute("type").unwrap_or("").into(), v);
                }
                _ => {}
            }
        }
        Ok(cfg)
    }

    /// Vozy vybrané soupravy (`selectedComposition`), v pořadí řazení.
    pub fn selected_vehicles(&self) -> Result<Vec<&Vehicle>, AnnounceError> {
        let not_found = || AnnounceError::Config(format!("souprava {} nenalezena", self.selected_composition));
        let types = self.compositions.get(&self.selected_composition).ok_or_else(not_found)?;
        let v: Vec<&Vehicle> = types.iter().filter_map(|t| self.vehicles.get(t)).collect();
        if v.is_empty() {
            return Err(not_found());
        }
        Ok(v)
    }
}

/// Složka RawBank pro jazyk: první z `langFolders` vozů soupravy, která je „jazyk + číslo“ (CZ → CZ3, GB → GB2).
pub fn lang_folder<'a>(vehicles: &[&'a Vehicle], lang: &str) -> Option<&'a str> {
    vehicles.iter().flat_map(|v| v.lang_folders.iter()).map(String::as_str).find(|f| {
        f.len() > lang.len() && f[..lang.len()].eq_ignore_ascii_case(lang) && f[lang.len()..].chars().all(|c| c.is_ascii_digit())
    })
}

/// Znělka jako v `Announcements.cs` (PlayGong): humoreska pro rychlíky, má-li ji některý vůz povolenou;
/// jinak `gongType` prvního vozu, který ho má; jinak `gong` varianty z jízdního řádu; jinak „gong“.
pub fn pick_gong(vehicles: &[&Vehicle], category: &str, variant_gong: &str) -> String {
    if vehicles.iter().any(|v| v.humoreska) && HUMORESKA_CATEGORIES.contains(&category) {
        return "humoreska".into();
    }
    vehicles
        .iter()
        .map(|v| v.gong_type.as_str())
        .find(|g| !g.is_empty())
        .or(Some(variant_gong).filter(|g| !g.is_empty()))
        .unwrap_or("gong")
        .into()
}

fn mp3s(base: &Path, parts: &[String]) -> Vec<PathBuf> {
    parts.iter().map(|f| base.join(format!("{f}.mp3"))).collect()
}

/// Seznam mp3 k přehrání (v pořadí) – hlášení „Příští stanice …, zastavíme“ ve všech jazycích varianty,
/// jako `Odjezd` v `Announcements.cs`: CZ = znělka + příští stanice + stanice + zastavíme, GB = „The next stop is“ + stanice,
/// D = „Nächster Halt“ + stanice. Jazyk, pro který souprava nemá složku, se vynechá (jako VAVIS).
/// Chybí-li soubor české části, je to chyba a nehraje nic; chybí-li u cizího jazyka, vynechá se jen ten jazyk.
pub fn compose_zastavime(cfg: &VavisConfig, rawbank: &Path, sr70: &str, category: &str, voice: &AnnounceVoice) -> Result<Vec<PathBuf>, AnnounceError> {
    let vehicles = cfg.selected_vehicles()?;
    let languages: Vec<String> = if voice.languages.is_empty() {
        vec![if cfg.default_language.is_empty() { "CZ".to_string() } else { cfg.default_language.clone() }]
    } else {
        voice.languages.iter().map(|l| l.trim().to_uppercase()).collect()
    };
    let station = format!("R4/{sr70}");
    let mut out = Vec::new();
    for lang in &languages {
        let Some(folder) = lang_folder(&vehicles, lang) else { continue };
        let parts: Vec<String> = match lang.as_str() {
            "CZ" => vec![format!("Znelky/{}", pick_gong(&vehicles, category, &voice.gong)), "Slova/prististanice".into(), station.clone(), "Slova/zastavime".into()],
            "GB" => vec!["Slova/tnsi".into(), station.clone()],
            "D" => vec!["Slova/dnhi2".into(), station.clone()],
            _ => continue,
        };
        let files = mp3s(&rawbank.join(folder), &parts);
        if let Some(missing) = files.iter().find(|p| !p.exists()) {
            if lang == "CZ" {
                return Err(AnnounceError::MissingFile(missing.clone()));
            }
            continue;
        }
        out.extend(files);
    }
    if out.is_empty() {
        return Err(AnnounceError::NoLanguageFolder(languages));
    }
    Ok(out)
}

/// Zkušební hlášení pro průvodce: Humoreska + „Příští stanice Praha hlavní nádraží, zastavíme“.
pub const TEST_STATION_SR70: &str = "5457076";

pub fn compose_test_announcement(cfg: &VavisConfig, rawbank: &Path) -> Result<Vec<PathBuf>, AnnounceError> {
    let vehicles = cfg.selected_vehicles()?;
    let folder = lang_folder(&vehicles, "CZ").ok_or_else(|| AnnounceError::NoLanguageFolder(vec!["CZ".into()]))?;
    let parts = ["Znelky/humoreska".to_string(), "Slova/prististanice".into(), format!("R4/{TEST_STATION_SR70}"), "Slova/zastavime".into()];
    let files = mp3s(&rawbank.join(folder), &parts);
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

/// Zvuk připravený k přehrání (prokládané vzorky).
pub struct Pcm {
    pub channels: usize,
    pub rate: u32,
    pub samples: Vec<f32>,
}

/// Kvalitní převod vzorkovací frekvence (FFT/sinc, bez zrcadlení).
/// Soubory RawBank mají 11 025 Hz – jednoduchá lineární interpolace přehrávače zněla ostře a praskavě.
pub fn resample_interleaved(input: &[f32], channels: usize, rate_in: u32, rate_out: u32) -> Result<Vec<f32>, String> {
    use rubato::audioadapter_buffers::direct::InterleavedSlice;
    use rubato::{Fft, FixedSync, Resampler};
    if rate_in == rate_out || input.is_empty() {
        return Ok(input.to_vec());
    }
    let frames = input.len() / channels;
    let mut r = Fft::<f32>::new(rate_in as usize, rate_out as usize, 1024, channels, FixedSync::Input).map_err(|e| e.to_string())?;
    let needed = r.process_all_needed_output_len(frames);
    let mut out = vec![0f32; needed * channels];
    let inp = InterleavedSlice::new(&input[..frames * channels], channels, frames).map_err(|e| e.to_string())?;
    let mut outa = InterleavedSlice::new_mut(&mut out, channels, needed).map_err(|e| e.to_string())?;
    let (_, produced) = r.process_all_into_buffer(&inp, &mut outa, frames, None).map_err(|e| e.to_string())?;
    out.truncate(produced * channels);
    Ok(out)
}

/// Dekóduje soubory, převede je na stereo a na frekvenci výstupu a spojí za sebe.
pub fn prepare_announcement(files: &[PathBuf], rate_out: u32) -> Result<Pcm, String> {
    use rodio::Source;
    let mut samples = Vec::new();
    for f in files {
        let file = std::fs::File::open(f).map_err(|e| format!("{}: {e}", f.display()))?;
        let dec = rodio::Decoder::try_from(file).map_err(|e| format!("{}: {e}", f.display()))?;
        let ch = dec.channels().get() as usize;
        let rate = dec.sample_rate().get();
        let raw: Vec<f32> = dec.collect();
        let stereo: Vec<f32> = raw
            .chunks(ch)
            .filter(|fr| fr.len() == ch)
            .flat_map(|fr| if ch == 1 { [fr[0], fr[0]] } else { [fr[0], fr[1]] })
            .collect();
        samples.extend(resample_interleaved(&stereo, 2, rate, rate_out)?);
    }
    for v in &mut samples {
        *v = v.clamp(-1.0, 1.0);
    }
    Ok(Pcm { channels: 2, rate: rate_out, samples })
}

fn open_sink(device: &Option<String>) -> Result<rodio::MixerDeviceSink, String> {
    use rodio::cpal::traits::HostTrait;
    let builder = match device {
        None => rodio::DeviceSinkBuilder::from_default_device().map_err(|e| format!("Zvukový výstup: {e}"))?,
        Some(name) => {
            let dev = rodio::cpal::default_host()
                .output_devices()
                .map_err(|e| e.to_string())?
                .find(|d| d.to_string() == *name)
                .ok_or_else(|| format!("Zvukové zařízení „{name}“ nenalezeno"))?;
            rodio::DeviceSinkBuilder::from_device(dev).map_err(|e| format!("Zvukový výstup: {e}"))?
        }
    };
    // větší buffer (~100 ms) – hlášení nepotřebuje nízkou latenci, ale nesmí praskat
    let mut sink = builder
        .with_buffer_size(rodio::cpal::BufferSize::Fixed(4096))
        .open_stream()
        .or_else(|_| match device {
            None => rodio::DeviceSinkBuilder::open_default_sink(),
            Some(_) => Err(rodio::DeviceSinkError::NoDevice),
        })
        .map_err(|e| format!("Zvukový výstup: {e}"))?;
    sink.log_on_drop(false);
    Ok(sink)
}

fn play_files(device: &Option<String>, files: &[PathBuf]) -> Result<(), String> {
    let sink = open_sink(device)?;
    let rate = sink.config().sample_rate();
    let pcm = prepare_announcement(files, rate.get())?;
    let player = rodio::Player::connect_new(sink.mixer());
    let ch = std::num::NonZero::new(pcm.channels as u16).expect("2 kanály");
    player.append(rodio::buffer::SamplesBuffer::new(ch, rate, pcm.samples));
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
/// Soubory hlášení pro požadavek; složka VAVIS se čte až v okamžiku hlášení (může se změnit v Nastavení).
/// `voice` = jazyky a znělka varianty z jízdního řádu; bez dat jízdního řádu se hlásí ve výchozím jazyce z Config.xml.
pub fn announcement_files(vavis_dir: Option<&Path>, req: &AnnounceRequest, voice: &AnnounceVoice) -> Result<Vec<PathBuf>, String> {
    let dir = vavis_dir.ok_or_else(|| "Složka VAVIS není nastavena (Nastavení → Složka VAVIS)".to_string())?;
    let cfg = VavisConfig::load(dir).map_err(|e| e.to_string())?;
    let rawbank = dir.join("RawBank");
    match &req.operative {
        Some(op) => compose_operative(&cfg, &rawbank, &op.kind, op.reason.as_deref(), voice),
        None => compose_zastavime(&cfg, &rawbank, &req.sr70, &req.category, voice),
    }
    .map_err(|e| e.to_string())
}

/// Data jízdního řádu sdílená s aplikací (načítají se na pozadí, po změně složky VAVIS se vymění).
pub type DataSlot = Arc<Mutex<Option<Arc<crate::data::VavisData>>>>;

pub fn spawn_announce_service(
    vavis_dir: tokio::sync::watch::Receiver<Option<PathBuf>>,
    data: DataSlot,
    engine: EngineHandle,
    output_device: Option<String>,
) -> Arc<AnnouncerHandle> {
    let player = Arc::new(Announcer::spawn(output_device, Some(engine.clone())));
    let p = player.clone();
    let mut fx = engine.subscribe_effects();
    tokio::spawn(async move {
        while let Ok(e) = fx.recv().await.or_else(|e| match e {
            tokio::sync::broadcast::error::RecvError::Lagged(_) => Ok(Effect::ReconnectFeed(String::new())),
            c => Err(c),
        }) {
            let Effect::Announce(req) = e else { continue };
            let dir = vavis_dir.borrow().clone();
            let r = req.clone();
            let timetable = data.lock().ok().and_then(|d| d.clone());
            let res = tokio::task::spawn_blocking(move || {
                let voice = timetable.and_then(|t| t.voice_spec(&r.train_number, &r.variant_id, &r.sr70)).unwrap_or_default();
                announcement_files(dir.as_deref(), &r, &voice)
            })
                .await
                .unwrap_or_else(|e| Err(e.to_string()));
            match res {
                Ok(files) => p.play_station(req.station_name, files),
                Err(err) => engine.send(EngineMsg::AnnounceStatus(AnnounceStatus {
                    playing: false,
                    last_error: Some(err),
                    last_station: Some(req.station_name),
                })),
            }
        }
    });
    player
}

/// Operativní hlášení převzatá z `Announcements.cs` (`[OperativniHlaseni]` bez výběru stanic).
/// `id` posílá okno aplikace; `reason` = hlášení potřebuje důvod z Parameters.json.
pub struct OperativeKind {
    pub id: &'static str,
    pub reason: Option<&'static str>,
    pub gong: bool,
    cz: &'static [&'static str],
    gb: &'static [&'static str],
}

/// `{reason}` v seznamu = soubor důvodu (`DZ1/…`, `DZ2/…` podle jména složky před ním).
pub const OPERATIVE_KINDS: [OperativeKind; 7] = [
    OperativeKind { id: "nevystupovat", reason: Some("DZ2"), gong: false, cz: &["Slova/vctvmzzd", "{reason}", "Slova/pvazvn", "Slova/dzp"], gb: &["Slova/lagttsdt", "{reason}", "Slova/pdnltt"] },
    OperativeKind { id: "ukonceni", reason: None, gong: false, cz: &["Slova/vcvvtsmkjpvdzp"], gb: &["Slova/lagtteth", "Slova/pltt"] },
    OperativeKind { id: "posun", reason: None, gong: false, cz: &["Slova/vcppsssbppvazvndzp"], gb: &["Slova/lagap", "Slova/ttwbs", "Slova/pdnltt"] },
    OperativeKind { id: "nad", reason: None, gong: false, cz: &["Slova/vcvvtsmkjppnnaddzp"], gb: &["Slova/ttth", "Slova/pctsb"] },
    OperativeKind { id: "nahradni", reason: None, gong: false, cz: &["Slova/vcvvtsmkjppnnvsdzp"], gb: &["Slova/dp", "Slova/ttth", "Slova/pctst"] },
    OperativeKind { id: "omluva", reason: Some("DZ1"), gong: true, cz: &["{reason}"], gb: &[] },
    OperativeKind { id: "minibar", reason: None, gong: false, cz: &["Slova/Minibar"], gb: &["Slova/Minibar"] },
];

pub fn operative_kind(id: &str) -> Option<&'static OperativeKind> {
    OPERATIVE_KINDS.iter().find(|k| k.id == id)
}

/// Soubory operativního hlášení ve všech jazycích vlaku (jako `compose_zastavime`: česká část povinná,
/// cizí jazyk bez složky nebo nahrávky se vynechá).
pub fn compose_operative(cfg: &VavisConfig, rawbank: &Path, kind_id: &str, reason: Option<&str>, voice: &AnnounceVoice) -> Result<Vec<PathBuf>, AnnounceError> {
    let kind = operative_kind(kind_id).ok_or_else(|| AnnounceError::Config(format!("neznámé hlášení {kind_id}")))?;
    let vehicles = cfg.selected_vehicles()?;
    let reason_part = match (kind.reason, reason.map(str::trim).filter(|r| !r.is_empty())) {
        (Some(folder), Some(r)) => Some(format!("{folder}/{r}")),
        (Some(_), None) => return Err(AnnounceError::Config("hlášení potřebuje důvod".into())),
        (None, _) => None,
    };
    let languages: Vec<String> = if voice.languages.is_empty() {
        vec![if cfg.default_language.is_empty() { "CZ".to_string() } else { cfg.default_language.clone() }]
    } else {
        voice.languages.iter().map(|l| l.trim().to_uppercase()).collect()
    };
    let mut out = Vec::new();
    for lang in &languages {
        let template = match lang.as_str() {
            "CZ" => kind.cz,
            "GB" => kind.gb,
            _ => continue,
        };
        if template.is_empty() {
            continue;
        }
        let Some(folder) = lang_folder(&vehicles, lang) else { continue };
        let mut parts: Vec<String> = Vec::new();
        if kind.gong && lang == "CZ" {
            parts.push(format!("Znelky/{}", pick_gong(&vehicles, "", &voice.gong)));
        }
        parts.extend(template.iter().map(|p| if *p == "{reason}" { reason_part.clone().unwrap_or_default() } else { p.to_string() }));
        let files = mp3s(&rawbank.join(folder), &parts);
        if let Some(missing) = files.iter().find(|p| !p.exists()) {
            if lang == "CZ" {
                return Err(AnnounceError::MissingFile(missing.clone()));
            }
            continue;
        }
        out.extend(files);
    }
    if out.is_empty() {
        return Err(AnnounceError::NoLanguageFolder(languages));
    }
    Ok(out)
}

/// Důvody, pro které má česká složka soupravy nahrávku daného hlášení (ostatní se v okně nenabízí).
pub fn operative_reasons(cfg: &VavisConfig, rawbank: &Path, kind_id: &str, reasons: &[String]) -> Vec<String> {
    let Some(folder) = operative_kind(kind_id).and_then(|k| k.reason) else { return Vec::new() };
    let Some(cz) = cfg.selected_vehicles().ok().and_then(|v| lang_folder(&v, "CZ").map(String::from)) else { return Vec::new() };
    reasons.iter().filter(|r| rawbank.join(&cz).join(folder).join(format!("{r}.mp3")).exists()).cloned().collect()
}
