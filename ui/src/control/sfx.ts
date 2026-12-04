// Wlškovy zvuky: „pop“, když něco řekne, a „hmmm“, když přemýšlí sám nad sebou.
// Hrají potichu, aby nerušily stream; vypínají se v Nastavení (uloženo v okně aplikace, ne v jádru).
import popUrl from "@/assets/wlsek-pop.mp3";
import hmmUrl from "@/assets/wlsek-hmm.mp3";

export type WlsekSound = "pop" | "hmm";

const KEY = "wlsek-sfx";
const URLS: Record<WlsekSound, string> = { pop: popUrl, hmm: hmmUrl };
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
  if (!wlsekSfxOn()) return;
  current?.pause();
  const a = new Audio(URLS[sound]);
  a.volume = VOLUME[sound];
  current = a;
  void a.play().catch(() => undefined);
}

export function wlsekHush() {
  current?.pause();
  current = null;
}
