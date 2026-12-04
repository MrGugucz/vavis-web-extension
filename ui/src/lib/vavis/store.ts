// Zrcadlo stavu jádra: obsah = poslední snímek z /ws (jádro v Rustu počítá vše).
// Selektory mají stejné názvy jako ve vavis2.3, aby komponenty v display/ zůstaly beze změny.
import { create } from "zustand";
import type { Connection, LiveTelemetry, ScreenKind, SimPhase, TrainRoute } from "./types";

export type DataSource = "sim" | "hybrid";
export type TimeSource = "pc" | "custom" | "game";
export type WsStatus = "disconnected" | "connecting" | "connected" | "error";

export const SCREEN_ROTATE_MS = 9000;
export const TIMETABLE_VISIBLE_ROWS = 5;
export const TIMETABLE_ROW_MS = 600;
export const TIMETABLE_SCROLL_MIN_MS = 3500;
export const TIMETABLE_SCROLL_MAX_MS = 11000;
export const TIMETABLE_SCROLL_HOLD_MS = 2000;
export const CONNECTIONS_PAGE_SIZE = 4;

export function timetableScrollDuration(overflowRows: number): number {
  return Math.min(TIMETABLE_SCROLL_MAX_MS, Math.max(TIMETABLE_SCROLL_MIN_MS, overflowRows * TIMETABLE_ROW_MS));
}

export interface OperationalMessage {
  category: string;
  text: string;
  detail?: string | null;
  until: number;
}

export interface ActiveScreen {
  kind: ScreenKind;
  page: number;
  pages: number;
  duration: number;
  /** epoch ms (čas serveru), kdy se obrazovka stala aktivní */
  startedAt: number;
}

export interface HeaderTimes {
  planned: number | null;
  actual: number | null;
  label: string;
  stationIndex: number;
}

export interface AktTimes {
  arr?: number | null;
  dep?: number | null;
}

export interface RailDriverStatus {
  dllPath: string | null;
  loaded: boolean;
  controllers: string[];
  speedController: string | null;
  /** Rychloměr je v km/h (jinak mph). */
  speedKph?: boolean;
  /** Rychloměr vybraný ručně v záložce RailDriver. */
  speedManual?: boolean;
  /** Živé hodnoty řadičů ve stejném pořadí jako `controllers`. */
  controllerValues?: number[];
  lastValue: LiveTelemetry | null;
  error: string | null;
}

export interface AnnounceStatus {
  playing: boolean;
  lastError: string | null;
  lastStation: string | null;
}

/** Snímek ze serveru (camelCase, stejné názvy jako VavisStore ve vavis2.3). */
export interface Snapshot {
  route: TrainRoute | null;
  phase: SimPhase;
  clock: number;
  positionKm: number;
  speedKmh: number;
  current: number;
  departAt: number | null;
  delayMin: number;
  akt: Record<number, AktTimes>;
  mode: "auto" | "manual";
  catchUp: boolean;
  manualSpeed: number;
  requestOverride: boolean | null;
  requestPressed: boolean;
  /** Signalizaci zmáčkl náhodný cestující. */
  requestRandom: boolean;
  /** Panel mění obrazovky plynule (zmizí → objeví se). */
  panelFade: boolean;
  routeStatus: "idle" | "loading" | "ready" | "error";
  routeError: string | null;
  initialDelayMin: number;
  running: boolean;
  timeScale: number;
  source: DataSource;
  live: LiveTelemetry | null;
  liveStale: boolean;
  wsUrl: string;
  wsStatus: WsStatus;
  feedUpdatedAt: number | null;
  routeKey: string | null;
  gpsPredict: boolean;
  pinnedScreen: ScreenKind | null;
  message: OperationalMessage | null;
  waiting: boolean;
  wcBroken: boolean;
  connections: Record<number, Connection[]>;
  announce: AnnounceStatus;
  // odvozené
  activeScreen: ActiveScreen | null;
  headerTimes: HeaderTimes | null;
  messageActive: boolean;
  gps: { lat: number; lon: number } | null;
  timetableScroll: { overflowRows: number; scrollMs: number };
  connectionStationIndex: number | null;
  canAnnounce: boolean;
  /** zdroj času jízdy a jeho posun proti PC (s) */
  timeSource: TimeSource;
  clockOffsetS: number;
  gameTimeLive: boolean;
  clients: number;
  raildriver: RailDriverStatus;
  dataLoaded: boolean;
  dataStats?: { trains: number; stations: number; loadedMs: number };
  serverTime: number;
}

