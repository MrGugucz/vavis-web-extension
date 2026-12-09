//! Opravy souborů VAVIS: nahradí `Data\TimeTable.xml` nebo `Data\Config.xml` opravenou verzí.
//!
//! Kostra, zatím bez designu (viz `docs/opravy.md`). Co přesně se opravuje, určují dodané soubory:
//! aplikace je jen ověří, uloží zálohu původního souboru a nahradí ho. Jediné místo, kde aplikace
//! do složky VAVIS zapisuje – a jen na kliknutí uživatele.
//!
//! Další soubor přidáš záznamem v `TARGETS` (+ kontrola v `validate`).
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::LazyLock;

pub struct RepairTarget {
    /// Id pro okno (`repair_apply`, `repair_restore`).
    pub id: &'static str,
    pub label: &'static str,
    /// Cesta uvnitř složky VAVIS.
    pub rel_path: &'static str,
    /// Po opravě znovu načíst data VAVIS (jízdní řád se čte jen při startu; Config.xml se čte při každém hlášení).
    pub reload_data: bool,
}

pub const TARGETS: &[RepairTarget] = &[
    RepairTarget { id: "timetable", label: "Jízdní řád (TimeTable.xml)", rel_path: "Data/TimeTable.xml", reload_data: true },
    RepairTarget { id: "config", label: "Nastavení VAVIS (Config.xml)", rel_path: "Data/Config.xml", reload_data: false },
];

pub fn target(id: &str) -> Option<&'static RepairTarget> {
    TARGETS.iter().find(|t| t.id == id)
}

impl RepairTarget {
    pub fn file_name(&self) -> &'static str {
        self.rel_path.rsplit('/').next().unwrap_or(self.rel_path)
    }

    fn stem_ext(&self) -> (&'static str, &'static str) {
        self.file_name().rsplit_once('.').unwrap_or((self.file_name(), ""))
    }

    /// Zálohy tohoto souboru se jmenují `TimeTable-20261209-153000.xml`.
    fn is_backup_name(&self, name: &str) -> bool {
        let (stem, ext) = self.stem_ext();
        name.len() > stem.len() + ext.len() + 2
            && name.starts_with(&format!("{stem}-"))
            && name.ends_with(&format!(".{ext}"))
    }
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RepairStatus {
    pub id: String,
    pub label: String,
    pub target_path: String,
    pub target_exists: bool,
    /// Opravený soubor dodaný s aplikací (`opravy\<soubor>`), pokud existuje.
    pub bundled_fix: Option<String>,
    /// Soubor ve VAVIS je bajt po bajtu stejný jako dodaná oprava.
    pub applied: bool,
    /// Názvy záloh, nejnovější první.
    pub backups: Vec<String>,
}

/// Zálohy jdou mimo složku VAVIS, ať do ní nepřibývají cizí soubory: `%APPDATA%\VavisWebExtension\zalohy`.
pub fn default_backup_dir() -> PathBuf {
    dirs::config_dir().unwrap_or_else(std::env::temp_dir).join("VavisWebExtension").join("zalohy")
}

/// Opravený soubor ve složce oprav (`<fix_dir>\TimeTable.xml`).
pub fn bundled_fix(fix_dir: Option<&Path>, t: &RepairTarget) -> Option<PathBuf> {
    fix_dir.map(|d| d.join(t.file_name())).filter(|p| p.is_file())
}

pub fn list_backups(backup_dir: &Path, t: &RepairTarget) -> Vec<String> {
    let Ok(rd) = std::fs::read_dir(backup_dir) else { return Vec::new() };
    let mut names: Vec<String> = rd
        .filter_map(|e| e.ok())
        .filter(|e| e.path().is_file())
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|n| t.is_backup_name(n))
        .collect();
    // časové razítko v názvu řadí správně i jako text
    names.sort_by(|a, b| b.cmp(a));
    names
}

