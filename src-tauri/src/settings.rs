//! Nastavení aplikace (%APPDATA%\VavisWebExtension\settings.json).
use crate::engine::state::DEFAULT_WS_URL;
use serde::{Deserialize, Serialize};
use std::net::IpAddr;
use std::path::{Path, PathBuf};

pub const DEFAULT_PORT: u16 = 8080;

/// Jedna klávesová zkratka. `key` je zápis jako `F1` nebo `Ctrl+Shift+KeyN` (kódy z `KeyboardEvent.code`);
/// `None` = bez zkratky. `global` = funguje i mimo okno aplikace (Windows ji pak ostatním programům nepředá).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Shortcut {
    pub key: Option<String>,
    pub global: bool,
}

impl Shortcut {
    fn local(key: &str) -> Shortcut {
        Shortcut { key: Some(key.into()), global: false }
    }
}

/// Zkratky akcí v doku.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Shortcuts {
    pub request_stop: Shortcut,
    pub waiting: Shortcut,
    pub wc_broken: Shortcut,
    pub message: Shortcut,
    pub pin: Shortcut,
}

impl Default for Shortcuts {
    fn default() -> Self {
        Shortcuts {
            request_stop: Shortcut::local("F1"),
            waiting: Shortcut::local("F2"),
            wc_broken: Shortcut::local("F3"),
            message: Shortcut::local("F4"),
            pin: Shortcut::local("F5"),
        }
    }
}

impl Shortcuts {
    /// (id akce, zkratka) – id posílá aplikace oknu při stisku globální zkratky.
    pub fn entries(&self) -> [(&'static str, &Shortcut); 5] {
        [
            ("requestStop", &self.request_stop),
            ("waiting", &self.waiting),
            ("wcBroken", &self.wc_broken),
            ("message", &self.message),
            ("pin", &self.pin),
        ]
    }
}

/// Chování tlačítka „Na znamení“ po prvním stisku.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub enum RequestKeyMode {
    /// Další stisk signalizaci zruší.
    #[default]
    Toggle,
    /// Další stisk hlášení zopakuje.
    Repeat,
}

/// Jednotka ručně vybraného rychloměru RailDriveru.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub enum SpeedUnit {
    /// Podle názvu řadiče (kph/km → km/h, jinak mph).
    #[default]
    Auto,
    Kmh,
    Mph,
}

impl SpeedUnit {
    /// Some(true) = km/h, Some(false) = mph, None = podle názvu.
    pub fn kph(self) -> Option<bool> {
        match self {
            SpeedUnit::Auto => None,
            SpeedUnit::Kmh => Some(true),
            SpeedUnit::Mph => Some(false),
        }
    }
}

/// Náhodný cestující na zastávkách na znamení: zmáčkne signalizaci s pravděpodobností `percent` % na každé z nich.
/// Starší nastavení ukládalo „1 ku N“ (`one_in`) – bez `percent` se z něj procenta dopočítají.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct RandomRequest {
    pub enabled: bool,
    pub percent: Option<u8>,
    pub one_in: u32,
}

impl Default for RandomRequest {
    fn default() -> Self {
        RandomRequest { enabled: false, percent: None, one_in: 3 }
    }
}

impl RandomRequest {
    /// Šance v procentech (1–100), i pro starší nastavení s „1 ku N“.
    pub fn chance(&self) -> u8 {
        match self.percent {
            Some(p) => p.clamp(1, 100),
            None => ((100.0 / f64::from(self.one_in.max(1))).round() as u8).clamp(1, 100),
        }
    }

    /// Hodnota pro jádro: None = vypnuto.
    pub fn percent(&self) -> Option<f64> {
        self.enabled.then(|| f64::from(self.chance()))
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub vavis_dir: Option<PathBuf>,
    pub port: u16,
    pub ws_url: String,
    pub dll_path: Option<PathBuf>,
    pub gps_predict: bool,
    /// Průběžně odhadovat zpoždění mezi stanicemi podle GPS.
    pub live_delay: bool,
    /// Plynulé přepínání obrazovek panelu ČD (zmizí a objeví se, bez prolínání).
    pub panel_fade: bool,
    pub audio_device: Option<String>,
    pub lan_ip: Option<IpAddr>,
    /// Při spuštění zkontrolovat novou verzi na GitHubu (jen upozorní, nic neinstaluje samo).
    pub check_updates: bool,
    /// Průvodce prvním spuštěním už proběhl.
    pub setup_done: bool,
    pub shortcuts: Shortcuts,
    pub request_key_mode: RequestKeyMode,
    pub random_request: RandomRequest,
    /// Ručně vybraný rychloměr (název řadiče). Když ho lokomotiva nemá, vybere se automaticky.
    pub speed_controller: Option<String>,
    pub speed_unit: SpeedUnit,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            vavis_dir: None,
            port: DEFAULT_PORT,
            ws_url: DEFAULT_WS_URL.into(),
            dll_path: None,
            gps_predict: true,
            live_delay: true,
            panel_fade: false,
            audio_device: None,
            lan_ip: None,
            check_updates: true,
            setup_done: false,
            shortcuts: Shortcuts::default(),
            request_key_mode: RequestKeyMode::Toggle,
            random_request: RandomRequest::default(),
            speed_controller: None,
            speed_unit: SpeedUnit::Auto,
        }
    }
}

impl Settings {
    pub fn default_path() -> PathBuf {
        dirs::config_dir().unwrap_or_else(std::env::temp_dir).join("VavisWebExtension").join("settings.json")
    }

    /// Chybějící nebo poškozený soubor → výchozí hodnoty.
    pub fn load_from(path: &Path) -> Settings {
        std::fs::read_to_string(path).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
    }

    pub fn save_to(&self, path: &Path) -> std::io::Result<()> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        std::fs::write(path, serde_json::to_string_pretty(self).expect("nastavení jde serializovat"))
    }

    pub fn load() -> Settings {
        Self::load_from(&Self::default_path())
    }

    pub fn save(&self) -> std::io::Result<()> {
        self.save_to(&Self::default_path())
    }
}
