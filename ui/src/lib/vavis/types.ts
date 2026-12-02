// Sdílené typy pro VAVIS informační panel (server i klient).

export interface RouteStop {
  index: number;
  sr70: string;
  /** Celý název podle Stations.xml */
  name: string;
  /** Zobrazovaný (zkrácený) název, např. „Praha hl.n.“ */
  shortName: string;
  /** „HH:MM“ nebo null („--:--“ v JŘ) */
  arr: string | null;
  dep: string | null;
  arrSec: number | null;
  depSec: number | null;
  /** atribut priority="true" z TimeTable.xml – stanice s přípoji */
  priority: boolean;
  /** atribut request="true" z TimeTable.xml – zastávka na znamení */
  request: boolean;
  category: string | null;
  lineIDS: string | null;
  lat: number | null;
  lon: number | null;
  /** kumulovaná vzdálenost od výchozí stanice (km) */
  cumKm: number;
  /** GPS radius odjezdu (m) podle Stations.xml, výchozí 350 */
  radius: number;
}

export interface TrainRoute {
  number: string;
  variantId: string;
  name: string;
  category: string;
  lineIDS: string;
  stops: RouteStop[];
}

export interface TrainVariantSummary {
  variantId: string;
  name: string;
  stopCount: number;
  origin: string;
  destination: string;
  originShort: string;
  destinationShort: string;
  firstDep: string | null;
  lastArr: string | null;
  category: string | null;
}

export interface TrainSummary {
  number: string;
  variants: TrainVariantSummary[];
}

export interface Connection {
  trainNumber: string;
  variantId: string;
  category: string | null;
  lineIDS: string | null;
  dep: string;
  depSec: number;
  arr: string | null;
  destSr70: string;
  destName: string;
  destShort: string;
  /** minuty na přestup od našeho skutečného příjezdu */
  transferMin: number;
  /** true, pokud je na přestup alespoň 5 minut */
  guaranteed: boolean;
  isOwnTrain: boolean;
}

export type SimPhase = "idle" | "atOrigin" | "enRoute" | "atStation" | "atFinal";

export type ScreenKind =
  | "originList"
  | "nextTable"
  | "nextBig"
  | "arriving"
  | "speed"
  | "connections"
  | "final"
  | "requestInfo"
  | "requestPressed"
  | "message";

export interface LiveTelemetry {
  /** GPS z DLL (Latitude/Longitude) – chybí, když je hodnota −99 (není k dispozici) */
  lat?: number;
  lon?: number;
  /** km/h; pokud chybí, přepočte se z mph */
  speedKmh?: number;
  /** míle/h (řadič SpeedometerMPH z RailDriver DLL) */
  speedMph?: number;
  /** epoch ms */
  ts: number;
  source?: string;
}

export interface ReasonList {
  reasons: { param: string }[];
}