pub fn status(vavis_dir: &Path, fix_dir: Option<&Path>, backup_dir: &Path) -> Vec<RepairStatus> {
    TARGETS
        .iter()
        .map(|t| {
            let target = vavis_dir.join(t.rel_path);
            let fix = bundled_fix(fix_dir, t);
            let applied = match (&fix, std::fs::read(&target)) {
                (Some(f), Ok(cur)) => std::fs::read(f).is_ok_and(|new| new == cur),
                _ => false,
            };
            RepairStatus {
                id: t.id.into(),
                label: t.label.into(),
                target_path: target.display().to_string(),
                target_exists: target.is_file(),
                bundled_fix: fix.map(|p| p.display().to_string()),
                applied,
                backups: list_backups(backup_dir, t),
            }
        })
        .collect()
}

/// Kontrola, že soubor aplikace i VAVIS umí přečíst – nic poškozeného se do VAVIS nezapíše.
pub fn validate(t: &RepairTarget, source: &Path) -> Result<(), String> {
    let text = crate::data::parse::read_text(source).map_err(|e| e.to_string())?;
    if text.trim().is_empty() {
        return Err(format!("{} je prázdný", source.display()));
    }
    match t.id {
        "timetable" => {
            let (trains, _) = crate::data::parse::parse_timetable(&text, &Default::default());
            if trains.is_empty() {
                return Err(format!("V {} není žádný vlak – nevypadá jako TimeTable.xml", source.display()));
            }
        }
        "config" => {
            crate::announce::VavisConfig::parse(&text).map_err(|e| format!("{}: {e}", source.display()))?;
        }
        _ => {}
    }
    Ok(())
}

fn backup_path(backup_dir: &Path, t: &RepairTarget) -> PathBuf {
    let (stem, ext) = t.stem_ext();
    let ts = chrono::Local::now().format("%Y%m%d-%H%M%S").to_string();
    let mut p = backup_dir.join(format!("{stem}-{ts}.{ext}"));
    let mut n = 2;
    while p.exists() {
        p = backup_dir.join(format!("{stem}-{ts}-{n}.{ext}"));
        n += 1;
    }
    p
}

/// Ověří `source`, zazálohuje současný soubor ve VAVIS a nahradí ho. Vrací cestu k záloze
/// (None = soubor ve VAVIS dosud nebyl). Při chybě zůstane soubor ve VAVIS beze změny.
pub fn apply(vavis_dir: &Path, t: &RepairTarget, source: &Path, backup_dir: &Path) -> Result<Option<PathBuf>, String> {
    validate(t, source)?;
    let bytes = std::fs::read(source).map_err(|e| format!("{}: {e}", source.display()))?;
    write_with_backup(vavis_dir, t, &bytes, backup_dir)
}

/// Zazálohuje současný soubor a zapíše `bytes` (bez kontroly obsahu – tu dělá volající).
fn write_with_backup(vavis_dir: &Path, t: &RepairTarget, bytes: &[u8], backup_dir: &Path) -> Result<Option<PathBuf>, String> {
    let target = vavis_dir.join(t.rel_path);
    let backup = if target.is_file() {
        std::fs::create_dir_all(backup_dir).map_err(|e| format!("Složku záloh {} nejde vytvořit: {e}", backup_dir.display()))?;
        let b = backup_path(backup_dir, t);
        std::fs::copy(&target, &b).map_err(|e| format!("Zálohu {} nejde uložit: {e}", b.display()))?;
        Some(b)
    } else {
        None
    };
    // nejdřív vedle cíle, pak přejmenovat – VAVIS nikdy neuvidí napůl zapsaný soubor
    let tmp = target.with_extension("xml.vwe-tmp");
    std::fs::write(&tmp, bytes).map_err(|e| format!("Do {} nejde zapisovat: {e}", tmp.display()))?;
    std::fs::rename(&tmp, &target).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        format!("{} nejde nahradit (běží VAVIS.exe?): {e}", target.display())
    })?;
    Ok(backup)
}

