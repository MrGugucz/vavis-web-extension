// Příkazy pro jádro – jen z okna aplikace (Tauri). Stránky /obs a /panel jsou jen pro čtení.
import { invoke } from "@tauri-apps/api/core";
import type { ScreenKind, TrainSummary } from "./types";
import type { DataSource } from "./store";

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
  | { type: "playZastavime" };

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
  audioDevice: string | null;
  lanIp: string | null;
}

export const networkInfo = () => invoke<NetworkInfo>("network_info");
export const searchTrains = (query: string) => invoke<TrainSummary[]>("search_trains", { query });
export const getReasons = () => invoke<string[]>("get_reasons");
export const getSettings = () => invoke<Settings>("get_settings");
export const saveSettings = (settings: Settings) => invoke<void>("save_settings", { settings });
export const pickVavisDir = () => invoke<string | null>("pick_vavis_dir");
export const pickDllPath = () => invoke<string | null>("pick_dll_path");
export const audioDevices = () => invoke<string[]>("audio_devices");

/** Adresa lokálního serveru pro okno aplikace (http://127.0.0.1:port). */
export async function serverOrigin(): Promise<string> {
  const n = await networkInfo();
  return `http://127.0.0.1:${n.port}`;
}
