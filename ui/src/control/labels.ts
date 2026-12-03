import type { ScreenKind, SimPhase } from "@/lib/vavis/types";

export const SCREEN_LABELS: Record<ScreenKind, string> = {
  originList: "Výchozí stanice – seznam",
  nextTable: "Tabulka dalších stanic",
  nextBig: "Příští stanice",
  arriving: "Právě přijíždíme",
  speed: "Rychlost",
  connections: "Přípoje",
  final: "Konečná – Vystupte prosím",
  requestInfo: "Zastávka na znamení",
  requestPressed: "Zastavíme!",
  message: "Operativní zpráva",
};

/**
 * Operativní zprávy = operativní hlášení VAVIS (`Announcements.cs`, bez výběru stanic).
 * `id` = druh hlášení v jádře (announce.rs, OPERATIVE_KINDS), `category` = text spodní lišty panelu.
 */
export const MESSAGE_KINDS: { id: string; title: string; category: string; reason: boolean; text: string }[] = [
  {
    id: "nevystupovat",
    title: "Mimořádné zastavení – nevystupovat",
    category: "Mimořádné zastavení",
    reason: true,
    text: "Vážení cestující, náš vlak mimořádně zastavil z důvodu {reason}. Prosíme, vyčkejte a z vlaku nevystupujte. Děkujeme za pochopení.",
  },
  { id: "omluva", title: "Omluva za zpoždění", category: "Zpoždění", reason: true, text: "Vážení cestující, omlouváme se za zpoždění vlaku z důvodu {reason}." },
  {
    id: "ukonceni",
    title: "Mimořádné ukončení jízdy",
    category: "Ukončení jízdy",
    reason: false,
    text: "Vážení cestující, vlak v této stanici mimořádně ukončí jízdu. Prosíme, vystupte. Děkujeme za pochopení.",
  },
  {
    id: "nad",
    title: "Přestupte na NAD",
    category: "Náhradní doprava",
    reason: false,
    text: "Vážení cestující, vlak v této stanici mimořádně ukončí jízdu. Pokračujte prosím náhradní autobusovou dopravou. Děkujeme za pochopení.",
  },
  {
    id: "nahradni",
    title: "Přestupte na náhradní soupravu",
    category: "Náhradní souprava",
    reason: false,
    text: "Vážení cestující, vlak v této stanici mimořádně ukončí jízdu. Pokračujte prosím náhradní soupravou. Děkujeme za pochopení.",
  },
  { id: "posun", title: "Pozor, posun", category: "Posun", reason: false, text: "Vážení cestující, pozor, probíhá posun soupravy. Prosíme, vyčkejte a z vlaku nevystupujte. Děkujeme za pochopení." },
  { id: "minibar", title: "Minibar", category: "Minibar", reason: false, text: "Vážení cestující, ve vlaku je vám k dispozici minibar s občerstvením." },
];

export function phaseLabel(p: SimPhase): string {
  switch (p) {
    case "atOrigin":
      return "Výchozí stanice";
    case "enRoute":
      return "Na trati";
    case "atStation":
      return "Ve stanici";
    case "atFinal":
      return "Konečná stanice";
    default:
      return "Bez vlaku";
  }
}

export function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