/// Vrátí zálohu `backup_name` (jen název ze seznamu, žádná cesta). Současný stav se předtím taky zazálohuje,
/// takže jde vrátit i vrácení.
pub fn restore(vavis_dir: &Path, t: &RepairTarget, backup_name: &str, backup_dir: &Path) -> Result<Option<PathBuf>, String> {
    if !t.is_backup_name(backup_name) || backup_name.contains(['/', '\\']) || backup_name.contains("..") {
        return Err(format!("„{backup_name}“ není záloha souboru {}", t.file_name()));
    }
    let src = backup_dir.join(backup_name);
    if !src.is_file() {
        return Err(format!("Záloha {} neexistuje", src.display()));
    }
    apply(vavis_dir, t, &src, backup_dir)
}

// ---------- hlas soupravy Bee238 v Config.xml ----------
//
// Config.xml má vždy vybranou soupravu Bee238 (dodaný Config.xml). U jejího vozu v `<vehicles>` se přepínají
// tři atributy; zbytek souboru (komentáře, odsazení, ostatní vozy) zůstává beze změny.

/// Vůz, jehož hlas se přepíná.
pub const VOICE_VEHICLE: &str = "Bee238";

/// Znělka: nový gong = `gongType="gong1"`, starý = `gongType="gong"`.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Gong {
    New,
    Old,
}

impl Gong {
    pub fn value(self) -> &'static str {
        match self {
            Gong::New => "gong1",
            Gong::Old => "gong",
        }
    }
    fn from_value(v: &str) -> Option<Gong> {
        [Gong::New, Gong::Old].into_iter().find(|g| g.value().eq_ignore_ascii_case(v.trim()))
    }
}

/// Hlas: Kačena = složka `CZ3`, Andula = `CZ4` v `langFolders` (ostatní jazyky, např. GB2, zůstávají).
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Voice {
    Kacena,
    Andula,
}

impl Voice {
    pub fn folder(self) -> &'static str {
        match self {
            Voice::Kacena => "CZ3",
            Voice::Andula => "CZ4",
        }
    }
    fn from_folders(folders: &str) -> Option<Voice> {
        let cz = folders.split(',').map(str::trim).find(|f| is_cz_folder(f))?;
        [Voice::Kacena, Voice::Andula].into_iter().find(|v| v.folder().eq_ignore_ascii_case(cz))
    }
}

fn is_cz_folder(f: &str) -> bool {
    f.len() > 2 && f[..2].eq_ignore_ascii_case("CZ") && f[2..].chars().all(|c| c.is_ascii_digit())
}

/// Co chce uživatel nastavit.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct VoiceSettings {
    pub gong: Gong,
    pub voice: Voice,
    /// `announceTrainName="true"` – hlásit jméno vlaku.
    pub train_name: bool,
}

/// Současný stav v Config.xml. None = hodnota, kterou přepínač nezná (třeba CZ5) nebo chybí.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct VoiceState {
    pub selected_composition: String,
    pub gong: Option<Gong>,
    pub voice: Option<Voice>,
    pub train_name: Option<bool>,
    /// Surové hodnoty pro zobrazení, když přepínač hodnotu nezná.
    pub raw_gong: Option<String>,
    pub raw_lang_folders: Option<String>,
}

static VEHICLE_TAG_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"<vehicle\b[^>]*>"#).unwrap());

/// Rozsah tagu `<vehicle type="Bee238" …>` uvnitř `<vehicles>` (ne ten v `<trainCompositions>`).
fn voice_vehicle_tag(xml: &str) -> Option<std::ops::Range<usize>> {
    let start = xml.find("<vehicles>")?;
    let end = start + xml[start..].find("</vehicles>")?;
    VEHICLE_TAG_RE
        .find_iter(&xml[start..end])
        .find(|m| attr(m.as_str(), "type").as_deref() == Some(VOICE_VEHICLE))
        .map(|m| start + m.start()..start + m.end())
}

