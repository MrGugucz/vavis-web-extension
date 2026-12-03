//! Nastavení aplikace (%APPDATA%\VavisWebExtension\settings.json).
use crate::engine::state::DEFAULT_WS_URL;
use serde::{Deserialize, Serialize};
use std::net::IpAddr;
use std::path::{Path, PathBuf};

pub const DEFAULT_PORT: u16 = 8080;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub vavis_dir: Option<PathBuf>,
    pub port: u16,
    pub ws_url: String,
    pub dll_path: Option<PathBuf>,
    pub gps_predict: bool,
    pub audio_device: Option<String>,
    pub lan_ip: Option<IpAddr>,
    /// Při spuštění zkontrolovat novou verzi na GitHubu (jen upozorní, nic neinstaluje samo).
    pub check_updates: bool,
    /// Průvodce prvním spuštěním už proběhl.
    pub setup_done: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            vavis_dir: None,
            port: DEFAULT_PORT,
            ws_url: DEFAULT_WS_URL.into(),
            dll_path: None,
            gps_predict: true,
            audio_device: None,
            lan_ip: None,
            check_updates: true,
            setup_done: false,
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
