// Příkazy pro jádro – jen z okna aplikace (Tauri). Stránky /obs a /panel jsou jen pro čtení.
import { invoke } from "@tauri-apps/api/core";
import type { ScreenKind, TrainSummary } from "./types";
import type { DataSource, TimeSource } from "./store";

export type Action =
  | { type: "loadRoute"; number: string; variantId?: string | null }
  | { type: "restart"; delayMin?: number | null }
  | { type: "setRunning"; value: boolean }
  | { type: "setTimeScale"; value: number }
  | { type: "setMode"; value: "auto" | "manual" }
  | { type: "setCatchUp"; value: boolean }
  | { type: "setManualSpeed"; value: number }
  | { type: "setInitialDelay"; value: number }
  | { type: "applyDelay"; min: number }
  | { type: "setRequestOverride"; value: boolean | null }
  | { type: "setRequestPressed"; value: boolean }
  | { type: "setWaiting"; value: boolean }
  | { type: "setWcBroken"; value: boolean }
  | { type: "setMessage"; category: string; text: string; seconds?: number | null; detail?: string | null }
  | { type: "clearMessage" }
  | { type: "setPinnedScreen"; value: ScreenKind | null }
  | { type: "setSource"; value: DataSource }
  | { type: "setGpsPredict"; value: boolean }
  | { type: "setWsUrl"; value: string }
  | { type: "skip" }
  | { type: "jumpToStation"; index: number }
  | { type: "forceDepart" }
  | { type: "playZastavime" }
  | { type: "playOperative"; kind: string; reason: string | null; label: string }
  | { type: "setTimeSource"; value: TimeSource }
  | { type: "setCustomTime"; daySec: number };

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function sendAction(action: Action): Promise<void> {
  if (!isTauri()) return;
  await invoke("engine_action", { action });
}

export interface LanAddr {
  ip: string;
  adapter: string;
  preferred: boolean;
}

export interface NetworkInfo {
  addresses: LanAddr[];
  selected: string | null;
  port: number;
  obsUrl: string;
  panelUrl: string;
  qrSvg: string;
  serverError: string | null;
  vavisDir: string | null;
}

export interface Settings {
  vavisDir: string | null;
  port: number;
  wsUrl: string;
  dllPath: string | null;
  gpsPredict: boolean;
  liveDelay: boolean;
  panelFade: boolean;
  audioDevice: string | null;
  lanIp: string | null;
  checkUpdates: boolean;
  setupDone: boolean;
  shortcuts: Shortcuts;
  requestKeyMode: RequestKeyMode;
  randomRequest: RandomRequest;
  /** Ručně vybraný rychloměr RailDriveru (název řadiče), null = automaticky. */
  speedController?: string | null;
  speedUnit?: SpeedUnit;
}

export type SpeedUnit = "auto" | "kmh" | "mph";

/** Náhodný cestující: u zastávky na znamení zmáčkne signalizaci v průměru jednou za `oneIn` zastávek. */
export interface RandomRequest {
  enabled: boolean;
  /** Šance v procentech na každé zastávce na znamení (1–100); null = starší „1 ku N“ v oneIn. */
  percent: number | null;
  oneIn: number;
}

/** Šance v procentech, i pro starší nastavení s „1 ku N“. */
export function randomChance(r: RandomRequest): number {
  if (r.percent != null) return Math.min(100, Math.max(1, Math.round(r.percent)));
  return Math.min(100, Math.max(1, Math.round(100 / Math.max(1, r.oneIn))));
}

/** Zkratka: `key` jako `F1` nebo `Ctrl+Shift+KeyN` (KeyboardEvent.code), null = žádná. */
export interface Shortcut {
  key: string | null;
  global: boolean;
}

export type ShortcutAction = "requestStop" | "waiting" | "wcBroken" | "message" | "pin";
export type Shortcuts = Record<ShortcutAction, Shortcut>;
/** toggle = další stisk signalizaci zruší, repeat = další stisk hlášení zopakuje. */
export type RequestKeyMode = "toggle" | "repeat";

export const networkInfo = () => invoke<NetworkInfo>("network_info");
export const searchTrains = (query: string) => invoke<TrainSummary[]>("search_trains", { query });
export const getReasons = () => invoke<string[]>("get_reasons");
/** Důvody, pro které má souprava nahrávku daného operativního hlášení. */
export const getOperativeReasons = (kind: string) => invoke<string[]>("get_operative_reasons", { kind });
export const getSettings = () => invoke<Settings>("get_settings");
/** Vrací chyby globálních zkratek (prázdné = v pořádku). */
export const saveSettings = async (settings: Settings) => {
  const errors = await invoke<string[]>("save_settings", { settings });
  window.dispatchEvent(new CustomEvent<Settings>("vavis-settings", { detail: settings }));
  return errors;
};
export const shortcutErrors = () => invoke<string[]>("shortcut_errors");
export const pickVavisDir = () => invoke<string | null>("pick_vavis_dir");
export const pickDllPath = () => invoke<string | null>("pick_dll_path");
/** Výběr složky RailWorks: vrátí cestu k nalezené RailDriver64.dll, null = zrušeno; chyba = v ní DLL není. */
export const pickRailworksDir = () => invoke<string | null>("pick_railworks_dir");
export const audioDevices = () => invoke<string[]>("audio_devices");

/** Oprava souboru VAVIS (src-tauri/src/repair.rs, docs/opravy.md). */
export interface RepairStatus {
  id: string;
  label: string;
  targetPath: string;
  targetExists: boolean;
  /** Opravený soubor dodaný s aplikací, null = žádný. */
  bundledFix: string | null;
  /** Soubor ve VAVIS je stejný jako dodaná oprava. */
  applied: boolean;
  /** Názvy záloh, nejnovější první. */
  backups: string[];
}
export const repairStatus = () => invoke<RepairStatus[]>("repair_status");
/** source = cesta k souboru; null = oprava dodaná s aplikací. Vrací zprávu pro uživatele. */
export const repairApply = (id: string, source: string | null) => invoke<string>("repair_apply", { id, source });
export const repairRestore = (id: string, backup: string) => invoke<string>("repair_restore", { id, backup });
export const repairPickFile = () => invoke<string | null>("repair_pick_file");
/** Hlas soupravy Bee238 v Config.xml: new = gong1, old = gong; kacena = CZ3, andula = CZ4. */
export type Gong = "new" | "old";
export type Voice = "kacena" | "andula";
export interface VoiceSettings {
  gong: Gong;
  voice: Voice;
  trainName: boolean;
}
export interface VoiceState {
  selectedComposition: string;
  /** null = v Config.xml je hodnota, kterou přepínač nezná (viz raw*). */
  gong: Gong | null;
  voice: Voice | null;
  trainName: boolean | null;
  rawGong: string | null;
  rawLangFolders: string | null;
}
export const voiceStatus = () => invoke<VoiceState>("voice_status");
export const voiceSave = (settings: VoiceSettings) => invoke<string>("voice_save", { settings });
export const repairOpenBackups =() => invoke<void>("repair_open_backups");

/** Adresa lokálního serveru pro okno aplikace (http://127.0.0.1:port). */
export async function serverOrigin(): Promise<string> {
  const n = await networkInfo();
  return `http://127.0.0.1:${n.port}`;
}