fn attr(tag: &str, name: &str) -> Option<String> {
    let re = Regex::new(&format!(r#"\b{name}="([^"]*)""#)).ok()?;
    re.captures(tag).map(|c| c[1].to_string())
}

fn set_attr(tag: &str, name: &str, value: &str) -> String {
    let re = Regex::new(&format!(r#"\b{name}="[^"]*""#)).unwrap();
    if re.is_match(tag) {
        return re.replace(tag, format!(r#"{name}="{value}""#).as_str()).into_owned();
    }
    // atribut chybí → přidat před konec tagu
    let cut = if tag.ends_with("/>") { tag.len() - 2 } else { tag.len() - 1 };
    let head = tag[..cut].trim_end();
    format!(r#"{head} {name}="{value}" {}"#, &tag[cut..])
}

/// Nová hodnota `langFolders`: česká složka se vymění, ostatní zůstanou; když česká chybí, dá se na začátek.
fn with_voice(folders: &str, voice: Voice) -> String {
    let mut parts: Vec<String> = folders.split(',').map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect();
    match parts.iter().position(|f| is_cz_folder(f)) {
        Some(i) => parts[i] = voice.folder().into(),
        None => parts.insert(0, voice.folder().into()),
    }
    parts.join(",")
}

pub fn read_voice(xml: &str) -> Result<VoiceState, String> {
    let cfg = crate::announce::VavisConfig::parse(xml).map_err(|e| e.to_string())?;
    let range = voice_vehicle_tag(xml).ok_or_else(|| format!("V Config.xml chybí vůz {VOICE_VEHICLE} v <vehicles>"))?;
    let tag = &xml[range];
    let raw_gong = attr(tag, "gongType");
    let raw_lang_folders = attr(tag, "langFolders");
    Ok(VoiceState {
        selected_composition: cfg.selected_composition,
        gong: raw_gong.as_deref().and_then(Gong::from_value),
        voice: raw_lang_folders.as_deref().and_then(Voice::from_folders),
        train_name: attr(tag, "announceTrainName").map(|v| v.trim().eq_ignore_ascii_case("true")),
        raw_gong,
        raw_lang_folders,
    })
}

/// Vrátí Config.xml s novým nastavením vozu Bee238 (jen ten jeden tag se změní).
pub fn edit_voice(xml: &str, s: VoiceSettings) -> Result<String, String> {
    let range = voice_vehicle_tag(xml).ok_or_else(|| format!("V Config.xml chybí vůz {VOICE_VEHICLE} v <vehicles>"))?;
    let old = &xml[range.clone()];
    let folders = with_voice(&attr(old, "langFolders").unwrap_or_default(), s.voice);
    let mut tag = set_attr(old, "gongType", s.gong.value());
    tag = set_attr(&tag, "langFolders", &folders);
    tag = set_attr(&tag, "announceTrainName", if s.train_name { "true" } else { "false" });
    let out = format!("{}{tag}{}", &xml[..range.start], &xml[range.end..]);
    crate::announce::VavisConfig::parse(&out).map_err(|e| format!("Upravený Config.xml není platný: {e}"))?;
    Ok(out)
}

fn config_target() -> &'static RepairTarget {
    target("config").expect("config je v TARGETS")
}

pub fn voice_status(vavis_dir: &Path) -> Result<VoiceState, String> {
    let path = vavis_dir.join(config_target().rel_path);
    let xml = crate::data::parse::read_text(&path).map_err(|e| e.to_string())?;
    read_voice(&xml)
}

/// Uloží nastavení hlasu do Config.xml ve VAVIS (se zálohou). Vrací cestu k záloze.
pub fn set_voice(vavis_dir: &Path, s: VoiceSettings, backup_dir: &Path) -> Result<Option<PathBuf>, String> {
    let t = config_target();
    let path = vavis_dir.join(t.rel_path);
    let raw = std::fs::read_to_string(&path).map_err(|e| format!("{}: {e}", path.display()))?;
    // BOM nechat, jak byl
    let (bom, body) = match raw.strip_prefix('\u{feff}') {
        Some(b) => ("\u{feff}", b),
        None => ("", raw.as_str()),
    };
    let edited = edit_voice(body, s)?;
    if edited == body {
        return Ok(None);
    }
    write_with_backup(vavis_dir, t, format!("{bom}{edited}").as_bytes(), backup_dir)
}