export interface VavisStore extends Snapshot {
  /** posun hodin: čas serveru − čas klienta (ms) */
  clockOffsetMs: number;
  /** spojení této stránky se serverem */
  link: "connecting" | "open" | "closed";
  hasSnapshot: boolean;
  /** VAVIS.exe ohlášen nedostupný; drží se i během dalších pokusů o připojení, dokud se nepřipojí. */
  vavisDown: boolean;
}

const EMPTY: VavisStore = {
  route: null,
  phase: "idle",
  clock: 0,
  positionKm: 0,
  speedKmh: 0,
  current: 0,
  departAt: null,
  delayMin: 0,
  akt: {},
  mode: "auto",
  catchUp: true,
  manualSpeed: 0,
  requestOverride: null,
  requestPressed: false,
  requestRandom: false,
  panelFade: false,
  routeStatus: "idle",
  routeError: null,
  initialDelayMin: 10,
  running: false,
  timeScale: 10,
  source: "sim",
  live: null,
  liveStale: true,
  wsUrl: "ws://localhost:5000/ws",
  wsStatus: "disconnected",
  feedUpdatedAt: null,
  routeKey: null,
  gpsPredict: true,
  pinnedScreen: null,
  message: null,
  waiting: false,
  wcBroken: false,
  connections: {},
  announce: { playing: false, lastError: null, lastStation: null },
  activeScreen: null,
  headerTimes: null,
  messageActive: false,
  gps: null,
  timetableScroll: { overflowRows: 0, scrollMs: 0 },
  connectionStationIndex: null,
  canAnnounce: false,
  timeSource: "pc",
  clockOffsetS: 0,
  gameTimeLive: false,
  clients: 0,
  raildriver: { dllPath: null, loaded: false, controllers: [], speedController: null, lastValue: null, error: null },
  dataLoaded: false,
  serverTime: 0,
  clockOffsetMs: 0,
  link: "connecting",
  hasSnapshot: false,
  vavisDown: false,
};

export const useVavis = create<VavisStore>()(() => EMPTY);

export function applySnapshot(json: string) {
  const snap = JSON.parse(json) as Snapshot;
  const vavisDown = snap.wsStatus === "connected" ? false : snap.wsStatus === "connecting" ? useVavis.getState().vavisDown : true;
  useVavis.setState({ ...snap, clockOffsetMs: snap.serverTime - Date.now(), link: "open", hasSnapshot: true, vavisDown });
}

export function setLink(link: VavisStore["link"]) {
  useVavis.setState({ link });
}

// --- selektory (čtení z odvozených polí snímku) ---
export const activeScreen = (s: VavisStore): ActiveScreen | null => s.activeScreen;
export const headerTimes = (s: VavisStore): HeaderTimes | null => s.headerTimes;
export const messageActive = (s: VavisStore): boolean => s.messageActive;
export const connectionStationIndex = (s: VavisStore): number | null => s.connectionStationIndex;
export const timetableScrollInfo = (s: VavisStore) => s.timetableScroll;
export const gpsOf = (s: VavisStore) => s.gps;

/** performance.now() odpovídající času serveru `serverMs` (pro souběžné animace na všech zařízeních). */
export function perfAtServerTime(s: VavisStore, serverMs: number): number {
  return performance.now() - (Date.now() + s.clockOffsetMs - serverMs);
}
