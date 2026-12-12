// Wlškovy zvuky: „pop“, když něco řekne, a „hmmm“, když přemýšlí sám nad sebou.
// Hrají potichu, aby nerušily stream; vypínají se v Nastavení (uloženo v okně aplikace, ne v jádru).
import { SOUNDS } from "@brand/sounds";

export type WlsekSound = "pop" | "hmm";

const KEY = "wlsek-sfx";
/** Hlasitost: jen jemné podbarvení, hlášení a hra mají přednost. */
const VOLUME: Record<WlsekSound, number> = { pop: 0.12, hmm: 0.2 };

export function wlsekSfxOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setWlsekSfx(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // bez úložiště se volba jen nezapamatuje
  }
}

let current: HTMLAudioElement | null = null;

/** Zahraje zvuk; předchozí (třeba dlouhé „hmmm“) utne, ať se nepřekrývají. */
export function wlsekSay(sound: WlsekSound) {
  if (!SOUNDS || !wlsekSfxOn()) return;
  current?.pause();
  const a = new Audio(SOUNDS[sound]);
  a.volume = VOLUME[sound];
  current = a;
  void a.play().catch(() => undefined);
}

export function wlsekHush() {
  current?.pause();
  current = null;
}
