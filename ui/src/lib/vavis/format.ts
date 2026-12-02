// Společné pomocné funkce (isomorfní – server i klient).
import type { RouteStop } from "./types";

export const DAY = 86400;

/** „HH:MM“ nebo „HH:MM:SS“ → sekundy od půlnoci, null pokud „--:--“/prázdné */
export function parseTimeToSec(value: string | null | undefined): number | null {
  if (!value) return null;
  const m = value.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] ?? 0);
}

/** sekundy od půlnoci → „H:MM“ (bez vedoucí nuly hodin, jako na panelu VAVIS) */
export function formatSec(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return "--:--";
  const s = ((Math.floor(sec) % DAY) + DAY) % DAY;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}:${String(m).padStart(2, "0")}`;
}

/** Datum+čas pro hlavičku: „1.4.2014,6:32“ */
export function formatHeaderDateTime(sec: number, date = new Date()): string {
  const s = ((Math.floor(sec) % DAY) + DAY) % DAY;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${date.getDate()}.${date.getMonth() + 1}.${date.getFullYear()},${h}:${String(m).padStart(2, "0")}`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function moveToward(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(target, current + maxDelta);
  return Math.max(target, current - maxDelta);
}

/** Haversinova vzdálenost v km */
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371.0088;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Brzdná dráha (km) pro rychlost v km/h a zpomalení a (m/s²) */
export function brakeDistanceKm(vKmh: number, aMs2: number): number {
  const v = vKmh / 3.6;
  return (v * v) / (2 * aMs2) / 1000;
}

/** Kategorie vlaků, které se na panelu zobrazují kurzívou */
export const ITALIC_CATEGORIES = new Set(["IC", "EC", "EN", "ES", "rj", "RJ", "RLJ", "SC", "LE", "EIC", "EIP"]);

/**
 * Zkrácení názvu stanice do podoby použité na panelu.
 * Např. „Praha hlavní nádraží“ → „Praha hl.n.“, „Ústí nad Labem hlavní nádraží“ → „Ústí n.Labem hl.n.“
 */
export function shortenStationName(name: string, overrides?: Map<string, string>, sr70?: string): string {
  if (sr70 && overrides?.has(sr70)) return overrides.get(sr70)!;
  return name
    .replace(/\s+hlavní nádraží$/i, " hl.n.")
    .replace(/\s+Hlavní nádraží$/i, " hl.n.")
    .replace(/\s+nádraží$/i, " n.")
    .replace(/ nad /g, " n.")
    .replace(/\s+/g, " ")
    .trim();
}

/** Linka/spoj pro tabulku přípojů: „R 1121“, „Os 5311“; bez kategorie jen číslo */
export function lineLabel(category: string | null | undefined, number: string): string {
  return category ? `${category} ${number}` : number;
}

/** GPS souřadnice mezi dvěma stanicemi podle podílu vzdálenosti (0..1) */
export function interpolateGps(
  a: RouteStop,
  b: RouteStop,
  fraction: number,
): { lat: number; lon: number } | null {
  if (a.lat === null || a.lon === null || b.lat === null || b.lon === null) return null;
  const f = clamp(fraction, 0, 1);
  return { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f };
}
